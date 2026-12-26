// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CharSpecialActions sheet-side elemental seam only: executeHandler and the modals are
// mocked via CharSpecialActions.modalMocks.jsx. Handler internals live in
// automation/handlers tests; modal internals in modals/*.test.jsx; chip-click→modal-open
// routing in CharSpecialActions.modals.test.jsx and open/close for Elemental Affinity /
// Wild Magic Surge in CharSpecialActions.modalOnClose.elemental.test.jsx. The Epitome
// host confirm/close contract below is owned HERE — no sibling file covers it.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import './CharSpecialActions.modalMocks.jsx';
import CharSpecialActions from './CharSpecialActions.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

// Distinctive action name on purpose: the popup assertion proves the host embeds
// payload.action.name, not a hardcoded 'Elemental Epitome' literal (the literal is
// indistinguishable when the fixture is named 'Elemental Epitome').
const EPITOME = {
  action: { name: 'Epitome of Storms', description: 'Gain elemental resistance.', automation: { type: 'elemental_epitome' } },
  modalName: 'elementalEpitome',
  testId: 'elemental-epitome-modal',
};

// Renders the sheet with the Epitome special action, clicks its chip, waits for the
// modal to mount, and returns the captured setPopupHtml spy.
async function renderAndOpenModal() {
  executeHandler.mockResolvedValue({
    type: 'modal',
    modalName: EPITOME.modalName,
    payload: { action: EPITOME.action, playerStats: { name: 'TestCharacter' }, campaignName: 'test' },
  });
  const setPopupHtml = vi.fn();
  vi.mocked(useDiceRollPopup).mockReturnValue({ setPopupHtml });

  const playerStats = {
    name: 'TestCharacter',
    specialActions: [EPITOME.action],
    class: { fightingStyles: [] },
    actions: [],
    bonusActions: [],
    reactions: [],
    characterAdvancement: [],
    proficiency: 2,
  };

  render(<CharSpecialActions playerStats={playerStats} campaignName="test" />);
  fireEvent.click(screen.getByText(new RegExp(EPITOME.action.name)));
  await waitFor(() => {
    expect(screen.getByTestId(EPITOME.testId)).toBeInTheDocument();
  });
  return setPopupHtml;
}

describe('CharSpecialActions - Elemental Epitome: handleEpitomeConfirm / handleEpitomeClose', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(mockRuntimeStore).forEach(key => delete mockRuntimeStore[key]);
  });

  // Sheet-side contract: the real modal self-applies applyResistanceChoice
  // (ElementalEpitomeModal.test.jsx); the host confirm is popup-only — it must
  // not re-write activeBuffs or re-log (double-apply guard, CLA-113 pattern).
  it('Confirm embeds the action name in the activation popup and closes without runtime writes or logging', async () => {
    const setPopupHtml = await renderAndOpenModal();

    fireEvent.click(screen.getByText('Confirm'));

    await waitFor(() => {
      expect(setPopupHtml).toHaveBeenCalled();
    });
    const popup = setPopupHtml.mock.calls[0][0];
    expect(popup).toContain('Epitome of Storms');
    expect(popup).toContain('Elemental Epitome activated.');
    expect(screen.queryByTestId(EPITOME.testId)).not.toBeInTheDocument();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('Close dismisses the modal without a popup, runtime writes, or logging', async () => {
    const setPopupHtml = await renderAndOpenModal();

    fireEvent.click(screen.getByText('Close'));

    await waitFor(() => {
      expect(screen.queryByTestId(EPITOME.testId)).not.toBeInTheDocument();
    });
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});