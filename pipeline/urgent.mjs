import { contentHash } from './normalize.mjs';

// Primary-event words: used for scoring how eventful a story is.
export const CORE_KEYWORDS = [
  'جنگ', 'حمله', 'موشک', 'موشک‌باران', 'راکت', 'انفجار', 'ترور', 'کودتا', 'زلزله', 'سونامی',
  'سیل', 'آتش‌سوزی', 'گروگان', 'سقوط هواپیما', 'تصادف قطار', 'هسته‌ای', 'اتمی', 'اشغال', 'بمباران',
  'آتش‌بس', 'برکنار', 'استعفا', 'شلیک', 'تیراندازی', 'کشته', 'زخمی', 'پهپاد',
  'war', 'invasion', 'invade', 'strike', 'strikes', 'airstrike', 'missile', 'rocket', 'explosion',
  'blast', 'assassination', 'coup', 'earthquake', 'tsunami', 'flood', 'hostage', 'plane crash',
  'derailment', 'nuclear', 'attack', 'attacks', 'killed', 'dead', 'ceasefire', 'resign', 'resigns',
  'ousted', 'captured', 'shooting', 'shot',
];

// Major-event words that can actually make a post breaking. A word like «استعفا» or «جنگنده»
// must never turn a coach resignation or a fighter-jet deal into urgent news.
export const MAJOR_KEYWORDS = [
  'جنگ', 'شروع جنگ', 'اعلام جنگ', 'حمله', 'حملات', 'حمله نظامی', 'حمله هوایی', 'حمله موشکی', 'حمله پهپادی',
  'حملات نظامی', 'حملات هوایی', 'حملات موشکی', 'حملات پهپادی',
  'حمله تروریستی', 'حمله مسلحانه', 'حملات تروریستی', 'حملات مسلحانه', 'بمباران', 'موشک‌باران',
  'شلیک موشک', 'پرتاب موشک', 'موشک', 'راکت', 'انفجار', 'منفجر شد', 'ترور', 'ترور شد', 'کودتا',
  'زلزله', 'سونامی', 'گروگان', 'سقوط هواپیما', 'تیراندازی', 'شلیک', 'اشغال', 'کشته شد', 'کشته شدند',
  'کشته و زخمی', 'به شهادت رسید', 'شهادت رسید', 'وضعیت اضطراری', 'بسیج عمومی', 'فرمان تخلیه',
  'war', 'invasion', 'invade', 'airstrike', 'airstrikes', 'air strike', 'air strikes', 'missile',
  'missile attack', 'rocket attack', 'explosion', 'blast', 'assassination', 'coup', 'earthquake',
  'tsunami', 'hostage', 'plane crash', 'derailment', 'shooting', 'killed', 'dead', 'attack', 'attacks',
  'strikes', 'strike', 'bombing', 'shelling', 'offensive', 'state of emergency', 'evacuation',
];

