import { createHash } from 'node:crypto';

const TRACKING = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'source', '_hsenc', '_hsmi',
]);

export function canonicalUrl(raw) {
  const u = new URL(String(raw));
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  for (const key of [...u.searchParams.keys()]) {
    if (TRACKING.has(key.toLowerCase())) u.searchParams.delete(key);
  }
  u.searchParams.sort();
  const path = u.pathname.replace(/\/+$/, '') || '/';
  const query = u.searchParams.toString();
  return `${u.protocol}//${u.host}${path}${query ? `?${query}` : ''}`;
}

export function canonicalOrEmpty(url) {
  try {
    return canonicalUrl(url);
  } catch {
    return '';
  }
}

export function canonicalEqual(left, right) {
  const a = canonicalOrEmpty(left);
  const b = canonicalOrEmpty(right);
  return Boolean(a) && a === b;
}

export function contentHash(text) {
  const normalized = String(text ?? '').replace(/\s+/g, ' ').trim();
  return createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

export function dedupeKeys({ url = '', title = '' } = {}) {
  const keys = [];
  const canonical = canonicalOrEmpty(url);
  if (canonical) keys.push(`url:${contentHash(canonical)}`);
  const normalizedTitle = String(title ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (normalizedTitle.length >= 12) keys.push(`title:${contentHash(normalizedTitle)}`);
  return keys;
}

const DAY_MS = 864e5;

export function freshness(publishedAt, now, { maxAgeHours = 72, maxFutureHours = 24 } = {}) {
  const published = Date.parse(String(publishedAt ?? ''));
  if (!Number.isFinite(published)) return { ok: false, reason: 'no_date', ageHours: null, maxAgeHours };
  const nowMs = Date.parse(String(now));
  if (!Number.isFinite(nowMs)) throw new Error('invalid now');
  const ageHours = Math.round(((nowMs - published) / 36e5) * 10) / 10;
  if (ageHours < -maxFutureHours) return { ok: false, reason: 'bad_date', ageHours, maxAgeHours };
  if (ageHours > maxAgeHours) return { ok: false, reason: 'stale', ageHours, maxAgeHours };
  return { ok: true, reason: 'ok', ageHours, maxAgeHours };
}

export function earliestDate(...values) {
  const parsed = [];
  for (const value of values) {
    const text = String(value ?? '').trim();
    const ms = Date.parse(text);
    if (!Number.isFinite(ms)) continue;
    parsed.push({ ms, precise: !/^\d{4}-\d{2}-\d{2}$/.test(text) });
  }
  const preciseDays = new Set(parsed.filter((entry) => entry.precise).map((entry) => Math.floor(entry.ms / DAY_MS)));
  const pool = parsed.filter((entry) => entry.precise || !preciseDays.has(Math.floor(entry.ms / DAY_MS)));
  if (!pool.length) return '';
  return new Date(Math.min(...pool.map((entry) => entry.ms))).toISOString();
}
