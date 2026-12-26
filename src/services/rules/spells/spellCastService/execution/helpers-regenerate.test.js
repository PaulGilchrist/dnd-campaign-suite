// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/* ------------------------------------------------------------------ */
/*  helpers.js applyRegenerateSpell — module-direct lane.             */
/*                                                                    */
/*  This file owns the module bytes of applyRegenerateSpell and its   */
/*  privates (resolveRegenerateExpression, rollRegenerateHeal,        */
/*  logRegenerateHealEntry, applyRegenerateInitialHeal) run REAL;     */
/*  consumers mock ./helpers.js wholesale. Boundary vs siblings       */
/*  (cited, never re-owned here): hub routing of disk rows            */
/*  (SERVICE_HANDLED shield -> chain arm handleRegenerate) is pinned  */
/*  by spellCastService.heal.test.js; the turn-start tick + stamp     */
/*  producer by regenerateHandler /                                   */
/*  regenerateService tests; expiration drain semantics               */
/*  (entryDrainsAtSweepSeam / processExpirationList /                */
/*  sweepClassForRounds) by expirationQueue.test.js.                 */
/*  S64 note (fixpass#1175): the turn-start tick is INLINE in        */
/*  turnStartEffects.js (regenerateService.test.js:13 documents the  */
/*  seam as upstream) — the regenerateHandler lanes cite it; the     */
/*  stamp producer's ONLY regenerateActive write pin is              */
/*  regenerateHandler.apply.test.js (per the .active quartet map).   */
/*                                                                    */
/*  DISK FIDELITY (#1365): BOTH rulesets carry the HEAL-POINT model   */
/*  (not temp HP) — identical heal_at_slot_level {"7":"4d8 + 15"},    */
/*  level 7, non-concentrating; asserted programmatically below. No   */
/*  ruleset branch exists in this span, so one shared expectation     */
/*  set covers both disks.                                            */
/*                                                                    */
/*  DURATION LAW (2026-11-29): disk '1 hour' => FINITE rounds:600     */
/*  (1 round = 6 seconds) + the sweep class DERIVED via the REAL      */
/*  sweepClassForRounds (durationLadder.js is NOT mocked; 600 =>      */
/*  'rest' — a short OR long rest drains it, a new initiative roll    */
/*  never does). No wall clock: Date.now() appears only as benign     */
/*  log timestamps (spied).                                           */
/*                                                                    */
/*  RE-AUDIT 2026-12-25: all 7 tests KEPT — each pins a distinct     */
/*  kill-matrix mutant class (M1-M13) with exact write/log censuses; */
/*  no sibling re-owns these module bytes (execution siblings mock   */
/*  ./helpers.js wholesale; the hub lane lives in                     */
/*  spellCastService.heal.test.js). Fixed: stale triggerSpells       */
/*  citation removed; redundant consoleError.mockRestore dropped     */
/*  (vi.restoreAllMocks already covers it).                          */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Mocks — dependencies of helpers.js (roster byte-for-byte with     */
/*  sibling helpers lanes; sweepClassForRounds stays REAL on purpose).*/
/* ------------------------------------------------------------------ */

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

vi.mock('../../../effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../features/spellUtils.js', () => ({
  usesSpellSlot: vi.fn(() => true),
}));

vi.mock('../../../../automation/handlers/class-wizard/arcaneWardHandler.js', () => ({
  onAbjurationSpellCast: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../../../services/rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 5, rolls: [5] })),
  rollExpressionMaximized: vi.fn(() => ({ total: 8, rolls: [8] })),
  applyHealingRerollOnes: vi.fn(() => ({ displayRolls: [5], originalRolls: [5] })),
}));

vi.mock('../../../../combat/automation/automationService.js', () => ({
  markFortifiedHealthUsedIfGranted: vi.fn(),
  resolveHealingBonusesWithDetails: vi.fn(() => ({ totalBonus: 0, details: [] })),
  hasHealingMaximizationForTarget: vi.fn(() => false),
  hasRerollHealingOnes: vi.fn(() => false),
}));

