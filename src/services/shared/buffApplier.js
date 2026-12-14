// buffApplier.js — canonical single source for pure buff-application helpers.
// mergeDeduplicated: LIVE — production callers are raceBuffService.js and
// useWizardFeatBuffs.js.
export function mergeDeduplicated(target, key, newItems) {
  if (!newItems || newItems.length === 0) return;
  const existing = new Set((target[key] || []).map(i => i.toLowerCase()));
  newItems.forEach(item => {
    if (!existing.has(item.toLowerCase())) {
      target[key] = target[key] || [];
      target[key].push(item);
      existing.add(item.toLowerCase());
    }
  });
}

