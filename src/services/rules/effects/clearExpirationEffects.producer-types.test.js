// @maintained-by-ai 2026-12-15
/**
 * Regression pin for bug-expiration-producer-types-without-handlers: five
 * REAL producers used to arm effects[] types with no EXPIRATION_HANDLERS
 * entry, so their clocks drained with zero cleanup (and, post the loud-skip
 * leg, one `[clearExpirationEffects:no-handler]` console.error per drain):
 *
 *   1. 'incapacitated'   — hypnoticPatternHandler.js / HypnoticPatternModal.jsx
 *      → producers now arm the canonical {type:'condition', condition:'incapacitated'}
 *      leg; the victim must LOSE incapacitated when the backstop clock drains.
 *   2. 'rally_clear'     — combatSuperiorityUtils.js executeRallyChoice
 *      → dedicated handler clears the granted tempHp + logs one ability_use row.
 *   3. 'confusion_turn_start' — confusionHandler.js
 *      → leg REMOVED (the behavior roll is gated by the confusion te, stripped
 *      by the same clock's remove_target_effect leg; nothing in
 *      pendingExpirations could ever consume a turn-start type).
 *   4. 'targetEffect'    — StepsOfTheFeyTauntModal.jsx taunting lane
 *      → producer now arms the canonical {type:'remove_target_effect',
 *      effectKey, source, target} leg (confusionHandler shape) so the
 *      taunting_step te strips at the anchor's turn start.
 *   5. 'blinded' / 'restrained' — saveOnlyHandler.js fail legs (fixpass#23
 *      follow-on, filed 2026-12-13): Color Spray (2024 spells.json — the 5e
 *      row's fabricated dc+automation removed by #1264) arms {type:'blinded'},
 *      Entangle (5e+2024) and Arms of Hadar (2024) arm
 *      {type:'restrained'}; the post-fixpass#23 "payloads ride the RESOLVED
 *      effects" law forbids a producer-side shape conversion, so the registry
 *      gained condition-name entries (the charmed/speed_zero idiom). Pre-fix
 *      the turn-anchor seam loud-skipped the clock and the applied condition
 *      persisted until some other seam cleared it.
 *
 * This file pins the DRAIN side: every armed tuple below is byte-identical to
 * what the producers now write (each producer's own suite pins its tuple), and
 * each drains with ZERO console.error plus its cleanup. Loud-skip family
 * behavior itself is owned by clearExpirationEffects_additional_types.test.js;
 * condition-strip copy/merged-write law by the *.condition-expiry-log /
 * write-race lanes — do not duplicate those here.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
  default: {
    getName: vi.fn((val) => String(val)),
  },
}));

vi.mock('../../ui/storage.js', () => ({
  default: {
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
  restoreSuppressedConditions: vi.fn(),
}));

vi.mock('../../combat/summons/summonedCreatureService.js', () => ({
  removeSummonedCreatures: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/polymorphService.js', () => ({
  revertPolymorph: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/animalShapesService.js', () => ({
  revertAnimalShapes: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/truePolymorphService.js', () => ({
  revertTruePolymorph: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/shapechangeService.js', () => ({
  revertShapechange: vi.fn(),
}));

import { clearExpirationEffects } from './clearExpirationEffects.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const CAMPAIGN = 'test-campaign';

function resetMocks() {
  vi.clearAllMocks();
  localStorage.clear();
  window.dispatchEvent = vi.fn();
  getRuntimeValue.mockImplementation(() => null);
}

let errorSpy;

beforeEach(() => {
  resetMocks();
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  errorSpy.mockRestore();
});

// ---------------------------------------------------------------------------
// 1. Hypnotic Pattern backstop tuple (hypnoticPatternHandler.js:60-64,
//    HypnoticPatternModal.jsx NPC + player legs): the incapacitated leg must
//    actually strip, not evaporate.
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — hypnotic-pattern incapacitated leg', () => {
  const HP_TUPLE = [
    { type: 'charmed', condition: 'charmed' },
    { type: 'condition', condition: 'incapacitated' },
    { type: 'speed_zero', condition: 'speed_zero' },
  ];

  it('strips charmed + incapacitated + speed_zero with one removed row each and zero no-handler errors', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'Goblin' && key === 'activeConditions') return ['charmed', 'incapacitated', 'speed_zero', 'poisoned'];
      return null;
    });

    const clock = {
      target: 'Goblin',
      effects: HP_TUPLE,
      appliedRound: 3,
      expiryRounds: 10,
      expireOnCreatureName: null,
      until: 'combat',
    };
    clearExpirationEffects(HP_TUPLE, 'Goblin', 'TestCaster', CAMPAIGN, clock);

    expect(errorSpy).not.toHaveBeenCalled();

    // Every write of activeConditions (merged strip) is free of all three
    // granted conditions; an unrelated poisoned condition survives.
    const condWrites = [
      ...setRuntimeValue.mock.calls.filter((c) => c[1] === 'activeConditions').map((c) => c[2]),
      ...setRuntimeObject.mock.calls.filter((c) => c[1] && Array.isArray(c[1].activeConditions)).map((c) => c[1].activeConditions),
    ];
    expect(condWrites.length).toBeGreaterThan(0);
    for (const written of condWrites) {
      expect(written).not.toContain('charmed');
      expect(written).not.toContain('incapacitated');
      expect(written).not.toContain('speed_zero');
    }
    expect(condWrites.some((w) => w.includes('poisoned'))).toBe(true);

    // One `condition removed` row per ACTIVE stripped condition — including
    // the previously evaporating Incapacitated leg (pre-fix: zero rows for it).
    const removed = addEntry.mock.calls
      .filter(([, e]) => e.type === 'condition' && e.action === 'removed')
      .map(([, e]) => e.condition);
    expect(removed).toEqual(expect.arrayContaining(['Charmed', 'Incapacitated', 'Speed_zero']));
    const inRow = addEntry.mock.calls.find(([, e]) => e.condition === 'Incapacitated');
    expect(inRow[1]).toMatchObject({ characterName: 'Goblin', sourceName: 'TestCaster' });
    expect(inRow[1].reason).toContain('10-round clock expired');
  });
});

// ---------------------------------------------------------------------------
// 2. Rally (combatSuperiorityUtils.js executeRallyChoice): clock anchored to
//    the maneuver holder's next turn start clears the granted temp HP.
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — rally_clear handler', () => {
  const RALLY_TUPLE = [{ type: 'rally_clear' }];

  it('zeros the target tempHp and logs one ability_use row when temp HP remains', () => {
    getRuntimeValue.mockImplementation((name, key) => (name === 'Ally1' && key === 'tempHp' ? 8 : null));

    const clock = {
      target: 'Ally1',
      effects: RALLY_TUPLE,
      appliedRound: 2,
      expiryRounds: null,
      expireOnCreatureName: 'TestFighter',
    };
    clearExpirationEffects(RALLY_TUPLE, 'Ally1', 'TestFighter', CAMPAIGN, clock);

    expect(errorSpy).not.toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'tempHp', 0, CAMPAIGN);
    const rallyRows = addEntry.mock.calls
      .filter(([, e]) => e.type === 'ability_use' && e.abilityName === 'Rally');
    expect(rallyRows).toHaveLength(1);
    expect(rallyRows[0][1]).toMatchObject({
      characterName: 'Ally1',
      sourceName: 'TestFighter',
      description: "Ally1's Rally temporary hit points end (TestFighter's maneuver duration expired) — 8 temp HP lost.",
    });
  });

  it('stays fully silent (zero writes, zero rows, zero errors) when the temp HP was already spent', () => {
    getRuntimeValue.mockImplementation(() => 0);

    clearExpirationEffects(RALLY_TUPLE, 'Ally1', 'TestFighter', CAMPAIGN, { target: 'Ally1', effects: RALLY_TUPLE });

    expect(errorSpy).not.toHaveBeenCalled();
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 3+4. The two clocks that arm remove_target_effect: confusion (its FULL
//      post-fix tuple — the phantom confusion_turn_start leg is gone) and the
//      Fey taunt (previously the misnamed 'targetEffect' type).
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — confusion + taunting_step tuples drain clean', () => {
  it('confusion tuple (no turn-start leg) strips conditions + its own te with zero no-handler errors', () => {
    const confusionTuple = [
      { type: 'condition', condition: 'incapacitated' },
      { type: 'speed_zero', condition: 'speed_zero' },
      { type: 'remove_target_effect', effectKey: 'confusion', target: 'Goblin', source: 'TestCaster' },
    ];
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'confusion', target: 'Goblin', source: 'TestCaster', dc: 15 },
        { effect: 'confusion', target: 'Goblin', source: 'OtherCaster' },
        { effect: 'taunting_step', target: 'Goblin', source: 'TestCaster' },
      ];
      return null;
    });

    clearExpirationEffects(confusionTuple, 'Goblin', 'TestCaster', CAMPAIGN, { target: 'Goblin', effects: confusionTuple, expiryRounds: 10 });

    expect(errorSpy).not.toHaveBeenCalled();
    // Source-scoped: the foreign caster's confusion te and the taunt survive.
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
      { effect: 'confusion', target: 'Goblin', source: 'OtherCaster' },
      { effect: 'taunting_step', target: 'Goblin', source: 'TestCaster' },
    ], CAMPAIGN);
  });

  it('taunting_step tuple strips exactly the taunted row at the anchor seam with zero no-handler errors', () => {
    const tauntTuple = [
      { type: 'remove_target_effect', effectKey: 'taunting_step', source: 'HexWarlock', target: 'EvasiveFighter' },
    ];
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'taunting_step', target: 'EvasiveFighter', source: 'HexWarlock', duration: 'until_start_of_next_turn' },
        { effect: 'taunting_step', target: 'SomeoneElse', source: 'HexWarlock' },
      ];
      return null;
    });

    clearExpirationEffects(tauntTuple, 'EvasiveFighter', 'HexWarlock', CAMPAIGN, {
      target: 'EvasiveFighter',
      effects: tauntTuple,
      expiryRounds: null,
      expireOnCreatureName: 'HexWarlock',
    });

    expect(errorSpy).not.toHaveBeenCalled();
    expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [
      { effect: 'taunting_step', target: 'SomeoneElse', source: 'HexWarlock' },
    ], CAMPAIGN);
  });
});

// ---------------------------------------------------------------------------
// 5. save_only fail tuples (saveOnlyHandler.js:150/:180 — the fixpass#23
//    "payloads ride the RESOLVED effects" lane): Color Spray (2024
//    spells.json — the 5e row's fabricated dc+automation removed by #1264)
//    arms {type:'blinded'}, Entangle (5e+2024) and Arms of Hadar
//    (2024) arm {type:'restrained'}. The registry's condition-name entries
//    (clearConditionEverywhere — the charmed/speed_zero idiom) must drain them
//    at the turn-anchor seam with zero no-handler errors.
// ---------------------------------------------------------------------------
describe('clearExpirationEffects — save_only condition-name tuples (Color Spray / Entangle / Arms of Hadar)', () => {
  it.each([
    { spell: 'Color Spray', type: 'blinded', label: 'Blinded' },
    { spell: 'Entangle / Arms of Hadar', type: 'restrained', label: 'Restrained' },
  ])('$spell fail tuple strips $label at the turn-anchor seam with zero no-handler errors', ({ type, label }) => {
    // The real saveOnlyHandler clock: effects = the resolved fail-lane bytes,
    // rounds undefined (Infinity → null through the JSON store), anchored on
    // the TARGET's next turn start.
    const tuple = [{ type, condition: type }];
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'Goblin' && key === 'activeConditions') return [type, 'poisoned'];
      return null;
    });

    const clock = {
      target: 'Goblin',
      effects: tuple,
      appliedRound: 2,
      expiryRounds: null,
      expireOnCreatureName: 'Goblin',
    };
    clearExpirationEffects(tuple, 'Goblin', 'TestCaster', CAMPAIGN, clock);

    expect(errorSpy).not.toHaveBeenCalled();
    // ONE merged strip (§5 MA-0809 same-endpoint reorder law): the granted
    // condition is gone in the single write, poisoned survives, and no
    // per-key activeConditions write may accompany it.
    expect(setRuntimeObject).toHaveBeenCalledTimes(1);
    expect(setRuntimeObject).toHaveBeenCalledWith('Goblin', { activeConditions: ['poisoned'] }, CAMPAIGN);
    expect(setRuntimeValue.mock.calls.filter((c) => c[1] === 'activeConditions')).toHaveLength(0);
    // ONE removed row with round-anchor provenance — the saveOnlyHandler copy
    // names the same condition ("Blinded until start of next turn").
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'condition',
      action: 'removed',
      characterName: 'Goblin',
      condition: label,
      reason: `${label} ends (round-anchor clock expired at Goblin's turn start)`,
      sourceName: 'TestCaster',
      timestamp: expect.any(Number),
    });
  });

  it('condition already gone → the silent no-op stays silent (zero rows), zero no-handler errors', () => {
    const tuple = [{ type: 'blinded', condition: 'blinded' }];
    getRuntimeValue.mockImplementation((name, key) => {
      if (name === 'Goblin' && key === 'activeConditions') return ['poisoned'];
      return null;
    });

    clearExpirationEffects(tuple, 'Goblin', 'TestCaster', CAMPAIGN, {
      target: 'Goblin',
      effects: tuple,
      appliedRound: 2,
      expiryRounds: null,
      expireOnCreatureName: 'Goblin',
    });

    expect(errorSpy).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('a custom twin blinded+restrained fail clock strips BOTH in one snapshot — no intermediate resurrection write', () => {
    // Stateful store: leg 2 READS leg 1's write, so the census below proves
    // the clockStripConditionNames union strip (the removeConditionWithExpiryLog
    // family contract) and not a static-mock artifact.
    const store = { 'Goblin::activeConditions': ['blinded', 'restrained', 'poisoned'] };
    getRuntimeValue.mockImplementation((name, key) => store[`${name}::${key}`] ?? null);
    setRuntimeObject.mockImplementation((name, obj) => {
      for (const [key, value] of Object.entries(obj)) store[`${name}::${key}`] = value;
    });
    const tuple = [
      { type: 'blinded', condition: 'blinded' },
      { type: 'restrained', condition: 'restrained' },
    ];

    clearExpirationEffects(tuple, 'Goblin', 'TestCaster', CAMPAIGN, {
      target: 'Goblin',
      effects: tuple,
      appliedRound: 2,
      expiryRounds: null,
      expireOnCreatureName: 'Goblin',
    });

    expect(errorSpy).not.toHaveBeenCalled();
    // EVERY merged write is free of BOTH stripped conditions — an un-unioned
    // leg would issue an intermediate snapshot still carrying its sibling
    // condition (the §5 MA-0809 resurrection family: a stale snapshot landing
    // last resurrects the sibling's key).
    const condWrites = setRuntimeObject.mock.calls
      .filter((c) => c[1] && Array.isArray(c[1].activeConditions))
      .map((c) => c[1].activeConditions);
    expect(condWrites.length).toBeGreaterThan(0);
    for (const written of condWrites) {
      expect(written).not.toContain('blinded');
      expect(written).not.toContain('restrained');
      expect(written).toContain('poisoned');
    }
    expect(store['Goblin::activeConditions']).toEqual(['poisoned']);
    // One row per ACTIVE stripped condition — leg 2's re-strip no-ops silently.
    expect(addEntry.mock.calls.map(([, e]) => e.condition)).toEqual(['Blinded', 'Restrained']);
  });
});
