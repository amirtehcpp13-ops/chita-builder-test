import { fetchText, AntiBotError } from './html.mjs';

export const FEED_PATHS = ['/feed', '/feed/', '/rss', '/rss/', '/rss.xml', '/feed.xml', '/atom.xml', '/index.xml'];
const isFeed = (text) => /<(rss|feed|rdf:RDF)\b/i.test(String(text ?? '').slice(0, 5000));

export function parseCustomSource(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { kind: 'invalid', message: 'نشانی خالی است.' };
  if (/^@[A-Za-z0-9_]{3,64}$/.test(raw)) return { kind: 'telegram', username: raw.slice(1) };
  let url = raw;
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  let parsed;
  try {
    parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) throw new Error('bad');
  } catch {
    return { kind: 'invalid', message: 'نشانی معتبر نیست.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 't.me' || host === 'telegram.me') {
    const match = parsed.pathname.match(/^\/(?:s\/)?([A-Za-z0-9_]+)\/?$/);
    if (match) return { kind: 'telegram', username: match[1] };
    return { kind: 'invalid', message: 'نام کاربری کانال تلگرام معتبر نیست.' };
  }
  if (!parsed.hostname.includes('.')) return { kind: 'invalid', message: 'نشانی معتبر نیست.' };
  return { kind: 'url', url: parsed.toString() };
}

export async function checkCustomSource(input, { fetchImpl = fetchText, timeout = 15000, telegramBase = 'https://t.me' } = {}) {
  const parsed = parseCustomSource(input);
  if (parsed.kind === 'invalid') return { ok: false, kind: 'invalid', message: parsed.message };

  if (parsed.kind === 'telegram') {
    try {
      const result = await fetchImpl(`${telegramBase}/s/${parsed.username}`, {
        accept: 'text/html',
        timeout,
        minIntervalMs: 0,
        maxAttempts: 1,
      });
      const messages = (result.text.match(/tgme_widget_message_wrap/g) || []).length;
      if (messages > 0) {
        return {
          ok: true,
          kind: 'telegram',
          username: parsed.username,
          feedUrl: `https://t.me/${parsed.username}`,
          status: result.status,
          messages,
        };
      }
      return {
        ok: false,
        kind: 'telegram_closed',
        username: parsed.username,
        status: result.status,
        message: 'کانال عمومی با پیش‌نمایش باز پیدا نشد؛ کانال خصوصی یا بستهٔ پیش‌نمایش قابل خواندن نیست.',
      };
    } catch (error) {
      if (error instanceof AntiBotError) {
        return { ok: false, kind: 'blocked', status: error.status, message: 'تلگرام جلوی درخواست را گرفت.' };
      }
      return { ok: false, kind: 'error', message: String(error?.message ?? error).slice(0, 120) };
    }
  }

  const tryFetch = async (url, accept) => {
    try {
      const result = await fetchImpl(url, { accept, timeout, minIntervalMs: 300, maxAttempts: 1 });
      return { ok: true, ...result };
    } catch (error) {
      return { ok: false, error };
    }
  };
  const feedAccept = 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*';
  const first = await tryFetch(parsed.url, feedAccept);
  if (first.ok && isFeed(first.text)) {
    return { ok: true, kind: 'feed', feedUrl: parsed.url, status: first.status, discovered: 'direct' };
  }
  if (!first.ok && first.error instanceof AntiBotError) {
    return { ok: false, kind: 'blocked', status: first.error.status, message: 'این سایت درخواست ساده را با دیوار ضدربات رد کرد.' };
  }

  if (first.ok && first.text) {
    const linkTag = first.text.match(/<link\b[^>]*type=["']application\/(?:rss|atom)\+xml["'][^>]*>/i);
    const href = linkTag?.[0].match(/href=["']([^"']+)["']/i)?.[1];
    if (href) {
      let feedUrl = '';
      try {
        feedUrl = new URL(href, first.url || parsed.url).toString();
      } catch {
        feedUrl = '';
      }
      if (feedUrl) {
        const found = await tryFetch(feedUrl, feedAccept);
        if (found.ok && isFeed(found.text)) {
          return { ok: true, kind: 'feed', feedUrl, status: found.status, discovered: 'link' };
        }
      }
    }
  }

  let origin = '';
  try {
    origin = new URL(parsed.url).origin;
  } catch {
    origin = '';
  }
  for (const path of FEED_PATHS) {
    if (!origin) break;
    const candidate = new URL(path, origin).toString();
    if (candidate === parsed.url) continue;
    const probed = await tryFetch(candidate, feedAccept);
    if (probed.ok && isFeed(probed.text)) {
      return { ok: true, kind: 'feed', feedUrl: candidate, status: probed.status, discovered: 'probe' };
    }
  }

  if (!first.ok) {
    const status = Number(String(first.error?.message ?? '').match(/HTTP (\d{3})/)?.[1] ?? 0);
    return { ok: false, kind: 'blocked', status, message: 'سایت جواب نداد یا دسترسی را رد کرد.' };
  }
  return { ok: false, kind: 'no_feed', status: first.status, message: 'فید عمومی پیدا نشد؛ این سایت برای منبع خبری مناسب نیست.' };
}
