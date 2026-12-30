import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { resolveHealingBonusesWithDetails, markFortifiedHealthUsed } from '../../../combat/automation/automationService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
// The ONE shared rules-aware undead/construct gate for the cure/heal family
// (full-RAW convergence, owner 2026-12-19 — #796 origin): the 5e 'Mass Heal'
// disk row carries "This spell has no effect on undead or constructs"; the
// 2024 row carries no clause (SRD 5.2.1 / PHB 2024 p.296). Ruling history and
// conventions live in that module.
import { is5eUndeadConstructContext, isUndeadOrConstruct } from '../../../rules/features/undeadConstructExclusion.js';
// Split-party presence gate (creaturePresence.js) — the SAME predicate the
// canonical collector getCsAndTargets folds ("Split-party law: away PCs hold no
// slot and are not valid targets") and every other target lane (TargetSelect,
// EffectAdder, AreaEffectTargetModalBase, metamagic) enforces. Its own module
// (not initiativeService) so this lane always gets the REAL predicate even
// where tests partial-mock initiativeService.
// bug-heal-candidate-builders-include-away-heroes.
import { isCreaturePresent } from '../../../combat/creaturePresence.js';

const MASS_HEAL_NAME = 'Mass Heal';
const CONDITIONS_TO_REMOVE = ['blinded', 'deafened', 'poisoned'];

async function removeConditionsOnTarget(targetName, campaignName, spell, reason) {
    const conditionsToRemove = (spell.status_effects && spell.status_effects.length > 0)
        ? spell.status_effects.map(e => e.toLowerCase())
        : CONDITIONS_TO_REMOVE;
    if (conditionsToRemove.length === 0) return;

    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const newConditions = conditions.filter(c => !conditionsToRemove.includes(String(c).toLowerCase()));

    if (newConditions.length !== conditions.length) {
        setRuntimeValue(targetName, 'activeConditions', newConditions, campaignName);
        for (const removed of conditionsToRemove) {
            // Membership must test the PRE-FILTER conditions — newConditions excludes
            // the whole remove list by construction and can never answer this check
            // (same pre-filter pattern as healService.js / spellCastService helpers).
            if (conditions.some(c => String(c).toLowerCase() === removed)) {
                await addEntry(campaignName, {
                    type: 'condition',
                    action: 'removed',
                    characterName: targetName,
                    condition: removed.charAt(0).toUpperCase() + removed.slice(1),
                    reason,
                    timestamp: Date.now(),
                }).catch((e) => { console.error('[massHeal] Error:', e); });
            }
        }
    }
}

// Charter Class A (A5, 2026-12-20): the resolver defaulted every unresolvable
// heal-data face — missing heal_at_slot_level map, an empty gap ladder, a 'max'
// or otherwise unparsable expression — to a FABRICATED 700 pool. 700 is merely
// Mass Heal's AUTHORED base value (disk heal_at_slot_level "9": "700"), so a
// corrupt row silently opened the distribution modal on a fabricated pool.
// Validate-first + loud refusal, B3-1 template (the massHealUtils.js
// handle() refusal guard): unresolvable → null and handle()'s guard refuses
// the cast. 'max' folds into the parseInt face (NaN → refusal).
// Charter Class C (#1221/S197 — heal-ladder sibling-face completion; S132/
// #1219 precedent, S28/falseLife #1088-S4 shape): the highest-key adjacent
// read A5 left in place — `healAtSlotLevel[slotLevel] || <highest authored
// rung>` — was BYTE-IDENTICAL to the face #1219 retired in regenerateHandler:
// a row whose ladder carries no rung for the cast slot read the ADJACENT
// (highest authored) rung as if it were the input's, laundering a pool value
// the book does not grant for that slot (the distribution modal would open on
// the adjacent rung's pool). Census (read-only): both editions author the
// complete single-rung ladder — level 9, {'9': '700'} (spells.json index 212
// / 2024/spells.json index 228) — Mass Heal has no upcast clause, and 9 is
// the only legal slot, so a healthy cast ALWAYS exact-hits; the adjacent read
// was corrupt-only. Retired: EXACT slot-key read only; no rung for the input →
// null → handle()'s loud refusal (zero combat reads, zero writes) absorbs it.
function resolveTotalHealPool(action, slotLevel) {
    const healAtSlotLevel = action.spell?.heal_at_slot_level;
    if (!healAtSlotLevel) return null;
    const expression = healAtSlotLevel[slotLevel];
    if (!expression) return null;
    const parsed = parseInt(expression, 10);
    return Number.isNaN(parsed) ? null : parsed;
}

