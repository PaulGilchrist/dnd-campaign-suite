import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../../automation/common/savePrompt.js';
import { buildResultMessage } from '../../../automation/common/buildResultMessage.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import utils from '../../../../services/ui/utils.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// APP-MECHANICS CONSTANT — the Addled condition's meta ability (item 26
// self-adjudication 2026-12-22, fixpass#1216 S134; executes the #1166 §6.4
// owner-short-list disposition). The book carries NO saving throw for Addle
// in either ruleset (2014 "can't take reactions" / 2024 "can't make
// Opportunity Attacks" — both disk rows author the Addle option saveless,
// book-true), but the app's condition lane stamps activeConditionMeta and
// the condition-save consumer reads it (conditionSaveService:
// stampConditionMeta stores `ability`; rollConditionSave →
// getCreatureSaveBonus reads condition.ability). The app's recorded
// mechanics choice: the Addled face's meta ability is STR. Authored
// EXPLICITLY here and passed by the addled caller below — never laundered
// from an absent option field (the retired `saveType || 'STR'` tail at the
// noOpportunityAttacks branch fabricated STR for ANY caller reaching it
// with a missing saveType).
const ADDLED_META_SAVE_ABILITY = 'STR';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;

    const cs = await getCombatContext(campaignName);
    const target = cs ? getTargetFromAttacker(cs, playerStats.name) : null;
    const targetName = target?.name || null;

    // Class-D log honesty (#925 canon, #1017): handle() commits NOTHING on
    // either face — the modal face is routing-only (the user may cancel; the
    // commit lives in applyOpenHandTechnique) and the no-options popup face is
    // informational — so it writes no use row. The row is stamped on the
    // commit face inside applyOpenHandTechnique (the relentlessAvengerHandler
    // mirror).

    const saveDc = buildSaveDc(auto, playerStats);

    if (auto.options && auto.options.length > 0) {
        return {
            type: 'modal',
            modalName: 'openHandTechnique',
            payload: {
                action,
                playerStats,
                campaignName,
                targetName,
                saveDc,
            },
        };
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} — target must succeed on a saving throw (DC ${saveDc}) or be affected by one of the Open Hand Technique effects.`,
            automation: auto,
        },
    };
}

export async function applyOpenHandTechnique({ action, playerStats, campaignName, targetName, selectedOptionName, saveDc, characters }) {
    const auto = action.automation || {};
    const options = auto.options || action.options || [];
    const chosenOption = options.find(o => o.name === selectedOptionName);
    if (!chosenOption) return null;

    // No-fallback law (charter Class A — fixpass#1166 S100[e]): the option's
    // saveType is validated before ANY consumption. Census: BOTH disk rows
    // (public/data/classes.json + 2024/classes.json Open Hand Technique)
    // AUTHOR saveType on the two SAVE-bearing options — Push 'STR' / Topple
    // 'DEX' — and Addle authors NONE (book-true: Addle imposes no saving
    // throw in either ruleset), and the addled lane never consumes
    // optionSaveType. The retired `|| 'STR'` tail fabricated STR for any
    // save-bearing option whose row lost its saveType. A save-bearing option
    // without one refuses loudly naming the defect: console.error + refusal
    // row + popup, ZERO writes (before the rider-choice clear, the immunity
    // gate, the use row, and the save prompt).
    if (chosenOption.effect !== 'addled' && !chosenOption.saveType) {
        console.error('[openHandTechniqueHandler] Refusing — option row carries no saveType on a save-bearing option (never fabricate):', chosenOption);
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'option_saveType_missing', why: "the chosen option's saving throw could not be resolved" });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${chosenOption.name} refused: the option row defines no saving throw. Nothing spent.`,
                automation: auto,
            },
        };
    }

    // fixpass#1073 — hoisted (#1064's hoist precedent): the option's save type
    // feeds BOTH the #34(i) immunity gate's save_result row and the save path.
    // fixpass#1166 S100[e]: the `|| 'STR'` tail is RETIRED — saveType is the
    // validate-first-proven option face from the guard above (the save-bearing
    // disk options author STR/DEX; Addle is exempt and never consumes it).
    const optionSaveType = chosenOption.saveType;

    setRuntimeValue(playerStats.name, 'pendingRiderChoice', null, campaignName);

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${chosenOption.name} — <i>No target selected — effect noted for manual application.</i>`,
                automation: auto,
            },
        };
    }

    // Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34) — the 2024 GENERAL
    // condition-immunity rule (2024 PHB p.28): a 2024 creature immune to a
    // condition AUTOMATICALLY SUCCEEDS on effects imposing it, regardless of
    // the source lane. Open Hand Technique's Topple option imposes the Prone
    // condition, so a 2024 target immune to Prone automatically succeeds —
    // all-or-nothing per #34(iv): no save prompt, zero effect/condition writes.
    // The #1040/#1064 idiom verbatim (telekineticThrustHandler /
    // versatileTricksterHandler): the oracle reads the target by name; the
    // roster rides the threaded `characters` — the modal face threads it via
    // OpenHandTechniqueModal's prop, the flurry host via its confirm argument
    // (handle() is dispatcher-threaded but returns ROUTING ONLY, so no
    // dispatcher ever carried the roster to this commit face). saveDc arrives
    // precomputed from the caller so the immune save_result row names the DC.
    if (chosenOption.effect === 'prone' && await isConditionImmune2024({ name: targetName }, characters, 'prone')) {
        addEntry(campaignName, {
            type: 'save_result',
            name: action.name,
            characterName: playerStats.name,
            targetName,
            saveDc,
            saveType: optionSaveType,
            success: true,
            description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the Prone condition).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[openHandTechniqueHandler:log-error]", e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${chosenOption.name} — ${targetName} is immune to the Prone condition and automatically succeeds on the saving throw.`,
                automation: auto,
            },
        };
    }

    // Class-D log honesty (#925 canon, #1017): the use row is stamped only once
    // the handler commits to the effect — the no-target path above logs nothing
    // (the relentlessAvengerHandler mirror). Both commit faces below (addled /
    // save) stamp this row.
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${action.name} used against ${targetName}`,
    }).catch((e) => { console.error("[openHandTechniqueHandler:log-error]", e); });

    if (chosenOption.effect === 'addled') {
        // Ledger #25 (owner DECIDED, wave B): the 2024 book text — "The target
        // can't make Opportunity Attacks until the start of its next turn" — is
        // carried EXACTLY by the noOpportunityAttacks rider row (unchanged).
        // The 2014 book is BROADER: "It can't take reactions until the end of
        // your next turn" (public/data/classes.json Open Hand Technique
        // verbatim) — so the 5e ruleset additionally grants the REGISTERED
        // no_reactions te, the same machinery the Slow / monster save lanes use
        // (assertCanAct reaction-bucket blocker + the conditionEffects
        // riderNoReactions fold). A falsy rules field resolves to the 5e face
        // per the canonical rulesFactory.js:27 default (`playerSummary.rules
        // || '5e'`).
        const grantsNoReactions = playerStats.rules !== '2024';
        const effectCopy = grantsNoReactions
            ? `${targetName} can't take reactions until the end of ${playerStats.name}'s next turn.`
            : `${targetName} cannot make Opportunity Attacks until the start of its next turn.`;
        const combatSummary = await getCombatContext(campaignName);
        // fixpass#1216 S134: the Addle face carries NO book save in either
        // ruleset — the explicit app-mechanics constant is the condition-meta
        // ability the app stamps here, never a laundered option field.
        await applyOpenHandEffect({ action, playerStats, campaignName, targetName, option: chosenOption, saveDc, combatSummary, grantsNoReactions, saveType: ADDLED_META_SAVE_ABILITY });
        addEntry(campaignName, {
            type: 'roll',
            name: action.name,
            characterName: playerStats.name,
            rollType: 'save-damage',
            targetName,
            saveDc,
            description: `${action.name} — ${chosenOption.name}: ${effectCopy}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[openHandTechnique] Error:", e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${chosenOption.name} — ${effectCopy}`,
                automation: auto,
            },
        };
    }

    const { promise } = createSaveListener(campaignName, {
        targetName,
        saveType: optionSaveType,
        saveDc,
    });

    addEntry(campaignName, {
        type: 'roll',
        name: action.name,
        characterName: playerStats.name,
        rollType: 'save-damage',
        targetName,
        saveDc,
        saveType: optionSaveType,
        description: `${action.name} — ${chosenOption.name}: ${targetName} must make a ${optionSaveType} saving throw (DC ${saveDc}).`,
    }).catch((e) => { console.error("[openHandTechnique] Error:", e); });

    const saveResult = await promise;
    const success = saveResult.success;

    logOpenHandSaveOutcome({ action, playerStats, campaignName, targetName, chosenOption, saveDc, optionSaveType, saveResult, success });

    if (!success) {
        const combatSummary = await getCombatContext(campaignName);
        await applyOpenHandEffect({ action, playerStats, campaignName, targetName, option: chosenOption, saveDc, combatSummary, saveType: optionSaveType });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: buildResultMessage({ targetName, option: chosenOption, saveDc, saveType: optionSaveType, success }),
            automation: auto,
        },
    };
}

