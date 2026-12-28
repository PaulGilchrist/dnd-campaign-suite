import { executeHandler } from '../../automation/index.js';

export async function triggerCommand({ spell, commandChoice, metaCtx, playerStats, campaignName, mapName }) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[commandService] triggerCommand: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for command');
    }
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[commandService] triggerCommand: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for command');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'command',
            commandChoice,
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: slotLevel,
        metaCtx,
    };

    try {
        // #1002: metaCtx.characters — the caller's roster, transported like the
        // stinking-cloud/charm-person lane (the command modal payload rides it in
        // metaCtx; CommandModal forwards verbatim) and forwarded as the handler's
        // 5th arg — the grovel-prone immunity gate. Undefined when the cast flow
        // supplies no roster; the oracle enforces the monster face only.
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
        return result;
    } catch (e) {
        console.error(`[commandService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
