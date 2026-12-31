import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { contentHash, canonicalOrEmpty } from './normalize.mjs';
import { slotMinutes } from './profile.mjs';

export const SEEN_RETENTION_DAYS = 30;

export function zonedParts(value, timeZone = 'Asia/Tehran') {
  const date = value instanceof Date ? value : new Date(value);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    hour,
    minute,
    minutes: hour * 60 + minute,
  };
}

function offsetMinutes(timeZone, date) {
  const parts = zonedParts(date, timeZone);
  const asUtc = Date.UTC(
    Number(parts.dateKey.slice(0, 4)),
    Number(parts.dateKey.slice(5, 7)) - 1,
    Number(parts.dateKey.slice(8, 10)),
    parts.hour,
    parts.minute
  );
  const truncated = Math.floor(date.getTime() / 60000) * 60000;
  return Math.round((asUtc - truncated) / 60000);
}

export function zonedTimeToUtc(dateKey, minutes, timeZone = 'Asia/Tehran') {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  const base = Date.UTC(year, month - 1, day, 0, 0);
  const firstOffset = offsetMinutes(timeZone, new Date(base));
  let stamp = base + (minutes - firstOffset) * 60000;
  const secondOffset = offsetMinutes(timeZone, new Date(stamp));
  if (secondOffset !== firstOffset) stamp = base + (minutes - secondOffset) * 60000;
  return new Date(stamp);
}

export function addDaysKey(dateKey, days) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function weekKey(dateKey) {
  const [year, month, day] = String(dateKey).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay(); // 0 = Sunday
  const diff = (weekday + 6) % 7; // days since Monday
  date.setUTCDate(date.getUTCDate() - diff);
  return date.toISOString().slice(0, 10);
}

export function slotKey(date, slot) {
  return `${date}T${slot}`;
}

export function resolveSlot(now, { slots = [], timeZone = 'Asia/Tehran', earlyMinutes = 5, lateMinutes = 90 } = {}) {
  const nowMs = Date.parse(String(now));
  if (!Number.isFinite(nowMs)) throw new Error('invalid now');
  const ordered = [...slots].sort((a, b) => slotMinutes(a) - slotMinutes(b));
  const local = zonedParts(nowMs, timeZone);

  for (const slot of ordered) {
    const mins = slotMinutes(slot);
    if (mins == null) continue;
    const diff = local.minutes - mins;
    if (diff >= -earlyMinutes && diff <= lateMinutes) {
      return {
        ready: true,
        date: local.dateKey,
        slot,
        key: slotKey(local.dateKey, slot),
        startsAt: zonedTimeToUtc(local.dateKey, mins, timeZone).toISOString(),
      };
    }
  }

  const upcoming = ordered.find((slot) => slotMinutes(slot) > local.minutes);
  const nextDate = upcoming ? local.dateKey : addDaysKey(local.dateKey, 1);
  const nextSlot = upcoming ?? ordered[0];
  return {
    ready: false,
    next: {
      date: nextDate,
      slot: nextSlot,
      key: slotKey(nextDate, nextSlot),
      startsAt: nextSlot ? zonedTimeToUtc(nextDate, slotMinutes(nextSlot), timeZone).toISOString() : '',
    },
  };
}

export function emptyState() {
  return { version: 1, updatedAt: '', seen: {}, slots: {}, published: [], urgentPending: [], storyIndex: [] };
}

export function normalizeState(value) {
  const base = emptyState();
  if (!value || typeof value !== 'object') return base;
  return {
    ...base,
    ...value,
    seen: value.seen && typeof value.seen === 'object' ? value.seen : {},
    slots: value.slots && typeof value.slots === 'object' ? value.slots : {},
    published: Array.isArray(value.published) ? value.published : [],
    urgentPending: Array.isArray(value.urgentPending) ? value.urgentPending : [],
    storyIndex: Array.isArray(value.storyIndex) ? value.storyIndex : [],
  };
}

export async function loadState(path) {
  try {
    return normalizeState(JSON.parse(await readFile(path, 'utf8')));
  } catch {
    return emptyState();
  }
}

export async function saveState(path, state) {
  state.updatedAt = new Date().toISOString();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

export function findSeen(state, keys = []) {
  for (const key of keys) {
    const entry = state.seen?.[key];
    if (entry) return entry;
  }
  return null;
}

export function markSeen(state, keys = [], record = {}) {
  const at = record.at || new Date().toISOString();
  for (const key of keys) {
    state.seen[key] = { at, sourceId: record.sourceId || '', title: record.title || '' };
  }
}

export function pruneState(state, now) {
  const nowMs = Date.parse(String(now));
  if (!Number.isFinite(nowMs)) return state;
  const cutoff = nowMs - SEEN_RETENTION_DAYS * 864e5;
  for (const [key, entry] of Object.entries(state.seen ?? {})) {
    const at = Date.parse(String(entry?.at ?? ''));
    if (!Number.isFinite(at) || at < cutoff) delete state.seen[key];
  }
  return state;
}

export function isSlotSettled(state, key) {
  const entry = state.slots?.[key];
  return Boolean(entry && entry.status && entry.status !== 'ready');
}

export function markSlot(state, key, record = {}) {
  state.slots[key] = { ...(state.slots[key] ?? {}), ...record, at: new Date().toISOString() };
}

export function recordPublished(state, entry) {
  state.published.push(entry);
}

export function publishedOnDate(state, date) {
  return (state.published ?? []).filter((entry) => String(entry.slot ?? '').startsWith(`${date}T`));
}

export function categoryUsage(state, { date, week }) {
  const result = { day: {}, week: {}, totalWeek: 0, domesticWeek: 0, foreignWeek: 0, sourceDay: {}, sourceWeek: {} };
  for (const entry of state.published ?? []) {
    const entryDate = String(entry.slot ?? '').slice(0, 10);
    const entryWeek = entryDate ? weekKey(entryDate) : '';
    const category = entry.category || 'unknown';
    if (entryDate === date) result.day[category] = (result.day[category] ?? 0) + 1;
    if (entryWeek === week) {
      result.week[category] = (result.week[category] ?? 0) + 1;
      result.totalWeek += 1;
      if (entry.origin === 'domestic') result.domesticWeek += 1;
      if (entry.origin === 'foreign') result.foreignWeek += 1;
      if (entry.sourceId) result.sourceWeek[entry.sourceId] = (result.sourceWeek[entry.sourceId] ?? 0) + 1;
    }
    if (entryDate === date && entry.sourceId) {
      result.sourceDay[entry.sourceId] = (result.sourceDay[entry.sourceId] ?? 0) + 1;
    }
  }
  return result;
}

export function dedupeKeyOf({ url = '', title = '' } = {}) {
  const canonical = canonicalOrEmpty(url);
  return `post-${contentHash(`${canonical}\n${title}`)}`;
}
