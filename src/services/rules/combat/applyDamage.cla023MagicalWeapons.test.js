// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:21:37
// CLA-023 lane at the DAMAGE seam: the 5e 'Avatar of Battle' resistance is
// prose-qualified ("...from nonmagical weapons", public/data/classes.json:3676)
// but the collection lanes emit its damageTypes UNGATED, halving ALL B/P/S.
// Owner ruling 2026-12-14 option C: a GM-advisory per-character runtime flag
// ('magicalWeaponAttacks' on the ATTACKER's store — the wrathOfTheSeaActive
// gate idiom) suppresses the halving; the holder's `rules` provenance keeps the
// 2024 ungated resistance UNTOUCHED (the two disk rows carry identical
// automation envelopes — envelope alone cannot discriminate). Gate:
// applyDamage.js suppressDeclaredMagicalWeaponResistances (inside
// resolveCreatureDefenses, before the FT-009/CLA-110 chooser folds — chooser,
// buff, aura and absorption sources merge after the suppression seam and are
// never touched). Disk-row envelope pins + the flag-absent arithmetic table:
// cla023-avatar-of-battle.test.js. Gate-idiom insurance (the twins this mirror
// must NOT disturb): automationPassives.stormbornResistance.test.js +
// applyDamage.stormbornResistance.test.js.
//
// Name+key-routed stub discipline (#1057/#1186/#1187, stormborn twin): the
// attacker-store consult answers ONLY `${ATTACKER}.magicalWeaponAttacks` — a
// wrong-name consult (e.g. reading the HOLDER's store) resolves unarmed and
// fails every armed face. Guard-falsifier discipline: suppression stays SILENT
// (no 'Damage Resistance' log — the resistance no longer applies to the hit).
// Pure arithmetic (floor, case-fold, immunity-beats-resistance) is owned by
// applyDamage.helpers.test.js and is NOT re-driven here.
//
// This pass: the flag-ON B/P/S rows (it.each x3) collapse into one loop with
// per-type assertions — the gate filters a Set, so they exercise one symmetric
// branch (consolidation precedent: cla023-avatar-of-battle.test.js). The mixed
// Bludgeoning+Fire row is dropped: an unresisted companion type never matched
// anyway — the generic multi-type scan is owned by applyDamage.helpers.test.js
// and the per-type suppression precision is owned by the buff co-source test.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { applyDamageToTarget } from './applyDamage.js';
import * as logService from '../../ui/logService.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

// ── Mocks (stormborn-harness twin) ──────────────────────────────

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 10),
  rollExpression: vi.fn(),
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

vi.mock('./rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 30),
}));

vi.mock('../../rules/features/silenceService.js', () => ({
  isCreatureInSilenceZone: vi.fn(() => false),
}));

