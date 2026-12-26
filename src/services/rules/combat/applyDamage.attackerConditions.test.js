// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: applyDamage attacker-condition riders — effects keyed off the ATTACKER,
// dispatched only inside handleWardedDamageEvents when damage actually lands.
//
// Producer bytes consulted (function-name anchors — line numbers drift):
//   applyDamage.js emitWardDamageEvents — `wardDamage > 0` gate: the whole
//     warded-event dispatch (attacker rider included) is skipped when damage is 0.
//   applyDamage.js handleWardedDamageEvents — `attackerName && attackerName !== creature.name`
//     guard around endPsychicVeil: self-damage never fires the rider.
//   psychicVeilService.js endPsychicVeil — REAL service (deliberately NOT mocked):
//     Psychic Veil buff hit → strip the buff row + filter 'invisible' from
//     activeConditions (each write change-gated) + the honest end row
//     "Psychic Veil ends for X: target dealt damage to a creature." (S316 —
//     every end logs on a real end; inert faces log nothing).
//
// Data authority: public/data/2024/classes.json Soulknife 'Psychic Veil' —
//   "Ends after dealing damage or forcing saving throw." This lane pins the
//   damage-landing half; the save-forcing half is not exercised in the applyDamage path.
//
// Generic arithmetic (resistance/immunity halving truth-tables) is owned by
// applyDamage.helpers.test.js — NOT re-driven here; immunity appears only as a
// reach fixture to zero wardDamage for the gate leg.
//
// No Supreme Sneak test here: the preserveInvisibleOnStealthAttack no-op doc-stub
// was deleted (owner verdict) and Hide-based invisible preservation is structural —
// endInvisibilityOnHostileAction is spell-tracked-gated, and the turn-boundary
// ledger is owned by applySupremeSneakTurnStart (pinned by the 'supreme_sneak'
// parameterized test in rules/effects/turnStartEffects_additional.test.js).
//
// Leg table — one leg per production guard, byte-distinct fixtures:
// | # | leg                        | guard exercised                        | fixture delta vs hit leg       |
// |---|----------------------------|----------------------------------------|--------------------------------|
// | 1 | hit strips stacked rider | psychicVeilService body               | baseline (exact filtered bytes) |
// | 2 | immune → no dispatch       | emitWardDamageEvents wardDamage>0 gate | Skeleton immunities:['psychic'] |
// | 3 | no buff → no rider       | endPsychicVeil buff keying            | condition present, buff absent |
// | 4 | self-damage → no rider   | handleWardedDamageEvents attacker guard | attackerName === targetName    |
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { applyDamageToTarget } from './applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../ui/logService.js';

// ── Mocks ──────────────────────────────────────────────────────
// psychicVeilService is intentionally NOT mocked — this lane verifies it running
// for real against the mocked runtime store (store-faithful #1137/#1091).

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

vi.mock('./rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 30),
}));

vi.mock('../../rules/features/silenceService.js', () => ({
  isCreatureInSilenceZone: vi.fn(() => false),
}));

