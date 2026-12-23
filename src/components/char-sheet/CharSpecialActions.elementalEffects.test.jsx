// @maintained-by-ai 2026-10-17
// CharSpecialActions sheet-side elemental seam only: executeHandler and the modals are
// mocked via CharSpecialActions.modalMocks.jsx. Handler internals live in
// automation/handlers tests; modal internals in modals/*.test.jsx; chip-click→modal-open
// routing in CharSpecialActions.modals.test.jsx and open/close in
// CharSpecialActions.modalOnClose.elemental.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import './CharSpecialActions.modalMocks.jsx';
import CharSpecialActions from './CharSpecialActions.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

const EPITOME = {
  action: { name: 'Elemental Epitome', description: 'Gain elemental resistance.', automation: { type: 'elemental_epitome' } },
  modalName: 'elementalEpitome',
  testId: 'elemental-epitome-modal',
};

// Renders the sheet with one special action, clicks its chip, waits for the modal
// to mount, and returns the captured setPopupHtml spy.
async function renderAndOpenModal({ action, modalName, testId }, payloadExtra = {}) {
  executeHandler.mockResolvedValue({
    type: 'modal',
    modalName,
    payload: { action, playerStats: { name: 'TestCharacter' }, campaignName: 'test', ...payloadExtra },
  });
  const setPopupHtml = vi.fn();
  vi.mocked(useDiceRollPopup).mockReturnValue({ setPopupHtml });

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

  render(<CharSpecialActions playerStats={playerStats} campaignName="test" />);
  fireEvent.click(screen.getByText(new RegExp(action.name)));
  await waitFor(() => {
    expect(screen.getByTestId(testId)).toBeInTheDocument();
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
  it('Confirm shows the activation popup and closes without runtime writes or logging', async () => {
    const setPopupHtml = await renderAndOpenModal(EPITOME, { currentResistance: 'fire' });

    fireEvent.click(screen.getByText('Confirm'));

    await waitFor(() => {
      expect(setPopupHtml).toHaveBeenCalled();
    });
    const popup = setPopupHtml.mock.calls[0][0];
    expect(popup).toContain('Elemental Epitome');
    expect(popup).toContain('Elemental Epitome activated.');
    expect(screen.queryByTestId(EPITOME.testId)).not.toBeInTheDocument();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('Close dismisses the modal without a popup', async () => {
    const setPopupHtml = await renderAndOpenModal(EPITOME, { currentResistance: 'lightning' });

    fireEvent.click(screen.getByText('Close'));

    await waitFor(() => {
      expect(screen.queryByTestId(EPITOME.testId)).not.toBeInTheDocument();
    });
    expect(setPopupHtml).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });
});
