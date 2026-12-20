// Sheet-lane crit ledger stamp — the canonical `*2` marker for the attack
// pipeline's damage formula strings. ZERO-IMPORT module by design: the stamp
// has three consumer graphs (the attack-pipeline steps in steps/, AND the
// char-sheet modal hooks — useModalHandlers.js), and hosting it here lets all
// of them share ONE definition without dragging a step-chain or automation
// graph into the hook graph. Origin: moved verbatim from attackRollDamageCalc.js
// 2026-12-19 (owner ruling [10] — the Enhanced Unarmed Strike rider lanes join
// crit-doubling; both rider roll faces stamp the same marker as the base/sneak
// groups).
//
// DH crit-ledger-shape (2026-11-06 improve): the monster lane pins its crit
// damage row as `1d6*2+1 (N)` via formatDamageFormula (diceRoller.js), while
// the sheet lane rolled the doubled pool (rollExpressionDoubled) but kept
// logging the PLAIN `1d6+1` string — same value, two shapes. Stamp the same
// per-dice-group `*2` marker idiom onto every group the rolling step ACTUALLY
// rolled doubled. Flat modifiers are never touched (they don't double on crit,
// playbook §4). Display-string only: total/rolls keep the single-set shape
// machine consumers pin. The (?!\*2) guard keeps the stamp idempotent.
export function markCritDoubledGroups(formula) {
  if (!formula) return formula;
  return formula.replace(/(\d+d\d+)(?!\*2)/g, '$1*2');
}