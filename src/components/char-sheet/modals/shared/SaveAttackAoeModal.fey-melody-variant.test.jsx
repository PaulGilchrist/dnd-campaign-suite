// @maintained-by-ai 2026-11-28
// MA-1436: Fey Melody variant picker — the GM-chosen variant threaded via the
// saveVariant prop drives per-variant outcomes on the emanation picker:
// Charming fail = charmed+incapacitated + ONE rounds:10 §37 clock + ZERO
// damage (dc_success none, no formula); Frightening fail = full 2d6+3 Psychic
// + frightened only + clock. The saved-target face of both variants (nothing
// granted / HALF damage, clock inert via the success short-circuit) rides the
// mixed-confirm Bandit 2 leg inside each test. The chooserless-row guardrail
// (saveVariant falsy → condition granted, NO clock) is pinned by the sibling
// SaveAttackAoeModal.kraken-toxic-ink.test.jsx (MA-1058 harness mirrored
// here).
// Q3 LADDER (2026-11-29, owner ruling — AGENTS.md 'Duration policy'): the
// emitted marker is sweepClassForRounds(variant.rounds) — rounds:10 = 1
// minute ⇒ until:'combat'. The pre-ladder 'no until marker' pins are
// RETIRED: both clock pins now demand the exact {rounds:10, until:'combat'}
// bytes, and the whichever-first legs below drive the PRODUCED stamp through
// the REAL expirationQueue seam table (drains at newCombat/shortRest/
// longRest; count matures at EXACTLY appliedRound+10 — the earlier seam
// wins).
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

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
  sendSavePrompt: vi.fn(),
}));
vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
  computeDamageAfterSave: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
  computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
  hasEvasionForSave: vi.fn(() => false),
  normalizeSaveType: vi.fn((t) => t),
}));
vi.mock('../../../../services/ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));

// Mixed-confirm seam: Bandit 1 always FAILS (−19 vs DC 14, any roll),
// Bandit 2 saves vs fails per summaryCfg — pins per-target discrimination.
const summaryCfg = vi.hoisted(() => ({ b1Wis: -19, b2Wis: 19 }));
vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'Satyr Revelmaster 1', type: 'npc', currentHp: 82, maxHp: 82, saveBonuses: {}, resistances: [], immunities: [] },
      { name: 'Bandit 1', type: 'npc', currentHp: 999, maxHp: 999, saveBonuses: { wisdom: summaryCfg.b1Wis }, resistances: [], immunities: [] },
      { name: 'Bandit 2', type: 'npc', currentHp: 999, maxHp: 999, saveBonuses: { wisdom: summaryCfg.b2Wis }, resistances: [], immunities: [] },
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
  // whichever-first legs below ride the REAL importActual seam table.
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

// The whichever-first legs feed the PRODUCED stamp through the REAL
// expirationQueue (vi.importActual); its clearExpirationEffects import goes
// through this spy so the heavy ~45-handler consumer never loads
// (saveProcessing.euphoria-breath pattern).
const clearExpirationEffects = vi.hoisted(() => vi.fn());
vi.mock('../../../../services/rules/effects/clearExpirationEffects.js', () => ({
  clearExpirationEffects: (...args) => clearExpirationEffects(...args),
  registerExpiryLegHandler: vi.fn(),
}));

const seenTargets = vi.hoisted(() => ({ current: [] }));
vi.mock('./CreatureSelectionModal.jsx', async () => {
  const { createStaticPickerModal } = await import('./SaveAttackAoeModal.test-utils.jsx');
  return { default: createStaticPickerModal(seenTargets, { header: false }) };
});

import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../../services/ui/logService.js';

const FEY_MELODY = monstersData.find(m => m.index === 'satyr-revelmaster').actions.find(a => a.name === 'Fey Melody');
const byKey = Object.fromEntries(FEY_MELODY.variants.map(v => [v.key, v]));

let randomSpy;
function spyRandom(seq) {
  let i = 0;
  randomSpy = vi.spyOn(Math, 'random').mockImplementation(() => seq[Math.min(i++, seq.length - 1)]);
}
afterEach(() => randomSpy?.mockRestore());

function renderAoe(overrides) {
  return render(
    <SaveAttackAoeModal
      action={FEY_MELODY}
      playerStats={{ name: 'Satyr Revelmaster 1' }}
      campaignName="test-campaign"
      saveType="Wisdom"
      saveDc={FEY_MELODY.save_dc}
      excludeNames={['Satyr Revelmaster 1']}
      rangeGateFt={60}
      storeLastAttack={false}
      onClose={vi.fn()}
      {...overrides}
    />
  );
}

