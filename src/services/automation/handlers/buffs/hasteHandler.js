import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { armBuffBackstopClock } from '../../common/buffBackstopClock.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

const HASTE_BUFF_NAME = 'Haste';

function getHasteDuration(spell) {
    return spell.duration || 'Concentration, up to 1 minute';
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const spell = action.spell || {};

    const rangeFt = rangeToFeet(spell.range || '30 feet');

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'haste_target_selection',
            name: action.name,
            creatureTargets,
            range: spell.range || '30 feet',
            rangeFt,
            duration: getHasteDuration(spell),
            attackerPos,
        },
    };
}

export async function applyHaste(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    const duration = getHasteDuration(spell);

    const appliedTargets = [];
    const alreadyTargets = [];

    for (const targetName of targetNames) {
        const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
        const existingHaste = buffs.some(b => b.name === HASTE_BUFF_NAME);
        if (existingHaste) {
            // Re-application to an already-hasted target has no effect per
            // the spell's effect (triage #15 re-application family, twin of
            // barkskinHandler): no save-advantage re-increment, no backstop
            // clock re-arm, no log row, and no "gained" count — the popup
            // states the honest no-effect instead.
            alreadyTargets.push(targetName);
            continue;
        }
        appliedTargets.push(targetName);

        buffs.push({
            name: HASTE_BUFF_NAME,
            effect: 'haste',
            duration,
            sourceCharacter: playerStats.name,
        });
        setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);

        const conditionEffects = getRuntimeValue(targetName, 'conditionEffects', campaignName) || {};
        const existingAdvantages = conditionEffects.saveAdvantageAbilities || [];
        const updatedAdvantages = existingAdvantages.includes('DEX') ? existingAdvantages : [...existingAdvantages, 'DEX'];
        const newConditionEffects = {
            ...conditionEffects,
            saveAdvantageCount: (conditionEffects.saveAdvantageCount || 0) + 1,
            saveAdvantageAbilities: updatedAdvantages,
        };
        setRuntimeValue(targetName, 'conditionEffects', newConditionEffects, campaignName);

        // G2 D1=B: the former designed-hold emitter is folded into the shared
        // buffBackstopClock emitter (single source of truth) — authored 1 minute
        // ⇒ {rounds:10, until:'combat'} backstop; concentration stays primary.
        armBuffBackstopClock({ attackerName: playerStats.name, targetName, buffName: HASTE_BUFF_NAME, durationText: duration, campaignName });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Haste',
            description: `${playerStats.name} cast Haste on ${targetName}. Target's speed is doubled, gains +2 AC, and has advantage on DEX saving throws. Target gains an additional action each turn (Attack, Dash, Disengage, Hide, or Use Object). When the spell ends, the target loses this extra action.`,
        }).catch((e) => { console.error('[haste] Error logging:', e); });
    }

    const description = buildDescription(appliedTargets, alreadyTargets, action.name);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}

// Family idiom (triage #15 re-application family, twin of barkskinHandler's
// buildDescription): the "gained" claim covers the FRESH targets only; each
// already-hasted target gets the honest no-effect sentence instead.
function buildDescription(applied, already, actionName) {
    const parts = [];
    if (applied.length > 0) {
        const targetsList = applied.length === 1 ? applied[0] : applied.join(', ');
        parts.push(applied.length === 1
            ? `${applied[0]} gained Haste from ${actionName}.`
            : `${applied.length} targets gained Haste from ${actionName}: ${targetsList}.`);
    }
    if (already.length > 0) {
        const alreadyList = already.length === 1 ? already[0] : already.join(', ');
        parts.push(`Haste has no effect on ${alreadyList} — ${already.length === 1 ? 'the target is' : 'the targets are'} already hasted.`);
    }
    return parts.join(' ');
}

export function isHasteActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === HASTE_BUFF_NAME && b.effect === 'haste');
}
