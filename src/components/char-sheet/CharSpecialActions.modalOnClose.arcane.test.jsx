// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// modalOnClose quartet seam map (#76-79):
//   arcane (this file)  — Spell Mastery / Evocation Savant: the two wizard
//                         spell-choice lanes whose confirm paths live nowhere
//                         else. Close-dismiss is inert (no selection handler,
//                         no executeHandler re-dispatch, no runtime writes);
//                         Confirm routes the chosen spells to the selection
//                         handler with identity-pinned args (the very row
//                         action + live playerStats flow row → executeHandler
//                         → payload → modal → handler) and shapes the popup
//                         leg signatureSpellsPopup's seam map delegates here.
//   combat              — CharSpecialActions.modalOnClose.combat.test.jsx (quivering palm, fey taunt,
//                         hurl through hell, clairvoyant combatant close rows + cannotAct guard)
//   elemental           — CharSpecialActions.modalOnClose.elemental.test.jsx (affinity,
//                         wild magic close rows + reopen-after-close ordering)
//   weapons             — CharSpecialActions.modalOnClose.weapons.test.jsx (mastery reopen rows)
// Not duplicated here:
//   Signature Spells close + confirm (inert dismiss + remount, handler args,
//   popup HTML) lives in CharSpecialActions.signatureSpellsPopup.test.jsx —
//   the strongest version of that lane.
//   Modal open/render routing for these rows lives in
//   CharSpecialActions.modals.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import './CharSpecialActions.modalMocks.jsx';
import CharSpecialActions from './CharSpecialActions.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { onSpellMasterySelected } from '../../services/automation/handlers/class-wizard/spellMasteryHandler.js';
import { onSavantSelected } from '../../services/automation/handlers/class-wizard/SavantHandler.js';

let capturedPopup = null;

const arcaneModalTests = [
  {
    name: 'Spell Mastery',
    modalName: 'spellMastery',
    automation: { type: 'spell_mastery' },
    testId: 'spell-mastery-modal',
    handler: onSpellMasterySelected,
    // The mock modal's Confirm emits onConfirm('Mage Armor', 'Shield'); the host
    // routes positionally: (action, playerStats, campaignName, spell1, spell2).
    confirmArgs: (action, playerStats) => [action, playerStats, 'test', 'Mage Armor', 'Shield'],
    // Nameless popup payload falls back to the feature title.
    popupName: 'Spell Mastery',
  },
  {
    name: 'Evocation Savant',
    modalName: 'EvocationSavant',
    automation: { type: 'passive_rule', effect: 'evocation_savant' },
    testId: 'evocation-savant-modal',
    handler: onSavantSelected,
    extraPayload: { school: 'Evocation', spellOptions: ['Shocking Burst', 'Flaming Burst'] },
    // The savant handler takes a single object, unlike the positional mastery handler.
    confirmArgs: (action, playerStats) => [{
      action,
      playerStats,
      campaignName: 'test',
      spell1: 'Shocking Burst',
      spell2: 'Flaming Burst',
      school: 'Evocation',
    }],
    popupName: 'Evocation Savant',
  },
];

// The row action and the dispatched chooser payload share one object identity,
// so the confirm-args assertion pins the full row → executeHandler → payload →
// modal → handler loop (the signatureSpellsPopup identity trick).
function renderWithArcaneModal({ name, automation, modalName, extraPayload }) {
  const action = { name, description: 'Choose spells.', automation };
  const playerStats = {
    name: 'TestCharacter',
    specialActions: [action],
    class: { fightingStyles: [] },
    actions: [],
    bonusActions: [],
    reactions: [],
    characterAdvancement: [],
    proficiency: 2,
  };

  executeHandler.mockResolvedValue({
    type: 'modal',
    modalName,
    payload: { action, playerStats, campaignName: 'test', ...extraPayload },
  });

  render(<CharSpecialActions playerStats={playerStats} campaignName="test" />);
  fireEvent.click(screen.getAllByText(new RegExp(name))[0]);
  return { action, playerStats };
}

describe('CharSpecialActions - Arcane wizard modal onClose/confirm lanes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedPopup = null;
    Object.keys(mockRuntimeStore).forEach(key => delete mockRuntimeStore[key]);
    // Capture popup writes (shared modalMocks default is an inert vi.fn setter).
    vi.mocked(useDiceRollPopup).mockReturnValue({
      setPopupHtml: (html) => { capturedPopup = html; },
    });
  });

  describe.each(arcaneModalTests)('$name modal onClose', ({ name, automation, modalName, testId, handler, extraPayload }) => {
    it('dismisses the modal on Close without selecting spells or touching runtime state', async () => {
      renderWithArcaneModal({ name, automation, modalName, extraPayload });

      await waitFor(() => {
        expect(screen.getByTestId(testId)).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Close' }));

      await waitFor(() => {
        expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
      });

      // Dismissal is inert: no selection handler, the automation ran once (the
      // open click), no popup, nothing written to the runtime store.
      expect(handler).not.toHaveBeenCalled();
      expect(executeHandler).toHaveBeenCalledTimes(1);
      expect(capturedPopup).toBeNull();
      expect(mockRuntimeStore).toEqual({});
    });
  });

  describe.each(arcaneModalTests)('$name modal confirm', ({ name, automation, modalName, testId, handler, confirmArgs, extraPayload, popupName }) => {
    it('routes the chosen spells to the selection handler with identity-pinned args, then dismisses', async () => {
      const { action, playerStats } = renderWithArcaneModal({ name, automation, modalName, extraPayload });
      handler.mockResolvedValue({ type: 'popup', payload: { description: 'Spells recorded.' } });

      await waitFor(() => {
        expect(screen.getByTestId(testId)).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

      await waitFor(() => {
        expect(handler).toHaveBeenCalledTimes(1);
      });
      expect(handler).toHaveBeenCalledWith(...confirmArgs(action, playerStats));

      await waitFor(() => {
        expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
      });

      // Popup leg (delegated here by signatureSpellsPopup's seam map): a
      // nameless popup payload falls back to the feature title.
      expect(capturedPopup).toContain(popupName);
      expect(capturedPopup).toContain('Spells recorded.');
    });
  });
});