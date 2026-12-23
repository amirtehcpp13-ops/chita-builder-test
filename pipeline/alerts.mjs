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
  const lines = [base];
  const target =
    ALERT_LINK_TARGETS[code] || (/PROFILE_INVALID/.test(String(detail)) ? { label: 'تنظیمات', key: 'profileUrl' } : null);
  if (target) lines.push(`${target.label}: ${ctx[target.key]}`);
  lines.push(`جزئیات اجرا: ${ctx.runUrl}`);
  return lines.join('\n');
}

export const ALERT_TEXTS = {
  model_auth: 'کلید مدل رد شد یا دسترسی ندارد. از صفحهٔ رازهای مخزن، LLM_API_KEY را با یک کلید تازه عوض کن.',
  model_model: 'نام مدل پیدا نشد یا بازنشسته شده. از فهرست به‌روز ارائه‌دهنده یک مدل تازه انتخاب کن.',
  model_rate: 'سهمیه یا محدودیت نرخ ارائه‌دهنده پر شده. خودش در اجرای بعدی دوباره تلاش می‌کند؛ اگر زیاد تکرار شد کلید پشتیبان بگذار.',
  model_server: 'ارائه‌دهندهٔ مدل موقتاً خطا می‌دهد؛ اجرای بعدی خودش دوباره تلاش می‌کند.',
  model_timeout: 'پاسخ مدل طول کشید؛ اجرای بعدی دوباره تلاش می‌کند.',
  model_network: 'ارتباط با سرویس مدل برقرار نشد؛ اجرای بعدی دوباره تلاش می‌کند.',
  model_config: 'تنظیمات مدل کامل نیست؛ نشانی و نام مدل را در پروفایل بررسی کن.',
  send_failed: 'ارسال به کانال شکست خورد. مطمئن شو ربات هنوز در کانال ادمین است و توکنش عوض نشده.',
  telegram_auth: 'توکن ربات یا دسترسی کانال مشکل دارد؛ ربات را در کانال ادمین کن یا توکن را تازه کن.',
  no_post: 'امروز هیچ پستی منتشر نشد. یک بار تب اکشنز را ببین و خطای اجرا را بخوان.',
  external_clock_silent: 'کرون بیرونی بیش از یک روز است اجرا نشده؛ احتمالاً توکن گیت‌هابش تمام شده. توکن تازه بساز و در سرویس کرون جایگزین کن.',
  token_expiry: 'توکن کرون بیرونی به‌زودی تمام می‌شود؛ قبل از تاریخ انقضا توکن تازه بساز و در سرویس کرون جایگزین کن.',
  all_sources_failed: 'هیچ منبعی جواب نداد؛ اتصال یا تنظیم منابع را بررسی کن.',
  run_failed: 'یک اجرا با خطا متوقف شد. لینک اجرا پایین است؛ متن خطا را همان‌جا ببین.',
};

export function alertForFailure(failure = '') {
  const value = String(failure ?? '');
  if (!value) return null;
  if (value.startsWith('send:')) {
    const telegramAuth = /TELEGRAM_(401|403)/.test(value);
    return telegramAuth ? { code: 'telegram_auth', text: ALERT_TEXTS.telegram_auth } : { code: 'send_failed', text: ALERT_TEXTS.send_failed };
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
  return { code, text: ALERT_TEXTS[code] };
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
  if (days < 0) return { code: 'token_expiry_past', text: `${ALERT_TEXTS.token_expiry} (تاریخ انقضا گذشته است.)` };
  if (days <= 1) return { code: 'token_expiry_1', text: `${ALERT_TEXTS.token_expiry} فقط ${toFa(days)} روز مانده.` };
  if (days <= 7) return { code: 'token_expiry_7', text: `${ALERT_TEXTS.token_expiry} ${toFa(days)} روز مانده.` };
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
  if (nowMs - last > 26 * 3600000) return { code: 'external_clock_silent', text: ALERT_TEXTS.external_clock_silent };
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
