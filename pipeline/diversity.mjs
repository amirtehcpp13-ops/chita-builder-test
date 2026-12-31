import { weekKey, categoryUsage } from './store.mjs';

export const DEFAULT_DIVERSITY = {
  max_per_category_per_day: 2,
  max_per_source_per_day: 1,
  max_per_source_per_week: 4,
};

export function planSlotQueue({ candidates = [], profile, state, date, maxCandidates = 6, relaxed = false }) {
  const week = weekKey(date);
  const categories = profile.categories ?? [];
  const categoryIds = new Set(categories.map((category) => category.id));
  const remaining = Object.fromEntries(categories.map((category) => [category.id, Math.max(0, Number(category.weekly_quota) || 0)]));
  const usage = categoryUsage(state, { date, week });
  for (const category of categories) {
    remaining[category.id] = relaxed ? 999 : Math.max(0, remaining[category.id] - (usage.week[category.id] ?? 0));
  }
  const dayCount = { ...usage.day };
  const sourceDay = { ...usage.sourceDay };
  const sourceWeek = { ...usage.sourceWeek };
  const relaxedSettings = relaxed ? { max_per_category_per_day: 4, max_per_source_per_day: 2, max_per_source_per_week: 20 } : {};
  const settings = { ...DEFAULT_DIVERSITY, ...(profile.diversity ?? {}), ...relaxedSettings };

  const mix = profile.source_mix ?? {};
  const target = Number(mix.domestic_ratio ?? 0.5);
  const total = usage.totalWeek;
  let preferOrigin = '';
  if (mix.enforce !== 'off' && total >= 2) {
    const share = usage.domesticWeek / total;
    if (share < target - 0.1) preferOrigin = 'domestic';
    else if (share > target + 0.1) preferOrigin = 'foreign';
  }

  const ordered = preferOrigin
    ? [
        ...candidates.filter((candidate) => candidate.origin === preferOrigin),
        ...candidates.filter((candidate) => candidate.origin !== preferOrigin),
      ]
    : candidates;

  const queue = [];
  const skipped = [];

  for (const candidate of ordered) {
    if (queue.length >= maxCandidates) break;
    const sourceId = candidate.sourceId || 'unknown';

    if ((sourceDay[sourceId] ?? 0) >= settings.max_per_source_per_day) {
      skipped.push({ candidate, reason: 'source_day_cap' });
      continue;
    }
    if ((sourceWeek[sourceId] ?? 0) >= settings.max_per_source_per_week) {
      skipped.push({ candidate, reason: 'source_week_cap' });
      continue;
    }

    let category = candidate.categoryHint && categoryIds.has(candidate.categoryHint) ? candidate.categoryHint : '';
    if (category) {
      const blocked = remaining[category] <= 0 || (dayCount[category] ?? 0) >= settings.max_per_category_per_day;
      if (blocked) {
        category = categories
          .filter((entry) => remaining[entry.id] > 0 && (dayCount[entry.id] ?? 0) < settings.max_per_category_per_day)
          .sort((a, b) => remaining[b.id] - remaining[a.id])[0]?.id ?? '';
      }
    } else {
      category = categories
        .filter((entry) => remaining[entry.id] > 0 && (dayCount[entry.id] ?? 0) < settings.max_per_category_per_day)
        .sort((a, b) => remaining[b.id] - remaining[a.id])[0]?.id ?? '';
    }

    if (!category) {
      skipped.push({ candidate, reason: 'quota_full' });
      continue;
    }

    queue.push({ ...candidate, plannedCategory: category });
    remaining[category] -= 1;
    dayCount[category] = (dayCount[category] ?? 0) + 1;
    sourceDay[sourceId] = (sourceDay[sourceId] ?? 0) + 1;
    sourceWeek[sourceId] = (sourceWeek[sourceId] ?? 0) + 1;
  }

  return { queue, skipped, week };
}
