// Saved/refined monster-ref hydration (bug-map-door-join-fabricates-
// monster-stats): moved VERBATIM out of EncounterBuilder.jsx so the ONE
// hydration rule serves every consumer — the EB load lane + AI-refine
// proposal lane AND the map-side start-encounter engine
// (startSavedEncounterFromMap), which cannot import a component-level
// helper without inverting the dependency. Same idiom as the
// monsterBestiarySearch.js move (2026-11-19): the shared rule lives in
// services/encounters/ so every lane rides the exact same narrowing/
// hydration bytes.
//
// Resolve saved/refined monster refs back into bestiary rows (bestiary-
// first, ref-fallback): a ref whose index matches a bestiary row comes
// back as that full row carrying the ref's qty; an unknown index stays
// the raw ref + qty (joinable — the EB load lane's existing face).
export function resolveMonsterRefs(refs, monsters) {
  return (refs || []).map(ref => {
    const full = (monsters || []).find(m => m.index === ref.index);
    return full ? { ...full, qty: ref.qty || 1 } : { ...ref, qty: ref.qty || 1 };
  });
}
