import { executeHandler } from '../../automation/index.js';

const IMPRISONMENT_SPELL_NAMES = new Set(['imprisonment']);

export async function triggerImprisonment(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellName = (spell.name || '').toLowerCase();
    if (!IMPRISONMENT_SPELL_NAMES.has(spellName)) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[imprisonmentService] triggerImprisonment: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for imprisonment');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'imprisonment',
            saveDc: spellSaveDc,
            saveType: 'WIS',
            options: ['Burial', 'Chaining', 'Hedged Prison', 'Minimus Containment', 'Slumber'],
        },
        spell,
        spellSlotLevel: slotLevel,
        metaCtx,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[imprisonmentService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
