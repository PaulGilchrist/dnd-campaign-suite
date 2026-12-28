import { executeHandler } from '../../automation/index.js';

export async function triggerRayOfEnfeeblement(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[rayOfEnfeeblementService] triggerRayOfEnfeeblement: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for ray of enfeeblement');
    }

    const action = {
        name: 'Ray of Enfeeblement',
        spell: spell,
        automation: {
            type: 'ray_of_enfeeblement',
            saveDc: spellSaveDc,
            targetName: metaCtx?.targetName || 'Unknown',
        },
    };

    try {
        await executeHandler(action, playerStats, campaignName, mapName);
    } catch (e) {
        console.error('[rayOfEnfeeblement] Trigger failed:', e);
        throw e;
    }
}
