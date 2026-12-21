import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from '../buffs/tempHpService.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { resolveAppliedDamage } from '../../../../hooks/combat/handlers/damageHandlerUtils.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import { loadManeuvers } from '../../../ui/dataLoader.js';
import { computeSuperiorityDiceMax } from '../../../rules/trackedResources.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

export function applyConditionToTarget({ targetName, conditionKey, campaignName, combatSummary, saveDc, saveType, playerStats }) {
    if (!combatSummary) {
        console.error(`[combatSuperiority] Failed to get combatSummary for applying ${conditionKey} to ${targetName}`);
        return;
    }
    const conditionDef = { key: conditionKey, label: conditionKey.charAt(0).toUpperCase() + conditionKey.slice(1) };
    addCondition({ combatSummary, creatureName: targetName, conditionDef, dc: saveDc, ability: saveType, getRuntimeValue, setRuntimeValue, campaignName, playerStats });
}

export function hasRelentless(playerStats) {
    return (playerStats.automation?.passives || []).some(p => p.type === 'passive_rule' && p.effect === 'relentless');
}

export function getRelentlessUsedRound(playerStats, campaignName) {
    return getRuntimeValue(playerStats.name, 'relentlessUsedRound', campaignName);
}

export function setRelentlessUsed(playerStats, campaignName, currentRound) {
    const round = currentRound ?? getCurrentCombatRound(campaignName);
    // W11(a): canonical { round, activeCreature } record shape.
    setRuntimeValue(playerStats.name, 'relentlessUsedRound', { round, activeCreature: playerStats.name }, campaignName);
}

export function getKnownManeuvers(playerStats, campaignName) {
    const stored = getRuntimeValue(playerStats.name, 'BattleMasterManeuvers_selection', campaignName);
    return Array.isArray(stored) ? stored : [];
}

// FS-010: when the runtime key is null (fresh mount or post-rest re-arm),
// derive the character's ACTUAL max — Battle Master level table or 1 for a
// pure Superior Technique fighter — never a flat 4 (a style-only fighter could
// otherwise fuel 4 maneuvers per short rest).
export function getMaxSuperiorityDice(playerStats) {
    const trackedMax = playerStats?._trackedResources?.superiorityDice?.max;
    if (trackedMax != null) return Number(trackedMax);
    return computeSuperiorityDiceMax(playerStats);
}

export function getSuperiorityDice(playerStats, campaignName) {
    const usesKey = 'superiorityDice';
    const stored = getRuntimeValue(playerStats.name, usesKey, campaignName);
    if (stored != null) return Number(stored);
    return getMaxSuperiorityDice(playerStats);
}

export function computeMaxOptions(playerStats, auto) {
    const base = auto.maxOptions || 3;
    const scaling = auto.maxOptionsScaling || {};
    let total = base;
    const level = playerStats.level || 0;
    const sortedLevels = Object.keys(scaling)
        .map(Number)
        .filter(l => !isNaN(l))
        .sort((a, b) => a - b);
    for (const scaleLevel of sortedLevels) {
        if (level >= scaleLevel) {
            total += scaling[scaleLevel];
        }
    }
    return total;
}

