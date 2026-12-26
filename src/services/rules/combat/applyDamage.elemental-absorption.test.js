// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0681 consumer lane — Elemental Absorption (Elemental Cultist, 1/Day): the
// press-at-pending-hit resolver stamps a one-shot activeBuffs entry
// {effect:'elemental_absorption', resistanceTypes:[<type>]}; applyDamageToTarget
// folds ONLY that buff's resistanceTypes into an NPC's live resistances
// (addElementalAbsorptionResistances :336-342, NPC-only branch :1263-1267 —
// halves THAT instance) and consumeElementalAbsorptionOnApply (:1501-1534,
// call site :1583) strips the stamp + logs the raw→halved detail when the guard
// clauses hold: armed buff (:1504-1505), damage type matched
// case-insensitively (:1506-1508), halving actually resisted — or a save-lane
// marker with no immunity (:1509-1514). THP granted at press absorbs the
// halved instance before HP. No RNG, no wall-clock on this seam (the call site
// is turn-driven).
// Cite owners (NEVER re-driven here):
// - generic resistance/immunity arithmetic CANON → applyDamage.helpers.test.js :52-84 (#1182)
// - player-only generic buff resistanceTypes channel → applyDamage.buffs.test.js (#1184)
// - press-side gate (1/Day uses, reacted/type refusals, THP grant) → MonsterCardHelpers.gated-reaction.test.js (#180 flake fixed @ledger)
// - elemental AFFINITY sibling is axis-distinct (player chooser live-key lane, CLA-110) — never absorbed here
// - FT-009 chooser twin → applyDamage.energy-resistance.test.js
// Runtime stubbed KEYED by `${target}.${key}` — store-faithful, order-independent,
// no positional chains (#1137/#1057). Fixtures are disk-shape verbatim: Elemental
// Cultist hit_points 135, resistances/immunities [] (monsters.json :21634, #977).
// Campaign-keyed consume-write tuple asserted (#932/#1019); decoy buff survives
// byte-distinct (one-shot consume census #1183); zero-is-data leg honest (#945).
// diceRoller kept for the transitive automation import graph, verified live (#1094/#1132).
//
// old -> new map (this pass 2026-12-24, 14 -> 10 cases — trim only, no
// behavioral loss):
// - REMOVED "no armed stamp: plain full damage" — identical consume-guard early
//   return (:1504-1505) as the buff-shape falsifier, whose assertions subsume it.
// - REMOVED it.each "Cold passes full" row — byte-identical execution path to
//   the "Poison passes full" row (unmatched-type guard, :1506-1508 is
//   lane-independent).
// - REMOVED save-lane "marker + unmatched type" and "marker + no armed buff"
//   legs — the same lane-independent guards already falsified by the attack-lane
//   rows; the save lane's UNIQUE clause is the immunity leg (:1513), kept.
// Earlier passes (4 -> 5, 2026-10): halve+consume / THP / guard census /
// buff-shape falsifier / save-lane marker describe — all kept.
// W8(a) owner ruling (2026-12-18) — the save-lane convention: the save lanes
// (SaveAttackAoeModal :231/:361 — the ElementalAttunement paths ride it) locally
// pre-reduce (the armed absorption fold included) and ride ignoreResistance:true, so the engine's details carry NO
// 'resistant' from those instances. The lane's preResistanceRawDamage marker (the
// instance value BEFORE its pre-reduction) is what the consumer sees: armed +
// matched + marker → CONSUME + honest marker-numbered log. Pinned in the
// save-lane describe at the file bottom; the attack-lane pins above are the
// unchanged twin (the ruling scopes the attack lane — its behavior does not move).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// diceRoller: rollD20 imported directly by applyDamage.js:3; rollExpression stays
// because automation/index.js is transitively live via this lane's import graph (#1094/#1132).
vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

// Store-faithful keyed stub: keys are `${target}.${runtimeKey}`; every unstubbed
// read returns undefined (each consumer guards it) — order-independent (#1057).
const store = {};
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[`${name}.${key}`]),
  setRuntimeValue: vi.fn((name, key, value) => { store[`${name}.${key}`] = value; }),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
}));
vi.mock('../../combat/concentration/concentrationRules.js', () => ({ rollConcentrationSave: vi.fn() }));
vi.mock('../../ui/utils.js', () => ({ default: { guid: vi.fn(() => 'g-1') } }));
vi.mock('../../ui/logService.js', () => ({ addEntry: vi.fn(() => Promise.resolve()) }));

