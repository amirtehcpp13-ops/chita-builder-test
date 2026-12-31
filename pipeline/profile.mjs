import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { LAYOUTS, DEFAULT_LAYOUT, applyLayoutContent, layoutOverridesTitle } from './layouts.mjs';
import { TONES, DEFAULT_TONE, normalizeTone, applyToneContent, toneEmojiMax, toneTemperature } from './tones.mjs';

export { TONES };

export const PROFILE_VERSION = 1;
export const POST_TYPES = ['breaking', 'standard', 'deep'];
export const VERIFICATIONS = ['official', 'reported', 'rumor', 'unverified'];
export const ORIGINS = ['domestic', 'foreign'];
export const LANGS = ['fa', 'en'];
export const AUDIENCES = ['general', 'beginner', 'expert'];

export const DEFAULT_CONTENT = {
  post_types: { breaking: [150, 400], standard: [350, 800], deep: [800, 1500] },
  title_max_words: 12,
  caption_safe_limit: 900,
  freshness_hours: 72,
  bullet: true,
  emoji: 'low',
  why_matters: true,
  quote_for_long: true,
  image: 'lead',
  source_line: 'منبع:',
};

export const DEFAULT_RULES = {
  version: 1,
  banned_phrases: [],
  banned_topics: [],
  required_footer: '',
  title: { max_words: 12, forbid_question: true, forbid_clickbait: true },
  body: { min_paragraphs: 2, max_paragraphs: 3, require_why_paragraph: true },
  style: { emoji_max: 3, hashtags: false, bullets_allowed: true, formal_verbs_check: false },
  grounding: { numbers_from_source: true, links_from_source: true, no_placeholders: true },
  source_line: { required: true, label: 'منبع:' },
};

export class ProfileError extends Error {
  constructor(errors) {
    super(`PROFILE_INVALID: ${errors.join(' | ')}`);
    this.name = 'ProfileError';
    this.errors = errors;
  }
}

