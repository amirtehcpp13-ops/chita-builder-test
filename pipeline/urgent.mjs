import { contentHash } from './normalize.mjs';

// Primary-event words: the news itself is the event (war, strike, quake...).
export const CORE_KEYWORDS = [
  'جنگ', 'حمله', 'موشک', 'موشک‌باران', 'راکت', 'انفجار', 'ترور', 'کودتا', 'زلزله', 'سونامی',
  'سیل', 'آتش‌سوزی', 'گروگان', 'سقوط هواپیما', 'تصادف قطار', 'هسته‌ای', 'اتمی', 'اشغال', 'بمباران',
  'آتش‌بس', 'برکنار', 'استعفا', 'شلیک', 'تیراندازی', 'کشته', 'زخمی', 'پهپاد',
  'war', 'invasion', 'invade', 'strike', 'strikes', 'airstrike', 'missile', 'rocket', 'explosion',
  'blast', 'assassination', 'coup', 'earthquake', 'tsunami', 'flood', 'hostage', 'plane crash',
  'derailment', 'nuclear', 'attack', 'attacks', 'killed', 'dead', 'ceasefire', 'resign', 'resigns',
  'ousted', 'captured', 'shooting', 'shot',
];

// Consequence words: a reaction or side effect of an event, not the event itself.
export const CONSEQUENCE_KEYWORDS = [
  'حریم هوایی', 'مرز', 'پرواز', 'لغو', 'تعلیق', 'بیانیه', 'واکنش', 'محکوم', 'تسلیت', 'بازار',
  'سهام', 'قیمت', 'هشدار', 'در پی', 'پس از', 'در واکنش', 'خاموشی', 'قطعی',
  'airspace', 'border', 'flights', 'suspend', 'suspends', 'condemn', 'statement', 'market',
  'shares', 'condolence', 'in response', 'warning', 'outage',
];

// A follow-up that confirms, denies or adds a new number/statement is a real update, not a repeat.
export const UPDATE_MARKERS = [
  'تکذیب', 'تایید', 'رد کرد', 'رد شد', 'رسمی', 'غیررسمی', 'غیر رسمی', 'اعلام کرد', 'اعلام شد',
  'واکنش', 'بیانیه', 'مسئولیت', 'برعهده', 'کشته', 'زخمی', 'مجروح', 'آمار', 'تعداد', 'افزایش',
  'کاهش', 'توافق', 'آتش‌بس', 'آتش بس', 'استعفا', 'برکنار', 'confirm', 'confirms', 'confirmed',
  'denies', 'denied', 'deny', 'official', 'officially', 'claims', 'killed', 'wounded', 'casualties',
];

const STOPWORDS = new Set([
  'و', 'در', 'به', 'از', 'با', 'که', 'این', 'آن', 'برای', 'تا', 'بر', 'را', 'هم', 'یا', 'اما', 'ولی',
  'پس', 'هر', 'همه', 'یک', 'دو', 'سه', 'چند', 'بین', 'روی', 'زیر', 'پیش', 'شده', 'شد', 'شدند', 'کرد',
  'کردند', 'می‌شود', 'میشود', 'می‌کند', 'میکند', 'است', 'هستند', 'بود', 'بودند', 'نیست', 'دارد',
  'دارند', 'می‌گوید', 'میگوید', 'گفت', 'گفتند', 'علیه', 'درباره', 'طی', 'امروز', 'دیروز', 'فردا',
  'اکنون', 'حالا', 'خبر', 'گزارش', 'تصویر', 'ویدئو', 'ویدیو', 'فیلم', 'عکس', 'جدید', 'تازه', 'مهم',
  'بیشتر', 'کمتر', 'بسیار', 'خیلی', 'چه', 'چی', 'کجا', 'کی', 'آیا', 'نه', 'بله', 'من', 'تو', 'او',
  'ما', 'شما', 'آنها', 'اینها', 'خود', 'دیگر', 'نیز', 'فقط', 'حتی', 'اگر', 'چون', 'زیرا', 'وقتی',
  'هنگام', 'زمان', 'سال', 'ماه', 'روز', 'ساعت', 'دقیقه', 'هفته', 'شنبه', 'یکشنبه', 'دوشنبه',
  'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'کشور', 'کشورها', 'جهان', 'منطقه', 'مردم', 'دولت',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'has', 'have', 'had',
  'will', 'would', 'can', 'could', 'says', 'said', 'after', 'before', 'over', 'under', 'into', 'about',
  'more', 'most', 'than', 'then', 'they', 'their', 'them', 'his', 'her', 'its', 'our', 'your', 'you',
  'we', 'he', 'she', 'it', 'is', 'be', 'been', 'being', 'on', 'in', 'at', 'to', 'of', 'as', 'by', 'or',
  'an', 'not', 'no', 'new', 'amid', 'against', 'warns', 'warning', 'live', 'updates', 'update',
  'video', 'photos', 'news', 'report', 'reports', 'world', 'today', 'yesterday', 'tomorrow', 'week',
  'day', 'year', 'month', 'time', 'may', 'might', 'also', 'but', 'just', 'up', 'down', 'out', 'off',
  'who', 'what', 'when', 'where', 'why', 'how', 'says', 'say',
]);