import { applyDamageToTarget } from './applyDamage.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const CAMPAIGN = 'test-campaign';
const CULTIST = 'Elemental Cultist 1';
// Disk-shape fixture: monsters.json :21634 — hit_points 135, no innate resist/immune.
function cultist(over = {}) {
  return { name: CULTIST, type: 'npc', maxHp: 135, currentHp: 135, resistances: [], immunities: [], conditions: [], template: [], concentration: null, saveBonuses: {}, ...over };
}

const ABSORB = { effect: 'elemental_absorption', resistanceTypes: ['Fire'] };
// Decoy buff: generic entry that must survive the consume filter byte-distinct (#1183).
const DECOY = { effect: 'npc_rally', attackBonus: 2 };

function armedFire(tempHp = 0) {
  store[`${CULTIST}.activeBuffs`] = [ABSORB, DECOY];
  store[`${CULTIST}.tempHp`] = tempHp;
}

const buffStore = () => store[`${CULTIST}.activeBuffs`];
const stampArmed = () => (buffStore() || []).some(b => b && b.effect === 'elemental_absorption');
const absorptionLogs = () => addEntry.mock.calls.map(c => c[1]).filter(e => e && e.automationType === 'elemental_absorption_applied');

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(store)) delete store[k];
});
afterEach(() => vi.restoreAllMocks());

describe('MA-0681 applyDamage — elemental absorption NPC fold + one-shot consume', () => {
  it('halves the armed Fire instance, consumes ONLY the stamp, logs the raw→halved detail', async () => {
    armedFire(0);
    const cs = { round: 1, creatures: [cultist()] };
    const result = await applyDamageToTarget(cs, CULTIST, 22, ['Fire'], { campaignName: CAMPAIGN, characters: [] });
    expect(result.finalDamage).toBe(11);
    expect(result.damageReduced).toBe(true);
    expect(result.newHp).toBe(124);
    expect(result.resistanceDetails).toContainEqual({ damageType: 'Fire', status: 'resistant' });
    // one-shot consume: exact campaign-keyed write tuple, decoy survives byte-distinct.
    expect(setRuntimeValue).toHaveBeenCalledWith(CULTIST, 'activeBuffs', [DECOY], CAMPAIGN);
    expect(buffStore()).toEqual([DECOY]);
    expect(absorptionLogs()).toHaveLength(1);
    expect(absorptionLogs()[0]).toMatchObject({
      automationType: 'elemental_absorption_applied',
      characterName: CULTIST,
      damageTypes: ['Fire'],
      rawDamage: 22,
      appliedDamage: 11,
      tempHp: 0,
    });
  });

  // Guard falsifier leg table (#967): each row kills one distinct clause of the
  // consume guard — matched (:1506-1508 resisted-false legs) — while the absorbed
  // rows prove the fold+consume itself across byte-distinct casings/compositions.
  it.each([
    { label: 'lowercase fire halves + consumes (:1506 case-insensitive)', types: ['fire'], raw: 22, immunities: [], final: 11, consumed: true },
    { label: 'mixed Cold+Fire folds Fire, halves + consumes', types: ['Cold', 'Fire'], raw: 22, immunities: [], final: 11, consumed: true },
    { label: 'Poison passes full, stamp stays armed (unmatched :1507)', types: ['Poison'], raw: 22, immunities: [], final: 22, consumed: false },
    { label: 'Fire vs innate immunity is never resisted — damage 0, stamp stays armed (:1511-1514)', types: ['Fire'], raw: 22, immunities: ['Fire'], final: 0, consumed: false },
    { label: 'raw 0 damage is data — seam fires, consumes, logs 0 halved to 0 (#945)', types: ['Fire'], raw: 0, immunities: [], final: 0, consumed: true },
  ])('$label', async ({ types, raw, immunities, final, consumed }) => {
    armedFire(0);
    const cs = { round: 1, creatures: [cultist({ immunities })] };
    const result = await applyDamageToTarget(cs, CULTIST, raw, types, { campaignName: CAMPAIGN, characters: [] });
    expect(result.finalDamage).toBe(final);
    expect(stampArmed()).toBe(!consumed);
    expect(absorptionLogs()).toHaveLength(consumed ? 1 : 0);
    if (consumed) expect(buffStore()).toEqual([DECOY]);
  });

  // Buff-shape falsifier (:339/:1504): only entries carrying effect
  // 'elemental_absorption' AND an array resistanceTypes arm the fold/consume —
  // a generic Fire-resistance buff or a shapeless stamp must do nothing. This
  // also subsumes the no-stamp baseline: both legs early-return on the same
  // `!buff` guard (:1504-1505), so a separate "no armed buff" test is redundant.
  it('ignores generic buffs and stamps missing resistanceTypes — full damage, buffs untouched, no log', async () => {
    store[`${CULTIST}.activeBuffs`] = [{ effect: 'elemental_absorption' }, { effect: 'npc_rally', resistanceTypes: ['Fire'] }];
    const cs = { round: 1, creatures: [cultist()] };
    const result = await applyDamageToTarget(cs, CULTIST, 22, ['Fire'], { campaignName: CAMPAIGN, characters: [] });
    expect(result.finalDamage).toBe(22);
    expect(buffStore()).toHaveLength(2);
    expect(absorptionLogs()).toHaveLength(0);
  });

  it('THP absorbs the halved instance before HP; the log reports press-time THP standing', async () => {
    armedFire(10);
    const cs = { round: 1, creatures: [cultist()] };
    const result = await applyDamageToTarget(cs, CULTIST, 22, ['Fire'], { campaignName: CAMPAIGN, characters: [] });
    expect(result.finalDamage).toBe(11);
    // halved 11 into THP 10: THP depletes to 0, only the 1 excess reaches HP (#1160 delta).
    expect(store[`${CULTIST}.tempHp`]).toBe(0);
    expect(result.newHp).toBe(134);
    // consume logs BEFORE THP absorption writes, so standing shows the press grant of 10.
    expect(absorptionLogs()).toHaveLength(1);
    expect(absorptionLogs()[0].description).toBe(`${CULTIST} absorbs this instance of Fire damage — 22 halved to 11; 10 Temporary Hit Points standing.`);
    expect(absorptionLogs()[0].tempHp).toBe(10);
  });
});

