function norm(value) {
  return String(value ?? '').toLowerCase().replace(/\u200c/g, ' ').replace(/\s+/g, ' ').trim();
}

export function buildRelevanceGate(profile) {
  const settings = profile?.relevance ?? { mode: 'off' };
  const mode = settings.mode ?? 'off';
  const include = (settings.include ?? []).map(norm).filter(Boolean);
  const exclude = (settings.exclude ?? []).map(norm).filter(Boolean);
  return function gate(text) {
    const haystack = norm(text);
    if (exclude.length && exclude.some((word) => haystack.includes(word))) {
      return { ok: false, reason: 'excluded' };
    }
    if (mode === 'off') return { ok: true, reason: 'off' };
    if (!include.length) return { ok: true, reason: 'empty' };
    if (include.some((word) => haystack.includes(word))) return { ok: true, reason: 'matched' };
    return { ok: false, reason: 'no_keyword' };
  };
}

export function matchedKeywords(text, profile) {
  const haystack = norm(text);
  return (profile?.relevance?.include ?? []).filter((word) => haystack.includes(norm(word)));
}
