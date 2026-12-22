import { executeHandler } from '../../automation/index.js';

export async function triggerFalseLife(spell, metaCtx, playerStats, campaignName, mapName) {
    const isFalseLife = (spell.name || '').toLowerCase() === 'false life';
    if (!isFalseLife) return null;

    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[falseLifeService] triggerFalseLife: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for false life');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: 'False Life',
        automation: {
            type: 'false_life',
            tempHpExpression: '2d4+4',
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[falseLife] Failed to execute False Life handler:', e);
        return null;
    }
}
