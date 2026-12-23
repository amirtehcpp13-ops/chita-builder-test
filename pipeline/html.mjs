import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36';
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export async function loadEnv(path) {
  const env = {};
  let raw = '';
  try {
    raw = await readFile(path, 'utf8');
  } catch {
    return { ...process.env };
  }
  for (const line of raw.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index < 1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return { ...process.env, ...env };
}

export function makeRedactor(env) {
  const secrets = Object.entries(env ?? {})
    .filter(([key, value]) => /KEY|TOKEN|SECRET|PASSWORD/i.test(key) && typeof value === 'string' && value.length >= 8)
    .map(([, value]) => value);
  return (input) => {
    let out = String(input ?? '');
    for (const secret of secrets) if (out.includes(secret)) out = out.split(secret).join('***');
    return out.replace(/\s+/g, ' ').trim().slice(0, 300);
  };
}

export function decodeEntities(input) {
  let out = String(input ?? '').replace(/<!\[CDATA\[|\]\]>/g, '');
  out = out.replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
  out = out.replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)));
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
    hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”',
  };
  return out.replace(/&([a-z]+);/gi, (match, name) => named[name.toLowerCase()] ?? match);
}

export function stripHtml(input) {
  return decodeEntities(
    String(input ?? '')
      .replace(/<!\[CDATA\[|\]\]>/g, ' ')
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  ).replace(/\s+/g, ' ').trim();
}

export function pickTag(block, name) {
  const match = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return match?.[1] ?? '';
}

export function parseFeed(xml) {
  const blocks = [
    ...[...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((match) => match[0]),
    ...[...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)].map((match) => match[0]),
  ];
  return blocks
    .map((block) => {
      const title = stripHtml(pickTag(block, 'title'));
      let link = stripHtml(pickTag(block, 'link'));
      const alternate =
        block.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i) ||
        block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["']/i);
      if (alternate) link = alternate[1];
      if (!link) link = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/i)?.[1] ?? '';
      const publishedRaw = stripHtml(pickTag(block, 'pubDate') || pickTag(block, 'published'));
      const updatedRaw = stripHtml(pickTag(block, 'updated'));
      const summary = stripHtml(
        pickTag(block, 'description') ||
          pickTag(block, 'summary') ||
          pickTag(block, 'content:encoded') ||
          pickTag(block, 'content')
      );
      const media = [...block.matchAll(/<(?:media:content|media:thumbnail)\b[^>]*>/gi)]
        .map((match) => match[0].match(/\burl=["']([^"']+)["']/i)?.[1])
        .filter(Boolean);
      const enclosure = block.match(/<enclosure\b[^>]*url=["']([^"']+)["'][^>]*>/i)?.[1];
      const inline = block.match(/<img\b[^>]*src=["']([^"']+)["']/i)?.[1];
      return {
        title,
        link,
        published: publishedRaw || updatedRaw,
        updated: updatedRaw,
        summary,
        images: [...new Set([...media, enclosure, inline].filter(Boolean))],
      };
    })
    .filter((item) => item.title && item.link);
}

const ANTIBOT_MARKERS = [
  'just a moment', 'attention required', 'cf-chl', 'challenge-platform', 'captcha',
  'ddos-guard', 'network security', 'whoa there, pardner', 'access denied', 'bot verification',
];

export class AntiBotError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'AntiBotError';
    this.status = status;
  }
}

export function looksLikeAntiBot(status, body, headers) {
  if (status === 429) return true;
  if (status !== 403 && status !== 503) return false;
  const get = (name) => (typeof headers?.get === 'function' ? headers.get(name) : '');
  if (get('cf-ray') || /cloudflare|ddos-guard/i.test(get('server') ?? '')) return true;
  const head = String(body ?? '').slice(0, 20000).toLowerCase();
  return ANTIBOT_MARKERS.some((marker) => head.includes(marker));
}

let defaultMinIntervalMs = 1200;
const HOST_LAST_AT = new Map();
const sleepMs = (ms) => new Promise((done) => setTimeout(done, ms));

