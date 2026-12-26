// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression tests for CLA-022: Aura of Warding resistances must be applied
// during damage calculation (not just displayed in the UI).
//
// LANE — applyDamage.js aura-warding DAMAGE-CONSUMER faces only:
// resolveCreatureDefenses consults computeAuraComboEffects and merges its
// resistances additively into the live resistances — the merge sits OUTSIDE the
// isPlayer block, so NPC allies receive it too.
// Cite owners (NEVER re-driven here):
// - Producer self-filter/dedupe/range/stacking precedence → auraComboEffects.test.js
//   (it never calls applyDamageToTarget); corona sync → coronaAuraUtils.test.js (#1183)
// - Condition-immunity aura channels → auraConditionImmunity.test.js / conditionSaveService
// - Generic B/P/S resistance arithmetic CANON → applyDamage.helpers.test.js
//   (computeDamageAfterResistances describe, #1182)
// - buff-granted resistances → applyDamage.buffs.test.js; attacker riders → #1184 lane
// - base computedStats resistances (no aura consulted) → applyDamage.test.js
//   ("resolves player defenses from computedStats" + the monster static-resistance test)
// - player HP anchor fallback (row currentHp → bucket hitPoints → row maxHp) →
//   applyDamage.thinBucket.test.js
// Aura grants NOT part of this contract: aura immunities returned by the producer are
// CONDITION immunities (never damage), and aura-sourced halvings deliberately do NOT
// enter passiveResistances, so logPassiveResistance stays silent for them.
//
// Census structure (4 its / 4 cases):
// - T1: a ward type halves 20→10, consulted DURING the damage calc with the
//   exact producer args (#903/#967). ONE type suffices: the consumer's
//   membership check (applyDamage.js classifyDamageTypeDetails) is
//   type-agnostic, so the old it.each ran three identical consumer paths.
// - T2: zero-reduction census — ward-active out-of-grant type AND ward-inactive
//   in-grant type both land full (byte-distinct fixtures #1022; the two distinct
//   reaches of the aura-resistances length guard #1035)
// - T3: additive-merge census — BOTH legs run with the ward ACTIVE, falsifier for
//   a resistances-replace defect in the merge
// - T4: NPC ward face (merge outside the isPlayer block)
// Removed 2026-12-11: the T1b getRuntimeValue 3-arg arity pin — the real
// arity-2 getRuntimeValue structurally discards the 3rd arg and
// resolvePlayerDamageAnchor masks a dropped campaignName with the creature-row
// anchor, so the pin guarded a behaviorally-neutral argument (true isolation
// deferred #1520). The campaign-guarded stub below still keeps the reads
// store-faithful.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mocks BEFORE imports (hoisted by vitest) ───────────────────

// rollD20 only: the whole graph imports exactly one diceRoller export
// (applyDamage.js:3, holyAuraDamageService.js:2) — rollExpression purged (#1094/#1132).
vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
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

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../combat/auras/auraComboEffects.js', () => ({
  computeAuraComboEffects: vi.fn(),
}));

// ── Imports ─────────────────────────────────────────────────────

import { applyDamageToTarget } from './applyDamage.js';
import { computeAuraComboEffects } from '../../combat/auras/auraComboEffects.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import classes5e from '../../../../public/data/classes.json';

// ── Helpers ─────────────────────────────────────────────────────

const CAMPAIGN = 'TestCampaign';

function emptyAuraEffects() {
  return {
    speedBonus: 0,
    speedSource: null,
    immunities: [],
    immunitySources: {},
    resistances: [],
    resistanceSource: null,
  };
}

// Exact Aura of Warding grant: Necrotic/Psychic/Radiant resisted, nothing else.
function wardingAuraEffects() {
  return {
    speedBonus: 0,
    speedSource: null,
    immunities: [],
    immunitySources: {},
    resistances: ['Necrotic', 'Psychic', 'Radiant'],
    resistanceSource: 'Paladin',
  };
}

