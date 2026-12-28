import { executeHandler } from '../../automation/index.js';

export async function triggerFaerieFire(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[faerieFireService] triggerFaerieFire: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for faerie fire');
    }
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