vi.mock('../../../features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

/* ------------------------------------------------------------------ */
/*  SUT imports after mocks                                            */
/* ------------------------------------------------------------------ */

import { applyRegenerateSpell } from './helpers.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../ui/logService.js';
import { rollExpression, rollExpressionMaximized, applyHealingRerollOnes } from '../../../../dice/diceRoller.js';
import { addExpiration } from '../../../effects/expirations.js';
import { applyHealingToTarget } from '../../../combat/applyHealing.js';
import { getCombatContext } from '../../../combat/damageUtils.js';
import {
  resolveHealingBonusesWithDetails,
  hasHealingMaximizationForTarget,
  hasRerollHealingOnes,
} from '../../../../combat/automation/automationService.js';

/* ------------------------------------------------------------------ */
/*  Fixtures — REAL disk rows BOTH rulesets, programmatic (#1365).    */
/*  Dice mocks keep the math self-consistent: rolls sum + flat bonus  */
/*  == total (e.g. 4d8 rolls [6,5,4,3] = 18, +15 => total 33).        */
/* ------------------------------------------------------------------ */

const readDisk = (p) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8'));
const diskRow = (ruleset) => readDisk(ruleset === '2024' ? 'public/data/2024/spells.json' : 'public/data/spells.json')
  .find(s => s.index === 'regenerate');

const CAMPAIGN = 'test-campaign'; // lockdown-compliant
const TS = 1700000000000;
const DISK_5E = diskRow('5e');
const DISK_2024 = diskRow('2024');

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWizard',
    abilities: [{ name: 'Intelligence', bonus: 5 }],
    proficiency: 4,
    spellAbilities: {
      spellCastingAbility: 'Intelligence',
      toHit: 9,
      saveDc: 17,
      modifier: 5,
    },
    automation: { passives: [] },
    hitPoints: 100,
    level: 10,
    ...overrides,
  };
}

const makeSummary = (creature) => ({ creatures: [creature] });
const GOBLIN_50 = { name: 'Goblin', maxHp: 100, currentHp: 50 };

let consoleError;

/** addEntry calls of one type, as full [campaign, entry] tuples. */
function logTuples(type) {
  return vi.mocked(addEntry).mock.calls.filter(([, e]) => e.type === type);
}

/** The exact hp_change sink for a heal (logRegenerateHealEntry). */
const hpTuple = (delta, currentHp, maxHp, formula, bonusDetails) => [CAMPAIGN, {
  type: 'hp_change', targetName: 'Goblin', delta, currentHp, maxHp,
  isHealing: true, sourceName: 'TestWizard', note: 'Regenerate',
  formula, bonusDetails, timestamp: TS,
}];