function makeCombatSummary(creatures) {
  return { round: 1, creatures };
}

function createPlayerCreature(name, extra = {}) {
  return {
    name,
    type: 'player',
    maxHp: 30,
    currentHp: 30,
    resistances: [],
    immunities: [],
    conditions: [],
    template: [],
    concentration: null,
    saveBonuses: {},
    ...extra,
  };
}

function createMinimalCharacter(name, computedExtra = {}) {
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

// ── Tests ───────────────────────────────────────────────────────

describe('applyDamageToTarget — Aura of Warding resistances (CLA-022)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReset();
    // Store-faithful runtime (#1137/#1091). Arity mirrors the source's real reads:
    // activeBuffs (resolveCreatureDefenses) and currentHitPoints
    // (applyPlayerHpDamage) are served ONLY for the exact campaign tuple
    // (#932/#1019). Honest caveat (#1520): the real getRuntimeValue is arity-2
    // and discards the 3rd arg, and applyPlayerHpDamage's resolvePlayerDamageAnchor
    // masks a dropped campaignName with the creature-row anchor — the guard keeps
    // the stub store-faithful regardless.
    getRuntimeValue.mockImplementation((key, subKey, campaignName) => {
      if (campaignName !== CAMPAIGN) return undefined;
      if (subKey === 'currentHitPoints') return 30;
      if (subKey === 'activeBuffs') return [];
      return undefined;
    });
    // Inactive ward by default — a consumer-wiring break fails every ward leg loudly.
    computeAuraComboEffects.mockResolvedValue(emptyAuraEffects());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // T1 — ward-hit census (#903). Radiant chosen so T1 (ward ACTIVE → 10) and
  // T2 leg B (ward INACTIVE → 20) contrast on the SAME input.
  it('halves Radiant damage 20→10 for a player inside a paladin’s Aura of Warding', async () => {
    computeAuraComboEffects.mockResolvedValue(wardingAuraEffects());
    const characters = [createMinimalCharacter('Cleric')];
    const cs = makeCombatSummary([createPlayerCreature('Cleric')]);

    const result = await applyDamageToTarget(cs, 'Cleric', 20, ['Radiant'], { campaignName: CAMPAIGN, characters });

    // Consumer contract (#967 exact bytes): consulted DURING the damage calc.
    expect(computeAuraComboEffects).toHaveBeenCalledWith({ targetName: 'Cleric', characters });
    expect(result.finalDamage).toBe(10);
    expect(result.damageReduced).toBe(true);
    expect(result.resistanceDetails).toEqual([{ damageType: 'Radiant', status: 'resistant' }]);
    expect(result.newHp).toBe(20); // runtime HP 30 − halved 10, store-faithful
  });

  // T2 — zero-reduction census, two distinct reaches of the aura-resistances
  // length guard in resolveCreatureDefenses (#1035).
  it('reduces nothing for types outside the ward or when no aura contributes', async () => {
    const cs = makeCombatSummary([createPlayerCreature('Cleric')]);
    const characters = [createMinimalCharacter('Cleric')];

    // Leg A: ward ACTIVE (byte-identical aura to T1) but Fire is outside the grant.
    computeAuraComboEffects.mockResolvedValue(wardingAuraEffects());
    const wardActive = await applyDamageToTarget(cs, 'Cleric', 20, ['Fire'], { campaignName: CAMPAIGN, characters });
    expect(wardActive.finalDamage).toBe(20);
    expect(wardActive.damageReduced).toBe(false);
    expect(wardActive.resistanceDetails).toEqual([]);

    // Leg B: ward INACTIVE — the very Radiant hit T1 halved lands full (#1022 byte-distinct).
    computeAuraComboEffects.mockResolvedValue(emptyAuraEffects());
    const wardless = await applyDamageToTarget(cs, 'Cleric', 20, ['Radiant'], { campaignName: CAMPAIGN, characters });
    expect(wardless.finalDamage).toBe(20);
    expect(wardless.damageReduced).toBe(false);
    expect(wardless.resistanceDetails).toEqual([]);
  });

  // T3 — additive-merge census: both legs run with the ward ACTIVE, so a
  // `resistances = auraComboEffects.resistances` replace-defect in the
  // resolveCreatureDefenses merge fails leg B.
  it('merges aura resistances onto base character resistances without replacing either', async () => {
    const character = createMinimalCharacter('Cleric', { resistances: ['Fire'] });
    computeAuraComboEffects.mockResolvedValue(wardingAuraEffects()); // byte-distinct from base 'Fire'
    const cs = makeCombatSummary([createPlayerCreature('Cleric')]);

    const auraHalf = await applyDamageToTarget(cs, 'Cleric', 20, ['Radiant'], { campaignName: CAMPAIGN, characters: [character] });
    expect(auraHalf.finalDamage).toBe(10);
    expect(auraHalf.resistanceDetails).toEqual([{ damageType: 'Radiant', status: 'resistant' }]);

    const baseHalf = await applyDamageToTarget(cs, 'Cleric', 20, ['Fire'], { campaignName: CAMPAIGN, characters: [character] });
    expect(baseHalf.finalDamage).toBe(10);
    expect(baseHalf.resistanceDetails).toEqual([{ damageType: 'Fire', status: 'resistant' }]);
  });

  // T4 — the resolveCreatureDefenses aura merge sits outside the isPlayer block:
  // NPC allies receive it too.
  it('halves damage for an NPC ally inside the aura', async () => {
    computeAuraComboEffects.mockResolvedValue(wardingAuraEffects());
    const npcAlly = {
      name: 'Orc Ally',
      type: 'npc',
      maxHp: 20,
      currentHp: 20,
      resistances: [],
      immunities: [],
      concentration: null,
    };
    const cs = makeCombatSummary([npcAlly]);

    const result = await applyDamageToTarget(cs, 'Orc Ally', 20, ['Radiant'], { campaignName: CAMPAIGN, characters: [createMinimalCharacter('Paladin')] });

    expect(result.finalDamage).toBe(10);
    expect(result.newHp).toBe(10);
    expect(npcAlly.currentHp).toBe(10); // HP persisted onto the live creature object
  });
});

