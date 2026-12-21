// @maintained-by-ai 2026-12-11
// FT-045 Heavy Armor Master (2024) consumer-seam lane: applyDamage feature
// reduction → HP → log. Owns applyFeatureDamageReduction (applyDamage.js):
// worn-armor truth via inventory.equipped names resolved by the REAL
// speedUtils.checkHeavyArmor (isTargetWearingHeavyArmor), flat PB subtraction
// with the Math.max(0, …) floor, the honest applied-delta metadata
// (damageReducedByFeature / featureReduction / applied log all report the
// reduction ACTUALLY applied, never the feat capacity), and the
// applied-vs-refused automation-log gating driven by
// findHeavyArmorMasterPassive + its reason ternary.
//
// Owner ruling #16 (2026-12-20) extends this lane at the bottom of the file:
// the GM-declared attacker flag `magicalWeaponAttacks` (the resistance lane's
// adjudicated CLA-023 key — applyDamage.cla023MagicalWeapons.test.js owns that
// side) suppresses the 5e HAM reduction ("from nonmagical weapons"); the 2024
// row is never suppressed (no nonmagical qualifier).
//
// Runs the REAL automationPassives.getDamageReductionDetails end-to-end (no
// mirror mock) with the verbatim disk automation row — public/data/2024/feats.json
// Heavy Armor Master → Damage Reduction. The 'proficiency_bonus'
// reductionExpression resolves through the REAL automationExpressions token
// substitution against computedStats.proficiency (no dice on this seam).
// This lane is the ONLY end-to-end pin of that wiring: the automationPassives
// FT-045 unit lock mocks evaluateAutoExpression.
//
// Owners cited, NOT re-driven here:
// - reductionApplies B/P/S damageTypes + wearing_heavy_armor condition gate in
//   both directions, entry resolution/summing → automationPassives.test.js
//   (getDamageReduction describe + FT-045 unit lock). Consumer sees one
//   number; per-type legs live there.
// - Generic resistance/save arithmetic (halve, floor, immunity priority) →
//   applyDamage.helpers.test.js CANON.
// - Entry guards (null summary / unusable rawDamage / missing target) →
//   applyDamage.test.js entry-guard + rawDamage admission gate.
// - Feat grant/parsing of the automation row onto computedStats →
//   computeFeatBuffs.2024.test.js (verbatim disk passthrough).
// - featureReduction → hp_change damageBreakdown 'reduced' row →
//   damageHandlerUtils.featReduction.test.js (consumer side of the record).
// - Crit vs normal: this seam has no crit branch (reduction applies to
//   post-resistance finalDamage) — no crit leg here, honestly.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { applyDamageToTarget } from './applyDamage.js';
import { addEntry } from '../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

// ── Mocks (family-standard; automationPassives REAL — no mirror) ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

// 'proficiency_bonus' resolves arithmetically to 5 via PB substitution — no
// dice roll on this seam; canRollExpression must exist for the real
// automationExpressions import graph.
vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 10),
  rollExpression: vi.fn(),
  rollExpressionMaximized: vi.fn(),
  canRollExpression: vi.fn(() => false),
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

// rangeValidation is NOT in applyDamage's import graph (the only consumer,
// silenceService, is mocked below) — no mock for it here.

