// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CLA-120 AoE payload lane — savePath.js resolveAoeEmpoweredEvocationMod (:213-216) +
// resolveAoeDamageInfo (:223-233) (fix git 9f4a06ba6, cited verbatim: 'CLA-120 =
// Empowered Evocation: INT modifier added TWICE per damage roll (duplicate folds +
// per-target AoE fold)'). SAVEPATH'S CONTRACT AT THIS SEAM: ship dice-only
// payload.damage + the gated scalar empoweredEvocationIntMod; the INT adder is NEVER
// baked into the shared formula (the picker rolls per target — a baked adder would
// fold once per target, the ORIGINAL bug) and NEVER rides alongside a marker-bearing
// formula (the carrier gate savePath.js:215 `empEvocFormula !== damageExpression` is
// the dedupe — the pre-baked row kills it). Fold-ONCE-per-target semantics live
// downstream: SaveAttackAoeModal's foldEmpoweredEvocationOnce (:760-763) + cast stamp
// (stampEmpoweredEvocationTarget :775-780, stamped at :2069) own the per-target loop —
// pinned by SaveAttackAoeModal.cla120-empowered-evocation.test.jsx, NOT re-grown here;
// this file owns WHICH BYTES leave cast resolution.
//
// HALVING-vs-FOLD ORDER DETERMINATION (mod-then-half, ship-shape): the modal folds the
// adder into the formula BEFORE rolling (SaveAttackAoeModal.jsx:340-343), so it sits
// INSIDE rawDamage and computeDamageAfterEvasion (:348) floors the MODIFIED total on
// dcSuccess:'half'. 'half then mod' would require the mod applied after :348 — it is
// not. Matches RAW (halving applies to the total), so no 🔴.
//
// NEGATIVE-MOD STATUS (fix#1468(a) signed-fold law — FIXED 2026-12-14): the
// damageCalculation.js clamp is GONE — resolveEmpoweredEvocationIntMod (:51-75) returns
// the SIGNED modifier and damageCalculation-cla120.test.js T3 pins the signed fold
// ('2d10 - 1 [Empowered Evocation]'). The AoE lane's former `> 0` clamps (savePath.js
// carrier gate :215 + modal fold/stamp gates :761/:776) are GONE with it — the payload
// ships the SIGNED scalar (T2-r4) and the modal renders ' - N' onto the stamped target's
// roll (diceRoller [+-]\d+ grammar; appendBonusTerm twin, damageCalculation.js:86-95).
//
// Quirk census (this span):
//  - object-not-value presence gate: damageCalculation.js:74 reads spell.damage the
//    OBJECT, never the dice VALUE — a {3:'0'} ladder still rides intMod 5 next to
//    payload damage '0' (T2-r6, shipped byte pinned).
//  - implicit-undefined-vs-explicit-null: empoweredEvocationIntMod is ALWAYS a number
//    on this popup (savePath.js:215/:229 scalar arms) — 'null' rows are impossible;
//    typeof pinned in T1 (#1488 family).
//  - golden degrade twin (fix#126-boundary): automation.passives absent is intercepted by
//    the damageCalculation.js resolveEmpoweredEvocationIntMod guard (:65-69) BEFORE the
//    REAL selector's throw arm (postCastRiderService.js:266-279, byte-faithful mock
//    below) — the cast COMPLETES (raw dice + intMod 0, EE term forfeited), loud
//    console.error once, selector never reached — T3.
//  - chokepoint economics: the fold unit is evaluated ONCE per cast inside
//    resolveAoeDamageInfo (:229) — NOT per target; exact call counts pinned T1/T2.
//  - NO-CLOCK: payload carries strings + scalars only; duration rides only the
//    condition popup (savePath-aoe-damage.test.js exact key-set owner).
//
// Family split (cited, not duplicated): exact payload key-set / ladder / overlay+fetch /
// dc-success chain / soulstitch tuple / radiantSoulChaMod -> savePath-aoe-damage.test.js;
// fold-unit bake/dedupe/deny-table/marker-vs-value/signed-negatives ->
// damageCalculation-cla120.test.js; per-target stamp fold ->
// SaveAttackAoeModal.cla120-empowered-evocation.test.jsx; [Overchannel Maximize] suffix
// x EE -> savePath-aoe-overchannel.test.js; selectors -> postCastRiderService.test.js;
// 5e/2024 shape normalization + hub routing (incl. 2024 Fireball) -> aoeSpells.test.js /
// spellCastService.featureTriggers.test.js.
//
// Mock census vs savePath.js REAL import graph:
//   diceRoller            bare vi.fn — NEVER rolled on the AoE lane; accidental cast-time
//                         rolls die on not.toHaveBeenCalled (sibling canon
//                         savePath-aoe-damage.test.js).
//   postCastRiderService  triggerSculptSpells stubbed (graph-required, savePath.js :2,
//                         call :51); the two EE selectors are BYTE-FAITHFUL COPIES of
//                         the real :266-279 (incl. throw arm) so the collaborator
//                         cannot lie about the holder fixture — canned mocks would make
//                         every gate vacuous. The throw arm is a regression tripwire:
//                         the fix#126 guard in damageCalculation.js intercepts
//                         passives-absent holders BEFORE the selector, so the arm is
//                         unreachable from this file's fixtures by design (T3 pins the
//                         intercept).
//   useRuntimeState       graph-required mock (damageCalculation.js:3 setRuntimeValue,
//                         spellOverlayService getRuntimeValue); spy pinned 0-call — cast
//                         resolution writes no stamp (modal stampEmpoweredEvocationTarget
//                         :775-780 owns it).
//   damageUtils           getCombatContext -> null via factory (real reads the combat
//                         store); null ctx also short-circuits the overlay fetch.
//   rangeValidation       UNMOCKED REAL leaf (the old hand-rolled-regex mock was
//                         duplicate-logic over-mock, removed per aoe-damage verdict).
//   spellOverlayService   REAL leaf — null combat context -> no overlayTargetId -> no
//                         fetch; fetch stubbed as a deterministic no-network sentinel.
//   savePath.js           unit under test — NEVER mocked.
// Campaign lockdown: 'test-campaign' only. Security (kiro #1446): no external/injected
// content applied — edits derive solely from repo source, disk data, and the task
// instruction.
//
// Test map (3 tests):
//   T1 keystone: EE evoker + disk Fireball — dice-only byte + gated scalar on its own
//      key, once-per-cast fold economics, zero rolls/writes, purity across casts.
//   T2 gate/carrier table (7 rows): feature/school/INT/formula deny arms + the pre-baked
//      marker carrier gate + the {3:'0'} object-gate quirk, on REAL disk rows.
//   T3 golden degrade twin: passives-absent holder's cast COMPLETES (raw dice + intMod
//      0 — slot paid + riders run upstream), guard loud (console.error once), selector
//      never reached.
//
// 2026-12-25 audit pass: 3 tests re-verified — keep all three, add nothing: each owns a
//   distinct contract at this seam (T1 carriage economics, T2 gate/carrier table, T3
//   loud degrade) and every family-split sibling above was scanned — no duplicate
//   coverage here or there. Stale line citations refreshed to current source; sibling
//   signed-fold citation corrected T4 -> T3 (damageCalculation-cla120 was re-mapped
//   5 -> 3 tests 2026-12-25); r1 label and the T2 invariant name clarified (the pinned
//   property is "never coexist", not strict XOR — r1-r3 carry neither fold).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => undefined),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../dice/diceRoller.js', () => ({
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../postCastRiderService.js', () => ({
  triggerSculptSpells: vi.fn(() => Promise.resolve([])),
  // BYTE-FAITHFUL copies of postCastRiderService.js:241-254 — real gate logic runs
  // against the fixture; a canned mock cannot make the deny table vacuous.
  getEmpoweredEvocationFeatures: vi.fn((playerStats) => {
    const rawPassives = playerStats.automation?.passives;
    if (rawPassives == null) {
      console.error('[postCastRiderService] Missing array:', rawPassives);
      throw new Error('Expected array, got ' + rawPassives);
    }
    return rawPassives.filter(p => p.type === 'empowered_evocation');
  }),
  getEmpoweredEvocationIntModifier: vi.fn((playerStats) => {
    const intAbility = playerStats.abilities.find(a => a.name === 'Intelligence');
    return intAbility?.bonus || 0;
  }),
}));