const SLOT_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function slotMinutes(slot) {
  const match = SLOT_RE.exec(String(slot ?? ''));
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function inQuietRange(minutes, quietHours = []) {
  if (!Array.isArray(quietHours) || quietHours.length !== 2) return false;
  const start = slotMinutes(quietHours[0]);
  const end = slotMinutes(quietHours[1]);
  if (start == null || end == null) return false;
  if (start === end) return false;
  if (start < end) return minutes >= start && minutes < end;
  return minutes >= start || minutes < end;
}

function isHttpUrl(value) {
  try {
    const parsed = new URL(String(value));
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function mergeRules(raw = {}) {
  return {
    ...DEFAULT_RULES,
    ...raw,
    title: { ...DEFAULT_RULES.title, ...(raw.title ?? {}) },
    body: { ...DEFAULT_RULES.body, ...(raw.body ?? {}) },
    style: { ...DEFAULT_RULES.style, ...(raw.style ?? {}) },
    grounding: { ...DEFAULT_RULES.grounding, ...(raw.grounding ?? {}) },
    source_line: { ...DEFAULT_RULES.source_line, ...(raw.source_line ?? {}) },
    banned_phrases: Array.isArray(raw.banned_phrases) ? raw.banned_phrases.filter(Boolean) : [],
    banned_topics: Array.isArray(raw.banned_topics) ? raw.banned_topics.filter(Boolean) : [],
  };
}

export function validateProfile({ profile, sources, rules }) {
  const errors = [];
  const warnings = [];

  if (!profile || typeof profile !== 'object') return { errors: ['فایل پروفایل خوانده نشد.'], warnings };
  if (Number(profile.version ?? PROFILE_VERSION) !== PROFILE_VERSION) {
    errors.push('نسخه پروفایل پشتیبانی نمی‌شود.');
  }

  const categories = Array.isArray(profile.categories) ? profile.categories : [];
  if (!categories.length) errors.push('دسته‌ای تعریف نشده است.');
  const categoryIds = new Set();
  for (const category of categories) {
    const id = String(category?.id ?? '').trim();
    if (!id) errors.push('دسته بدون شناسه پیدا شد.');
    else if (categoryIds.has(id)) errors.push(`شناسه دسته تکراری است: ${id}`);
    else categoryIds.add(id);
    if (!String(category?.label ?? '').trim()) errors.push(`دسته ${id || '?'} برچسب ندارد.`);
    if (!Number.isFinite(Number(category?.weekly_quota)) || Number(category.weekly_quota) < 0) {
      errors.push(`سهمیه هفتگی دسته ${id || '?'} نامعتبر است.`);
    }
  }

  const schedule = profile.schedule ?? {};
  const scheduleMode = String(schedule.mode ?? 'slots').trim();
  if (!['slots', 'always_on'].includes(scheduleMode)) errors.push('حالت زمان‌بندی نامعتبر است.');
  const slots = Array.isArray(schedule.slots) ? schedule.slots : [];
  const slotMins = [];
  if (scheduleMode === 'always_on') {
    const hourlyCap = Number(schedule.hourly_cap ?? 2);
    if (!Number.isInteger(hourlyCap) || hourlyCap < 1) errors.push('سقف پست در ساعت نامعتبر است.');
    if (schedule.daily_cap !== null && schedule.daily_cap !== undefined && schedule.daily_cap !== '') {
      const dailyCap = Number(schedule.daily_cap);
      if (!Number.isInteger(dailyCap) || dailyCap < 1) errors.push('سقف پست روزانه نامعتبر است.');
    }
  } else {
    if (!slots.length) errors.push('هیچ اسلات انتشار تعریف نشده است.');
    for (const slot of slots) {
      const mins = slotMinutes(slot);
      if (mins == null) errors.push(`قالب ساعت اسلات نامعتبر است: ${slot}`);
      else slotMins.push(mins);
    }
    if (new Set(slots).size !== slots.length) errors.push('ساعت اسلات تکراری است.');
    if (slotMins.some((mins, index) => index > 0 && mins <= slotMins[index - 1])) {
      errors.push('اسلات‌ها باید مرتب و بدون تکرار باشند.');
    }
    const maxPerDay = Number(schedule.max_posts_per_day);
    const maxPerSlot = Number(schedule.max_posts_per_slot ?? 1);
    if (!Number.isInteger(maxPerDay) || maxPerDay < 1) errors.push('سقف پست روزانه نامعتبر است.');
    if (!Number.isInteger(maxPerSlot) || maxPerSlot < 1) errors.push('سقف پست هر اسلات نامعتبر است.');
    if (Number.isInteger(maxPerDay) && Number.isInteger(maxPerSlot) && slots.length && maxPerDay > slots.length * maxPerSlot) {
      errors.push('سقف پست روزانه از ظرفیت اسلات‌ها بیشتر است.');
    }
    if (Number.isFinite(Number(schedule.posts_per_day)) && Number(schedule.posts_per_day) > maxPerDay) {
      errors.push('تعداد پست روزانه از سقف روزانه بیشتر است.');
    }
  }
  if (!Number.isFinite(Number(schedule.min_gap_minutes ?? 12)) || Number(schedule.min_gap_minutes ?? 12) < 0) {
    errors.push('حداقل فاصله بین پست‌ها نامعتبر است.');
  }
  const quiet = Array.isArray(schedule.quiet_hours) ? schedule.quiet_hours : [];
  if (quiet.length && quiet.length !== 2) errors.push('ساعت‌های خاموشی باید دو مقدار باشند.');
  if (quiet.length === 2 && (slotMinutes(quiet[0]) == null || slotMinutes(quiet[1]) == null)) {
    errors.push('قالب ساعت‌های خاموشی نامعتبر است.');
  }
  for (const mins of slotMins) {
    if (inQuietRange(mins, quiet)) errors.push(`اسلات ${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')} داخل ساعت خاموشی است.`);
  }
  if (!String(profile.timezone ?? '').trim()) errors.push('منطقه زمانی تعیین نشده است.');
  else {
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: profile.timezone }).format(new Date());
    } catch {
      errors.push(`منطقه زمانی نامعتبر است: ${profile.timezone}`);
    }
  }

  const content = { ...DEFAULT_CONTENT, ...(profile.content ?? {}) };
  if (profile.layout !== undefined && !LAYOUTS.includes(String(profile.layout))) {
    errors.push('چینش پست نامعتبر است.');
  }
  if (profile.tone !== undefined && !TONES.includes(String(profile.tone))) {
    errors.push('لحن پست نامعتبر است.');
  }
  if (!Number.isFinite(Number(content.title_max_words)) || Number(content.title_max_words) < 3) errors.push('سقف کلمات تیتر نامعتبر است.');
  if (!Number.isFinite(Number(content.caption_safe_limit)) || Number(content.caption_safe_limit) > 1024) errors.push('سقف کپشن نامعتبر است.');
  if (!Number.isFinite(Number(content.freshness_hours)) || Number(content.freshness_hours) < 1) errors.push('پنجره تازگی نامعتبر است.');
  if (!['lead', 'none'].includes(content.image)) errors.push('تنظیم تصویر باید lead یا none باشد.');
  if (!['none', 'low', 'medium'].includes(content.emoji)) errors.push('تنظیم ایموجی نامعتبر است.');
  for (const type of POST_TYPES) {
    const range = content.post_types?.[type];
    if (!Array.isArray(range) || range.length !== 2 || !(range[0] > 0) || !(range[1] >= range[0])) {
      errors.push(`بازه طول برای نوع پست ${type} نامعتبر است.`);
    }
  }

  const relevance = profile.relevance ?? { mode: 'off' };
  if (!['keywords', 'off'].includes(relevance.mode)) errors.push('حالت گیت ربط باید keywords یا off باشد.');
  if (relevance.mode === 'keywords' && !(Array.isArray(relevance.include) && relevance.include.length)) {
    errors.push('در حالت کلیدواژه‌ای، فهرست کلیدواژه‌ها خالی است.');
  }
  const mix = profile.source_mix ?? { domestic_ratio: 0.5 };
  if (!Number.isFinite(Number(mix.domestic_ratio)) || Number(mix.domestic_ratio) < 0 || Number(mix.domestic_ratio) > 1) {
    errors.push('نسبت منابع داخلی باید بین صفر و یک باشد.');
  }

  const model = profile.model ?? {};
  if (model.provider && model.provider !== 'openai-compatible') errors.push('ارائه‌دهنده مدل پشتیبانی نمی‌شود.');
  if (!model.base_url) warnings.push('نشانی سرویس مدل خالی است؛ پیش از اجرای واقعی باید تنظیم شود.');
  if (!model.model) warnings.push('نام مدل خالی است؛ پیش از اجرای واقعی باید تنظیم شود.');
  if (model.base_url && !isHttpUrl(model.base_url)) errors.push('نشانی سرویس مدل نامعتبر است.');
  for (const item of [...(Array.isArray(model.fallbacks) ? model.fallbacks : []), model.fallback]) {
    if (item && item.base_url && !isHttpUrl(item.base_url)) errors.push('نشانی سرویس مدل پشتیبان نامعتبر است.');
  }

  const list = Array.isArray(sources?.sources) ? sources.sources : [];
  const enabled = list.filter((source) => source && source.enabled !== false);
  if (!enabled.length) errors.push('هیچ منبع فعالی تعریف نشده است.');
  const sourceIds = new Set();
  for (const source of list) {
    const id = String(source?.id ?? '').trim();
    if (!id) {
      errors.push('منبع بدون شناسه پیدا شد.');
      continue;
    }
    if (sourceIds.has(id)) errors.push(`شناسه منبع تکراری است: ${id}`);
    sourceIds.add(id);
    const isTelegram = source.type === 'telegram_channel' || Boolean(source.username);
    if (isTelegram) {
      const username = String(source.username ?? '').replace(/^@/, '');
      if (!/^[A-Za-z0-9_]{4,64}$/.test(username)) errors.push(`نام کاربری کانال منبع ${id} نامعتبر است.`);
    } else if (!isHttpUrl(source.feed_url)) {
      errors.push(`نشانی فید منبع ${id} نامعتبر است.`);
    }
    if (!ORIGINS.includes(source.origin)) errors.push(`منشأ منبع ${id} باید domestic یا foreign باشد.`);
    if (!LANGS.includes(source.lang)) errors.push(`زبان منبع ${id} باید fa یا en باشد.`);
    for (const cat of source.categories ?? []) {
      if (!categoryIds.has(cat)) errors.push(`منبع ${id} به دسته ناشناخته ${cat} اشاره دارد.`);
    }
  }

  if (rules) {
    if (rules.title?.forbid_question && !['boolean', 'undefined'].includes(typeof rules.title.forbid_question)) {
      errors.push('قاعده تیتر نامعتبر است.');
    }
    if (!Array.isArray(rules.banned_phrases)) errors.push('فهرست عبارت‌های ممنوع نامعتبر است.');
    if (rules.body && Number(rules.body.min_paragraphs) < 1) errors.push('حداقل پاراگراف نامعتبر است.');
  }

  return { errors, warnings };
}

