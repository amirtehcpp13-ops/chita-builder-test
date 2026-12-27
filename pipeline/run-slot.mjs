import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadEnv, makeRedactor, fetchText, extractArticle, imageVerdict, extractJson } from './html.mjs';
import { loadProfile, ProfileError, slotMinutes } from './profile.mjs';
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

  let slot;
  if (slotArg) {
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
  const alreadyToday = publishedOnDate(state, slot.date).length;
  if (alreadyToday >= dailyCap) {
    log(`DAILY_CAP_REACHED ${alreadyToday}/${dailyCap}`);
    markSlot(state, slot.key, { status: 'skipped', reason: 'daily_cap', posts: 0 });
    await saveState(stateFile, state);
    return { status: 'daily_cap', slot: slot.key, posts: 0 };
  }

  const maxQueue = Math.max(1, Number(maxCandidates) || Number(profile.diversity?.max_candidates) || 6);
  const plan = planSlotQueue({ candidates, profile, state, date: slot.date, maxCandidates: maxQueue });
  log(`PLAN queue=${plan.queue.length} skipped=${plan.skipped.length} week=${plan.week}`);
  for (const item of plan.skipped.slice(0, 6)) log(`  PLAN_SKIP ${item.reason} | ${item.candidate.sourceName} | ${item.candidate.title.slice(0, 80)}`);

  if (!plan.queue.length) {
    markSlot(state, slot.key, { status: 'skipped', reason: 'no_candidate', posts: 0 });
    await saveState(stateFile, state);
    log('RESULT EMPTY reason=no_candidate');
    return { status: 'empty', slot: slot.key, posts: 0 };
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

  const maxPerSlot = Number(profile.schedule.max_posts_per_slot ?? 1);
  const posts = [];
  let attempts = 0;
  let lastFailure = '';

  for (const candidate of plan.queue) {
    if (posts.length >= maxPerSlot) break;
    if (publishedOnDate(state, slot.date).length >= dailyCap) break;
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
        log(`  SKIP fetch_failed ${redact(error?.message ?? error)}`);
        continue;
      }
    }
    if (!article.content || article.content.length < 150) {
      log(`  SKIP thin ${article.content?.length ?? 0} chars`);
      markSeen(state, candidate.keys, { sourceId: candidate.sourceId, title: candidate.title, at: now });
      continue;
    }

    const relevant = gate(`${article.title} ${article.content}`);
    if (!relevant.ok) {
      log(`  SKIP off_topic ${relevant.reason}`);
      markSeen(state, candidate.keys, { sourceId: candidate.sourceId, title: candidate.title, at: now });
      continue;
    }

    const verdict = profile.content.image === 'lead' ? imageVerdict(article.imageUrl, article.imageAlt) : { ok: false, reason: 'disabled' };
    const imageUrl = verdict.ok ? article.imageUrl : '';
    const userMessage = buildUserMessage({
      profile,
      source: candidate,
      item: candidate,
      article,
      url: candidate.link,
      now,
      imageUrl,
      maxAgeHours: profile.content.freshness_hours,
    });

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
        const sent = await sendTelegram(
          { ...post, layout: profile.layout, tone: profile.tone, image_url: post.image_url || '' },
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
    await writeFile(resolve(dir, 'post.json'), `${JSON.stringify({ post, qa, meta: entry, mode }, null, 2)}\n`, 'utf8');
    log(`  OUTBOX ${dir}`);

    recordPublished(state, { ...entry, slot: slot.key, at: new Date().toISOString() });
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
  return { status: posts.length ? 'sent' : 'empty', slot: slot.key, posts, attempts, failure: lastFailure || '' };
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