const ABILITY_USE_TUPLE = [CAMPAIGN, {
  type: 'ability_use',
  characterName: 'TestWizard',
  abilityName: 'Regenerate',
  description: 'TestWizard cast Regenerate on Goblin. Target regains HP and regains 1 HP at start of each turn for 1 hour.',
  timestamp: TS,
}];

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('helpers.js applyRegenerateSpell — module-direct lane (live for disk-byte casts; hub routing pinned by spellCastService.heal.test.js)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(TS);
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    setRuntimeValue.mockResolvedValue(undefined);
    applyHealingToTarget.mockReturnValue({ actualHeal: 33, oldHp: 50, newHp: 83 });
    getCombatContext.mockResolvedValue(makeSummary(GOBLIN_50));
    rollExpression.mockReturnValue({ total: 33, rolls: [6, 5, 4, 3] });
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 0, details: [] });
    hasHealingMaximizationForTarget.mockReturnValue(false);
    hasRerollHealingOnes.mockReturnValue(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('both disks carry identical Regenerate heal rows; a disk-byte cast produces the full exact write census for BOTH rulesets: bonus-context arity, 4d8+15 roll, ordered regenerateActive-then-Source stamps, 600-round rest-class expiration, ordered hp_change-then-ability_use logs, exact 7-key envelope', async () => {
    // Disk-fidelity gate first: both rulesets exist, heal-point model,
    // identical span-relevant bytes -> one shared expectation set (#1365).
    expect(DISK_5E.heal_at_slot_level).toEqual(DISK_2024.heal_at_slot_level);
    expect(DISK_5E.heal_at_slot_level).toEqual({ 7: '4d8 + 15' });
    expect([DISK_5E.level, DISK_2024.level]).toEqual([7, 7]);

    for (const ruleset of ['5e', '2024']) {
      vi.clearAllMocks();
      const caster = makePlayerStats();
      const summary = makeSummary(GOBLIN_50);
      getCombatContext.mockResolvedValue(summary);

      const result = await applyRegenerateSpell(diskRow(ruleset), { name: 'Goblin' }, caster, CAMPAIGN);

      // Bonus context arity-2 tuple: || 0 / || 1 defaults NOT exercised here.
      expect(vi.mocked(resolveHealingBonusesWithDetails).mock.calls).toEqual([
        [caster, { prof: 4, level: 10, slotLevel: 7, campaignName: CAMPAIGN }],
      ]);
      expect(vi.mocked(getCombatContext).mock.calls).toEqual([[CAMPAIGN]]);
      expect(vi.mocked(rollExpression).mock.calls).toEqual([['4d8 + 15']]);
      expect(vi.mocked(rollExpressionMaximized).mock.calls).toEqual([]);
      expect(vi.mocked(applyHealingRerollOnes).mock.calls).toEqual([]);
      expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([[summary, 'Goblin', 33, CAMPAIGN]]);
      // Conditional-read census: currentHp present -> runtime key NEVER read.
      expect(vi.mocked(getRuntimeValue).mock.calls).toEqual([]);
      // Full ordered stamp census.
      expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([
        ['Goblin', 'regenerateActive', true, CAMPAIGN],
        ['Goblin', 'regenerateSource', 'TestWizard', CAMPAIGN],
      ]);
      // OWNER DURATION LAW (2026-11-29): disk '1 hour' => FINITE rounds:600
      // (1 round = 6 seconds) + the class DERIVED via the canonical
      // sweepClassForRounds (600 => 'rest') — never Infinity. Drain semantics
      // at the seams are owned by expirationQueue.test.js; this census pins
      // the SHAPE this module produces.
      expect(vi.mocked(addExpiration).mock.calls).toEqual([[{
        attackerName: 'TestWizard', targetName: 'Goblin',
        effects: [{ type: 'remove_regenerate_buff' }], campaignName: CAMPAIGN,
        rounds: 600, until: 'rest',
      }]]);
      // Ordered log census: hp_change precedes ability_use.
      expect(vi.mocked(addEntry).mock.calls).toEqual([
        hpTuple(33, 83, 100, '4d8 + 15', undefined),
        ABILITY_USE_TUPLE,
      ]);
      // Exact 7-key envelope — no fabricated keys.
      expect(result).toEqual({
        targetName: 'Goblin', healAmount: 33, formula: '4d8 + 15',
        rolls: [6, 5, 4, 3], rawTotal: 33, bonusHeal: 0, bonusDetails: [],
      });
      expect(consoleError).not.toHaveBeenCalled();
    }
  });

  it('expression resolution: the HIGHEST tier at or below the slot level wins (exact tier-8 hit; downward fallback to tier 7); no tier at or below skips the heal but still stamps + logs', async () => {
    // Arm A — exact hit: level 8, {7:'4d8 + 15', 8:'8d8 + 30'}.
    // Synthetic multi-tier map (disk carries ONLY tier 7) documented as such.
    const spellA = { name: 'Regenerate', level: 8, heal_at_slot_level: { 7: '4d8 + 15', 8: '8d8 + 30' } };
    const resultA = await applyRegenerateSpell(spellA, { name: 'Goblin' }, makePlayerStats(), CAMPAIGN);
    expect(vi.mocked(rollExpression).mock.calls).toEqual([['8d8 + 30']]);
    expect(resultA.formula).toBe('8d8 + 30');
    expect(resultA.healAmount).toBe(33); // applied heal = mock roll total (gap 50)

    // Arm B — downward fallback: level 8, {6:'2d8 + 5', 7:'4d8 + 15'} ->
    // highest BELOW = 7.
    vi.clearAllMocks();
    const spellB = { name: 'Regenerate', level: 8, heal_at_slot_level: { 6: '2d8 + 5', 7: '4d8 + 15' } };
    const resultB = await applyRegenerateSpell(spellB, { name: 'Goblin' }, makePlayerStats(), CAMPAIGN);
    expect(resultB.formula).toBe('4d8 + 15');
    expect(vi.mocked(rollExpression).mock.calls).toEqual([['4d8 + 15']]);

    // Arm C — every tier ABOVE slot (level 5, {7:...}) -> expression undefined
    // -> the whole initial heal is skipped, stamps + expiration + ability_use
    // still written; the envelope's rawTotal NaN-fold settles to 0.
    vi.clearAllMocks();
    const spellC = { name: 'Regenerate', level: 5, heal_at_slot_level: { 7: '4d8 + 15' } };
    const resultC = await applyRegenerateSpell(spellC, { name: 'Goblin' }, makePlayerStats(), CAMPAIGN);
    expect(vi.mocked(rollExpression).mock.calls).toEqual([]);
    expect(vi.mocked(getCombatContext).mock.calls).toEqual([]);
    expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([]);
    expect(resultC).toEqual({
      targetName: 'Goblin', healAmount: 0, formula: undefined,
      rolls: [], rawTotal: 0, bonusHeal: 0, bonusDetails: [],
    });
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([
      ['Goblin', 'regenerateActive', true, CAMPAIGN],
      ['Goblin', 'regenerateSource', 'TestWizard', CAMPAIGN],
    ]);
    expect(vi.mocked(addEntry).mock.calls).toEqual([ABILITY_USE_TUPLE]);
  });

  it('validation guards: null/undefined level throws, non-object heal map throws, but falsy level 0 PASSES the == null gate and stamps without healing; the bonus context defaults prof/level to 0/1', async () => {
    const caster = makePlayerStats();
    for (const level of [null, undefined]) {
      await expect(
        applyRegenerateSpell({ name: 'Regenerate', level, heal_at_slot_level: { 7: '4d8 + 15' } }, { name: 'Goblin' }, caster, CAMPAIGN),
      ).rejects.toThrow('spell.level is required for regenerate spell');
    }
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([]);
    expect(vi.mocked(rollExpression).mock.calls).toEqual([]);

    for (const bad of [null, undefined, '7', 7]) {
      await expect(
        applyRegenerateSpell({ name: 'Regenerate', level: 7, heal_at_slot_level: bad }, { name: 'Goblin' }, caster, CAMPAIGN),
      ).rejects.toThrow('heal_at_slot_level must be an object');
    }
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([]);

    // Falsy triple: level 0 is NOT nullish -> guard passes; no tier <= 0
    // exists -> heal silently skipped; stamps still land. Also pins the
    // prof/level || defaults on the bonus context (undefined -> 0 / 1).
    vi.clearAllMocks();
    const spell0 = { ...diskRow('5e'), level: 0 };
    const casterStrip = makePlayerStats({ proficiency: undefined, level: undefined });
    const r0 = await applyRegenerateSpell(spell0, { name: 'Goblin' }, casterStrip, CAMPAIGN);
    expect(vi.mocked(resolveHealingBonusesWithDetails).mock.calls).toEqual([
      [casterStrip, { prof: 0, level: 1, slotLevel: 0, campaignName: CAMPAIGN }],
    ]);
    expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([]);
    expect(r0.healAmount).toBe(0);
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([
      ['Goblin', 'regenerateActive', true, CAMPAIGN],
      ['Goblin', 'regenerateSource', 'TestWizard', CAMPAIGN],
    ]);
  });

  it('roll-mode precedence: maximize beats reroll-ones (normal roll and reroll helper never invoked); reroll-ones swaps DISPLAY rolls only — applied heal keeps the pre-reroll total', async () => {
    // Arm A — maximize wins even when rerollOnes is also true. Maximized
    // 4d8 = [8,8,8,8] = 32 dice + 15 flat => total 47 (gap 50, unclamped).
    hasHealingMaximizationForTarget.mockReturnValue(true);
    hasRerollHealingOnes.mockReturnValue(true);
    vi.mocked(rollExpressionMaximized).mockReturnValue({ total: 47, rolls: [8, 8, 8, 8] });
    const spell = diskRow('5e');
    const caster = makePlayerStats();

    const resultA = await applyRegenerateSpell(spell, { name: 'Goblin' }, caster, CAMPAIGN);
    expect(vi.mocked(rollExpressionMaximized).mock.calls).toEqual([['4d8 + 15']]);
    expect(vi.mocked(rollExpression).mock.calls).toEqual([]);
    expect(vi.mocked(applyHealingRerollOnes).mock.calls).toEqual([]);
    expect(resultA.rolls).toEqual([8, 8, 8, 8]);
    expect(vi.mocked(applyHealingToTarget).mock.calls[0][2]).toBe(47);

    // Arm B — reroll-only: the 1 is replaced in the DISPLAY set, but the
    // applied heal clamps from result.total = 30 (unchanged by the swap).
    vi.clearAllMocks();
    hasHealingMaximizationForTarget.mockReturnValue(false);
    hasRerollHealingOnes.mockReturnValue(true);
    rollExpression.mockReturnValue({ total: 30, rolls: [1, 5, 5, 4] });
    vi.mocked(applyHealingRerollOnes).mockReturnValue({ displayRolls: [5, 5, 5, 5], originalRolls: [1, 5, 5, 4] });

    const resultB = await applyRegenerateSpell(spell, { name: 'Goblin' }, caster, CAMPAIGN);
    expect(vi.mocked(applyHealingRerollOnes).mock.calls).toEqual([[[1, 5, 5, 4], '4d8 + 15']]);
    expect(resultB.rolls).toEqual([5, 5, 5, 5]);
    expect(resultB.rawTotal).toBe(30);
    expect(vi.mocked(applyHealingToTarget).mock.calls[0][2]).toBe(30);
  });

  it('bonus flow: bonus joins rawTotal, the log formula concat, AND the applied heal when unclamped; with a tiny HP gap only min(roll+bonus, gap) is applied while the envelope keeps the unclamped rawTotal', async () => {
    resolveHealingBonusesWithDetails.mockReturnValue({ totalBonus: 5, details: [{ amount: 5, name: 'Spell Power' }] });
    rollExpression.mockReturnValue({ total: 35, rolls: [5, 5, 5, 5] }); // 20 dice + 15 => 35; +5 bonus => 40
    const bonusDetails = [{ amount: 5, name: 'Spell Power' }];

    // Arm A — gap 90: the bonus reaches the APPLIED heal (35 + 5 = 40).
    const summaryA = makeSummary({ name: 'Goblin', maxHp: 100, currentHp: 10 });
    getCombatContext.mockResolvedValue(summaryA);
    const resultA = await applyRegenerateSpell(diskRow('5e'), { name: 'Goblin' }, makePlayerStats(), CAMPAIGN);
    expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([[summaryA, 'Goblin', 40, CAMPAIGN]]);
    expect(logTuples('hp_change')).toEqual([hpTuple(40, 50, 100, '4d8 + 15 + (5 Spell Power)', bonusDetails)]);
    expect(resultA).toEqual({
      targetName: 'Goblin', healAmount: 40, formula: '4d8 + 15',
      rolls: [5, 5, 5, 5], rawTotal: 40, bonusHeal: 5, bonusDetails,
    });

    // Arm B — gap 5 (45/50): clamp to the gap; raw envelope keeps 40.
    vi.clearAllMocks();
    const summaryB = makeSummary({ name: 'Goblin', maxHp: 50, currentHp: 45 });
    getCombatContext.mockResolvedValue(summaryB);
    const resultB = await applyRegenerateSpell(diskRow('5e'), { name: 'Goblin' }, makePlayerStats(), CAMPAIGN);
    expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([[summaryB, 'Goblin', 5, CAMPAIGN]]);
    expect(logTuples('hp_change')).toEqual([hpTuple(5, 50, 50, '4d8 + 15 + (5 Spell Power)', bonusDetails)]);
    expect(resultB).toEqual({
      targetName: 'Goblin', healAmount: 5, formula: '4d8 + 15',
      rolls: [5, 5, 5, 5], rawTotal: 40, bonusHeal: 5, bonusDetails,
    });
  });

  it('HP source chain + no-combat skip: maxHp falls back to caster.hitPoints, currentHp reads the runtime key only when nullish (0 preserved), delta-0 gap skips apply but still logs; a null combat summary skips the heal entirely while stamps + expiration still land', async () => {
    // Arm A — both creature HP null, runtime read null: maxHp = caster.hitPoints
    // (||), currentHp = maxHp (?? chain terminal) -> gap 0.
    const summary = makeSummary({ name: 'Goblin', maxHp: null, currentHp: null });
    getCombatContext.mockResolvedValue(summary);
    getRuntimeValue.mockReturnValue(null);

    const resultA = await applyRegenerateSpell(diskRow('5e'), { name: 'Goblin' }, makePlayerStats({ hitPoints: 100 }), CAMPAIGN);
    expect(vi.mocked(getRuntimeValue).mock.calls).toEqual([['Goblin', 'currentHitPoints', CAMPAIGN]]);
    expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([]); // > 0 gate
    // Heal silent, log NOT — exact delta-0 sink.
    expect(logTuples('hp_change')).toEqual([hpTuple(0, 100, 100, '4d8 + 15', undefined)]);
    expect(resultA.healAmount).toBe(0);
    expect(resultA.rawTotal).toBe(33); // raw survives the skip (rolled total, unapplied)
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([
      ['Goblin', 'regenerateActive', true, CAMPAIGN],
      ['Goblin', 'regenerateSource', 'TestWizard', CAMPAIGN],
    ]);

    // Arm B — currentHp 0 at the ?? head: 0 is not nullish -> runtime key
    // NEVER read; full gap 50 heals.
    vi.clearAllMocks();
    getCombatContext.mockResolvedValue(makeSummary({ name: 'Goblin', maxHp: 50, currentHp: 0 }));

    const resultB = await applyRegenerateSpell(diskRow('5e'), { name: 'Goblin' }, makePlayerStats(), CAMPAIGN);
    expect(vi.mocked(getRuntimeValue).mock.calls).toEqual([]);
    expect(vi.mocked(applyHealingToTarget).mock.calls[0][2]).toBe(33);
    expect(logTuples('hp_change')).toEqual([hpTuple(33, 33, 50, '4d8 + 15', undefined)]);
    expect(resultB.healAmount).toBe(33);

    // Arm C — null combat summary (no active combat): the roll is consumed,
    // the heal + hp_change are skipped entirely, but stamps + expiration +
    // ability_use still land (turn-start regen still granted).
    vi.clearAllMocks();
    getCombatContext.mockResolvedValue(null);

    const resultC = await applyRegenerateSpell(diskRow('5e'), { name: 'Goblin' }, makePlayerStats(), CAMPAIGN);
    expect(vi.mocked(rollExpression).mock.calls).toEqual([['4d8 + 15']]); // rolled BEFORE the fetch
    expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([]);
    expect(vi.mocked(getRuntimeValue).mock.calls).toEqual([]); // HP chain never reached
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([
      ['Goblin', 'regenerateActive', true, CAMPAIGN],
      ['Goblin', 'regenerateSource', 'TestWizard', CAMPAIGN],
    ]);
    expect(vi.mocked(addExpiration).mock.calls).toHaveLength(1);
    expect(vi.mocked(addEntry).mock.calls).toEqual([ABILITY_USE_TUPLE]); // no hp_change
    expect(resultC).toEqual({
      targetName: 'Goblin', healAmount: 0, formula: '4d8 + 15',
      rolls: [6, 5, 4, 3], rawTotal: 33, bonusHeal: 0, bonusDetails: [],
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('max-HP-missing guard throws AFTER the dice roll (validate-after-side-effect order): roll consumed, zero writes, zero logs, console stamped once', async () => {
    getCombatContext.mockResolvedValue(makeSummary({ name: 'Goblin', maxHp: null, currentHp: null }));
    getRuntimeValue.mockReturnValue(null);
    const caster = makePlayerStats({ hitPoints: null });

    await expect(
      applyRegenerateSpell(diskRow('5e'), { name: 'Goblin' }, caster, CAMPAIGN),
    ).rejects.toThrow('max HP is required for regenerate spell');

    expect(vi.mocked(rollExpression).mock.calls).toEqual([['4d8 + 15']]); // already rolled
    expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([]);
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([]);
    expect(vi.mocked(addExpiration).mock.calls).toEqual([]);
    expect(vi.mocked(addEntry).mock.calls).toEqual([]);
    expect(consoleError.mock.calls).toEqual([
      ['[spellCast] applyRegenerateSpell: max HP is missing for both creature and caster'],
    ]);
  });
});

/* ------------------------------------------------------------------ */
/*  KILL MATRIX (mutants in this span -> killing test):                */
/*  M1 drop Math.min clamp (applyRegenerateInitialHeal)   -> t5 BOTH  */
/*      arms (unclamped arm applies roll+bonus 40; clamped arm the    */
/*      gap 5)                                                         */
/*  M2 `> 0` -> `>= 0` (apply gate)                     -> t6 arm A    */
/*      (zero-heal apply call)                                         */
/*  M3 `<=` -> `>=` (resolveRegenerateExpression filter) -> t2 arms    */
/*      B/C (no tier found at/above the slot -> heal skipped)          */
/*  M5 maximize ternary flip (rollRegenerateHeal)        -> t4 arm A   */
/*  M6 drop `&& !maximize` (reroll guard)               -> t4 arm A    */
/*      (reroll helper invoked while maximized)                        */
/*  M7 `&&` -> `||` (max-HP throw guard)                -> t6 arm A    */
/*      (throws on the caster.hitPoints fallback instead of using it)  */
/*  M8 `??` head -> `||` (currentHp chain)              -> t6 arm B    */
/*      (0 read as nullish: runtime key read, heal 0)                  */
/*  M9 drop bonusHeal from healAmount                   -> t5 arm A    */
/*      (applied 35 vs 40 — the unclamped arm is the only witness)     */
/*  M10 drop `|| initialHeal` fold (envelope rawTotal)  -> t2 arm C    */
/*      (rawTotal NaN instead of 0)                                     */
/*  M11 stamp swap/drop (setRuntimeValue pair)          -> t1/t2/t3/t6  */
/*      ordered censuses                                               */
/*  M12 expiration effects-byte mutate                  -> t1 exact     */
/*      addExpiration census                                            */
/*  M13 roll moved after the fetch/throw                -> t7 (roll     */
/*      consumed-before-throw pin) + t6 arm C (rolled before fetch)     */
/*  EQUIVALENT (unkillable, documented): the exact-tier early return   */
/*  in resolveRegenerateExpression is observationally equal to the     */
/*  fallback — filter(l <= slot).pop() returns the exact tier itself   */
/*  whenever it exists (an optimization, not a behavior); likewise     */
/*  `<=` -> `<` in the filter ALONE (differs only when the exact tier  */
/*  exists, which the early return already handles). `||` -> `??` on   */
/*  maxHp differs only at maxHp === 0 — an absurd creature row that    */
/*  exists on no disk.                                                 */
/* ------------------------------------------------------------------ */