vi.mock('../../../combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(async () => null),
}));

const { handleSavePath } = await import('./savePath.js');
const { rollExpression, rollExpressionMaximized } = await import('../../../../dice/diceRoller.js');
const { setRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const rider = await import('../../postCastRiderService.js');

const readDisk = (p) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8'));
const spellByName = (list, name) => {
  const sp = list.find((s) => s.name === name);
  if (!sp) throw new Error(`disk row missing: ${name}`);
  return sp;
};

// Disk rows — REAL bytes, programmatic reads, no fabricated ladders.
const spells5e = readDisk('public/data/spells.json');
const FIREBALL_5E = spellByName(spells5e, 'Fireball');
const CIRCLE_5E = spellByName(spells5e, 'Circle of Death');

// Generic deep walk (5e subclasses[].class_levels[].features vs 2024 majors[].features)
// — cla120-lane canon shape; the EE passive is the REAL disk automation row.
const findEE = (node) => {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findEE(n);
      if (hit) return hit;
    }
    return null;
  }
  if (node.name === 'Empowered Evocation' && node.automation?.type === 'empowered_evocation') return node;
  for (const key of Object.keys(node)) {
    const hit = findEE(node[key]);
    if (hit) return hit;
  }
  return null;
};
const EE_PASSIVE = { name: findEE(readDisk('public/data/classes.json')).name, type: 'empowered_evocation' };

