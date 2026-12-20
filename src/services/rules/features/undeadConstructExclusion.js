// The ONE shared rules-aware undead/construct exclusion for the cure/heal
// spell family (owner ruling: FULL RAW convergence — one shared mechanism,
// reusability is an explicit requirement; no per-lane copies).
//
// ORIGIN (#796 / Q13 item (4), owner 2026-12-19): the W15(a) ruling
// (test-maintain-gated.md SESSION 25 :179) made the 5e disk clause "This spell
// has no effect on undead or constructs" service-law — first UNCONDITIONALLY,
// in the mass-heal factory (massHealSpellFactory.js). The #745 follow-on
// finding + the Q13 item (4) ruling (book-verified: SRD 5.2.1 / PHB 2024
// p.296 — the 2024 books REMOVED the clause from Mass Heal / Mass Cure Wounds
// / Mass Healing Word / Heal, and no 2024 cure/heal disk row carries it) made
// it RULESET-AWARE: a 5e-context caster is blocked from targeting
// undead/constructs; a 2024-context caster is NOT (the 2024 rows carry no
// clause — blocking there would be STRICTER than 2024 RAW). The full-RAW
// convergence ruling extended this SAME mechanism to every heal lane: Heal
// (healService.js), Healing Word (healingWordService.js), Cure Wounds / the
// generic-heal path (spellCastService/execution/index.js), Mass Heal
// (automation/handlers/healing/massHealHandler.js), and the massHealUtils
// factory lanes (Mass Cure Wounds 2024 / Mass Healing Word / Prayer of
// Healing) — plus the origin factory itself.
//
// Type read (fleet exclusion idiom — spellGateHelpers.js:37-38
// isSpareTheDyingTarget, the same "no effect on undead or constructs" spell
// family): the combatSummary carrier row's monsterType, lowercased
// consumer-side (monsters.json ships both 'Undead'/'Construct' and
// 'undead'/'construct' faces; the resolver contract leaves case-folding to
// the consumer). Player rows carry no monsterType and never match.
//
// Context key: the CASTER's `rules` field — the sleepService is5eCharmContext
// #704 precedent shape; the rulesFactory.js:27 `rules || '5e'` idiom honors an
// unset field as 5e (fleet twins: bladeWardHandler.js:55,
// avengingAngelHandler.js:59). Production couples caster-rules to the disk
// row (dataLoader getDataPath routes the spell JSON by playerStats.rules), so
// the branch key and the clause's source row always agree.

// True when the carrier row is an undead/construct (case-folded substring —
// the disk vocabulary ships both capitalization faces).
export function isUndeadOrConstruct(creature) {
    const monsterType = String(creature.monsterType || '').toLowerCase();
    return monsterType.includes('undead') || monsterType.includes('construct');
}

// True when the caster's rules context honors the 5e exclusion: '5e' (and an
// UNSET field → 5e default) blocks; '2024' does not — the 2024 books removed
// the clause (SRD 5.2.1 / PHB 2024 p.296).
export function is5eUndeadConstructContext(playerStats) {
    return (playerStats.rules || '5e') !== '2024';
}