export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[ةۀ]/g, 'ه')
    .replace(/[\u064B-\u065F\u0670\u200c\u200f\u200e]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function significantTokens(value, { max = 40 } = {}) {
  const out = [];
  const seen = new Set();
  for (const token of normalizeText(value).split(' ')) {
    if (!token || token.length < 3) continue;
    if (/^\d+$/.test(token)) continue;
    if (STOPWORDS.has(token)) continue;
    if (seen.has(token)) continue;
    seen.add(token);
    out.push(token);
    if (out.length >= max) break;
  }
  return out;
}

function keywordHit(normalizedText, keyword) {
  const key = normalizeText(keyword);
  if (!key) return false;
  if (/^[a-z]+$/.test(key)) return new RegExp(`\\b${key}\\b`, 'u').test(normalizedText);
  return normalizedText.includes(key);
}

export function urgencyOf(text) {
  const normalized = normalizeText(text);
  let core = 0;
  let consequence = 0;
  for (const keyword of CORE_KEYWORDS) if (keywordHit(normalized, keyword)) core += 1;
  for (const keyword of CONSEQUENCE_KEYWORDS) if (keywordHit(normalized, keyword)) consequence += 1;
  return { core, consequence, hot: core > 0 };
}

export function overlapCount(left, right) {
  const set = new Set(left ?? []);
  let count = 0;
  for (const token of right ?? []) if (set.has(token)) count += 1;
  return count;
}

// Greedy clustering of candidates that describe the same event. Each cluster is anchored on the
// tokens of its first candidate (seed); tokens that appear in many candidates of this batch
// (like country names on a busy day) are ignored for matching so unrelated hot stories do not merge.
export function clusterCandidates(candidates = [], { minOverlap = 2, maxShare = 0.15 } = {}) {
  const tokenLists = candidates.map((candidate) => candidate.tokens ?? significantTokens(`${candidate.title ?? ''} ${candidate.summary ?? ''}`));
  const frequency = new Map();
  for (const list of tokenLists) {
    for (const token of new Set(list)) frequency.set(token, (frequency.get(token) || 0) + 1);
  }
  const commonLimit = Math.max(3, Math.floor(candidates.length * maxShare));
  const items = candidates.map((candidate, index) => ({
    candidate,
    full: tokenLists[index],
    rare: tokenLists[index].filter((token) => (frequency.get(token) || 0) <= commonLimit),
  }));
  const clusters = [];
  for (const item of items) {
    let best = null;
    let bestScore = 0;
    for (const cluster of clusters) {
      const fullOverlap = overlapCount(cluster.seedFull, item.full);
      const rareOverlap = overlapCount(cluster.seedRare, item.rare);
      if (rareOverlap < minOverlap && fullOverlap < 3) continue;
      const score = rareOverlap * 10 + fullOverlap;
      if (score > bestScore) {
        best = cluster;
        bestScore = score;
      }
    }
    if (best) {
      best.candidates.push(item.candidate);
      for (const token of item.full) best.tokens.add(token);
    } else {
      clusters.push({ seedFull: item.full, seedRare: item.rare, tokens: new Set(item.full), candidates: [item.candidate] });
    }
  }
  return clusters.map((cluster) => ({ tokens: [...cluster.tokens], candidates: cluster.candidates }));
}

export function pickCore(cluster) {
  const hot = (cluster.candidates ?? []).filter((candidate) => (candidate.urgency ?? urgencyOf(`${candidate.title ?? ''} ${candidate.summary ?? ''}`)).hot);
  if (!hot.length) return null;
  const score = (candidate) => {
    const text = `${candidate.title ?? ''} ${candidate.summary ?? ''}`;
    const urgency = candidate.urgency ?? urgencyOf(text);
    const titleUrgency = urgencyOf(candidate.title ?? '');
    const recency = (Date.parse(candidate.published ?? '') || 0) / 1e13;
    return urgency.core * 2 - urgency.consequence * 2 + (titleUrgency.core > 0 ? 2 : 0) - (titleUrgency.consequence > 0 ? 1 : 0) + recency;
  };
  return [...hot].sort((a, b) => score(b) - score(a))[0];
}

// A candidate repeats an already published story only when it shares enough significant tokens
// AND adds fewer than `minNovelty` new ones. A genuinely new angle or confirmation (new names,
// numbers or facts) is allowed through as a follow-up instead of being suppressed.
export function isDuplicateStory(tokens, storyIndex = [], options = 3) {
  const { minOverlap = 3, minNovelty = 2, text = '' } = typeof options === 'number' ? { minOverlap: options, minNovelty: 2 } : options;
  const list = tokens ?? [];
  const normalizedText = normalizeText(text);
  const numbers = new Set((String(text ?? '').match(/\d+/g) || []));
  for (const entry of storyIndex) {
    const entryTokens = entry.tokens ?? [];
    if (overlapCount(entryTokens, list) < minOverlap) continue;
    const known = new Set(entryTokens);
    const novel = list.filter((token) => !known.has(token)).length;
    if (novel >= minNovelty) continue;
    // A new confirmation/denial marker or a new number makes this an update, not a duplicate.
    const entryText = normalizeText(entry.text ?? entry.title ?? '');
    const entryNumbers = new Set((String(entry.text ?? entry.title ?? '').match(/\d+/g) || []));
    const hasNewMarker = normalizedText && UPDATE_MARKERS.some((marker) => {
      const key = normalizeText(marker);
      return key && normalizedText.includes(key) && !entryText.includes(key);
    });
    const hasNewNumber = [...numbers].some((value) => !entryNumbers.has(value));
    if (hasNewMarker || hasNewNumber) continue;
    return entry;
  }
  return null;
}

export function storedCandidate(candidate) {
  return {
    sourceId: candidate.sourceId,
    sourceName: candidate.sourceName,
    origin: candidate.origin,
    lang: candidate.lang,
    title: candidate.title,
    link: candidate.link,
    canonical: candidate.canonical,
    published: candidate.published,
    summary: candidate.summary ?? '',
    keys: candidate.keys ?? [],
    categoryHint: candidate.categoryHint ?? null,
    sourceCategories: candidate.sourceCategories ?? [],
  };
}

// Merge fresh hot clusters into the pending list so an event waits a short settle window.
export function mergePending(pending = [], hotClusters = [], now = new Date().toISOString()) {
  const next = pending.map((entry) => ({ ...entry, candidates: [...(entry.candidates ?? [])] }));
  for (const cluster of hotClusters) {
    const tokens = cluster.tokens ?? [];
    const existing = next.find((entry) => overlapCount(entry.tokens ?? [], tokens) >= 2);
    const incoming = cluster.candidates.map(storedCandidate);
    if (existing) {
      const keys = new Set(existing.candidates.flatMap((c) => c.keys ?? []));
      for (const candidate of incoming) {
        if (!(candidate.keys ?? []).some((key) => keys.has(key))) existing.candidates.push(candidate);
      }
      existing.tokens = [...new Set([...(existing.tokens ?? []), ...tokens])];
      existing.lastSeenAt = now;
    } else {
      next.push({
        id: `urgent-${contentHash([...tokens].sort().join(' '))}`,
        tokens,
        firstSeenAt: now,
        lastSeenAt: now,
        candidates: incoming,
      });
    }
  }
  return next;
}

export function prunePending(pending = [], now = new Date().toISOString(), maxAgeHours = 6) {
  const nowMs = Date.parse(now);
  return pending.filter((entry) => {
    const at = Date.parse(entry.firstSeenAt ?? '');
    return Number.isFinite(at) && nowMs - at <= maxAgeHours * 3600000;
  });
}

export function addStoryIndex(state, { tokens = [], at = new Date().toISOString(), title = '', text = '', slot = '' } = {}) {
  if (!Array.isArray(state.storyIndex)) state.storyIndex = [];
  state.storyIndex.push({ tokens: [...new Set(tokens)], at, title, text: text || title, slot });
  const cutoff = Date.parse(at) - 72 * 3600000;
  state.storyIndex = state.storyIndex
    .filter((entry) => (Date.parse(entry.at ?? '') || 0) >= cutoff)
    .slice(-200);
  return state.storyIndex;
}