// automationPassives is NOT mocked — the live passive lane runs here (the AoB
// passive emits ungated through gatedResistanceTypes exactly as in production).
vi.mock('../../combat/automation/automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));
vi.mock('../core/attackCalc.js', () => ({
  parseMagicItemName: vi.fn(),
}));
vi.mock('../../../shared/abilityLookup.js', () => ({
  getAbilityModifier: vi.fn(() => 0),
}));
vi.mock('../core/greatWeaponFighting.js', () => ({
  applyGreatWeaponFighting: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

global.fetch = vi.fn(() => new Promise(() => {}));

beforeEach(() => {
  vi.clearAllMocks();
});

// ── Fixtures ─────────────────────────────────────────────────────

const CAMPAIGN = 'test-campaign';
const HOLDER = 'War_Cleric_AoB';
const ATTACKER = 'Glyph_Bearer';

// Disk-verbatim envelope — IDENTICAL bytes on both disks (5e classes.json
// 2/subclasses/6/class_levels/5/features/0 + 2024 classes.json
// 2/majors/3/features/3), plus the flattened feature-name byte the
// automationInfoBuilder 'resistance' handler stamps (core-handlers.js:178).
const AOB_PASSIVE = {
  type: 'resistance',
  name: 'Avatar of Battle',
  damageTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
  casting_time: 'passive',
};

// Production shape: rulesFactory bakes the passive's damageTypes into
// computedStats.resistances AND the live lane re-emits them ungated
// (getPlayerPassiveResistances -> getDamageResistances). The holder row carries
// the `rules` provenance field the gate discriminates on.
function holderCharacters(rules) {
  return [{
    name: HOLDER,
    rules,
    computedStats: {
      resistances: ['Bludgeoning', 'Piercing', 'Slashing'],
      immunities: [],
      class_levels: [],
      equipment: [],
      characterAdvancement: [],
      allFeatures: [],
      automation: { passives: [AOB_PASSIVE] },
    },
  }];
}

// A 5e holder WITHOUT the AoB passive — B/P/S present from another (exotic)
// source; the gate must stay inert (provenance requires the passive row).
function nonAobHolderCharacters() {
  return [{
    name: HOLDER,
    rules: '5e',
    computedStats: {
      resistances: ['Bludgeoning'],
      immunities: [],
      automation: { passives: [] },
    },
  }];
}

// Name+key-routed store stub (#1057/#1186 twin): only the exact `${name}.${key}`
// routes this lane reads answer; any other lookup stays explicitly null (#940).
function stubRuntime({ magicalFlag, buffs = [] } = {}) {
  const values = {
    [`${HOLDER}.currentHitPoints`]: 100,
    [`${HOLDER}.hitPoints`]: 100,
    [`${HOLDER}.activeBuffs`]: buffs,
    [`${HOLDER}.activeConditions`]: [],
    [`${HOLDER}.tempHp`]: 0,
    [`${HOLDER}.polymorphTempHp`]: 0,
    [`${HOLDER}.arcaneWardActive`]: false,
    [`${HOLDER}.arcaneWardHp`]: 0,
    [`${HOLDER}.projectedWardDamage`]: 0,
    [`${ATTACKER}.magicalWeaponAttacks`]: magicalFlag,
    'campaign.lastAttack': null,
    'campaign.targetEffects': [],
  };
  getRuntimeValue.mockImplementation((storeName, key) => values[`${storeName}.${key}`] ?? null);
}

function damageResistanceLogs() {
  return logService.addEntry.mock.calls.filter((c) => c[1].name === 'Damage Resistance');
}

function apply(damageTypes, rawDamage, { attackerName = ATTACKER, characters = holderCharacters('5e') } = {}) {
  return applyDamageToTarget(
    { round: 1, creatures: [{ name: HOLDER, type: 'player', maxHp: 100, currentHp: 100, resistances: [], immunities: [], conditions: [], concentration: null, saveBonuses: {} }] },
    HOLDER, rawDamage, damageTypes,
    { campaignName: CAMPAIGN, characters, ignoreResistance: false, attackerName },
  );
}

// ── Tests ────────────────────────────────────────────────────────

describe('applyDamageToTarget — CLA-023 GM-declared magical weapons vs the 5e nonmagical-only halving', () => {
  // DEFAULT-OFF law: flag absent/false ⇒ today's behavior BYTE-IDENTICAL.
  it.each([
    ['flag absent', undefined],
    ['flag false', false],
  ])('%s: the 5e Avatar of Battle halves B/P/S exactly as today (opt-in law)', async (_label, magicalFlag) => {
    stubRuntime({ magicalFlag });

    const bludgeoning = await apply(['Bludgeoning'], 21);
    const piercing = await apply(['Piercing'], 20);
    const slashing = await apply(['Slashing'], 20);

    expect(bludgeoning.finalDamage).toBe(10);
    expect(piercing.finalDamage).toBe(10);
    expect(slashing.finalDamage).toBe(10);
    expect(bludgeoning.resistanceDetails).toEqual([{ damageType: 'Bludgeoning', status: 'resistant' }]);
    expect(damageResistanceLogs()).toHaveLength(3);
  });

  // FLAG ON: suppression fires — full damage, no resistant detail, SILENT log.
  // One test, three types: the gate filters a Set of the passive's damageTypes,
  // so the B/P/S rows exercise one symmetric branch — per-type assertions stay
  // inside the loop (expect-message = damageType) so a single-type regression
  // still fails loudly.
  it('flag ON: B/P/S damage from the declared attacker is NOT halved (each type, silent log)', async () => {
    stubRuntime({ magicalFlag: true });

    for (const [damageType, rawDamage] of [['Bludgeoning', 21], ['Piercing', 20], ['Slashing', 20]]) {
      const result = await apply([damageType], rawDamage);

      expect(result.finalDamage, damageType).toBe(rawDamage);
      expect(result.damageReduced, damageType).toBe(false);
      expect(result.resistanceDetails, damageType).toEqual([]);
      expect(damageResistanceLogs(), damageType).toHaveLength(0);
    }
  });

  // CRITICAL HAZARD: the 2024 ungated resistance is NEVER suppressed — the
  // holder's `rules` provenance is the discriminator (identical envelopes).
  it('flag ON: the 2024 Avatar of Battle still halves (ungated resistance untouched)', async () => {
    stubRuntime({ magicalFlag: true });

    const result = await apply(['Bludgeoning'], 21, { characters: holderCharacters('2024') });

    expect(result.finalDamage).toBe(10);
    expect(result.resistanceDetails).toEqual([{ damageType: 'Bludgeoning', status: 'resistant' }]);
    expect(damageResistanceLogs()).toHaveLength(1);
  });

  // HONEST LIMIT: no attacker identity on this call ⇒ the gate cannot read a
  // declaration ⇒ default behavior (never guess).
  it('flag ON but no attackerName on the call: the halving stands (no attacker identity, no suppression)', async () => {
    stubRuntime({ magicalFlag: true });

    const result = await apply(['Bludgeoning'], 21, { attackerName: null });

    expect(result.finalDamage).toBe(10);
    expect(damageResistanceLogs()).toHaveLength(1);
  });

  // PROVENANCE: the gate keys on the AoB passive row — a 5e holder WITHOUT it
  // keeps whatever B/P/S resistance another source granted. The halving here
  // rides the BAKED list (no passives ⇒ passiveResistances empty ⇒ no
  // 'Damage Resistance' log — that log is the passive lane's, CLA-336); the
  // finalDamage byte is the gate-inert proof.
  it('flag ON + 5e holder without the Avatar of Battle passive: the halving stands (gate inert)', async () => {
    stubRuntime({ magicalFlag: true });

    const result = await apply(['Bludgeoning'], 21, { characters: nonAobHolderCharacters() });

    expect(result.finalDamage).toBe(10);
    expect(damageResistanceLogs()).toHaveLength(0);
  });

  // PROVENANCE-FIDELITY: a co-sourced resistance (buff-granted, merged AFTER
  // the suppression seam) SURVIVES the declaration; only the AoB contribution
  // is removed. Bludgeoning stays halved via the buff; Piercing (AoB-only) goes
  // full.
  it('flag ON: a buff-granted Bludgeoning co-source still halves; the AoB-only Piercing does not', async () => {
    stubRuntime({
      magicalFlag: true,
      buffs: [{ name: 'Test Ward', resistanceTypes: ['Bludgeoning'] }],
    });

    const bludgeoning = await apply(['Bludgeoning'], 20);
    const piercing = await apply(['Piercing'], 20);

    expect(bludgeoning.finalDamage).toBe(10);
    expect(piercing.finalDamage).toBe(20);
    expect(piercing.resistanceDetails).toEqual([]);
  });
});