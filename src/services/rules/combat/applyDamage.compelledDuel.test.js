// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Lane: Compelled Duel CONSUMER seam in applyDamageToTarget — damage landing on a
// duel target ends the duel ONLY when the attacker is neither the caster nor the
// target (endDuelIfDamagedByOther, dispatched from handleWardedDamageEvents behind
// the wardDamage > 0 gate in emitWardDamageEvents). This is the damage-trigger
// expiry lane; duel APPLICATION and endCompelledDuel's internal bytes are owned by
// compelledDuelHandler.test.js — never re-driven here. This lane only proves
// applyDamage REACHES endCompelledDuel with the right arguments, through the REAL
// handler (deliberately NOT mocked — store-faithful: it writes the tuple-filtered
// campaign targetEffects via writeTargetEffectsBucket and logs the removal).
//
// Store-faithful stub: the duel lives on CAMPAIGN targetEffects — the guard reads
// ('campaign','targetEffects') only; the keyed stub answers that key and undefined
// elsewhere through the producer's own || [] / Number(...|| 0) guards.
//
// Leg table — one leg per production guard, byte-distinct fixtures:
// | # | leg                                        | guard exercised                         | fixture delta vs hit leg          |
// |---|--------------------------------------------|-----------------------------------------|-----------------------------------|
// | 1 | third-party hit ends duel (exact bytes)    | baseline                                | duel + surviving taunting_step decoy |
// | 2 | caster hit → duel retained                 | endDuelIfDamagedByOther source check   | attackerName === te.source        |
// | 3 | self-damage → duel retained                | endDuelIfDamagedByOther first clause   | attackerName === target name      |
// | 4 | no attacker → duel retained                | endDuelIfDamagedByOther second clause  | attackerName omitted              |
// | 5 | duel on another target → retained          | endDuelIfDamagedByOther target filter  | te.target 'Orc'                   |
// | 6 | no duel in store → zero-touch              | endDuelIfDamagedByOther length check   | targetEffects []                  |
// | 7 | immune hit → guard never dispatched        | emitWardDamageEvents wardDamage gate   | immunities:['slashing'] → 0 dmg   |
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { applyDamageToTarget } from './applyDamage.js';
import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

// ── Mocks ──────────────────────────────────────────────────────
// compelledDuelHandler is intentionally NOT mocked — this lane verifies its REAL
// endCompelledDuel running against the mocked runtime store (store-faithful).
// deleteRuntimeKey is mocked so the bucket's drain-to-evict branch (an emptied
// bucket DELETEs the key instead of writing []) is observable, never silent.

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
  getStore: vi.fn(() => ({ keys: () => [] })),
}));

