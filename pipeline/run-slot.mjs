import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadEnv, makeRedactor, fetchText, extractArticle, imageVerdict, extractJson } from './html.mjs';
import { loadProfile, ProfileError, slotMinutes, inQuietRange } from './profile.mjs';
import {
  loadState,
  saveState,
  resolveSlot,
  slotKey,
  zonedParts,
  zonedTimeToUtc,
  isSlotSettled,
  markSeen,
  markSlot,
  recordPublished,
  publishedOnDate,
  pruneState,
} from './store.mjs';
import { collectCandidates } from './collect.mjs';
import { planSlotQueue } from './diversity.mjs';
import { buildRelevanceGate } from './relevance.mjs';
import { buildSystemPrompt, buildUserMessage } from './prompt.mjs';
import { callWithRetry, MODEL_ERROR_FA } from './model.mjs';
import { applyMechanicalFixes, qaPost, buildRepairMessage } from './qa.mjs';
import { sendTelegram } from './telegram.mjs';
import { alertForFailure, shouldAlert, recordAlert, tokenExpiryAlert, externalClockAlert, dailyCard, notifyOwner, formatAlert, appendAlertLinks } from './alerts.mjs';
import { formatJalaliDate } from './jalali.mjs';
import {
  addStoryIndex,
  clusterCandidates,
  coreScore,
  isDuplicateStory,
  isPreEvent,
  isRetrospective,
  mergePending,
  pickCore,
  prunePending,
  retrospectiveValue,
  significantTokens,
  urgencyOf,
} from './urgent.mjs';
import { syncChannelPosts } from './telegram-inbox.mjs';

const pad2 = (value) => String(value).padStart(2, '0');

// When a site blocks the article page (403 / anti-bot), the feed summary is often enough to write from.
export function articleFromSummary(candidate, minChars = 120) {
  const summary = String(candidate?.summary ?? '').trim();
  if (summary.length < minChars) return null;
  return {
    title: candidate?.title || '',
    description: summary.slice(0, 300),
    content: summary,
    published: candidate?.published || '',
    imageUrl: '',
    imageAlt: '',
  };
}

export function alwaysOnGate(state, profile, now) {
  const schedule = profile.schedule ?? {};
  const nowMs = Date.parse(now);
  const dateKey = zonedParts(now, profile.timezone).dateKey;
  const hourlyCap = Number(schedule.hourly_cap ?? 2);
  const published = state.published ?? [];
  if (hourlyCap > 0) {
    const lastHour = published.filter((item) => {
      const at = Date.parse(item.at ?? '');
      return Number.isFinite(at) && nowMs - at >= 0 && nowMs - at < 3600000;
    }).length;
    if (lastHour >= hourlyCap) return { ok: false, reason: 'hourly_cap' };
  }
  const rawDaily = schedule.daily_cap;
  const dailyCap = rawDaily === null || rawDaily === undefined || rawDaily === '' ? 0 : Number(rawDaily);
  if (dailyCap > 0 && publishedOnDate(state, dateKey).length >= dailyCap) return { ok: false, reason: 'daily_cap' };
  const gapMinutes = Number(schedule.min_gap_minutes ?? 12);
  const lastAt = Math.max(0, ...published.map((item) => Date.parse(item.at ?? '') || 0));
  if (gapMinutes > 0 && lastAt && nowMs - lastAt < gapMinutes * 60000) return { ok: false, reason: 'min_gap' };
  return { ok: true };
}

async function readOwner(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return {};
  }
}