// W15(a) → Q13 item (4) full-RAW convergence (owner, 2026-12-19): the shared
// rules-aware gate (undeadConstructExclusion.js) — for a 5e/unset caster the
// 5e disk clause "This spell has no effect on undead or constructs" keeps
// undead/constructs out of the opener pool ENTIRELY: the type gate runs FIRST,
// before the range probe (an excluded creature is not a candidate at all —
// never range-consulted), mirroring the massHealSpellFactory selection law.
// A 2024 caster's undead/construct allies are RAW-legal candidates (the 2024
// books removed the clause — SRD 5.2.1 / PHB 2024 p.296). Player rows carry
// no monsterType and never match.
async function collectAlliesInRange(combatSummary, playerName, rangeFt, exclusionApplies) {
    const allyNames = getAllyList(playerName);
    const allyList = Array.isArray(allyNames) && allyNames.length > 0 ? allyNames : [];
    const effectiveAllies = allyList.length > 1 || (allyList.length === 1 && allyList[0] !== playerName)
        ? allyList
        : combatSummary.creatures?.map(c => c.name) || [];

    const eligible = [];
    for (const allyName of effectiveAllies) {
        const creature = combatSummary.creatures?.find(c => c.name === allyName);
        if (!creature) continue;
        // Split-party law (getCsAndTargets / §236 / §598): an away PC holds no
        // slot and is NOT a valid target. The presence gate runs BEFORE the
        // range probe — isWithinRange is fail-open (owner law: maps are
        // optional), so it can never be what excludes an unplaced away token —
        // and alongside the undead/construct type gate, so an away hero is
        // never a candidate. bug-heal-candidate-builders-include-away-heroes:
        // the pre-fix loop checked name + type only, so a hero who left the
        // encounter stayed listed and healable in the massHealTarget picker.
        if (!isCreaturePresent(creature)) continue;
        if (exclusionApplies && isUndeadOrConstruct(creature)) continue;
        if (await isWithinRange(playerName, allyName, rangeFt)) {
            eligible.push(creature);
        }
    }
    return eligible;
}

function resolveMassHealConfig(action, auto) {
    const maxTargets = auto?.maxTargets || 10;
    const rangeFt = auto?.range ? rangeToFeet(auto.range) : rangeToFeet(action.spell?.range || '60 feet');
    // Class A (#1072): slot level is validate-first in handle() (both sources
    // nullish → loud refusal) — the retired `|| 9` fabrication tail is gone.
    const slotLevel = auto?.slotLevel || action.spell?.level;
    return { maxTargets, rangeFt, slotLevel };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Charter Class A (B5-13 no-fallback law — #1072 handler-side slot family):
    // the retired `|| 9` tail in resolveMassHealConfig FABRICATED Mass Heal's
    // base slot onto a slotless corrupt row — the fabricated level drove the
    // heal-pool lookup (a corrupt row resolved the authored 700 pool at the
    // fabricated rung) and the bonus resolve. Validate-first (== null — a legal
    // level 0 flows through), loud console.error naming the defect + the corrupt
    // row, honest refusal (null — console-only per the B3-1/A5 family shape):
    // zero combat reads, zero writes, zero log rows.
    if (auto?.slotLevel == null && action.spell?.level == null) {
        console.error(`[massHeal] ${MASS_HEAL_NAME}: refusing cast — no slot level resolves (automation.slotLevel and spell.level both missing); corrupt cast row ${JSON.stringify(action.spell)} (developer/data issue — console-only per family law). No popup, no log row, no write.`);
        return null;
    }

    const { maxTargets, rangeFt, slotLevel } = resolveMassHealConfig(action, auto);

    // Charter Class A (A5, 2026-12-20): validate-first BEFORE any cast leg —
    // an unresolvable heal pool is a corrupt-data defect (developer/data
    // issue), refused console-only per family law: loud console.error naming
    // the defect, null result (no modal, no popup), zero combat reads, zero
    // writes, zero log rows — the B3-1 massHealUtils refusal shape, replacing
    // the retired fabricated-700 pool default.
    const totalPool = resolveTotalHealPool(action, slotLevel);
    if (totalPool == null) {
        console.error(`[massHeal] ${MASS_HEAL_NAME}: refusing cast — no heal pool resolves at slot level ${slotLevel}; the heal data is corrupt/unresolvable (developer/data issue — console-only per family law). No popup, no log row, no write.`);
        return null;
    }

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) return null;

    const { totalBonus: bonusHeal, details: bonusDetails } = resolveHealingBonusesWithDetails(playerStats, { prof: playerStats.proficiency || 0, level: playerStats.level || 1, slotLevel, campaignName });

    const eligible = await collectAlliesInRange(combatSummary, playerName, rangeFt, is5eUndeadConstructContext(playerStats));

    if (eligible.length === 0) {
        return {
            type: 'popup',
            payload: { type: 'automation_info', name: MASS_HEAL_NAME, description: `${MASS_HEAL_NAME}: No allies within range.` },
        };
    }

    const creatureTargets = eligible.map(c => c.name);

    return {
        type: 'modal',
        modalName: 'massHealTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            maxTargets,
            totalPool,
            bonusHeal,
            bonusDetails,
            combatSummary,
        },
    };
}