vi.mock('../../dice/diceRoller.js', () => ({
  rollD20: vi.fn(),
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

vi.mock('../../rules/features/silenceService.js', () => ({
  isCreatureInSilenceZone: vi.fn(() => false),
}));

vi.mock('../../combat/automation/automationPassives.js', () => ({
  getDamageResistances: vi.fn(() => []),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Globals ─────────────────────────────────────────────────────
// Belt for any direct fetch from an unmocked service; logService is mocked above.
global.fetch = vi.fn(() => new Promise(() => {}));

// ── Fixtures ────────────────────────────────────────────────────

const CAMPAIGN = 'TestCampaign';

// Verbatim compelledDuelHandler duel-effect shape.
const DUEL_TE = { target: 'Goblin', effect: 'compelled_duel', source: 'Paladin', duration: 'concentration' };
// Decoy on the SAME target: endCompelledDuel removes only the matching (target,
// effect, source) tuple, so this must SURVIVE the removal write byte-for-byte —
// proof the expiry is a tuple-filtered write, never a blob-clear of the bucket.
const DECOY_TE = { target: 'Goblin', effect: 'taunting_step', source: 'Paladin' };

function makeNpc(name, extra = {}) {
  return {
    name,
    type: 'monster',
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

// Campaign-scoped duel store stub: answers ONLY the key the guard reads.
function stubDuelStore(targetEffects) {
  getRuntimeValue.mockImplementation((charName, key) => {
    if (charName === 'campaign' && key === 'targetEffects') return targetEffects;
    return undefined;
  });
}

// Duel-lane write census: the ONLY lane the guard may touch.
function duelWrites() {
  return setRuntimeValue.mock.calls.filter(([name, key]) => name === 'campaign' && key === 'targetEffects');
}

function duelRemovalLogs() {
  return addEntry.mock.calls
    .map(([, entry]) => entry)
    .filter(e => e && e.condition === 'Compelled Duel' && e.action === 'removed');
}

// ── Tests ───────────────────────────────────────────────────────

describe('Compelled Duel — damage expiry in applyDamageToTarget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch.mockReset();
    global.fetch.mockImplementation(() => new Promise(() => {}));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ends the duel when a third party damages the duel target — exact retain-write and removal-log bytes', async () => {
    stubDuelStore([DUEL_TE, DECOY_TE]);
    const cs = { round: 1, creatures: [makeNpc('Goblin')] };

    const result = await applyDamageToTarget(cs, 'Goblin', 10, ['Slashing'], {
      campaignName: CAMPAIGN,
      characters: [],
      attackerName: 'Orc',
    });

    expect(result.finalDamage).toBe(10);
    expect(result.newHp).toBe(20);
    // Single campaign-store write: duel tuple gone, decoy survives verbatim.
    expect(duelWrites()).toEqual([
      ['campaign', 'targetEffects', [DECOY_TE], CAMPAIGN, true],
    ]);
    // The bucket was NOT drained-to-evict (that would DELETE the key outright).
    expect(deleteRuntimeKey).not.toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    expect(duelRemovalLogs()).toHaveLength(1);
    expect(duelRemovalLogs()[0]).toEqual(expect.objectContaining({
      type: 'condition',
      characterName: 'Goblin',
      condition: 'Compelled Duel',
      reason: 'Compelled Duel ended',
      note: 'Orc damaged Goblin, breaking the duel.',
    }));
  });

  it.each([
    ['caster damages the target — only non-caster damage ends the duel', [DUEL_TE, DECOY_TE], {}, 'Paladin', 10],
    ['self-damage — guard short-circuits before the store read', [DUEL_TE, DECOY_TE], {}, 'Goblin', 10],
    ['no attacker recorded — guard short-circuits', [DUEL_TE, DECOY_TE], {}, undefined, 10],
    ['duel sits on another target — target filter excludes this victim', [{ ...DUEL_TE, target: 'Orc' }, DECOY_TE], {}, 'Orc', 10],
    ['no duel in the store — zero-touch', [], {}, 'Orc', 10],
    ['immune hit — zero damage never dispatches the warded-events guard', [DUEL_TE, DECOY_TE], { immunities: ['slashing'] }, 'Orc', 0],
  ])('%s — duel is retained', async (_label, targetEffects, creatureExtra, attackerName, expectedDamage) => {
    stubDuelStore(targetEffects);
    const cs = { round: 1, creatures: [makeNpc('Goblin', creatureExtra)] };

    const result = await applyDamageToTarget(cs, 'Goblin', 10, ['Slashing'], {
      campaignName: CAMPAIGN,
      characters: [],
      attackerName,
    });

    // The hit is real — damage lands (or immunity blocks it) — so the guard ran
    // and chose to retain, rather than the whole damage lane being dead.
    expect(result.finalDamage).toBe(expectedDamage);
    expect(result.newHp).toBe(30 - expectedDamage);
    // Zero-touch on the duel lane: no write, no eviction, no removal log.
    expect(duelWrites()).toEqual([]);
    expect(deleteRuntimeKey).not.toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    expect(duelRemovalLogs()).toEqual([]);
  });
});