// Effective body length ranges for a post type: the tone may shorten the standard layout,
// but card and deep layouts keep their own ranges.
export function effectivePostTypes(content = {}, layout = DEFAULT_LAYOUT) {
  const id = LAYOUTS.includes(String(layout ?? '').trim()) ? String(layout).trim() : DEFAULT_LAYOUT;
  const base = content.post_types ?? DEFAULT_CONTENT.post_types;
  if (id !== 'standard') return base;
  return { ...base, ...(content.tone_post_types ?? {}) };
}

export function normalizeProfile(profile, sources, rules, prompt) {
  const layout = LAYOUTS.includes(String(profile.layout ?? '').trim()) ? String(profile.layout).trim() : DEFAULT_LAYOUT;
  const tone = normalizeTone(profile.tone);
  const baseContent = { ...DEFAULT_CONTENT, ...(profile.content ?? {}) };
  baseContent.post_types = { ...DEFAULT_CONTENT.post_types, ...(profile.content?.post_types ?? {}) };
  delete baseContent.tone_post_types;
  const content = applyToneContent(applyLayoutContent(baseContent, layout), tone);
  const mergedRules = mergeRules(rules ?? {});
  if (!rules?.title?.max_words || layoutOverridesTitle(layout)) mergedRules.title.max_words = content.title_max_words;
  // A tone may set its own title limit (energetic: short punchy titles) for the standard layout.
  if (layout === 'standard' && Number(content.tone_title_max_words) > 0) mergedRules.title.max_words = Number(content.tone_title_max_words);
  mergedRules.style.emoji_max = toneEmojiMax(tone);
  const mergedProfile = {
    ...profile,
    version: Number(profile.version ?? PROFILE_VERSION),
    language: profile.language || 'fa',
    timezone: profile.timezone || 'Asia/Tehran',
    tone,
    layout,
    audience: profile.audience || 'general',
    content,
    relevance: { mode: 'off', include: [], exclude: [], ...(profile.relevance ?? {}) },
    source_mix: { mode: 'balanced', domestic_ratio: 0.5, enforce: 'soft', ...(profile.source_mix ?? {}) },
    model: {
      provider: 'openai-compatible',
      base_url: '',
      model: '',
      fallback: { base_url: '', model: '' },
      max_tokens: 2200,
      temperature: 0.6,
      ...(profile.model ?? {}),
    },
    features: { auto_discover: true, source_health: true, bypass: false, ...(profile.features ?? {}) },
  };
  mergedProfile.model.fallback = { base_url: '', model: '', ...(profile.model?.fallback ?? {}) };
  mergedProfile.model.temperature = toneTemperature(tone);
  const fallbackList = Array.isArray(profile.model?.fallbacks) ? profile.model.fallbacks : [];
  const normalizedFallbacks = fallbackList
    .map((item) => ({ base_url: '', model: '', ...(item ?? {}) }))
    .filter((item) => item.base_url && item.model);
  if (normalizedFallbacks.length) {
    mergedProfile.model.fallbacks = normalizedFallbacks;
    mergedProfile.model.fallback = { ...normalizedFallbacks[0] };
  } else if (mergedProfile.model.fallback.base_url && mergedProfile.model.fallback.model) {
    mergedProfile.model.fallbacks = [{ ...mergedProfile.model.fallback }];
  } else {
    mergedProfile.model.fallbacks = [];
  }
  return {
    profile: mergedProfile,
    sources: (sources?.sources ?? []).map((source) => ({ enabled: true, type: 'news', categories: [], ...source })),
    rules: mergedRules,
    prompt: String(prompt ?? ''),
  };
}

