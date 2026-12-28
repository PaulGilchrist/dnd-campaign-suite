import { executeHandler } from '../../automation/index.js';

export async function triggerSuggestion(spell, metaCtx, playerStats, campaignName, mapName) {
    const isSuggestion = (spell.name || '').toLowerCase() === 'suggestion';
    if (!isSuggestion) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[suggestionService] triggerSuggestion: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for suggestion');
    }
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[suggestionService] triggerSuggestion: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for suggestion');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'suggestion',
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        // B2-4: metaCtx.characters — the caller's roster (App computedCharacters),
        // transported like the stinking-cloud/charm-person lane and forwarded as
        // the handler's 5th arg — the cast-time charm-immunity gate (W12(a)
        // precedent). Undefined when the cast flow supplies no roster; the oracle
        // then enforces the monster face (monsters.json) only.
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
        return result;
    } catch (e) {
        console.error(`[suggestionService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
