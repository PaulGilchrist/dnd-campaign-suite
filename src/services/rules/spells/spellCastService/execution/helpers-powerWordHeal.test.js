// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/* ------------------------------------------------------------------ */
/*  helpers.js applyPowerWordHealToTarget — module-direct face.       */
/*                                                                    */
/*  Mocks: the canonical 13-module helpers-dependency roster, byte-   */
/*  for-byte with the sibling helpers lanes (consumers mock            */
/*  ./helpers.js wholesale; this lane runs it REAL).                  */
/*                                                                    */
/*  Boundary (cited, never re-grown):                                 */
/*  - earlyReturns-modal owns the index.js EARLY arm (name-gate,      */
/*    declined/passThrough envelopes). This lane owns what executes   */
/*    AFTER that arm routes here: applyPowerWordHealToTarget ->       */
/*    powerWordHealDamage -> powerWordHealConditions.                 */
/*  - spellCastService.heal.test.js owns hub traversal: shared         */
/*    snapshot, PLAYER runtime HP beating snapshot HP (hitPoints AND   */
/*    currentHitPoints), producer-null fold-back, per-target popup    */
/*    payload.                                                        */
/*  - spellCastService.powerWordHeal.test.js owns hub edge cases incl. */
/*    multiTarget dedup and the full LOWERCASE five-condition strip   */
/*    log-tuple census; modalSpells.powerWordSpread owns the spread   */
/*    gate with an injected fake.                                     */
/*  - Kill-side tiers are helpers-powerWordKill's lane. This heal     */
/*    span has NO HP-threshold tiers and rolls NO dice: the REAL 2024 */
/*    disk row (absent from the 5e disk) reads "the target regains    */
/*    all its Hit Points" + ends Charmed/Frightened/Paralyzed/        */
/*    Poisoned/Stunned + Prone stand-by-Reaction — the gap-to-max +   */
/*    strip + permission bytes are pinned here.                       */
/*  - No-clock: heal is instantaneous; sinks carry only the fixed     */
/*    Date.now timestamp (spied below for determinism).               */
/*                                                                    */
/*  2026-12-25 re-maintain pass: all seven tests re-verified as the   */
/*  sole owners of their faces — the hub file re-maintained the same  */
/*  day delegates the helper-chain bytes here verbatim, and heal.test */
/*  /powerWordSpread/earlyReturns-modal own the faces cited above.    */
/*  Strengthened: the monster-target test now asserts the no-dice     */
/*  claim its name makes (explicit rollExpression-never-called pin).   */
/*  Nothing removed: each test pins a distinct branch — gap-to-max    */
/*  forward + producer over-report clamp, mixed-case strip + order    */
/*  ledger, stand-permission arms, SP-002 empty shapes, #1481         */
/*  validate-before-mutate, abort guards, delta-0 skip.               */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Mocks — dependencies of helpers.js                                */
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

import { applyPowerWordHealToTarget } from './helpers.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../ui/logService.js';
import { applyHealingToTarget } from '../../../combat/applyHealing.js';
import { getCombatContext } from '../../../combat/damageUtils.js';
import { rollExpression } from '../../../../dice/diceRoller.js';

/* ------------------------------------------------------------------ */
/*  Determinism + fixtures                                             */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign';
const TS = 1700000000000;

// The span consumes playerStats.name only — no fabricated PlayerStats keys.
const caster = { name: 'TestWizard' };

const makeSummary = (creature) => ({ creatures: [creature] });
const GOBLIN_50 = { name: 'Goblin', maxHp: 100, currentHp: 50 };

let consoleError;
let popups;
const onPopup = (e) => popups.push(e.detail);

/** addEntry calls of one type, as full [campaign, entry] tuples. */
function logTuples(type) {
  return vi.mocked(addEntry).mock.calls.filter(([, e]) => e.type === type);
}

/** Per-key runtime store stub; conditions default to []. Explicit
 *  undefined/null values are honored via hasOwnProperty (SP-002 arm). */
