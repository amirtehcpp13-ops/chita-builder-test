import { addStoryIndex, significantTokens } from './urgent.mjs';

// Telegram sends channel_post updates to bots that are administrators of the channel, including
// posts the owner writes by hand. We read them so a manual post also counts for anti-duplicate.
export function extractChannelPosts(updates = [], { chatId = '', channelUsername = '' } = {}) {
  const posts = [];
  const wantedUsername = String(channelUsername ?? '').replace(/^@/, '').toLowerCase();
  for (const update of updates ?? []) {
    const post = update?.channel_post;
    if (!post) continue;
    const chat = post.chat ?? {};
    const idMatch = chatId !== '' && chatId != null && String(chat.id) === String(chatId);
    const usernameMatch = wantedUsername && String(chat.username ?? '').toLowerCase() === wantedUsername;
    if (!idMatch && !usernameMatch) continue;
    const text = String(post.text ?? post.caption ?? '').trim();
    if (!text) continue;
    posts.push({ messageId: post.message_id, date: post.date, text, chatId: chat.id });
  }
  return posts;
}

export function recordChannelPosts(state, posts = [], now = new Date().toISOString()) {
  if (!Array.isArray(state.manualPosts)) state.manualPosts = [];
  let added = 0;
  for (const post of posts) {
    const tokens = significantTokens(post.text);
    if (tokens.length < 2) continue;
    const at = post.date ? new Date(post.date * 1000).toISOString() : now;
    addStoryIndex(state, { tokens, at, title: post.text.slice(0, 80), text: post.text, slot: 'manual' });
    state.manualPosts.push({ messageId: post.messageId ?? null, at, tokens, text: post.text.slice(0, 200) });
    added += 1;
  }
  state.manualPosts = state.manualPosts.slice(-100);
  return added;
}

export async function syncChannelPosts({
  state,
  token,
  chatId,
  channelUsername = '',
  baseUrl = 'https://api.telegram.org',
  fetchImpl = fetch,
  now = new Date().toISOString(),
  log = () => {},
} = {}) {
  if (!token || !chatId) return 0;
  try {
    const offset = Number(state.telegramOffset ?? 0);
    const url = `${String(baseUrl).replace(/\/$/, '')}/bot${token}/getUpdates?timeout=0&limit=100${offset ? `&offset=${offset}` : ''}`;
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(15000) });
    const json = await response.json().catch(() => null);
    if (!response.ok || !json?.ok) return 0;
    const updates = Array.isArray(json.result) ? json.result : [];
    if (!updates.length) return 0;
    const maxId = Math.max(...updates.map((update) => Number(update.update_id) || 0));
    state.telegramOffset = maxId + 1;
    const posts = extractChannelPosts(updates, { chatId, channelUsername });
    const added = recordChannelPosts(state, posts, now);
    if (added) log(`MANUAL_POSTS ${added}`);
    return added;
  } catch (error) {
    log(`INBOX_SKIP ${String(error?.message ?? error).slice(0, 80)}`);
    return 0;
  }
}
