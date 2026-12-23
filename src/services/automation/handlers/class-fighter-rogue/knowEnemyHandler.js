import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { getMonsterData } from '../../../../services/npcs/monsterUtils.js';
import { resolveMonsterIRV } from '../../../../services/npcs/monsterIrvUtils.js';
import { getCombatContext, getTargetFromAttacker } from '../../../../services/rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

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

function buildUserDescription({ action, auto, targetName, irvInfo, iravLines, usedRelentless, dieSize, dieValue }) {
    let description = `${action.name}: Expend 1 Superiority Die to discern enemy strengths and weaknesses.\n`;
    if (usedRelentless) {
        // #29: die-size slot = the actual die (dieSize), value slot = the roll.
        description += `Rolled d${dieSize} for ${dieValue} (Relentless).\n`;
    }
    description += `Target: ${targetName || 'None (not in combat)'}.\n`;
    description += `Range: ${auto.range || '30 ft'}.\n\n`;
    description += irvInfo ? iravLines : `No monster data found for target. The target may be a player character or a custom NPC.\n`;
    return description;
}

function buildLogDescription({ playerName, auto, targetName, usedRelentless, dieSize, iravLines }) {
    let logDescription = `Know Your Enemy used by ${playerName}`;
    if (targetName) {
        logDescription += ` against ${targetName}`;
    }
    if (usedRelentless) {
        // #29: same die-size law as the popup copy — the actual die, never the roll.
        logDescription += ` (Relentless - free d${dieSize} die)`;
    }
    logDescription += `.\nRange: ${auto.range || '30 ft'}.\n`;
    logDescription += iravLines;
    return logDescription;
}

// CLA-286: round-keyed self-re-arming latch (CLA-109 pattern).
// S261 ruleset split: the latch is the 2024 free-d8 face ONLY. A 5e Battle
// Master's Relentless is the 2014 initiative-time pool regain (2014 PHB: "When
// you roll initiative and have no superiority dice remaining, you regain one
// superiority die" — useInitiativeEffects regainRelentlessDie), never a free
// roll at press: a 5e character at 0 dice hits the exhaustion gate below and
// is REFUSED (no free-d8 rescue, no latch stamp). rules:'5e' never rides the
// latch; every other ruleset value (the app-wide `rules || '2024'` default
// included) does — the combatSuperiorityUtils rollManeuverDie/checkSuperiorityDice
// mirror.
function resolveRelentlessState(playerStats, campaignName) {
    const hasRelentless = (playerStats.automation?.passives ?? []).some(p => p.type === 'passive_rule' && p.effect === 'relentless');
    const latchFace = hasRelentless && playerStats.rules !== '5e';
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record.
    const storedRound = getRuntimeValue(playerStats.name, 'relentlessUsedRound', campaignName);
    const currentRound = getCurrentCombatRound(campaignName);
    const relentlessUsed = latchFace && storedRound != null && Number(storedRound.round) >= Number(currentRound);
    return { relentlessAvailable: latchFace && !relentlessUsed, currentRound };
}

async function spendSuperiorityOrRelentless({ playerStats, campaignName, usesKey, currentUses, relentlessAvailable, currentRound }) {
    if (relentlessAvailable && currentUses <= 0) {
        // S272 (CLA-286 family alignment): the 2024 free face rolls the BOOK's
        // constant d8 — "Once per turn, when you use a maneuver, you can roll
        // 1d8 and use the number rolled instead of expending a Superiority Die"
        // (2024/classes.json Battle Master lv15 row; book mirrors verbatim) —
        // NOT the superiority-die pool size (d10 at lv10 / d12 at lv18: a lv15+
        // character's pool die would have rolled d10/d12 here, diverging from
        // the book). The canonical CLA-286 face (combatSuperiorityUtils
        // rollManeuverDie) already rolls the constant '1d8'; this free leg was
        // the divergent twin. B7 dead-code deletion (the canonical's precedent):
        // the formula is the constant literal '1d8' — diceRoller's parse
        // contract always resolves it ({count:1, sides:8}; the d0/junk null
        // class is unreachable), so rollExpression can never return null here
        // and the validate-first guard + null-refusal leg are dead on this face
        // (the A13/A14 guard law applies to DATA-derived faces only — and this
        // handler's PAID leg rolls no die at all: Know Your Enemy expends the
        // die, it never adds its value).
        const relentlessRoll = rollExpression('1d8');
        // W11(a): canonical { round, activeCreature } record shape.
        await setRuntimeValue(playerStats.name, 'relentlessUsedRound', { round: currentRound, activeCreature: playerStats.name }, campaignName);
        // #29 (owner ruling 2026-12-20 W-LOGFAMILY): the die SIZE rides out with
        // the roll — the copy sites' die-size slot is the actual die (here the
        // constant d8 face), the value slot the roll (the pre-fix bytes put the
        // roll value in BOTH slots: a d4 roll of 3 rendered "Rolled d3 for 3").
        return { dieValue: relentlessRoll.total, usedRelentless: true, dieSize: 8 };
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
    // run2#1831 precedent — SINGLE-operand form per the SESSION 29 wave-77
    // absent-stored ruling, digest #25 residual): a non-numeric stored bucket
    // coerces to NaN through Number(), AND — the divergent face the two-operand
    // presence form missed (stored absent → first operand FALSE) — an ABSENT
    // stored bucket flows the corrupt defaultMax leg (auto.uses_max || 4, raw
    // unwrapped) into currentUses the same way. `NaN <= 0` is FALSE: the gate
    // below would PASS and spendSuperiorityOrRelentless would write NaN into
    // the runtime store (both the relentless and plain-decrement legs). Refuse
    // loudly naming the defect, ZERO writes. Finite faces untouched —
    // finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[knowEnemyHandler] Refusing Superiority Dice spend — bucket is not a finite number (corrupt stored bucket or corrupt uses_max):', playerStats.name, { usesKey, storedUses, defaultMax });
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
        // S262 (refusal-row family closure): a genuine dice-exhaustion refusal
        // at press (the spend sits below). Token 'no_dice_remaining' REUSED —
        // the fleet dice-exhaustion canon (the maneuver lane's landed
        // confirm-spend twin executeActionManeuvers.js:80); why rides the popup
        // copy first-letter-lowercased. Row before the unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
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

    const spend = await spendSuperiorityOrRelentless({ playerStats, campaignName, usesKey, currentUses, relentlessAvailable, currentRound });
    const dieValue = spend.dieValue;
    const usedRelentless = spend.usedRelentless;

    // Get target from combat context
    const targetName = await resolveTargetName(playerStats, campaignName);

    // Look up monster data for target
    const irvInfo = await resolveTargetIRV(targetName);
    const iravLines = irvInfo ? buildIravLines(irvInfo) : '';

    const description = buildUserDescription({ action, auto, targetName, irvInfo, iravLines, usedRelentless, dieSize: spend.dieSize, dieValue });
    const logDescription = buildLogDescription({ playerName: playerStats.name, auto, targetName, usedRelentless, dieSize: spend.dieSize, iravLines });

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
