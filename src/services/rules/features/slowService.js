import { executeHandler } from '../../automation/index.js';

export async function triggerSlow(spell, metaCtx, playerStats, campaignName, mapName) {
    const isSlow = (spell.name || '').toLowerCase() === 'slow';
    if (!isSlow) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[slowService] triggerSlow: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for slow');
    }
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
