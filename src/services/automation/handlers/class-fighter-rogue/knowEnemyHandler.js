import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { getMonsterData } from '../../../../services/npcs/monsterUtils.js';
import { resolveMonsterIRV } from '../../../../services/npcs/monsterIrvUtils.js';
import { getCombatContext, getTargetFromAttacker } from '../../../../services/rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

async function resolveTargetName(playerStats, campaignName) {
    try {
        const combatContext = await getCombatContext(campaignName);
        if (!combatContext) return null;
        const target = getTargetFromAttacker(combatContext, playerStats.name);
        return target ? target.name : null;
    } catch (error) { console.warn('[knowEnemyHandler] No combat context:', error); return null; }
}

async function resolveTargetIRV(targetName) {
    if (!targetName) return null;
    try {
        const monsterData = await getMonsterData(targetName, null);
        return monsterData ? resolveMonsterIRV(monsterData) : null;
    } catch (error) { console.warn('[knowEnemyHandler] Monster data not found for target:', error); return null; }
}

function buildIravLines(irvInfo) {
    let text = '';
    if (irvInfo.immunities.length > 0) {
        text += `Immunities: ${irvInfo.immunities.join(', ')}\n`;
    }
    if (irvInfo.resistances.length > 0) {
        text += `Resistances: ${irvInfo.resistances.join(', ')}\n`;
    }
    if (irvInfo.vulnerabilities.length > 0) {
        text += `Vulnerabilities: ${irvInfo.vulnerabilities.join(', ')}\n`;
    }
    if (irvInfo.conditionImmunities.length > 0) {
        text += `Condition Immunities: ${irvInfo.conditionImmunities.join(', ')}\n`;
    }
    if (irvInfo.immunities.length === 0 && irvInfo.resistances.length === 0 && irvInfo.vulnerabilities.length === 0 && irvInfo.conditionImmunities.length === 0) {
        text += `No immunities, resistances, vulnerabilities, or condition immunities.\n`;
    }
    return text;
}

function buildUserDescription({ action, auto, targetName, irvInfo, iravLines, usedRelentless, dieValue }) {
    let description = `${action.name}: Expend 1 Superiority Die to discern enemy strengths and weaknesses.\n`;
    if (usedRelentless) {
        description += `Rolled d${dieValue} for ${dieValue} (Relentless).\n`;
    }
    description += `Target: ${targetName || 'None (not in combat)'}.\n`;
    description += `Range: ${auto.range || '30 ft'}.\n\n`;
    description += irvInfo ? iravLines : `No monster data found for target. The target may be a player character or a custom NPC.\n`;
    return description;
}

function buildLogDescription({ playerName, auto, targetName, usedRelentless, dieValue, iravLines }) {
    let logDescription = `Know Your Enemy used by ${playerName}`;
    if (targetName) {
        logDescription += ` against ${targetName}`;
    }
    if (usedRelentless) {
        logDescription += ` (Relentless - free d${dieValue} die)`;
    }
    logDescription += `.\nRange: ${auto.range || '30 ft'}.\n`;
    logDescription += iravLines;
    return logDescription;
}

// CLA-286: round-keyed self-re-arming latch (CLA-109 pattern).
function resolveRelentlessState(playerStats, campaignName) {
    const hasRelentless = (playerStats.automation?.passives ?? []).some(p => p.type === 'passive_rule' && p.effect === 'relentless');
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record.
    const storedRound = getRuntimeValue(playerStats.name, 'relentlessUsedRound', campaignName);
    const currentRound = getCurrentCombatRound(campaignName);
    const relentlessUsed = hasRelentless && storedRound != null && Number(storedRound.round) >= Number(currentRound);
    return { relentlessAvailable: hasRelentless && !relentlessUsed, currentRound };
}