vi.mock('../../combat/automation/automationPassives.js', () => ({
  getDamageReductionDetails: vi.fn(() => ({ total: null, sources: [] })),
  getDamageResistances: vi.fn(() => []),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Globals ─────────────────────────────────────────────────────
// Belt for any direct fetch from an unmocked service; logService is mocked above.
global.fetch = vi.fn(() => new Promise(() => {}));

// ── Fixtures (verbatim producer bytes #977/#993) ───────────────

const CAMPAIGN = 'TestCampaign';

const PSYCHIC_VEIL = { name: 'Psychic Veil' };
const RIDER_INACTIVE_BUFF = { name: 'Expeditious Retreat' };
// Multi-effect stacks so the filter result is exact, not a blob-clear (#1160/#1036).
const VEILED_CONDITIONS = ['invisible', 'poisoned'];
const VEILED_BUFFS = [PSYCHIC_VEIL, RIDER_INACTIVE_BUFF];

function makeNpc(name, extra = {}) {
  return {
    name,
    type: 'monster',
    maxHp: 10,
    currentHp: 10,
    resistances: [],
    immunities: [],
    conditions: [],
    template: [],
    concentration: null,
    saveBonuses: {},
    ...extra,
  };
}

function makePlayerCreature(name, extra = {}) {
  return {
    name,
    type: 'player',
    maxHp: 20,
    currentHp: 20,
    resistances: [],
    immunities: [],
    conditions: [],
    concentration: null,
    saveBonuses: {},
    ...extra,
  };
}

function makePlayerCharacter(name) {
  return {
    name,
    level: 5,
    computedStats: {
      resistances: [],
      immunities: [],
      class_levels: [],
      equipment: [],
      characterAdvancement: [],
      allFeatures: [],
      automation: { passives: [] },
    },
  };
}

// Runtime stub: only the attacker's veil keys are non-default; every other key
// reads undefined/[] through the producer's own Array.isArray guards (#1137).
function stubVeiledAttacker(name, { buffs, conditions }) {
  getRuntimeValue.mockImplementation((charName, key) => {
    if (charName !== name) return undefined;
    if (key === 'activeBuffs') return buffs;
    if (key === 'activeConditions') return conditions;
    if (key === 'currentHitPoints') return 20;
    return undefined;
  });
}

// Rider-scoped write census (#1026): the ONLY attacker keys the lane may touch.
function riderWrites(attackerName) {
  return setRuntimeValue.mock.calls.filter(
    ([name, key]) => name === attackerName && (key === 'activeConditions' || key === 'activeBuffs')
  );
}

// S316 — the veil end-row census: inert faces (immune / no-veil / self-damage)
// must fabricate ZERO "Psychic Veil ends" rows.
function veilEndRows() {
  return logService.addEntry.mock.calls.filter(
    ([, row]) => row?.abilityName === 'Psychic Veil' && String(row?.description).startsWith('Psychic Veil ends')
  );
}

// ── Tests ───────────────────────────────────────────────────────

describe('Psychic Veil — attacker rider on damage landing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch.mockReset();
    global.fetch.mockImplementation(() => new Promise(() => {}));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strips Invisible and the Psychic Veil buff from the attacker on a landed Psychic hit — exact filtered bytes, nothing else touched', async () => {
    const cs = { round: 1, creatures: [makeNpc('Goblin')] };
    stubVeiledAttacker('Warlock', { buffs: VEILED_BUFFS, conditions: VEILED_CONDITIONS });

    const result = await applyDamageToTarget(cs, 'Goblin', 5, ['Psychic'], {
      campaignName: CAMPAIGN,
      characters: [makePlayerCharacter('Warlock')],
      attackerName: 'Warlock',
    });

    expect(result.finalDamage).toBe(5);
    expect(result.newHp).toBe(5);
    // Exact census, order-insensitive: the two keys are independent store lanes,
    // so their interleaving is not observable behavior — WHAT gets written (and
    // that nothing else is) is the behavior.
    const writes = riderWrites('Warlock');
    expect(writes).toHaveLength(2);
    expect(writes).toContainEqual(['Warlock', 'activeConditions', ['poisoned'], CAMPAIGN]);
    expect(writes).toContainEqual(['Warlock', 'activeBuffs', [RIDER_INACTIVE_BUFF], CAMPAIGN]);
    // S316 — the end logs on the real end: exactly ONE honest row naming the veil
    // (a duplicate end row would be a fabricated second end — census pins the count).
    expect(veilEndRows()).toHaveLength(1);
    expect(logService.addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'ability_use',
      characterName: 'Warlock',
      abilityName: 'Psychic Veil',
      description: 'Psychic Veil ends for Warlock: target dealt damage to a creature.',
    }));
  });

  it('leaves the veiled attacker untouched when the Psychic hit is immune (wardDamage 0 skips the attacker-rider dispatch)', async () => {
    const cs = { round: 1, creatures: [makeNpc('Skeleton', { immunities: ['psychic'] })] };
    stubVeiledAttacker('Warlock', { buffs: VEILED_BUFFS, conditions: VEILED_CONDITIONS });

    const result = await applyDamageToTarget(cs, 'Skeleton', 5, ['Psychic'], {
      campaignName: CAMPAIGN,
      characters: [makePlayerCharacter('Warlock')],
      attackerName: 'Warlock',
    });

    expect(result.finalDamage).toBe(0);
    expect(riderWrites('Warlock')).toEqual([]);
    expect(veilEndRows()).toEqual([]);
  });

  it('leaves an attacker untouched when Invisible is present but the Psychic Veil buff is not (rider keys off the buff, not the condition)', async () => {
    const cs = { round: 1, creatures: [makeNpc('Goblin')] };
    stubVeiledAttacker('Fighter', { buffs: [RIDER_INACTIVE_BUFF], conditions: VEILED_CONDITIONS });

    const result = await applyDamageToTarget(cs, 'Goblin', 5, ['Slashing'], {
      campaignName: CAMPAIGN,
      characters: [makePlayerCharacter('Fighter')],
      attackerName: 'Fighter',
    });

    // Damage-landed anchor: the hit landed and the dispatch ran, so the empty
    // census is the buff-keying gate — not a broken pipeline passing vacuously.
    expect(result.finalDamage).toBe(5);
    expect(result.newHp).toBe(5);
    expect(riderWrites('Fighter')).toEqual([]);
    expect(veilEndRows()).toEqual([]);
  });

  it('does not fire on self-damage — the rider requires a distinct attacker even with the full veil stack armed', async () => {
    const cs = { round: 1, creatures: [makePlayerCreature('Warlock')] };
    stubVeiledAttacker('Warlock', { buffs: VEILED_BUFFS, conditions: VEILED_CONDITIONS });

    const result = await applyDamageToTarget(cs, 'Warlock', 5, ['Psychic'], {
      campaignName: CAMPAIGN,
      characters: [makePlayerCharacter('Warlock')],
      attackerName: 'Warlock',
    });

    // Damage-landed anchor (mirrors the no-buff leg): the hit landed and the
    // warded dispatch ran — the empty census is the distinct-attacker guard.
    expect(result.finalDamage).toBe(5);
    expect(result.newHp).toBe(15);
    expect(riderWrites('Warlock')).toEqual([]);
    expect(veilEndRows()).toEqual([]);
  });
});
