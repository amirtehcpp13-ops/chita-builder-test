export const TELEGRAM_CAPTION_LIMIT = 1024;
export const TELEGRAM_MESSAGE_LIMIT = 4096;
const RLM = '\u200F';

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function labelRegex(label) {
  const text = String(label || 'منبع:').trim();
  if (/[:：]$/.test(text)) return new RegExp(`^${escapeRegExp(text)}\\s*`, 'u');
  return new RegExp(`^${escapeRegExp(text)}\\s*[:：]\\s*`, 'u');
}

export function splitSource(body, label = 'منبع:') {
  const text = String(body ?? '').trimEnd();
  if (!text) return { body: '', source: '', separator: '\n\n' };
  const lines = text.split('\n');
  const lastIndex = lines.findLastIndex((line) => line.trim());
  if (lastIndex < 0 || !labelRegex(label).test(lines[lastIndex].trim())) {
    return { body: text, source: '', separator: '\n\n' };
  }
  const before = lines.slice(0, lastIndex).join('\n').trimEnd();
  const separator = !before || !lines[lastIndex - 1]?.trim() ? '\n\n' : '\n';
  return { body: before, source: lines[lastIndex].trim(), separator };
}

export function formatTitle(value) {
  return String(value ?? '')
    .replace(/^\u200F+/, '')
    .trim()
    .replace(/([A-Za-z][A-Za-z0-9.+#&'’-]*)(\s*)(?=[\u06F0-\u06F9\u0660-\u0669])/gu, '$1\u200F$2');
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatBodyHtml(body) {
  const html = escapeHtml(String(body ?? ''))
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/^[ \t]*[-–•][ \t]+/gm, '• ')
    .trim();
  return html
    .split('\n')
    .map((line) => (line.trim() ? `${RLM}${line.replace(/^\u200F+/, '')}` : line))
    .join('\n');
}

function splitConclusion(body, hasQuote) {
  if (!hasQuote) return { lead: body, middle: '', conclusion: '' };
  const parts = String(body ?? '').split(/\n{2,}/);
  if (parts.length < 2) return { lead: body, middle: '', conclusion: '' };
  if (parts.length === 2) return { lead: parts[0], middle: '', conclusion: parts[1] };
  return { lead: parts[0], middle: parts.slice(1, -1).join('\n\n'), conclusion: parts.at(-1) };
}

export function postText(post, { label = 'منبع:' } = {}) {
  const head = formatTitle(post?.title);
  const { body, source, separator } = splitSource(post?.body, label);
  const quote = String(post?.quote ?? '').trim();
  // Deep layout and the casual tone keep the quote between the lead and the closing paragraph;
  // other standard posts show it as a closing citation after all paragraphs.
  const midQuote = post?.layout === 'deep' || post?.tone === 'casual';
  let main;
  if (quote && !midQuote) {
    main = [head, body, quote].filter(Boolean).join('\n\n');
  } else {
    const { lead, middle, conclusion } = splitConclusion(body, Boolean(quote));
    main = [head, lead, quote, middle, conclusion].filter(Boolean).join('\n\n');
  }
  const signature = String(post?.signature ?? '').trim();
  const dateRaw = String(post?.date ?? '').trim();
  const sourceLine = source ? `🔗 ${source}` : '';
  const dateLine = dateRaw ? `📅 تاریخ: ${dateRaw}` : '';
  const tail = [sourceLine, dateLine, signature].filter(Boolean).join('\n\n');
  return tail ? `${main}${separator}${tail}` : main;
}

export function captionLength(post, options = {}) {
  return String(postText(post, options))
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u200E\u200F\u2066-\u2069]/g, '')
    .length;
}

export function postHtml(post, { label = 'منبع:' } = {}) {
  const title = formatTitle(post?.title);
  const { body, source, separator } = splitSource(post?.body, label);
  const quote = String(post?.quote ?? '').trim();
  const head = title ? `<b>${RLM}${escapeHtml(title)}</b>` : '';
  const quoteHtml = quote ? `<blockquote expandable>${formatBodyHtml(quote)}</blockquote>` : '';
  let main;
  const midQuote = post?.layout === 'deep' || post?.tone === 'casual';
  if (quote && !midQuote) {
    main = [head, formatBodyHtml(body), quoteHtml].filter(Boolean).join('\n\n');
  } else {
    const { lead, middle, conclusion } = splitConclusion(body, Boolean(quote));
    main = [head, formatBodyHtml(lead), quoteHtml, formatBodyHtml(middle), formatBodyHtml(conclusion)].filter(Boolean).join('\n\n');
  }
  const signature = String(post?.signature ?? '').trim();
  const dateRaw = String(post?.date ?? '').trim();
  const sourceLine = source ? `🔗 ${formatBodyHtml(source)}` : '';
  const dateLine = dateRaw ? `📅 ${escapeHtml(`تاریخ: ${dateRaw}`)}` : '';
  const tail = [sourceLine, dateLine, signature ? escapeHtml(signature) : ''].filter(Boolean).join('\n\n');
  return tail ? `${main}${separator}${tail}` : main;
}

async function readRawResult(response) {
  const json = await response.json().catch(() => null);
  if (!response.ok || !json?.ok) {
    const error = new Error(`TELEGRAM_${response.status}_${String(json?.description ?? '').slice(0, 120)}`.trim());
    if (response.status === 429 || response.status >= 500) {
      error.retryable = true;
      error.retryAfter = Number(json?.parameters?.retry_after) || 0;
    }
    throw error;
  }
  return json.result;
}

export async function sendText({ text, token, chatId, baseUrl = 'https://api.telegram.org', timeoutMs = 30000, fetchImpl = fetch, parseMode = '' }) {
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN_MISSING');
  if (!chatId) throw new Error('TELEGRAM_CHAT_ID_MISSING');
  if (!String(text ?? '').trim()) throw new Error('EMPTY_POST');
  const payload = { chat_id: chatId, text, disable_web_page_preview: true };
  if (parseMode) payload.parse_mode = parseMode;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${String(baseUrl).replace(/\/$/, '')}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const result = await readRawResult(response);
    return { method: 'sendMessage', messageId: result?.message_id ?? null, chatId: result?.chat?.id ?? null };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendPhotoUrl({ caption, photoUrl, token, chatId, baseUrl = 'https://api.telegram.org', timeoutMs = 30000, fetchImpl = fetch }) {
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN_MISSING');
  if (!chatId) throw new Error('TELEGRAM_CHAT_ID_MISSING');
  if (!String(photoUrl ?? '').trim()) throw new Error('EMPTY_PHOTO');
  if (!String(caption ?? '').trim()) throw new Error('EMPTY_POST');
  if (String(caption).length > TELEGRAM_CAPTION_LIMIT) throw new Error('CAPTION_TOO_LONG');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${String(baseUrl).replace(/\/$/, '')}/bot${token}/sendPhoto`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, photo: String(photoUrl), caption: String(caption), parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: controller.signal,
    });
    const result = await readRawResult(response);
    return { method: 'sendPhoto', messageId: result?.message_id ?? null, chatId: result?.chat?.id ?? null };
  } finally {
    clearTimeout(timer);
  }
}

// Telegram sometimes fails to fetch a photo URL on its own (slow CDN, transient error).
// Uploading the image bytes directly is the reliable fallback.
export async function sendPhotoUpload({ caption, photoUrl, token, chatId, baseUrl = 'https://api.telegram.org', timeoutMs = 45000, fetchImpl = fetch }) {
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN_MISSING');
  if (!chatId) throw new Error('TELEGRAM_CHAT_ID_MISSING');
  if (!String(photoUrl ?? '').trim()) throw new Error('EMPTY_PHOTO');
  if (!String(caption ?? '').trim()) throw new Error('EMPTY_POST');
  if (String(caption).length > TELEGRAM_CAPTION_LIMIT) throw new Error('CAPTION_TOO_LONG');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const imageRes = await fetchImpl(photoUrl, { redirect: 'follow', signal: controller.signal });
    if (!imageRes.ok) throw new Error(`PHOTO_FETCH_${imageRes.status}`);
    const type = String(imageRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) throw new Error(`PHOTO_TYPE_${type || 'unknown'}`);
    const bytes = await imageRes.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 8 * 1024 * 1024) throw new Error('PHOTO_SIZE');
    const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', String(caption));
    form.append('parse_mode', 'HTML');
    form.append('disable_web_page_preview', 'true');
    form.append('photo', new Blob([bytes], { type }), `photo.${ext}`);
    const response = await fetchImpl(`${String(baseUrl).replace(/\/$/, '')}/bot${token}/sendPhoto`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    const result = await readRawResult(response);
    return { method: 'sendPhoto', messageId: result?.message_id ?? null, chatId: result?.chat?.id ?? null };
  } finally {
    clearTimeout(timer);
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function sendTelegram(post, { token, chatId, label = 'منبع:', baseUrl = 'https://api.telegram.org', fetchImpl = fetch } = {}) {
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN_MISSING');
  if (!chatId) throw new Error('TELEGRAM_CHAT_ID_MISSING');
  const options = { label };
  const html = postHtml(post, options);
  if (!html.trim()) throw new Error('EMPTY_POST');

  const fatal = (error) => error?.message === 'TELEGRAM_BOT_TOKEN_MISSING' || error?.message === 'TELEGRAM_CHAT_ID_MISSING';
  const withPhoto = Boolean(post?.image_url) && post?.post_type !== 'deep' && captionLength(post, options) <= TELEGRAM_CAPTION_LIMIT;
  if (withPhoto) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await sendPhotoUrl({ caption: html, photoUrl: post.image_url, token, chatId, baseUrl, fetchImpl });
      } catch (error) {
        if (fatal(error)) throw error;
        if (attempt === 0) await wait(1500);
      }
    }
    try {
      return await sendPhotoUpload({ caption: html, photoUrl: post.image_url, token, chatId, baseUrl, fetchImpl });
    } catch (error) {
      if (fatal(error)) throw error;
      // Photo failed by URL twice and by upload once: fall back to a plain text post.
    }
  }
  if (captionLength(post, options) > TELEGRAM_MESSAGE_LIMIT) throw new Error('MESSAGE_TOO_LONG');
  return sendText({ text: html, token, chatId, baseUrl, fetchImpl, parseMode: 'HTML' });
}

export async function getMe({ token, baseUrl = 'https://api.telegram.org', timeoutMs = 15000, fetchImpl = fetch }) {
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN_MISSING');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${String(baseUrl).replace(/\/$/, '')}/bot${token}/getMe`, { method: 'GET', signal: controller.signal });
    return await readRawResult(response);
  } finally {
    clearTimeout(timer);
  }
}