export function configureFetch({ minIntervalMs } = {}) {
  if (minIntervalMs != null) defaultMinIntervalMs = Math.max(0, Number(minIntervalMs) || 0);
}

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

async function paceHost(host, minIntervalMs) {
  if (!host || !minIntervalMs) return;
  const now = Date.now();
  const last = HOST_LAST_AT.get(host) ?? -Infinity;
  const wait = last + minIntervalMs - now;
  HOST_LAST_AT.set(host, Math.max(now, last + minIntervalMs));
  if (wait > 0) await sleepMs(wait);
}

async function readLimited(response, maxBytes) {
  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error(`response larger than ${maxBytes} bytes`);
    return text;
  }
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`response larger than ${maxBytes} bytes`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function fetchText(url, {
  accept = 'text/html',
  timeout = 30000,
  redact = (value) => String(value ?? '').slice(0, 200),
  fetchImpl = fetch,
  minIntervalMs,
  maxAttempts = 2,
  retryDelayMs = 1500,
  maxBytes = 8_000_000,
} = {}) {
  const interval = minIntervalMs ?? defaultMinIntervalMs;
  const host = hostOf(url);
  const attempts = Math.max(1, Number(maxAttempts) || 1);

  for (let attempt = 1; ; attempt += 1) {
    await paceHost(host, interval);
    let response;
    try {
      response = await fetchImpl(url, {
        headers: { 'user-agent': UA, accept },
        signal: AbortSignal.timeout(timeout),
        redirect: 'follow',
      });
    } catch (error) {
      if (attempt >= attempts) throw error;
      await sleepMs(retryDelayMs * attempt);
      continue;
    }

    const text = await readLimited(response, maxBytes);
    if (looksLikeAntiBot(response.status, text, response.headers)) {
      throw new AntiBotError(`anti-bot wall (HTTP ${response.status})`, response.status);
    }
    if (!response.ok) {
      const transient = response.status >= 500 && response.status !== 503;
      if (transient && attempt < attempts) {
        await sleepMs(retryDelayMs * attempt);
        continue;
      }
      throw new Error(`HTTP ${response.status} ${redact(text).slice(0, 120)}`);
    }
    return { text, url: response.url || url, status: response.status };
  }
}

