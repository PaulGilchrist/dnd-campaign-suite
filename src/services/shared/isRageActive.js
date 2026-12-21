// Single source of truth for the "is the player raging?" gate (W15(a) ruling —
// test-maintain-gated.md SESSION 25 Wave 15: EXTRACT isRageActive(buffs)). The
// rules canon requires the BASE Rage feature BY NAME in both rulesets — 5e
// classes.json "while you're raging" / 2024 classes.json "while your Rage is
// active" — so this stays an EXACT name-match and must NEVER become a tag-based
// gate (the effect:'stance' tag is not Rage-specific; #423's trace disproved the
// tag shape). Pure predicate over a caller-normalized buffs array; the eleven gate
// sites (reactionSaveHealHandler · relentlessRageService · tempHpBuffHandler ×2 ·
// reactionDebuffHandler · buffHandler · turnStartEffects · combatStanceHandler ·
// createEffectAdderHandlers · CharClassFeatures · charSummaryCalc · SpellDetailPopup)
// all route here. Deduplication only — no behavior change (no-duplication law).
export function isRageActive(buffs) {
    return buffs.some(b => b.name === 'Rage');
}