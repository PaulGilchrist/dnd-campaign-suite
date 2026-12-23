import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const REGEN_EFFECT_KEY = 'regenerate';

// S45 dead-registry-arm removal (fixpass#1130, Class E — 2026-12-22): the
// `handle` export + its `isRegenerateSpell` gate + the `REGEN_NAME` constant
// + the getCombatContext import were DELETED here. Trace at the 100%-sure bar:
// handle was reachable ONLY via executeHandler → resolveHandler →
// HANDLER_MAP['regenerate'] (automation/index.js:606, deleted with this pass);
// NO production producer ever fed automation.type 'regenerate' — both ruleset
// Regenerate rows carry type 'healing_start_of_turn' (spells.json:8536 /
// 2024/spells.json:10949), the SERVICE_HANDLED_SPELLS shield (triggerSpells.js:64,
// gate :509) routes disk casts to the handleRegenerate chain arm →
// helpers.applyRegenerateSpell, the modal lane enters via confirmRegenerate →
// applyRegenerateEffect DIRECTLY (useSimpleSpellHandlers.js:210 runRegenerate),
// and the former only dispatch edge (regenerateService.triggerRegenerate) was
// excised by the #1398 dead-export census. The 'regenerate_target_selection'
// popup handle composed has ZERO component consumers. Pinned by the then-#1949
// lane (regenerateHandler.test.js, deleted with the faces); the seam map in
// regenerateHandler.active.test.js records the retirement. applyRegenerateEffect
// stays — the LIVE modal-lane face (regenerateService.js:23).

// Charter Class A (B5-13 no-fallback law — S132/fixpass#1219, item-22
// adjudication; S28/falseLife #1088-S4 precedent): the initial-heal expression
// is an EXACT slot-level key lookup into the disk heal_at_slot_level ladder.
// The three retired faces FABRICATED on a no-ladder gap: the `!healAtSlotLevel`
// constant `'4d8 + 15'` (no ladder at all), the highest-key adjacent-rung read
// (the input slot has no rung → the ADJACENT rung was read as if it were the
// input's), and the `|| '4d8 + 15'` falsy-rung tail. Each fabricated value fed
// rollInitialHeal → a real heal + real log rows + a popup claim on a corrupt
// row (the `return 33` write consequence, #1155). Census (read-only): both
// editions author the complete ladder + level (spells.json:259 /
// 2024/spells.json:289 — level 7, {'7': '4d8 + 15'}), and the modal lane
// forwards the raw disk row (useSimpleSpellHandlers.js:214 runRegenerate) →
// corrupt-only in all three faces. The falseLife precedent's shape: no rung for
// the input → validate-first, loud console.error naming the defect + the
// corrupt row, honest refusal (null — console-only per the B3-1 family shape);
// the caller refuses the cast with zero writes. Sibling family refuses LOUD on
// the identical faces: arcaneVigor #1042 (missing ladder / no rung for slot).
function resolveInitialHealExpression(spell) {
    const healAtSlotLevel = spell.heal_at_slot_level;
    if (!healAtSlotLevel) {
        console.error(`[regenerate] resolveInitialHealExpression: refusing — the spell row authors no heal_at_slot_level ladder, so no rung exists for the cast slot (a fabricated heal expression is forbidden); corrupt spell row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No heal, no stamp, no log row.`);
        return null;
    }
    // Charter Class A (B5-13 no-fallback law — #1072 handler-side slot family):
    // the slot rung is a ladder KEY — the retired `|| 7` tail FABRICATED
    // Regenerate's base rung onto a corrupt row (ladder authored, level
    // missing). Validate-first (== null — a legal level 0 flows through), loud
    // console.error naming the defect + the corrupt row, honest refusal (null —
    // console-only per the B3-1 family shape); the caller refuses the cast with
    // zero writes. (The two faces #1072 scoped out — the no-ladder constant +
    // the highest-key gap read — were adjudicated into this same refusal shape
    // by S132/fixpass#1219; see the function header.)
    if (spell.level == null) {
        console.error(`[regenerate] resolveInitialHealExpression: spell.level is missing while the row authors a heal ladder — refusing to fabricate a slot rung; corrupt spell row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No heal, no stamp, no log row.`);
        return null;
    }
    const slotLevel = spell.level;
    const expression = healAtSlotLevel[slotLevel];
    if (!expression) {
        console.error(`[regenerate] resolveInitialHealExpression: refusing — heal_at_slot_level[${slotLevel}] carries no usable rung (authored keys: ${Object.keys(healAtSlotLevel).join(', ')}; a fabricated adjacent rung or constant is forbidden); corrupt spell row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No heal, no stamp, no log row.`);
        return null;
    }
    return expression;
}