export function rollManeuverDie(maneuver, playerStats, campaignName, featureDieExpression) {
    const relentless = hasRelentless(playerStats);
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record.
    const storedRound = getRelentlessUsedRound(playerStats, campaignName);
    const currentRound = getCurrentCombatRound(campaignName);
    // CLA-286: round-keyed self-re-arming latch (CLA-109 pattern) — free use
    // once per round; re-arms automatically when the round advances.
    const relentlessUsed = relentless && storedRound != null && Number(storedRound.round) >= Number(currentRound);

    let dieValue;
    let dieDescription;
    let expendedDie = true;

    // FS-010: honor a concrete numeric die face supplied by the feature that
    // armed the roll (Superior Technique style grants '6'); the Battle Master
    // 'superiority_die' token stays level-table-driven.
    const explicitFace = Number(featureDieExpression);
    const superiorityDieSize = (Number.isFinite(explicitFace) && explicitFace > 0)
        ? explicitFace
        : evaluateAutoExpression(maneuver.dieExpression || 'superiority_die', playerStats);

    if (relentless && !relentlessUsed) {
        // CLA-286: canonical Relentless rolls a fixed d8, not the superiority die size.
        // B7 dead-code deletion: the formula is the constant literal '1d8' — always
        // parseable, so rollExpression can never return null here and the old
        // `|| 8` fabrication tail was unreachable. No fallback (A13's guard applies
        // to the DATA-derived face in the else branch only).
        const relentlessRoll = rollExpression('1d8');
        dieValue = relentlessRoll.total;
        dieDescription = `Rolled d8 for ${dieValue} (Relentless).`;
        setRelentlessUsed(playerStats, campaignName, currentRound);
        expendedDie = false;
    } else {
        const dieRoll = rollExpression(`1d${superiorityDieSize}`);
        // No-fallback law (B5-13 family / charter Class A — A13 roll-tail wave,
        // the A8 rollProtectiveFieldDie / rollPsionicDamage guards as template):
        // validate-first on the roll RESULT. The die face is DATA-derived — the
        // explicit-face gate above admits ANY finite positive number (a
        // NON-INTEGER face like 6.5 passes it), and the token path can hand back
        // a corrupt string (evaluateAutoExpression returns an unparseable
        // expression verbatim after its warn) — and any face that makes
        // `1d<face>` unparseable (the parse contract's integer-sides requirement
        // refuses it) returns null. The old `|| superiorityDieSize` tail
        // FABRICATED the die size as the roll value into the damage bonus, the
        // caller's spend, and every log row. A null/invalid roll is refused
        // LOUDLY (the error names the face + the roll face) — the lane family's
        // established DATA-DEFECT idiom (naturesSanctuaryHandler
        // sanctuaryDurationToExpiry and the duration throw family):
        // console.error + throw, resolved BEFORE any state write. Every caller
        // rolls BEFORE its spend leg, so the throw refuses the maneuver with
        // zero writes; CharSheet.handlers.js's own try/catch converts it to
        // that lane's null refusal signal.
        const rolledValue = dieRoll?.total;
        if (!Number.isFinite(rolledValue)) {
            console.error('[combatSuperiorityUtils] superiority die roll returned no valid result — refusing to fabricate a roll value:', superiorityDieSize, dieRoll);
            throw new Error(`combatSuperiorityUtils: superiority die roll returned no valid result for die face ${superiorityDieSize} — refusing to substitute the die size for the roll`);
        }
        dieValue = rolledValue;
        dieDescription = `Rolled d${superiorityDieSize} for ${dieValue}.`;
    }

    return { dieValue, dieDescription, expendedDie, relentlessUsed, superiorityDieSize };
}

export async function findManeuver(maneuverName, rules) {
    const allManeuvers = await loadManeuvers(rules || '2024');
    return allManeuvers.find(m => m.name === maneuverName) || null;
}

export function checkSuperiorityDice(playerStats, campaignName) {
    const superiorityDice = getSuperiorityDice(playerStats, campaignName);
    const relentless = hasRelentless(playerStats);
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record.
    const storedRound = getRelentlessUsedRound(playerStats, campaignName);
    const currentRound = getCurrentCombatRound(campaignName);
    // CLA-286: mirror the self-re-arming latch used by rollManeuverDie.
    const relentlessUsed = relentless && storedRound != null && Number(storedRound.round) >= Number(currentRound);
    const hasDiceRemaining = superiorityDice > 0 || (relentless && !relentlessUsed);
    return { superiorityDice, relentless, relentlessUsed, hasDiceRemaining };
}

export async function expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice) {
    if (expendedDie) {
        await setRuntimeValue(playerStats.name, 'superiorityDice', superiorityDice - 1, campaignName);
    }
}

export function buildManeuverNotFoundPopup(actionName, maneuverName) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: actionName,
            description: `Maneuver "${maneuverName}" not found.`,
        },
    };
}

export function buildNoDiceRemainingPopup(maneuverName) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuverName,
            description: `${maneuverName}: No Superiority Dice remaining. Recharges on a Short or Long Rest.`,
        },
    };
}

