import { sendText } from './telegram.mjs';
import { zonedParts } from './store.mjs';

export const ALERT_COOLDOWN_HOURS = 24;

export function formatAlert(text) {
  const value = String(text ?? '').trim();
  if (!value) return value;
  return value.startsWith('🚨') ? value : `🚨 ${value}`;
}

// Where the owner should look first for each kind of alert.
const ALERT_LINK_TARGETS = {
  model_config: { label: 'تنظیمات', key: 'profileUrl' },
  model_model: { label: 'تنظیمات', key: 'profileUrl' },
  model_auth: { label: 'کلیدها', key: 'secretsUrl' },
  model_rate: { label: 'کلیدها', key: 'secretsUrl' },
  model_timeout: { label: 'کلیدها', key: 'secretsUrl' },
  send_failed: { label: 'کلیدها', key: 'secretsUrl' },
  telegram_auth: { label: 'کلیدها', key: 'secretsUrl' },
  token_expiry: { label: 'تنظیمات', key: 'profileUrl' },
  token_expiry_1: { label: 'تنظیمات', key: 'profileUrl' },
  token_expiry_7: { label: 'تنظیمات', key: 'profileUrl' },
  token_expiry_past: { label: 'تنظیمات', key: 'profileUrl' },
};

export function githubContext(env = process.env) {
  const server = String(env?.GITHUB_SERVER_URL || 'https://github.com').replace(/\/+$/, '');
  const repo = String(env?.GITHUB_REPOSITORY || '').trim();
  if (!repo) return null;
  const ref = String(env?.GITHUB_REF_NAME || 'main').trim() || 'main';
  const runId = String(env?.GITHUB_RUN_ID || '').trim();
  return {
    repo,
    runUrl: runId ? `${server}/${repo}/actions/runs/${runId}` : `${server}/${repo}/actions`,
    profileUrl: `${server}/${repo}/blob/${ref}/profile/profile.json`,
    secretsUrl: `${server}/${repo}/settings/secrets/actions`,
  };
}

// Adds a clickable link to the failed run (and to the setting that usually fixes it).
export function appendAlertLinks(text, code, env = process.env, { detail = '' } = {}) {
  const base = String(text ?? '').trim();
  const ctx = githubContext(env);
  if (!base || !ctx) return base;
  const lines = [base, ''];
  const target =
    ALERT_LINK_TARGETS[code] || (/PROFILE_INVALID/.test(String(detail)) ? { label: 'تنظیمات', key: 'profileUrl' } : null);
  if (target) lines.push(`${target.label}: ${ctx[target.key]}`);
  lines.push(`جزئیات اجرا: ${ctx.runUrl}`);
  return lines.join('\n');
}

export const ALERT_TEXTS = {
  model_auth: 'کلید مدل رد شد یا دسترسی ندارد.',
  model_model: 'نام مدل پیدا نشد یا بازنشسته شده.',
  model_rate: 'سهمیه یا محدودیت نرخ ارائه‌دهنده پر شده.',
  model_server: 'ارائه‌دهندهٔ مدل موقتاً خطا می‌دهد.',
  model_timeout: 'پاسخ مدل طول کشید و اجرا ادامه پیدا نکرد.',
  model_network: 'ارتباط با سرویس مدل برقرار نشد.',
  model_config: 'نشانی سرویس یا نام مدل در پروفایل خالی یا نادرست است.',
  send_failed: 'پیام به کانال نرسید.',
  telegram_auth: 'توکن ربات رد شد یا ربات به کانال دسترسی ندارد.',
  no_post: 'در اجراهای امروز هیچ خبری منتشر نشد.',
  external_clock_silent: 'بیش از یک روز است کرون بیرونی اجرا نشده.',
  token_expiry: 'توکن کرون بیرونی به‌زودی منقضی می‌شود.',
  all_sources_failed: 'در این اجرا هیچ منبع خبری جواب نداد.',
  run_failed: 'یک اجرا با خطا متوقف شد.',
};