function renderVariant(variant) {
  return renderAoe({
    range: 60,
    damage: variant.damage_dice ?? null,
    damageType: variant.damage_dice ? variant.damage_type : null,
    dcSuccess: variant.dc_success,
    titleOverride: '60-ft Radius (GM positions tokens; selection advisory)',
    saveConditions: variant.conditions,
    conditionDurationNote: variant.duration_note,
    saveVariant: variant,
  });
}

async function confirmPicker(getByText) {
  await waitFor(() => expect(seenTargets.current.length).toBe(2));
  fireEvent.click(getByText('Confirm'));
  await waitFor(() => expect(addEntry).toHaveBeenCalled());
}

const clocksFor = name => expirations.current.filter(e => e.targetName === name);
const damageCallsFor = name => applyDamageToTarget.mock.calls.filter(c => c[1] === name);

beforeEach(() => {
  vi.clearAllMocks();
  Object.keys(runtime.store).forEach(k => delete runtime.store[k]);
  seenTargets.current = [];
  expirations.current = [];
  summaryCfg.b1Wis = -19;
  summaryCfg.b2Wis = 19;
});

describe('MA-1436 Fey Melody variant picker', () => {
  // Lane-1 (2026-11-29): the modal's `saveVariant.rounds ?? 10` lenient
  // default was unreachable — these REAL disk variants stamp their own
  // finite clocks, which the legs below now pass through unchanged (the
  // absent-key loud-throw + Demogorgon rounds:2 legs live in
  // SaveAttackAoeModal.save-variant-clock.test.jsx).
  it('disk canaries: both Fey Melody variants stamp rounds:10 (no consumer fallback remains)', () => {
    expect(byKey.charming.rounds).toBe(10);
    expect(byKey.frightening.rounds).toBe(10);
  });

  it('Charming FAIL: charmed+incapacitated w/ meta + ONE rounds:10 clock carrying the Q3-ladder until:combat marker, ZERO damage; the saving target gets NOTHING', async () => {
    spyRandom([0.01, 0.01]);
    const { getByText } = renderVariant(byKey.charming);
    await confirmPicker(getByText);

    expect(runtime.store['Bandit 1.activeConditions']).toEqual(['charmed', 'incapacitated']);
    expect(runtime.store['Bandit 1.activeConditionMeta'].charmed).toMatchObject({ dc: 14, source: 'Satyr Revelmaster 1' });
    expect(runtime.store['Bandit 1.activeConditionMeta'].incapacitated).toMatchObject({ dc: 14, source: 'Satyr Revelmaster 1' });

    const clocks = clocksFor('Bandit 1');
    expect(clocks).toHaveLength(1);
    // Q3 LADDER pin flip (owner ruling 2026-11-29, AGENTS.md 'Duration
    // policy'): rounds:10 = 1 minute at 1 round = 6 seconds ⇒ class
    // 'combat'. The pre-ladder 'no until marker' pin is RETIRED — finite
    // count + marker, maturity OR sweep, whichever seam hits first
    // (whichever-first legs at the foot of this lane).
    expect(clocks[0]).toEqual({
      attackerName: 'Satyr Revelmaster 1',
      targetName: 'Bandit 1',
      campaignName: 'test-campaign',
      rounds: 10,
      until: 'combat',
      effects: [
        { type: 'condition', condition: 'charmed' },
        { type: 'condition', condition: 'incapacitated' },
      ],
    });

    // ZERO damage leg: no applyDamage anywhere, no positive save-damage log.
    expect(applyDamageToTarget).not.toHaveBeenCalled();
    const logs = addEntry.mock.calls.map(c => c[1]);
    expect(logs.filter(e => e.rollType === 'save-damage' && (e.finalDamage ?? 0) > 0)).toHaveLength(0);

    // Mixed-confirm: Bandit 2 saved (dc_success none) — nothing granted.
    expect(runtime.store['Bandit 2.activeConditions'] ?? null).toBeNull();
    expect(clocksFor('Bandit 2')).toHaveLength(0);
  });

  it('Frightening FAIL: full damage + frightened ONLY + clock; saving target takes HALF, no condition, no clock', async () => {
    spyRandom([0.01, 0.01]);
    const { getByText } = renderVariant(byKey.frightening);
    await confirmPicker(getByText);

    expect(runtime.store['Bandit 1.activeConditions']).toEqual(['frightened']);
    expect(runtime.store['Bandit 1.activeConditionMeta'].frightened).toMatchObject({ dc: 14, source: 'Satyr Revelmaster 1' });
    expect(damageCallsFor('Bandit 1')).toEqual([
      [expect.anything(), 'Bandit 1', 10, ['Psychic'], expect.objectContaining({ attackerName: 'Satyr Revelmaster 1' })],
    ]);

    const clocks = clocksFor('Bandit 1');
    expect(clocks).toHaveLength(1);
    // Q3 LADDER pin flip: the Frightening clock carries the same
    // rounds:10 + until:'combat' exact bytes (see Charming leg).
    expect(clocks[0]).toMatchObject({ rounds: 10, until: 'combat' });
    expect(clocks[0].effects).toEqual([{ type: 'condition', condition: 'frightened' }]);

    // Mixed-confirm: Bandit 2 saved — HALF damage (5), no frightened, no clock.
    expect(runtime.store['Bandit 2.activeConditions'] ?? null).toBeNull();
    expect(damageCallsFor('Bandit 2')).toEqual([
      [expect.anything(), 'Bandit 2', 5, ['Psychic'], expect.objectContaining({ attackerName: 'Satyr Revelmaster 1' })],
    ]);
    expect(clocksFor('Bandit 2')).toHaveLength(0);
  });

  // Q3 whichever-first legs (saveProcessing.euphoria-breath pattern): route
  // the PRODUCED stamp through the REAL expirationQueue consumer. The
  // marker drains at ALL THREE combat-class seams (SWEEP_CLASS_SEAMS.combat
  // = newCombat/shortRest/longRest); the finite count matures at EXACTLY
  // appliedRound+10 (getCurrentCombatRound() === 1) — whichever seam hits
  // first wins (owner ruling 2026-11-29, AGENTS.md 'Duration policy').
  it('Q3 real-table whichever-first leg: the emitted rounds:10+until:combat stamp drains at newCombat/shortRest/longRest seams and matures at EXACTLY appliedRound+10 when no seam hits first', async () => {
    const queue = await vi.importActual('../../../../services/rules/effects/expirationQueue.js');
    spyRandom([0.01, 0.01]);
    const { getByText } = renderVariant(byKey.charming);
    await confirmPicker(getByText);

    const args = clocksFor('Bandit 1')[0];
    expect(args).toMatchObject({ rounds: 10, until: 'combat' });
    expect(queue.entryDrainsAtSweepSeam(args, 'newCombat')).toBe(true);
    expect(queue.entryDrainsAtSweepSeam(args, 'shortRest')).toBe(true);
    expect(queue.entryDrainsAtSweepSeam(args, 'longRest')).toBe(true);

    queue.addExpiration(args);
    const armed = runtime.store['Satyr Revelmaster 1.pendingExpirations'];
    expect(armed).toHaveLength(1);
    expect(armed[0]).toMatchObject({ target: 'Bandit 1', appliedRound: 1, expiryRounds: 10, until: 'combat', expireOnCreatureName: null });

    expect(queue.processExpirationList(armed, 10, 'Satyr Revelmaster 1', 'test-campaign', 'Bandit 1'))
      .toEqual({ processed: armed, expiredCount: 0, changed: false });
    expect(clearExpirationEffects).not.toHaveBeenCalled();

    const result = queue.processExpirationList(armed, 11, 'Satyr Revelmaster 1', 'test-campaign', 'Bandit 1');
    expect(result).toMatchObject({ expiredCount: 1, changed: true });
    expect(result.processed).toEqual([]);
    expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
    expect(clearExpirationEffects).toHaveBeenCalledWith(args.effects, 'Bandit 1', 'Satyr Revelmaster 1', 'test-campaign', armed[0]);
  });

  it('Q3 sweep-early leg: a new initiative roll drains the same stamp BEFORE its 10-round count matures', async () => {
    const queue = await vi.importActual('../../../../services/rules/effects/expirationQueue.js');
    spyRandom([0.01, 0.01]);
    const { getByText } = renderVariant(byKey.frightening);
    await confirmPicker(getByText);

    const args = clocksFor('Bandit 1')[0];
    queue.addExpiration(args);
    expect(queue.sweepCombatScopedExpirations({ campaignName: 'test-campaign', ownerName: 'Satyr Revelmaster 1', seam: 'newCombat' })).toBe(1);
    expect(runtime.store['Satyr Revelmaster 1.pendingExpirations']).toEqual([]);
    expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
    expect(clearExpirationEffects).toHaveBeenCalledWith(args.effects, 'Bandit 1', 'Satyr Revelmaster 1', 'test-campaign', expect.objectContaining({ expiryRounds: 10, until: 'combat' }));
  });
});