export async function processManeuverSaveResult({ maneuver, targetName, saveDc, success, playerStats, campaignName }) {
    let description = '';
    if (!success) {
        if (maneuver.effect === 'frightened') {
            description += ` ${targetName} is Frightened until the end of your next turn.`;
            const cs = await getCombatContext(campaignName);
            applyConditionToTarget({ targetName, conditionKey: 'frightened', campaignName, combatSummary: cs, saveDc, saveType: maneuver.saveType, playerStats });
            await addExpiration({ attackerName: playerStats.name, targetName, effects: [
                { type: 'condition', condition: 'frightened' },
            ], campaignName, rounds: 2 });
        } else if (maneuver.effect === 'disarm') {
            description += ` ${targetName} dropped the object it was holding.`;
        } else if (maneuver.effect === 'push') {
            const pushDistance = maneuver.value || 15;
            description += ` ${targetName} was pushed ${pushDistance} feet away.`;
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: maneuver.name,
                description: `${playerStats.name} pushed ${targetName} ${pushDistance} feet away.`,
                targetName: targetName,
            }).catch((e) => { console.error("[combatSuperiorityUtils:log-error]", e); });
        } else if (maneuver.effect === 'goad') {
            description += ` ${targetName} has Disadvantage on attacks against targets other than you.`;
            const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
            const newEffect = {
                target: targetName,
                source: playerStats.name,
                effect: 'taunting_step',
                duration: 'until_end_of_user_next_turn',
            };
            const updatedEffects = [...storedEffects, newEffect];
            writeTargetEffectsBucket(updatedEffects, campaignName);
        } else if (maneuver.effect === 'prone') {
            description += ` ${targetName} fell Prone.`;
            const cs = await getCombatContext(campaignName);
            applyConditionToTarget({ targetName, conditionKey: 'prone', campaignName, combatSummary: cs, saveDc, saveType: maneuver.saveType, playerStats });
        } else if (maneuver.conditionInflicted) {
            description += ` ${targetName} gained the ${maneuver.conditionInflicted} condition.`;
        } else {
            description += ` The effect was applied to ${targetName}.`;
        }
    }
    return description;
}

export function buildManeuverSaveDescription(maneuver, saveDc) {
    let description = ` Target must make a ${maneuver.saveType} save DC ${saveDc}`;
    if (maneuver.conditionInflicted) {
        description += ` or gain ${maneuver.conditionInflicted} condition`;
    } else if (maneuver.effect === 'disarm') {
        description += ` or drop one object it's holding`;
    } else if (maneuver.effect === 'push') {
        description += ` or be pushed ${maneuver.value || 15} feet away (no lingering effect)`;
    } else if (maneuver.effect === 'goad') {
        description += ` or have Disadvantage on attacks against targets other than you`;
    } else {
        description += ` or suffer the effect`;
    }
    description += '.';
    return description;
}

export { filterMeleeAttacks } from '../../../combat/filterMeleeAttacks.js';

export async function executeBaitAndSwitchChoice(action, playerStats, campaignName, chosenName) {
    if (!chosenName || !playerStats || !campaignName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Bait and Switch',
                description: 'No target selected for Bait and Switch AC bonus.',
            },
        };
    }

    const dieValue = action.dieValue;
    const maneuverName = action.maneuverName || 'Bait and Switch';

    await setRuntimeValue(chosenName, 'baitAndSwitchActive', true, campaignName);
    await setRuntimeValue(chosenName, 'baitAndSwitchBonus', dieValue, campaignName);
    await setRuntimeValue(chosenName, 'baitAndSwitchSource', maneuverName, campaignName);
    await addExpiration({ attackerName: playerStats.name, targetName: chosenName, effects: [
        { type: 'bait_and_switch_clear' }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });

    const description = `${maneuverName}: ${chosenName} gains +${dieValue} AC until the start of ${playerStats.name}'s next turn.`;

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuverName,
        description,
    };

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuverName,
            description,
        },
        logEntries: [logEntry],
    };
}

