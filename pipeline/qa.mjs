import { canonicalEqual, canonicalOrEmpty, contentHash, freshness } from './normalize.mjs';
import { POST_TYPES, VERIFICATIONS, effectivePostTypes } from './profile.mjs';
import { normalizeLayout } from './layouts.mjs';

const TITLE_STOPWORDS = new Set([
  'و', 'یا', 'با', 'از', 'به', 'در', 'برای', 'که', 'تا', 'بر', 'این', 'آن', 'اما', 'ولی', 'هم', 'را', 'رو',
  'سال', 'ماه', 'هفته', 'روز', 'ساعت', 'دقیقه', 'ثانیه', 'نسبت', 'پی', 'حال', 'صورت', 'آستانه', 'میان',
  'بین', 'برابر', 'طی', 'پس', 'پیش', 'درباره', 'باره', 'مورد', 'حین', 'جهت', 'دلیل', 'عنوان', 'میزان',
  'حدود', 'بیشتر', 'کمتر', 'بسیار', 'خیلی', 'فقط', 'نیز', 'خبرساز', 'جنجال‌ساز', 'بحران‌ساز',
  'آغاز', 'شروع', 'پایان', 'ادامه',
]);
const TITLE_DANGLING_PAIRS = new Set([
  'در سال', 'در ماه', 'در هفته', 'در روز', 'در پی', 'پس از', 'پیش از', 'به دلیل', 'به دنبال', 'با هدف',
  'در حال', 'در میان', 'در برابر', 'نسبت به', 'تا پایان', 'در آستانه', 'در مورد', 'در باره', 'به گزارش',
  'به نقل', 'از جمله', 'در نتیجه', 'در پاسخ', 'در واکنش', 'در این', 'در آن', 'در طول', 'در مجموع',
  'در نهایت', 'در ابتدا', 'در ادامه', 'در بخش', 'در سطح', 'در زمینه', 'در راستای', 'در قالب', 'در چارچوب',
  'در حد', 'در حدود', 'به عنوان', 'به صورت', 'به شکل', 'به همراه', 'به علت', 'با وجود', 'با توجه',
]);
const TITLE_QUESTION_OPEN = /^(?:آیا|چرا|چطور|چگونه)(?:\s|$)/u;
// A title that stops on a connector, a bare number, a prepositional phrase («در سال») or a
// plural/ezafe/predicate suffix («موشک‌های»، «خبرساز») is cut mid-phrase.
function titleWordDangling(word) {
  const clean = String(word ?? '').replace(/[.,،؛:!؟?"'»«]/gu, '').trim();
  if (!clean) return true;
  if (TITLE_STOPWORDS.has(clean)) return true;
  if (/^[0-9۰-۹]+$/.test(clean)) return true;
  const bare = clean.replace(/\u200c/g, '');
  if (/(?:ها|های|هایی|هایم|هایت|هایش)$/.test(bare)) return true;
  return false;
}
function titleDangling(title) {
  const words = String(title ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  if (titleWordDangling(words.at(-1))) return true;
  if (words.length >= 2) {
    const pair = words.slice(-2).map((word) => word.replace(/[.,،؛:!؟?"'»«]/gu, '')).join(' ');
    if (TITLE_DANGLING_PAIRS.has(pair)) return true;
  }
  return false;
}
const WHY_LABEL = /چرا[\s\u200c]+مهم(?:[\s\u200c]+است|[\s\u200c]*ه)?[ \t]*[:：]/u;
// Fixed "importance" templates that make every post end the same way.
const WHY_TEMPLATE = /(?:اهمیت این (?:خبر|موضوع|تحول|ماجرا|اتفاق|رویداد|تصمیم|توافق)|این (?:خبر|موضوع|تحول|توافق|تصمیم|اتحاد|رخداد) (?:به این دلیل|از این جهت|از این رو|بدین دلیل|به همین دلیل|به دلیل|برای (?:شما|مخاطب|ما|همه))|این (?:خبر|موضوع|تحول|ماجرا|اتفاق|رویداد)[^.!؟\n]{0,120}?(?:از این جهت|به این دلیل|به همین دلیل|به دلیل|برای (?:شما|مخاطب|ما|همه))[^.!؟\n]{0,60}?(?:اهمیت دارد|مهم (?:است|ه))|این (?:اتفاقات|تحولات|رویدادها|خبرها) به دلیل [^.!؟\n]{0,100}(?:اهمیت دارد|مهم (?:است|ه))|این (?:خبر|موضوع|تحول|ماجرا|اتفاق|رویداد)[^.!؟\n]{0,90}?برای (?:شما|مخاطب|ما|همه) مهم (?:است|ه)|این [\u0600-\u06FF\u200c]+(?: [\u0600-\u06FF\u200c]+){0,2} برای (?:شما|مخاطب|ما|همه) مهم (?:است|ه) (?:چون|که|زیرا|چراکه|از این رو که|به این دلیل که))/u;
// Formal verb forms that break the fully colloquial energetic tone.
const FORMAL_VERB = /(?:^|[\s،؛])(?:است|هستند|شده‌اند|می‌کنند|می‌دهند|می‌گویند|دارند|خواهد|می‌شود|نمی‌شود|می‌گیرد|بگیرد|کند|کنند)(?=[\s.!؟،؛:]|$)/u;
const DEFAULT_WHY_CUES = /(مهمه|مهم است|مهم اینه|اهمیت|اهمیتش|نکته مهم|نکته اینجاست|از این جهت|به همین دلیل|به همین خاطر|به این ترتیب|از این رو|با این کار|این یعنی|در نتیجه|نشان می‌دهد|نشان می‌دهد که|نشان‌دهنده|اثرش|اثر این|تأثیر|تاثیر|پیامد|نتیجه‌اش|نتیجه اینه|برای مخاطب|در عمل|در واقع|یعنی|کاربرد|کاربردی|مناسب|کمک می‌کند|کمک می‌کنه|اجازه می‌دهد|اجازه می‌ده|می‌تواند|می‌توانند|می‌توانید|می‌تونید|می‌تونن|می‌تونه|می‌شود|برای جلوگیری|برای کاهش|به خطر|تهدید می‌کند|خطر جدی|پیامدهای)/u;
const PLACEHOLDER = /\[(نام|تاریخ|لینک|عدد|شرکت|منبع)\]/u;
const EMOJI = /\p{Extended_Pictographic}/gu;

export const QA_HINTS = {
  json: 'فقط یک آبجکت JSON معتبر بده.',
  decision: 'decision فقط publish یا skip باشد.',
  schema: 'همه فیلدهای قرارداد خروجی را کامل و با نوع درست بده؛ key_facts حداقل دو مورد و entities شامل آرایه‌های companies و models باشد.',
  category_known: 'دسته باید یکی از شناسه‌های فهرست پروفایل باشد.',
  post_type: 'post_type باید breaking یا standard یا deep باشد.',
  importance: 'importance بین ۳ تا ۵ باشد.',
  verification_enum: 'verification باید یکی از official، reported، rumor یا unverified باشد.',
  title_words: 'تیتر را کوتاه‌تر کن تا از سقف کلمات پروفایل بیشتر نشود و فعل و بخش اصلی خبر بماند.',
  title_clean: 'تیتر بدون Markdown، بدون علامت سؤال یا نقطه انتهایی و بدون عبارت ممنوع باشد.',
  title_complete: 'تیتر باید یک جمله کامل خبری باشد، نه سؤال و نه نیمه‌کاره؛ روی کلمه‌های اضافه‌دار یا ناقص مثل «موشک‌های»، «برنامه‌های»، «در سال» یا «خبرساز» تمام نشود و جمله را با فعل و معنای کامل بازنویسی کن.',
  retrospective_framing: 'این گزارش دربارهٔ رویداد گذشته است؛ تیتر باید با تصریح به گذشته و زاویهٔ تازه نوشته شود (مثلاً «روایت تازه از ...» یا «جزئیات تازه از ...») و خبر امروز جا نزند.',
  body_paragraphs: 'بدنه را به دو تا سه پاراگراف با یک خط خالی بین آن‌ها تقسیم کن.',
  why: 'اهمیت یا پیامد خبر را در دل پاراگراف آخر و با جمله‌بندی طبیعی بگو؛ از الگوی ثابت «اهمیت این خبر ...» یا «این خبر به این دلیل مهم است» استفاده نکن.',
  why_style: 'اهمیت خبر را در دل پاراگراف آخر و با جمله‌بندی طبیعی و متنوع بگو؛ الگوی ثابت «اهمیت این خبر در ... است» یا «این خبر به این دلیل مهم است» را کنار بگذار.',
  colloquial: 'این لحن باید کاملاً محاوره‌ای باشد؛ فعل‌های رسمی را شکسته بنویس: «است» ← «ـه» (مثل «کارائیبه»)، «جمع شده‌اند» ← «جمع شدن»، «سعی دارند» ← «سعی دارن»، «می‌کنند» ← «می‌کنن»، «می‌شود» ← «می‌شه».',
  joke_mark: 'علامت 😁 فقط بلافاصله بعد از جملهٔ شوخی می‌آید که با «!» تمام می‌شود؛ اگر شوخی ننوشتی، 😁 را بردار یا یک شوخی کوتاه و مودبانه بنویس.',
  why_label: 'برچسب «چرا مهم است:» را حذف کن و اهمیت را در یک جمله طبیعی بنویس.',
  source: 'خط پایانی بدنه باید با برچسب منبع و لینک دقیق ورودی باشد.',
  source_url: 'source_url باید دقیقاً همان لینک ورودی باشد.',
  links_grounded: 'هر لینکی در متن باید از لینک‌های ورودی باشد؛ لینک تازه نساز.',
  no_placeholder: 'هیچ جای‌نگهدار مثل [نام] باقی نگذار.',
  banned_phrases: 'عبارت ممنوع را از متن حذف کن.',
  hashtags: 'هشتگ نگذار.',
  length: 'طول بدنه باید با نوع پست بخواند.',
  caption: 'مجموع تیتر و بدنه و نقل‌قول از سقف کپشن بیشتر شده؛ اول نقل‌قول و بعد جزئیات کم‌اهمیت را کوتاه کن.',
  image_exact: 'image_url یا خالی باشد یا دقیقاً همان تصویر مجاز ورودی.',
  image_used: 'تصویر مجاز را حذف نکن؛ image_url را دقیقاً همان تصویر ورودی بگذار.',
  deep_with_image: 'وقتی تصویر مجاز هست نوع پست باید standard باشد.',
  dedupe_key: 'dedupe_key فقط حروف کوچک لاتین و خط تیره باشد.',
  footer: 'جمله ثابت خواسته‌شده در قواعد پروفایل باید در متن باشد.',
  category_fresh: 'این خبر برای پنجره تازگی پروفایل قدیمی است؛ skip بده.',
  layout_bullets: 'بدنه باید دو یا سه خط بولت‌دار داشته باشد؛ هر خط با «- » شروع شود و یک نکتهٔ مستقل باشد.',
  layout_card: 'چینش کارتی فقط یک پاراگراف کوتاه دارد؛ مهم‌ترین بخش خبر را در حداکثر دو جملهٔ کوتاه بنویس و بولت نگذار.',
  layout_no_quote: 'در چینش کارتی فیلد quote باید خالی باشد.',
  source_once: 'لینک منبع باید فقط یک بار و در خط پایانی بیاید؛ تکرار آن در متن را حذف کن.',
  title_emoji: 'ایموجی را از تیتر بردار و فقط در متن بیاور.',
  language_fa: 'متن باید فارسی باشد؛ تیتر و بدنه را به فارسی روان بازنویسی کن و فقط نام‌های خاص را لاتین نگه دار.',
  quote_language: 'نقل‌قول باید فارسی باشد؛ اگر جملهٔ منبع انگلیسی است آن را به فارسی برگردان.',
  quote_complete: 'نقل‌قول باید یک جملهٔ کامل باشد و با نقطه یا علامت پایان جمله تمام شود؛ اگر جملهٔ کامل نداری فیلد quote را خالی بگذار.',
  quote_short: 'نقل‌قول در لحن خودمانی باید کوتاه باشد؛ حداکثر یک جملهٔ کوتاه (حدود دوازده کلمه) از جانِ خبر بنویس یا فیلد quote را خالی بگذار.',
  body_paragraphs_max: 'پاراگراف‌ها را کم کن؛ لحن خودمانی دو پاراگراف کوتاه دارد و لحن تند دو پاراگراف به‌علاوهٔ حداکثر یک خط توضیح.',
  analytical_paragraphs: 'لحن تحلیلی دقیقاً سه پاراگراف دارد: اول خبر، دوم زمینه و علت، سوم پیامد و جمع‌بندی.',
};

export function normalizeDigits(value) {
  return String(value ?? '')
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

export function numbersIn(value) {
  return [...normalizeDigits(value).matchAll(/\d+(?:[.,٬]\d+)*/g)].map((match) => match[0].replace(/[,٬]/g, ''));
}

const NUMBER_WORDS = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  ten: '10', eleven: '11', twelve: '12', twenty: '20', thirty: '30', fifty: '50', hundred: '100',
  thousand: '1000', million: '1000000', billion: '1000000000',
};

export function spelledNumbersIn(value) {
  const text = String(value ?? '').toLowerCase();
  return Object.entries(NUMBER_WORDS)
    .filter(([word]) => new RegExp(`\\b${word}\\b`).test(text))
    .map(([, digit]) => digit);
}

export function visibleLength(value) {
  return String(value ?? '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u200E\u200F\u2066-\u2069]/g, '')
    .length;
}

export function countTitleWords(value) {
  const title = String(value ?? '').trim();
  if (!title) return 0;
  // Half-spaces (نیم‌فاصله) join parts of one Persian word («موشک‌های», «جونگ‌ون») and do not count as a new word.
  return title.split(/\s+/).filter(Boolean).length;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function labelRegex(label) {
  const text = String(label || 'منبع:').trim();
  if (/[:：]$/.test(text)) return new RegExp(`^${escapeRegExp(text)}\\s*`, 'u');
  return new RegExp(`^${escapeRegExp(text)}\\s*[:：]\\s*`, 'u');
}

function hasLabel(line, label) {
  return labelRegex(label).test(String(line ?? '').trim());
}

export function splitSourceLine(body, label = 'منبع:') {
  const text = String(body ?? '').trimEnd();
  if (!text) return { content: '', source: '' };
  const lines = text.split('\n');
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const trimmed = lines[index].trim();
    if (!trimmed) continue;
    if (hasLabel(trimmed, label)) {
      return { content: lines.slice(0, index).join('\n').trim(), source: lines.slice(index).join('\n').trim() };
    }
    break;
  }
  return { content: text.trim(), source: '' };
}

function shortenText(value, max) {
  const text = String(value ?? '');
  const limit = Math.max(0, Math.floor(Number(max) || 0));
  if (text.length <= limit) return text;
  const slice = text.slice(0, limit);
  let sentence = -1;
  for (const mark of ['.', '!', '?', '؟', '…', '\n']) {
    let at = slice.lastIndexOf(mark);
    while (mark === '.' && at > 0 && /[0-9۰-۹٠-٩]/.test(slice[at - 1]) && /[0-9۰-۹٠-٩]/.test(text[at + 1] ?? '')) {
      at = slice.lastIndexOf(mark, at - 1);
    }
    if (at > sentence) sentence = at;
  }
  if (sentence >= Math.min(60, Math.floor(limit * 0.5))) return slice.slice(0, sentence + 1).trim();
  const space = slice.lastIndexOf(' ');
  return (space > 0 ? slice.slice(0, space) : slice).trim();
}

export function trimTitle(value, max = 12) {
  const title = String(value ?? '').replace(/\*\*/g, ' ').replace(/\s+/g, ' ').trim();
  if (!title) return title;
  const weightOf = () => 1;
  const words = title.split(/\s+/).filter(Boolean);
  // A two-part headline ("topic؛ angle"): if the whole thing is too long but the first part fits, keep the first part.
  if (title.includes('؛') && words.reduce((sum, word) => sum + weightOf(word), 0) > max) {
    const head = title.split('؛')[0].trim();
    const headWords = head.split(/\s+/).filter(Boolean);
    if (headWords.length && headWords.reduce((sum, word) => sum + weightOf(word), 0) <= max) {
      return head.replace(/[.,،؛:!؟?]+$/u, '').trim();
    }
  }
  const kept = [];
  let count = 0;
  for (const word of words) {
    const weight = weightOf(word);
    if (count + weight > max) break;
    kept.push(word);
    count += weight;
  }
  if (!kept.length) kept.push(words[0]);
  // Never end a trimmed title on a dangling connector, bare number, prepositional phrase or cut plural.
  while (kept.length > 1 && titleDangling(kept.join(' '))) kept.pop();
  return kept.join(' ').replace(/[.,،؛:!؟?]+$/u, '').trim();
}

export function trimBody(body, max = 900, label = 'منبع:') {
  const { content, source } = splitSourceLine(body, label);
  if (!content) return String(body ?? '');
  const budget = max - (source ? source.length + 2 : 0);
  if (content.length <= budget) return String(body ?? '');
  const paragraphs = content.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const measure = () => paragraphs.join('\n\n').length;
  // Drop whole trailing sentences from the longest paragraph first, so every paragraph keeps its point
  // and structured tones (analytical always has three paragraphs) do not lose a whole section.
  let guard = 0;
  while (measure() > budget && guard < 24) {
    let index = -1;
    let best = 0;
    paragraphs.forEach((paragraph, i) => {
      const sentences = splitSentences(paragraph);
      if (sentences.length >= 2 && paragraph.length > best) {
        best = paragraph.length;
        index = i;
      }
    });
    if (index < 0) break;
    const sentences = splitSentences(paragraphs[index]);
    sentences.pop();
    paragraphs[index] = sentences.join(' ');
    guard += 1;
  }
  // Still too long: drop middle paragraphs, keeping the opening news and the closing point.
  while (measure() > budget && paragraphs.length > 2) {
    let index = 1;
    for (let current = 1; current < paragraphs.length - 1; current += 1) {
      if (paragraphs[current].length < paragraphs[index].length) index = current;
    }
    paragraphs.splice(index, 1);
  }
  let joined = paragraphs.join('\n\n');
  // Last resort: cut at a sentence or word boundary.
  if (joined.length > budget) joined = shortenText(joined, Math.max(0, budget));
  return `${joined}${source ? `\n\n${source}` : ''}`.trim();
}

// A quote is optional decoration: either it fits whole, or we cut it at a real sentence end,
// or we drop it. Never leave a half sentence hanging in the post.
function fitQuote(value, max) {
  const text = String(value ?? '').trim();
  if (text.length <= max) return text;
  if (max < 24) return '';
  const slice = text.slice(0, max);
  let end = -1;
  for (const mark of ['.', '!', '?', '؟', '…']) {
    let at = slice.lastIndexOf(mark);
    if (mark === '.') {
      while (at > 0 && /[0-9۰-۹]/.test(slice[at - 1]) && /[0-9۰-۹]/.test(text[at + 1] ?? '')) at = slice.lastIndexOf('.', at - 1);
    }
    if (at > end) end = at;
  }
  if (end >= 23) return slice.slice(0, end + 1).trim();
  return '';
}

function fitCaption(parsed, limit, label) {
  let body = String(parsed.body ?? '');
  let quote = String(parsed.quote ?? '');
  const measure = () => visibleLength([parsed.title, body, quote].filter(Boolean).join('\n\n'));
  if (measure() <= limit) return { body, quote };
  const first = measure() - limit;
  if (quote) quote = fitQuote(quote, Math.max(0, quote.length - first - 4));
  if (measure() > limit) body = trimBody(body, Math.max(120, body.length - (measure() - limit) - 4), label);
  if (measure() > limit && quote) quote = fitQuote(quote, Math.max(0, quote.length - (measure() - limit) - 4));
  return { body, quote };
}

// Split a paragraph into sentences; emoji-only fragments stay attached to the sentence before them.
function splitSentences(paragraph) {
  const parts = String(paragraph).split(/(?<=[.!؟…])\s+/u).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const part of parts) {
    if (!/[\u0600-\u06FF]/.test(part) && out.length) out[out.length - 1] = `${out[out.length - 1]} ${part}`;
    else out.push(part);
  }
  return out;
}

// The model sometimes repeats the same fact twice (once as a report and once as a translated quote).
// Drop a sentence that is nearly a duplicate of an earlier sentence in the same paragraph.
function dedupeBodySentences(body, label = 'منبع:') {
  const { content, source } = splitSourceLine(body, label);
  if (!content) return String(body ?? '');
  const tokensOf = (sentence) => new Set((String(sentence).match(/[\p{L}\p{N}]{3,}/gu) || []).map((t) => t.toLowerCase()));
  const paragraphs = content.split(/\n{2,}/).map((paragraph) => {
    const sentences = splitSentences(paragraph);
    const kept = [];
    const keptSets = [];
    for (const sentence of sentences) {
      const set = tokensOf(sentence);
      const duplicate = keptSets.some((prev) => {
        if (!prev.size || !set.size) return false;
        let shared = 0;
        for (const token of set) if (prev.has(token)) shared += 1;
        return shared / Math.min(prev.size, set.size) >= 0.5;
      });
      if (!duplicate) {
        kept.push(sentence);
        keptSets.push(set);
      }
    }
    return kept.join(' ');
  });
  return `${paragraphs.join('\n\n')}${source ? `\n\n${source}` : ''}`.trim();
}

// Short tones (casual, energetic) must stay short. When the model still writes too much,
// drop whole sentences from the end of the longest paragraph (never cut mid-sentence).
function trimShortToneBody(body, maxVisible, label, { keepEmoji = false } = {}) {
  const { content, source } = splitSourceLine(body, label);
  const paragraphs = content.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const carriedEmoji = paragraphs.map(() => '');
  const measure = () => visibleLength([...paragraphs, source].filter(Boolean).join('\n\n'));
  let guard = 0;
  while (measure() > maxVisible && guard < 8) {
    let index = -1;
    let best = 0;
    paragraphs.forEach((paragraph, i) => {
      const sentences = splitSentences(paragraph);
      if (sentences.length >= 2 && paragraph.length > best) {
        best = paragraph.length;
        index = i;
      }
    });
    if (index < 0) break;
    const sentences = splitSentences(paragraphs[index]);
    // First paragraph keeps the news lead; the last paragraph keeps its closing point.
    const dropped = index === paragraphs.length - 1 ? sentences.shift() : sentences.pop();
    const emoji = (String(dropped).match(/\p{Extended_Pictographic}/gu) || [])[0];
    if (emoji && !carriedEmoji[index]) carriedEmoji[index] = emoji;
    paragraphs[index] = sentences.join(' ');
    guard += 1;
  }
  if (keepEmoji) {
    for (let i = 0; i < paragraphs.length; i += 1) {
      if (carriedEmoji[i] && !/\p{Extended_Pictographic}/u.test(paragraphs[i])) paragraphs[i] = `${paragraphs[i]} ${carriedEmoji[i]}`;
    }
  }
  return `${paragraphs.join('\n\n')}${source ? `\n\n${source}` : ''}`.trim();
}

export function applyMechanicalFixes(parsed, ctx = {}) {
  if (!parsed || typeof parsed !== 'object') return parsed;
  const { profile = {}, rules = {}, url = '', sourceName = '', imageUrl = '' } = ctx;
  const content = profile.content ?? {};
  const next = { ...parsed };
  for (const key of ['title', 'body', 'quote', 'reason']) {
    if (typeof next[key] === 'string') next[key] = next[key].trim();
  }
  if (next.decision !== 'publish') return next;
  // A retrospective piece is never breaking news; keep it in the normal standard shape.
  if (ctx.retrospective) {
    next.post_type = 'standard';
    if (typeof next.title === 'string') next.title = next.title.replace(/^🚨\s*/u, '');
  }
  // The source link is always the input URL, whatever the model wrote.
  if (url) next.source_url = url;
  // A permitted lead image is used mechanically; the model often forgets to copy the URL.
  const layoutId = normalizeLayout(profile.layout);
  if (imageUrl && content.image === 'lead') {
    if (layoutId === 'deep') next.image_url = '';
    else if (!next.image_url || next.image_url !== imageUrl) next.image_url = imageUrl;
  }

  const baseMaxTitle = Number(rules.title?.max_words || content.title_max_words || 12);
  // Breaking headlines get one extra word so a final verb is never chopped off just to hit the limit.
  const maxTitle = next.post_type === 'breaking' ? baseMaxTitle + 1 : baseMaxTitle;
  // First draft keeps the model's title untouched so QA can send it back for a proper rewrite
  // instead of silently chopping the end of the sentence. The repair pass trims as a last resort.
  const rawTitle = String(next.title ?? '').replace(/\*\*/g, ' ').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim();
  // First draft keeps the model's title untouched so QA can send it back for a proper rewrite
  // instead of silently chopping the end of the sentence. The repair pass trims as a last resort.
  next.title = ctx.skipTitleTrim === true ? rawTitle : trimTitle(rawTitle, maxTitle);
  next.title = next.title.replace(/\p{Extended_Pictographic}/gu, '').replace(/[ \t]{2,}/g, ' ').trim();
  next.title = next.title.replace(/آماده[\s\u200c-]*باش کامل داد/g, 'آماده‌باش کامل اعلام کرد');
  // Breaking posts always open with a siren so they stand out in the channel feed.
  if (next.post_type === 'breaking' && next.title) next.title = `🚨 ${next.title}`;
  if (normalizeLayout(profile.layout) === 'card') next.quote = '';
  next.body = String(next.body ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/^[ \t]*(?:\*\*)?[ \t]*چرا[\s\u200c]+مهم(?:[\s\u200c]+است|[\s\u200c]*ه)?[ \t]*[:：][ \t]*(?:\*\*)?[ \t]*/gmu, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/آماده[\s\u200c-]*باش کامل داد/g, 'آماده‌باش کامل اعلام کرد')
    .trim();
  next.quote = String(next.quote ?? '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  // A quote left in the source language would look broken in a Persian post; drop it rather than publish it.
  if (next.quote) {
    const faLetters = (next.quote.match(/[\u0600-\u06FF]/g) || []).length;
    const enLetters = (next.quote.match(/[A-Za-z]/g) || []).length;
    if (enLetters > faLetters) next.quote = '';
  }

  const bodyLabel = rules.source_line?.label || content.source_line || 'منبع:';

  // Deep layout: a quote written as "> ..." inside the body belongs in the quote field, and an
  // inline " - " list should become proper bullet lines.
  if (normalizeLayout(profile.layout) === 'deep') {
    const { content: core, source: src } = splitSourceLine(next.body, bodyLabel);
    const quoteLines = [];
    let parts = core
      .split(/\n{2,}/)
      .map((part) => {
        const kept = [];
        for (const line of String(part).split('\n')) {
          const match = line.match(/^\s*>\s?(.*)$/);
          if (match && match[1].trim()) quoteLines.push(match[1].trim());
          else kept.push(line);
        }
        return kept.join('\n').trim();
      })
      .filter(Boolean);
    if (quoteLines.length && !next.quote) {
      next.quote = quoteLines.join(' ').replace(/^[«"“]|[»"”]$/g, '').trim();
    }
    parts = parts.map((part) => {
      const stripped = part.replace(/^\s*-\s+/, '');
      if (!stripped.includes(' - ')) return part;
      const chunks = stripped.split(/\s+-\s+/).map((chunk) => chunk.trim().replace(/^-\s*/, '')).filter(Boolean);
      if (chunks.length >= 2) return chunks.map((chunk) => `- ${chunk}`).join('\n');
      return part;
    });
    next.body = `${parts.join('\n\n')}${src ? `\n\n${src}` : ''}`.trim();
  }

  // Card layout: a compact paragraph of at most two short sentences, never a bullet list.
  if (normalizeLayout(profile.layout) === 'card') {
    const { content: core, source: src } = splitSourceLine(next.body, bodyLabel);
    const lines = core
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length > 1 && lines.every((line) => /^[-–•]\s+/.test(line))) {
      const sentences = lines.map((line) => {
        const text = line.replace(/^[-–•]\s+/, '').trim();
        return /[.!؟…]$/.test(text) ? text : `${text}.`;
      });
      next.body = `${sentences.join(' ')}${src ? `\n\n${src}` : ''}`.trim();
    }
  }

  // When the channel turned the source line off, drop any source line the model still wrote.
  if (rules.source_line?.required === false) {
    const { content: core } = splitSourceLine(next.body, bodyLabel);
    if (core) next.body = core.trim();
  }

  // Rewrite the most common formulaic opener of the last paragraph into a plain sentence:
  // "این خبر برای شما مهم است چون X" -> "یعنی X".
  {
    const { content: core, source: src } = splitSourceLine(next.body, bodyLabel);
    const parts = core.split(/\n{2,}/);
    if (parts.length >= 2) {
      const last = parts.at(-1);
      // Casual tones can bridge with "یعنی"; formal and analytical posts just start with the point itself.
      const bridge = profile.tone === 'casual' || profile.tone === 'energetic' ? 'یعنی ' : '';
      const rewritten = last
        .replace(/^\s*این [^.!؟\n]{1,45}?(?:برای (?:شما|مخاطب|ما|همه) )?مهم (?:است|ه) (?:چون|که|زیرا|چراکه|از این رو که|به این دلیل که)\s*/u, bridge)
        .replace(/^\s*این (?:خبر|موضوع|تحول|ماجرا|اتفاق|رویداد) به دلیل ([^.!؟\n]+?) برای (?:شما|مخاطب|ما|همه) مهم (?:است|ه)\.?\s*/u, (_match, cause) => `${bridge}${cause.trim()}. `)
        .replace(/^\s*این (?:خبر|موضوع|تحول|ماجرا|اتفاق|رویداد) به دلیل ([^.!؟\n]+?) مهم (?:است|ه)\.?\s*/u, (_match, cause) => `${bridge}${cause.trim()}. `)
        .replace(/^\s*این (?:اتفاقات|تحولات|رویدادها|خبرها) به دلیل ([^.!؟\n]+?) (?:برای (?:شما|مخاطب|ما|همه) )?(?:اهمیت دارد|مهم (?:است|ه))\.?\s*/u, (_match, cause) => `${bridge}${cause.trim()}. `)
        .replace(/^\s*این (?:خبر|موضوع|تحول|ماجرا|اتفاق|رویداد) به دلیل [^.!؟\n]+? (?:برای (?:شما|مخاطب|ما|همه) )?(?:از این جهت|به این دلیل|به همین دلیل) اهمیت دارد(?: که)?\s*/u, bridge)
        .replace(/^\s*اهمیت این (?:خبر|موضوع|تحول|ماجرا|اتفاق|رویداد) (?:در این است که|در این است|در آن است که|در آن است|در|این است که|این است)\s*/u, bridge);
      if (rewritten !== last) {
        parts[parts.length - 1] = rewritten;
        next.body = `${parts.join('\n\n')}${src ? `\n\n${src}` : ''}`.trim();
      }
    }
  }

  // Some models repeat the quote inside the body; remove that duplicate paragraph so the
  // rendered post does not show the same sentence twice.
  if (next.quote) {
    const { content: core, source: src } = splitSourceLine(next.body, bodyLabel);
    const norm = (value) => String(value).replace(/[«»"'“”]/g, '').replace(/\s+/g, ' ').trim();
    const qn = norm(next.quote);
    const parts = core.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
    const kept = parts.filter((part) => norm(part) !== qn);
    if (qn && kept.length !== parts.length && kept.length >= 2) {
      next.body = `${kept.join('\n\n')}${src ? `\n\n${src}` : ''}`.trim();
    }
  }

  // Remove near-duplicate sentences inside a paragraph (e.g. a report followed by its translated quote).
  next.body = dedupeBodySentences(next.body, bodyLabel);

  // Keep the short tones short even when the model ignores the length hint.
  const shortTone = profile.tone === 'casual' || profile.tone === 'energetic';
  if (shortTone && normalizeLayout(profile.layout) === 'standard') {
    const ranges = effectivePostTypes(content, profile.layout);
    const maxVisible = Math.floor((ranges[next.post_type] ?? ranges.standard ?? [180, 270])[1] * 1.1);
    next.body = trimShortToneBody(next.body, maxVisible, bodyLabel, { keepEmoji: profile.tone === 'energetic' });
  }

  // The analytical tone needs exactly three paragraphs; if the model merged them into two,
  // split the longer paragraph at a sentence boundary.
  if (profile.tone === 'analytical' && normalizeLayout(profile.layout) === 'standard' && next.post_type !== 'breaking') {
    const { content: core, source: src } = splitSourceLine(next.body, bodyLabel);
    const paragraphs = core.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
    if (paragraphs.length === 2) {
      // Prefer splitting the longer paragraph, but only if it actually has two sentences to split.
      const order = [0, 1].sort((a, b) => paragraphs[b].length - paragraphs[a].length);
      for (const target of order) {
        const sentences = splitSentences(paragraphs[target]);
        if (sentences.length < 2) continue;
        const mid = Math.ceil(sentences.length / 2);
        const first = sentences.slice(0, mid).join(' ');
        const second = sentences.slice(mid).join(' ');
        const split = target === 1 ? [paragraphs[0], first, second] : [first, second, paragraphs[1]];
        next.body = `${split.join('\n\n')}${src ? `\n\n${src}` : ''}`.trim();
        break;
      }
    }
  }

  const label = rules.source_line?.label || content.source_line || 'منبع:';
  if (url && rules.source_line?.required !== false) {
    const safeName = String(sourceName || 'منبع').replace(/[\[\]\n]/g, ' ').replace(/\s+/g, ' ').trim() || 'منبع';
    const { source } = splitSourceLine(next.body, label);
    if (!source) {
      const line = `${label} [${safeName}](${url})`;
      next.body = next.body ? `${next.body}\n\n${line}` : line;
    } else {
      const lines = next.body.split('\n');
      const lastIndex = lines.findLastIndex((line) => line.trim());
      const current = lines[lastIndex].trim();
      const link = current.match(/\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/);
      if (!link) {
        lines[lastIndex] = `${label} [${safeName}](${url})`;
        next.body = lines.join('\n');
      } else if (/^https?:\/\//i.test(link[1].trim())) {
        lines[lastIndex] = current.replace(link[0], `[${safeName}](${link[2]})`);
        next.body = lines.join('\n');
      }
    }
  }

  // A model sometimes pastes the source link inside a paragraph before the real source line; strip it.
  if (url) {
    const lines = next.body.split('\n');
    const lastIndex = lines.findLastIndex((line) => line.trim());
    const escapedUrl = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emptied = new Set();
    let changed = false;
    for (let index = 0; index < lastIndex; index += 1) {
      if (!lines[index].includes(url)) continue;
      const before = lines[index].trim();
      lines[index] = lines[index]
        .replace(new RegExp(`(?:${escapedLabel}\\s*)?${escapedUrl}`, 'g'), '')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
      changed = true;
      if (before && !lines[index]) emptied.add(index);
    }
    if (changed) {
      next.body = lines
        .filter((_, index) => !emptied.has(index))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
  }

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(next.dedupe_key ?? ''))) {
    next.dedupe_key = `post-${contentHash(`${url}\n${next.title || ''}`)}`;
  }

  next.image_url = imageUrl && next.image_url === imageUrl ? imageUrl : '';

  // Body length is checked by QA (and rewritten by the model on repair) instead of being chopped here.
  if (next.quote) next.quote = shortenText(next.quote, 1200);

  const limit = Number(content.caption_safe_limit ?? 900);
  const fitted = fitCaption(next, limit, label);
  next.body = fitted.body;
  next.quote = fitted.quote;
  return next;
}

export function qaPost(parsed, context = {}) {
  const { profile = {}, rules = {}, url = '', imageUrl = '', article = {}, retrospective = false } = context;
  const content = profile.content ?? {};
  const checks = [];
  const add = (name, ok, detail = '', hard = true) => checks.push({ name, ok: Boolean(ok), detail, hard });

  const finish = () => {
    const problems = checks.filter((check) => check.hard && !check.ok).map((check) => check.name);
    const warnings = checks.filter((check) => !check.hard && !check.ok).map((check) => check.name);
    return {
      pass: problems.length === 0,
      checks,
      problems,
      warnings,
      score: checks.filter((check) => check.ok).length,
      possible: checks.length,
    };
  };

  if (!parsed || typeof parsed !== 'object') {
    add('json', false);
    return finish();
  }
  add('json', true);
  add('decision', parsed.decision === 'publish' || parsed.decision === 'skip');
  if (parsed.decision === 'skip') {
    add('skip_reason', typeof parsed.reason === 'string' && parsed.reason.trim().length > 0);
    add('skip_code', typeof parsed.reason_code === 'string' && parsed.reason_code.trim().length > 0);
    return finish();
  }

  const categoryIds = new Set((profile.categories ?? []).map((category) => category.id));
  const maxWords = Number(rules.title?.max_words || content.title_max_words || 12);
  const label = rules.source_line?.label || content.source_line || 'منبع:';
  const title = String(parsed.title ?? '').trim();
  const body = String(parsed.body ?? '').trim();
  const quote = String(parsed.quote ?? '').trim();
  const type = parsed.post_type;
  const effectiveMaxWords = type === 'breaking' ? maxWords + 1 : maxWords;
  const bounds = effectivePostTypes(content, profile.layout)[type];

  add(
    'schema',
    POST_TYPES.includes(type) &&
      Number.isInteger(parsed.importance) &&
      parsed.importance >= 1 &&
      parsed.importance <= 5 &&
      VERIFICATIONS.includes(parsed.verification) &&
      typeof parsed.category === 'string' &&
      typeof title === 'string' &&
      typeof body === 'string' &&
      (typeof parsed.quote === 'undefined' || typeof parsed.quote === 'string') &&
      Array.isArray(parsed.key_facts) &&
      parsed.key_facts.filter((fact) => typeof fact === 'string' && fact.trim()).length >= 2 &&
      parsed.entities &&
      Array.isArray(parsed.entities.companies) &&
      Array.isArray(parsed.entities.models) &&
      typeof parsed.source_url === 'string' &&
      typeof parsed.image_url === 'string' &&
      typeof parsed.dedupe_key === 'string'
  );
  add('category_known', categoryIds.has(parsed.category));
  add('post_type', POST_TYPES.includes(type));
  add('importance', Number.isInteger(parsed.importance) && parsed.importance >= 3 && parsed.importance <= 5);
  add('verification_enum', VERIFICATIONS.includes(parsed.verification));

  const words = countTitleWords(type === 'breaking' ? title.replace(/^🚨\s*/u, '') : title);
  const banned = Array.isArray(rules.banned_phrases) ? rules.banned_phrases.filter(Boolean) : [];
  const bannedHit = (text) => banned.find((phrase) => String(text).includes(phrase)) || '';
  add('title_words', words > 0 && words <= effectiveMaxWords, `${words}/${effectiveMaxWords}`);
  add('title_clean', title.length > 0 && !/\*\*/.test(title) && !/[.?!؟]\s*$/.test(title) && !bannedHit(title));
  add(
    'title_complete',
    title.length > 0 &&
      !(rules.title?.forbid_question !== false && TITLE_QUESTION_OPEN.test(title)) &&
      !titleDangling(title)
  );
  if (retrospective) {
    const framed = /(?:تازه|افشا|روایت|جزئیات|گزارش|اسناد|سند|چگونه|چرا|بررسی|تحلیل|گذشته|پیشین|سال|پس از|در جریان|پرده|پشت|مستند|مصاحبه|خاطرات|اعتراف|بازخوانی|نگاهی)/u.test(title);
    add('retrospective_framing', framed);
  }

  const persianLetters = (text) => (String(text).match(/[\u0600-\u06FF]/g) || []).length;
  const latinLetters = (text) => (String(text).match(/[A-Za-z]/g) || []).length;
  // URLs and link targets are not prose; keep them out of the Persian ratio.
  const bodyForLanguage = String(body ?? '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ');
  const bodyLetters = persianLetters(bodyForLanguage) + latinLetters(bodyForLanguage);
  const persianShare = bodyLetters ? persianLetters(bodyForLanguage) / bodyLetters : 0;
  add('language_fa', persianLetters(title) > 0 && persianLetters(body) > 0 && persianShare >= 0.5, `${Math.round(persianShare * 100)}%`);
  add('quote_language', !quote || persianLetters(quote) >= latinLetters(quote), quote ? `${persianLetters(quote)}/${latinLetters(quote)}` : '');
  add('quote_complete', !quote || /[.!?؟…»"”)]\s*$/u.test(quote), quote ? quote.slice(-14) : '');
  const layout = normalizeLayout(profile.layout);
  const shortTone = profile.tone === 'casual' || profile.tone === 'energetic';
  // The short-quote and two-paragraph rules belong to short tones in the standard layout;
  // card and deep layouts keep their own structure and quote rules.
  add('quote_short', !shortTone || layout !== 'standard' || !quote || quote.length <= 110, quote ? String(quote.length) : '');

  const { content: bodyContent, source } = splitSourceLine(body, label);
  const paragraphs = bodyContent.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const minParagraphs = Number(rules.body?.min_paragraphs ?? 2);
  const maxParagraphs = Number(rules.body?.max_paragraphs ?? 3);
  add('body_paragraphs', type === 'breaking' || layout === 'card' ? true : paragraphs.length >= minParagraphs, `${paragraphs.length}`);
  // Short tones (casual, energetic) are deliberately two short paragraphs in the standard layout.
  const casualShort = shortTone && layout === 'standard';
  const maxShortParagraphs = profile.tone === 'energetic' ? 3 : 2;
  add('body_paragraphs_max', paragraphs.length <= (casualShort ? maxShortParagraphs : maxParagraphs + 1), `${paragraphs.length}`, casualShort);
  if (profile.tone === 'analytical' && layout === 'standard' && type !== 'breaking') {
    add('analytical_paragraphs', paragraphs.length === 3, `${paragraphs.length}`, true);
  }

  const bulletLines = bodyContent.split('\n').filter((line) => /^\s*[-–•]\s+\S/.test(line)).length;
  if (layout === 'card') {
    const cardSentences = splitSentences(paragraphs.join(' '));
    add('layout_card', bulletLines === 0 && cardSentences.length >= 1 && cardSentences.length <= 2, `${cardSentences.length} جمله`);
    add('layout_no_quote', quote.length === 0, '', false);
  } else if (layout === 'deep') {
    // Bullets in the deep layout are optional: use them only when the news has two or more
    // independent points; a single bullet or a fragment is not a real list.
    const bulletTexts = bodyContent
      .split('\n')
      .map((line) => line.match(/^\s*[-–•]\s+(.+)$/)?.[1]?.trim())
      .filter(Boolean);
    const bulletsOk = bulletLines === 0 || (bulletLines >= 2 && bulletTexts.every((text) => text.split(/\s+/).filter(Boolean).length >= 3));
    add('layout_bullets', bulletsOk, `${bulletLines}`, false);
  }

  const lastParagraph = paragraphs.at(-1) || '';
  const cues = Array.isArray(rules.body?.why_cues) && rules.body.why_cues.length
    ? new RegExp(rules.body.why_cues.map(escapeRegExp).join('|'), 'u')
    : DEFAULT_WHY_CUES;
  const whyOk = type === 'breaking' || layout === 'card' || cues.test(lastParagraph);
  add('why', whyOk, '', false);
  add('why_style', type === 'breaking' || layout === 'card' || !WHY_TEMPLATE.test(lastParagraph), '', true);
  const formalHit = profile.tone === 'energetic' ? String(bodyContent).match(FORMAL_VERB) : null;
  add('colloquial', profile.tone !== 'energetic' || !formalHit, formalHit ? formalHit[1] : '', true);
  // The grin emoji belongs to the joke, and the joke ends with an exclamation mark.
  add('joke_mark', profile.tone !== 'energetic' || !/😁/u.test(bodyContent) || /!\s*😁/u.test(bodyContent), '', true);
  add('why_label', !WHY_LABEL.test(body));

  const sourceUrl = source.match(/https?:\/\/[^\s)]+/)?.[0] ?? '';
  const labelOk = source ? hasLabel(source.split('\n').at(-1), label) : false;
  const sourceRequired = rules.source_line?.required !== false;
  add(
    'source',
    sourceRequired ? Boolean(source) && labelOk && canonicalEqual(sourceUrl, url) : !source || (labelOk && canonicalEqual(sourceUrl, url)),
    source ? 'ok' : 'missing'
  );
  add('source_once', !url || body.split(url).length - 1 <= 1, url ? String(body.split(url).length - 1) : '', false);
  add('source_url', canonicalEqual(parsed.source_url, url));

  const sourceText = `${article.title ?? ''} ${article.description ?? ''} ${article.content ?? ''}`;
  const allowed = new Set(
    [url, ...(sourceText.match(/https?:\/\/[^\s)\]>]+/g) || [])]
      .map((link) => link.replace(/[.,،؛!؟]+$/u, ''))
      .map(canonicalOrEmpty)
      .filter(Boolean)
  );
  const bodyLinks = [...`${body}\n${quote}`.matchAll(/https?:\/\/[^\s)\]>]+/g)]
    .map((match) => match[0].replace(/[.,،؛!؟]+$/u, ''))
    .map(canonicalOrEmpty)
    .filter(Boolean);
  const invented = bodyLinks.filter((link) => !allowed.has(link));
  add('links_grounded', invented.length === 0, invented.slice(0, 3).join(','));

  add('no_placeholder', !PLACEHOLDER.test(`${body}\n${quote}`));
  add('banned_phrases', !bannedHit(body) && !bannedHit(quote));
  const tags = (`${body}\n${quote}`.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  add('hashtags', rules.style?.hashtags === false ? tags === 0 : true);
  // The siren belongs to the breaking marker, not to the tone emoji budget.
  const titleForEmoji = type === 'breaking' ? title.replace(/^🚨\s*/u, '') : title;
  const emojiCount = (`${titleForEmoji}\n${body}\n${quote}`.match(EMOJI) || []).length;
  const emojiMax = Number(rules.style?.emoji_max);
  add('emoji_limit', !Number.isFinite(emojiMax) || emojiCount <= emojiMax, `${emojiCount}/${emojiMax}`, false);
  EMOJI.lastIndex = 0;
  add('title_emoji', !EMOJI.test(titleForEmoji), '', false);
  EMOJI.lastIndex = 0;

  const caption = [title, body, quote].filter(Boolean).join('\n\n');
  const limit = Number(content.caption_safe_limit ?? 900);
  add('caption', visibleLength(caption) <= limit, `${visibleLength(caption)}/${limit}`);
  add('length', Boolean(bounds) && visibleLength(body) >= Math.ceil(bounds[0] * 0.9) && visibleLength(body) <= Math.floor(bounds[1] * 1.1), `${visibleLength(body)}/${bounds?.[1] ?? ''}`);

  add('image_exact', parsed.image_url === '' || parsed.image_url === imageUrl);
  if (imageUrl && content.image === 'lead' && type !== 'deep' && !parsed.image_url) {
    add('image_used', false, 'allowed image missing');
  } else {
    add('image_used', true);
  }
  add('deep_with_image', !(parsed.image_url && type === 'deep'));
  add('dedupe_key', /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(parsed.dedupe_key ?? '')));
  const footer = String(rules.required_footer ?? '').trim();
  add('footer', !footer || body.includes(footer));

  const sourceNumbers = new Set([
    ...numbersIn([article.title, article.description, article.content].join(' ')),
    ...spelledNumbersIn([article.title, article.description, article.content].join(' ')),
  ]);
  const bodyForNumbers = `${body}\n${quote}`
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ');
  const bodyNumbers = [...new Set(numbersIn(bodyForNumbers))].filter((number) => number.length > 1);
  const unmatched = bodyNumbers.filter((number) => !sourceNumbers.has(number));
  add('numbers_grounded', unmatched.length === 0, unmatched.slice(0, 6).join(','), false);

  const publishedAt = article.published || context.publishedAt || '';
  const fresh = freshness(publishedAt, context.now, { maxAgeHours: content.freshness_hours });
  add('category_fresh', fresh.ok, `${fresh.ageHours}h/${fresh.maxAgeHours}h`);

  return finish();
}

export function buildRepairMessage({ user, parsed, qa }) {
  const problems = [...(qa?.problems ?? []), ...((qa?.warnings ?? []).filter((name) => ['why', 'numbers_grounded', 'layout_bullets', 'title_emoji'].includes(name)))];
  const failedCheck = (name) => (qa?.checks ?? []).find((check) => check.name === name && !check.ok);
  const noteFor = (name) => {
    const detail = failedCheck(name)?.detail || '';
    if (name === 'title_words' && /^\d+\/\d+$/.test(detail)) {
      const [words, max] = detail.split('/');
      return `- title_words (${detail}): تیتر الان ${words} کلمه است و سقف ${max} کلمه است؛ تیتر را با جملهٔ کامل و با حفظ فعل بازنویسی کن، نه با حذف کلمهٔ آخر یا بریدن وسط جمله (مثلاً «خبرساز شد» یا «در سال» را ناقص رها نکن).`;
    }
    if (name === 'length' && /^\d+\/\d+$/.test(detail)) {
      const [size, max] = detail.split('/');
      return `- length (${detail}): بدنه الان ${size} کاراکتر است و سقف این لحن ${max} کاراکتر است؛ آن را کوتاه‌تر و کامل بازنویسی کن، نه با بریدن وسط جمله.`;
    }
    if (name === 'analytical_paragraphs' && /^\d+$/.test(detail)) {
      return `- analytical_paragraphs (${detail}): بدنه الان ${detail} پاراگراف دارد؛ باید دقیقاً سه پاراگراف جدا با یک خط خالی باشد: خبر، زمینه و علت، پیامد و جمع‌بندی.`;
    }
    return `- ${name}${detail ? ` (${detail})` : ''}: ${QA_HINTS[name] || 'این مورد را اصلاح کن.'}`;
  };
  const notes = problems.map(noteFor);
  return `${user}

## بازبینی کیفیت رد شد
مشکلات خروجی قبلی:
${notes.join('\n')}

خروجی قبلی:
${JSON.stringify(parsed)}

همان خبر را با همان فکت‌های منبع بازنویسی کن، فقط مشکلات بالا را برطرف کن و دقیقاً یک آبجکت JSON معتبر با همان قرارداد بده. هیچ فیلد جدید یا متن اضافه‌ای بیرون JSON نگذار. اگر در خروجی قبلی نقل‌قول کامل و فارسی داشتی، آن را در بازنویسی حفظ کن.`;
}
