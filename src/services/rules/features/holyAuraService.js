import { executeHandler } from '../../automation/index.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

export async function triggerHolyAura(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellSaveDc = playerStats.spellAbilities?.saveDc || 8 + playerStats.proficiency;
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[holyAuraService] triggerHolyAura: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for holy aura');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;
    const action = {
        name: 'Holy Aura',
        automation: {
            type: 'holy_aura',
            duration: spell.duration || 'Concentration, up to 1 minute',
            auraRange: 30,
            casting_time: spell.casting_time || '1 action',
        },
        spell,
        dc: spellSaveDc,
        spellSlotLevel: slotLevel,
    };

    setRuntimeValue(playerStats.name, 'holyAuraSaveDc', spellSaveDc, campaignName);

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error('[holyAura] Trigger failed:', e);
        return null;
    }
}
