import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { buildSaveDc, createSaveListener } from '../../../automation/common/savePrompt.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { resolveAppliedDamage } from '../../../../hooks/combat/handlers/damageHandlerUtils.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const QUIVERING_PALM_EFFECT = 'quivering_palm';

function lastAttackRefusal({ action, auto, playerName, campaignName, lastAttack, targetName }) {
    if (lastAttack?.attackerName !== playerName) {
        return refusal({
        action,
        auto,
        playerName,
        campaignName,
        logDescription: `${action.name} — Last attack was not made by ${playerName}.`,
        popupDescription: `${action.name} — Last attack was not made by you.`,
    });
    }
    if (lastAttack?.attackName !== 'Unarmed Strike') {
        return refusal({
        action,
        auto,
        playerName,
        campaignName,
        logDescription: `${action.name} — Last attack was not an Unarmed Strike.`,
    });
    }
    if (!didLastAttackHit(lastAttack)) {
        return refusal({
        action,
        auto,
        playerName,
        campaignName,
        logDescription: `${action.name} — Last Unarmed Strike did not hit.`,
    });
    }
    if (!targetName) {
        return refusal({
        action,
        auto,
        playerName,
        campaignName,
        logDescription: `${action.name} — No target selected.`,
    });
    }
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const cs = await getCombatContext(campaignName);
    const target = cs ? getTargetFromAttacker(cs, playerName) : null;
    const targetName = target?.name || null;

    const existingTarget = getRuntimeValue('campaign', QUIVERING_PALM_EFFECT);

    if (existingTarget) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${action.name} — Vibrations already active against ${existingTarget}. Use again to release or trigger shockwave.`,
        }).catch((e) => { console.error("[quiveringPalmHandler:log-error]", e); });

        return {
            type: 'modal',
            modalName: 'quiveringPalm',
            payload: {
                action,
                playerStats,
                campaignName,
                targetName: existingTarget,
                isRelease: false,
            },
        };
    }

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const refusalResult = lastAttackRefusal({ action, auto, playerName, campaignName, lastAttack, targetName });
    if (refusalResult) return refusalResult;

    const cost = auto.cost?.amount || 3;
    const resource = auto.cost?.resource || 'kiPoints';
    const resourceLabel = resource === 'focusPoints' ? 'Focus Points' : 'Ki Points';
    const maxResource = monkFocusPointMax(playerStats);
    const currentResource = Number(getRuntimeValue(playerName, resource, campaignName) ?? maxResource);

    // Validate-first guard (fixpass⚠#480 twin-family census — CLASS C extension
    // of the healingHandler gateMonkHealCommit spend-chokepoint finiteness idiom,
    // the reactionDamageHandler consumeResourceCost / elementalBurstHandler #360
    // twin shape): a corrupt focus face reaches here non-finite — the stored
    // bucket via Number() (NaN) or a corrupt-TRUTHY class face via
    // monkFocusPointMax's `||` ladder ('abc' → NaN) — and `NaN < cost` is FALSE:
    // the insufficient gate FAILS OPEN and the spend below would write NaN−cost
    // into the resource bucket. Refuse loudly naming the defect, ZERO writes —
    // NOT via the refusal() helper below: a corrupt store is NOT an exhaustion
    // face (family law PP143), so no "Not enough" refusal-log row rides this path.
    // Finiteness, not typeof.
    if (!Number.isFinite(currentResource)) {
        console.error('[quiveringPalmHandler] Refusing Quivering Palm — resolved ' + resource + ' is not a finite number:', playerName, currentResource);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} could not be used — its ${resourceLabel.toLowerCase()} counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

    if (currentResource < cost) {
        return refusal({
        action,
        auto,
        playerName,
        campaignName,
        logDescription: `${action.name} — Not enough ${resourceLabel}. ${currentResource}/${cost} required.`,
        popupDescription: `Not enough ${resourceLabel}. ${currentResource}/${cost} required.`,
    });
    }

    await setRuntimeValue(playerName, resource, currentResource - cost, campaignName);
    await setRuntimeValue('campaign', QUIVERING_PALM_EFFECT, targetName, campaignName);

    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const newEffect = {
        target: targetName,
        source: action.name,
        option: 'Quivering Palm',
        effect: 'quivering_palm',
        value: null,
        duration: 'until_end',
        noOpportunityAttacks: false,
        saveType: null,
        condition: null,
    };
    const updatedEffects = [...storedEffects, newEffect];
    await writeTargetEffectsBucket(updatedEffects, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} set lethal vibrations in ${targetName}'s body. Use the feature again to release the vibrations or trigger a shockwave.`,
    }).catch((e) => { console.error("[quiveringPalmHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `Quivering Palm set on ${targetName}. Use the feature again to release the vibrations or trigger a shockwave.`,
            automation: auto,
        },
    };
}

