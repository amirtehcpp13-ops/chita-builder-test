import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadEnv, makeRedactor } from './html.mjs';
import { ALERT_TEXTS, notifyOwner, formatAlert, appendAlertLinks } from './alerts.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const envPath = option('--env', '.env');
const ownerPath = option('--owner', 'data/owner.json');
const code = option('--code', 'send_failed');
const detail = option('--detail', '');
const env = await loadEnv(resolve(envPath));
const redact = makeRedactor(env);

let owner = {};
try {
  owner = JSON.parse(await readFile(resolve(ownerPath), 'utf8'));
} catch {
  owner = {};
}
const token = env.TELEGRAM_BOT_TOKEN || '';
const chatId = env.TELEGRAM_OWNER_CHAT_ID || owner.ownerChatId || env.TELEGRAM_REVIEW_CHAT_ID || '';
const text = formatAlert(
  appendAlertLinks(`${ALERT_TEXTS[code] || 'خطایی در اجرای ربات رخ داد.'}${detail ? `\nجزئیات: ${redact(detail)}` : ''}`, code, process.env, {
    detail,
  })
);
const result = await notifyOwner({
  token,
  chatId,
  text,
  baseUrl: env.TELEGRAM_API_BASE || 'https://api.telegram.org',
});
console.log(result.ok ? `NOTIFY_SENT ${result.messageId ?? ''}` : `NOTIFY_SKIPPED ${result.reason}`);
