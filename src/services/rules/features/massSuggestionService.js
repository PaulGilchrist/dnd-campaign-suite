import { executeHandler } from '../../automation/index.js';

export async function triggerMassSuggestion(spell, metaCtx, playerStats, campaignName, mapName) {
    const isMassSuggestion = (spell.name || '').toLowerCase() === 'mass suggestion';
    if (!isMassSuggestion) return null;

    let spellSaveDc;
    if (metaCtx?.spellSaveDc == null) {
        if (playerStats.spellAbilities?.saveDc == null) {
          if (playerStats.proficiency == null) {
            console.error('[massSuggestionService] triggerMassSuggestion: playerStats.proficiency is missing')
            throw new Error('playerStats.proficiency is required for mass suggestion')
          }
          spellSaveDc = 8 + playerStats.proficiency;
        } else {
          spellSaveDc = playerStats.spellAbilities.saveDc;
        }
      } else {
        spellSaveDc = metaCtx.spellSaveDc;
      }
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[massSuggestionService] triggerMassSuggestion: slot level is missing (metaCtx.slotLevel and spell.level)')
        throw new Error('slot level is required for mass suggestion')
      }
      const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: spell.name,
        automation: {
            type: 'mass_suggestion',
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        // B2-4: metaCtx.characters — the caller's roster, transported like the
        // stinking-cloud/charm-person lane and forwarded as the handler's 5th arg
        // — the cast-time charm-immunity gate (W12(a) precedent). Undefined when
        // the cast flow supplies no roster; the oracle then enforces the monster
        // face (monsters.json) only. NOTE: the live SHEET cast of Mass Suggestion
        // routes through MassSuggestionModal.jsx (modalSpells.handleMassSuggestion
        // intercepts at the early chain), which resolves saves inline — this
        // service lane is the dispatch-table/automationRouter path.
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
        return result;
    } catch (e) {
        console.error(`[massSuggestionService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
