import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationRounds, clauseCombatScopedDuration } from '../../../rules/effects/zoneDurationClock.js';

const MAGE_ARMOR_BUFF_NAME = 'Mage Armor';

function getMageArmorDuration(spell) {
    return spell.duration || '8 hours';
}

// SP-074 (§38 clock family, mirrors parseBarkskinDurationExpiry): no-timers
// policy T3 (AGENTS.md 2026-11-16) — the disk duration '8 hours' (BOTH
// rulesets) is ≥1 minute ⇒ COMBAT-SCOPED, never a round countdown: the
// retired hours×600 / minutes×10 recipe is gone; ≥1-minute text stamps the
// combat-scoped sentinel rounds: Infinity + until:'combat' via the canonical
// zoneDurationClock.js parsers (wardingBondHandler SP-125 remove_active_buff
// twin). Sub-minute "N rounds" stays finite; unparseable durations stay
// Infinity (undefined rounds — designed-immortal, honest path).
function parseMageArmorDurationExpiry(duration) {
    const lower = String(duration || '').toLowerCase();
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    if (clauseCombatScopedDuration(lower)) return { rounds: Infinity, until: 'combat' };
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};

    const rangeFt = rangeToFeet(spell.range || 'Touch');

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

    const creatureTargets = combatSummary.creatures
        .filter(c => c.name !== playerStats.name)
        .map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'mage_armor_target_selection',
            name: action.name,
            creatureTargets,
            range: spell.range || 'Touch',
            rangeFt,
            duration: getMageArmorDuration(spell),
            attackerPos,
        },
    };
}

export async function applyMageArmor(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    const duration = getMageArmorDuration(spell);
    const expiry = parseMageArmorDurationExpiry(duration);

    for (const targetName of targetNames) {
        const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
        const existingMageArmor = buffs.some(b => b.name === MAGE_ARMOR_BUFF_NAME);
        if (!existingMageArmor) {
            buffs.push({
                name: MAGE_ARMOR_BUFF_NAME,
                effect: 'mage_armor',
                baseAc: 13,
                duration,
                sourceCharacter: playerStats.name,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
            // SP-074 D3: ONE addExpiration clock registered in the same pass as
            // the activeBuffs stamp — barkskinHandler remove_active_buff twin.
            // Policy T3: '8 hours' ⇒ combat-scoped (Infinity + until:'combat').
            addExpiration({ attackerName: playerStats.name, targetName, effects: [
                { type: 'remove_active_buff', buffName: MAGE_ARMOR_BUFF_NAME }
            ], campaignName, rounds: expiry?.rounds, until: expiry?.until });
        }

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: MAGE_ARMOR_BUFF_NAME,
            description: `${playerStats.name} cast ${MAGE_ARMOR_BUFF_NAME} on ${targetName}. Target's base AC becomes 13 + Dexterity modifier.`,
        }).catch((e) => { console.error('[mageArmorHandler] Error logging:', e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetNames.length} target(s) received Mage Armor from ${action.name}. Base AC becomes 13 + Dexterity modifier.`,
        },
    };
}
