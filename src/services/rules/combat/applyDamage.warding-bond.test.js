// @maintained-by-ai 2026-11-28
// LANE — WARDING BOND CHOKEPOINT WIRING: the end-to-end disk-law chain through
// the REAL (unmocked) wardingBondService inside applyDamageToTarget: buff
// resistanceTypes fold → halved target damage → wardDamage > 0 gate dispatch →
// caster mirror (player store writes) → BOTH hp_change legs logged.
// DISK LAW (both rulesets, verbatim, public/data/spells.json + public/data/
// 2024/spells.json 'Warding Bond'): "it gains a +1 bonus to AC and saving
// throws, and it has resistance to all damage. Also, each time it takes
// damage, you take the same amount of damage." NOT a halve-and-remainder split:
// the /2 lives ONLY in the ward's all-damage resistance on the TARGET; the
// caster mirrors the SAME POST-MITIGATION amount (raw 11 slashing → target 5,
// caster 5 — the caster byte 5 discriminates against the raw mirror (11) and
// against the remainder-split misreading (6)).
// Faces owned elsewhere, NEVER re-grown here:
// - Service-internal HP arithmetic / full caster envelope census / dead-caster
//   casterHp>0 gate (:81) — wardingBondService.damage.test.js (#1425 split table)
// - Sign convention + refuse arms — wardingBondService.edgeCases.test.js (#1427)
// - Buff stamp payloads + combat-scoped sentinel clocks — wardingBondHandler.test.js
// - AC/save bonus folds — loggedDiceRollUtils.warding-bond.test.js, saveProcessing
// - Generic buff resistanceTypes merge arithmetic — applyDamage.buffs.test.js T1
// - Distance gate/end envelopes — wardingBondService.test.js
// Force-type row (T2) is the regression pin for the 13th canonical type added to
// the handler's ALL_DAMAGES (disk: "resistance to ALL damage"; 'force' missing
// let Magic Missile-style damage sail through the ward unresisted).
// ZERO-DICE DECLARATION: rawDamage arrives pre-rolled as a parameter — no RNG
// in this chain, nothing to stub. addEntry resolves; hp_change rows carry no
// timestamp key (service envelope), so filtered rows are byte-deterministic.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports (hoisted by vitest) ───────────────────
// Mirrors the applyDamage.buffs.test.js harness (that lane runs the SAME
// graph with the warding service live: "rangeValidation: live via
// silenceService/wardingBondService"). wardingBondService itself stays REAL.

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
  rollExpression: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../../combat/conditions/savePromptService.js', () => ({
  sendDeathSavePrompt: vi.fn(),
  sendConcentrationPrompt: vi.fn(),
}));

