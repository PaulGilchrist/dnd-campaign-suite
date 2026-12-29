import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import storage from '../../../ui/storage.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Resistance
// authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 1 minute' ⇒ {rounds:10, until:'combat'} (canonical
// parser ×10). BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); the
// once-per-duration use lane is untouched; first seam wins.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

const RESISTANCE_CHOOSE_KEY = 'resistanceChosenDamageType';
const RESISTANCE_USED_KEY = 'resistanceUsedThisTurn';

export async function applyResistance(action, playerStats, campaignName, targetName, chosenDamageType) {
    if (!targetName || !chosenDamageType) {
        return null;
    }

    const auto = action.automation || {};
    const damageType = chosenDamageType.charAt(0).toUpperCase() + chosenDamageType.slice(1).toLowerCase();

    registerTargetEffect(campaignName, targetName, 'resistance_damage_reduction', playerStats.name, { chosenType: damageType });
    setRuntimeValue(targetName, RESISTANCE_CHOOSE_KEY, damageType, campaignName);
    setRuntimeValue(targetName, RESISTANCE_USED_KEY, false, campaignName);

    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) {
        // #481 null-guard: addConcentration derefs combatSummary.creatures
        // (concentrationService.js:99) — a null summary would TypeError. The
        // summary is a CACHE read (combatData.js getCombatSummary → `?? null`),
        // evicted by a cleared-board null echo (App.jsx syncCombatSummaryCache)
        // and null pre-load — a mid-transition edge. Loud + skip the stamp
        // (POST-SPEND: the te row + chooser keys already landed — the guard
        // refuses the stamp, never fabricates, never rolls back); the
        // clock/log legs are unaffected.
        console.error('[resistanceHandler] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):', playerStats.name);
    } else {
        addConcentration(combatSummary, playerStats.name, 'Resistance', 10);
    }

    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_target_effect', effectKey: 'resistance_damage_reduction', source: playerStats.name }
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    await addEntry(campaignName, {
        type: 'spell_effect',
        characterName: playerStats.name,
        spellName: action.name,
        targetName,
        effects: [`Resistance (${damageType}): reduces damage of chosen type by 1d4, once per turn`],
        timestamp: Date.now(),
    }).catch((e) => { console.error("[resistanceHandler] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} applied to ${targetName}. They reduce damage of ${damageType} type by 1d4 (once per turn, Concentration).`,
            automation: auto,
        },
    };
}

export function getResistanceDamageType(playerName, campaignName) {
    return getRuntimeValue(playerName, RESISTANCE_CHOOSE_KEY, campaignName);
}

export function isResistanceUsedThisTurn(playerName, campaignName) {
    return getRuntimeValue(playerName, RESISTANCE_USED_KEY, campaignName) === true;
}

export function setResistanceUsedThisTurn(playerName, used, campaignName) {
    setRuntimeValue(playerName, RESISTANCE_USED_KEY, used, campaignName);
}

// ── B1-3 (owner ruling 2026-12-20 — resistance-ruleset-aware): the 2014 lane ──
// The 2024 lane above (applyResistance) stays byte-identical — damage reduction
// + damage-type chooser. The 2014 spell is a SAVE BONUS, not damage reduction:
// "Once before the spell ends, the target can roll a d4 and add the number
// rolled to one saving throw of its choice. It can roll the die before or after
// making the saving throw. The spell then ends." The cast lane routes by the
// caster's `rules` field (spellGates.js gateResistance — rules-ABSENT defaults
// 5e); the d4 folds at the save-prompt roll seam and the once-then-ends
// lifecycle fires there (consumeResistanceSaveBonus below).
const RESISTANCE_SAVE_BONUS_KEY = 'resistance_save_bonus';

