import { executeHandler } from '../../automation/index.js';

export async function triggerPowerWordStun(spell, metaCtx, playerStats, campaignName, mapName) {
    const isPowerWordStun = (spell.name || '').toLowerCase() === 'power word stun';
    if (!isPowerWordStun) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[powerWordStunService] triggerPowerWordStun: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for power word stun');
    }
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[powerWordStunService] triggerPowerWordStun: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for power word stun');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'power_word_stun',
            saveDc: spellSaveDc,
            saveType: 'CON',
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[powerWordStunService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