// Contexts that make an event word non-breaking (local accidents, sport, analysis, market chatter...).
export const MINOR_PATTERNS = [
  /سرمربی|فوتبال|لیگ|ورزش|تراکتور|استقلال|پرسپولیس|مربی|بازیکن|قهرمان|مدال|المپیک|جام جهانی|بازی خانگی/u,
  /تصادف|قهاوند|خودرو|موتورسیکلت|عابر پیاده/u,
  /کارشناس|زلزله\s*شناسی|پیش‌بینی|هشدار کارشناس/u,
  /شرط‌بندی|شرط بندی|ممنوع کرد/u,
  /مستند|تصاویر تازه|فیلم|عکس|ویدیو|ویدئو/u,
  /امدادگران|عملیات نجات|جزئیات عملیات/u,
  /صدای انفجار|شنیده شدن صدای|شنیده شد/u,
  /مدعی|ادعای|ادعا کرد|یک خبرنگار/u,
  /حمله سایبری|سایبری/u,
  /(?:trade|economic|price|culture) war|جنگ (?:اقتصادی|تجاری|قیمتی|فرهنگی|روانی|نرم)/iu,
  /\b(?:says|said|accuses|accused|weighs|investigate|investigates|probe|probes|warns|warned|denies|denied|considers|mulls|seeks|urges|calls for|condemns|slams|reacts|reaction)\b/i,
  /^(?:inside|analysis|opinion|explainer|what to know|takeaways)\b/i,
  /\b(?:we haven't|hasn't|no decision|made a decision|decision on|to decide|speaks?|spoke|call to discuss|held .* call|exclusive|scoop|cannot|can't|takes on|critics|twice as many|previous|last year|in 20\d\d|avalanche|tour bus|bus|ravine|activates|defense system|vows|reveals?|declassified|defiance|revolution turns|heart attack)\b/i,
  /celebratory gunfire|new year celebrations/iu,
  /قیمت|بازار|سهام|تورم|بورس/u,
  /انتخابات|نظرسنجی|مذاکره|مذاکرات|گفت‌وگو|توافق|قرارداد|سفر|دیدار|نشست|کنفرانس/u,
  /طوفان|بارش|برف|باران|گرما|سرما|آلودگی|ترافیک/u,
  /فیلم|سریال|بازیگر|خواننده|موسیقی|جشنواره|هنر|فرهنگ|کتاب/u,
  /هوش مصنوعی|کریپتو|بیت‌کوین|رمزارز|فناوری|فضا|تلسکوپ|ماهواره/u,
  /استیضاح|لایحه|مصوبه|طرح مجلس/u,
];

// Analyses and retrospectives about an old event are fresh in the feed but not breaking news.
export const RETROSPECTIVE_PATTERNS = [
  /^(?:how|why)\b.+\b(?:reshaped|changed|led|won|lost|transformed|unfolded|happened|ended|began)\b/i,
  /\b(?:a year|years|months|days) (?:later|on|after)\b/i,
  /\b(?:retrospective|anniversary|revisited|looks? back|what (?:really )?happened)\b/i,
  /(?:آنچه گذشت|سالگرد|بازخوانی|نگاهی به گذشته|یک سال بعد|یک ماه بعد|پس از .* سال|پس از .* ماه)/u,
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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordHit(normalizedText, keyword) {
  const key = normalizeText(keyword);
  if (!key) return false;
  const pattern = key.split(' ').map(escapeRegExp).join('\\s+');
  // Match whole words/phrases only: «جنگ» must not match «جنگنده», and «حمله» must not match «حمله‌کننده».
  return new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'u').test(normalizedText);
}

export function isRetrospective(text) {
  const value = String(text ?? '');
  return RETROSPECTIVE_PATTERNS.some((pattern) => pattern.test(value));
}

// Planning/meeting stories describe what happened BEFORE an event. Once the event itself has
// been published (e.g. the strikes on Iran), such a pre-event detail is old news and must not
// come out as a fresh breaking post.
const PRE_EVENT_PATTERNS = [
  /\b(?:planned|planning|plans|discussed|meeting|met|decided|agreed|ahead of|before the|prior to|prepared|preparation|weighed|considered)\b/i,
  /(?:برنامه‌ریزی|برنامه ریزی|هماهنگ شده|در دیدار|در نشست|در جلسه|دیدار .* (?:برنامه|هماهنگ)|پیش از|قبل از|در آستانه|آماده‌سازی|بررسی کرد)/u,
];

export function isPreEvent(text) {
  const value = String(text ?? '');
  return PRE_EVENT_PATTERNS.some((pattern) => pattern.test(value));
}

// A retrospective piece is worth keeping only when it carries new reporting (documents, secrets,
// interviews, a fresh explanation). Pure anniversary/commemoration pieces are dropped.
const RETROSPECTIVE_NEWS_PATTERNS = [
  /\b(?:reveals?|revealed|new details?|secret|secrets|declassified|documents?|records?|interview|exclusive|scoop|inside|behind the scenes|leak|leaked|report finds|investigation|how .* (?:reshaped|changed|led|unfolded))\b/i,
  /(?:افشا|جزئیات تازه|روایت تازه|اسناد|سند|مصاحبه|گفت‌وگو|پرده از|پشت پرده|چگونه|بررسی|تحلیل|نگاهی به|روایت|مستند|خاطرات|اعتراف|رمزگشایی)/u,
];
const RETROSPECTIVE_PURE_PATTERNS = [
  /\b(?:anniversary|commemorat\w*|marks? the|remembering|tribute|obituary)\b/i,
  /(?:سالگرد|گرامیداشت|یادبود|بزرگداشت|مراسم یادبود|ترحیم)/u,
];

export function retrospectiveValue(title, summary = '') {
  const text = `${title ?? ''} ${summary ?? ''}`;
  if (!isRetrospective(title ?? '')) return { retrospective: false, keep: false };
  const hasNew = RETROSPECTIVE_NEWS_PATTERNS.some((pattern) => pattern.test(text));
  const pure = RETROSPECTIVE_PURE_PATTERNS.some((pattern) => pattern.test(title ?? ''));
  return { retrospective: true, keep: hasNew && !pure };
}

export function urgencyOf(text) {
  const normalized = normalizeText(text);
  let core = 0;
  let consequence = 0;
  let major = 0;
  for (const keyword of CORE_KEYWORDS) if (keywordHit(normalized, keyword)) core += 1;
  for (const keyword of MAJOR_KEYWORDS) if (keywordHit(normalized, keyword)) major += 1;
  for (const keyword of CONSEQUENCE_KEYWORDS) if (keywordHit(normalized, keyword)) consequence += 1;
  const minor = MINOR_PATTERNS.some((pattern) => pattern.test(normalized));
  const retrospective = isRetrospective(text);
  const preEvent = isPreEvent(text);
  // A headline that is explicitly a consequence («در پی حمله…»، «پس از…») or a pre-event planning
  // detail is not the core event.
  const hot = major > 0 && !minor && !retrospective && !preEvent && consequence === 0;
  return { core, major, consequence, minor, retrospective, preEvent, hot };
}

export function overlapCount(left, right) {
  const set = new Set(left ?? []);
  let count = 0;
  for (const token of right ?? []) if (set.has(token)) count += 1;
  return count;
}

// Greedy clustering of candidates that describe the same event. Each cluster is anchored on the
// tokens of its first candidate (seed); tokens that appear in many candidates of this batch
// (like country names or «ایران/آمریکا» on a busy day) are ignored for matching so unrelated
// hot stories do not merge. Two items belong together only when they share at least two
// distinctive (rare) tokens with the seed.
export function clusterCandidates(candidates = [], { minRareOverlap = 2, maxShare = 0.1, maxCluster = 10 } = {}) {
  const tokenLists = candidates.map((candidate) => candidate.tokens ?? significantTokens(`${candidate.title ?? ''} ${candidate.summary ?? ''}`));
  const titleLists = candidates.map((candidate) => significantTokens(candidate.title ?? ''));
  const frequency = new Map();
  for (const list of tokenLists) {
    for (const token of new Set(list)) frequency.set(token, (frequency.get(token) || 0) + 1);
  }
  const smallBatch = candidates.length < 8;
  const commonLimit = smallBatch ? candidates.length : Math.max(3, Math.floor(candidates.length * maxShare));
  const items = candidates.map((candidate, index) => ({
    candidate,
    full: tokenLists[index],
    rare: tokenLists[index].filter((token) => smallBatch || (frequency.get(token) || 0) <= commonLimit),
    titleRare: titleLists[index].filter((token) => smallBatch || (frequency.get(token) || 0) <= commonLimit),
  }));
  const clusters = [];
  for (const item of items) {
    let best = null;
    let bestScore = 0;
    for (const cluster of clusters) {
      if (cluster.candidates.length >= maxCluster) continue;
      const rareOverlap = overlapCount(cluster.seedRare, item.rare);
      const titleOverlap = overlapCount(cluster.seedTitleRare, item.titleRare);
      const fullOverlap = overlapCount(cluster.seedFull, item.full);
      // Two items are the same event only when their headlines share at least two distinctive
      // tokens; a single shared word (like «حملات» or a country name) is not enough.
      if (titleOverlap < minRareOverlap) continue;
      const score = titleOverlap * 20 + rareOverlap * 10 + fullOverlap;
      if (score > bestScore) {
        best = cluster;
        bestScore = score;
      }
    }
    if (best) {
      best.candidates.push(item.candidate);
      for (const token of item.full) best.tokens.add(token);
    } else {
      clusters.push({
        seedFull: item.full,
        seedRare: item.rare,
        seedTitleRare: item.titleRare,
        tokens: new Set(item.full),
        candidates: [item.candidate],
      });
    }
  }
  return clusters.map((cluster) => ({ tokens: [...cluster.tokens], candidates: cluster.candidates }));
}

const TOP_EVENT_PATTERNS = [
  /\b(?:launch|launched|launches|begin|begins|began|start|starts|started)\b.*\b(?:strikes?|attack|attacks|war|invasion)\b/i,
  /\b(?:major|massive|wide|large-scale)\s+(?:strikes?|attacks?|offensive)\b/i,
  /\b(?:strikes?|attacks?)\s+(?:on|against)\s+iran\b/i,
  /(?:آغاز|شروع)\s+(?:حملات|حمله|جنگ)|حملات\s+(?:گسترده|سنگین|هماهنگ)|حمله\s+نظامی\s+گسترده/u,
];

export function coreScore(candidate) {
  const title = String(candidate?.title ?? '');
  const urgency = urgencyOf(title);
  let score = (urgency.hot ? 12 : 0) + urgency.major * 4 - urgency.consequence * 2;
  if (TOP_EVENT_PATTERNS.some((pattern) => pattern.test(title))) score += 10;
  score += (Date.parse(candidate?.published ?? '') || 0) / 1e13;
  return score;
}

export function pickCore(cluster) {
  // Hotness is decided by the headline only: a minor-context word in the summary (like «says»)
  // must not disqualify a confirmed core headline such as «U.S. and Israel launch major strikes on Iran».
  const hot = (cluster.candidates ?? []).filter((candidate) => urgencyOf(candidate.title ?? '').hot);
  if (!hot.length) return null;
  return [...hot].sort((a, b) => coreScore(b) - coreScore(a))[0];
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
    const existing = next.find((entry) => overlapCount(entry.seed ?? entry.tokens ?? [], tokens) >= 2);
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
        seed: tokens.slice(0, 12),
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
