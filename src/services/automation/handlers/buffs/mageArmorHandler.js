import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';

const MAGE_ARMOR_BUFF_NAME = 'Mage Armor';

function getMageArmorDuration(spell) {
    return spell.duration || '8 hours';
}

// SP-074 (§38 clock family, mirrors parseBarkskinDurationExpiry): owner
// duration law (AGENTS.md restated 2026-11-29 — supersedes policy T3) — the
// disk duration '8 hours' (BOTH rulesets) is ≥1 HOUR ⇒ the canonical
// FINITE count at 1 round = 6 seconds: 8×600 = 4800 rounds, carrying the
// universal-ladder class until:'rest' (lane C: a short OR long rest drains
// it even before the count matures — an initiative roll never does;
// wardingBondHandler SP-125
// remove_active_buff twin). The 2026-10 rounds: Infinity sentinel is RETIRED
// — never emitted or shadowed here. Sub-minute "N rounds" stays finite;
// unparseable durations arm NO clock (designed-immortal dead-hold ruling,
// backlog :367 / fixpass#30 — no hold entry is written at all; the buff
// stands until manual removal).
function parseMageArmorDurationExpiry(duration) {
    const lower = String(duration || '').toLowerCase();
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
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
            // Owner duration law: '8 hours' ⇒ 4800 rounds + until:'rest' marker
            // (≥1 h <24 h rung, lane C fix#43 reclass — this comment line
            // carried the stale pre-ladder 'combat' claim until the G12a
            // relabel 2026-11-30; an initiative roll never drains it).
            // Designed-immortal dead-hold ruling (backlog :367 /
            // fixpass#30): unparseable/missing duration ⇒ NO expiry entry —
            // the dead Infinity hold is never written; the buff still stands
            // until manual removal.
            if (expiry) {
                addExpiration({ attackerName: playerStats.name, targetName, effects: [
                    { type: 'remove_active_buff', buffName: MAGE_ARMOR_BUFF_NAME }
                ], campaignName, rounds: expiry.rounds, until: expiry.until });
            }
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