function stubRuntime(overrides = {}) {
  getRuntimeValue.mockImplementation((char, key) => {
    if (Object.prototype.hasOwnProperty.call(overrides, key)) return overrides[key];
    if (key === 'activeConditions') return [];
    return undefined;
  });
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('helpers.js applyPowerWordHealToTarget — module-direct PWH span', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, 'now').mockReturnValue(TS);
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    popups = [];
    window.addEventListener('healing-popup', onPopup);
    setRuntimeValue.mockResolvedValue(undefined);
    stubRuntime();
    getCombatContext.mockResolvedValue(makeSummary(GOBLIN_50));
    applyHealingToTarget.mockReturnValue({ actualHeal: 50, oldHp: 50, newHp: 100 });
  });

  afterEach(() => {
    window.removeEventListener('healing-popup', onPopup);
    consoleError.mockRestore();
    vi.restoreAllMocks();
  });

  it('monster target: exact 4-arg forward tuple (snapshot identity + gap-to-max, ZERO dice rolled — the REAL 2024 row heals the full gap); producer over-report folds into the clamp-to-maxHp hp_change log and popup; quiet console', async () => {
    const summary = makeSummary(GOBLIN_50);
    getCombatContext.mockResolvedValue(summary);
    // Producer over-reports vs the 50 gap — pins the clamp-to-maxHp arm
    // (defensive in practice; #1455 hub clamp family cited).
    applyHealingToTarget.mockReturnValue({ actualHeal: 80, oldHp: 50, newHp: 130 });

    await applyPowerWordHealToTarget('Goblin', caster, CAMPAIGN);

    // Forward: fetched snapshot identity + computed gap-to-max, arity 4 vs
    // the REAL signature. No-dice law: the heal amount IS the gap, never a
    // roll — the mocked roller stays untouched end to end.
    expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([[summary, 'Goblin', 50, CAMPAIGN]]);
    expect(rollExpression).not.toHaveBeenCalled();
    // Fold-back + clamp: delta is the producer's 80, currentHp clamps to maxHp.
    expect(logTuples('hp_change')).toEqual([[CAMPAIGN, {
      type: 'hp_change', targetName: 'Goblin', delta: 80, currentHp: 100, maxHp: 100,
      isHealing: true, sourceName: 'TestWizard', note: 'Power Word Heal', timestamp: TS,
    }]]);
    // Empty stored conditions -> zero condition writes/logs; no prone -> no permission.
    expect(vi.mocked(addEntry).mock.calls).toHaveLength(1);
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([]);
    // Popup payload: owned per-target via hub by heal.test.js; direct-face
    // fold-back sink pin (the text carries the producer's actualHeal).
    expect(popups).toEqual([{
      targetName: 'Goblin', sourceName: 'TestWizard', healingName: 'Power Word Heal',
      rollInfo: '', maximizeHealingDice: false, popupText: 'Power Word Heal on Goblin: Regained 80 HP',
    }]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('case-insensitive strip: mixed-case candidates all removed, PRONE survives, stand permission granted; only actually-stored conditions are logged (fix#337S truth census); heal precedes condition writes', async () => {
    // Mixed case is the direct-face discriminator — the hub strip census
    // (spellCastService.powerWordHeal.test.js) feeds REAL lowercase disk bytes.
    stubRuntime({ activeConditions: ['CHARMED', 'Frightened', 'PARALYZED', 'Poisoned', 'Stunned', 'PRONE'] });

    await applyPowerWordHealToTarget('Goblin', caster, CAMPAIGN);

    // Survivor tuple + permission write are the COMPLETE store census, in chain order.
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([
      ['Goblin', 'activeConditions', ['PRONE'], CAMPAIGN],
      ['Goblin', 'powerWordHealStandPermission', true, CAMPAIGN],
    ]);
    // fix#337S: ONLY conditions the target actually stored are logged — the
    // mixed-case input matches the lowercase candidate list and is logged
    // capitalized, in candidate order. Full log-tuple bytes are owned by the
    // hub census (cited above); the name census is this face's unique pin.
    expect(addEntryLogConditionNames()).toEqual(['Charmed', 'Frightened', 'Paralyzed', 'Poisoned', 'Stunned']);
    // Faithful order (#1480 canon): damage resolves before the condition write.
    expect(vi.mocked(applyHealingToTarget).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(setRuntimeValue).mock.invocationCallOrder[0]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('stand-permission arms: non-prone target gets no permission write (single strip still writes the survivor tuple); prone-and-already-permitted target gets zero writes', async () => {
    // Arm A — no prone, single stored condition: the complete write census
    // carries ONLY the survivor strip (no permission write), and only the
    // stored condition is logged (fix#337S truth census — ghosts never land).
    stubRuntime({ activeConditions: ['charmed'] });
    await applyPowerWordHealToTarget('Goblin', caster, CAMPAIGN);
    expect(addEntryLogConditionNames()).toEqual(['Charmed']);
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([['Goblin', 'activeConditions', [], CAMPAIGN]]);

    // Arm B — prone already permitted: prone survives the strip at equal
    // length, so the complete write census is EMPTY (the guard skips the
    // permission write; no removal means no conditions write either).
    vi.clearAllMocks();
    stubRuntime({ activeConditions: ['prone'], powerWordHealStandPermission: true });
    await applyPowerWordHealToTarget('Goblin', caster, CAMPAIGN);
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([]);
  });

  it('SP-002: storedConditions null, undefined, and [] all mean nothing-to-strip — heal proceeds, zero condition writes or logs', async () => {
    for (const value of [null, undefined, []]) {
      vi.clearAllMocks();
      stubRuntime({ activeConditions: value });

      await expect(applyPowerWordHealToTarget('Goblin', caster, CAMPAIGN)).resolves.toBeUndefined();

      // The forward tuple itself is pinned by the monster-target test; here
      // the point is that heal still proceeds for every empty shape.
      expect(vi.mocked(applyHealingToTarget)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([]);
      expect(logTuples('condition')).toEqual([]);
    }
    expect(consoleError).not.toHaveBeenCalled();
  });

  // #1481 validate-before-mutate: activeConditions validation is hoisted
  // above powerWordHealDamage's heal + log + popup dispatch, so an invalid
  // payload refuses the WHOLE cast BEFORE any HP is restored — half-applied
  // state is structurally impossible.
  it('#1481 invalid activeConditions throws BEFORE any heal — store-dark: zero HP restored, zero popup, zero logs, zero writes', async () => {
    stubRuntime({ activeConditions: 'not-an-array' });

    await expect(applyPowerWordHealToTarget('Goblin', caster, CAMPAIGN))
      .rejects.toThrow('activeConditions must be an array');

    expect(consoleError).toHaveBeenCalledWith('[spellCast] applyPowerWordHealToTarget: activeConditions is not an array');
    // Half-applied state proven impossible: the throw precedes every
    // mutation and every dispatch.
    expect(vi.mocked(applyHealingToTarget).mock.calls).toEqual([]);
    expect(logTuples('hp_change')).toEqual([]);
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([]);
    expect(popups).toEqual([]);
  });

  it('abort guards: null combat context or missing target row produce an identical full no-op (zero reads, writes, logs, popups)', async () => {
    // Guard 1 — combat context null.
    getCombatContext.mockResolvedValue(null);
    await applyPowerWordHealToTarget('Goblin', caster, CAMPAIGN);
    expect(vi.mocked(getCombatContext).mock.calls).toEqual([[CAMPAIGN]]);
    expectFullNoOp();

    // Guard 2 — creature absent from a healthy snapshot.
    vi.clearAllMocks();
    getCombatContext.mockResolvedValue(makeSummary({ name: 'Ogre', maxHp: 7, currentHp: 7 }));
    await applyPowerWordHealToTarget('Goblin', caster, CAMPAIGN);
    expect(vi.mocked(getCombatContext).mock.calls).toEqual([[CAMPAIGN]]);
    expectFullNoOp();
  });

  it('full-HP target skips the heal block entirely — no forward, no hp_change, no popup (contrast hub generic delta-0 log, index.genericHealFortified.test.js) — while condition/permission handling still runs', async () => {
    getCombatContext.mockResolvedValue(makeSummary({ name: 'Goblin', maxHp: 100, currentHp: 100 }));
    stubRuntime({ activeConditions: ['prone'] });

    await applyPowerWordHealToTarget('Goblin', caster, CAMPAIGN);

    expect(vi.mocked(applyHealingToTarget)).not.toHaveBeenCalled();
    expect(vi.mocked(addEntry)).not.toHaveBeenCalled();
    expect(popups).toEqual([]);
    // Strip/permission are HP-independent (the early return is damage-only):
    // prone survives (not a removal candidate -> no conditions write) but the
    // stand permission is still granted.
    expect(vi.mocked(setRuntimeValue).mock.calls).toEqual([
      ['Goblin', 'powerWordHealStandPermission', true, CAMPAIGN],
    ]);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

/** Complete no-op census shared by both abort guards. */
function expectFullNoOp() {
  expect(vi.mocked(getRuntimeValue).mock.calls).toEqual([]);
  expect(vi.mocked(applyHealingToTarget)).not.toHaveBeenCalled();
  expect(vi.mocked(setRuntimeValue)).not.toHaveBeenCalled();
  expect(vi.mocked(addEntry)).not.toHaveBeenCalled();
  expect(popups).toEqual([]);
}

/** Condition-log names in dispatch order (quirk census helper). */
function addEntryLogConditionNames() {
  return vi.mocked(addEntry).mock.calls
    .filter(([, e]) => e.type === 'condition')
    .map(([, e]) => e.condition);
}