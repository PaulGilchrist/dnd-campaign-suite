import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Ray of
// Enfeeblement authored 'Up to 1 minute' (disk 5e spells.json,
// concentration:true) / 2024 'Concentration, up to 1 minute' ⇒ {rounds:10,
// until:'combat'} (canonical parser ×10 — the pre-fix '1 minute = 10 rounds
// default' comment is now actually TRUE). BACKSTOP ONLY — CONCENTRATION remains
// the primary ender (clearPendingExpirations, concentrationService.js:289,
// untouched); the end-of-turn repeat-CON-save lane ends it earlier by RAW; the
// anchored disadvantage_next_attack leg below keeps its expireOnCreatureName
// shape (not a hold — untouched); first seam wins.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)


export async function handle(action, playerStats, campaignName, _mapName) {
    // Census #1263 (F4 — charter Class A/C bounded face): this handler models
    // the 2024 CON-SAVE face ONLY (PHB'24 p.311: CON save → failed = Disadvantage
    // on Strength-based d20 tests + subtract 1d8 from all damage rolls, repeat
    // save at the end of each turn; success = Disadvantage on the next attack
    // roll). The 2014 spell is a RANGED SPELL ATTACK with NO cast save (PHB
    // p.269 — the 5e row's attack_type:"ranged" is book-correct, #1257 §1): on
    // a hit the target deals only half damage with weapon attacks that use
    // Strength, and it can make a CON save at the end of each of its turns to
    // END the spell. The attack-lane model (spell-attack roll + the
    // half-damage rider) is unimplemented (feature-scale — owner lane), and the
    // name-keyed gate (triggerSpells.js:346, index.js:469) routes BOTH
    // rulesets' casts here — so an attack-face row must NOT be resolved through
    // this save lane (pre-guard behavior fabricated a CON-save prompt + the
    // 2024 riders + "must make a CON save" log bytes for a 5e cast).
    // VALIDATE-FIRST refusal (B5-13): loud console.error + honest popup, ZERO
    // writes, zero prompts — the GM adjudicates (the #1257-F1 Sleep end-state
    // shape). The 2024 row (attack_type:null + dc CON) passes unchanged — the
    // control.
    const spell = action.spell;
    if (spell?.attack_type) {
        console.error(`[rayOfEnfeeblement] refusing the ${spell.attack_type}-spell-attack-face row — the handler models the 2024 CON-save face only (PHB'24 p.311); the 2014 attack model (PHB p.269) is unimplemented — GM adjudicates; zero writes, no save prompt`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Ray of Enfeeblement',
                description: 'Ray of Enfeeblement (2014) is a ranged spell attack — on a hit, the target deals only half damage with weapon attacks that use Strength until the spell ends, and it can make a Constitution saving throw at the end of each of its turns to end the spell (PHB p.269). This automation models the 2024 Constitution-save face only; the 2014 attack model is unimplemented — the GM adjudicates this cast.',
            },
        };
    }

    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    storeSpellLastAttack(campaignName, {
        casterName: playerStats.name,
        spellName: 'Ray of Enfeeblement',
        saveType: 'CON',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetName = auto.targetName || 'Unknown';

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'CON',
        saveDc: dc,
        dcSuccess: 'none',
        disadvantage: !!action.metaCtx?.metamagicHeighten,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Ray of Enfeeblement',
        description: `${playerStats.name} casts Ray of Enfeeblement on ${targetName}. ${targetName} must make a CON save (DC ${dc}).`,
        promptId,
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    const saveResult = await promise;

    if (saveResult.success) {
        return await handleRaySaveSuccess({ playerStats, campaignName, targetName, dc, saveResult });
    }

    // ── Failed save: apply debuffs via targetEffects ──

    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'ray_of_enfeeble_debuff' && te.source === playerStats.name
    );

    const rayEffect = {
        target: targetName,
        effect: 'ray_of_enfeeble_debuff',
        source: playerStats.name,
        slotLevel: auto.slotLevel || 2,
        duration: 'concentration',
        dc,
        strCheckDisadvantage: true,
        rayOfEnfeebleDamageReduction: true,
    };

    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = rayEffect;
    } else {
        allTargetEffects.push(rayEffect);
    }

    writeTargetEffectsBucket(allTargetEffects, campaignName);

    // Store effect metadata with DC and ability for the end-of-turn repeat CON save (badge-click model)
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        ray_of_enfeeble_debuff: {
            ...(existingMeta.ray_of_enfeeble_debuff || {}),
            dc,
            ability: 'con',
        },
    }, campaignName);

    // Set concentration tracking on the caster
    const combatSummary = getCombatSummary(campaignName);
    if (combatSummary) {
        addConcentration(combatSummary, playerStats.name, 'Ray of Enfeeblement', dc);
        storage.set('combatSummary', combatSummary, campaignName);
        window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    }

    // Apply expiration (concentration handles duration; authored 1 minute is the
    // backstop clock {10,'combat'} — see concentrationBackstopClock doc)
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_target_effect', effectKey: 'ray_of_enfeeble_debuff', source: playerStats.name },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Ray of Enfeeblement debuff',
        reason: 'Ray of Enfeeblement (failed save)',
        note: `${targetName} has Disadvantage on Strength-based d20 tests and subtracts 1d8 from all damage rolls (Concentration, up to 1 minute). Target repeats CON save at end of each turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['ray_of_enfeeble_debuff'],
        appliedDamage: 0,
    });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Ray of Enfeeblement',
            targetName,
            description: `${targetName} failed the CON save. ${targetName} has Disadvantage on Strength-based d20 tests and subtracts 1d8 from all damage rolls (Concentration, up to 1 minute). ${targetName} repeats the save at the end of each turn.`,
            automation: auto,
        },
    };
}

async function handleRaySaveSuccess({ playerStats, campaignName, targetName, dc, saveResult }) {
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'success',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: 0,
    });
    addEntry(campaignName, {
        type: 'save_result',
        characterName: playerStats.name,
        rollType: 'save-ray-of-enfeeblement',
        targetName,
        saveDc: dc,
        saveType: 'CON',
        success: true,
        description: `${targetName} succeeded on CON save against Ray of Enfeeblement.`,
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    // Successful save: target has Disadvantage on next attack roll until start of caster's next turn
    const allTargetEffects = [...getRuntimeValue('campaign', 'targetEffects') || []];
    const existingIndex = allTargetEffects.findIndex(
        te => te.target === targetName && te.effect === 'disadvantage_next_attack' && te.source === playerStats.name
    );

    const nextAttackEffect = {
        target: targetName,
        source: playerStats.name,
        effect: 'disadvantage_next_attack',
    };

    if (existingIndex >= 0) {
        allTargetEffects[existingIndex] = nextAttackEffect;
    } else {
        allTargetEffects.push(nextAttackEffect);
    }

    writeTargetEffectsBucket(allTargetEffects, campaignName);

    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_target_effect', effectKey: 'disadvantage_next_attack', source: playerStats.name },
    ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });

    addEntry(campaignName, {
        type: 'automation_info',
        action: 'applied',
        characterName: targetName,
        effect: 'Disadvantage on next attack roll',
        reason: 'Ray of Enfeeblement (successful save)',
        note: `${targetName} has Disadvantage on the next attack roll until the start of ${playerStats.name}'s next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[rayOfEnfeeblement] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Ray of Enfeeblement',
            description: `${targetName} succeeded on the CON save. ${targetName} has Disadvantage on the next attack roll until the start of ${playerStats.name}'s next turn.`,
        },
    };
}
