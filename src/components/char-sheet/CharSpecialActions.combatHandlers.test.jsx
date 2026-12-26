// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CharSpecialActions combat-handler seam: Portent APPLY-FAILURE close.
// The catch leg (CharSpecialActions.jsx usePortentHandlers): a rejected
// applyPortentChoice must close the chooser with console.error only — no
// success popup, no fake "Die applied." claim.
// Not covered here (covered elsewhere — do not duplicate):
//   - Moonlight Step fallback modal YES/NO lanes + confirmTeleport slotLevel
//     args: CharSpecialActions.modalsInline.test.jsx (stronger exact-args pin)
//     + moonlightStepSlotLatch.test.jsx (double-press latch).
//   - Portent apply-SUCCESS lane (full destructure shape, uncloned eventData
//     identity, popup) + Cancel dismiss: modalsInline.test.jsx.
//   - Portent event display labels: uncovered.edge-cases.test.jsx.
//   - Modal OPEN dispatch table: CharSpecialActions.modals.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import './CharSpecialActions.modalMocks.jsx';
import CharSpecialActions from './CharSpecialActions.jsx';
import { executeHandler } from '../../services/automation/index.js';
import { applyPortentChoice } from '../../services/automation/handlers/class-wizard/portentHandler.js';
import { useDiceRollPopup } from '../../hooks/combat/DiceRollContext.js';
import { mockRuntimeStore } from './CharSpecialActions.modalMocks.jsx';

const basePlayerStats = {
  name: 'TestCharacter',
  specialActions: [],
  class: {
    fightingStyles: [],
  },
  actions: [],
  bonusActions: [],
  reactions: [],
  characterAdvancement: [],
  proficiency: 2,
};

function createPlayerStats(overrides = {}) {
  return { ...basePlayerStats, ...overrides };
}

let setPopupHtml;

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(mockRuntimeStore).forEach(key => delete mockRuntimeStore[key]);
  setPopupHtml = vi.fn();
  vi.mocked(useDiceRollPopup).mockReturnValue({ setPopupHtml });
});

describe('CharSpecialActions - Portent Die Choice', () => {
  it('closes the chooser without a popup when applying the die fails', async () => {
    applyPortentChoice.mockRejectedValueOnce(new Error('Portent failed'));
    executeHandler.mockResolvedValue({
      type: 'modal',
      modalName: 'portentDiceChoice',
      payload: {
        action: { name: 'Portent' },
        playerStats: createPlayerStats(),
        campaignName: 'test',
        targetName: 'Troll',
        eventType: 'attack',
        eventData: { d20: 18, bonus: 5, targetName: 'Troll', hit: true },
        context: {},
        diceOptions: [3, 8],
      },
    });
    render(
      <CharSpecialActions
        playerStats={createPlayerStats({
          specialActions: [
            { name: 'Portent', description: 'Portent description.', automation: { type: 'portent' } },
          ],
        })}
        campaignName="test"
      />
    );
    fireEvent.click(screen.getAllByText(/Portent/)[0]);

    await waitFor(() => {
      expect(screen.getByText('Troll')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('3'));

    // Failure leg: chooser closes, the die was still dispatched once, and NO
    // success popup is shown (the failure is honest, not papered over).
    await waitFor(() => {
      expect(screen.queryByText('Troll')).not.toBeInTheDocument();
    });
    expect(applyPortentChoice).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).not.toHaveBeenCalled();
  });
});