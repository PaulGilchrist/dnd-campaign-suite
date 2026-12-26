// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1436: Fey Melody variant picker — the GM-chosen variant threaded via the
// saveVariant prop drives per-variant outcomes on the emanation picker:
// Charming fail = charmed+incapacitated + ONE rounds:10 clock + ZERO damage
// (dc_success none, no formula); Frightening fail = full Psychic damage +
// frightened ONLY + clock. The saved-target face of both variants (nothing
// granted / HALF damage) rides the mixed-confirm Bandit 2 leg inside each
// test. Coverage split (do NOT re-grow here):
//   • chooserless-row guardrail (saveVariant falsy → conditions granted, NO
//     clock) — SaveAttackAoeModal.kraken-toxic-ink.test.jsx (MA-1058 canon);
//   • loud-throw on absent/non-finite rounds + sub-minute rounds:2 face —
//     SaveAttackAoeModal.save-variant-clock.test.jsx;
//   • disk byte locks (DC/formula/range; the charming rounds:10 stamp) —
//     MonsterCardHelpers.save-variant-chooser.test.js +
//     MonsterCardModal.save-variant-stamp.test.js;
//   • the emitted {rounds:10, until:'combat'} stamp's queue behaviour —
//     expirationQueue.test.js (ladder classifier, seam-drain matrix, maturity
//     at exactly appliedRound+expiryRounds for EVERY class) and
//     addExpiration.ba001-single-write.test.js (byte-exact producer→armed
//     mapping incl. the until marker). The retired Q3 whichever-first /
//     sweep-early legs were pure compositions of those proofs riding bytes
//     the two tests below already pin exactly (trim 2026-12-13).
// 2026-12-25 pass: split re-verified against the named siblings (all exist,
//     all cover their claimed faces; the sweepClassForRounds mock mirrors
//     durationLadder.js exactly). Both tests kept — two distinct GM-chosen
//     outcome stories (zero-damage dc_success:none vs half-damage
//     dc_success:half) are the minimum here; do not consolidate or re-grow.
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
  resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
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

// The modal derives the sweep marker via sweepClassForRounds(saveVariant.rounds)
// (SaveAttackAoeModal.jsx:1000) — this mirror carries that derivation; the
// exhaustive ladder proofs live in expirationQueue.test.js and the byte-exact
// producer→armed mapping (incl. the until marker) in
// addExpiration.ba001-single-write.test.js. sweepClassEarlyEndCopy stays on
// the mock surface for the modal's transitive graph (postCastRiderHandler).
const expirations = vi.hoisted(() => ({ current: [] }));
vi.mock('../../../../services/rules/effects/expirationQueue.js', () => ({
  addExpiration: vi.fn((arg) => { expirations.current.push(arg); }),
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
  // Both legs render the REAL disk variants, so the authored rounds:10 clock
  // is pinned behaviorally here (exact clock bytes below) on top of the disk
  // locks in the save-variant-stamp / save-variant-chooser siblings.
  it('Charming FAIL: charmed+incapacitated w/ meta + ONE rounds:10 clock carrying the until:combat marker, ZERO damage; the saving target gets NOTHING', async () => {
    spyRandom([0.01, 0.01]);
    const { getByText } = renderVariant(byKey.charming);
    await confirmPicker(getByText);

    expect(runtime.store['Bandit 1.activeConditions']).toEqual(['charmed', 'incapacitated']);
    expect(runtime.store['Bandit 1.activeConditionMeta'].charmed).toMatchObject({ dc: 14, source: 'Satyr Revelmaster 1' });
    expect(runtime.store['Bandit 1.activeConditionMeta'].incapacitated).toMatchObject({ dc: 14, source: 'Satyr Revelmaster 1' });

    const clocks = clocksFor('Bandit 1');
    expect(clocks).toHaveLength(1);
    // Q3 LADDER (owner ruling 2026-11-29, AGENTS.md 'Duration policy'):
    // rounds:10 = 1 minute at 1 round = 6 seconds ⇒ class 'combat' — finite
    // count + marker. The queue-side behaviour of this exact stamp (seam
    // drains, maturity at appliedRound+10) is owned by expirationQueue.test.js.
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

    // Mixed-confirm: Bandit 2 saved (dc_success none) — NOTHING granted, not
    // even orphaned meta (kraken-toxic-ink success-leg canon).
    expect(runtime.store['Bandit 2.activeConditions'] ?? null).toBeNull();
    expect(runtime.store['Bandit 2.activeConditionMeta'] ?? null).toBeNull();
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
    expect(clocks[0]).toMatchObject({ rounds: 10, until: 'combat' });
    expect(clocks[0].effects).toEqual([{ type: 'condition', condition: 'frightened' }]);

    // Mixed-confirm: Bandit 2 saved — HALF damage (5), no frightened, no clock.
    // The damage call doubles as the adjudication proof for the success leg.
    expect(runtime.store['Bandit 2.activeConditions'] ?? null).toBeNull();
    expect(damageCallsFor('Bandit 2')).toEqual([
      [expect.anything(), 'Bandit 2', 5, ['Psychic'], expect.objectContaining({ attackerName: 'Satyr Revelmaster 1' })],
    ]);
    expect(clocksFor('Bandit 2')).toHaveLength(0);
  });
});
