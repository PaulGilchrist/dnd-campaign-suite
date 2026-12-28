import { executeHandler } from '../../automation/index.js';

export async function triggerStinkingCloud(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[stinkingCloudService] triggerStinkingCloud: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for stinking cloud');
    }
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[stinkingCloudService] triggerStinkingCloud: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for stinking cloud');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'stinking_cloud',
            saveDc: spellSaveDc,
            saveType: 'CON',
            // Class A #1089: thread the disk row's authored duration (the
            // Stinking Cloud rows — BOTH rulesets — author top-level duration
            // only: 5e 'Up to 1 minute' / 2024 'Concentration, up to 1 minute';
            // no disk row authors a stinking_cloud automation). The handler's
            // validate-first guard refuses a row without one — copying the byte
            // here keeps the service envelope self-contained (never invent).
            duration: spell.duration,
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        // metaCtx.characters: the caller's roster (App computedCharacters),
        // transported like the charm-person lane and forwarded as the handler's
        // 5th arg — the cast-time immunity gate (handle signature).
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
        return result;
    } catch (e) {
        console.error(`[stinkingCloudService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
