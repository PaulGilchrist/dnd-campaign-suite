import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../../automation/common/savePrompt.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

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

// fixpass#1064: hoisted out of applyVersatileTrickster (the #34(i) immunity
// gate pushed the function past the complexity cap) — bytes identical.
// Success face says "attempted on" (same branch as the popup copy below,
// 8d818b3bc) — the descriptor row was evicted, nothing landed
// (bug-attack-rider-log-claims-applied-on-declined-or-saved).
// fixpass#1095: the save-type word interpolates the lane's row-sourced
// saveAbility (the savePrompt.js:137 raw-code idiom — "DEX save", never the
// author-remembered prose "Dexterity save").
function buildTripAbilityUseDescription(tricksterName, secondaryTargetName, saveResult, saveDc, saveType) {
    return `Trip ${saveResult.success ? 'attempted on' : 'applied to'} ${secondaryTargetName} (secondary target via ${tricksterName}) — ${secondaryTargetName} rolled ${saveResult.roll} on ${saveType} save (DC ${saveDc}), ${saveResult.success ? 'succeeded — no effect' : 'failed — prone condition applied'}`;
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

export async function applyVersatileTrickster(action, playerStats, campaignName, secondaryTargetName, characters) {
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

    // fixpass#1064 — Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34): the
    // 2024 GENERAL condition-immunity rule (2024 PHB p.28) — a 2024 creature
    // immune to a condition AUTOMATICALLY SUCCEEDS on effects imposing it,
    // regardless of the source lane. Versatile Trickster's Trip option imposes
    // the Prone condition, so a 2024 target immune to Prone automatically
    // succeeds — all-or-nothing per #34(iv): no descriptor append, no save
    // prompt, zero condition writes. The #1040 idiom verbatim
    // (telekineticThrustHandler): the oracle reads the target by name; the
    // roster rides the threaded `characters` (CharActionModals →
    // AttackRiderModal → VersatileTricksterFlow — this handler is NOT
    // HANDLER_MAP-registered, so no dispatcher ever threaded it). saveDc is
    // computed BEFORE the gate (pure computation, no writes) so the immune
    // save_result row names the DC.
    const tripOption = { name: 'Trip', saveDc: 'ability', saveAbility: 'DEX', condition: 'prone' };
    const saveDc = buildSaveDc(tripOption, playerStats);
    if (await isConditionImmune2024({ name: secondaryTargetName }, characters, 'prone')) {
        addEntry(campaignName, {
            type: 'save_result',
            name: tricksterName,
            characterName: playerStats.name,
            targetName: secondaryTargetName,
            saveDc,
            saveType: 'DEX',
            success: true,
            description: `${secondaryTargetName} automatically succeeds on the save against ${tricksterName} (immune to the Prone condition).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[versatileTricksterHandler:log-error]", e); });
        return buildTricksterPopup(action, auto, `${tricksterName}: ${secondaryTargetName} is immune to the Prone condition and automatically succeeds on the saving throw.`);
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
    // (tripOption/saveDc were hoisted above the #1064 immunity gate.)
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
        description: buildTripAbilityUseDescription(tricksterName, secondaryTargetName, saveResult, saveDc, tripOption.saveAbility),
    }).catch((e) => { console.error("[versatileTricksterHandler:log-error]", e); });

    return buildTricksterPopup(action, auto, saveFailed
        // fixpass#1095: the popup's save-type word interpolates the lane's
        // row-sourced saveAbility (the savePrompt.js:137 raw-code idiom —
        // "DEX save", never the author-remembered prose "Dexterity save").
        ? `${tricksterName}: Trip also applied to ${secondaryTargetName} — failed its ${tripOption.saveAbility} save (DC ${saveDc}) and gained the Prone condition.`
        // DG 2026-11-06 improve: honest success copy — the old "Trip also
        // applied … no effect" contradicted itself in one sentence. A saved
        // trip attempts nothing that lands (see evictSavedTripDescriptor).
        : `${tricksterName}: Trip attempted on ${secondaryTargetName} but ${secondaryTargetName} succeeded its ${tripOption.saveAbility} save (DC ${saveDc}) — no trip.`);
}