function evoker(intBonus = 5, withFeature = true) {
  return {
    name: 'TestEvoker',
    abilities: [{ name: 'Intelligence', bonus: intBonus }],
    automation: { passives: withFeature ? [EE_PASSIVE] : [] },
  };
}

function makeArgs(overrides = {}) {
  return {
    spell: FIREBALL_5E,
    fullSpell: FIREBALL_5E,
    metaCtx: {},
    playerStats: evoker(),
    campaignName: 'test-campaign',
    mapName: null,
    getRuntimeValue: vi.fn(() => undefined),
    innateSorceryActive: false,
    effectiveDamageType: 'Fire',
    spellSaveDc: 18,
    overchannelActive: false,
    overchannelUseCount: 0,
    hasInvisible: false,
    ...overrides,
  };
}

const fetchSpy = vi.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({ overlays: [] }) }));

/* KILL MATRIX (this lane; fold-unit M-table lives in damageCalculation-cla120) */
/* K1  school gate, case-normalized (damageCalculation.js:72-73)     -> T1 allow, T2-r2 deny */
/* K2  feature gate: INT selector short-circuits when feature absent  -> T2-r1              */
/* K3  INT arm: 0 ships scalar 0; NEGATIVE ships SIGNED (fix#1468(a)) -> T2-r3,r4           */
/* K4  spell.damage presence gate reads the OBJECT not the dice value -> T2-r5,r6           */
/* K5  carrier dedupe: marker-bearing formula => intMod must NOT ride  -> T2-r7             */
/*     (savePath.js:215 `!== damageExpression` — the exact anti-double- fold line of the    */
/*     ORIGINAL per-target-bake bug)                                                        */
/* K6  payload scalar always a number, never null/undefined            -> T1                */
/* K7  dice-only damage byte + separate int key (fix commit body)      -> T1, T2            */
/* K8  fold unit evaluated ONCE per cast, never per target              -> T1, T2           */
/* K9  no stamp / no runtime write at cast resolution (modal owns it)   -> T1                */
/* K10 dice never rolled at cast time — picker rolls per target         -> T1, T2            */
/* K11 golden degrade twin: passives-absent holder's cast COMPLETES (zero-term EE, raw  */
/*     dice), the fix#126 guard short-circuits before the selector, loud console.error   */
/*                                                                                           -> T3         */

