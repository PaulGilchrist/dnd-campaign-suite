// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/* ------------------------------------------------------------------ */
/*  helpers.js PWK span (:326-:401) — module-direct execution face.  */
/*                                                                    */
/*  Mocks: the canonical 13-module helpers-dependency roster, byte-  */
/*  for-byte with sibling helpers lanes (#1478/79/80 family canon — */
/*  consumers mock ./helpers.js wholesale, this lane runs it REAL).  */
/*                                                                    */
/*  Boundary (cited, never re-grown):                                 */
/*  - earlyReturns-modal #1471 owns the index.js :955-:956 EARLY     */
/*    arm dispatch table — name-gate (modalSpells.js `spell.name &&`,*/
/*    heal's unguarded twin mended at modalSpells.js:14, #1481),     */
/*    declined/passThrough envelopes, heal-before-kill order. This   */
/*    lane owns what executes AFTER routing lands here.               */
/*  - modalSpells.powerWordSpread owns the spread gate (modalSpells  */
/*    .js :29-:43) with an INJECTED fake helper — the REAL :330      */
/*    short-circuit is untouched there, pinned below on this direct  */
/*    face (#1481 CLA-392 twin; heal's HP fold at :313 is hub-owned  */
/*    by the heal lane).                                             */
/*                                                                    */
/*  Semantics from DISK, not memory (#1365):                          */
/*  - 5e public/data/spells.json: "If the creature you choose has     */
/*    100 hit points or fewer, it dies. Otherwise, the spell has no  */
/*    effect."                                                        */
/*  - 2024 public/data/2024/spells.json: "If the target has 100 Hit   */
/*    Points or fewer, it dies. Otherwise, it takes 12d12 Psychic     */
/*    damage." damage_at_slot_level {"9":"12d12"} Psychic.            */
/*  Both disks agree on the `<= 100` tie (dies AT 100). #1482 FIX:    */
/*  the >100 arm BRANCHES by caster ruleset (house selector fix#98,   */
/*  playerStats.rules === '2024'; unset defaults 5e) — 12d12 Psychic  */
/*  is lawful ONLY on the 2024 row; 5e casts take the disk's          */
/*  "no effect" branch (zero roll, zero damage, zero popup, loud      */
/*  ability_use log). Former single-codepath deviation is gone.       */
/*  Write-path: instant death is implemented AS damage equal to       */
/*    currentHp through applyDamageToTarget (:356) plus a             */
/*    threshold-'dead' log (:344-:354) — no kill-flag, no condition   */
/*    writes, no tempHp consultation (span never reads temp HP).      */
/*    Sanctum/revivify adjacency owned by #1349/revivify lanes.       */
/*  NO-CLOCK: instantaneous kill; log/popup payloads carry NO         */
/*    timestamp key — pinned by exact toEqual key-sets below.         */
/*                                                                    */
/*  Kill-matrix (mutants killed):                                     */
/*  M1  :341 `<=`->`<`               T2 (100 arm still dies)         */
/*  M2  :341 threshold 100->N        T2 (100 vs 101 byte split)      */
/*  M3  :356 currentHp->const/roll   T1/T2 (forward == live currentHp) */
/*  M4  :371 formula bytes           T2 (rollExactly ['12d12'])      */
/*  M5  drop :344 log                T1 (full addEntry census)       */
/*  M6  :347 drop `=== 0 ? 0 :` norm T4 (delta 0 pin)               */
/*  M7  drop popups                  T1/T2 (exact popup key-sets)    */
/*  M8  :336 isPlayer flip           T3 (runtime-vs-snapshot branch) */
/*  M9  opts mutation                T1 (exact 5th-arg object)       */
/*  M10 :330 always-fetch            T6 (zero-fetch census + identity) */
/*  M11 ruleset-branch dropped       T7 (5e+unset no-effect census) */
/*      + T2 Arm A (5e caster at 100 still dies — kill arm is        */
/*      ruleset-independent)                                          */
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

import { applyPowerWordKillToTarget } from './helpers.js';
import { getRuntimeValue } from '../../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../ui/logService.js';
import { applyDamageToTarget } from '../../../../../services/rules/combat/applyDamage.js';
import { getCombatContext } from '../../../combat/damageUtils.js';
import { rollExpression } from '../../../../dice/diceRoller.js';

/* ------------------------------------------------------------------ */
/*  Fixtures (lightweight route #1472: span consumes targetName,     */
/*  snapshot rows, and playerStats.name only — no fabricated keys)    */
/* ------------------------------------------------------------------ */

const CAMPAIGN = 'test-campaign';
// #1482: caster carries an explicit ruleset — the 12d12 damage arm below is
// lawful ONLY for 2024 (public/data/2024/spells.json:10210). 5e casts take the
// no-effect branch pinned in the dedicated #1482 arms.
const caster = { name: 'TestWizard', rules: '2024' };

