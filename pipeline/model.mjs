import { sleep } from './html.mjs';

export const FATAL_KINDS = new Set(['auth', 'model', 'bad_request', 'config']);

export function classifyModelError(status, message = '') {
  if (status === 0) return /timeout/i.test(String(message)) ? 'timeout' : 'network';
  if (status === 401 || status === 403) return 'auth';
  if (status === 404) return 'model';
  if (status === 429) return 'rate';
  if (status === 400 || status === 422) return 'bad_request';
  if (status >= 500) return 'server';
  return 'unknown';
}

export const MODEL_ERROR_FA = {
  auth: 'کلید مدل رد شد یا دسترسی ندارد.',
  model: 'نام مدل پیدا نشد یا بازنشسته شده است.',
  rate: 'سهمیه یا محدودیت نرخ ارائه‌دهنده پر شده است.',
  bad_request: 'درخواست مدل نامعتبر بود.',
  server: 'ارائه‌دهنده موقتاً خطا می‌دهد.',
  timeout: 'پاسخ مدل خیلی طول کشید.',
  network: 'ارتباط با سرویس مدل برقرار نشد.',
  config: 'تنظیمات مدل کامل نیست.',
  empty: 'مدل جواب خالی داد؛ ممکن است سقف توکن برای فکر کردن کم باشد.',
  unknown: 'خطای ناشناخته در فراخوانی مدل.',
};

export async function callModel({
  baseUrl,
  apiKey,
  model,
  system,
  user,
  maxTokens = 2200,
  temperature = 0.6,
  timeoutMs = 150000,
  fetchImpl = fetch,
  redact = (value) => String(value ?? '').slice(0, 200),
}) {
  const started = Date.now();
  if (!baseUrl || !apiKey || !model) {
    return { status: 0, kind: 'config', content: '', finish: '', usage: null, error: 'MODEL_NOT_CONFIGURED', ms: 0 };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${String(baseUrl).replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: maxTokens,
        temperature,
      }),
      signal: controller.signal,
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // Raw text goes into the error below.
    }
    const message = json?.choices?.[0]?.message ?? {};
    const content = typeof message.content === 'string' ? message.content : '';
    if (!response.ok) {
      const error = redact(json?.error?.message ?? text);
      return {
        status: response.status,
        kind: classifyModelError(response.status, error),
        content: '',
        finish: json?.choices?.[0]?.finish_reason ?? '',
        usage: json?.usage ?? null,
        error,
        ms: Date.now() - started,
      };
    }
    return {
      status: response.status,
      kind: content.trim() ? 'ok' : 'empty',
      content,
      finish: json?.choices?.[0]?.finish_reason ?? '',
      usage: json?.usage ?? null,
      error: '',
      ms: Date.now() - started,
    };
  } catch (error) {
    const message = error?.name === 'AbortError' ? 'timeout' : String(error?.message ?? error);
    return {
      status: 0,
      kind: /timeout/i.test(message) ? 'timeout' : 'network',
      content: '',
      finish: '',
      usage: null,
      error: redact(message),
      ms: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function callWithRetry(options, { attempts = 3, waits = [3000, 10000, 30000], log = () => {} } = {}) {
  let last = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    last = await callModel(options);
    if (last.content.trim() && last.kind === 'ok') return { ...last, attempts: attempt };
    if (FATAL_KINDS.has(last.kind)) return { ...last, attempts: attempt };
    if (attempt >= attempts) break;
    const wait = waits[Math.min(attempt - 1, waits.length - 1)];
    log(`  retry in ${Math.round(wait / 1000)}s (${last.kind} ${last.status})`);
    await sleep(wait);
  }
  return { ...last, attempts };
}