// PC combatSummary entries are 1/1 placeholders (campaign-select re-seed); player max HP
// truth is the runtime 'hitPoints' key — mirror MassHealModal.jsx / hpModifier.js.
// No-fallback law (fixpass#378, fixpass#17 resolver idiom — healingHandler.js): when
// the target carries no max ANYWHERE (no row max, no runtime bucket) the resolver
// returns undefined and the heal leg refuses loudly. The old tail
// `|| playerStats.hitPoints || 0` fabricated the HEALER's frame as the target's
// ceiling (over/under-clamped writes + lying hp_change rows) — never fabricate.
// fixpass#397 (PP149 follow-on to #378): the MONSTER-row leg carried the same tail
// until now — a corrupt maxHp-less monster row resolved to the HEALER's frame, which
// is FINITE, so #378's guard passed it → finite-but-wrong clamped writes + lying
// hp_change rows (or the `|| 0` zero-ceiling delta-0 variant). The row leg
// (creature.maxHp — the canonical monsters.json bake, initiativeService
// applyNpcMonsterData) is the adjudicated-correct face and stays byte-identical;
// only the tail is deleted. playerStats is no longer read by this resolver at all
// (signature drops it — prayerOfHealingService #1393 precedent).
function resolveTargetMaxHp(combatSummary, targetName, campaignName) {
    const creature = combatSummary?.creatures?.find(c => c.name === targetName);
    if (creature && creature.type !== 'player') return creature.maxHp || undefined;
    const storedMax = getRuntimeValue(targetName, 'hitPoints', campaignName);
    if (storedMax != null && storedMax !== '') return Number(storedMax);
    return (creature && creature.maxHp) || undefined;
}

async function healMassHealTarget({ combatSummary, targetName, userAmount, totalPool, playerName, campaignName, bonusDetails, distributionSize, spell }) {
    const maxHp = resolveTargetMaxHp(combatSummary, targetName, campaignName);
    // No-fallback law (fixpass#378): an unresolvable target max REFUSES this
    // leg — loud console.error, ZERO writes (no clamp, no apply, no hp_change
    // row, no condition strip); confirmMassHeal skips the null (no pool spend).
    // Number() coercion keeps numeric-string faces untouched (id: check
    // finiteness of the VALUE, not typeof).
    if (!Number.isFinite(Number(maxHp))) {
        console.error(`[massHeal] refusing heal of ${targetName} — unresolvable target maxHp (runtime 'hitPoints'=${JSON.stringify(getRuntimeValue(targetName, 'hitPoints', campaignName))}, no combatSummary row max). No clamp, no write, no log, no condition strip.`);
        return null;
    }
    const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    const currentHp = storedHp != null && storedHp !== '' ? Number(storedHp) : maxHp;
    const missingHp = maxHp - currentHp;
    const actualHeal = Math.min(userAmount, missingHp, totalPool);

    if (actualHeal > 0) {
        applyHealingToTarget(combatSummary, targetName, actualHeal, campaignName);
    }

    const newHp = Math.min(maxHp, currentHp + actualHeal);

    await addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        delta: actualHeal,
        currentHp: newHp,
        maxHp,
        // Sign-stamp law (healingRoll.js:88, 2026-11-14 MM): min(userAmount,
        // missingHp, totalPool) is 0 for a full-HP target or an exhausted pool —
        // never stamp isHealing:true on a delta that healed nothing.
        isHealing: actualHeal > 0,
        sourceName: playerName,
        note: MASS_HEAL_NAME,
        formula: `${distributionSize} targets`,
        bonusDetails: bonusDetails && bonusDetails.length > 0 ? bonusDetails : undefined,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[massHeal] Error:', e); });

    await removeConditionsOnTarget(targetName, campaignName, spell, MASS_HEAL_NAME);

    return actualHeal;
}

export async function confirmMassHeal({ action, playerStats, campaignName, distribution, totalPool, bonusHeal: _bonusHeal, bonusDetails }) {
    const playerName = playerStats.name;
    const combatSummary = await getCombatContext(campaignName);
    const results = [];
    const distributionSize = Object.keys(distribution).length;

    for (const [targetName, userAmount] of Object.entries(distribution)) {
        const actualHeal = await healMassHealTarget({ combatSummary, targetName, userAmount, totalPool, playerName, campaignName, bonusDetails, distributionSize, spell: action.spell });
        // Unresolvable-max refusal (fixpass#378): zero writes already happened —
        // skip the target entirely (no pool spend, no results row), mirroring
        // massHealUtils confirmFn's `if (!result) continue`.
        if (actualHeal == null) continue;
        if (actualHeal > 0) totalPool -= actualHeal;
        results.push({ targetName, healAmount: actualHeal });
    }

    if (results.some(r => r.healAmount > 0) && bonusDetails?.some(d => d.name === 'Fortified Health')) {
        await markFortifiedHealthUsed(playerStats, campaignName);
    }

    window.dispatchEvent(new CustomEvent('combat-summary-updated'));

    const totalHealed = results.reduce((sum, r) => sum + r.healAmount, 0);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: MASS_HEAL_NAME,
            automationType: action.automation.type,
            description: `${MASS_HEAL_NAME} healed ${totalHealed} HP across ${results.length} target(s): ${Object.keys(distribution).join(', ') || 'none'}.`,
        },
    };
}