function stampRegenerateEffect(targetName, casterName, campaignName) {
    // Register target effect badge
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const effects = Array.isArray(targetEffects) ? [...targetEffects] : [];
    // Remove any existing regenerate effect on this target
    const filtered = effects.filter(te => !(te.target === targetName && te.effect === REGEN_EFFECT_KEY));
    filtered.push({
        target: targetName,
        effect: REGEN_EFFECT_KEY,
        source: casterName,
    });
    writeTargetEffectsBucket(filtered, campaignName);
}

// Charter Class A (B5-13 no-fallback law — S63/fixpass#1155): the retired
// `return 33` tail FABRICATED a heal amount whenever the evaluated roll was
// non-positive or the dice string failed to roll. 33 is the AVERAGE of the
// book's 4d8 + 15 (4d8 avg 18 + 15) — the book authors the EXPRESSION in both
// editions (PHB'14 p.271 / SRD 5.1 p.174; PHB'24 p.311 / SRD 5.2.1 p.158)
// and no slot level states a fixed value, so 33 is a fabrication at every
// level (and per the Death Ward lesson even a book-true literal would still
// be one). Validate-first: a finite positive number passes through; anything
// else is a corrupt-expression face — loud console.error + honest refusal
// (null); the caller refuses the cast with zero writes. Healthy rows (both
// rulesets author heal_at_slot_level {'7': '4d8 + 15'} at level 7) roll to a
// finite positive total (min 19) and never reach the refusal; the positive
// passthrough stays the healthy numeric-expression lane.
function resolveRegenerateHealAmount(initialRoll, expression) {
    if (typeof initialRoll === 'number' && Number.isFinite(initialRoll) && initialRoll > 0) return initialRoll;
    console.error(`[regenerate] resolveRegenerateHealAmount: heal expression ${JSON.stringify(expression)} did not resolve to a finite positive heal amount (got ${JSON.stringify(initialRoll)}) — refusing to fabricate one; corrupt spell expression face (developer/data issue — console-only per family law). No heal, no stamp, no log row.`);
    return null;
}

// evaluateAutoExpression returns dice notation un-rolled; roll it for a
// numeric total + individual dice so the rolled result can be surfaced.
function rollInitialHeal(expression, playerStats) {
    const evaluated = evaluateAutoExpression(expression, playerStats);
    if (typeof evaluated === 'number') {
        return { total: resolveRegenerateHealAmount(evaluated, expression), rolls: null };
    }
    const roll = rollExpression(String(evaluated));
    if (!roll || typeof roll.total !== 'number' || Number.isNaN(roll.total)) {
        return { total: resolveRegenerateHealAmount(null, expression), rolls: null };
    }
    return { total: roll.total, rolls: roll.rolls };
}

// No-fallback law (fixpass#378/#397 resolver idiom — byte-twin of the
// massHealUtils.js/massHealHandler.js resolveTargetMaxHp; prayerOfHealingService
// #1393 precedent): PC combatSummary entries are 1/1 placeholders
// (campaign-select re-seed); player max HP truth is the runtime 'hitPoints' key —
// mirror MassHealModal.jsx / hpModifier.js; monsters carry real HP on the row.
// When the target carries no max ANYWHERE (no row max, no runtime bucket) the
// resolver returns undefined and applyRegenerateEffect's validate-first guard
// refuses loudly. The retired tails — `?? playerStats.hitPoints ?? 0` (player
// leg) and `|| playerStats.hitPoints || 0` (monster leg, the census face) —
// fabricated the CASTER's frame as the target's ceiling (wrong clamps + lying
// hp_change rows; FINITE, so a corrupt row sailed — the #397 shape). The row
// legs stay byte-identical; only the tails are deleted. playerStats is no longer
// read by this resolver at all (signature drops it).
function resolveRegenerateMaxHp({ creature, targetName, campaignName }) {
    if (creature && creature.type !== 'player') return creature.maxHp || undefined;
    const storedMax = getRuntimeValue(targetName, 'hitPoints', campaignName);
    if (storedMax != null && storedMax !== '') return Number(storedMax);
    return (creature && creature.maxHp) || undefined;
}

function resolveRegenerateHp({ combatSummary, targetName, campaignName }) {
    const creature = combatSummary?.creatures?.find(c => c.name === targetName);
    const maxHp = resolveRegenerateMaxHp({ creature, targetName, campaignName });
    const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    const currentHp = storedHp != null && storedHp !== '' ? Number(storedHp) : (creature?.currentHp ?? maxHp);
    return { maxHp, currentHp };
}