describe('savePath AoE payload — CLA-120 Empowered Evocation one-roll-per-cast carriage (dice-only damage + gated INT scalar)', () => {
  let consoleSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', fetchSpy);
    // disk-drift alarms — every byte pinned below must still match disk.
    expect(FIREBALL_5E.damage.damage_at_slot_level['3']).toBe('8d6');
    expect(CIRCLE_5E.school).toBe('Necromancy');
    expect(CIRCLE_5E.damage.damage_at_slot_level['6']).toBe('8d6');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('EE evoker + disk Fireball: dice-only damage byte with the INT scalar on its own key — folded once-per-cast (not per-target), rolled and stamped downstream only', async () => {
    const args = makeArgs();
    const p1 = (await handleSavePath(args)).automationPopup;

    expect(p1.modalName).toBe('saveAttackAoe');
    expect(p1.payload.damage).toBe(FIREBALL_5E.damage.damage_at_slot_level['3']); // disk byte '8d6'
    expect(p1.payload.damage).not.toContain('[Empowered Evocation]'); // K7 — the CLA-120 core: no per-target bake
    expect(p1.payload.empoweredEvocationIntMod).toBe(5);
    expect(typeof p1.payload.empoweredEvocationIntMod).toBe('number'); // K6 — never null/undefined on this popup

    // K8 once-per-cast fold economics: the gate unit is evaluated EXACTLY ONCE per cast
    // with the caster tuple — never per target (the original per-target-bake bug),
    // never zero.
    expect(rider.getEmpoweredEvocationFeatures.mock.calls).toEqual([[args.playerStats]]);
    expect(rider.getEmpoweredEvocationIntModifier.mock.calls).toEqual([[args.playerStats]]);

    // K9/K10: nothing rolls, nothing writes at cast resolution — the modal rolls per
    // target and owns the pendingEmpoweredEvocationTarget stamp.
    expect(rollExpression).not.toHaveBeenCalled();
    expect(rollExpressionMaximized).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();

    // Purity: a second identical cast ships a FRESH popup object carrying
    // byte-identical primitives, and still exactly ONE fold-unit evaluation per cast
    // (2 total across 2 casts — never N-per-target).
    const p2 = (await handleSavePath(makeArgs())).automationPopup;
    expect(p2).not.toBe(p1);
    expect(p2.payload.damage).toBe(p1.payload.damage);
    expect(p2.payload.empoweredEvocationIntMod).toBe(p1.payload.empoweredEvocationIntMod);
    expect(rider.getEmpoweredEvocationFeatures).toHaveBeenCalledTimes(2);
    expect(rider.getEmpoweredEvocationIntModifier).toHaveBeenCalledTimes(2);
  });

  it('gate/carrier deny+allow table — exact (damage byte, INT scalar) pairs, and the CLA-120 invariant: a marker inside damage and a nonzero INT scalar never coexist (one of the two folds is always dead)', async () => {
    const rows = [
      { label: 'r1 feature-absent wizard: passives [] — the feature gate denies and the INT selector short-circuits (never called)',
        args: makeArgs({ playerStats: evoker(5, false) }),
        damage: '8d6', intMod: 0, intCalls: 0 },
      { label: 'r2 school gate on REAL disk row (Circle of Death, Necromancy, CON, 8d6@6)',
        args: makeArgs({ spell: CIRCLE_5E, fullSpell: CIRCLE_5E, effectiveDamageType: 'Necrotic', spellSaveDc: 19 }),
        damage: '8d6', intMod: 0, intCalls: 1 },
      { label: 'r3 INT modifier 0',
        args: makeArgs({ playerStats: evoker(0) }),
        damage: '8d6', intMod: 0, intCalls: 1 },
      { label: 'r4 NEGATIVE INT -5: fix#1468(a) signed-fold law — the SIGNED scalar -5 rides the payload (clamp GONE); the modal renders \' - 5\' onto the stamped first target\'s roll (SaveAttackAoeModal.cla120 lane)',
        args: makeArgs({ playerStats: evoker(-5) }),
        damage: '8d6', intMod: -5, intCalls: 1 },
      { label: 'r5 no damage ladder: damage-object gate passes, fold skips the null formula — carrier gate needs a formula, payload falls to the "0" default',
        args: makeArgs({ spell: { ...FIREBALL_5E, damage: { damage_type: 'Fire' } }, fullSpell: { ...FIREBALL_5E, damage: { damage_type: 'Fire' } } }),
        damage: '0', intMod: 0, intCalls: 1 },
      { label: 'r6 QUIRK zero-dice ladder {3:"0"}: presence gate reads the OBJECT not the value — INT 5 rides next to dice byte "0" (shipped byte pinned)',
        args: makeArgs({ fullSpell: { ...FIREBALL_5E, damage: { damage_type: 'Fire', damage_at_slot_level: { 3: '0' } } } }),
        damage: '0', intMod: 5, intCalls: 1 },
      { label: 'r7 PRE-BAKED ladder (original bug shape): marker byte passthrough, intMod FORCED 0 by the carrier gate — modal can never double-fold (marker-vs-value dedupe owned by damageCalculation-cla120 T1)',
        args: makeArgs({ fullSpell: { ...FIREBALL_5E, damage: { damage_type: 'Fire', damage_at_slot_level: { 3: '8d6 + 5 [Empowered Evocation]' } } } }),
        damage: '8d6 + 5 [Empowered Evocation]', intMod: 0, intCalls: 1 },
    ];

    for (const row of rows) {
      rider.getEmpoweredEvocationFeatures.mockClear();
      rider.getEmpoweredEvocationIntModifier.mockClear();
      const popup = (await handleSavePath(row.args)).automationPopup;
      const { damage, empoweredEvocationIntMod: intMod } = popup.payload;

      expect(popup.modalName, row.label).toBe('saveAttackAoe');
      expect(damage, row.label).toBe(row.damage);
      expect(intMod, row.label).toBe(row.intMod);
      // CLA-120 INVARIANT: a marker inside damage and a rideable int scalar must
      // NEVER coexist — one of the two folds is always dead (per row; r1-r3 carry
      // neither, so the property is "at most one", not strict XOR).
      expect(damage.includes('[Empowered Evocation]') && intMod !== 0, row.label).toBe(false);
      expect(rider.getEmpoweredEvocationFeatures, row.label).toHaveBeenCalledTimes(1); // K8 ONE gate eval per cast
      expect(rider.getEmpoweredEvocationFeatures.mock.calls[0], row.label).toHaveLength(1); // full tuple vs REAL arity
      expect(rider.getEmpoweredEvocationIntModifier, row.label).toHaveBeenCalledTimes(row.intCalls);
      expect(rollExpression, row.label).not.toHaveBeenCalled(); // K10
    }
    expect(consoleSpy).not.toHaveBeenCalled(); // every gate above is silent
  });

  it('golden degrade twin (fix#126-boundary): a holder WITHOUT automation COMPLETES the cast — raw dice + intMod 0 ride the payload (EE term forfeited, formula passthrough), the guard is loud (console.error once) and the throwing selector is NEVER reached', async () => {
    const args = makeArgs({ playerStats: { name: 'TestEvoker', abilities: [{ name: 'Intelligence', bonus: 5 }] } });

    // fix#126 law at THIS seam: handleSavePath RESOLVES with a well-formed popup
    // instead of rejecting — upstream (index.js) consumes the result, so the slot is
    // paid and runPostCastTriggersMerged runs the post-cast riders (pre-fix the
    // rejection killed executeSpellCast WHOLE: paid slot + every rider).
    const popup = (await handleSavePath(args)).automationPopup;

    expect(popup.modalName).toBe('saveAttackAoe');
    expect(popup.payload.damage).toBe('8d6'); // disk byte — raw dice, no EE marker baked
    expect(popup.payload.empoweredEvocationIntMod).toBe(0); // zero-term EE — the adder is forfeited, never fatal
    // The damageCalculation.js guard short-circuits BEFORE the selector: the
    // byte-faithful mock's throw arm is unreachable. A regression that removes the
    // guard fails THIS test with the old crash (rejection) — the pin flips loudly.
    expect(rider.getEmpoweredEvocationFeatures).not.toHaveBeenCalled();
    expect(rider.getEmpoweredEvocationIntModifier).not.toHaveBeenCalled();
    expect(rollExpression).not.toHaveBeenCalled();
    expect(rollExpressionMaximized).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(consoleSpy).toHaveBeenCalledTimes(1); // no-fallback law: loud, never silent — the overchannel sibling degrades loud too
    expect(consoleSpy).toHaveBeenCalledWith('[spellCast] empoweredEvocationPassives: playerStats.automation.passives is missing');
  });
});