export function extractMeta(html) {
  const meta = {};
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = {};
    for (const match of tag[0].matchAll(/([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs[match[1].toLowerCase()] = match[2] ?? match[3] ?? '';
    }
    const key = (attrs.property || attrs.name || '').toLowerCase();
    if (key && attrs.content) meta[key] = decodeEntities(attrs.content);
  }
  const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  if (!meta['og:title'] && titleTag) meta['og:title'] = stripHtml(titleTag);
  return meta;
}

export function extractJsonLd(html) {
  const values = [];
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      values.push(JSON.parse(decodeEntities(match[1].trim())));
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }
  return values;
}

export function findDeep(value, key, depth = 0) {
  if (depth > 6 || value == null) return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findDeep(item, key, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (typeof value === 'object') {
    if (typeof value[key] === 'string' && value[key].trim()) return value[key];
    for (const item of Object.values(value)) {
      const found = findDeep(item, key, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

export function findImage(value, depth = 0) {
  if (depth > 6 || value == null) return '';
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findImage(item, depth + 1);
      if (found) return found;
    }
    return '';
  }
  if (typeof value === 'object') {
    if (typeof value.image === 'string') return value.image;
    if (Array.isArray(value.image) && typeof value.image[0] === 'string') return value.image[0];
    if (value.image && typeof value.image.url === 'string') return value.image.url;
    for (const item of Object.values(value)) {
      const found = findImage(item, depth + 1);
      if (found) return found;
    }
  }
  return '';
}

const BOILERPLATE = [
  /^Subscribe/i, /^Sign in/i, /^Register/i, /^Latest News/i, /^Back to homepage/i,
  /^Newsletters/i, /^Search/i, /^Toggle/i, /^Advertisement/i, /^Share this/i, /^Comments?$/i,
];
const isBodyParagraph = (text) => text.length >= 60 && !BOILERPLATE.some((pattern) => pattern.test(text));

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 864e5;

function pickPublishedDate(values) {
  const valid = values.map((value) => String(value ?? '').trim()).filter((value) => value && Number.isFinite(Date.parse(value)));
  const first = valid[0] || '';
  if (!first || !DATE_ONLY.test(first)) return first;
  const firstDay = Math.floor(Date.parse(first) / DAY_MS);
  const clocked = valid.find((value) => !DATE_ONLY.test(value) && Math.floor(Date.parse(value) / DAY_MS) === firstDay);
  return clocked || first;
}

export function extractArticle(html, fallbackTitle = '', baseUrl = '') {
  const meta = extractMeta(html);
  const jsonLd = extractJsonLd(html);
  const title = meta['og:title'] || findDeep(jsonLd, 'headline') || fallbackTitle;
  const description = meta['og:description'] || findDeep(jsonLd, 'description') || '';
  const published = pickPublishedDate([meta['article:published_time'], meta['date'], findDeep(jsonLd, 'datePublished')]);
  let imageUrl = meta['og:image'] || meta['twitter:image'] || findImage(jsonLd) || '';
  if (Array.isArray(imageUrl)) imageUrl = imageUrl[0] || '';
  const imageAlt = meta['og:image:alt'] || meta['twitter:image:alt'] || '';
  let content = findDeep(jsonLd, 'articleBody') || '';

  if (!content) {
    const container = html.search(/<div\b[^>]*class=["'][^"']*entry-content[^"']*["'][^>]*>/i);
    const articleEnd = container >= 0 ? html.indexOf('</article>', container) : -1;
    const slice = container >= 0 ? html.slice(container, articleEnd > container ? articleEnd : Math.min(html.length, container + 120000)) : html;
    content = [...slice.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((match) => stripHtml(match[1]))
      .filter(isBodyParagraph)
      .join('\n\n');
  }

  return {
    title: stripHtml(title),
    description: stripHtml(description),
    published,
    imageUrl,
    imageAlt,
    content: content.replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000),
    meta,
    jsonLd,
  };
}

const FORBIDDEN_IMAGE = /(getty|shutterstock|istock|depositphotos|alamy|(?:^|[/_?&.-])(?:stock|logo|avatar|icon|favicon|sprite|banner)(?:[._/?&=-]|$)|tracking|pixel)/i;
const SMALL_IMAGE = /(?:^|[/_?&])(?:40|64|100|128|150|200|258|300)x(?:40|64|100|128|150|200|258|300)(?:[._/?&]|$)/i;

export function imageVerdict(url, alt = '') {
  if (!url) return { ok: false, reason: 'no_image' };
  if (!/^https:\/\//i.test(url)) return { ok: false, reason: 'not_https' };
  try {
    new URL(url);
  } catch {
    return { ok: false, reason: 'bad_url' };
  }
  if (FORBIDDEN_IMAGE.test(url)) return { ok: false, reason: 'forbidden_url' };
  if (/\b(logo|avatar|icon)\b|stock photo|getty|shutterstock/i.test(alt)) return { ok: false, reason: 'forbidden_alt' };
  if (SMALL_IMAGE.test(url)) return { ok: false, reason: 'too_small' };
  return { ok: true, reason: 'ok' };
}

export function clampText(value, maxChars = 0) {
  const text = String(value ?? '');
  const limit = Number(maxChars) || 0;
  if (limit <= 0 || text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const boundary = cut.search(/\s+\S*$/);
  return `${(boundary > limit * 0.6 ? cut.slice(0, boundary) : cut).trimEnd()} …`;
}

export function extractJson(text) {
  if (!text) return null;
  let value = String(text).trim();
  // Some reasoning models (MiniMax, GLM, DeepSeek) leak their chain of thought inline.
  value = value.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const openThink = value.lastIndexOf('<think>');
  if (openThink >= 0) value = value.slice(0, openThink).trim();
  const fence = value.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) value = fence[1].trim();
  const start = value.indexOf('{');
  const end = value.lastIndexOf('}');
  if (start >= 0 && end > start) value = value.slice(start, end + 1);
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function writeFileSafe(dir, name, content) {
  return writeFile(resolve(dir, name), content, 'utf8');
}
