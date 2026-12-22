import { executeHandler } from '../../automation/index.js';

export async function triggerFaerieFire(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[faerieFireService] triggerFaerieFire: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for faerie fire');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'faerie_fire',
            saveDc: spellSaveDc,
            saveType: 'DEX',
        },
        spell,
        spellSlotLevel: slotLevel,
        metaCtx: { ...(metaCtx || {}) },
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[faerieFireService] Failed to execute Faerie Fire handler:', e);
        return null;
    }
}
