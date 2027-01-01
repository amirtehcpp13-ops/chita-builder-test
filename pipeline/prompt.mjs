import { POST_TYPES, VERIFICATIONS, effectivePostTypes } from './profile.mjs';
import { layoutPrompt, layoutBodyRule, normalizeLayout } from './layouts.mjs';
import { tonePrompt, toneHint, normalizeTone } from './tones.mjs';

export function categoryList(profile) {
  return (profile.categories ?? []).map((category) => `${category.id} (${category.label})`).join('، ');
}

export function outputContract(profile, rules = {}) {
  const content = profile.content;
  const effectiveRanges = effectivePostTypes(content, profile.layout);
  const ranges = POST_TYPES.map((type) => `${type}: ${effectiveRanges[type][0]} تا ${effectiveRanges[type][1]} کاراکتر`).join('، ');
  const label = rules.source_line?.label || content.source_line || 'منبع:';
  const sourceLine = rules.source_line?.required !== false;
  const titleMax = profile.layout === 'standard' && Number(content.tone_title_max_words) > 0 ? Number(content.tone_title_max_words) : content.title_max_words;
  return `## قرارداد خروجی (ثابت — همیشه رعایت شود)

فقط یک آبجکت JSON معتبر بده؛ بدون هیچ متن، توضیح یا بلوک کد پیش و پس از آن.

{
  "decision": "publish" یا "skip",
  "reason_code": "ok" یا "thin" یا "no_source" یا "stale" یا "promo" یا "off_topic" یا "unverified" یا "duplicate",
  "reason": "اگر skip بود، یک جمله کوتاه",
  "category": ${(profile.categories ?? []).map((category) => `"${category.id}"`).join(' یا ')},
  "post_type": "breaking" یا "standard" یا "deep",
  "importance": ۳ تا ۵,
  "title": "",
  "body": "",
  "quote": "",
  "key_facts": ["", ""],
  "numbers": [{"label": "", "value": "", "unit": ""}],
  "entities": {"companies": [], "models": [], "people": []},
  "verification": ${VERIFICATIONS.map((value) => `"${value}"`).join(' یا ')},
  "source_url": "دقیقاً همان لینک ورودی",
  "image_url": "دقیقاً همان تصویر ورودی یا رشته خالی",
  "dedupe_key": "شرکت-محصول-رویداد با حروف کوچک لاتین و خط تیره"
}

قواعد ثابت:
- فقط وقتی publish کن که اهمیت خبر ۳ یا بیشتر باشد.
- دسته باید یکی از این شناسه‌ها باشد: ${categoryList(profile)}.
- نوع پست و طول بدنه: ${ranges}.
- طول بدنه را دقیق رعایت کن؛ بدنهٔ کوتاه‌تر یا بلندتر از این بازه رد می‌شود.
- تیتر حداکثر ${titleMax} کلمه، یک جمله کامل خبری با فعل و معنای تمام (نه عبارت ناقص یا نیمه‌کاره مثل «موشک‌های»، «در سال» یا «خبرساز» بدون فعل)، بدون علامت سؤال و بدون Markdown.
- لحن خواسته‌شده: ${toneHint(profile.tone)}
${layoutBodyRule(profile.layout, profile.tone)}
${sourceLine ? `- خط پایانی بدنه دقیقاً با «${label}» شروع شود و لینک منبع همان لینک ورودی باشد.` : '- خط منبع نگذار؛ بدنه با آخرین پاراگراف تمام می‌شود و لینک منبع فقط در فیلد source_url می‌آید.'}
- image_url یا رشته خالی است یا دقیقاً همان تصویر مجاز ورودی؛ آدرس تازه نساز.
- هیچ عدد، نام، تاریخ یا لینکی از خودت اضافه نکن؛ همه باید در متن خبر باشند.
- موضع یا نقل‌قول طرف‌ها را فقط با نسبت‌دهی به گوینده بیاور؛ جملهٔ بی‌نسبت مثل «دشمن باید بداند» یا «ما پیروز می‌شویم» ننویس.
- هشتگ نگذار.`;
}

export function buildSystemPrompt({ profile, rules = {}, prompt }) {
  const base = String(prompt ?? '').trim();
  const tone = normalizeTone(profile?.tone);
  const layout = normalizeLayout(profile?.layout);
  const sourceLine = rules?.source_line?.required !== false;
  const baseText = sourceLine
    ? base
    : base
        .split('\n')
        .filter((line) => !/خط منبع|خط پایانی/.test(line))
        .join('\n');
  return [baseText, tonePrompt(tone, layout), layoutPrompt(layout, { sourceLine }), outputContract(profile, rules)].filter(Boolean).join('\n\n---\n\n');
}

export function buildUserMessage({ profile, source, item, article, url, now, imageUrl = '', maxAgeHours = 72 }) {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    host = '';
  }
  const categoryLabel = item?.plannedCategory
    ? (profile.categories ?? []).find((category) => category.id === item.plannedCategory)?.label || item.plannedCategory
    : '';
  const imageBlock = imageUrl
    ? `تصویر شاخص (image_url): ${imageUrl}\nتوضیح تصویر (image_alt): ${article?.imageAlt || ''}`
    : 'تصویر شاخص (image_url): ندارد';
  const lines = [
    `عنوان: ${article?.title || item?.title || ''}`,
    `تاریخ انتشار: ${article?.published || item?.published || ''}`,
    `لینک: ${url}`,
    `نام منبع: ${host || source?.name || ''}`,
    categoryLabel ? `دسته پیشنهادی: ${categoryLabel}` : '',
    `تاریخ جاری: ${now}`,
    `حداکثر سن مجاز: ${maxAgeHours} ساعت`,
    imageBlock,
    '',
    'متن خبر:',
    String(article?.content || item?.summary || '').slice(0, 20000),
  ];
  return lines.filter((line, index) => line !== '' || (index > 0 && lines[index - 1] !== '')).join('\n');
}
