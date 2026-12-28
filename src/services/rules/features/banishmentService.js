import { executeHandler } from '../../automation/index.js';

const BANISHMENT_SPELL_NAMES = new Set(['banishment']);

export async function triggerBanishment(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellName = (spell.name || '').toLowerCase();
    if (!BANISHMENT_SPELL_NAMES.has(spellName)) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[banishmentService] triggerBanishment: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for banishment');
    }
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[banishmentService] triggerBanishment: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for banishment');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'banishment',
            saveDc: spellSaveDc,
            saveType: 'CHA',
        },
        spell,
        spellSlotLevel: slotLevel,
        metaCtx,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[banishmentService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
