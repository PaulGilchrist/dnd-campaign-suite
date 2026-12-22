import { executeHandler } from '../../automation/index.js';

export async function triggerFleshToStone(spell, metaCtx, playerStats, campaignName, mapName) {
    const isFleshToStone = (spell.name || '').toLowerCase() === 'flesh to stone';
    if (!isFleshToStone) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[fleshToStoneService] triggerFleshToStone: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for flesh to stone');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: 'Flesh to Stone',
        automation: {
            type: 'flesh_to_stone',
            saveDc: spellSaveDc,
            saveType: 'CON',
            saveAbility: 'CON',
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[fleshToStoneService] Failed to execute Flesh to Stone handler:', e);
        return null;
    }
}
