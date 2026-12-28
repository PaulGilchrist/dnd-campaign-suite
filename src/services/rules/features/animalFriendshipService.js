import { executeHandler } from '../../automation/index.js';
import { getCombatContext } from '../combat/damageUtils.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';


/**
 * Check whether a creature (by name) is a Beast.
 * Players are never Beasts. NPCs are checked against monster data.
 */
async function isTargetBeast(targetName, campaignName) {
    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures) return true;

    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature) return true;

    // Players are never Beasts
    if (creature.type === 'player') return false;

    try {
        const monsterData = await getMonsterData(targetName, null);
        if (monsterData?.type) {
            return monsterData.type.toLowerCase() === 'beast';
        }
    } catch (error) {
        // If we can't load monster data, default to not a Beast
        console.warn('[animalFriendshipService] Monster data unavailable, defaulting to not a Beast:', error);
    }

    return false;
}

async function collectBeastTargetNames(campaignName) {
    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) return [];
    const beasts = [];
    for (const creature of cs.creatures) {
        const isBeast = await isTargetBeast(creature.name, campaignName);
        if (isBeast) {
            beasts.push(creature.name);
        }
    }
    return beasts;
}

function resolveSpellSaveDc(metaCtx, playerStats) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[animalFriendshipService] resolveSpellSaveDc: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for animal friendship');
    }
    return spellSaveDc;
}

export async function triggerAnimalFriendship(spell, metaCtx, playerStats, campaignName, mapName) {
    const isAnimalFriendship = (spell.name || '').toLowerCase() === 'animal friendship';
    if (!isAnimalFriendship) return null;

    let targetNames = metaCtx?.targetNames;

    if (!targetNames || targetNames.length === 0) {
        targetNames = await collectBeastTargetNames(campaignName);
    }

    if (!targetNames || targetNames.length === 0) {
        return { type: 'popup', payload: { type: 'automation_info', name: 'Animal Friendship', description: 'No Beast targets available for Animal Friendship.' } };
    }

    const spellSaveDc = resolveSpellSaveDc(metaCtx, playerStats);
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[animalFriendshipService] triggerAnimalFriendship: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for animal friendship');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: 'Animal Friendship',
        automation: {
            type: 'animal_friendship',
            saveDc: spellSaveDc,
            targetNames: targetNames,
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[animalFriendshipService] Failed to execute Animal Friendship:', e);
        return { type: 'popup', payload: { type: 'automation_info', name: 'Animal Friendship', description: `Failed to execute Animal Friendship.` } };
    }
}
