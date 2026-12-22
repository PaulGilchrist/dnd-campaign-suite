export async function triggerTashasHideousLaughter(spell, metaCtx, playerStats, campaignName, _mapName) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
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
