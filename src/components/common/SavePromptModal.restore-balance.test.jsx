// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
// SavePromptModal — Restore Balance (CLA-295, owner ruling 2026-12-19 Q2):
// the manual save-prompt lane consults consumeArmedRestoreBalance exactly like
// the attack lane's maybeCancelForcedMode seam (useLoggedDiceRollAttack.restore-
// balance.test.js), and an armed holder's consumption folds the WHOLE save to
// a single normal d20. Pins use the rolling lane's identification idiom
// (#1936/#1946: dice rigged so a broken fold changes the on-screen bytes, not
// just a die count; physical-die-count via rollD20 call count):
// - Disadvantaged prompt + armed holder: ONE physical die (was two, min kept),
//   the outcome flips to the consumed face's success, the breakdown carries NO
//   mode label, and the consult carries the save-honest argument shape (live
//   combat summary, roller, source name, rollType 'save'). The pre-roll badge
//   stays as an honest input — the #453 offset doctrine's badge/net split.
// - Consume miss: two dice, min kept, mode label stands — the reaction stays
//   armed (armed/range/blinded are the service's internal decision).
// - Both explicit flags (RAW offset, fixpass#453): the roll is ALREADY a plain
//   d20 — an unaffected roll never spends the reaction (the attack lane's
//   normal-mode pin, extended).
// - Plain prompt: never consulted.
// Owned ELSEWHERE: the consume's campaign-log row + arming/range/blinded
// internals (restoreBalanceState.test.js); the quick-roll twin
// (useLoggedDiceRollSaves.restore-balance.test.js).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SavePromptModal from './SavePromptModal.jsx';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js';
import { setupDefaults, cleanupDefaults } from './SavePromptModal.test-utils.jsx';

// ── Mocks ──

vi.mock('../../services/ui/utils.js', () => ({
  default: {
    getName: (name) => name || 'Unknown',
  },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

// sendSavePrompt is a real graph import (savePrompt.js → this module); it must
// exist on the mock even though this lane never sends (#1935-#1946 pattern).
vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
  sendSaveResult: vi.fn(),
  clearSavePrompt: vi.fn(),
}));

vi.mock('../../services/combat/auras/auraOfProtection.js', () => ({
  computeAuraBonus: vi.fn(async () => ({ bonus: 0, sourceName: null })),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
  getAbilitySaveBonus: vi.fn(() => 3),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: vi.fn(() => null),
  getStore: vi.fn(() => new Map()),
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/storage.js', () => ({
  default: {
    set: vi.fn(() => Promise.resolve()),
    get: vi.fn(() => Promise.resolve(null)),
  },
}));

vi.mock('../../hooks/useAllySelection.js', () => ({
  getAllyList: vi.fn(() => []),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isCircleOfPowerActive: vi.fn(() => false),
  };
});

vi.mock('../../services/combat/restoreBalanceState.js', () => ({
  consumeArmedRestoreBalance: vi.fn(async () => null),
  isRestoreBalanceArmed: vi.fn(() => false),
  armRestoreBalance: vi.fn(async () => {}),
  RESTORE_BALANCE_ARMED_KEY: 'restoreBalanceArmed',
  RESTORE_BALANCE_RANGE_FT: 60,
}));

// Test-event feeder: each button dispatches one SSE-shaped event through the
// real handleEvent the modal passes down (campaign-scoped keys, as production
// Subscriber delivers them). Table-driven — only prompts this file needs.
vi.mock('./Subscriber.jsx', () => {
  const promptEvent = (handleEvent, testId, campaign, data) =>
    React.createElement('button', {
      'data-testid': testId,
      onClick: () => handleEvent({ key: `change-${campaign}-savePrompt-${data.targetName}`, data }),
    });

  const PROMPTS = {
    'sp-rb-disadvantage': {
      promptId: 'rb-dis', targetName: 'testTarget', saveType: 'dex', saveDc: 14,
      disadvantage: true, dcSuccess: 'half', sourceName: 'Fireball',
    },
    'sp-rb-adv-dis': {
      promptId: 'rb-adv-dis', targetName: 'testTarget2', saveType: 'cha', saveDc: 13,
      advantage: true, disadvantage: true, sourceName: 'Symbol',
    },
    'sp-rb-plain': {
      promptId: 'rb-plain', targetName: 'testTarget3', saveType: 'con', saveDc: 12,
      sourceName: 'Toll the Dead',
    },
  };

  function MockSubscriber({ handleEvent, campaignName }) {
    return React.createElement('div', { 'data-testid': 'subscriber', 'data-campaign': campaignName },
      ...Object.entries(PROMPTS).map(([testId, data]) => promptEvent(handleEvent, testId, campaignName, data)),
    );
  }
  return { default: MockSubscriber };
});

// ── Helpers ──

