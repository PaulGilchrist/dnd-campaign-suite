// @maintained-by-ai 2026-11-29
// MA-1436 lane-1 facet-C — the GM-chosen save-variant expiration clock
// (SaveAttackAoeModal.applySaveVariantClockGrant). The lenient
// `saveVariant.rounds ?? 10` default is DELETED (it was unreachable: every
// disk save-variant row stamps rounds — Demogorgon Gaze 2, Satyr Fey Melody
// 10 — so it only ever masked a producer that lost its authored clock):
// • genuinely-finite sub-minute clocks are policy-legal (AGENTS duration
//   policy: <1 minute converts to rounds) and pass through UNCHANGED — the
//   disk-driven Demogorgon rounds:2 leg below;
// • an armed variant whose rounds byte is absent/non-finite throws LOUD at
//   the fail-grant seam (no-fallbacks law: console.error + reject, never a
//   fabricated clock) — the broken-bytes legs below, observed on the picker's
//   onConfirm Promise (the grant runs inside the async resolveNpcTarget
//   chain, so the throw surfaces as a rejection — asserted, not swallowed).
// The Satyr finite rounds:10 face stays owned by
// SaveAttackAoeModal.fey-melody-variant.test.jsx (real disk variants); the
// PC-prompt sibling seam (saveProcessing.js:562) is a NEW QUEUE site outside
// this lane's file set.
import { render, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';
import monstersData from '../../../../../public/data/monsters.json';

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
  rollExpression: vi.fn((f) => (f ? { total: 10, rolls: [], modifier: 0 } : null)),
  rollExpressionMaximized: vi.fn((f) => (f ? { total: 10, rolls: [], modifier: 0 } : null)),
}));
vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({ resolveScaling: vi.fn(() => null) }));

const runtime = vi.hoisted(() => {
  const store = {};
  return {
    store,
    getRuntimeValue: vi.fn((k, p) => store[`${k}.${p}`] ?? null),
    setRuntimeValue: vi.fn((k, p, v) => { store[`${k}.${p}`] = v; }),
  };
});
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: runtime.getRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({ sendSavePrompt: vi.fn() }));
vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
  computeDamageAfterSave: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));
vi.mock('../../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));
vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Demogorgon 1', type: 'npc', currentHp: 406, maxHp: 406, saveBonuses: {}, resistances: [], immunities: [] },
      // −19 WIS vs DC 23 fails on ANY roll (the variant is chosen, no dice law needed).
      { name: 'Thug 1', type: 'npc', currentHp: 999, maxHp: 999, saveBonuses: { wisdom: -19 }, resistances: [], immunities: [] },
    ],
  })),
  setCombatSummaryCache: vi.fn(),
}));
vi.mock('../../../../hooks/useAllySelection.js', () => ({ getAllyList: vi.fn(() => null) }));
vi.mock('../../../../services/automation/common/damageRollback.js', () => ({ storeSpellLastAttack: vi.fn(), addTargetResult: vi.fn() }));
vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
  isDistanceInRange: vi.fn(() => true),
}));
vi.mock('../../../../services/rules/features/sleepService.js', () => ({ stageSleepTargets: vi.fn() }));

const expirations = vi.hoisted(() => ({ current: [] }));
vi.mock('../../../../services/rules/effects/expirationQueue.js', () => ({
  addExpiration: vi.fn((arg) => { expirations.current.push(arg); }),
}));

// Stub that EXPOSES the picker's onConfirm Promise so the async-chain throw
// is assertable as a rejection instead of an unhandled window rejection.
const confirmLane = vi.hoisted(() => ({ promise: null }));
vi.mock('./CreatureSelectionModal.jsx', () => ({
  default: ({ targets, onConfirm }) => (
    <button
      className="sp-roll-btn"
      type="button"
      onClick={() => { confirmLane.promise = onConfirm(targets.map(t => t.name)); }}
    >
      Confirm
    </button>
  ),
}));

import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';

const GAZE = monstersData.find(m => m.index === 'demogorgon').actions.find(a => a.name === 'Gaze');
const BEGUILING = GAZE.variants.find(v => v.key === 'beguiling');

let randomSpy, consoleSpy;
beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  expirations.current = [];
  confirmLane.promise = null;
  randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
  consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  randomSpy.mockRestore();
  consoleSpy.mockRestore();
});

function renderVariant(saveVariant) {
  return render(
    <SaveAttackAoeModal
      action={GAZE}
      playerStats={{ name: 'Demogorgon 1' }}
      campaignName="test-campaign"
      damage={null}
      damageType={null}
      saveType={GAZE.save_type}
      saveDc={GAZE.save_dc}
      dcSuccess={BEGUILING.dc_success}
      excludeNames={['Demogorgon 1']}
      rangeGateFt={120}
      storeLastAttack={false}
      saveConditions={BEGUILING.conditions}
      conditionDurationNote={BEGUILING.duration_note}
      saveVariant={saveVariant}
      onClose={vi.fn()}
    />
  );
}

describe('MA-1436 lane-1 save-variant clock (rounds ?? 10 deleted)', () => {
  it('disk canary: Demogorgon Beguiling Gaze authors a GENUINELY FINITE rounds:2 clock (<1 minute ⇒ policy-legal round countdown)', () => {
    expect(GAZE.save_dc).toBe(23);
    expect(GAZE.save_type).toBe('Wisdom');
    expect(BEGUILING.conditions).toEqual(['stunned']);
    expect(BEGUILING.rounds).toBe(2);
  });

  it('failed save arms the AUTHORED finite clock UNCHANGED: exact addExpiration bytes rounds:2, never the deleted ?? 10, and NO until marker on a finite clock', async () => {
    const { getByText } = renderVariant(BEGUILING);
    fireEvent.click(getByText('Confirm'));

    await waitFor(() => expect(expirations.current).toHaveLength(1));
    expect(expirations.current[0]).toEqual({
      attackerName: 'Demogorgon 1',
      targetName: 'Thug 1',
      campaignName: 'test-campaign',
      rounds: 2,
      effects: [{ type: 'condition', condition: 'stunned' }],
    });
    expect(expirations.current[0]).not.toHaveProperty('until');
    expect(consoleSpy).not.toHaveBeenCalledWith(expect.stringContaining('armed save variant without a finite'), expect.anything());
    expect(applyDamageToTarget).not.toHaveBeenCalled(); // damageless variant row
  });

  // The grant runs inside the async resolveNpcTarget chain — the loud throw
  // surfaces as the picker's onConfirm rejection (asserted here so it is
  // never an unhandled rejection). No clock is ever fabricated.
  it.each([
    ['absent rounds byte', (v) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'rounds'))],
    ['non-numeric rounds byte', (v) => ({ ...v, rounds: '2' })],
    ['null rounds byte', (v) => ({ ...v, rounds: null })],
  ])('armed saveVariant with %s rejects LOUD and arms ZERO clock', async (_label, breakRounds) => {
    const broken = breakRounds(BEGUILING);
    const { getByText } = renderVariant(broken);
    fireEvent.click(getByText('Confirm'));

    await expect(confirmLane.promise).rejects.toThrow(/finite rounds clock byte/);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('armed save variant without a finite authored rounds clock'),
      broken,
    );
    expect(expirations.current).toHaveLength(0); // never the retired ?? 10 fabrication
  });
});