const makeSummary = (creature) => ({ creatures: [creature] });
const GOBLIN_80 = { name: 'Goblin', maxHp: 80, currentHp: 80 };

let consoleError;
let popups;
const onPopup = (e) => popups.push(e.detail);

/** hp_change entries of the span (:344-:354): the ONLY log it emits. */
function hpChangeTuples() {
  return vi.mocked(addEntry).mock.calls.filter(([, e]) => e.type === 'hp_change');
}

/* ------------------------------------------------------------------ */
/*  Tests                                                             */
/* ------------------------------------------------------------------ */

describe('helpers.js applyPowerWordKillToTarget — module-direct PWK span (:326-:401)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    popups = [];
    window.addEventListener('damage-popup', onPopup);
    getRuntimeValue.mockReturnValue(undefined);
    getCombatContext.mockResolvedValue(makeSummary(GOBLIN_80));
    // Lane hygiene (#1482): the delta arm's addEntry-reject override and the
    // HP-census getRuntimeValue override are implementations —
    // clearAllMocks does NOT restore them — re-arm canonical behavior.
    addEntry.mockImplementation(() => Promise.resolve());
    // Span ignores applyDamageToTarget's return value (:356/:374) — no
    // stub needed; undefined return is the honest sink.
  });

  afterEach(() => {
    window.removeEventListener('damage-popup', onPopup);
    consoleError.mockRestore();
    vi.restoreAllMocks();
  });

  it('NPC kill at 80 HP: exact forward tuple (snapshot identity, damage == currentHp, full opts), dead-threshold log dispatched BEFORE the write, full popup key-set without rolls/formula, zero runtime reads, quiet console', async () => {
    const summary = makeSummary(GOBLIN_80);
    getCombatContext.mockResolvedValue(summary);

    await applyPowerWordKillToTarget('Goblin', caster, CAMPAIGN);

    // Forward (:356): identity of the fetched snapshot + currentHp as the
    // damage number — instant death implemented AS damage, not a flag.
    expect(vi.mocked(applyDamageToTarget).mock.calls).toEqual([[summary, 'Goblin', 80, ['Psychic'], { campaignName: CAMPAIGN, characters: [], ignoreResistance: false, attackerName: 'TestWizard' }]]);
    expect(vi.mocked(applyDamageToTarget).mock.calls[0][0]).toBe(summary);
    // Log (:344-:354): exact key-set — NO timestamp key (no-clock),
    // threshold 'dead', isUnconscious false, delta -currentHp.
    expect(hpChangeTuples()).toEqual([[CAMPAIGN, {
      type: 'hp_change', targetName: 'Goblin', delta: -80, currentHp: 0, maxHp: 80,
      isHealing: false, isUnconscious: false, threshold: 'dead', note: 'Power Word Kill',
    }]]);
    // Order tap (#1481 heal-lane twin form): log (:344) precedes write (:356).
    expect(vi.mocked(addEntry).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(applyDamageToTarget).mock.invocationCallOrder[0]);
    // Kill popup (:358-:366): exactly five keys — no rolls/formula, the
    // contrast with the damage arm pinned in the next test.
    expect(popups).toEqual([{
      targetName: 'Goblin', sourceName: 'TestWizard', spellName: 'Power Word Kill',
      popupText: 'Goblin was slain by Power Word Kill', damageType: 'Psychic',
    }]);
    // NPC never consults the runtime store (:337-:339 isPlayer ternary).
    expect(vi.mocked(getRuntimeValue).mock.calls).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('boundary at disk threshold: currentHp 100 dies outright for BOTH a 2024 and a 5e caster (both disks: "100 hit points or fewer"; the kill arm never consults rules) while a 2024 caster at 101 takes the single 12d12 roll and the full damage-arm popup bytes (#1482: the 5e 101 no-effect arm is owned by the 5e-disk-law test)', async () => {
    // Arm A — 100 HP ties the threshold and KILLS for either ruleset
    // (kills M1 `<=`->`<`, M2, and any rules-gating of the kill arm).
    for (const armCaster of [caster, { name: 'TestWizard', rules: '5e' }]) {
      vi.clearAllMocks();
      popups = [];
      const at100 = makeSummary({ name: 'Knight', maxHp: 100, currentHp: 100 });
      getCombatContext.mockResolvedValue(at100);

      await applyPowerWordKillToTarget('Knight', armCaster, CAMPAIGN);

      expect(vi.mocked(applyDamageToTarget).mock.calls).toEqual([[at100, 'Knight', 100, ['Psychic'], { campaignName: CAMPAIGN, characters: [], ignoreResistance: false, attackerName: 'TestWizard' }]]);
      expect(hpChangeTuples()[0][1].threshold).toBe('dead');
      expect(popups[0].popupText).toBe('Knight was slain by Power Word Kill');
      expect(vi.mocked(rollExpression).mock.calls).toEqual([]);
    }

    // Arm B — 101 HP survives to the damage arm (kills M2/M4/M7).
    vi.clearAllMocks();
    popups = [];
    const over = makeSummary({ name: 'Ogre', maxHp: 200, currentHp: 101 });
    getCombatContext.mockResolvedValue(over);

    await applyPowerWordKillToTarget('Ogre', caster, CAMPAIGN);

    expect(vi.mocked(rollExpression).mock.calls).toEqual([['12d12']]);
    expect(vi.mocked(applyDamageToTarget).mock.calls).toEqual([[over, 'Ogre', 5, ['Psychic'], { campaignName: CAMPAIGN, characters: [], ignoreResistance: false, attackerName: 'TestWizard' }]]);
    // Damage arm emits NO hp_change log and NO threshold — log census empty.
    expect(vi.mocked(addEntry).mock.calls).toEqual([]);
    // Damage popup (:376-:386): seven keys — rolls + formula present here.
    expect(popups).toEqual([{
      targetName: 'Ogre', sourceName: 'TestWizard', spellName: 'Power Word Kill',
      popupText: 'Ogre took 5 Psychic damage (too healthy to kill)', damageType: 'Psychic',
      rolls: [5], formula: '12d12',
    }]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('HP-source census (:336-:339): player runtime currentHitPoints beats snapshot 150 and picks the kill arm while maxHp stays snapshot-only (heal :311 asymmetry — hitPoints never read); NPC row missing currentHp falls back ?? maxHp', async () => {
    // Arm A — player: runtime 50 beats snapshot 150 (kills M8 isPlayer flip:
    // the NPC read of the same snapshot would take the 12d12 arm).
    const summary = makeSummary({ name: 'TestWizard', type: 'player', maxHp: 200, currentHp: 150 });
    getCombatContext.mockResolvedValue(summary);
    getRuntimeValue.mockImplementation((char, key) => (key === 'currentHitPoints' ? 50 : undefined));

    await applyPowerWordKillToTarget('TestWizard', caster, CAMPAIGN);

    expect(vi.mocked(applyDamageToTarget).mock.calls).toEqual([[summary, 'TestWizard', 50, ['Psychic'], { campaignName: CAMPAIGN, characters: [], ignoreResistance: false, attackerName: 'TestWizard' }]]);
    const log = hpChangeTuples()[0][1];
    // maxHp :349 reads creature.maxHp from the snapshot — kill side has NO
    // runtime 'hitPoints' read (heal :311 does; asymmetry cited #1481 twin).
    expect(log).toEqual({
      type: 'hp_change', targetName: 'TestWizard', delta: -50, currentHp: 0, maxHp: 200,
      isHealing: false, isUnconscious: false, threshold: 'dead', note: 'Power Word Kill',
    });
    // Read census: exactly one key, arity 2 vs REAL getRuntimeValue usage.
    expect(vi.mocked(getRuntimeValue).mock.calls).toEqual([['TestWizard', 'currentHitPoints']]);

    // Arm B — NPC currentHp absent: `creature.currentHp ?? creature.maxHp`
    // (:339) treats a missing row value as full HP: 90 <= 100 -> kill arm.
    vi.clearAllMocks();
    const noHpRow = makeSummary({ name: 'Ogre', maxHp: 90 });
    getCombatContext.mockResolvedValue(noHpRow);

    await applyPowerWordKillToTarget('Ogre', caster, CAMPAIGN);

    expect(vi.mocked(applyDamageToTarget).mock.calls[0][2]).toBe(90);
    expect(hpChangeTuples()[0][1].threshold).toBe('dead');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('fix#337S #1482 delta normalization (:347): an already-dead (currentHp 0) NPC logs delta 0 matching the 0 damage forwarded — log/write convergence; a rejected fire-and-forget addEntry swallows to console "[spellCast] Error:" and the kill proceeds', async () => {
    // :347 `currentHp === 0 ? 0 : -currentHp` truth: currentHp 0 logs delta 0
    // while :356 forwards 0 damage — the old `-maxHp` phantom is gone
    // (#1482, M6 planned flip).
    const dead = makeSummary({ name: 'Goblin', maxHp: 80, currentHp: 0 });
    getCombatContext.mockResolvedValue(dead);

    await applyPowerWordKillToTarget('Goblin', caster, CAMPAIGN);

    expect(hpChangeTuples()).toEqual([[CAMPAIGN, {
      type: 'hp_change', targetName: 'Goblin', delta: 0, currentHp: 0, maxHp: 80,
      isHealing: false, isUnconscious: false, threshold: 'dead', note: 'Power Word Kill',
    }]]);
    expect(vi.mocked(applyDamageToTarget).mock.calls[0][2]).toBe(0);

    // Fire-and-forget log rejection (:354): swallowed to console.error with
    // exact bytes; the damage write is unaffected.
    vi.clearAllMocks();
    const err = new Error('log down');
    addEntry.mockImplementation(() => Promise.reject(err));
    const deadAgain = makeSummary({ name: 'Goblin', maxHp: 80, currentHp: 0 });
    getCombatContext.mockResolvedValue(deadAgain);

    await expect(applyPowerWordKillToTarget('Goblin', caster, CAMPAIGN)).resolves.toBeUndefined();
    await Promise.resolve(); // flush the rejected addEntry microtask
    await Promise.resolve();

    expect(consoleError).toHaveBeenCalledWith('[spellCast] Error:', err);
    expect(vi.mocked(applyDamageToTarget).mock.calls).toHaveLength(1);
  });

  it('abort guards (:331, :334): null combat context or absent creature row produce an identical full no-op — one fetch, zero runtime reads, zero damage, zero logs, zero popups, resolves undefined', async () => {
    // Guard 1 — :331 null summary.
    getCombatContext.mockResolvedValue(null);
    await expect(applyPowerWordKillToTarget('Goblin', caster, CAMPAIGN)).resolves.toBeUndefined();
    expect(vi.mocked(getCombatContext).mock.calls).toEqual([[CAMPAIGN]]);
    expectFullNoOp();

    // Guard 2 — :334 creature absent from a healthy snapshot.
    vi.clearAllMocks();
    getCombatContext.mockResolvedValue(makeSummary({ name: 'Other', maxHp: 50, currentHp: 50 }));
    await expect(applyPowerWordKillToTarget('Goblin', caster, CAMPAIGN)).resolves.toBeUndefined();
    expect(vi.mocked(getCombatContext).mock.calls).toEqual([[CAMPAIGN]]);
    expectFullNoOp();
  });

  it('CLA-392 shared-snapshot short-circuit (:330): a supplied combatSummary skips getCombatContext entirely and is forwarded by identity (the 5e-modal dispatch of #1471/#1478 passes it positionally as the 4th arg)', async () => {
    const shared = makeSummary(GOBLIN_80);

    await applyPowerWordKillToTarget('Goblin', caster, CAMPAIGN, shared);

    expect(vi.mocked(getCombatContext).mock.calls).toEqual([]);
    expect(vi.mocked(applyDamageToTarget).mock.calls[0][0]).toBe(shared);
  });

  it('#1482 5e disk law: >100 HP takes NO damage, NO roll, NO popup — "Otherwise, the spell has no effect" (spells.json:7588); loud ability_use no-effect log for BOTH an explicit-5e and an UNSET caster (unset defaults to 5e per rulesFactory)', async () => {
    // Pre-fix capture (#1482): the unfixed span applied 12d12 Psychic here for
    // BOTH rulesets — damage the 5e law does not grant. This pin goes GREEN
    // only with the ruleset branch (house selector fix#98: playerStats.rules).
    // The UNSET arm also kills the `rules !== '5e'` mutant: an unset cast
    // must take the no-effect branch, never the 2024 fallback.
    for (const noEffectCaster of [{ name: 'TestWizard', rules: '5e' }, { name: 'TestWizard' }]) {
      vi.clearAllMocks();
      popups = [];
      const over = makeSummary({ name: 'Ogre', maxHp: 200, currentHp: 101 });
      getCombatContext.mockResolvedValue(over);

      await applyPowerWordKillToTarget('Ogre', noEffectCaster, CAMPAIGN);

      // No dice, no damage write, no popup, no hp_change — pure no-effect.
      expect(vi.mocked(rollExpression).mock.calls).toEqual([]);
      expect(vi.mocked(applyDamageToTarget).mock.calls).toEqual([]);
      expect(popups).toEqual([]);
      expect(hpChangeTuples()).toEqual([]);
      // Loud per AGENTS.md (every automation logs): exact no-effect census.
      expect(vi.mocked(addEntry).mock.calls).toEqual([[CAMPAIGN, {
        type: 'ability_use', characterName: 'TestWizard', abilityName: 'Power Word Kill',
        description: 'Power Word Kill on Ogre: target has 101 hit points (more than 100) — the spell has no effect.',
      }]]);
      expect(consoleError).not.toHaveBeenCalled();
    }
  });
});

/** Complete no-op census shared by both abort guards (heal-lane twin form). */
function expectFullNoOp() {
  expect(vi.mocked(getRuntimeValue).mock.calls).toEqual([]);
  expect(vi.mocked(applyDamageToTarget).mock.calls).toEqual([]);
  expect(vi.mocked(rollExpression).mock.calls).toEqual([]);
  expect(vi.mocked(addEntry).mock.calls).toEqual([]);
  expect(popups).toEqual([]);
}