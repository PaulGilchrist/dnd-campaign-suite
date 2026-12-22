import { executeHandler } from '../../automation/index.js';

export async function triggerSlow(spell, metaCtx, playerStats, campaignName, mapName) {
    const isSlow = (spell.name || '').toLowerCase() === 'slow';
    if (!isSlow) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[slowService] triggerSlow: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for slow');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'slow',
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[slowService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
