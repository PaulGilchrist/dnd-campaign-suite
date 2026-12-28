import { executeHandler } from '../../automation/index.js';

export async function triggerFleshToStone(spell, metaCtx, playerStats, campaignName, mapName) {
    const isFleshToStone = (spell.name || '').toLowerCase() === 'flesh to stone';
    if (!isFleshToStone) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[fleshToStoneService] triggerFleshToStone: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for flesh to stone');
    }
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