// Each alert: a short title and numbered steps that tell the owner exactly what to do.
export const ALERT_GUIDES = {
  model_auth: {
    title: 'خطای کلید مدل',
    steps: [
      'لینک «کلیدها» را پایین باز کن.',
      'کنار راز LLM_API_KEY دکمهٔ ویرایش را بزن.',
      'کلید تازه از صفحهٔ ارائه‌دهنده بگیر و همان‌جا بگذار.',
      'اگر کلید پشتیبان هم داری، آن را بررسی کن.',
      'از تب اکشنز، گردشکار «راه‌اندازی اولیه» را اجرا کن تا کلید تست شود.',
    ],
  },
  model_model: {
    title: 'نام مدل درست نیست',
    steps: [
      'لینک «تنظیمات» را پایین باز کن.',
      'نام مدل را با یک مدل فعال از فهرست ارائه‌دهنده عوض کن.',
      'ذخیره کن و گردشکار «راه‌اندازی اولیه» را اجرا کن.',
    ],
  },
  model_rate: {
    title: 'سهمیهٔ مدل پر شد',
    steps: [
      'کاری لازم نیست؛ اجرای بعدی خودش دوباره تلاش می‌کند.',
      'اگر چند بار پشت سر هم تکرار شد، از لینک «کلیدها» یک کلید پشتیبان بگذار.',
      'برای دیدن متن خطا، لینک «جزئیات اجرا» را باز کن.',
    ],
  },
  model_server: {
    title: 'خطای موقت سرویس مدل',
    steps: [
      'کاری لازم نیست؛ اجرای بعدی خودش دوباره تلاش می‌کند.',
      'اگر تا چند ساعت تکرار شد، لینک «جزئیات اجرا» را ببین.',
    ],
  },
  model_timeout: {
    title: 'پاسخ مدل دیر رسید',
    steps: [
      'کاری لازم نیست؛ اجرای بعدی دوباره تلاش می‌کند.',
      'اگر زیاد تکرار شد، از لینک «کلیدها» یک کلید پشتیبان بگذار یا مدل سبک‌تری انتخاب کن.',
    ],
  },
  model_network: {
    title: 'ارتباط با مدل برقرار نشد',
    steps: [
      'لینک «تنظیمات» را باز کن و نشانی سرویس مدل را بررسی کن.',
      'اگر نشانی درست است، اجرای بعدی دوباره تلاش می‌کند.',
    ],
  },
  model_config: {
    title: 'تنظیمات مدل کامل نیست',
    steps: [
      'لینک «تنظیمات» را پایین باز کن.',
      'بخش مدل را ببین: نشانی سرویس و نام مدل باید پر و درست باشند.',
      'ذخیره کن و گردشکار «راه‌اندازی اولیه» را اجرا کن.',
    ],
  },
  send_failed: {
    title: 'ارسال به کانال شکست خورد',
    steps: [
      'کانال را باز کن و مطمئن شو ربات هنوز ادمین است و اجازهٔ ارسال دارد.',
      'اگر ربات را از کانال حذف کرده‌ای، دوباره ادمینش کن.',
      'اگر توکن ربات را عوض کرده‌ای، از لینک «کلیدها» راز TELEGRAM_BOT_TOKEN را به‌روز کن.',
      'گردشکار «راه‌اندازی اولیه» را اجرا کن.',
    ],
  },
  telegram_auth: {
    title: 'توکن ربات یا دسترسی کانال مشکل دارد',
    steps: [
      'لینک «کلیدها» را باز کن و راز TELEGRAM_BOT_TOKEN را با توکن تازه عوض کن.',
      'کانال را باز کن و مطمئن شو ربات ادمین است.',
      'گردشکار «راه‌اندازی اولیه» را اجرا کن.',
    ],
  },
  no_post: {
    title: 'امروز پستی منتشر نشد',
    steps: [
      'لینک «جزئیات اجرا» را باز کن و خطاهای اجرا را ببین.',
      'اگر خطای مدل بود، هشدار همان خطا هم برایت آمده؛ راهنمای آن را دنبال کن.',
      'اگر خبر تازه‌ای برای انتشار نبود، طبیعی است و کاری لازم نیست.',
    ],
  },
  external_clock_silent: {
    title: 'کرون بیرونی خاموش است',
    steps: [
      'به سرویس کرون بیرونی برو و آخرین اجرا را ببین.',
      'اگر خطای توکن گیت‌هاب می‌دهد، توکن تازه بساز و همان‌جا جایگزین کن.',
      'یک اجرای دستی بزن و نتیجه را ببین.',
    ],
  },
  token_expiry: {
    title: 'توکن گیت‌هاب دارد تمام می‌شود',
    steps: [
      'در گیت‌هاب یک توکن تازه بساز با دسترسی مخزن و گردشکار.',
      'توکن تازه را در سرویس کرون بیرونی جایگزین کن.',
      'تاریخ انقضای تازه را در لینک «تنظیمات» به‌روز کن.',
    ],
  },
  all_sources_failed: {
    title: 'هیچ منبعی جواب نداد',
    steps: [
      'لینک «جزئیات اجرا» را باز کن و خطاهای منابع را ببین.',
      'اگر چند منبع خطا دادند، نشانی منابع را در فایل منابع بررسی کن.',
      'اجرای بعدی دوباره تلاش می‌کند.',
    ],
  },
  run_failed: {
    title: 'اجرا با خطا متوقف شد',
    steps: [
      'لینک «جزئیات اجرا» را پایین باز کن.',
      'مرحلهٔ قرمزشده را ببین و متن خطا را بخوان.',
      'اگر خطا مربوط به تنظیمات بود، لینک «تنظیمات» را هم باز کن.',
    ],
  },
};

