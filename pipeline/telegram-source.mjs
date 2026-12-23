import { canonicalUrl, dedupeKeys, freshness } from './normalize.mjs';
import { fetchText, decodeEntities } from './html.mjs';
import { findSeen } from './store.mjs';

function stripTags(html) {
  return decodeEntities(
    String(html ?? '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<tg-emoji[^>]*>([\s\S]*?)<\/tg-emoji>/gi, '$1')
      .replace(/<i class="emoji"[^>]*>([\s\S]*?)<\/i>/gi, '$1')
      .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '$2')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function parseTelegramChannel(html, username = '') {
  const parts = String(html ?? '').split(/<div class="tgme_widget_message_wrap/).slice(1);
  const messages = [];
  for (const part of parts) {
    const postMatch = part.match(/data-post="([^"]+)"/);
    if (!postMatch) continue;
    const [channel, postId] = postMatch[1].split('/');
    const textMatch = part.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const rawText = textMatch?.[1] ?? '';
    const text = stripTags(rawText);
    if (!text) continue;
    const timeMatch = part.match(/<time datetime="([^"]+)"/i);
    const images = [...part.matchAll(/tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/g)].map((match) =>
      match[1].startsWith('//') ? `https:${match[1]}` : match[1]
    );
    const links = [...rawText.matchAll(/href="([^"]+)"/g)].map((match) => decodeEntities(match[1])).filter((href) => /^https?:\/\//i.test(href));
    const external = links.filter((href) => !/^https?:\/\/(?:t\.me|telegram\.me|telegram\.org|www\.telegram\.org)\//i.test(href));
    messages.push({
      channel: channel || username,
      postId,
      postUrl: `https://t.me/${channel || username}/${postId}`,
      text,
      published: timeMatch?.[1] ?? '',
      images,
      links,
      externalLink: external[0] ?? '',
    });
  }
  return messages;
}

export async function collectTelegramCandidates({
  source,
  profile,
  state,
  now,
  maxAgeHours,
  perSource = 12,
  fetchImpl = fetchText,
  redact = (value) => String(value ?? '').slice(0, 200),
}) {
  const stats = { sources: 0, items: 0, stale: 0, noDate: 0, nonRelevant: 0, duplicate: 0, kept: 0, errors: [] };
  const candidates = [];
  const username = String(source.username ?? '').replace(/^@/, '');
  if (!username) return { candidates, stats };
  stats.sources = 1;
  let page;
  try {
    page = await fetchImpl(`https://t.me/s/${username}`, { accept: 'text/html', redact });
  } catch (error) {
    stats.errors.push({ source: source.id, error: String(error?.message ?? error) });
    return { candidates, stats };
  }
  const messages = parseTelegramChannel(page.text, username).slice(-perSource);
  stats.items = messages.length;
  const categoryIds = new Set((profile.categories ?? []).map((category) => category.id));
  const seenThisRun = new Set();

  for (const message of messages) {
    const gate = freshness(message.published, now, { maxAgeHours });
    if (!gate.ok) {
      if (gate.reason === 'no_date' || gate.reason === 'bad_date') stats.noDate += 1;
      else stats.stale += 1;
      continue;
    }
    const link = message.externalLink || message.postUrl;
    let canonical;
    try {
      canonical = canonicalUrl(link);
    } catch {
      stats.noDate += 1;
      continue;
    }
    if (seenThisRun.has(canonical)) {
      stats.duplicate += 1;
      continue;
    }
    const title = message.text.split('\n')[0].replace(/\s+/g, ' ').trim().slice(0, 110);
    const keys = dedupeKeys({ url: canonical, title });
    if (findSeen(state, keys)) {
      stats.duplicate += 1;
      continue;
    }
    seenThisRun.add(canonical);
    const sourceCategories = (source.categories ?? []).filter((category) => categoryIds.has(category));
    candidates.push({
      sourceId: source.id,
      sourceName: source.name || username,
      origin: source.origin,
      lang: source.lang,
      sourceCategories,
      categoryHint: sourceCategories[0] ?? null,
      title,
      link,
      canonical,
      published: message.published,
      summary: message.text.slice(0, 400),
      ageHours: gate.ageHours,
      keys,
      inline: message.externalLink
        ? null
        : {
            title,
            description: '',
            content: message.text,
            published: message.published,
            imageUrl: message.images[0] ?? '',
            imageAlt: '',
          },
    });
  }
  return { candidates, stats };
}
