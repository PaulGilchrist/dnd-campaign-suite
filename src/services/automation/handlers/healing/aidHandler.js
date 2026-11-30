import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { addEntry } from '../../../ui/logService.js';


const AID_BUFF_NAME = 'Aid';

function getAidHpMaxIncrease(spell, slotLevel) {
    const expr = spell.automation?.hpMaxIncreaseExpression || '5';
    const prof = 0;
    const level = spell.level || 2;
    const resolvedSlot = slotLevel || spell.level || 2;
    const amount = evaluateAutoExpression(expr, { level, proficiency: prof }, prof, level, resolvedSlot);
    return typeof amount === 'number' && amount > 0 ? amount : 5;
}

function getAidDuration(spell) {
    return spell.duration || '8 hours';
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const spell = action.spell || {};
    const slotLevel = action.spellSlotLevel || spell.level || 2;

    const rangeFt = rangeToFeet(auto.range || spell.range || '30 feet');
    const maxTargets = auto.maxTargets || 3;
    const hpIncrease = getAidHpMaxIncrease(spell, slotLevel);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'aid_target_selection',
            name: action.name,
            creatureTargets,
            range: auto.range || spell.range || '30 feet',
            rangeFt,
            maxTargets,
            hpIncrease,
            duration: getAidDuration(spell),
            attackerPos,
            automation: auto,
        },
    };
}

export async function applyAid(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    const slotLevel = action.spellSlotLevel || spell.level || 2;
    const hpIncrease = getAidHpMaxIncrease(spell, slotLevel);
    const duration = getAidDuration(spell);

    for (const targetName of targetNames) {
        const stored = getRuntimeValue(targetName, 'aidHpMaxIncrease', campaignName);
        const currentIncrease = Number(stored) || 0;
        const newIncrease = currentIncrease + hpIncrease;
        setRuntimeValue(targetName, 'aidHpMaxIncrease', newIncrease, campaignName);

        const storedCurrentHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
        if (storedCurrentHp != null) {
            const currentHp = Number(storedCurrentHp);
            setRuntimeValue(targetName, 'currentHitPoints', Math.min(currentHp + hpIncrease, currentHp + hpIncrease), campaignName);
        }

        // LANE G1 (owner ruling D4=A 2026-11-29): Aid authors '8 hours',
        // concentration FALSE on both disk rulesets ⇒ hour-scale ladder
        // class (< 24 h): FINITE 4,800 rounds at 1 round = 6 seconds + the
        // class DERIVED via sweepClassForRounds (4800 ⇒ 'rest': a short or
        // long rest sweeps the HP-max bump early, an initiative roll never
        // does; or count maturity, whichever seam hits first). The pre-fix
        // ghost call (no rounds/no until) was an immortal hold and restRules
        // carries NO aid-key cleanup lane (dossier census), so this clock is
        // the rest-class ender; the remove_aid_buff drain leg
        // (revertHpBuff('aidHpMaxIncrease'), clearExpirationEffects.js) is
        // the exact inverse of the aidHpMaxIncrease/currentHitPoints bump
        // above.
        addExpiration({ attackerName: playerStats.name, targetName, effects: [
            { type: 'remove_aid_buff', buffName: AID_BUFF_NAME, hpKey: 'aidHpMaxIncrease' }
        ], campaignName, rounds: 4800, until: sweepClassForRounds(4800) });

        const aidBuff = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(aidBuff) ? aidBuff : [];
        const existingAid = buffs.some(b => b.name === AID_BUFF_NAME);
        if (!existingAid) {
            buffs.push({
                name: AID_BUFF_NAME,
                effect: 'aid_hp_increase',
                duration,
                sourceCharacter: playerStats.name,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        addEntry(campaignName, {
            type: 'hp_change',
            targetName,
            delta: hpIncrease,
            isHealing: true,
            sourceName: playerStats.name,
            note: `${action.name} (+${hpIncrease} HP max)`,
        }).catch((e) => { console.error("[aidHandler] Error:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetNames.length} target(s) gained +${hpIncrease} HP maximum from ${action.name}.`,
        },
    };
}
