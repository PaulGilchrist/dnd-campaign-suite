// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Side-effect behavioral tests for CharActionModals internal handlers.
//
// Scope — observable side effects of two async handlers defined inside
// CharActionModals.jsx (not exported separately):
//   - handleInvokeDuplicityConfirm: stores the selected allies as advantage
//     targets, logs the ability use, dispatches buffs-updated, closes modal
//   - handleHealingIllusionConfirm: filters the buff out of activeBuffs,
//     clears invokeDuplicityAdvantageTargets, sets target HP (heal = caster
//     level, capped at max; self-cast cap comes from playerStats.hitPoints),
//     logs healing via SSE, closes modal; unresolved target HP refuses loudly
//     with zero writes (NaN-GATE W2(c) no-fallback law)
//   - an empty Invoke Duplicity selection closes with zero writes and zero
//     logs (the handler's defensive early-return branch)
//   - both pickers' skip lanes close with zero writes and zero logs
//
// Rendering / display tests for these handlers are in
// CharActionModals.internal-handlers.test.jsx and
// CharActionModals.helper-modals.test.jsx. Handler callback wiring for all
// other modals lives in CharActionModals.handlers.test.jsx,
// CharActionModals.target-selection-handlers.test.jsx, and
// CharActionModals.secondary-targets.test.jsx.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CharActionModals from './CharActionModals.jsx';
import { createBaseProps } from './CharActionModals.test-utils.jsx';

const { setRuntimeValue, getStore } = await import('../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../services/ui/logService.js');
const { logHealingToSSE } = await import('../../services/automation/common/healingRoll.js');

// ── Mocks ──
// Only the services whose behavior these flows exercise (or that run at
// mount) plus the two modal surfaces these tests click are mocked. All
// other modals in the import chain load for real but never mount because
// their modalState keys are absent. The picker mocks are trimmed to the
// surface this file drives (target selection / confirm / skip); the real
// modals' own contracts belong to their component tests.