// Builds a neat alert message: title, what happened, optional extra line, numbered fix steps.
export function buildAlertText(code, extra = '') {
  const what = ALERT_TEXTS[code] || 'خطایی در اجرای ربات رخ داد.';
  const guide = ALERT_GUIDES[code];
  if (!guide) return what;
  const lines = [guide.title, '', what];
  if (extra) lines.push(extra);
  lines.push('', 'راهنمای رفع:');
  guide.steps.forEach((step, index) => lines.push(`${toFa(index + 1)}. ${step}`));
  return lines.join('\n');
}

export function alertForFailure(failure = '') {
  const value = String(failure ?? '');
  if (!value) return null;
  if (value.startsWith('send:')) {
    const telegramAuth = /TELEGRAM_(401|403)/.test(value);
    const code = telegramAuth ? 'telegram_auth' : 'send_failed';
    return { code, text: buildAlertText(code) };
  }
  const map = {
    auth: 'model_auth',
    model: 'model_model',
    rate: 'model_rate',
    server: 'model_server',
    timeout: 'model_timeout',
    network: 'model_network',
    config: 'model_config',
  };
  const code = map[value];
  if (!code) return null;
  return { code, text: buildAlertText(code) };
}

export function shouldAlert(state, code, now, cooldownHours = ALERT_COOLDOWN_HOURS) {
  const alerts = (state.alerts ??= {});
  const last = Date.parse(String(alerts[code] ?? ''));
  const nowMs = Date.parse(String(now));
  if (!Number.isFinite(nowMs)) return true;
  if (Number.isFinite(last) && nowMs - last < cooldownHours * 3600000) return false;
  return true;
}

export function recordAlert(state, code, now) {
  const alerts = (state.alerts ??= {});
  alerts[code] = now;
}

export function tokenExpiryAlert(profile, now) {
  const raw = String(profile?.owner?.token_expires_at ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const today = zonedParts(now, profile?.schedule?.timezone || 'Asia/Tehran').dateKey;
  const days = Math.round((Date.parse(`${raw}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (!Number.isFinite(days)) return null;
  if (days < 0) return { code: 'token_expiry_past', text: buildAlertText('token_expiry', 'مهلت: تاریخ انقضا گذشته است.') };
  if (days <= 1) return { code: 'token_expiry_1', text: buildAlertText('token_expiry', `مهلت: فقط ${toFa(Math.max(days, 0))} روز مانده.`) };
  if (days <= 7) return { code: 'token_expiry_7', text: buildAlertText('token_expiry', `مهلت: ${toFa(days)} روز مانده.`) };
  return null;
}

function toFa(value) {
  return String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
}

export function externalClockAlert(state, { now, trigger = 'manual' } = {}) {
  if (trigger !== 'schedule') return null;
  const last = Date.parse(String(state.lastExternalTick ?? ''));
  if (!Number.isFinite(last)) return null;
  const nowMs = Date.parse(String(now));
  if (!Number.isFinite(nowMs)) return null;
  if (nowMs - last > 26 * 3600000) return { code: 'external_clock_silent', text: buildAlertText('external_clock_silent') };
  return null;
}

export function dailyCard(state, date) {
  const posts = (state.published ?? []).filter((entry) => String(entry.slot ?? '').startsWith(`${date}T`));
  if (!posts.length) return null;
  const lines = [`کارت روز ${date}`, `${posts.length} پست منتشر شد:`];
  for (const post of posts.slice(0, 8)) lines.push(`• ${post.title}`);
  return lines.join('\n');
}

export async function notifyOwner({ token, chatId, text, baseUrl = 'https://api.telegram.org', fetchImpl = fetch }) {
  if (!token || !chatId || !text) return { ok: false, reason: 'missing' };
  try {
    const result = await sendText({ text, token, chatId, baseUrl, fetchImpl });
    return { ok: true, messageId: result.messageId };
  } catch (error) {
    return { ok: false, reason: String(error?.message ?? error).slice(0, 120) };
  }
}