function renderModal(props = {}) {
  return render(
    <SavePromptModal campaignName="test-campaign" characters={[]} activeMapName={null} {...props} />
  );
}

async function openPrompt(testId) {
  fireEvent.click(screen.getByTestId(testId));
  await waitFor(() => {
    expect(screen.getByText(/must make a/i)).toBeInTheDocument();
  });
}

async function rollSave() {
  fireEvent.click(screen.getByRole('button', { name: 'Roll Save' }));
  await waitFor(() => {
    expect(screen.getByText(/^(SAVE SUCCESS|SAVE FAILURE)$/)).toBeInTheDocument();
  });
}

// The total renders as: Total: <strong>{total}</strong> vs DC {dc} — split
// across elements, so match the owning <p> by its full textContent.
function expectTotalLine(total, dc) {
  const line = screen.getByText((_content, element) =>
    element?.tagName === 'P' && element.textContent === `Total: ${total} vs DC ${dc}`);
  expect(line).toBeInTheDocument();
}

describe('SavePromptModal — Restore Balance (CLA-295, Q2)', () => {
  beforeEach(() => {
    setupDefaults(rollD20, computeAuraBonus, getRuntimeValue);
    vi.mocked(getCombatSummary).mockReset();
    // clearAllMocks does not reset implementations — pin the no-holder default.
    consumeArmedRestoreBalance.mockResolvedValue(null);
  });
  afterEach(cleanupDefaults);

  it('folds a disadvantaged save to ONE normal d20 when an armed holder consumes — exact consult arguments', async () => {
    // Dice discriminate the fold: standing disadvantage keeps min(18, 5) = 5 →
    // FAILURE; the consumed face rolls ONE die (18) → SUCCESS ≥ DC 14.
    rollD20.mockReturnValueOnce(18).mockReturnValueOnce(5);
    vi.mocked(getCombatSummary).mockReturnValue({ creatures: [{ name: 'testTarget' }] });
    consumeArmedRestoreBalance.mockResolvedValue('AberrantSorcerer');

    renderModal();
    await openPrompt('sp-rb-disadvantage');
    await rollSave();

    expect(consumeArmedRestoreBalance).toHaveBeenCalledWith(
      'test-campaign', { creatures: [{ name: 'testTarget' }] }, 'testTarget', 'Fireball', 'save',
    );
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(screen.getByText('SAVE SUCCESS')).toBeInTheDocument();
    expect(screen.queryByText('SAVE FAILURE')).not.toBeInTheDocument();
    expectTotalLine(18, 14);
    // Net face: single die, NO mode label (the pre-roll badge stays as an
    // honest input — the #453 offset doctrine's badge/net split).
    expect(screen.getByText('d20 (18) + 0')).toBeInTheDocument();
  });

  it('keeps the disadvantaged face when no armed holder consumes — two dice, min kept, reaction stays armed', async () => {
    rollD20.mockReturnValueOnce(18).mockReturnValueOnce(5);

    renderModal();
    await openPrompt('sp-rb-disadvantage');
    await rollSave();

    expect(consumeArmedRestoreBalance).toHaveBeenCalled();
    expect(rollD20).toHaveBeenCalledTimes(2);
    expect(screen.getByText('SAVE FAILURE')).toBeInTheDocument();
    expect(screen.queryByText('SAVE SUCCESS')).not.toBeInTheDocument();
    expectTotalLine(5, 14);
    expect(screen.getByText('d20 (18, 5) + 0 (Disadvantage)')).toBeInTheDocument();
  });

  it('never consults Restore Balance when both explicit flags already offset to a plain d20 — an unaffected roll never spends the reaction', async () => {
    // The offset face consumes ONLY the first die (16 ≥ DC 13 → SUCCESS); a
    // two-dice mutant or a consulted fold would change these bytes.
    rollD20.mockReturnValueOnce(16).mockReturnValueOnce(6);
    // Armed — but the roll is already plain, so the reaction is never asked.
    consumeArmedRestoreBalance.mockResolvedValue('AberrantSorcerer');

    renderModal();
    await openPrompt('sp-rb-adv-dis');
    await rollSave();

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(screen.getByText('SAVE SUCCESS')).toBeInTheDocument();
    expectTotalLine(16, 13);
    expect(screen.getByText('d20 (16) + 0')).toBeInTheDocument();
  });

  it('never consults Restore Balance for a plain save', async () => {
    rollD20.mockReturnValue(15);

    renderModal();
    await openPrompt('sp-rb-plain');
    await rollSave();

    expect(consumeArmedRestoreBalance).not.toHaveBeenCalled();
    expect(rollD20).toHaveBeenCalledTimes(1);
    expect(screen.getByText('SAVE SUCCESS')).toBeInTheDocument();
    expectTotalLine(15, 12);
    expect(screen.getByText('d20 (15) + 0')).toBeInTheDocument();
  });
});