vi.mock('../../hooks/runtime/useRuntimeState.js', () => {
  const store = new Map();
  return {
    getStore: vi.fn(() => store),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn((character, key, campaign) => {
      const k = `${character}:${key}:${campaign}`;
      return store.get(k) ?? null;
    }),
    setRuntimeValue: vi.fn(async (character, key, value, campaign) => {
      const k = `${character}:${key}:${campaign}`;
      store.set(k, value);
      return value;
    }),
  };
});
vi.mock('../../services/automation/common/healingRoll.js', () => ({
  logHealingToSSE: vi.fn(),
}));
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
  default: function TestModal({ targets, onTargetSelected, onSkip }) {
    return (
      <div data-testid="secondary-target-modal">
        {targets.map((target, i) => (
          <label key={i} data-testid={`secondary-target-${target.name}`} onClick={() => onTargetSelected(target.name)}>
            {target.name}
          </label>
        ))}
        <button data-testid="secondary-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));
vi.mock('./modals/shared/CreatureSelectionModal.jsx', () => ({
  // Deterministic stand-in for the real picker: confirm emits every rendered
  // target name at once (the real modal emits its checked set).
  default: function TestModal({ targets, onConfirm, onSkip }) {
    return (
      <div data-testid="creature-selection-modal">
        <button data-testid="creature-confirm" onClick={() => onConfirm(targets.map(t => t.name))}>Confirm</button>
        <button data-testid="creature-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));

// ── Helpers ──

// Seed the mocked runtime store directly so seeding does not pollute the
// setRuntimeValue call log these tests assert against.
function seed(character, key, value, campaign = 'test-campaign') {
  getStore().set(`${character}:${key}:${campaign}`, value);
}

function renderWithModalState(modalState, { playerStats = { name: 'Test Character' }, characters = [] } = {}) {
  const setModalState = vi.fn();
  render(<CharActionModals
    {...createBaseProps({})}
    playerStats={playerStats}
    campaignName="test-campaign"
    characters={characters}
    modalState={modalState}
    setModalState={setModalState}
  />);
  return setModalState;
}

// ── Tests ──

describe('CharActionModals — Invoke Duplicity and Healing Illusion handlers', () => {
  beforeEach(() => {
    // restoreAllMocks undoes the previous test's vi.spyOn(window/console)
    // spies; clearAllMocks resets the module mocks' call logs.
    vi.restoreAllMocks();
    vi.clearAllMocks();
    getStore().clear();
  });

  describe('handleInvokeDuplicityConfirm', () => {
    it('stores the selected allies as advantage targets, logs the ability use, dispatches buffs-updated, and closes the modal', async () => {
      const dispatchSpy = vi.spyOn(window, 'dispatchEvent');
      const setModalState = renderWithModalState(
        { invokeDuplicityModal: { action: {}, playerStats: { name: 'Test Character' } } },
        { playerStats: { name: 'Test Character' }, characters: [{ name: 'Ally1', type: 'humanoid', size: 'M', currentHp: 30, maxHp: 50 }] },
      );

      fireEvent.click(screen.getByTestId('creature-confirm'));

      await waitFor(() => {
        expect(setRuntimeValue).toHaveBeenCalledWith(
          'Test Character',
          'invokeDuplicityAdvantageTargets',
          ['Ally1'],
          'test-campaign',
        );
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
          type: 'ability_use',
          characterName: 'Test Character',
          abilityName: 'Improved Duplicity',
          description: expect.stringContaining('Ally1'),
        }));
        expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'buffs-updated' }));
        expect(setModalState).toHaveBeenCalledWith({ invokeDuplicityModal: null });
      });
    });

    it('closes with zero writes and zero logs when the selection is empty', async () => {
      // Defensive early-return branch: no allies selected → close only, the
      // runtime store and the campaign log stay untouched.
      const setModalState = renderWithModalState(
        { invokeDuplicityModal: { action: {}, playerStats: { name: 'Test Character' } } },
        { playerStats: { name: 'Test Character' }, characters: [] },
      );

      fireEvent.click(screen.getByTestId('creature-confirm'));

      await waitFor(() => {
        expect(setModalState).toHaveBeenCalledWith({ invokeDuplicityModal: null });
      });
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  describe('handleHealingIllusionConfirm', () => {
    it('removes only the Healing Illusion buff, heals the ally by caster level capped at max, clears duplicity targets, logs the heal, and closes the modal', async () => {
      seed('Caster', 'activeBuffs', [{ name: 'Bless' }, { name: 'Healing Illusion' }]);
      // NaN-GATE W2(c): the heal resolves the target's HP from the runtime
      // store — an EXPLICITLY stored 0 HP is honest (the retired `||` fold
      // fabricated it from the characters/combat-summary legs, then 0).
      seed('Target1', 'hitPoints', 100);
      seed('Target1', 'currentHitPoints', 0);
      const setModalState = renderWithModalState(
        { healingIllusionModal: { action: { name: 'Healing Illusion' }, playerStats: { name: 'Caster', level: 5 } } },
        { playerStats: { name: 'Caster', level: 5 }, characters: [{ name: 'Target1', maxHp: 100 }] },
      );

      fireEvent.click(screen.getByTestId('secondary-target-Target1'));

      await waitFor(() => {
        // Buff filter must keep unrelated buffs and drop only this one
        expect(setRuntimeValue).toHaveBeenCalledWith('Caster', 'activeBuffs', [{ name: 'Bless' }], 'test-campaign');
        // Healing Illusion ends the duplicity advantage as well
        expect(setRuntimeValue).toHaveBeenCalledWith('Caster', 'invokeDuplicityAdvantageTargets', [], 'test-campaign');
        // Stored 0 HP + level 5 heal, capped by the stored maxHp (100)
        expect(setRuntimeValue).toHaveBeenCalledWith('Target1', 'currentHitPoints', 5, 'test-campaign');
        expect(logHealingToSSE).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
          targetName: 'Target1',
          sourceName: 'Healing Illusion',
          healingName: 'Healing Illusion',
          actualHeal: 5,
          newHp: 5,
          maxHp: 100,
        }));
        expect(setModalState).toHaveBeenCalledWith({ healingIllusionModal: null });
      });
    });

    it('refuses loudly with zero writes when the target runtime HP is unresolved (NaN-GATE W2(c))', async () => {
      seed('Caster', 'activeBuffs', [{ name: 'Healing Illusion' }]);
      // No hitPoints/currentHitPoints seeded for Target1 — the unresolved
      // face the retired fold used to paper over with fabricated values.
      const setModalState = renderWithModalState(
        { healingIllusionModal: { action: { name: 'Healing Illusion' }, playerStats: { name: 'Caster', level: 5 } } },
        { playerStats: { name: 'Caster', level: 5 }, characters: [{ name: 'Target1', maxHp: 100 }] },
      );
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      fireEvent.click(screen.getByTestId('secondary-target-Target1'));

      await waitFor(() => {
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          expect.stringContaining('[CharActionModals] Refusing Healing Illusion heal for Target1'),
        );
      });
      // Zero writes: no HP write, no buff removal, no close — the modal
      // stays open for a re-confirm after GM repair of the target HP.
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(logHealingToSSE).not.toHaveBeenCalled();
      expect(setModalState).not.toHaveBeenCalledWith({ healingIllusionModal: null });
    });

    it('caps self-healing at playerStats.hitPoints, not the characters entry', async () => {
      seed('Caster', 'activeBuffs', [{ name: 'Healing Illusion' }]);
      seed('Caster', 'currentHitPoints', 48);
      const setModalState = renderWithModalState(
        { healingIllusionModal: { action: { name: 'Healing Illusion' }, playerStats: { name: 'Caster', level: 3, hitPoints: 50 } } },
        { playerStats: { name: 'Caster', level: 3, hitPoints: 50 }, characters: [{ name: 'Caster', maxHp: 100 }] },
      );

      fireEvent.click(screen.getByTestId('secondary-target-Caster'));

      await waitFor(() => {
        // 48 + 3 would exceed 50, and self max HP must come from
        // playerStats.hitPoints (50), not the characters entry (100)
        expect(setRuntimeValue).toHaveBeenCalledWith('Caster', 'currentHitPoints', 50, 'test-campaign');
        expect(logHealingToSSE).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
          targetName: 'Caster',
          actualHeal: 2,
          newHp: 50,
          maxHp: 50,
        }));
        expect(setModalState).toHaveBeenCalledWith({ healingIllusionModal: null });
      });
    });
  });

  describe('skip lanes', () => {
    // Both pickers' skip lanes are pure close arrows in SecondaryModals.jsx:
    // the buff must stay in place, no advantage targets granted, nothing
    // logged. Asserted as ZERO runtime writes (the blanket form subsumes the
    // per-key negatives and survives key renames).
    it.each([
      {
        label: 'Invoke Duplicity',
        modalState: { invokeDuplicityModal: { action: {}, playerStats: { name: 'Test Character' } } },
        skipTestId: 'creature-skip',
        closeArg: { invokeDuplicityModal: null },
      },
      {
        label: 'Healing Illusion',
        modalState: { healingIllusionModal: { action: { name: 'Healing Illusion' }, playerStats: { name: 'Caster', level: 5 } } },
        skipTestId: 'secondary-skip',
        closeArg: { healingIllusionModal: null },
      },
    ])('$label skip closes the modal with zero writes and zero logs', async ({ modalState, skipTestId, closeArg }) => {
      const setModalState = renderWithModalState(modalState);

      fireEvent.click(screen.getByTestId(skipTestId));

      await waitFor(() => {
        expect(setModalState).toHaveBeenCalledWith(closeArg);
      });
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
      expect(logHealingToSSE).not.toHaveBeenCalled();
    });
  });
});