function logOpenHandSaveOutcome({ action, playerStats, campaignName, targetName, chosenOption, saveDc, optionSaveType, saveResult, success }) {
    const saveBonus = saveResult.saveBonus ?? 0;
    addEntry(campaignName, {
        type: 'roll',
        name: action.name,
        characterName: playerStats.name,
        rollType: 'save-damage',
        targetName,
        saveDc,
        saveType: optionSaveType,
        saveResult: success ? 'success' : 'failure',
        total: saveResult.total ?? 0,
        rolls: [saveResult.roll ?? 0],
        bonus: saveBonus,
        formula: `1d20${saveBonus !== 0 ? '+' + saveBonus : ''}`,
        description: `${chosenOption.name} — ${targetName} ${success ? 'succeeded' : 'failed'} the ${optionSaveType} save (DC ${saveDc}).${!success ? ' Effect applied.' : ''}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[openHandTechnique] Error:", e); });
}

async function applyOpenHandEffect({ action, playerStats, campaignName, targetName, option, saveDc, combatSummary, saveType, grantsNoReactions }) {
    if (!targetName) return;

    // Push effects are instant — just log, no targetEffect
    if (option.effect === 'push_15ft') {
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} pushed ${targetName} 15 feet away.`,
            targetName: targetName,
        }).catch((e) => { console.error("[openHandTechniqueHandler:log-error]", e); });
        return;
    }

    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const newEffect = {
        target: targetName,
        source: action.name,
        option: option.name,
        effect: option.effect,
        value: option.value || null,
        duration: 'until_start_of_next_turn',
        noOpportunityAttacks: option.noOpportunityAttacks || false,
        saveType: option.saveType || null,
        condition: option.condition || null,
    };
    // Ledger #25: the 5e Addle's broader reaction denial rides the registered
    // no_reactions key ALONGSIDE the OA rider row above. The SOLE enforcement
    // consumer keys on this effect key — assertCanAct.js:40 blocks the reaction
    // bucket on te.effect === 'no_reactions' (fixpass#1236 DELETED the
    // conditionEffects riderNoReactions stamp this comment once named as a
    // second leg — it was consumer-absent; the assertCanAct te-row-key leg is
    // the real and only enforcement). The rider row's noOpportunityAttacks
    // boolean alone left the 2014 "can't take reactions" text dormant. The
    // duration marker is the canonical until_end_of_next_turn (2 rounds —
    // conditionHandler.js resolveDurationRounds): the 2014 book window, "until
    // the end of your next turn."
    const noReactionsRows = grantsNoReactions
        ? [{
            target: targetName,
            source: action.name,
            option: option.name,
            effect: 'no_reactions',
            value: null,
            duration: 'until_end_of_next_turn',
            noOpportunityAttacks: false,
            saveType: null,
            condition: null,
        }]
        : [];
    const updatedEffects = [...storedEffects, newEffect, ...noReactionsRows];
    writeTargetEffectsBucket(updatedEffects, campaignName);

    if (option.effect === 'prone') {
        const conditionDef = { key: 'prone', label: 'Prone' };
        // fixpass#1166 S100[e]: the `|| 'STR'` tail is RETIRED (Class E — the
        // 100%-sure bar). applyOpenHandEffect is module-private with exactly
        // two call sites: the addled face (passes ADDLED_META_SAVE_ABILITY —
        // effect 'addled' can never be 'prone') and the save face (saveType =
        // the validate-first-proven optionSaveType — the S100[e] guard refuses
        // a save-bearing option without one, so a prone option always carries
        // it). The tail was provably dead; an honest absence would now flow to
        // stampConditionMeta instead of a fabricated STR.
        addCondition({ combatSummary, creatureName: targetName, conditionDef, dc: saveDc, ability: saveType, getRuntimeValue, setRuntimeValue, campaignName, playerStats: findOpenHandTargetStats(playerStats, campaignName, targetName) });
    }

    if (option.noOpportunityAttacks) {
        const conditionDef = { key: 'addled', label: 'Addled' };
        // fixpass#1216 S134 (item 26 self-adjudication — executes the #1166
        // §6.4 owner-short-list disposition): the `saveType || 'STR'`
        // laundering tail is RETIRED. Both callers of applyOpenHandEffect now
        // pass an EXPLICIT condition-meta ability — the addled face passes
        // ADDLED_META_SAVE_ABILITY (the authored app-mechanics constant: the
        // book carries no save for Addle; the app's condition-save lane reads
        // meta.ability), and the save face passes the validate-first-proven
        // optionSaveType (the S100[e] guard refuses a save-bearing option
        // without one). No face is fabricated at this branch.
        addCondition({ combatSummary, creatureName: targetName, conditionDef, dc: saveDc, ability: saveType, getRuntimeValue, setRuntimeValue, campaignName, playerStats: findOpenHandTargetStats(playerStats, campaignName, targetName) });
    }
}

function findOpenHandTargetStats(playerStats, campaignName, targetName) {
    if (!playerStats.name) return null;
    const targetCharacter = (getRuntimeValue('characters', 'characters', campaignName) || []).find(c => utils.getName(c.name) === targetName);
    return targetCharacter?.computedStats || targetCharacter;
}
