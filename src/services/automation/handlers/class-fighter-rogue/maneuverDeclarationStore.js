// S252 F1 — the declared-maneuver stamp store (2014 PHB Lunging Attack
// declaration lane). The PURE STATE CONTRACT half of the lane: the runtime
// keys, the melee-weapon-attack gate, and the per-attack consumption leg —
// NO rules logic (the declare service with its dice/gates/logs lives in
// maneuverDeclaration.js).
//
// WHY THIS FILE IS A SEPARATE LEAF (graph hygiene — do NOT re-merge): the
// consume leg + the trigger token are read by contextBuilder-map.js (the
// attack-context build) and maneuvers.js (the processManeuvers synthesis) —
// graphs that must NOT pull the declare service's import chain
// (combatSuperiorityUtils → applyDamage → feature services → the
// automation/index.js barrel, which imports EVERY handler module). A rules/
// core or contextBuilder-sync test that partial-mocks a handler module then
// dies on the barrel's missing exports. This leaf imports ONLY useRuntimeState.
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

// The disk-row trigger token that marks a pre-roll declaration maneuver
// (public/data/maneuvers.json Lunging Attack). Deliberately UNKNOWN to
// TRIGGER_MATCHERS (combatSuperiorityQueries.js) — the default-false keeps
// both post-hit rider surfaces from offering the row (the declaration
// replaces the rider face: one die, one maneuver, one attack).
export const MANEUVER_DECLARATION_TRIGGER = 'melee_weapon_attack_declaration';

// Per-attack declaration stamp (holder bucket): { maneuverName, dieValue,
// reachFeet, round, timestamp }. The die is rolled + expended at declaration
// (maneuverDeclaration.js); the stamp rides until the next melee weapon
// attack's context build consumes it (a declared-but-never-pressed stamp
// spends nothing further and grants no reach until an attack consumes it —
// the lenient-press model).
export const DECLARED_MANEUVER_KEY = 'declaredManeuver';

// Declared-die damage sticky (holder bucket): stamped when a melee weapon
// attack consumes the declaration; folded by the attack pipeline's
// superiority fold on a hit and cleared by the resolution-seam hygiene on a
// non-hit (attackPostProcessing.js). A SEPARATE key from the 2024
// dash_and_damage 'lungingAttackDieValue' sticky on purpose: that key's
// persist-until-next-melee-hit envelope is a documented gap
// (docs/automations-manifest.json MN-010) and stays untouched; the declared
// die folds ONLY on the attack that consumed the declaration.
export const DECLARED_MANEUVER_DIE_KEY = 'declaredManeuverDieValue';

// The canonical melee-weapon-attack discriminator for the declaration lane:
// the SAME predicate the damage fold gates on (attackRollDamageCalc.js
// buildSuperiorityDieBonusesStep — weaponType 'melee'/'unarmed'). The book's
// trigger is a "melee weapon attack"; a ranged attack never consumes the
// declaration ("for that attack").
export function isMeleeWeaponAttack(attack) {
    return attack?.weaponType === 'melee' || attack?.weaponType === 'unarmed';
}

// The per-attack consumption leg (contextBuilder-map applyDeclaredManeuverReach
// + the gridless branch of buildAttackContext). Validate-first (no-fallback
// law): a corrupt stamp is refused loudly and cleared — zero reach, zero
// sticky (nothing fabricated onto the gate). The declaration is cleared here
// — per-attack: the first melee weapon attack's context build owns the stamp,
// so an Extra Attack's second swing (whose context rebuilds AFTER the first
// swing resolved) finds it gone and gets no extension — "for that attack".
// The rolled face transfers to the declared-die sticky for the damage fold.
// Returns the reach in feet, or null (no stamp / corrupt stamp).
export function consumeDeclaredManeuverReach(playerName, campaignName) {
    const declared = getRuntimeValue(playerName, DECLARED_MANEUVER_KEY, campaignName);
    if (declared == null) return null;

    const { maneuverName, dieValue, reachFeet } = declared;
    if (typeof maneuverName !== 'string' || maneuverName === ''
        || !Number.isFinite(dieValue) || dieValue <= 0
        || !Number.isFinite(reachFeet) || reachFeet <= 0) {
        console.error('[maneuverDeclaration] Refusing corrupt declared-maneuver stamp — clearing, zero reach, zero sticky:', declared);
        setRuntimeValue(playerName, DECLARED_MANEUVER_KEY, null, campaignName);
        return null;
    }

    setRuntimeValue(playerName, DECLARED_MANEUVER_KEY, null, campaignName);
    setRuntimeValue(playerName, DECLARED_MANEUVER_DIE_KEY, dieValue, campaignName);
    return reachFeet;
}