export async function executeCommanderStrikeChoice(action, playerStats, campaignName, chosenName) {
    if (!chosenName || !playerStats || !campaignName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: "Commander's Strike",
                description: 'No target selected for Commander\'s Strike damage bonus.',
            },
        };
    }

    const dieValue = action.dieValue;
    const maneuverName = action.maneuverName || "Commander's Strike";

    await setRuntimeValue(chosenName, 'commanderStrikeActive', true, campaignName);
    await setRuntimeValue(chosenName, 'commanderStrikeBonus', dieValue, campaignName);
    await setRuntimeValue(chosenName, 'commanderStrikeSource', maneuverName, campaignName);

    const description = `${maneuverName}: ${chosenName} will add ${dieValue} to their next attack's damage roll.`;

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuverName,
        description,
    };

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuverName,
            description,
        },
        logEntries: [logEntry],
    };
}

// MN-003 miss-persistence hygiene: a commanderStrikeBonus armed on an ally
// that never landed a hit by the END of that ally's own turn lapses — mirrors
// the applyOutgoingTurnEndPasses cleanup family (stinking cloud / sleep shapes),
// called from navigationHandlers.handleNextCreature + the sseHandlers echo
// (skipSync there — server already holds the clear). Idempotent: only writes
// when an armed bonus is actually present.
export async function applyCommanderStrikeTurnEnd(campaignName, outgoingName, skipSync = false) {
    if (!outgoingName) return;
    const bonus = Number(getRuntimeValue(outgoingName, 'commanderStrikeBonus', campaignName) ?? 0);
    if (!(bonus > 0)) return;
    await setRuntimeValue(outgoingName, 'commanderStrikeBonus', null, campaignName, skipSync);
    await setRuntimeValue(outgoingName, 'commanderStrikeActive', null, campaignName, skipSync);
    await setRuntimeValue(outgoingName, 'commanderStrikeSource', null, campaignName, skipSync);
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'commanders_strike_lapsed',
        characterName: outgoingName,
        description: `Commander's Strike bonus lapsed: ${outgoingName} ended their turn without a hit. The ${bonus} Superiority Die bonus is spent.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[commanderStrikeTurnEnd] Error:', e); });
}

export async function executeRallyChoice({ action, playerStats, campaignName, chosenName, totalHp, extraHp: _extraHp, description }) {
    if (!chosenName || !playerStats || !campaignName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Rally',
                description: 'No target selected for Rally.',
            },
        };
    }

    const dieValue = action.dieValue;
    const maneuverName = action.maneuverName || 'Rally';

    setTempHp(chosenName, totalHp, campaignName);

    await addExpiration({ attackerName: playerStats.name, targetName: chosenName, effects: [
        { type: 'rally_clear' }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });

    // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY, digest
    // #7): temp HP is neither the heal hp_change family nor a bare ability_use —
    // the grant rides temp_hp with the family's canonical stamps
    // (targetName/amount/sourceName/description); the die face stays as the
    // row's event detail.
    const logEntry = {
        type: 'temp_hp',
        targetName: chosenName,
        amount: totalHp,
        sourceName: maneuverName,
        description: `${maneuverName}: ${chosenName} gains ${totalHp} temporary hit points.`,
        d10Roll: dieValue,
    };

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuverName,
            description,
        },
        logEntries: [logEntry],
    };
}

export async function executeSweepingAttack(action, playerStats, campaignName, secondaryTargetName) {
    const pendingData = getRuntimeValue(playerStats.name, 'pendingSweepingAttack', campaignName);

    if (!pendingData) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Sweeping Attack',
                description: 'No pending data. Use from an attack rider.',
            },
        };
    }

    // MN-018: consume the pending payload up-front — a chooser confirm is one-shot.
    await setRuntimeValue(playerStats.name, 'pendingSweepingAttack', null, campaignName);

    const rawSecondary = Array.isArray(pendingData.secondaryTargets) ? pendingData.secondaryTargets : [];
    const secondaryTarget = rawSecondary.find(t => t && t.name === secondaryTargetName);
    if (!secondaryTarget) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Sweeping Attack',
                description: `${secondaryTargetName} is not a valid secondary target.`,
            },
        };
    }

    const dieValue = pendingData.dieValue;
    const targetName = pendingData.primaryTarget || pendingData.targetName;
    const originalLabel = targetName || 'the original target';
    const damageType = pendingData.damageType || (console.error('[MN-018] Sweeping Attack: original attack damageType missing'), 'Slashing');
    const maneuverName = action.maneuverName || 'Sweeping Attack';

    // MN-018: reuse the ORIGINAL attack roll vs the SECOND creature's AC.
    const attackTotal = Number(pendingData.originalTotal)
        || ((Number(pendingData.originalD20Roll) || 0) + (Number(pendingData.attackBonus) || 0));
    const secondAc = Number(secondaryTarget.ac ?? secondaryTarget.armor_class ?? 10);

    // MN-018: 5 ft of the original target gate (gridless resolves LENIENT per §7 —
    // the gate is genuinely consulted the moment a positioned map exists).
    const inRange = await isWithinRange(targetName, secondaryTargetName, 5);

    let description;

    if (!inRange) {
        description = `${secondaryTargetName} is not within 5 feet of ${originalLabel} — no creature is swept.`;
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuverName,
            description: `${maneuverName}: ${secondaryTargetName} is not within 5 feet of ${originalLabel} — no damage.`,
        }).catch((e) => { console.error('[MN-018:log-error]', e); });
    } else if (attackTotal >= secondAc) {
        description = (await sweepSecondTarget({ playerStats, campaignName, secondaryTargetName, targetName, dieValue, damageType, attackTotal, secondAc, maneuverName })).description;
    } else {
        description = `Original attack roll ${attackTotal} vs AC ${secondAc} — misses ${secondaryTargetName}. No damage.`;
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuverName,
            description: `${maneuverName}: original attack roll ${attackTotal} vs AC ${secondAc} misses ${secondaryTargetName} — no damage.`,
        }).catch((e) => { console.error('[MN-018:log-error]', e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Sweeping Attack',
            description,
        },
        logEntries: [],
    };
}

// MN-018: original attack roll hits the second creature — apply damage,
// track the secondary_damage targetEffect, and log the hit.
async function sweepSecondTarget({ playerStats, campaignName, secondaryTargetName, targetName, dieValue, damageType, attackTotal, secondAc, maneuverName }) {
    const cs = await getCombatContext(campaignName);
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    const applyResult = await applyDamageToTarget(cs, secondaryTargetName, dieValue, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerStats.name });
    // fixpass#660 (??-raw face — the #628/#646/#652 family law): the old
    // `applyResult?.finalDamage ?? dieValue` claimed the RAW superiority die on
    // an engine REFUSAL (null applyResult) or an INTERCEPTED row (finalDamage
    // absent — damageDealt carries the applied amount), fabricating the
    // 'takes N damage' popup + log claim and stamping a secondary_damage te row
    // with the fabricated value. Honest read: resolveAppliedDamage — null on
    // refusal (loud engine contract), damageDealt on intercept, the applied
    // number otherwise; the te row and the damage claim gate on != null so a
    // refusal claims NO damage (the engine's own refusal row carries the fact).
    const actualDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);

    if (actualDamage != null) {
        const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        storedEffects.push({
            target: secondaryTargetName,
            source: 'Sweeping Attack',
            option: 'Sweeping Attack',
            effect: 'secondary_damage',
            value: actualDamage,
            damageType: damageType,
            duration: 'instant',
            saveType: null,
            saveDc: null,
            saveAbility: null,
        });
        writeTargetEffectsBucket(storedEffects, campaignName);
    }

    const description = actualDamage != null
        ? `Original attack roll ${attackTotal} vs AC ${secondAc} hits ${secondaryTargetName}, which takes ${actualDamage} ${damageType} damage (same type as the original attack).`
        : `Original attack roll ${attackTotal} vs AC ${secondAc} hits ${secondaryTargetName} — no damage applied.`;
    const logClaim = actualDamage != null
        ? `${actualDamage} ${damageType} damage (same type as the attack on ${targetName || 'the original target'})`
        : 'no damage applied';
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuverName,
        description: `${maneuverName}: original attack roll ${attackTotal} vs AC ${secondAc} hits ${secondaryTargetName} — ${logClaim}.`,
    }).catch((e) => { console.error('[MN-018:log-error]', e); });

    return { description, actualDamage };
}
