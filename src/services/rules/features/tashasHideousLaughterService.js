export async function triggerTashasHideousLaughter(spell, metaCtx, playerStats, campaignName, _mapName) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[tashasHideousLaughterService] triggerTashasHideousLaughter: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error("spell save DC is required for Tasha's Hideous Laughter");
    }
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[tashasHideousLaughterService] triggerTashasHideousLaughter: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error("slot level is required for Tasha's Hideous Laughter");
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    return {
        type: 'modal',
        modalName: 'tashasLaughter',
        payload: {
            action: { name: spell.name, automation: { type: 'tashas_laughter' } },
            playerStats,
            campaignName,
            saveType: 'WIS',
            saveDc: spellSaveDc,
            // #35 roster transport (the #1002 shape, the handleSleep payload
            // idiom): the App roster rides metaCtx from the cast hub into the
            // payload, so TashasLaughterModal's inline ruling-5.7
            // condition-immunity gate can consult the PLAYER face alongside the
            // handler lane's. Null when the cast flow supplies no roster (the
            // oracle's roster-miss law then leaves the target not immune — the
            // save proceeds, exactly as the handler lane degrades).
            characters: metaCtx?.characters || null,
            spellSlotLevel: slotLevel,
            metamagicHeighten: metaCtx?.metamagicHeighten,
        },
    };
}
