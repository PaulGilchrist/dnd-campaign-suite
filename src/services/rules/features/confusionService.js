import { executeHandler } from '../../automation/index.js';

export async function triggerConfusion(spell, metaCtx, playerStats, campaignName, mapName) {
    const isConfusion = (spell.name || '').toLowerCase() === 'confusion';
    if (!isConfusion) return null;

    let spellSaveDc;
    if (metaCtx?.spellSaveDc == null) {
        if (playerStats.spellAbilities?.saveDc == null) {
            // Class A (gated item 2 — spell-save-DC formula family): the retired
            // `8 + proficiency` fallback DROPPED the spellcasting-ability modifier —
            // a fabricated lower DC on a corrupt row (the builder caches
            // spellAbilities.saveDc for EVERY spellcaster — absence is corrupt-only;
            // charmMonsterService.resolveCharmMonsterSaveDc sibling). Validate-first,
            // loud refusal, never a fabricated DC.
            console.error('[confusionService] triggerConfusion: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
            throw new Error('spell save DC is required for confusion');
        }
        spellSaveDc = playerStats.spellAbilities.saveDc;
    } else {
        spellSaveDc = metaCtx.spellSaveDc;
    }

    const action = {
        name: spell.name,
        automation: {
            type: 'confusion',
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: metaCtx?.slotLevel || spell.level,
        metaCtx,
    };

    try {
        // #1002: metaCtx.characters — the caller's roster, transported like the
        // stinking-cloud/charm-person lane and forwarded as the handler's 5th arg —
        // the cast-time immunity gate (incapacitated consult). Undefined when the
        // cast flow supplies no roster; the oracle enforces the monster face only.
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
        return result;
    } catch (e) {
        console.error(`[confusionService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