async function spendSuperiorityOrRelentless({ auto, playerStats, campaignName, usesKey, currentUses, relentlessAvailable, currentRound }) {
    if (relentlessAvailable && currentUses <= 0) {
        const superiorityDieSize = evaluateAutoExpression(auto.dieExpression || 'superiority_die', playerStats);
        const relentlessRoll = rollExpression(`1d${superiorityDieSize}`);
        // No-fallback law (B5-13 family / charter Class A — A14 roll-tail residual
        // wave, the A13 combatSuperiorityUtils rollManeuverDie guard (the IDENTICAL
        // `1d<face>` + `|| dieSize` shape) + the A8 rollProtectiveFieldDie guard
        // as template): validate-first on the roll RESULT. The die face is
        // DATA-derived — the 'superiority_die' token resolves a level-table
        // integer, but an authored `auto.dieExpression` can ride a dice-notation
        // string ('2d8' passes evaluateAutoExpression verbatim), a non-integer
        // face, or garbage (returned verbatim after its warn) — and any face
        // that makes `1d<face>` unparseable (the parse contract's integer-sides
        // requirement refuses it) returns null. The old `|| superiorityDieSize`
        // tail FABRICATED the die face as the roll value into the popup and the
        // campaign log ("Rolled dX for X" claiming a roll that never happened).
        // A null/invalid roll is refused LOUDLY here (the error names the face +
        // the roll face) and returns null BEFORE the latch write — the caller's
        // refusal popup is the terminal surface: zero writes, no log row
        // (developer guard: a corrupt roll is not a feature face). The roll IS
        // attempted — its RESULT is what gets refused.
        const rolledTotal = relentlessRoll?.total;
        if (!Number.isFinite(rolledTotal)) {
            console.error('[knowEnemyHandler] relentless die roll returned no valid result — refusing to fabricate a roll value:', superiorityDieSize, relentlessRoll);
            return null;
        }
        // W11(a): canonical { round, activeCreature } record shape.
        await setRuntimeValue(playerStats.name, 'relentlessUsedRound', { round: currentRound, activeCreature: playerStats.name }, campaignName);
        return { dieValue: rolledTotal, usedRelentless: true };
    }
    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);
    return { dieValue: 0, usedRelentless: false };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const usesKey = 'superiorityDice';
    const defaultMax = auto.uses_max || 4;

    const storedUses = getRuntimeValue(playerStats.name, usesKey, campaignName);
    const currentUses = storedUses != null ? Number(storedUses) : defaultMax;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric superiority-dice bucket coerces to NaN
    // through Number(), and `NaN <= 0` is FALSE — the gate below would PASS and
    // spendSuperiorityOrRelentless would write NaN into the runtime store (both
    // the relentless and plain-decrement legs). Refuse loudly naming the defect,
    // ZERO writes. Finite faces untouched — finiteness, not typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error('[knowEnemyHandler] Refusing Superiority Dice spend — stored bucket is not a finite number:', playerStats.name, usesKey, storedUses);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No Superiority Dice remaining. Recharges on a Short or Long Rest.`,
                automation: auto,
            },
        };
    }

    const { relentlessAvailable, currentRound } = resolveRelentlessState(playerStats, campaignName);

    if (currentUses <= 0 && !relentlessAvailable) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No Superiority Dice remaining. Recharges on a Short or Long Rest.`,
                automation: auto,
            },
        };
    }

    const spend = await spendSuperiorityOrRelentless({ auto, playerStats, campaignName, usesKey, currentUses, relentlessAvailable, currentRound });
    // No-fallback law (B5-13 family / charter Class A — A14 roll-tail residual
    // wave): null is the helper's corrupt-roll refusal (it logged the defect
    // loudly) — refuse with the defect-naming popup idiom (the A8
    // protectiveFieldHandler / A13 hurlThroughHell templates) BEFORE the log row
    // and every write. Nothing was spent: the roll precedes the latch write and
    // the relentless leg never decrements the bucket. Explicit face: null is a
    // refusal, never a coercible spend shape (an unchecked `spend.dieValue`
    // would crash the lane instead of refusing it).
    if (spend == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — its Relentless die roll could not be resolved. Nothing was spent.`,
                automation: auto,
            },
        };
    }
    const dieValue = spend.dieValue;
    const usedRelentless = spend.usedRelentless;

    // Get target from combat context
    const targetName = await resolveTargetName(playerStats, campaignName);

    // Look up monster data for target
    const irvInfo = await resolveTargetIRV(targetName);
    const iravLines = irvInfo ? buildIravLines(irvInfo) : '';

    const description = buildUserDescription({ action, auto, targetName, irvInfo, iravLines, usedRelentless, dieValue });
    const logDescription = buildLogDescription({ playerName: playerStats.name, auto, targetName, usedRelentless, dieValue, iravLines });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: logDescription,
    }).catch((e) => { console.error("[knowEnemyHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
            automation: auto,
        },
    };
}