vi.mock('../../combat/concentration/concentrationRules.js', () => ({
  rollConcentrationSave: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({ default: { guid: vi.fn(() => 'test-guid-001') } }));

// tashasLaughterHandler: live via automation/index.js in this lane's graph — kept.
vi.mock('../../automation/handlers/spells/tashasLaughterHandler.js', () => ({
  processTashasLaughterRepeatSave: vi.fn(),
  handle: vi.fn(),
}));

// rangeValidation: live via silenceService/wardingBondService (real, consulted here).
vi.mock('./rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 30),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Imports ─────────────────────────────────────────────────────

import { applyDamageToTarget } from './applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

// ── Helpers ─────────────────────────────────────────────────────

const CAMPAIGN = 'TestCampaign';

// Store-faithful keyed stub: map keys are `${target}.${runtimeKey}`; every
// unstubbed read returns undefined (each consumer guards it).
function stubRuntime(map = {}) {
  getRuntimeValue.mockImplementation((target, key) => map[`${target}.${key}`]);
}

// EXACT target-side buff shape stamped by wardingBondHandler (all 13 canonical
// damage types — the disk's "resistance to all damage"). The caster-side twin
// is intentionally absent: 'Warded' must never match its own source.
function wardingBondBuff(casterName) {
  return [{
    name: 'Warding Bond',
    effect: 'warding_bond',
    duration: '1 hour',
    resistanceTypes: [
      'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning',
      'piercing', 'poison', 'slashing', 'thunder',
      'necrotic', 'psychic', 'radiant',
    ],
    acBonus: 1,
    saveBonus: 1,
    sourceCharacter: casterName,
  }];
}

function playerCreature(name, currentHp) {
  return {
    name,
    type: 'player',
    maxHp: currentHp,
    currentHp,
    resistances: [],
    immunities: [],
    conditions: [],
    template: [],
    concentration: null,
    saveBonuses: {},
  };
}

function character(name, computedExtra = {}) {
  return {
    name,
    computedStats: {
      resistances: [],
      immunities: [],
      class_levels: [],
      equipment: [],
      characterAdvancement: [],
      allFeatures: [],
      ...computedExtra,
    },
  };
}

function summary(...creatures) {
  return { round: 1, creatures };
}

// Player caster in the summary (distance lookup) + live-store HP (the store is
// canonical for player HP — type 'player' short-circuits the summary value).
function seedCaster(casterName, hp, maxHp) {
  return {
    [`${casterName}.currentHitPoints`]: hp,
    [`${casterName}.maxHitPoints`]: maxHp,
    [`${casterName}.concentration`]: null, // dc-stamp face owned by .concentration lane
  };
}

const casterLogRows = () =>
  addEntry.mock.calls.map(c => c[1]).filter(e => e.abilityName === 'Warding Bond');
const casterStoreWrites = () =>
  setRuntimeValue.mock.calls.filter(c => c[0] === 'Cleric');

// ── Tests ───────────────────────────────────────────────────────

describe('applyDamageToTarget — Warding Bond chokepoint wiring (disk: resistance to all damage + same-amount caster mirror)', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('11 slashing on the wardee: target pays floor(11/2)=5, the player caster mirrors the SAME 5 via store writes, and BOTH hp_change legs log', async () => {
    stubRuntime({
      'Warded.activeBuffs': wardingBondBuff('Cleric'),
      'Warded.currentHitPoints': 30,
      ...seedCaster('Cleric', 20, 36),
    });
    const cs = summary(playerCreature('Warded', 30), playerCreature('Cleric', 20));

    const result = await applyDamageToTarget(cs, 'Warded', 11, ['Slashing'], {
      campaignName: CAMPAIGN,
      characters: [character('Warded')],
    });

    // Target leg: the ward's all-damage resistance halves at the chokepoint.
    expect(result.finalDamage).toBe(5);
    expect(result.newHp).toBe(25);
    expect(setRuntimeValue).toHaveBeenCalledWith('Warded', 'currentHitPoints', 25, CAMPAIGN);

    // Caster leg: SAME post-mitigation amount — byte 5 discriminates against a
    // raw mirror (15→10 would be 10) and a remainder split (11−5=6 would be 14).
    // Player caster lands through the server-first store, never the summary.
    expect(setRuntimeValue).toHaveBeenCalledWith('Cleric', 'currentHitPoints', 15, CAMPAIGN);
    expect(cs.creatures.find(c => c.name === 'Cleric').currentHp).toBe(20); // summary stays untouched

    // Both legs log: exactly one caster hp_change row, full exact payload.
    const rows = casterLogRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      type: 'hp_change',
      targetName: 'Cleric',
      delta: -5,
      currentHp: 15,
      maxHp: 36,
      isHealing: false,
      isUnconscious: false,
      abilityName: 'Warding Bond',
      isPlayer: true,
    });
    // Target leg row (payload byte-lane owned by applyDamage.test.js — shape here).
    const targetRow = addEntry.mock.calls
      .map(c => c[1])
      .find(e => e.type === 'hp_change' && e.targetName === 'Warded');
    expect(targetRow).toMatchObject({ delta: -5, currentHp: 25, isPlayer: true });
  });

  it('Force 7 is resisted too (13/13 canonical types): target pays 3, caster takes 3 — the pre-fix ALL_DAMAGES missed force and paid full 7', async () => {
    stubRuntime({
      'Warded.activeBuffs': wardingBondBuff('Cleric'),
      'Warded.currentHitPoints': 30,
      ...seedCaster('Cleric', 20, 36),
    });
    const cs = summary(playerCreature('Warded', 30), playerCreature('Cleric', 20));

    const result = await applyDamageToTarget(cs, 'Warded', 7, ['Force'], {
      campaignName: CAMPAIGN,
      characters: [character('Warded')],
    });

    expect(result.finalDamage).toBe(3); // floor(7/2) — byte-distinct from unresisted 7
    expect(result.newHp).toBe(27);
    expect(setRuntimeValue).toHaveBeenCalledWith('Cleric', 'currentHitPoints', 17, CAMPAIGN);
    const rows = casterLogRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ targetName: 'Cleric', delta: -3, currentHp: 17 });
  });

  it('immunity zeroes wardDamage — the wardDamage > 0 gate never dispatches the mirror (zero caster writes, zero Warding Bond rows)', async () => {
    stubRuntime({
      'Warded.activeBuffs': wardingBondBuff('Cleric'),
      'Warded.currentHitPoints': 30,
      ...seedCaster('Cleric', 20, 36),
    });
    const cs = summary(playerCreature('Warded', 30), playerCreature('Cleric', 20));

    const result = await applyDamageToTarget(cs, 'Warded', 10, ['Slashing'], {
      campaignName: CAMPAIGN,
      characters: [character('Warded', { immunities: ['slashing'] })],
    });

    expect(result.finalDamage).toBe(0);
    expect(result.newHp).toBe(30);
    expect(casterStoreWrites()).toEqual([]); // caster store never touched
    expect(casterLogRows()).toEqual([]);     // "takes damage" never happened
  });

  it('temp HP absorbs the whole halved hit — target HP untouched, but the caster still mirrors: disk says "each time it takes damage", not "each time it loses HP"', async () => {
    stubRuntime({
      'Warded.activeBuffs': wardingBondBuff('Cleric'),
      'Warded.currentHitPoints': 30,
      'Warded.tempHp': 8,
      ...seedCaster('Cleric', 20, 36),
    });
    const cs = summary(playerCreature('Warded', 30), playerCreature('Cleric', 20));

    const result = await applyDamageToTarget(cs, 'Warded', 11, ['Slashing'], {
      campaignName: CAMPAIGN,
      characters: [character('Warded')],
    });

    // wardDamage (the mirror's source) is PRE-temp-HP: 5 absorbed by temp, HP 30 stands.
    expect(result.newHp).toBe(30);
    expect(setRuntimeValue).toHaveBeenCalledWith('Warded', 'tempHp', 3, CAMPAIGN);
    expect(setRuntimeValue).toHaveBeenCalledWith('Cleric', 'currentHitPoints', 15, CAMPAIGN);
    const rows = casterLogRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ targetName: 'Cleric', delta: -5, currentHp: 15 });
  });
});
