// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-20
// SavePromptModal — B1-3 (owner ruling 2026-12-20, resistance-ruleset-aware):
// the 2014/5e Resistance d4-to-one-save at the save-prompt roll seam.
//
// Owned HERE:
// - The armed te ('resistance_save_bonus' on the target) folds its d4 into the
//   save total with the '+N [Resistance]' breakdown token (the bless/bane
//   effect-die idiom) — and the once-then-ends lifecycle fires at the SAME
//   seam: the te row is stripped, the caster's Resistance concentration ends,
//   the honest end row lands.
// - The consume gate is (target, effect)-keyed: a foreign target's armed row
//   and the 2024 lane's 'resistance_damage_reduction' te on the SAME target
//   fold NOTHING and write NOTHING (the 2024 damage-reduction lane never arms
//   this te — byte-inert by design).
//
// Covered ELSEWHERE — do not re-add here:
// - The apply-side contract (te registration + concentration + backstop clock)
//   ......... resistanceHandler.test.js (applyResistanceSaveBonus)
// - The cast lane routing (gate effectMode + single-stage 5e flow)
//   ......... spellGates/useTwoStageHandlers.resistance.test.js
// - Unarmed saves in general (the bonus-fold arithmetic with no resistance te)
//   ......... .bonuses.test.jsx (every leg there runs unarmed on this lane)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import SavePromptModal from './SavePromptModal.jsx';
import { rollD20, rollExpression } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { getAllyList } from '../../hooks/useAllySelection.js';
import { addEntry } from '../../services/ui/logService.js';
import storage from '../../services/ui/storage.js';
import * as circleOfPowerHandler from '../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { setupDefaults, cleanupDefaults, createCharacter } from './SavePromptModal.test-utils.jsx';

// ── Mocks (the .bonuses.test.jsx set — the resistanceHandler graph resolves
// against the same keys; the real consume runs here, its unit contract lives
// in resistanceHandler.test.js) ──

vi.mock('../../services/ui/utils.js', () => ({
  default: {
    getName: (name) => name || 'Unknown',
  },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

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

// One CON save prompt (DC 12) on 'testTarget' — the roll-seam subject.
vi.mock('./Subscriber.jsx', () => {
  function MockSubscriber({ handleEvent, campaignName }) {
    return React.createElement(
      'div',
      { 'data-testid': 'subscriber', 'data-campaign': campaignName },
      React.createElement('button', {
        'data-testid': 'subscriber-trigger',
        onClick: () => handleEvent({
          key: `change-${campaignName}-savePrompt-testTarget`,
          data: { promptId: 'resistance-prompt-1', targetName: 'testTarget', saveType: 'con', saveDc: 12, disadvantage: false },
        }),
      }),
    );
  }
  return { default: MockSubscriber };
});

// ── Helpers ──

const TARGET_CHAR = createCharacter('testTarget');

function renderModal() {
  render(
    <SavePromptModal
      campaignName="test-campaign"
      characters={[TARGET_CHAR]}
      activeMapName={null}
    />
  );
}

/** Route store reads through a `${name}.${key}` table; everything else null. */
function mockStore(reads) {
  getRuntimeValue.mockImplementation((name, key) => reads[`${name}.${key}`] ?? null);
}

async function triggerAndRoll() {
  fireEvent.click(screen.getByTestId('subscriber-trigger'));
  await screen.findByTestId('active-save-prompt');
  fireEvent.click(screen.getByRole('button', { name: 'Roll Save' }));
  await screen.findByText('SAVE SUCCESS');
  return {
    total: document.querySelector('.sp-result-total strong').textContent,
    breakdown: document.querySelector('.sp-result-breakdown').textContent,
  };
}

describe('SavePromptModal — B1-3 Resistance d4-to-one-save (2014/5e lane)', () => {
  beforeEach(() => {
    setupDefaults(rollD20, computeAuraBonus, getRuntimeValue);
    // rollExpression has no default: it may only return a die when the armed
    // resistance te exists (the consume's gate) — a leak must be impossible.
    vi.mocked(rollExpression).mockReset();
    vi.mocked(circleOfPowerHandler.isCircleOfPowerActive).mockReturnValue(false);
    vi.mocked(getCombatSummary).mockReturnValue({ creatures: [] });
    vi.mocked(getAllyList).mockReturnValue([]);
  });
  afterEach(cleanupDefaults);

  it('the armed te folds its d4 into the total (+ token) AND ends the spell at the same seam', async () => {
    const armedRow = { target: 'testTarget', effect: 'resistance_save_bonus', source: 'Cleric', duration: 'concentration' };
    const foreignBlessRow = { target: 'Bard', effect: 'bless_bonus', source: 'Cleric', duration: 'concentration' };
    mockStore({ 'campaign.targetEffects': [armedRow, foreignBlessRow] });
    rollExpression.mockReturnValue({ total: 3, rolls: [3] });
    // The caster holds Resistance concentration — it must end with the spell.
    const summary = { creatures: [{ name: 'Cleric', concentration: { spell: 'Resistance', dc: 10 } }] };
    vi.mocked(getCombatSummary).mockReturnValue(summary);

    renderModal();
    const result = await triggerAndRoll();

    // Base CON +3 (getAbilitySaveBonus stub) + the d4 3 = +6; d20 15 → 21.
    expect(result.total).toBe('21');
    expect(result.breakdown).toBe('d20 (15) + 6 +3 [Resistance]');
    expect(rollExpression).toHaveBeenCalledTimes(1);
    expect(rollExpression).toHaveBeenCalledWith('1d4');

    // Once-then-ends: the armed row is stripped (the foreign bless row
    // survives — the (target, effect)-keyed gate), the bucket write goes
    // through the canonical drain-to-evict writer.
    expect(setRuntimeValue).toHaveBeenCalledWith(
      'campaign', 'targetEffects', [foreignBlessRow], 'test-campaign', true
    );

    // The caster's Resistance concentration ends; the summary persists.
    expect(summary.creatures[0].concentration).toBeNull();
    expect(storage.set).toHaveBeenCalledWith('combatSummary', summary, 'test-campaign');

    // The honest end row.
    expect(addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'spell_effect',
      characterName: 'Cleric',
      spellName: 'Resistance',
      targetName: 'testTarget',
      effects: ['Resistance: testTarget added 3 to its CON saving throw — the spell ends.'],
      timestamp: expect.any(Number),
    });
  });

  it('a FOREIGN target\'s armed te folds nothing and writes nothing (target-keyed gate)', async () => {
    mockStore({
      'campaign.targetEffects': [
        { target: 'Orc', effect: 'resistance_save_bonus', source: 'Cleric', duration: 'concentration' },
      ],
    });

    renderModal();
    const result = await triggerAndRoll();

    // Base +3 only — no d4 token, no roll, no te write, no end row.
    expect(result.total).toBe('18');
    expect(result.breakdown).toBe('d20 (15) + 3');
    expect(rollExpression).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('the 2024 lane\'s resistance_damage_reduction te on the SAME target folds nothing (effect-keyed gate)', async () => {
    // The defect class B1-3 fixes: the 2024 damage-reduction te must NEVER
    // fire the 2014 d4 — the two lanes' te keys are disjoint.
    mockStore({
      'campaign.targetEffects': [
        { target: 'testTarget', effect: 'resistance_damage_reduction', source: 'Cleric', duration: 'concentration', chosenType: 'Fire' },
      ],
    });

    renderModal();
    const result = await triggerAndRoll();

    expect(result.total).toBe('18');
    expect(result.breakdown).toBe('d20 (15) + 3');
    expect(rollExpression).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});