// ── W8(a) owner ruling (2026-12-18): the save-lane convention ──
// The save lanes (SaveAttackAoeModal :231/:361) fold the armed absorption
// instance-resistance into their OWN local pre-reduction and ride the
// pre-reduced value with ignoreResistance:true + the preResistanceRawDamage marker. The
// engine applies the pre-reduced value UNCHANGED (no second halve — fixpass#645) and the
// consumer fires off the marker: the RAW "when you take damage" reading consumes an armed
// absorption on save damage too. The log's raw number is the marker (the value the
// halving acted ON) — the engine-side raw there equals the output, so claiming it would
// print "X halved to X".
describe('MA-0681 save-lane convention (W8(a)) — preResistanceRawDamage marker', () => {
  it('armed + matched + marker: CONSUMES on the save instance — stamp stripped, log carries the marker raw (not the halved input)', async () => {
    armedFire(10);
    const cs = { round: 1, creatures: [cultist()] };
    // The lane pre-reduced 22 → 11 (save halve + the absorption fold) and rides the
    // pre-reduced 11 with ignoreResistance:true + the marker. The engine applies 11
    // unchanged; the consumer sees the marker and consumes.
    const result = await applyDamageToTarget(cs, CULTIST, 11, ['Fire'], { campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 22 });
    expect(result.finalDamage).toBe(11);
    // one-shot consume: exact campaign-keyed write tuple, decoy survives byte-distinct.
    expect(setRuntimeValue).toHaveBeenCalledWith(CULTIST, 'activeBuffs', [DECOY], CAMPAIGN);
    expect(buffStore()).toEqual([DECOY]);
    expect(absorptionLogs()).toHaveLength(1);
    expect(absorptionLogs()[0]).toMatchObject({
      automationType: 'elemental_absorption_applied',
      characterName: CULTIST,
      damageTypes: ['Fire'],
      rawDamage: 22,
      appliedDamage: 11,
      tempHp: 10,
    });
    expect(absorptionLogs()[0].description).toBe(`${CULTIST} absorbs this instance of Fire damage — 22 halved to 11; 10 Temporary Hit Points standing.`);
  });

  it('marker + innate immunity is immunity, not absorption — damage 0, stamp stays armed, no log', async () => {
    armedFire(0);
    const cs = { round: 1, creatures: [cultist({ immunities: ['Fire'] })] };
    const result = await applyDamageToTarget(cs, CULTIST, 0, ['Fire'], { campaignName: CAMPAIGN, characters: [], ignoreResistance: true, preResistanceRawDamage: 22 });
    expect(result.finalDamage).toBe(0);
    expect(stampArmed()).toBe(true);
    expect(absorptionLogs()).toHaveLength(0);
  });
});
