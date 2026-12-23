import { canonicalUrl, freshness, dedupeKeys } from './normalize.mjs';
import { fetchText, parseFeed } from './html.mjs';
import { findSeen } from './store.mjs';
import { buildRelevanceGate } from './relevance.mjs';
import { collectTelegramCandidates } from './telegram-source.mjs';

export async function collectCandidates({
  profile,
  sources = [],
  state,
  now,
  perSource = 10,
  maxAgeHours,
  fetchImpl = fetchText,
  redact = (value) => String(value ?? '').slice(0, 200),
}) {
  const gate = buildRelevanceGate(profile);
  const categoryIds = new Set((profile.categories ?? []).map((category) => category.id));
  const limit = Number(maxAgeHours ?? profile.content?.freshness_hours ?? 72);
  const stats = { sources: 0, items: 0, stale: 0, noDate: 0, nonRelevant: 0, duplicate: 0, kept: 0, errors: [] };
  const candidates = [];
  const seenThisRun = new Set();

  for (const source of sources) {
    if (!source || source.enabled === false) continue;
    if (source.type === 'telegram_channel' || source.username) {
      const result = await collectTelegramCandidates({ source, profile, state, now, maxAgeHours: limit, perSource, fetchImpl, redact });
      stats.sources += result.stats.sources;
      stats.items += result.stats.items;
      stats.stale += result.stats.stale;
      stats.noDate += result.stats.noDate;
      stats.nonRelevant += result.stats.nonRelevant;
      stats.duplicate += result.stats.duplicate;
      stats.errors.push(...result.stats.errors);
      candidates.push(...result.candidates);
      continue;
    }
    if (!source.feed_url) continue;
    stats.sources += 1;
    let feed;
    try {
      feed = await fetchImpl(source.feed_url, {
        accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
        redact,
      });
    } catch (error) {
      stats.errors.push({ source: source.id, error: String(error?.message ?? error) });
      continue;
    }

    const items = parseFeed(feed.text).slice(0, perSource);
    stats.items += items.length;

    for (const item of items) {
      const gateFresh = freshness(item.published, now, { maxAgeHours: limit });
      if (!gateFresh.ok) {
        if (gateFresh.reason === 'no_date' || gateFresh.reason === 'bad_date') stats.noDate += 1;
        else stats.stale += 1;
        continue;
      }

      let canonical;
      try {
        canonical = canonicalUrl(item.link);
      } catch {
        stats.noDate += 1;
        continue;
      }
      if (seenThisRun.has(canonical)) {
        stats.duplicate += 1;
        continue;
      }
      const keys = dedupeKeys({ url: canonical, title: item.title });
      if (findSeen(state, keys)) {
        stats.duplicate += 1;
        continue;
      }

      const text = `${item.title} ${item.summary}`;
      if (text.trim().length >= 30 && !gate(text).ok) {
        stats.nonRelevant += 1;
        continue;
      }

      seenThisRun.add(canonical);
      const sourceCategories = (source.categories ?? []).filter((category) => categoryIds.has(category));
      candidates.push({
        sourceId: source.id,
        sourceName: source.name || source.id,
        origin: source.origin,
        lang: source.lang,
        sourceCategories,
        categoryHint: sourceCategories[0] ?? null,
        title: item.title,
        link: item.link,
        canonical,
        published: item.published,
        summary: item.summary,
        ageHours: gateFresh.ageHours,
        keys,
      });
    }
  }

  candidates.sort((left, right) => (left.ageHours ?? 999) - (right.ageHours ?? 999));
  stats.kept = candidates.length;
  return { candidates, stats };
}