// ── #53 disk-fidelity pin (owner ruling 2026-12-20 — data-micros wave-77) ──
// OUTSIDE the CLA-022 damage-consumer census above (which pins the merge
// mechanics with the 2024 grant shape as its fixture — 2024/classes.json is
// self-consistent and unchanged). This pin guards the 5e DISK row against
// re-drift to the 2024 triple: the 2014 book grants "You and friendly
// creatures within 10 feet of you have resistance to damage from spells"
// (PHB 2014 p.88 — ALL spell damage, any type), which the app expresses as
// the categorical 'Spell' resistance value (the CLA-324 clause in
// applyDamage.js computeDamageAfterResistancesWithDetails halves spell-origin
// damage; the 2024 Abjurer Spell Resistance row uses the same value). The
// pre-fix row carried the 2024 Necrotic/Psychic/Radiant automation against
// its own book-correct 2014 description.
describe('5e disk row — Aura of Warding carries the 2014 categorical spell-damage grant (#53)', () => {
  it('Paladin > Ancients > level 7 automation.resistances is exactly ["Spell"] with the book-correct description', () => {
    const paladin = classes5e.find(c => c.name === 'Paladin');
    const ancients = paladin.subclasses.find(s => s.index === 'ancients');
    const warding = ancients.class_levels.find(l => l.level === 7).features.find(f => f.name === 'Aura of Warding');

    expect(warding.automation.resistances).toEqual(['Spell']);
    expect(warding.description).toContain('resistance to damage from spells');
    // Envelope fields (type/target/range_expression/casting_time) deliberately
    // NOT pinned here — they are not consumed by applyDamage's damage lane;
    // envelope drift belongs to the automation-passives lane, not this census.
  });
});