export async function applyResistanceSaveBonus(action, playerStats, campaignName, targetName) {
    if (!targetName) {
        console.error('[resistanceHandler] applyResistanceSaveBonus called without a target — refusing (the 2014 Resistance touches one willing creature). Zero writes.');
        return null;
    }

    const auto = action.automation || {};

    // The armed te row IS the once-state (bless_bonus idiom — no separate latch
    // key): duration 'concentration' rides registerTargetEffect's stamp, so the
    // concentration-break sweep (clearCasterConcentrationTargetEffects) ends the
    // spell for free.
    registerTargetEffect(campaignName, targetName, RESISTANCE_SAVE_BONUS_KEY, playerStats.name);

    // Concentration + backstop clock mirror the 2024 lane byte-shape (the G2
    // fix comment above): concentration is the primary ender, the clause clock
    // the seam backstop, the d4 use the third ender.
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) {
        // #481 null-guard: addConcentration derefs combatSummary.creatures
        // (concentrationService.js:99) — a null summary would TypeError. The
        // summary is a CACHE read (combatData.js getCombatSummary → `?? null`),
        // evicted by a cleared-board null echo (App.jsx syncCombatSummaryCache)
        // and null pre-load — a mid-transition edge. Loud + skip the stamp
        // (POST-SPEND: the armed te row already landed — the guard refuses the
        // stamp, never fabricates, never rolls back); the clock/log legs are
        // unaffected.
        console.error('[resistanceHandler] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):', playerStats.name);
    } else {
        addConcentration(combatSummary, playerStats.name, 'Resistance', 10);
    }

    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_target_effect', effectKey: RESISTANCE_SAVE_BONUS_KEY, source: playerStats.name }
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    await addEntry(campaignName, {
        type: 'spell_effect',
        characterName: playerStats.name,
        spellName: action.name,
        targetName,
        effects: ['Resistance: once before the spell ends, the target can roll a d4 and add the number rolled to one saving throw of its choice — the spell then ends'],
        timestamp: Date.now(),
    }).catch((e) => { console.error("[resistanceHandler] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} applied to ${targetName}. Once before the spell ends, they can roll a d4 and add the number rolled to one saving throw of their choice — then the spell ends.`,
            automation: auto,
        },
    };
}

// Once-then-ends lifecycle (B1-3): the save-prompt roll seam calls this for
// every save it resolves — armed row ⇒ roll the d4, fold it, END the spell
// (strip the te row + end the caster's Resistance concentration + log);
// unarmed ⇒ byte-inert zero (the consumeBurstOfIngenuityBuff §214 idiom).
// The lifecycle advances at the save resolution — never wall-clock, no latch
// key (the te row is the single armed-state read).
export function consumeResistanceSaveBonus(targetName, campaignName, { saveType } = {}) {
    const zero = { bonus: 0, applied: false };
    if (!targetName) return zero;
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    if (!Array.isArray(storedEffects)) return zero;
    const armed = storedEffects.find(te => te.target === targetName && te.effect === RESISTANCE_SAVE_BONUS_KEY);
    if (!armed) return zero;

    const casterName = armed.source;
    const die = rollExpression('1d4');
    const bonus = die ? die.total : 0;

    // The spell ends: strip the armed te row ...
    writeTargetEffectsBucket(storedEffects.filter(te => te !== armed), campaignName, true);

    // ... and end the caster's Resistance concentration — the spell is gone,
    // there is nothing left to concentrate on (the
    // handleRemoveSummonedCreatures concentration-null idiom). Guarded on the
    // spell name: another concentration spell in the slot is never touched.
    const combatSummary = getCombatSummary(campaignName);
    const caster = combatSummary?.creatures?.find(c => c.name === casterName);
    if (caster?.concentration?.spell === 'Resistance') {
        caster.concentration = null;
        storage.set('combatSummary', combatSummary, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    addEntry(campaignName, {
        type: 'spell_effect',
        characterName: casterName,
        spellName: 'Resistance',
        targetName,
        effects: [`Resistance: ${targetName} added ${bonus} to its ${saveType} saving throw — the spell ends.`],
        timestamp: Date.now(),
    }).catch((e) => { console.error('[resistanceHandler:resistance_save_bonus_consumed] log error:', e); });

    return { bonus, applied: true };
}