vi.mock('../../rules/features/silenceService.js', () => ({
  isCreatureInSilenceZone: vi.fn(() => false),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));

// ── Fixtures (verbatim disk shapes) ──────────────────────────────

// verbatim: public/data/2024/feats.json → Heavy Armor Master → benefits
// ["Damage Reduction"].automation (no fabricated name/reaction fields).
const HAM_AUTOMATION = {
  type: 'damage_reduction',
  reductionExpression: 'proficiency_bonus',
  damageTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
  condition: 'wearing_heavy_armor',
  casting_time: '1 reaction',
};

// verbatim names/categories from public/data/equipment.json.
const CHAIN_MAIL = { name: 'Chain Mail', equipment_category: 'Armor', armor_category: 'Heavy' };
const LEATHER = { name: 'Leather', equipment_category: 'Armor', armor_category: 'Light' };
const SCIMITAR = { name: 'Scimitar', equipment_category: 'Weapon' };

const TARGET = 'IronGuard';
// #16: the attacker identity the magical-weapon flag routes on (name+key-routed
// consult — the cla023MagicalWeapons twin discipline).
const ATTACKER = 'Bandit 1';

function createCreature() {
  return {
    name: TARGET,
    type: 'player',
    maxHp: 112,
    currentHp: 112,
    resistances: [],
    immunities: [],
    conditions: [],
    concentration: null,
    saveBonuses: {},
  };
}

function createHolder({ equipped = ['Scimitar', 'Chain Mail'], ham = true } = {}) {
  return {
    name: TARGET,
    inventory: { equipped },
    computedStats: {
      resistances: [],
      immunities: [],
      proficiency: 5,
      equipment: [CHAIN_MAIL, LEATHER, SCIMITAR],
      automation: { passives: [], reactions: ham ? [HAM_AUTOMATION] : [] },
    },
  };
}

function stubRuntime(currentHp, { attackerMagical = false } = {}) {
  getRuntimeValue.mockImplementation((charName, key) => {
    // #16 name+key-routed attacker consult: only `${ATTACKER}.magicalWeaponAttacks`
    // answers the flag — a wrong-name consult (e.g. the HOLDER's store) resolves
    // unarmed and every armed face below fails loudly.
    if (charName === ATTACKER && key === 'magicalWeaponAttacks') return attackerMagical ? true : undefined;
    if (key === 'lastAttack') return null;
    if (key === 'activeBuffs') return [];
    if (key === 'arcaneWardActive') return false;
    if (key === 'arcaneWardHp') return 0;
    if (key === 'currentHitPoints') return currentHp;
    if (key === 'hitPoints') return currentHp;
    if (key === 'activeConditions') return [];
    if (key === 'tempHp') return 0;
    if (key === 'polymorphTempHp') return 0;
    return undefined;
  });
}

function hamLogCalls() {
  return addEntry.mock.calls.filter(c => c[1] && String(c[1].automationType || '').startsWith('heavy_armor_master'));
}

// 5e provenance holder for #16 — the `rules` field is the CLA-023 gate
// discriminator (the 2024 createHolder fixture carries NO rules field; #16's
// magical-weapon gate is 5e-ONLY — the 2024 row has no nonmagical qualifier).
// verbatim: public/data/feats.json → Heavy Armor Master → automation (5e).
const HAM_5E_AUTOMATION = {
  type: 'damage_reduction',
  reductionExpression: '3',
  damageTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
  condition: 'wearing_heavy_armor',
  trigger: 'nonmagical_bludgeoning_piercing_slashing',
  reaction: false,
  casting_time: '1 action',
};

function create5eHolder() {
  return {
    name: TARGET,
    rules: '5e',
    inventory: { equipped: ['Scimitar', 'Chain Mail'] },
    computedStats: {
      resistances: [],
      immunities: [],
      proficiency: 5,
      equipment: [CHAIN_MAIL, LEATHER, SCIMITAR],
      automation: { passives: [HAM_5E_AUTOMATION], reactions: [] },
    },
  };
}

async function hit(chars, raw, damageTypes, hp = 112, { attackerName = ATTACKER, magicalFlag = false } = {}) {
  stubRuntime(hp, { attackerMagical: magicalFlag });
  return applyDamageToTarget(
    { round: 1, creatures: [createCreature()] },
    TARGET,
    raw,
    damageTypes,
    {
      campaignName: 'test-campaign',
      characters: chars,
      ignoreResistance: false,
      attackerName,
      suppressHpLog: false,
    }
  );
}

// ── Tests ─────────────────────────────────────────────────────────

describe('FT-045 Heavy Armor Master damage reduction (applyDamage consumer seam)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reduces Slashing by the real resolved PB while Chain Mail is worn — 6 → 1, HP 111, exact applied log', async () => {
    const result = await hit([createHolder()], 6, ['Slashing']);

    expect(result.finalDamage).toBe(1);
    expect(result.damageReducedByFeature).toBe(5);
    // DB 2026-11-06 backlog: the reduction record feeds the hp_change
    // damageBreakdown 'reduced' entry — feat named, pre/post amounts explicit.
    expect(result.featureReduction).toEqual({
      damageType: 'Slashing',
      source: 'Heavy Armor Master',
      reducedBy: 5,
      reducedFrom: 6,
      amount: 1,
    });
    const hpWrite = setRuntimeValue.mock.calls.find(c => c[1] === 'currentHitPoints');
    expect(hpWrite[2]).toBe(111);

    const applied = hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_applied');
    expect(applied).toHaveLength(1);
    expect(applied[0][0]).toBe('test-campaign');
    expect(applied[0][1]).toMatchObject({
      characterName: TARGET,
      reducedBy: 5,
      rawDamage: 6,
      appliedDamage: 1,
      damageType: 'Slashing',
    });
    expect(applied[0][1].description).toContain('6 reduced to 1');
  });

  // Clamp pin (HL 2026-11-17 backlog): HAM capacity (5) exceeds the incoming
  // 3 — metadata reports the APPLIED delta (3), never the capacity, so no
  // breakdown entry or automation row can read reducedBy > reducedFrom.
  it('floors the reduction at 0 — 3 Slashing → 0 never negative, applied delta 3 reported (not capacity 5), honest appliedDamage 0 log', async () => {
    const result = await hit([createHolder()], 3, ['Slashing']);

    expect(result.finalDamage).toBe(0);
    expect(result.damageReducedByFeature).toBe(3);
    expect(result.featureReduction).toEqual({
      damageType: 'Slashing',
      source: 'Heavy Armor Master',
      reducedBy: 3,
      reducedFrom: 3,
      amount: 0,
    });

    const applied = hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_applied');
    expect(applied).toHaveLength(1);
    expect(applied[0][1].reducedBy).toBe(3);
    expect(applied[0][1].appliedDamage).toBe(0);
    expect(applied[0][1].description).toContain('reduces this Slashing damage by 3: 3 reduced to 0');
  });

  // Refusal legs: one per arm of the reason ternary. The Light-armor row is
  // the strong armor-gate falsifier — Chain Mail sits in the equipment catalog
  // but is NOT equipped, so any-armor-worn detection (or catalog-presence
  // confusion) would apply the reduction and fail this row.
  it.each([
    { label: 'Fire while Chain Mail is worn', raw: 10, damageType: 'Fire', equipped: ['Scimitar', 'Chain Mail'], reason: 'non_bp_s_damage' },
    { label: 'Slashing with only Light armor worn', raw: 6, damageType: 'Slashing', equipped: ['Scimitar', 'Leather'], reason: 'not_wearing_heavy_armor' },
  ])('refuses $label — full $raw damage, refusal log reason $reason', async ({ raw, damageType, equipped, reason }) => {
    const result = await hit([createHolder({ equipped })], raw, [damageType]);

    expect(result.finalDamage).toBe(raw);
    expect(result.damageReducedByFeature).toBe(0);
    expect(result.featureReduction).toBeNull();

    const refused = hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0][1].reason).toBe(reason);
    expect(refused[0][1].damageType).toBe(damageType);
    expect(refused[0][1].description).toBe(`Heavy Armor Master does not reduce this ${damageType} damage (${reason}).`);
    expect(hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_applied')).toHaveLength(0);
  });

  it('non-holder in Heavy armor takes full damage with zero heavy_armor_master logs', async () => {
    const result = await hit([createHolder({ ham: false })], 6, ['Slashing']);

    expect(result.finalDamage).toBe(6);
    expect(result.damageReducedByFeature).toBe(0);
    expect(result.featureReduction).toBeNull();
    expect(hamLogCalls()).toHaveLength(0);
  });
});