function refusal({ action, auto, playerName, campaignName, logDescription, popupDescription }) {
    const popup = popupDescription ?? logDescription;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: logDescription,
    }).catch((e) => { console.error("[quiveringPalmHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: popup,
            automation: auto,
        },
    };
}

function didLastAttackHit(lastAttack) {
    // fixpass⚠#304 (PP39 tri-state + PP48 legal-0): the numeric disjunct's
    // `targetAc || 10` FABRICATED an AC of 10 — not a rules default for any
    // creature — and a legal targetAc: 0 fell through to 10. An unknown AC (or a
    // missing total) makes the disjunct null, and the caller's truthy gate
    // (`!didLastAttackHit` → refusal) then refuses an UNCONFIRMED hit instead of
    // fabricating one — useCombatSuperiorityModal.js:101 guards both legs of this
    // record shape the same way.
    const targetAc = lastAttack?.targetAc;
    const numericHit = targetAc != null && lastAttack?.total != null ? lastAttack.total >= targetAc : null;
    return lastAttack?.saveResult === 'success' || lastAttack?.hit === true || numericHit;
}

function monkFocusPointMax(playerStats) {
    return playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.focus_points || 0;
}

export async function applyShockwave(action, playerStats, campaignName, targetName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    await setRuntimeValue('campaign', QUIVERING_PALM_EFFECT, null, campaignName);
    await cleanupQuiveringPalmEffect(campaignName, targetName);

    const damageExpression = auto.damageExpression || '10d12';
    const damageType = auto.damageType || 'Force';
    const saveDc = buildSaveDc(auto, playerStats);
    const saveType = 'CON';

    addEntry(campaignName, {
        type: 'roll',
        name: action.name,
        characterName: playerName,
        rollType: 'save-damage',
        targetName,
        saveDc,
        saveType,
        description: `${action.name} — ${targetName} must make a ${saveType} saving throw (DC ${saveDc}) or take ${damageExpression} ${damageType} damage.`,
    }).catch((e) => { console.error('[quiveringPalm] Error:', e); });

    const { promise } = createSaveListener(campaignName, {
        targetName,
        saveType,
        saveDc,
        actionName: action.name,
        attackerName: playerName,
    });

    const saveResult = await promise;
    const success = saveResult.success;

    const damageRoll = rollExpression(damageExpression);
    const rawDamage = damageRoll?.total || 0;
    const finalDamage = success ? Math.floor(rawDamage / 2) : rawDamage;

    // fixpass#630 (census :1163, subsumes the :593 quiveringPalm line): the
    // damage application is awaited so the result log below lands AFTER the
    // engine's hp_change row (deterministic log order) and the
    // resistance-adjust detector in applyShockwaveDamage is reachable.
    await applyShockwaveDamage(campaignName, playerName, targetName, finalDamage, damageType);

    addEntry(campaignName, buildShockwaveResultLog(action, {
        playerName, targetName, saveDc, saveType, success, saveResult, damageRoll, rawDamage, finalDamage, damageType, damageExpression,
    })).catch((e) => { console.error('[quiveringPalm] Error:', e); });

    const diceDisplay = damageRoll?.rolls?.length > 0 ? ` (${damageRoll.rolls.join(', ')})` : '';

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${targetName} rolled a ${saveType} save (DC ${saveDc}): <strong>${success ? 'Success' : 'Failure'}</strong>.<br/>${damageExpression}: ${rawDamage}${diceDisplay}<br/>${success ? 'Half damage' : 'Full damage'}: <strong>${finalDamage}</strong> ${damageType} damage.`,
            automation: auto,
            success,
            saveType,
            saveDc,
            rawDamage,
            finalDamage,
            damageExpression,
            damageType,
            diceDisplay,
            saveRoll: saveResult.roll ?? 0,
            saveBonus: saveResult.saveBonus ?? 0,
        },
    };
}

async function applyShockwaveDamage(campaignName, playerName, targetName, finalDamage, damageType) {
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    const cs = getCombatSummary(campaignName);
    if (!cs) return;
    // fixpass#630 (census :1163 / :593 line): ASYNC engine (applyDamage.js:1286) —
    // un-awaited, the detector below read a Promise (always undefined) and any
    // rejection became unhandled. Awaited, the detector is live.
    // fixpass#660 (??-raw face — the #628/#646/#652 family law): the old
    // `applyResult?.finalDamage ?? finalDamage` fabricated a "processed,
    // unadjusted" verdict on an engine REFUSAL (null — the detector went silent
    // where the fleet contract demands the loud refusal error) and fell an
    // INTERCEPTED row (finalDamage absent — damageDealt carries the applied
    // amount) through to the RAW input, blind to any resistance adjustment the
    // intercept frame had already applied. Honest read: resolveAppliedDamage —
    // null on refusal (loud engine contract; the detector stays silent because
    // nothing was adjusted), damageDealt on intercept, the applied number
    // otherwise; the detector reports only a REAL processed adjustment.
    const applyResult = await applyDamageToTarget(cs, targetName, finalDamage, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
    const appliedDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);
    if (appliedDamage != null && appliedDamage !== finalDamage) {
        console.error(`[quiveringPalm] Damage adjusted by resistances: ${finalDamage} → ${appliedDamage}`);
    }
}

function buildShockwaveResultLog(action, { playerName, targetName, saveDc, saveType, success, saveResult, damageRoll, rawDamage, finalDamage, damageType, damageExpression }) {
    return {
        type: 'roll',
        name: action.name,
        characterName: playerName,
        rollType: 'save-damage',
        targetName,
        saveDc,
        saveType,
        saveResult: success ? 'success' : 'failure',
        saveRoll: saveResult.roll ?? 0,
        saveBonus: saveResult.saveBonus ?? 0,
        saveFormula: `1d20${saveResult.saveBonus !== 0 ? '+' + saveResult.saveBonus : ''}`,
        formula: damageExpression,
        rolls: damageRoll?.rolls || [],
        total: rawDamage,
        modifier: damageRoll?.modifier || 0,
        damageType,
        finalDamage,
        description: `${action.name} — ${targetName} ${success ? 'succeeded' : 'failed'} the ${saveType} save (DC ${saveDc}). ${success ? 'Half damage' : 'Full damage'}: **${finalDamage}** ${damageType} damage.`,
        timestamp: Date.now(),
    };
}

export async function applyRelease(action, playerStats, campaignName, targetName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    await setRuntimeValue('campaign', QUIVERING_PALM_EFFECT, null, campaignName);
    await cleanupQuiveringPalmEffect(campaignName, targetName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} released the vibrations harmlessly against ${targetName}.`,
    }).catch((e) => { console.error("[quiveringPalmHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `Vibrations released harmlessly against ${targetName}.`,
            automation: auto,
            isRelease: true,
        },
    };
}

async function cleanupQuiveringPalmEffect(campaignName, targetName) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const updatedEffects = storedEffects.filter(e => !(e.effect === QUIVERING_PALM_EFFECT && e.target === targetName));
    await writeTargetEffectsBucket(updatedEffects, campaignName);
}
