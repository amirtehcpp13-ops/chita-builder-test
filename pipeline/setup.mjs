import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { loadEnv, makeRedactor } from './html.mjs';
import { loadProfile, ProfileError } from './profile.mjs';
import { callModel, MODEL_ERROR_FA } from './model.mjs';
import { checkCustomSource } from './source-check.mjs';
import { notifyOwner } from './alerts.mjs';

async function tgCall(method, payload, { token, baseUrl, fetchImpl = fetch }) {
  const url = `${String(baseUrl).replace(/\/$/, '')}/bot${token}/${method}`;
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
    signal: AbortSignal.timeout(20000),
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.ok) {
    throw new Error(`TELEGRAM_${response.status}_${String(json?.description ?? '').slice(0, 100)}`);
  }
  return json.result;
}

export async function runSetup({
  profileDir = 'profile',
  envPath = '.env',
  env: envOverride = null,
  ownerPath = 'data/owner.json',
  now = new Date().toISOString(),
  fetchImpl = fetch,
  log = (line) => console.log(line),
} = {}) {
  const env = envOverride ?? (await loadEnv(envPath));
  const redact = makeRedactor(env);
  const loaded = await loadProfile(profileDir);
  const { profile, sources } = loaded;
  const apiBase = env.TELEGRAM_API_BASE || 'https://api.telegram.org';
  const checks = [];
  const add = (name, ok, detail = '', fatal = true) => {
    checks.push({ name, ok: Boolean(ok), detail, fatal });
    log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` | ${detail}` : ''}`);
  };

  add('profile', true, profile.brand?.name || profile.brand?.channel || '');

  const modelKey = env.LLM_API_KEY || '';
  if (!profile.model.base_url || !profile.model.model) {
    add('model', false, 'نشانی یا نام مدل در پروفایل خالی است.');
  } else if (!modelKey) {
    add('model', false, 'کلید مدل (LLM_API_KEY) در رازها نیست.');
  } else {
    const probe = await callModel({
      baseUrl: profile.model.base_url,
      apiKey: modelKey,
      model: profile.model.model,
      system: 'فقط یک کلمه جواب بده.',
      user: 'سلام',
      maxTokens: 600,
      timeoutMs: 60000,
      fetchImpl,
      redact,
    });
    add('model', probe.kind === 'ok', probe.kind === 'ok' ? 'مدل جواب داد.' : MODEL_ERROR_FA[probe.kind] || probe.error);
  }

  const token = env.TELEGRAM_BOT_TOKEN || '';
  let bot = null;
  if (!token) {
    add('telegram_token', false, 'توکن ربات (TELEGRAM_BOT_TOKEN) در رازها نیست.');
  } else {
    try {
      bot = await tgCall('getMe', {}, { token, baseUrl: apiBase, fetchImpl });
      add('telegram_token', true, `@${bot.username}`);
    } catch (error) {
      add('telegram_token', false, String(error?.message ?? error).slice(0, 100));
    }
  }

  let channel = null;
  const channelRef = String(env.TELEGRAM_CHAT_ID || profile.brand?.channel || '').trim();
  if (bot && channelRef) {
    try {
      channel = await tgCall('getChat', { chat_id: channelRef }, { token, baseUrl: apiBase, fetchImpl });
      add('channel', true, channel.title || String(channel.id));
      const member = await tgCall('getChatMember', { chat_id: channel.id, user_id: bot.id }, { token, baseUrl: apiBase, fetchImpl });
      add('channel_admin', ['administrator', 'creator'].includes(member?.status), `وضعیت ربات در کانال: ${member?.status ?? 'نامشخص'}`);
    } catch (error) {
      add('channel', false, `کانال پیدا نشد یا ربات ادمین نیست: ${String(error?.message ?? error).slice(0, 80)}`);
    }
  } else {
    add('channel', false, 'شناسه یا نام کاربری کانال مشخص نشده (TELEGRAM_CHAT_ID یا brand.channel).');
  }

  let ownerChatId = String(env.TELEGRAM_OWNER_CHAT_ID || '').trim();
  if (!ownerChatId && bot) {
    try {
      const updates = await tgCall('getUpdates', { limit: 100, timeout: 0 }, { token, baseUrl: apiBase, fetchImpl });
      const privateMessages = (Array.isArray(updates) ? updates : [])
        .filter((update) => update?.message?.chat?.type === 'private')
        .sort((a, b) => (b.update_id ?? 0) - (a.update_id ?? 0));
      if (privateMessages[0]) ownerChatId = String(privateMessages[0].message.chat.id);
    } catch {
      // getUpdates can fail when a webhook is set; the owner can set TELEGRAM_OWNER_CHAT_ID instead.
    }
  }
  add(
    'owner_chat',
    Boolean(ownerChatId),
    ownerChatId ? `چت خصوصی: ${ownerChatId}` : 'پیدا نشد؛ ربات را در تلگرام باز کن، استارت بزن و راه‌اندازی را دوباره اجرا کن.',
    false
  );

  const custom = sources.filter((source) => source.custom === true && source.enabled !== false);
  for (const source of custom) {
    const target = source.type === 'telegram_channel' || source.username ? `@${String(source.username ?? '').replace(/^@/, '')}` : source.feed_url;
    const result = await checkCustomSource(target);
    add(`source:${source.id}`, result.ok, result.ok ? `سالم (${result.kind})` : result.message || result.kind, false);
  }

  const owner = {
    channelId: channel?.id ?? null,
    channelUsername: channel?.username ?? '',
    channelTitle: channel?.title ?? '',
    ownerChatId: ownerChatId || null,
    botUsername: bot?.username ?? '',
    checkedAt: now,
  };
  await mkdir(dirname(resolve(ownerPath)), { recursive: true });
  await writeFile(resolve(ownerPath), `${JSON.stringify(owner, null, 2)}\n`, 'utf8');

  const failedFatal = checks.filter((check) => check.fatal && !check.ok);
  const ok = failedFatal.length === 0;

  if (ok && bot && ownerChatId) {
    const lines = [
      'راه‌اندازی موفق بود ✅',
      `کانال: ${channel?.title ?? 'نامشخص'}`,
      `ربات: @${bot.username}`,
      '',
      'از این به بعد پست‌ها طبق زمان‌بندی در کانال منتشر می‌شوند و خطاها همین‌جا به تو خبر داده می‌شود.',
    ];
    const sent = await notifyOwner({ token, chatId: ownerChatId, text: lines.join('\n'), baseUrl: apiBase, fetchImpl });
    add('owner_dm', sent.ok, sent.ok ? 'پیام آزمایشی فرستاده شد.' : sent.reason, false);
  }

  log(ok ? 'SETUP_OK' : `SETUP_FAILED ${failedFatal.map((check) => check.name).join(',')}`);
  return { ok, checks, owner };
}

function parseArgs(argv) {
  const option = (name, fallback) => {
    const index = argv.indexOf(name);
    return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
  };
  return {
    profileDir: option('--profile', 'profile'),
    envPath: option('--env', '.env'),
    ownerPath: option('--owner', 'data/owner.json'),
  };
}

const invokedDirectly = process.argv[1] && /setup\.mjs$/i.test(process.argv[1].replace(/\\/g, '/'));
if (invokedDirectly) {
  runSetup(parseArgs(process.argv.slice(2)))
    .then((result) => {
      if (!result.ok) process.exitCode = 1;
    })
    .catch((error) => {
      if (error instanceof ProfileError) {
        console.error('PROFILE_INVALID');
        for (const line of error.errors) console.error(`  - ${line}`);
      } else {
        console.error(`FATAL ${error?.message ?? error}`);
      }
      process.exitCode = 1;
    });
}