export async function applyRegenerateEffect(action, playerStats, campaignName, mapName, targetName) {
    if (!targetName) {
        return null;
    }

    const casterName = playerStats.name;
    const spell = action.spell || {};

    // Calculate initial heal: 4d8 + 15
    const initialHealExpression = resolveInitialHealExpression(spell);
    // Class A (#1072 slotless / #1219 no-ladder / no-rung): the resolver
    // refused a corrupt expression face (loud console.error inside) — refuse
    // the cast here with ZERO writes: no heal, no regenerateActive, no effect
    // stamp, no log row.
    if (initialHealExpression == null) {
        return null;
    }

    const { total: healAmount, rolls: initialRolls } = rollInitialHeal(initialHealExpression, playerStats);
    // Class A (S63/fixpass#1155): the resolver refused a corrupt heal face
    // (loud console.error inside) — refuse the cast here with ZERO writes: no
    // heal, no regenerateActive, no effect stamp, no log row.
    if (healAmount == null) {
        return null;
    }

    // Get creature max HP / current HP
    const combatSummary = getCombatSummary(campaignName);
    const { maxHp, currentHp } = resolveRegenerateHp({ combatSummary, targetName, campaignName });
    // Validate-first guard (fixpass#378/#397 no-fallback idiom — massHealHandler.js
    // twin): an unresolvable target max REFUSES this cast — loud console.error, ZERO
    // writes (no heal, no regenerateActive, no effect stamp, no log row). The retired
    // healer-frame tails resolved a corrupt row to the CASTER's max, which is FINITE —
    // wrong clamps + lying hp_change rows sailed (the #397 shape). Number() coercion
    // keeps numeric-string faces untouched (finiteness of the VALUE, not typeof).
    if (!Number.isFinite(Number(maxHp))) {
        console.error(`[regenerate] refusing Regenerate on ${targetName} — unresolvable target maxHp (runtime 'hitPoints'=${JSON.stringify(getRuntimeValue(targetName, 'hitPoints', campaignName))}, no combatSummary row max). No heal, no regenerateActive, no effect stamp, no log row.`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Regenerate: cannot resolve ${targetName}'s maximum HP — no runtime 'hitPoints' bucket and no combatSummary row max. No healing applied, no effect stamped.`,
            },
        };
    }
    const actualHeal = Math.max(0, Math.min(healAmount, maxHp - currentHp));

    // Apply initial healing through the canonical heal path
    let applyResult = null;
    if (actualHeal > 0 && combatSummary) {
        applyResult = applyHealingToTarget(combatSummary, targetName, actualHeal, campaignName);
    }
    const appliedHeal = applyResult ? Math.max(0, applyResult.actualHeal) : actualHeal;
    const newHp = applyResult ? applyResult.newHp : Math.min(maxHp, currentHp + appliedHeal);

    // Log the initial heal (skip when nothing was restored — the popup carries the honest zero-heal message)
    if (appliedHeal > 0) {
        addEntry(campaignName, {
            type: 'hp_change',
            targetName,
            delta: appliedHeal,
            currentHp: newHp,
            maxHp,
            isHealing: true,
            sourceName: casterName,
            note: 'Regenerate',
            formula: initialHealExpression,
            rollTotal: healAmount,
            rolls: initialRolls || undefined,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[regenerate] Error logging heal:", e); });
    }

    // Set regenerateActive on target to trigger turn-start healing
    setRuntimeValue(targetName, 'regenerateActive', true, campaignName);

    stampRegenerateEffect(targetName, casterName, campaignName);

    // Log ability use
    const healText = appliedHeal > 0
        ? `Regained ${appliedHeal} HP (rolled ${initialHealExpression} = ${healAmount})`
        : `Already at full HP (rolled ${initialHealExpression} = ${healAmount}, no HP restored)`;
    const popupText = `Regenerate on ${targetName}: ${healText}. Target gains 1 HP per turn and is restored to full HP when the effect ends.`;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: popupText,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[regenerate] Error logging ability use:", e); });

    // Log spell effect
    addEntry(campaignName, {
        type: 'spell_effect',
        characterName: casterName,
        spellName: action.name,
        targetName,
        effects: [`Initial heal: ${appliedHeal} HP (rolled ${initialHealExpression} = ${healAmount}), Ongoing: 1 HP/turn`],
        timestamp: Date.now(),
    }).catch((e) => { console.error("[regenerate] Error logging spell effect:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: popupText,
        },
    };
}