export async function runSlot({
  profileDir = 'profile',
  envPath = '.env',
  send = false,
  slotArg = '',
  dateArg = '',
  now = new Date().toISOString(),
  force = false,
  noTelegram = false,
  maxCandidates = 0,
  perSource = 10,
  statePath = '',
  outDir = 'results',
  trigger = 'manual',
  externalTick = false,
  alwaysOn = false,
  ownerPath = 'data/owner.json',
  env: envOverride = null,
  log = (line) => console.log(line),
} = {}) {
  const env = envOverride ?? (await loadEnv(envPath));
  const redact = makeRedactor(env);
  const loaded = await loadProfile(profileDir);
  const { profile, sources, rules, prompt } = loaded;
  const label = rules.source_line?.label || profile.content.source_line || 'منبع:';
  const stateFile = statePath || (send ? 'data/state.json' : 'data/state.dry.json');

  const alwaysMode = Boolean(alwaysOn || profile.schedule?.mode === 'always_on');
  let slot;
  if (alwaysMode) {
    const local = zonedParts(now, profile.timezone);
    const bucketMin = Math.floor(local.minute / 10) * 10;
    const bucket = `${pad2(local.hour)}:${pad2(bucketMin)}`;
    slot = { ready: true, date: local.dateKey, slot: bucket, key: slotKey(local.dateKey, bucket), startsAt: now, always: true };
  } else if (slotArg) {
    const mins = slotMinutes(slotArg);
    if (mins == null || !profile.schedule.slots.includes(slotArg)) throw new Error(`UNKNOWN_SLOT ${slotArg}`);
    const date = dateArg || zonedParts(now, profile.timezone).dateKey;
    const startsAt = zonedTimeToUtc(date, mins, profile.timezone);
    const diff = (Date.parse(now) - startsAt.getTime()) / 60000;
    if (!force && (diff < -5 || diff > 90)) {
      log(`SLOT_NOT_DUE ${slotKey(date, slotArg)}`);
      return { status: 'not_due', slot: slotKey(date, slotArg) };
    }
    slot = { ready: true, date, slot: slotArg, key: slotKey(date, slotArg), startsAt: startsAt.toISOString() };
  } else {
    const resolved = resolveSlot(now, {
      slots: profile.schedule.slots,
      timeZone: profile.timezone,
      earlyMinutes: 5,
      lateMinutes: 90,
    });
    if (!resolved.ready) {
      log(`NO_ACTIVE_SLOT next=${resolved.next.key}`);
      return { status: 'no_slot', next: resolved.next };
    }
    slot = resolved;
  }

  const state = await loadState(stateFile);
  const previousTickAt = state.lastTickAt || '';
  const tickGapMs = previousTickAt ? Date.parse(now) - Date.parse(previousTickAt) : Infinity;
  state.lastTickAt = now;
  if (isSlotSettled(state, slot.key) && !force) {
    log(`SLOT_ALREADY_DONE ${slot.key}`);
    return { status: 'already_done', slot: slot.key };
  }

  if (externalTick) state.lastExternalTick = now;
  const owner = await readOwner(ownerPath);
  const ownerChatId = env.TELEGRAM_OWNER_CHAT_ID || owner.ownerChatId || '';
  const notify = async (alert) => {
    if (!alert) return;
    if (!shouldAlert(state, alert.code, now)) return;
    recordAlert(state, alert.code, now);
    if (!token || !ownerChatId) return;
    const sent = await notifyOwner({ token, chatId: ownerChatId, text: formatAlert(appendAlertLinks(alert.text, alert.code, process.env)), baseUrl: env.TELEGRAM_API_BASE || 'https://api.telegram.org' });
    log(`  ALERT ${alert.code} ${sent.ok ? 'sent' : `skipped:${sent.reason}`}`);
  };

  const mode = send ? (noTelegram ? 'send-outbox' : 'send') : 'dry';
  log(`SLOT ${slot.key} | MODE ${mode.toUpperCase()} | TRIGGER ${trigger} | ${profile.brand?.name || profile.brand?.channel || 'channel'}`);

  const token = env.TELEGRAM_BOT_TOKEN || '';
  const chatId = env.TELEGRAM_CHAT_ID || (owner.channelId != null && owner.channelId !== '' ? String(owner.channelId) : '');
  if (send && !noTelegram && (!token || !chatId)) throw new Error('TELEGRAM_CREDENTIALS_MISSING');

  await notify(externalClockAlert(state, { now, trigger }));
  await notify(tokenExpiryAlert(profile, now));

  if (alwaysMode) {
    const schedule = profile.schedule ?? {};
    const localNow = zonedParts(now, profile.timezone);
    if (Array.isArray(schedule.quiet_hours) && schedule.quiet_hours.length === 2 && inQuietRange(localNow.minutes, schedule.quiet_hours)) {
      log(`QUIET_HOURS ${schedule.quiet_hours.join('-')}`);
      markSlot(state, slot.key, { status: 'skipped', reason: 'quiet_hours', posts: 0 });
      await saveState(stateFile, state);
      return { status: 'quiet', slot: slot.key, posts: 0 };
    }
  }

  // Read recent channel posts (manual posts by the owner) so the bot does not repeat them.
  await syncChannelPosts({
    state,
    token,
    chatId,
    channelUsername: String(profile.brand?.channel || '').trim().startsWith('@') ? profile.brand.channel : '',
    baseUrl: env.TELEGRAM_API_BASE || 'https://api.telegram.org',
    now,
    log,
  });

  const { candidates, stats } = await collectCandidates({
    profile,
    sources,
    state,
    now,
    perSource,
    maxAgeHours: profile.content.freshness_hours,
    redact,
  });
  log(
    `COLLECT sources=${stats.sources} items=${stats.items} stale=${stats.stale} nodate=${stats.noDate} nonrel=${stats.nonRelevant} dup=${stats.duplicate} kept=${stats.kept} errors=${stats.errors.length}`
  );
  for (const error of stats.errors.slice(0, 5)) log(`  SOURCE_ERROR ${error.source} ${redact(error.error)}`);

  const dailyCap = Number(profile.schedule.max_posts_per_day);
  if (!alwaysMode) {
    const alreadyToday = publishedOnDate(state, slot.date).length;
    if (alreadyToday >= dailyCap) {
      log(`DAILY_CAP_REACHED ${alreadyToday}/${dailyCap}`);
      markSlot(state, slot.key, { status: 'skipped', reason: 'daily_cap', posts: 0 });
      await saveState(stateFile, state);
      return { status: 'daily_cap', slot: slot.key, posts: 0 };
    }
  }

  const systemPrompt = buildSystemPrompt({ profile, rules, prompt });
  const gate = buildRelevanceGate(profile);
  const primary = {
    baseUrl: profile.model.base_url,
    apiKey: env.LLM_API_KEY || '',
    model: profile.model.model,
    maxTokens: Number(profile.model.max_tokens) || 2200,
    temperature: Number(profile.model.temperature ?? 0.6),
    redact,
  };
  const fallbackModel = profile.model.fallback ?? {};
  const fallbackList = Array.isArray(profile.model.fallbacks) && profile.model.fallbacks.length
    ? profile.model.fallbacks
    : fallbackModel.base_url && fallbackModel.model
      ? [fallbackModel]
      : [];
  const fallbackKeys = [env.LLM_FALLBACK_API_KEY, env.LLM_FALLBACK_2_API_KEY, env.LLM_FALLBACK_3_API_KEY];
  const fallbackChain = fallbackList
    .map((item, index) => ({ baseUrl: item?.base_url ?? '', model: item?.model ?? '', apiKey: fallbackKeys[index] || '' }))
    .filter((item) => item.baseUrl && item.model && item.apiKey)
    .map((item) => ({ ...primary, baseUrl: item.baseUrl, apiKey: item.apiKey, model: item.model }));

  const callWriter = async (user) => {
    const first = await callWithRetry({ ...primary, system: systemPrompt, user }, { attempts: 3, waits: [2000, 8000], log });
    if (first.kind === 'ok') return { ...first, writer: 'primary' };
    let last = { ...first, writer: 'primary' };
    if (first.kind !== 'config') {
      for (let index = 0; index < fallbackChain.length; index += 1) {
        log(`  FALLBACK ${first.kind} -> ${index + 1}`);
        const attempt = await callWithRetry({ ...fallbackChain[index], system: systemPrompt, user }, { attempts: 2, waits: [3000], log });
        last = { ...attempt, writer: `fallback_${index + 1}` };
        if (attempt.kind === 'ok') return last;
        if (attempt.kind === 'config') break;
      }
    }
    return last;
  };

  // Always-on mode, step 1: event-first urgent news. When ticks are frequent (external clock),
  // hot clusters wait a short settle window; when GitHub throttles ticks (gap > 15 min), the core
  // event is published immediately so breaking news is not delayed by 45 minutes.
  const posts = [];
  let urgentPublished = false;
  let usableCandidates = candidates;
  if (alwaysMode) {
    const nowMs = Date.parse(now);
    const storyIndex = Array.isArray(state.storyIndex) ? state.storyIndex : [];
    const publishedLinks = new Set(
      (state.published ?? []).map((item) => String(item.source_url ?? '').trim()).filter(Boolean)
    );
    const duplicateOfStory = (candidate) => {
      const text = `${candidate.title ?? ''} ${candidate.summary ?? ''}`;
      // The same article URL was already published: never post it again, even from a pending cluster.
      if ([candidate.link, candidate.canonical].some((link) => link && publishedLinks.has(String(link).trim()))) {
        return { title: 'published_url' };
      }
      const tokens = candidate.tokens ?? significantTokens(text);
      const urgency = candidate.urgency ?? urgencyOf(text);
      const hit = isDuplicateStory(tokens, storyIndex, { minOverlap: 2, minNovelty: 2, text });
      if (hit) return hit;
      // A consequence-only item that shares the story is never posted on its own.
      if (urgency.consequence > 0) return isDuplicateStory(tokens, storyIndex, { minOverlap: 2, minNovelty: 999, text });
      return null;
    };
    const prepared = [];
    for (const candidate of candidates) {
      const text = `${candidate.title ?? ''} ${candidate.summary ?? ''}`;
      const retro = retrospectiveValue(candidate.title ?? '', candidate.summary ?? '');
      if (retro.retrospective && !retro.keep) {
        log(`  SKIP retrospective | ${candidate.sourceName} | ${candidate.title.slice(0, 80)}`);
        markSeen(state, candidate.keys ?? [], { sourceId: candidate.sourceId, title: candidate.title, at: now });
        continue;
      }
      if (retro.retrospective && retro.keep) {
        log(`  KEEP retrospective (new angle) | ${candidate.sourceName} | ${candidate.title.slice(0, 80)}`);
      }
      const titleUrgency = urgencyOf(candidate.title ?? '');
      const urgency = urgencyOf(text);
      // Planning/meeting stories are pre-event details. If the event itself is already in the
      // story index (e.g. the strikes on Iran were published), drop the old planning story.
      const preEvent = isPreEvent(candidate.title ?? '');
      if (preEvent) {
        const tokensForPre = significantTokens(text);
        const related = isDuplicateStory(tokensForPre, storyIndex, { minOverlap: 2, minNovelty: 999, text });
        if (related) {
          log(`  SKIP pre_event_old | ${candidate.sourceName} | ${candidate.title.slice(0, 80)}`);
          markSeen(state, candidate.keys ?? [], { sourceId: candidate.sourceId, title: candidate.title, at: now });
          continue;
        }
      }
      // Breaking news is decided by the headline: the event word must be in the title, and minor
      // contexts or retrospectives mentioned only in the summary must not cancel a real headline.
      urgency.hot = retro.retrospective || preEvent ? false : titleUrgency.hot;
      urgency.minor = titleUrgency.minor;
      urgency.retrospective = retro.retrospective;
      prepared.push({ ...candidate, tokens: significantTokens(text), urgency, retrospective: retro.retrospective });
    }
    const fresh = prepared.filter((candidate) => !duplicateOfStory(candidate));
    const clusters = clusterCandidates(fresh);
    const hotClusters = clusters
      .map((cluster) => ({ cluster, core: pickCore(cluster) }))
      .filter((item) => item.core);
    let pending = Array.isArray(state.urgentPending) ? state.urgentPending : [];
    pending = prunePending(mergePending(pending, hotClusters.map((item) => item.cluster), now), now, 6);
    // Drop pending clusters that a manual channel post (or an earlier story) already covered.
    pending = pending.filter((entry) => (entry.candidates ?? []).some((candidate) => !duplicateOfStory(candidate)));
    const settleMs = Math.max(0, Number(profile.urgent?.settle_minutes ?? 8)) * 60000;
    const effectiveSettleMs = tickGapMs <= 15 * 60000 ? settleMs : 0;
    const urgentHourlyCap = Number(profile.urgent?.hourly_cap ?? 3);
    const remainingPending = [];
    // Publish the most important core event first (e.g. «آمریکا و اسرائیل حملات گسترده به ایران را آغاز کردند»
    // before a single-source report about an assassination or explosions heard).
    pending = [...pending].sort((a, b) => {
      const coreA = pickCore({ ...a, candidates: (a.candidates ?? []).filter((c) => !duplicateOfStory(c)) });
      const coreB = pickCore({ ...b, candidates: (b.candidates ?? []).filter((c) => !duplicateOfStory(c)) });
      return (coreB ? coreScore(coreB) : -1) - (coreA ? coreScore(coreA) : -1);
    });

    for (const entry of pending) {
      if (urgentPublished) {
        remainingPending.push(entry);
        continue;
      }
      const age = nowMs - (Date.parse(entry.firstSeenAt ?? '') || nowMs);
      if (age < effectiveSettleMs) {
        remainingPending.push(entry);
        log(`URGENT_WAITING age=${Math.round(age / 60000)}m items=${entry.candidates.length}`);
        continue;
      }
      const freshEntryCandidates = (entry.candidates ?? []).filter((candidate) => !duplicateOfStory(candidate));
      const core = pickCore({ ...entry, candidates: freshEntryCandidates });
      if (!core) {
        log(`URGENT_DROP no_core items=${entry.candidates.length}`);
        continue;
      }
      const urgentLastHour = (state.published ?? []).filter((item) => item.urgent && nowMs - (Date.parse(item.at ?? '') || 0) < 3600000).length;
      if (urgentHourlyCap > 0 && urgentLastHour >= urgentHourlyCap) {
        log('URGENT_SKIP hourly_cap');
        remainingPending.push(entry);
        continue;
      }
      log(`URGENT_CANDIDATE | ${core.sourceName} | ${core.title.slice(0, 90)} | cluster=${entry.candidates.length}`);
      let article;
      try {
        const page = await fetchText(core.link, { redact });
        article = extractArticle(page.text, core.title, page.url || core.link);
      } catch (error) {
        const fallback = articleFromSummary(core);
        if (!fallback) {
          log(`  URGENT_SKIP fetch_failed ${redact(error?.message ?? error)}`);
          continue;
        }
        log(`  URGENT_FALLBACK_SUMMARY ${redact(error?.message ?? error)} | ${fallback.content.length} chars`);
        article = fallback;
      }
      if (!article.content || article.content.length < 150) {
        const fallback = articleFromSummary(core);
        if (fallback) {
          log(`  URGENT_FALLBACK_SUMMARY thin page | ${fallback.content.length} chars`);
          article = fallback;
        } else {
          log(`  URGENT_SKIP thin ${article.content?.length ?? 0} chars`);
          continue;
        }
      }
      const relevant = gate(`${article.title} ${article.content}`);
      if (!relevant.ok) {
        log(`  URGENT_SKIP off_topic ${relevant.reason}`);
        continue;
      }
      const verdict = profile.content.image === 'lead' ? imageVerdict(article.imageUrl, article.imageAlt) : { ok: false, reason: 'disabled' };
      const imageUrl = verdict.ok ? article.imageUrl : '';
      const userMessage = buildUserMessage({
        profile,
        source: core,
        item: core,
        article,
        url: core.link,
        now,
        imageUrl,
        maxAgeHours: profile.content.freshness_hours,
      });
      const otherTitles = entry.candidates
        .filter((item) => item.link !== core.link)
        .slice(0, 5)
        .map((item) => `- ${item.title}`);
      const urgentUser = [
        userMessage,
        '',
        'این خبر فوری است: post_type را breaking بگذار.',
        `تیتر اصلی منبع (تیتر پست باید دقیقاً همین خبر را به فارسی و کامل بگوید، نه یک جزئیات حاشیه‌ای): ${core.title}`,
        'تیتر و بدنهٔ پست باید دقیقاً دربارهٔ همین خبر اصلی باشد؛ تیترهای زمینه یا جزئیات مثل «صدای انفجار» را موضوع اصلی پست نکن.',
        'نسبت‌دهی را دقیق نگه دار (مثلاً «به گزارش ...» یا «فلان رسانه اعلام کرد»)؛ اگر منبع گفته خبر غیررسمی یا تاییدنشده است همان را بگو و از خودت برچسب اضافه نکن.',
      ].filter(Boolean).join('\n');
      const response = await callWriter(urgentUser);
      if (response.kind !== 'ok') {
        log(`  URGENT_SKIP model_failed ${response.kind}`);
        continue;
      }
      const parsed = extractJson(response.content);
      if (!parsed || parsed.decision === 'skip') {
        log('  URGENT_SKIP model_skip');
        continue;
      }
      parsed.post_type = 'breaking';
      const ctx = {
        profile,
        rules,
        url: core.link,
        sourceName: core.sourceName,
        imageUrl,
        publishedAt: article.published || core.published,
        now,
        article,
      };
      let post = applyMechanicalFixes(parsed, { ...ctx, skipTitleTrim: true });
      let qa = qaPost(post, ctx);
      if (!qa.pass) {
        log(`  URGENT_QA_FAILED ${qa.problems.join(',')} | one repair retry`);
        const repaired = await callWriter(buildRepairMessage({ user: urgentUser, parsed: post, qa }));
        const parsedRepair = repaired.kind === 'ok' ? extractJson(repaired.content) : null;
        if (parsedRepair) {
          parsedRepair.post_type = 'breaking';
          const candidatePost = applyMechanicalFixes(parsedRepair, ctx);
          const candidateQa = qaPost(candidatePost, ctx);
          if (candidateQa.problems.length < qa.problems.length) {
            post = candidatePost;
            qa = candidateQa;
          }
        }
      }
      if (!qa.pass) {
        log(`  URGENT_QA_FAILED ${qa.problems.join(',')} | score ${qa.score}/${qa.possible}`);
        continue;
      }
      const entryOut = {
        title: post.title,
        category: post.category,
        post_type: post.post_type,
        importance: post.importance,
        image_url: post.image_url || '',
        source_url: post.source_url,
        sourceId: core.sourceId,
        sourceName: core.sourceName,
        origin: core.origin,
        lang: core.lang,
        dedupe_key: post.dedupe_key,
        sourceTitle: core.title,
        sourcePublished: core.published,
        writer: response.writer,
        qa: { score: qa.score, possible: qa.possible },
        urgent: true,
      };
      if (send && !noTelegram) {
        try {
          const dateLabel = profile.content.date_line ? formatJalaliDate(ctx.publishedAt || now, { timeZone: profile.timezone || 'Asia/Tehran' }) : '';
          const sent = await sendTelegram(
            {
              ...post,
              layout: profile.layout,
              tone: profile.tone,
              signature: profile.brand?.signature || '',
              date: dateLabel,
              image_url: post.image_url || '',
            },
            {
              token,
              chatId,
              label,
              baseUrl: env.TELEGRAM_API_BASE || 'https://api.telegram.org',
            }
          );
          entryOut.messageId = sent.messageId;
          entryOut.method = sent.method;
          log(`  URGENT_SENT ${sent.method} message=${sent.messageId}`);
        } catch (error) {
          log(`  URGENT_SEND_FAILED ${redact(error?.message ?? error)}`);
          continue;
        }
      } else {
        log(`  URGENT_READY category=${post.category} | QA ${qa.score}/${qa.possible} | ${post.title}`);
      }
      const dir = resolve(outDir, slot.date, `urgent-${slot.slot.replace(':', '-')}`);
      await mkdir(dir, { recursive: true });
      await writeFile(resolve(dir, 'post.json'), `${JSON.stringify({ post, qa, meta: entryOut, mode }, null, 2)}\n`, 'utf8');
      recordPublished(state, { ...entryOut, slot: slot.key, at: new Date().toISOString() });
      for (const item of entry.candidates) markSeen(state, item.keys ?? [], { sourceId: item.sourceId, title: item.title, at: now });
      addStoryIndex(state, { tokens: significantTokens(`${post.title} ${core.title}`), at: new Date().toISOString(), title: post.title, text: `${post.title} ${core.title}`, slot: slot.key });
      posts.push({ urgent: true, title: post.title, category: post.category, messageId: entryOut.messageId });
      urgentPublished = true;
    }

    state.urgentPending = remainingPending;
    // With a real 10-minute clock, keep the settle window: do not let a normal post jump ahead
    // of a hot cluster that is still waiting for its core event.
    if (effectiveSettleMs > 0 && remainingPending.length && !urgentPublished) {
      markSlot(state, slot.key, { status: 'skipped', reason: 'urgent_waiting', posts: 0 });
      pruneState(state, now);
      await saveState(stateFile, state);
      log('RESULT EMPTY reason=urgent_waiting');
      return { status: 'empty', slot: slot.key, posts: 0, failure: 'urgent_waiting' };
    }

    usableCandidates = [];
    for (const candidate of prepared) {
      if (duplicateOfStory(candidate)) {
        log(`  PLAN_SKIP story_duplicate | ${candidate.sourceName} | ${candidate.title.slice(0, 80)}`);
        markSeen(state, candidate.keys ?? [], { sourceId: candidate.sourceId, title: candidate.title, at: now });
        continue;
      }
      usableCandidates.push(candidate);
    }
    // Rank by eventfulness, then recency, so a hot Iran story is not buried under softer news.
    usableCandidates.sort((a, b) => {
      const score = (c) => (c.urgency?.hot ? 20 : 0) + (c.urgency?.major ?? 0) * 3 + (Date.parse(c.published ?? '') || 0) / 1e13;
      return score(b) - score(a);
    });
  }

  const maxQueue = Math.max(1, Number(maxCandidates) || Number(profile.diversity?.max_candidates) || 6);
  const plan = planSlotQueue({ candidates: usableCandidates, profile, state, date: slot.date, maxCandidates: maxQueue, relaxed: alwaysMode });
  log(`PLAN queue=${plan.queue.length} skipped=${plan.skipped.length} week=${plan.week}`);
  for (const item of plan.skipped.slice(0, 6)) log(`  PLAN_SKIP ${item.reason} | ${item.candidate.sourceName} | ${item.candidate.title.slice(0, 80)}`);

  if (!plan.queue.length && !posts.length) {
    markSlot(state, slot.key, { status: 'skipped', reason: 'no_candidate', posts: 0 });
    await saveState(stateFile, state);
    log('RESULT EMPTY reason=no_candidate');
    return { status: 'empty', slot: slot.key, posts: 0, failure: 'no_candidate' };
  }

  // In always-on mode, GitHub often fires the 10-minute cron only every ~45 minutes. Send up to
  // three posts per tick (never more than the hourly and daily caps) so the channel catches up.
  let maxPerSlot = Number(profile.schedule.max_posts_per_slot ?? 1);
  if (alwaysMode) {
    const nowMs = Date.parse(now);
    const hourlyCap = Number(profile.schedule.hourly_cap ?? 4);
    const lastHour = (state.published ?? []).filter((item) => {
      const at = Date.parse(item.at ?? '');
      return Number.isFinite(at) && nowMs - at >= 0 && nowMs - at < 3600000;
    }).length;
    const rawDaily = profile.schedule.daily_cap;
    const dailyCapNum = rawDaily === null || rawDaily === undefined || rawDaily === '' ? 0 : Number(rawDaily);
    const todayCount = publishedOnDate(state, slot.date).length;
    const hourlyRoom = hourlyCap > 0 ? Math.max(0, hourlyCap - lastHour) : 4;
    const dailyRoom = dailyCapNum > 0 ? Math.max(0, dailyCapNum - todayCount) : 4;
    // posts already holds an urgent post sent in this tick; add it back so the tick budget is total.
    const hourlyTotal = hourlyRoom + posts.length;
    const dailyTotal = dailyRoom + posts.length;
    // With a healthy clock (ticks <= 15 min apart) send one post per tick; when GitHub throttles
    // the clock, batch up to four posts (never above the hourly/daily caps) so the channel catches up.
    const denseClock = tickGapMs <= 15 * 60000;
    maxPerSlot = Math.max(0, Math.min(denseClock ? 1 : 4, hourlyTotal, dailyTotal));
    if (maxPerSlot <= 0) log(`ALWAYS_SKIP ${hourlyRoom <= 0 ? 'hourly_cap' : 'daily_cap'}`);
  }
  let attempts = 0;
  let lastFailure = '';

  for (const candidate of plan.queue) {
    if (posts.length >= maxPerSlot) break;
    if (!alwaysMode && publishedOnDate(state, slot.date).length >= dailyCap) break;
    attempts += 1;
    log(`ATTEMPT ${attempts} | ${candidate.sourceName} | ${candidate.title.slice(0, 90)}`);

    let article;
    if (candidate.inline?.content) {
      article = {
        title: candidate.inline.title || candidate.title,
        description: candidate.inline.description || '',
        content: candidate.inline.content,
        published: candidate.inline.published || candidate.published,
        imageUrl: candidate.inline.imageUrl || '',
        imageAlt: candidate.inline.imageAlt || '',
      };
    } else {
      try {
        const page = await fetchText(candidate.link, { redact });
        article = extractArticle(page.text, candidate.title, page.url || candidate.link);
      } catch (error) {
        const fallback = articleFromSummary(candidate);
        if (!fallback) {
          log(`  SKIP fetch_failed ${redact(error?.message ?? error)}`);
          continue;
        }
        log(`  FALLBACK_SUMMARY ${redact(error?.message ?? error)} | ${fallback.content.length} chars`);
        article = fallback;
      }
    }
    if (!article.content || article.content.length < 150) {
      const fallback = article.inline ? null : articleFromSummary(candidate);
      if (fallback) {
        log(`  FALLBACK_SUMMARY thin page | ${fallback.content.length} chars`);
        article = fallback;
      } else {
        log(`  SKIP thin ${article.content?.length ?? 0} chars`);
        markSeen(state, candidate.keys, { sourceId: candidate.sourceId, title: candidate.title, at: now });
        continue;
      }
    }

    const relevant = gate(`${article.title} ${article.content}`);
    if (!relevant.ok) {
      log(`  SKIP off_topic ${relevant.reason}`);
      markSeen(state, candidate.keys, { sourceId: candidate.sourceId, title: candidate.title, at: now });
      continue;
    }

    const verdict = profile.content.image === 'lead' ? imageVerdict(article.imageUrl, article.imageAlt) : { ok: false, reason: 'disabled' };
    const imageUrl = verdict.ok ? article.imageUrl : '';
    const baseUserMessage = buildUserMessage({
      profile,
      source: candidate,
      item: candidate,
      article,
      url: candidate.link,
      now,
      imageUrl,
      maxAgeHours: profile.content.freshness_hours,
    });
    // A retrospective piece with new reporting must be framed as a past-event story, not as breaking news.
    const userMessage = candidate.retrospective
      ? [
          baseUserMessage,
          '',
          'توجه: این گزارش دربارهٔ رویدادی است که در گذشته رخ داده، نه خبر امروز. آن را به‌عنوان خبر فوری یا اتفاق تازه ننویس و post_type را standard بگذار.',
          'اگر گزارش حاوی جزئیات، اسناد یا افشای تازه است، تیتر و متن را با تصریح به گذشته و نسبت‌دهی به منبع بنویس (مثلاً «روایت تازهٔ ... از ...» یا «جزئیات تازه از ...»). اگر نکتهٔ تازه‌ای ندارد، decision را skip بگذار.',
        ].join('\n')
      : baseUserMessage;

    const response = await callWriter(userMessage);
    if (response.kind !== 'ok') {
      lastFailure = response.kind;
      log(`  MODEL_FAILED ${response.kind} | ${MODEL_ERROR_FA[response.kind] || response.error}`);
      if (['auth', 'config', 'model', 'bad_request'].includes(response.kind)) break;
      continue;
    }

    let parsed = extractJson(response.content);
    if (!parsed) {
      log('  QA_FAILED json | پاسخ مدل JSON معتبر نبود');
      lastFailure = 'json';
      continue;
    }
    if (parsed.decision === 'skip') {
      log(`  SKIP ${parsed.reason_code || 'skip'} | ${String(parsed.reason || '').slice(0, 100)}`);
      markSeen(state, candidate.keys, { sourceId: candidate.sourceId, title: candidate.title, at: now });
      continue;
    }

    const ctx = {
      profile,
      rules,
      url: candidate.link,
      sourceName: candidate.sourceName,
      imageUrl,
      publishedAt: article.published || candidate.published,
      now,
      article,
      retrospective: Boolean(candidate.retrospective),
    };
    let post = applyMechanicalFixes(parsed, { ...ctx, skipTitleTrim: true });
    let qa = qaPost(post, ctx);

    if (!qa.pass) {
      log(`  QA_FAILED ${qa.problems.join(',')} | one repair retry`);
      const repairUser = buildRepairMessage({ user: userMessage, parsed: post, qa });
      const repaired = await callWriter(repairUser);
      const parsedRepair = repaired.kind === 'ok' ? extractJson(repaired.content) : null;
      if (parsedRepair) {
        const candidatePost = applyMechanicalFixes(parsedRepair, ctx);
        const candidateQa = qaPost(candidatePost, ctx);
        if (candidateQa.problems.length < qa.problems.length) {
          post = candidatePost;
          qa = candidateQa;
        }
      }
    }

    if (!qa.pass) {
      lastFailure = qa.problems.join(',');
      log(`  QA_FAILED ${qa.problems.join(',')} | score ${qa.score}/${qa.possible}`);
      continue;
    }

    const entry = {
      title: post.title,
      category: post.category,
      post_type: post.post_type,
      importance: post.importance,
      image_url: post.image_url || '',
      source_url: post.source_url,
      sourceId: candidate.sourceId,
      sourceName: candidate.sourceName,
      origin: candidate.origin,
      lang: candidate.lang,
      dedupe_key: post.dedupe_key,
      sourceTitle: candidate.title,
      sourcePublished: candidate.published,
      writer: response.writer,
      qa: { score: qa.score, possible: qa.possible },
    };

    if (send && !noTelegram) {
      try {
        const dateLabel = profile.content.date_line ? formatJalaliDate(ctx.publishedAt || now, { timeZone: profile.timezone || 'Asia/Tehran' }) : '';
        const sent = await sendTelegram(
          {
            ...post,
            layout: profile.layout,
            tone: profile.tone,
            signature: profile.brand?.signature || '',
            date: dateLabel,
            image_url: post.image_url || '',
          },
          {
            token,
            chatId,
            label,
            baseUrl: env.TELEGRAM_API_BASE || 'https://api.telegram.org',
          }
        );
        entry.messageId = sent.messageId;
        entry.method = sent.method;
        log(`  SENT ${sent.method} message=${sent.messageId}`);
      } catch (error) {
        lastFailure = `send:${error?.message ?? error}`;
        log(`  SEND_FAILED ${redact(error?.message ?? error)}`);
        continue;
      }
    } else {
      log(`  READY category=${post.category} | QA ${qa.score}/${qa.possible} | ${post.title}`);
    }

    const dir = resolve(outDir, slot.date, slot.slot.replace(':', '-'));
    await mkdir(dir, { recursive: true });
    const outFile = posts.length === 0 ? 'post.json' : `post-${posts.length + 1}.json`;
    await writeFile(resolve(dir, outFile), `${JSON.stringify({ post, qa, meta: entry, mode }, null, 2)}\n`, 'utf8');
    log(`  OUTBOX ${dir}`);

    recordPublished(state, { ...entry, slot: slot.key, at: new Date().toISOString() });
    addStoryIndex(state, { tokens: significantTokens(`${post.title} ${candidate.title}`), at: new Date().toISOString(), title: post.title, text: `${post.title} ${candidate.title}`, slot: slot.key });
    markSeen(state, candidate.keys, { sourceId: candidate.sourceId, title: candidate.title, at: now });
    posts.push(entry);
  }

  if (posts.length) {
    markSlot(state, slot.key, { status: 'sent', posts: posts.length, at: new Date().toISOString() });
    const cardDate = zonedParts(now, profile.timezone).dateKey;
    if (state.lastCardDate !== cardDate && token && ownerChatId) {
      const card = dailyCard(state, cardDate);
      if (card) {
        const sent = await notifyOwner({ token, chatId: ownerChatId, text: card, baseUrl: env.TELEGRAM_API_BASE || 'https://api.telegram.org' });
        if (sent.ok) {
          state.lastCardDate = cardDate;
          log('  CARD sent');
        }
      }
    }
  } else {
    markSlot(state, slot.key, { status: 'skipped', reason: lastFailure || 'no_publish', posts: 0, at: new Date().toISOString() });
    await notify(alertForFailure(lastFailure));
  }
  pruneState(state, now);
  await saveState(stateFile, state);

  if (posts.length) {
    log(`RESULT POSTS ${posts.length} | slot ${slot.key} | ${posts.map((item) => item.category).join(',')}`);
  } else {
    log(`RESULT EMPTY attempts=${attempts} reason=${lastFailure || 'no_publish'} | slot ${slot.key}`);
  }
  return { status: posts.length ? 'sent' : 'empty', slot: slot.key, posts, attempts, failure: lastFailure || '', urgent: urgentPublished };
}

