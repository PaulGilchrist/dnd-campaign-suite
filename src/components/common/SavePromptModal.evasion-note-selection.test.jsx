// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13 — Evasion NOTE display branches: CLA-211 stamp gating, own-evasion, incapacitated
// Regression lane (live bug, filed 2026-11-24): the Evasion note's SHARED branch
// must answer the SAME CLA-211 per-target predicate the adjudication answers —
// the leadingEvasionSelections promptId stamp — never the retired blanket "a
// shareable holder exists in the roster" presence test. After the GM Skipped the
// chooser (log: leading_evasion_declined), the armed prompt STILL read "Evasion:
// No damage on success, half damage on failure" while the Results face honestly
// paid the half.
//
// Owned HERE — the note FACE on the armed prompt; each leg falsifies a distinct
// clause of (hasOwnEvasion || (!incapacitated && stampedForThisPrompt)):
//   1. Skip → plain stakes face (half clause), no Evasion note.
//   2. A target stamped as SELECTED for its prompt keeps the Evasion note.
//   3. A stamp for ANOTHER prompt never lights this prompt's note.
//   4. The holder's own-Evasion branch lights the note with no stamp.
//   5. An incapacitated target loses the note even when selected.
//
// Owned ELSEWHERE — do not re-add here:
// - Skip/confirm PAYMENT legs (evasionActive dispatch, declined log, stamp
//   write/consume) and the chooser trigger gate + holder self-exclusion
//   ......................... .cla211-leading-evasion.test.jsx
// - Adjudication-lane folding ........ saveProcessing.cla211-leading-evasion.test.js
//   + evasionUtils.test.js
// - Circle of Power note branch ............... .bonuses.test.jsx
// - Stakes-line copy families .................. .rendering.test.jsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import SavePromptModal from './SavePromptModal.jsx';
import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { LEADING_EVASION_KEY } from '../../services/rules/combat/evasionUtils.js';
import { setupDefaults, cleanupDefaults, createCharacter } from './SavePromptModal.test-utils.jsx';

vi.mock('../../services/ui/utils.js', () => ({
  default: { getName: (name) => name || 'Unknown' },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  sendSaveResult: vi.fn(),
  clearSavePrompt: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
  getAbilitySaveBonus: vi.fn(() => 3),
}));

// Store keys mirror the graph's actual imports; the old useSyncedState +
// listeners keys were phantom (exported-but-not-imported, #1910) — purged,
// matching the sibling lane mocks.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => null),
  getStore: vi.fn(() => new Map()),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: { set: vi.fn(() => Promise.resolve()), get: vi.fn(() => Promise.resolve(null)) },
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, isCircleOfPowerActive: vi.fn(() => false) };
});

// One DEX DC 16 half-damage prompt per creature, delivered through the real
// handleEvent like production SSE. The stamp routed through the mocked
// getRuntimeValue below stands in for the chooser-confirm write (the real
// setRuntimeValue store is mocked out in this lane).
vi.mock('./Subscriber.jsx', () => {
  function MockSubscriber({ handleEvent, campaignName }) {
    const trigger = (testId, targetName, promptId) => (
      <button
        data-testid={`trigger-${testId}`}
        onClick={() => handleEvent({
          key: `change-${campaignName}-savePrompt-${targetName}`,
          data: { promptId, targetName, saveType: 'DEX', saveDc: 16, disadvantage: false, dcSuccess: 'half', sourceName: 'Lightning Breath' },
        })}
      >
        {targetName}
      </button>
    );
    return (
      <div data-testid="subscriber">
        {trigger('hex', 'HexWarlock', 'p-hex')}
        {trigger('pal', 'ElderPaladin', 'p-pal')}
        {trigger('bard', 'Bard', 'p-bard')}
      </div>
    );
  }
  return { default: MockSubscriber };
});

// Bard holds the shareable DEX evasion (the chooser TRIGGER still fires on its
// presence — CLA-211 kept that); HexWarlock and ElderPaladin are plain sharees.
const BARD = createCharacter('Bard', [], [{ saveType: 'DEX', shareable: true, shareRange: 5 }]);
const HEX = createCharacter('HexWarlock');
const PAL = createCharacter('ElderPaladin');

function renderModal() {
  return render(<SavePromptModal campaignName="test-campaign" characters={[BARD, HEX, PAL]} activeMapName={null} />);
}

async function openPrompt(testId) {
  fireEvent.click(screen.getByTestId(`trigger-${testId}`));
  await waitFor(() => {
    expect(screen.getByTestId('active-save-prompt')).toBeInTheDocument();
  });
}

function noteText() {
  return within(screen.getByTestId('active-save-prompt'));
}

describe('SavePromptModal — Evasion note gates on the CLA-211 selection stamp', () => {
  beforeEach(() => {
    setupDefaults(rollD20, computeAuraBonus, getRuntimeValue);
  });
  afterEach(cleanupDefaults);

  it('Skip at the chooser leaves the plain stakes face — no Evasion note', async () => {
    renderModal();
    await openPrompt('hex');
    await waitFor(() => {
      expect(screen.getByText(/Leading Evasion — Choose Allies/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => {
      expect(screen.queryByText(/Leading Evasion — Choose Allies/i)).not.toBeInTheDocument();
    });

    // The exact broken face: pre-fix the blanket presence test printed the
    // zero here. P1: the plain face is the stakes line's half clause (the old
    // "Half damage on successful save" note is subsumed by it). The PAYMENT
    // leg of Skip (evasionActive:false) is owned by .cla211-leading-evasion.
    expect(noteText().getByTestId('prompt-stakes-line')).toHaveTextContent(/half on a success, all on a failure/);
    expect(noteText().queryByText(/Evasion:/i)).not.toBeInTheDocument();
  });

  it('a target selected for its own prompt keeps the Evasion note', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === LEADING_EVASION_KEY) return { 'p-hex': ['HexWarlock'] };
      return null;
    });

    renderModal();
    await openPrompt('hex');

    expect(noteText().getByText('Evasion: No damage on success, half damage on failure')).toBeInTheDocument();
  });

  it('a stamp for another prompt never lights this target’s note', async () => {
    // HexWarlock was selected for p-hex; ElderPaladin's p-pal is NOT in the
    // stamp — presence of the holder AND of a live share must not promise it
    // a zero it will not get.
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === LEADING_EVASION_KEY) return { 'p-hex': ['HexWarlock'] };
      return null;
    });

    renderModal();
    await openPrompt('pal');

    expect(noteText().getByTestId('prompt-stakes-line')).toHaveTextContent(/half on a success, all on a failure/);
    expect(noteText().queryByText(/Evasion:/i)).not.toBeInTheDocument();
  });

  it('the holder’s own Evasion lights the note with no stamp', async () => {
    // Own-evasion leg: the holder's matching evasionEffects alone light the
    // note — no chooser session and no stamp needed. (The no-chooser gate and
    // the evasionActive:true payment are owned by .cla211-leading-evasion.)
    renderModal();
    await openPrompt('bard');

    expect(noteText().getByText('Evasion: No damage on success, half damage on failure')).toBeInTheDocument();
  });

  it('an incapacitated selected target falls back to the stakes line half clause', async () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === LEADING_EVASION_KEY) return { 'p-hex': ['HexWarlock'] };
      if (name === 'HexWarlock' && key === 'activeConditions') return ['incapacitated'];
      return null;
    });

    renderModal();
    await openPrompt('hex');

    expect(noteText().getByTestId('prompt-stakes-line')).toHaveTextContent(/half on a success, all on a failure/);
    expect(noteText().queryByText(/Evasion:/i)).not.toBeInTheDocument();
  });
});