// ── Owner ruling #16 (2026-12-20 — "honor the flag", parallel to the
// resistance lane's adjudicated CLA-023 behavior): the 5e Heavy Armor Master
// reduces B/P/S "from nonmagical weapons" (public/data/feats.json benefit
// text); the 2024 row carries NO nonmagical qualifier. The GM-declared
// attacker flag `magicalWeaponAttacks` — the SAME canonical key
// suppressDeclaredMagicalWeaponResistances reads (applyDamage.cla023-
// MagicalWeapons.test.js owns the resistance side) — suppresses the HAM
// reduction for that attack: 5e holders ONLY (the holder's `rules`
// provenance discriminates); default-off = byte-identical.
describe('#16 GM-declared magical weapons vs the 5e Heavy Armor Master reduction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // DEFAULT-OFF law: flag absent ⇒ today's behavior BYTE-IDENTICAL.
  it('flag absent: the 5e HAM reduces Slashing by 3 exactly as today', async () => {
    const result = await hit([create5eHolder()], 10, ['Slashing']);

    expect(result.finalDamage).toBe(7);
    expect(result.damageReducedByFeature).toBe(3);
    expect(hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_applied')).toHaveLength(1);
    expect(hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_refused')).toHaveLength(0);
  });

  // FLAG ON: suppression fires — full damage, honest refusal row, SILENT
  // applied log (the reduction never applied to this hit).
  it('flag ON: the declared attacker\'s Slashing is NOT reduced — refusal reason magical_weapon_attack', async () => {
    const result = await hit([create5eHolder()], 10, ['Slashing'], 112, { magicalFlag: true });

    expect(result.finalDamage).toBe(10);
    expect(result.damageReducedByFeature).toBe(0);
    expect(result.featureReduction).toBeNull();
    const refused = hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0][1].reason).toBe('magical_weapon_attack');
    expect(refused[0][1].damageType).toBe('Slashing');
    expect(refused[0][1].description).toBe('Heavy Armor Master does not reduce this Slashing damage (magical_weapon_attack).');
    expect(hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_applied')).toHaveLength(0);
  });

  // CRITICAL HAZARD: the 2024 row is NEVER suppressed — no nonmagical
  // qualifier exists in it (the holder's `rules` provenance is the gate).
  it('flag ON: the 2024 HAM still reduces (no nonmagical qualifier in the 2024 row)', async () => {
    const holder2024 = { ...createHolder(), rules: '2024' };

    const result = await hit([holder2024], 12, ['Slashing'], 112, { magicalFlag: true });

    expect(result.finalDamage).toBe(7);
    expect(result.damageReducedByFeature).toBe(5);
    expect(hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_applied')).toHaveLength(1);
  });

  // HONEST LIMIT (the CLA-023 twin): no attacker identity on this call ⇒ the
  // gate cannot read a declaration ⇒ default behavior (never guess).
  it('flag ON but no attackerName on the call: the reduction stands (no attacker identity, no suppression)', async () => {
    const result = await hit([create5eHolder()], 10, ['Slashing'], 112, { magicalFlag: true, attackerName: null });

    expect(result.finalDamage).toBe(7);
    expect(result.damageReducedByFeature).toBe(3);
  });

  // Reason precedence: the damage-type gate fires FIRST — a Fire hit never
  // mattered to HAM, so the refusal keeps the existing reason (the flag is
  // not the true cause).
  it('flag ON + Fire damage: the refusal reason stays non_bp_s_damage (type gate precedes the flag)', async () => {
    const result = await hit([create5eHolder()], 10, ['Fire'], 112, { magicalFlag: true });

    expect(result.finalDamage).toBe(10);
    expect(result.damageReducedByFeature).toBe(0);
    const refused = hamLogCalls().filter(c => c[1].automationType === 'heavy_armor_master_refused');
    expect(refused).toHaveLength(1);
    expect(refused[0][1].reason).toBe('non_bp_s_damage');
  });
});