function parseArgs(argv) {
  const option = (name, fallback) => {
    const index = argv.indexOf(name);
    return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
  };
  const flag = (name) => argv.includes(name);
  return {
    profileDir: option('--profile', 'profile'),
    envPath: option('--env', '.env'),
    send: flag('--send'),
    slotArg: option('--slot', ''),
    dateArg: option('--date', ''),
    now: option('--now', new Date().toISOString()),
    force: flag('--force'),
    noTelegram: flag('--no-telegram'),
    maxCandidates: Number(option('--max-candidates', '0')) || 0,
    perSource: Number(option('--per-source', '10')) || 10,
    statePath: option('--state', ''),
    outDir: option('--out', 'results'),
    trigger: option('--trigger', process.env.GITHUB_EVENT_NAME === 'schedule' ? 'schedule' : process.env.GITHUB_EVENT_NAME === 'repository_dispatch' ? 'dispatch' : 'manual'),
    externalTick: flag('--external-tick') || process.env.EXTERNAL_TICK === 'true',
    alwaysOn: flag('--always-on') || process.env.ALWAYS_ON === 'true',
    ownerPath: option('--owner', 'data/owner.json'),
  };
}

async function main() {
  try {
    const result = await runSlot(parseArgs(process.argv.slice(2)));
    process.exitCode = result.status === 'empty' ? 0 : 0;
  } catch (error) {
    if (error instanceof ProfileError) {
      console.error('PROFILE_INVALID');
      for (const line of error.errors) console.error(`  - ${line}`);
    } else {
      console.error(`FATAL ${error?.message ?? error}`);
    }
    process.exitCode = 1;
  }
}

const invokedDirectly = process.argv[1] && /run-slot\.mjs$/i.test(process.argv[1].replace(/\\/g, '/'));
if (invokedDirectly) main();