export async function loadProfile(dir) {
  const base = resolve(dir);
  const read = async (name, fallback) => {
    try {
      return await readFile(resolve(base, name), 'utf8');
    } catch (error) {
      if (fallback !== undefined) return fallback;
      throw new ProfileError([`فایل ${name} پیدا نشد.`]);
    }
  };
  let profileRaw;
  let sourcesRaw;
  let rulesRaw;
  try {
    profileRaw = JSON.parse(await read('profile.json'));
  } catch (error) {
    if (error instanceof ProfileError) throw error;
    throw new ProfileError(['فایل profile.json معتبر نیست.']);
  }
  try {
    sourcesRaw = JSON.parse(await read('sources.json'));
  } catch (error) {
    if (error instanceof ProfileError) throw error;
    throw new ProfileError(['فایل sources.json معتبر نیست.']);
  }
  try {
    rulesRaw = JSON.parse(await read('rules.json', '{}'));
  } catch {
    throw new ProfileError(['فایل rules.json معتبر نیست.']);
  }
  const prompt = await read('prompt.md', '');

  const normalized = normalizeProfile(profileRaw, sourcesRaw, rulesRaw, prompt);
  const { errors, warnings } = validateProfile({ profile: normalized.profile, sources: sourcesRaw, rules: normalized.rules });
  if (errors.length) throw new ProfileError(errors);
  return { dir: base, ...normalized, warnings };
}
