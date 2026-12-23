import { zonedParts, zonedTimeToUtc } from './store.mjs';

// A fixed mid-January date is enough: Tehran has no daylight saving time.
const REF_DATE = '2026-01-15';

export function slotToCron(slot, timeZone = 'Asia/Tehran') {
  const match = String(slot ?? '').trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return '';
  const local = Number(match[1]) * 60 + Number(match[2]);
  const utc = zonedParts(zonedTimeToUtc(REF_DATE, local, timeZone), 'UTC');
  return `${utc.minute} ${utc.hour} * * *`;
}

export function cronLines(slots, timeZone = 'Asia/Tehran') {
  const lines = [];
  for (const slot of slots ?? []) {
    const line = slotToCron(slot, timeZone);
    if (line && !lines.includes(line)) lines.push(line);
  }
  return lines;
}

export function cronBlock(slots, timeZone = 'Asia/Tehran') {
  return cronLines(slots, timeZone)
    .map((line) => `    - cron: '${line}'`)
    .join('\n');
}
