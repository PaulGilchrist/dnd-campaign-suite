import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { buildResultMessage } from '../../common/buildResultMessage.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import storage from '../../../../services/ui/storage.js';
import { addCondition } from '../../../combat/conditions/conditionSaveService.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

// CLA-355 uses gate for the manual Thrust row (fixpass#842 NaN-GATE TIER-2
// FENCE S lane 6 — extracted as a file-local helper: the complexity ceiling
// forced the extraction; the guard is the SINGLE-operand form per the SESSION
// 29 wave-77 absent-stored ruling, digest #25 residual). Returns { refusal }
// when the row may not fire, or { thrustUses } when it may:
//  - corrupt pool: loud console.error naming the defect, ZERO writes, NO
//    telekinetic_thrust_refused row (developer guard — a corrupt pool is NOT
//    an exhaustion face). A corrupt stored bucket coerces to NaN through
//    Number(), AND — the divergent face the TIER-2 two-operand presence form
//    missed (stored absent → first operand FALSE) — an ABSENT stored bucket
//    flows the corrupt _trackedResources thrustMax into thrustUses the same
//    way. `NaN <= 0` is FALSE: without this guard the zero gate would PASS
//    and the spend would write NaN−1 (counter back to "full" = infinite
//    uses). The guard validates the resolved counter's finitude REGARDLESS
//    of stored presence (the healingHandler:626 / reactionDamageHandler:181
//    fail-closed idiom).
//  - zero uses: the telekinetic_thrust_refused row (byte-identical copy),
//    then the refusal popup. Finiteness, not typeof.
async function gateThrustRowUses({ action, playerStats, campaignName }) {
    const auto = action.automation;
    const thrustMax = playerStats._trackedResources?.telekineticThrustUses?.max ?? 1;
    const storedThrustUses = getRuntimeValue(playerStats.name, 'telekineticThrustUses', campaignName);
    const thrustUses = Number(storedThrustUses ?? thrustMax);
    if (!Number.isFinite(thrustUses)) {
        console.error('[telekineticThrustHandler] Refusing Telekinetic Thrust spend — telekineticThrustUses is not a finite number (corrupt stored bucket or corrupt tracked max):', playerStats.name, { storedThrustUses, thrustMax });
        return {
            refusal: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name} could not be used — its stored telekineticThrustUses counter is invalid. Nothing was spent.`,
                    automation: auto,
                },
            },
        };
    }
    if (thrustUses <= 0) {
        await addEntry(campaignName, {
            type: 'automation',
            characterName: playerStats.name,
            automationType: 'telekinetic_thrust_refused',
            name: action.name,
            description: `${action.name} has no uses remaining. Recharges when you finish a Short or Long Rest.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[telekineticThrustHandler:log-error]", e); });
        return {
            refusal: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name}: No uses remaining. Recharges when you finish a Short or Long Rest.`,
                    automation: auto,
                },
            },
        };
    }
    return { thrustUses };
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation;
    const options = auto.options || [];

    const cs = await getCombatContext(campaignName);
    const target = cs ? getTargetFromAttacker(cs, playerStats.name) : null;
    const targetName = target?.name || null;

    // CLA-355: once per Short or Long Rest uses gate (null = re-armed by rest).
    // The helper owns the read + the FENCE S corrupt-bucket guard + the
    // zero-uses refusal row; a refusal returns BEFORE any write.
    if (options.length > 0) {
        const gate = await gateThrustRowUses({ action, playerStats, campaignName });
        if (gate.refusal) return gate.refusal;
        if (!targetName) {
            // W13=A (unlogged-refusal residue part iv-c): adjudicated Face-D — a
            // TERMINAL denial of a press, NOT the excluded rider-skip class. The
            // PP19 STOP covered resolveThrustChain's SILENT null rider-skip (no
            // popup/row/console surface, caller-discarded internal gate); this face
            // carries a terminal popup instead. Press lane: production feature data
            // authors `options` (2024 Telekinetic Adept L7), the router pushes
            // telekinetic_thrust into reactions (automationRouter.js), and the sole
            // entry is the reaction-row press (CharReactions.handleReactionClick →
            // handleAutomationReaction → executeHandler → setPopupHtml — the
            // 'after_attack_hit' trigger is data-only with NO auto-trigger lane, and
            // the Psionic Strike chain inlines its own logic without calling this
            // handle()). The uses gate has passed; the spend and the effect
            // (applyTelekineticThrust) are DOWNSTREAM — the popup returns INSTEAD
            // of applying, so "no use spent" is the standard W13=A framing on a
            // DENIED press (PP30 soft-advisory law; PP18: W13=A outranks copy
            // framing). Token 'no_armed_target' REUSED (warMagicSpellHandler:473 /
            // reactionDamageHandler:255 registry twins); why is the
            // hurlThroughHellHandler:86 byte-twin. The bespoke
            // telekinetic_thrust_refused addEntry idiom above is owner-packet
            // EXCLUDED and stays byte-identical — this row uses the fleet W13=A
            // canon (refusalLog.js), the shape psionicStrikeHandler (same family)
            // adopted for its IV-B faces.
            logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_armed_target', why: 'no target selected.' });
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: action.name,
                    automationType: auto.type,
                    description: `${action.name}: No target selected — no use spent.`,
                    automation: auto,
                },
            };
        }
        await setRuntimeValue(playerStats.name, 'telekineticThrustUses', gate.thrustUses - 1, campaignName);

        // Class-D log honesty (#925 canon, #1017): the use row is stamped only
        // once the handler commits — the spend above is the commit. The
        // no-options "ready" face below commits NOTHING (no spend, no effect,
        // no write) and writes no row; the target-less face above already
        // returned with the W13=A refusal row before any spend.
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${action.name} used against ${targetName}`,
        }).catch((e) => { console.error("[telekineticThrustHandler:log-error]", e); });
    }

    const saveDc = buildSaveDc(auto, playerStats);

    if (options.length > 0) {
        return applyTelekineticThrust({
    action,
    playerStats,
    campaignName,
    targetName,
    saveDc,
    saveType: auto.saveType || 'STR',
    characters,
});
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} ready. The next Psionic Strike hit will trigger it.`,
            automation: auto,
        },
    };
}

export async function applyTelekineticThrust({ action, playerStats, campaignName, targetName, saveDc, saveType, characters }) {
    const auto = action.automation;
    const options = auto.options || [];
    const chosenOption = options[0];
    if (!chosenOption) return null;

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
    // condition AUTOMATICALLY SUCCEEDS on effects imposing it, regardless of the
    // source lane. Telekinetic Thrust's option imposes the Prone condition
    // (effect 'prone_and_push'), so a 2024 target immune to Prone automatically
    // succeeds — all-or-nothing per #34(iv) (the whole Thrust effect is
    // suppressed: no save prompt, zero condition writes). The roster rides the
    // threaded `characters` (the press path threads it: CharReactions →
    // executeHandler → handle); the oracle reads the target by name only.
    if (await isConditionImmune2024({ name: targetName }, characters, 'prone')) {
        addEntry(campaignName, {
            type: 'save_result',
            name: action.name,
            characterName: playerStats.name,
            targetName,
            saveDc,
            saveType,
            success: true,
            description: `${targetName} automatically succeeds on the save against ${action.name} (immune to the Prone condition).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[telekineticThrust] Error:", e); });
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

    const { promise } = createSaveListener(campaignName, {
        targetName,
        saveType,
        saveDc,
    });

    await addEntry(campaignName, {
        type: 'roll',
        name: action.name,
        characterName: playerStats.name,
        rollType: 'save-damage',
        targetName,
        saveDc,
        saveType,
        description: `${action.name} — ${targetName} must make a ${saveType} saving throw (DC ${saveDc}).`,
    }).catch((e) => { console.error("[telekineticThrust] Error:", e); });

    const saveResult = await promise;
    const success = saveResult.success;

    await addEntry(campaignName, {
        type: 'roll',
        name: action.name,
        characterName: playerStats.name,
        rollType: 'save-damage',
        targetName,
        saveDc,
        saveType,
        saveResult: success ? 'success' : 'failure',
        total: saveResult.total ?? 0,
        rolls: [saveResult.roll ?? 0],
        bonus: saveResult.saveBonus ?? 0,
        formula: `1d20${saveResult.saveBonus !== 0 ? '+' + saveResult.saveBonus : ''}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[telekineticThrust] Error:", e); });

    if (!success) {
        await applyThrustEffect({ action, playerStats, campaignName, targetName, option: chosenOption, saveDc, saveType });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: buildResultMessage({ targetName, option: chosenOption, saveDc, saveType, success }),
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — use spent upstream + save resolved + effect applied (committed use); charges the reaction
    };
}

async function applyThrustEffect({ action, playerStats, campaignName, targetName, option, saveDc, saveType }) {
    if (!targetName) return;

    const combatContext = await getCombatContext(campaignName);
    if (!combatContext || !combatContext.creatures) return;

    const targetCreature = combatContext.creatures.find(c => c.name === targetName);
    if (!targetCreature) return;

    const proneAlready = targetCreature.conditions?.some(c => c.key === 'prone');
    if (proneAlready) return;

    const conditionDef = { key: 'prone', label: 'Prone' };
    addCondition({ combatSummary: combatContext, creatureName: targetName, conditionDef, dc: saveDc, ability: saveType, getRuntimeValue, setRuntimeValue, campaignName, playerStats });
    storage.set('combatSummary', combatContext, campaignName);

    // No-fallback law (B5-13 / charter Class A — fixpass#1224 face (b)): the
    // `|| 10` tail FABRICATED a 10 ft push distance for a valueless option in
    // the ability_use log. Producer census: the sole producer (2024 Telekinetic
    // Adept L7, classes.json:5634-5639) authors value: 10 — and 10 ft is THAT
    // feature's book distance ("transport it up to 10 feet horizontally"), so
    // the rules fact belongs in the data row, never in a code fallback.
    // Absence is reachable only by a corrupt row → validate-first, refuse to
    // fabricate: the Prone condition above (the mechanical, book-true,
    // distance-independent effect) still applies; the log honestly drops the
    // push claim. Zero fabricated distances in any write.
    const hasPushDistance = Number.isFinite(option.value) && option.value > 0;
    if (!hasPushDistance) {
        console.error(`[telekineticThrustHandler] option "${option.name}" on "${action.name}" authors no valid push distance — refusing to fabricate one:`, option.value);
    }
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: hasPushDistance
            ? `${playerStats.name} knocked ${targetName} Prone and pushed ${option.value} feet away.`
            : `${playerStats.name} knocked ${targetName} Prone.`,
        targetName: targetName,
    }).catch((e) => { console.error("[telekineticThrustHandler:log-error]", e); });
}
