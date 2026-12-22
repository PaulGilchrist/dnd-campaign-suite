import { executeHandler } from '../../automation/index.js';

export async function triggerSleetStorm(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[sleetStormService] triggerSleetStorm: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for sleet storm');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'sleet_storm',
            saveDc: spellSaveDc,
            saveType: 'DEX',
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        // metaCtx.characters: the caller's roster (App computedCharacters),
        // transported like the charm-person lane and forwarded as the handler's
        // 5th arg — the cast-time immunity gate (handle signature).
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
        return result;
    } catch (e) {
        console.error(`[sleetStormService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
