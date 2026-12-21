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
// PC-prompt sibling seam (saveProcessing .grantSaveVariantClause) carries the
// same class treatment in saveProcessing.ma1878-demogorgon-gaze.test.js.
// Q3 LADDER (2026-11-29, owner ruling — AGENTS.md 'Duration policy'): the
// emitted marker is sweepClassForRounds(variant.rounds) — the Demogorgon
// rounds:2 face is SUB-MINUTE class 1 (NO marker key, byte-parity emission;
// the real-table no-drain proof below) and the Satyr rounds:10 face carries
// until:'combat' (fey-melody lane). N4 ORDERING FIX: the loud refusal is
// hoisted to the TOP of resolveSaveFailGrant — a broken-bytes variant now
// rejects BEFORE applySaveFailConditions grants its conditions (the
// zero-partial-state legs below audit conditions AND grant logs behind the
// refusal).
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
    getAllStoreKeys: vi.fn(() => [...new Set(Object.keys(store).map(k => k.split('.')[0]))]),
  };
});
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: runtime.getRuntimeValue,
  setRuntimeValue: runtime.setRuntimeValue,
  getAllStoreKeys: runtime.getAllStoreKeys,
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({ sendSavePrompt: vi.fn() }));
vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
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
  getCurrentCombatRound: () => 1,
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
  // Mirror of the real universal-ladder classifier + copy (lane C); the
  // exhaustive ladder proofs live in expirationQueue.test.js and the
  // real-table no-drain leg below rides the importActual seam table.
  sweepClassForRounds: (rounds) => {
    if (!Number.isFinite(rounds)) return undefined;
    if (rounds < 10) return undefined;
    if (rounds < 600) return 'combat';
    if (rounds < 14400) return 'rest';
    return 'longRest';
  },
  sweepClassEarlyEndCopy: (until) => {
    if (until === 'combat') return 'a new combat or a rest ends it earlier';
    if (until === 'rest') return 'a rest ends it earlier';
    if (until === 'longRest') return 'a long rest ends it earlier';
    return null;
  },
}));

// The real-table no-drain leg feeds the PRODUCED stamp through the REAL
// expirationQueue (vi.importActual); its clearExpirationEffects import goes
// through this spy so the heavy ~45-handler consumer never loads
// (saveProcessing.euphoria-breath pattern).
const clearExpirationEffects = vi.hoisted(() => vi.fn());
vi.mock('../../../../services/rules/effects/clearExpirationEffects.js', () => ({
  clearExpirationEffects: (...args) => clearExpirationEffects(...args),
  registerExpiryLegHandler: vi.fn(),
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
import { addEntry } from '../../../../services/ui/logService.js';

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

  it('failed save arms the AUTHORED finite clock UNCHANGED: exact addExpiration bytes rounds:2, never the deleted ?? 10, and NO until marker (Q3-ladder sub-minute class 1)', async () => {
    const { getByText } = renderVariant(BEGUILING);
    fireEvent.click(getByText('Confirm'));

    await waitFor(() => expect(expirations.current).toHaveLength(1));
    // Q3 LADDER (owner ruling 2026-11-29, AGENTS.md 'Duration policy'): the
    // marker is sweepClassForRounds(2) = UNDEFINED — sub-minute class 1,
    // plain finite count, the until key is never written (byte-parity with
    // the pre-ladder pin; only the law basis moved off B7b).
    expect(expirations.current[0]).toEqual({
      attackerName: 'Demogorgon 1',
      targetName: 'Thug 1',
      campaignName: 'test-campaign',
      rounds: 2,
      effects: [{ type: 'condition', condition: 'stunned' }],
    });
    expect(expirations.current[0]).not.toHaveProperty('until');
    // Class-1 real-table proof: a plain finite stamp drains at NO sweep seam.
    const { entryDrainsAtSweepSeam } = await vi.importActual('../../../../services/rules/effects/expirationQueue.js');
    for (const seam of ['newCombat', 'shortRest', 'longRest']) {
      expect(entryDrainsAtSweepSeam(expirations.current[0], seam)).toBe(false);
    }
    expect(consoleSpy).not.toHaveBeenCalledWith(expect.stringContaining('armed save variant without a finite'), expect.anything());
    expect(applyDamageToTarget).not.toHaveBeenCalled(); // damageless variant row
  });

  // The grant runs inside the async resolveNpcTarget chain — the loud throw
  // surfaces as the picker's onConfirm rejection (asserted here so it is
  // never an unhandled rejection). No clock is ever fabricated.
  // N4 ORDERING FIX legs (2026-11-29): the guard was hoisted to the TOP of
  // resolveSaveFailGrant, so a broken-bytes variant refuses BEFORE
  // applySaveFailConditions/:legs land any condition write — zero partial
  // state (no clock, no activeConditions, no `condition applied` log). Pre-
  // fix, these same legs granted stunned and THEN threw clockless.
  it.each([
    ['absent rounds byte', (v) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'rounds'))],
    ['non-numeric rounds byte', (v) => ({ ...v, rounds: '2' })],
    ['null rounds byte', (v) => ({ ...v, rounds: null })],
  ])('armed saveVariant with %s rejects LOUD with ZERO partial state (no clock, no condition, no grant log)', async (_label, breakRounds) => {
    const broken = breakRounds(BEGUILING);
    const { getByText } = renderVariant(broken);
    fireEvent.click(getByText('Confirm'));

    await expect(confirmLane.promise).rejects.toThrow(/finite rounds clock byte/);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining('armed save variant without a finite authored rounds clock'),
      broken,
    );
    expect(expirations.current).toHaveLength(0); // never the retired ?? 10 fabrication
    expect(runtime.store['Thug 1.activeConditions'] ?? []).toEqual([]); // N4: conditions never granted behind the refusal
    expect(runtime.store['Thug 1.activeConditionMeta'] ?? null).toBeNull();
    expect(addEntry.mock.calls.filter(([, e]) => e && e.type === 'condition' && e.action === 'applied')).toHaveLength(0);
  });
});
