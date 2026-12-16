import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../../automation/common/savePrompt.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

function buildTricksterPopup(action, auto, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name || 'Versatile Trickster',
            automationType: auto.type || 'versatile_trickster',
            description,
            automation: auto,
        },
    };
}

// DG 2026-11-06 improve: a successful save grants nothing — evict the
// descriptor row written above so no prone-shaped residue lingers at campaign
// root (mirrors the primary-leg eviction in attackRiderHandler.handleRiderSave;
// the ability_use log is the audit trail). Fail legs keep the row byte-identical.
async function evictSavedTripDescriptor(newEffect, secondaryTargetName, campaignName, saveResult) {
    if (saveResult.success !== true) return;
    const freshEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const keptEffects = freshEffects.filter(te => !(
        te.target === secondaryTargetName &&
        te.source === newEffect.source &&
        te.option === 'Trip' &&
        te.effect === 'prone'
    ));
    if (keptEffects.length !== freshEffects.length) {
        await writeTargetEffectsBucket(keptEffects, campaignName);
    }
}

export async function applyVersatileTrickster(action, playerStats, campaignName, secondaryTargetName) {
    const auto = action.automation || {};
    // fixpass⚠#326 coexistence family (#323 law): the popup (:12) and effect
    // source already honor action.name — hoist the file's own idiom once so
    // the log lane mirrors it too (buildTricksterPopup keeps its own copy).
    // fixpass#328: the same const now feeds the popup DESCRIPTION prefixes at
    // the call sites below — the name field already honored a custom name, so
    // the hardcoded 'Versatile Trickster:' copy was the gap. The size-guard
    // popup carries no prefix and is untouched.
    const tricksterName = action.name || 'Versatile Trickster';

    if (!secondaryTargetName) {
        return buildTricksterPopup(action, auto, `${tricksterName}: No secondary target selected.`);
    }

    // Validate size limit for Trip on secondary target
    const cs = await getCombatContext(campaignName);
    const secondaryTarget = cs?.creatures?.find(c => c.name === secondaryTargetName);

    if (secondaryTarget) {
        const sizeOrder = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];
        const targetSizeIndex = sizeOrder.indexOf(secondaryTarget.size);
        if (targetSizeIndex !== -1 && targetSizeIndex > sizeOrder.indexOf('Large')) {
            return buildTricksterPopup(action, auto, `<b>Trip</b> cannot be used on ${secondaryTargetName}: Target is ${secondaryTarget.size} (too large for Trip — only Large or smaller affected).`);
        }
    }

    // Apply Trip effect to secondary target
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const newEffect = {
        target: secondaryTargetName,
        source: tricksterName,
        option: 'Trip',
        effect: 'prone',
        value: null,
        noOpportunityAttacks: false,
        duration: 'until_start_of_next_turn',
        saveType: 'DEX',
        saveDc: 'ability',
        saveAbility: 'DEX',
        condition: 'prone',
        repeatingSave: false,
        requires: null,
        sizeLimit: 'large_or_smaller',
        movement: null,
        cost: null,
        ignoreResistance: false,
        restoreCost: null,
    };
    const updatedEffects = [...storedEffects, newEffect];
    await writeTargetEffectsBucket(updatedEffects, campaignName);

    // CLA-376: run a real DEX save for the secondary target, mirroring the
    // primary Trip leg in attackRiderHandler.applyRiderEffect (buildSaveDc +
    // createSaveListener) — save_result is logged by the save listener; prone
    // is applied to the target's activeConditions on a failed save.
    const tripOption = { name: 'Trip', saveDc: 'ability', saveAbility: 'DEX', condition: 'prone' };
    const saveDc = buildSaveDc(tripOption, playerStats);
    const { promise } = createSaveListener(campaignName, {
        targetName: secondaryTargetName,
        saveType: 'DEX',
        saveDc,
        dcSuccess: false,
        saveAbility: 'DEX',
        attackerName: playerStats.name,
        condition: 'prone',
    });

    const saveResult = await promise;
    const saveFailed = saveResult.success === false;

    await evictSavedTripDescriptor(newEffect, secondaryTargetName, campaignName, saveResult);

    if (saveFailed) {
        const conditions = getRuntimeValue(secondaryTargetName, 'activeConditions') || [];
        const filtered = conditions.filter(c => String(c).toLowerCase() !== 'prone');
        await setRuntimeValue(secondaryTargetName, 'activeConditions', [...filtered, 'prone'], campaignName);
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: tricksterName,
        // Success face says "attempted on" (same branch as the popup copy
        // below, 8d818b3bc) — the descriptor row was evicted, nothing landed
        // (bug-attack-rider-log-claims-applied-on-declined-or-saved).
        description: `Trip ${saveResult.success ? 'attempted on' : 'applied to'} ${secondaryTargetName} (secondary target via ${tricksterName}) — ${secondaryTargetName} rolled ${saveResult.roll} on DEX save (DC ${saveDc}), ${saveResult.success ? 'succeeded — no effect' : 'failed — prone condition applied'}`,
    }).catch((e) => { console.error("[versatileTricksterHandler:log-error]", e); });

    return buildTricksterPopup(action, auto, saveFailed
        ? `${tricksterName}: Trip also applied to ${secondaryTargetName} — failed its Dexterity save (DC ${saveDc}) and gained the Prone condition.`
        // DG 2026-11-06 improve: honest success copy — the old "Trip also
        // applied … no effect" contradicted itself in one sentence. A saved
        // trip attempts nothing that lands (see evictSavedTripDescriptor).
        : `${tricksterName}: Trip attempted on ${secondaryTargetName} but ${secondaryTargetName} succeeded its Dexterity save (DC ${saveDc}) — no trip.`);
}
