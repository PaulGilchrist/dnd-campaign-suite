// The item-qty-gate family's whole-number check — ONE shared util (owner-ruled
// tidy 2026-12-29, item 6b). Extracted from PartyInventory.jsx's canonical
// module-scoped copy (owner ruling 2026-12-29, RUN8 triage A1): four
// byte-identical local copies (PartyInventory.jsx, WizardStepInventory.jsx,
// QuickMonsterSpawn.jsx, quickMonsterSpawn.js) plus createCreatureHandlers.js's
// inline belt predicate all mirrored that body — the predicate itself is
// byte-identical to the canonical, behavior-neutral extraction.
// Whole integer ≥ 1, or not a quantity: Number() coercion first, so '5' passes
// while '' / '   ' (→ 0), '1.5', 'abc' (→ NaN), null (→ 0) and Infinity all
// fail — no fabricated value ever passes the gate.
// VARIANT NOTE: the family's gold-floor check (isWholeGold — whole ≥ 0 with a
// blank-draft guard) is a DIFFERENT predicate and stays local to
// WizardStepInventory.jsx; never merge it into isWholeQuantity.
export function isWholeQuantity(value) {
  const qty = Number(value);
  return Number.isInteger(qty) && qty >= 1;
}