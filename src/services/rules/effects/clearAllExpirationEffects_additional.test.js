// @maintained-by-ai 2026-10-21
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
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
  getCurrentCombatRound: vi.fn(() => 5),
  getActiveCreatureName: vi.fn(() => 'Goblin'),
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
  setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../rules/combat/rangeValidation.js', () => ({
  getDistanceFeet: vi.fn(() => 10),
}));

vi.mock('../../automation/handlers/spells/slowHandler.js', () => ({
  processSlowRepeatSave: vi.fn().mockResolvedValue(undefined),
  handle: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/tashasLaughterHandler.js', () => ({
  processTashasLaughterRepeatSave: vi.fn().mockResolvedValue(undefined),
  handle: vi.fn(),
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

vi.mock('../../combat/automation/automationExpressions.js', () => ({
  evaluateAutoExpression: vi.fn((expr) => {
    if (typeof expr === 'number') return expr;
    return 1;
  }),
}));

import { clearAllExpirationEffects } from './expirations.js';
import { getRuntimeValue, setRuntimeValue, setRuntimeObject, getAllStoreKeys, deleteRuntimeKey } from '../../../hooks/runtime/useRuntimeState.js';
import utils from '../../ui/utils.js';

const KEY = 'pendingExpirations';

function resetMocks() {
  vi.clearAllMocks();
  localStorage.clear();
  window.dispatchEvent = vi.fn();
}

function stubUtilsNameIdentity() {
  utils.getName.mockImplementation((v) => String(v));
}

// Empty-store baseline: every read misses, so each test opts into exactly
// the state it asserts on.
function emptyRuntime() {
  getRuntimeValue.mockImplementation((_name, _key, _campaign) => null);
}

const writesTo = (name, key) =>
  setRuntimeValue.mock.calls.filter((c) => c[0] === name && c[1] === key);

// The seam's self-store writes ride ONE merged setRuntimeObject (post-strip
// own-bucket snapshot — §5 MA-0809 resurrection law).
const objectWritesTo = (name) =>
  setRuntimeObject.mock.calls.filter((c) => c[0] === name);

// ---------------------------------------------------------------------------
// clearAllExpirationEffects — expiration-queue lanes (this file's lane).
// Effect-type handler internals are owned by clearExpirationEffects.test.js,
// clearExpirationEffects_additional_types.test.js and the per-spell
// clearExpirationEffects.* files; rest-scene cleanups (Flesh to Stone,
// Prismatic Spray, Otto's, Sanctuary, object transforms, coverRefresh,
// 8-hour buff preservation, SP-012 log) are owned by
// clearAllExpirationEffects_rest_cleanup.test.js.
// ---------------------------------------------------------------------------
describe('clearAllExpirationEffects — expiration queues', () => {
  beforeEach(() => {
    resetMocks();
    stubUtilsNameIdentity();
    emptyRuntime();
  });

  // FLIPPED 2026-11-29 for the OWNER SWEEP-CLASS LADDER (AGENTS.md duration
  // policy): the pre-ladder lane pinned "resolve EVERY entry + stamp []".
  // The seam now dispatches only class-marked entries the seam drains;
  // unmarked class-1/5 clocks SURVIVE and ride back into the merged write.
  it('drains only the seam class: until:"combat" dispatches at the initiative seam, the unmarked finite clock SURVIVES into the merged self write', () => {
    const survivor = { target: 'Orc', effects: [{ type: 'condition', condition: 'stunned' }], appliedRound: 2, expiryRounds: 2 };
    const combat = { target: 'Human', effects: [{ type: 'tashas_laughter_expiration' }], appliedRound: 1, expiryRounds: Infinity, until: 'combat' };
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [survivor, combat];
      if (key === KEY) return [];
      if (name === 'Orc' && key === 'activeConditions') return ['stunned', 'poisoned'];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign'); // default seam 'newCombat'

    // The combat-class entry dispatches even at Infinity rounds — the
    // initiative seam drains it (marker + legacy-retired tolerance).
    // Condition strip lands as the merged one-write lane (§5 MA-0809).
    expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'tashas_laughter_Human_damageTrigger', false, 'MyCampaign');
    // The unmarked class-1 clock is NEVER dispatched: no Orc write at all.
    expect(objectWritesTo('Orc').length).toBe(0);
    expect(setRuntimeObject).not.toHaveBeenCalledWith('Orc', expect.anything(), 'MyCampaign');
    // Queue rewritten exactly once, folded into the seam's merged self
    // write, carrying ONLY the survivor — raw-arg identity.
    const pendingCalls = writesTo('Goblin', KEY);
    expect(pendingCalls.length).toBe(0);
    const selfWrites = objectWritesTo('Goblin');
    expect(selfWrites.length).toBe(1);
    expect(selfWrites[0][1][KEY]).toEqual([survivor]);
    expect(selfWrites[0][1][KEY][0]).toBe(survivor);
  });

  it.each([
    { label: 'empty array', stored: [] },
    { label: 'null', stored: null },
  ])('rewrites an outgoing queue that is $label to an empty array', ({ stored }) => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return stored;
      if (key === KEY) return [];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    // The empty stamp rides the merged self write — no stale per-key
    // full-store snapshot of my own bucket is issued (§5 MA-0809).
    expect(writesTo('Goblin', KEY).length).toBe(0);
    const selfWrites = objectWritesTo('Goblin');
    expect(selfWrites.length).toBe(1);
    expect(selfWrites[0][1][KEY]).toEqual([]);
  });

  it('clears "to me" entries the seam class drains, preserves foreign entries AND unmarked/higher-class survivors, ignores non-string stores', () => {
    // Class-aware 2026-11-29: the initiative seam (default 'newCombat')
    // drains only until:'combat' "to me" entries — the unmarked class-1
    // clock and the class-'rest' clock (rests only) SURVIVE untouched.
    const goblinCombat = { target: 'Goblin', effects: [{ type: 'condition', condition: 'frightened' }], appliedRound: 1, until: 'combat' };
    const humanForeign = { target: 'Human', effects: [{ type: 'blinded' }], appliedRound: 2 };
    const goblinUnmarked = { target: 'Goblin', effects: [{ type: 'condition', condition: 'blinded' }], appliedRound: 1 };
    const goblinRest = { target: 'Goblin', effects: [{ type: 'condition', condition: 'paralyzed' }], appliedRound: 1, until: 'rest' };
    getAllStoreKeys.mockReturnValue(['Orc', 'Human', 123, null]);
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [];
      if (key === KEY && name === 'Orc') return [goblinCombat, humanForeign, goblinUnmarked];
      if (key === KEY && name === 'Human') return [goblinRest];
      if (key === KEY) return [];
      if (name === 'Goblin' && key === 'activeConditions') return ['frightened', 'poisoned', 'blinded', 'paralyzed'];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    // Partial clear: Orc keeps the Human-targeted foreign entry and the
    // unmarked 'to me' survivor, verbatim bytes.
    const orcCalls = writesTo('Orc', KEY);
    expect(orcCalls.length).toBe(1);
    expect(orcCalls[0][2]).toEqual([humanForeign, goblinUnmarked]);
    // Human's class-'rest' clock survives the initiative seam untouched.
    const humanCalls = writesTo('Human', KEY);
    expect(humanCalls.length).toBe(1);
    expect(humanCalls[0][2]).toEqual([goblinRest]);
    // ONLY the until:'combat' entry dispatched: frightened stripped; the
    // unmarked (blinded) and rest-class (paralyzed) conditions stand.
    expect(setRuntimeObject).toHaveBeenCalledWith('Goblin', { activeConditions: ['poisoned', 'blinded', 'paralyzed'] }, 'MyCampaign');
    // Non-string store keys never become write targets.
    const junkCalls = setRuntimeValue.mock.calls.filter((c) => typeof c[0] !== 'string');
    expect(junkCalls.length).toBe(0);
  });

  it('leaves a store with non-array pendingExpirations untouched', () => {
    getAllStoreKeys.mockReturnValue(['Orc']);
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Orc') return 'not-an-array';
      if (key === KEY) return [];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    expect(writesTo('Orc', KEY).length).toBe(0);
    expect(writesTo('Orc', 'activeConditions').length).toBe(0);
  });

  it('matches incoming entry targets case-insensitively', () => {
    getAllStoreKeys.mockReturnValue(['Orc']);
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [];
      if (key === KEY && name === 'Orc') return [
        { target: 'goblin', effects: [{ type: 'condition', condition: 'stunned' }], appliedRound: 1, until: 'combat' },
      ];
      if (key === KEY) return [];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    const orcCalls = writesTo('Orc', KEY);
    expect(orcCalls.length).toBe(1);
    expect(orcCalls[0][2]).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// clearAllExpirationEffects — self buffs and owned feature flags
// (8-hour preservation is owned by
// clearAllExpirationEffects_rest_cleanup.test.js:482)
// ---------------------------------------------------------------------------
describe('clearAllExpirationEffects — self buffs and flags', () => {
  beforeEach(() => {
    resetMocks();
    stubUtilsNameIdentity();
    emptyRuntime();
  });

  it('clears self buffs and every owned cover/majesty/sanctuary flag', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY) return [];
      if (name === 'Goblin' && key === 'activeBuffs') return [{ name: 'Wrath', duration: 1 }];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    // All owned self-store keys land in the seam's ONE merged write
    // (§5 MA-0809: no per-key full-store siblings to reorder against).
    const selfWrites = objectWritesTo('Goblin');
    expect(selfWrites.length).toBe(1);
    expect(selfWrites[0][1]).toEqual(expect.objectContaining({
      activeBuffs: [],
      mantleOfMajestyActive: null,
      innerRadianceActive: null,
      unbreakableMajestyActive: null,
      unbreakableMajestySaveDc: null,
      smiteOfProtectionActive: null,
      bulwarkOfForceActive: null,
      bulwarkOfForceTargets: null,
      naturesSanctuaryActive: null,
      naturesSanctuaryCreatures: null,
      naturesSanctuaryRange: null,
    }));
    for (const key of ['activeBuffs', 'mantleOfMajestyActive', 'innerRadianceActive',
      'unbreakableMajestyActive', 'unbreakableMajestySaveDc', 'smiteOfProtectionActive',
      'bulwarkOfForceActive', 'bulwarkOfForceTargets', 'naturesSanctuaryActive',
      'naturesSanctuaryCreatures', 'naturesSanctuaryRange']) {
      expect(writesTo('Goblin', key).length).toBe(0);
    }
  });

  it.each([
    { active: true, expectCleared: true },
    { active: false, expectCleared: false },
  ])('self bait-and-switch $active clears the three keys: $expectCleared', ({ active, expectCleared }) => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY) return [];
      if (name === 'Goblin' && key === 'baitAndSwitchActive') return active;
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    // The three keys ride the merged self write when armed, and are absent
    // from it (and from every per-key call) when not.
    const selfWrites = objectWritesTo('Goblin');
    expect(selfWrites.length).toBe(1);
    const baitKeys = ['baitAndSwitchActive', 'baitAndSwitchBonus', 'baitAndSwitchSource'];
    if (expectCleared) {
      expect(baitKeys.every(k => selfWrites[0][1][k] === null)).toBe(true);
    } else {
      expect(baitKeys.some(k => k in selfWrites[0][1])).toBe(false);
    }
    const baitCalls = setRuntimeValue.mock.calls.filter(
      (c) => c[0] === 'Goblin' && baitKeys.includes(c[1]),
    );
    expect(baitCalls.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// clearExpirationEffects effect types reached via the queue that are owned
// by THIS lane (others: clearExpirationEffects.test.js,
// clearExpirationEffects_additional_types.test.js,
// clearExpirationEffects-hurlThroughHell.test.js,
// clearExpirationEffects.draconic-flight-expiry.test.js)
// ---------------------------------------------------------------------------
describe('clearExpirationEffects via queue — heroism and target-effect scoping', () => {
  beforeEach(() => {
    resetMocks();
    stubUtilsNameIdentity();
    emptyRuntime();
  });

  it('remove_heroism_buff strips the matching heroism targetEffect in one exact write', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [
        // until:'combat' — under the 2026-11-29 class ladder only marked
        // entries drain (and dispatch) at the initiative seam; these lanes
        // own the effect-type ROUTING, the ladder matrix is pinned above.
        { target: 'Human', effects: [{ type: 'remove_heroism_buff', buffName: 'Heroism' }], appliedRound: 1, until: 'combat' },
      ];
      if (key === KEY) return [];
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'heroism', source: 'Heroism', target: 'Human' },
        { effect: 'slow', source: 'Slow', target: 'Orc' },
      ];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    const effectCalls = writesTo('campaign', 'targetEffects');
    expect(effectCalls.length).toBe(1);
    expect(effectCalls[0][2]).toEqual([
      { effect: 'slow', source: 'Slow', target: 'Orc' },
    ]);
  });

  it('remove_target_effect removes only the same effect AND source (FT-082 scoping)', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [
        { target: 'Human', effects: [{ type: 'remove_target_effect', effectKey: 'slow', source: 'Slow' }], appliedRound: 1, until: 'combat' },
      ];
      if (key === KEY) return [];
      if (name === 'campaign' && key === 'targetEffects') return [
        { effect: 'slow', source: 'Slow', target: 'Human' },
        { effect: 'slow', source: 'Other', target: 'Orc' },
        { effect: 'heroism', source: 'Heroism', target: 'Orc' },
      ];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    const effectCalls = writesTo('campaign', 'targetEffects');
    expect(effectCalls.length).toBe(1);
    expect(effectCalls[0][2]).toEqual([
      { effect: 'slow', source: 'Other', target: 'Orc' },
      { effect: 'heroism', source: 'Heroism', target: 'Orc' },
    ]);
  });
});

// ---------------------------------------------------------------------------
// HP-max reverts: remove_heroes_feast_buff / remove_aid_buff share the
// revertHpBuff factory (clearExpirationEffects.js:402-405); pin both
// registry keys plus the two guard branches once.
// ---------------------------------------------------------------------------
describe('clearExpirationEffects via queue — max-HP buff reverts', () => {
  beforeEach(() => {
    resetMocks();
    stubUtilsNameIdentity();
    emptyRuntime();
  });

  it.each([
    { type: 'remove_heroes_feast_buff', buff: 'HeroesFeast', hpKey: 'heroesFeastHpMaxIncrease', increase: 5, hp: 25 },
    { type: 'remove_aid_buff', buff: 'Aid', hpKey: 'aidHpMaxIncrease', increase: 3, hp: 22 },
  ])('$type removes the buff and reverts currentHitPoints by $increase without touching hitPoints',
    ({ type, buff, hpKey, increase, hp }) => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (key === KEY && name === 'Goblin') return [
          { target: 'Human', effects: [{ type, buffName: buff, hpKey }], appliedRound: 1, until: 'combat' },
        ];
        if (key === KEY) return [];
        if (name === 'Human' && key === 'activeBuffs') return [
          { name: buff, duration: 3 },
          { name: 'OtherBuff', duration: 2 },
        ];
        if (name === 'Human' && key === hpKey) return increase;
        if (name === 'Human' && key === 'currentHitPoints') return hp;
        return null;
      });

      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'activeBuffs', [{ name: 'OtherBuff', duration: 2 }], 'MyCampaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'currentHitPoints', hp - increase, 'MyCampaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('Human', hpKey, 0, 'MyCampaign');
      expect(setRuntimeValue).not.toHaveBeenCalledWith('Human', 'hitPoints', expect.any(Number), 'MyCampaign');
    });

  it('skips HP writes when the stored increase is 0', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [
        { target: 'Human', effects: [{ type: 'remove_heroes_feast_buff', buffName: 'HeroesFeast', hpKey: 'heroesFeastHpMaxIncrease' }], appliedRound: 1, until: 'combat' },
      ];
      if (key === KEY) return [];
      if (name === 'Human' && key === 'activeBuffs') return [{ name: 'HeroesFeast', duration: 3 }];
      if (name === 'Human' && key === 'heroesFeastHpMaxIncrease') return 0;
      if (name === 'Human' && key === 'currentHitPoints') return 25;
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'activeBuffs', [], 'MyCampaign');
    // revertHpMaxIncrease early-returns: no current or max-HP writes at all.
    expect(writesTo('Human', 'currentHitPoints').length).toBe(0);
    expect(writesTo('Human', 'heroesFeastHpMaxIncrease').length).toBe(0);
  });

  it('still zeroes the increase key but skips currentHitPoints when current HP is missing', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [
        { target: 'Human', effects: [{ type: 'remove_heroes_feast_buff', buffName: 'HeroesFeast', hpKey: 'heroesFeastHpMaxIncrease' }], appliedRound: 1, until: 'combat' },
      ];
      if (key === KEY) return [];
      if (name === 'Human' && key === 'activeBuffs') return [{ name: 'HeroesFeast', duration: 3 }];
      if (name === 'Human' && key === 'heroesFeastHpMaxIncrease') return 5;
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'activeBuffs', [], 'MyCampaign');
    expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'heroesFeastHpMaxIncrease', 0, 'MyCampaign');
    expect(writesTo('Human', 'currentHitPoints').length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// bait_and_switch_clear queue dispatch against ANOTHER character (the
// self-lane pair above covers clearSelfBuffs; the turn-start producer is
// owned by applyTurnStartEffects.test.js:270).
// ---------------------------------------------------------------------------
describe('clearExpirationEffects via queue — bait_and_switch_clear on a remote target', () => {
  beforeEach(() => {
    resetMocks();
    stubUtilsNameIdentity();
    emptyRuntime();
  });

  it.each([
    { active: true, expectCleared: true },
    { active: false, expectCleared: false },
  ])('target baitAndSwitchActive=$active clears the three keys: $expectCleared', ({ active, expectCleared }) => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [
        { target: 'Human', effects: [{ type: 'bait_and_switch_clear' }], appliedRound: 1, until: 'combat' },
      ];
      if (key === KEY) return [];
      if (name === 'Human' && key === 'baitAndSwitchActive') return active;
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    const baitCalls = setRuntimeValue.mock.calls.filter(
      (c) => c[0] === 'Human' && ['baitAndSwitchActive', 'baitAndSwitchBonus', 'baitAndSwitchSource'].includes(c[1]),
    );
    if (expectCleared) {
      expect(baitCalls).toEqual([
        ['Human', 'baitAndSwitchActive', null, 'MyCampaign'],
        ['Human', 'baitAndSwitchBonus', null, 'MyCampaign'],
        ['Human', 'baitAndSwitchSource', null, 'MyCampaign'],
      ]);
    } else {
      expect(baitCalls.length).toBe(0);
    }
  });
});

// ---------------------------------------------------------------------------
// OWNER DURATION LAW (AGENTS.md, restated 2026-11-29) — the per-creature
// seam ladder. LIVE-DEFECT FIX: pre-ladder clearAllExpirationEffects wiped
// EVERY queue entry (marker or not) at every initiative roll and every rest
// — nukes that violated the law included the unmarked day-scale clocks (the
// B2-keeper gaze-immunity 14400-round hold, the Frightful-Presence 24-hr
// immunity). Now the seam drains ONLY its class set:
//   initiative-per-creature ('newCombat') → 'combat' only
//   short rest ('shortRest')              → 'combat' + 'rest'
//   long rest ('longRest')                → 'combat' + 'rest' + 'longRest'
//   unmarked / indeterminate              → NEVER (manual GM action only)
// The board-clear half of the seam set lives in zoneDurationClock/
// expirationQueue (sweep wrappers); this lane owns the per-creature one.
// ---------------------------------------------------------------------------
describe('clearAllExpirationEffects — per-creature sweep-class ladder (owner law 2026-11-29)', () => {
  const CLASSES = [null, 'combat', 'rest', 'longRest'];
  const ROUNDS = { none: 100, combat: 100, rest: 600, longRest: 14400 };

  const ownEntry = (cls) => ({
    target: 'Orc',
    effects: [{ type: 'remove_target_effect', effectKey: `te_own_${cls || 'none'}`, source: 'Goblin', target: 'Orc' }],
    appliedRound: 1,
    expiryRounds: ROUNDS[cls || 'none'],
    expireOnCreatureName: null,
    ...(cls ? { until: cls } : {}),
  });
  const incomingEntry = (cls) => ({
    target: 'Goblin',
    effects: [{ type: 'remove_target_effect', effectKey: `te_in_${cls || 'none'}`, source: 'Ogre', target: 'Goblin' }],
    appliedRound: 1,
    expiryRounds: ROUNDS[cls || 'none'],
    expireOnCreatureName: null,
    ...(cls ? { until: cls } : {}),
  });
  const teRow = (prefix, cls) => ({ effect: `${prefix}_${cls || 'none'}`, source: prefix === 'te_own' ? 'Goblin' : 'Ogre', target: prefix === 'te_own' ? 'Orc' : 'Goblin' });

  // Stateful campaign.targetEffects so each dispatch's single
  // handleRemoveTargetEffect write composes: dispatch COUNT (exactly-once)
  // and final survivors both stay observable on raw args. The merged self
  // write's queue stamp lands back on the store too (a settled store never
  // re-dispatches).
  function statefulRuntime({ own = [], foreign = {}, teRows = [] }) {
    const live = { targetEffects: teRows, own };
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY) {
        if (name === 'Goblin') return live.own;
        if (name in foreign) return foreign[name];
        return [];
      }
      if (name === 'campaign' && key === 'targetEffects') return live.targetEffects;
      return null;
    });
    setRuntimeValue.mockImplementation((name, key, value) => {
      if (name === 'campaign' && key === 'targetEffects') live.targetEffects = value;
    });
    deleteRuntimeKey.mockImplementation((name, key) => {
      if (name === 'campaign' && key === 'targetEffects') live.targetEffects = [];
    });
    setRuntimeObject.mockImplementation((name, obj) => {
      if (name === 'Goblin' && obj && KEY in obj) live.own = obj[KEY];
    });
    getAllStoreKeys.mockReturnValue(['Goblin', ...Object.keys(foreign)]);
    return live;
  }

  beforeEach(() => {
    resetMocks();
    stubUtilsNameIdentity();
    emptyRuntime();
  });

  const seams = [
    { label: 'initiative-per-creature (default seam)', seam: undefined, drains: ['combat'] },
    { label: 'board-class seam newCombat', seam: 'newCombat', drains: ['combat'] },
    { label: 'short rest', seam: 'shortRest', drains: ['combat', 'rest'] },
    { label: 'long rest', seam: 'longRest', drains: ['combat', 'rest', 'longRest'] },
  ];

  for (const { label, seam, drains } of seams) {
    it(`own queue @ ${label}: drains [${drains.join(', ')}] exactly once, survivors ride the merged write by identity`, () => {
      const entries = CLASSES.map(ownEntry);
      const live = statefulRuntime({
        own: entries,
        teRows: CLASSES.map((c) => teRow('te_own', c)),
      });

      clearAllExpirationEffects('Goblin', 'MyCampaign', seam);

      const survivors = entries.filter((e) => !drains.includes(e.until));
      const teWrites = writesTo('campaign', 'targetEffects');
      expect(teWrites.length).toBe(drains.length); // one dispatch per drained entry, exactly once
      expect(live.targetEffects).toEqual(CLASSES.filter((c) => !drains.includes(c)).map((c) => teRow('te_own', c)));
      const selfWrites = objectWritesTo('Goblin');
      expect(selfWrites.length).toBe(1);
      expect(selfWrites[0][1][KEY]).toEqual(survivors);
      survivors.forEach((e) => expect(selfWrites[0][1][KEY].includes(e)).toBe(true)); // raw identity, no JSON flatten
    });

    it(`incoming queue @ ${label}: only the class set targeting me drains — foreign and higher-class entries survive verbatim`, () => {
      const entries = CLASSES.map(incomingEntry);
      const live = statefulRuntime({
        own: [],
        foreign: { Ogre: entries },
        teRows: CLASSES.map((c) => teRow('te_in', c)),
      });

      clearAllExpirationEffects('Goblin', 'MyCampaign', seam);

      const ogreWrites = writesTo('Ogre', KEY);
      expect(ogreWrites.length).toBe(1);
      expect(ogreWrites[0][2]).toEqual(entries.filter((e) => !drains.includes(e.until)));
      expect(writesTo('campaign', 'targetEffects').length).toBe(drains.length);
      expect(live.targetEffects).toEqual(CLASSES.filter((c) => !drains.includes(c)).map((c) => teRow('te_in', c)));
    });
  }

  it('initiative never double-clears: an until:combat entry drained at one seam is already gone when the next seam runs', () => {
    statefulRuntime({
      own: [ownEntry('combat')],
      teRows: [teRow('te_own', 'combat')],
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign', 'newCombat');
    clearAllExpirationEffects('Goblin', 'MyCampaign', 'longRest');

    // The te drain empties the bucket → the shared writer EVICTs the key once
    // (drain-to-evict), never a `[]` POST, and never twice.
    expect(writesTo('campaign', 'targetEffects').length).toBe(0);
    expect(deleteRuntimeKey).toHaveBeenCalledTimes(1);
    expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'MyCampaign');
    expect(objectWritesTo('Goblin').at(-1)[1][KEY]).toEqual([]);
  });

  it('LIVE-DEFECT PIN (the B2 fix): the unmarked 14400-round gaze/Frightful-Presence immunity clock survives initiative, short AND long per-creature seams — manual GM action stays its only seam-adjacent drain', () => {
    const b2 = incomingEntry(null);
    b2.expiryRounds = 14400; // day-scale RAW duration, NO marker by producer design (frightfulPresenceService:157-173)
    const live = statefulRuntime({
      own: [],
      foreign: { Beholder: [b2] },
      teRows: [teRow('te_in', null)],
    });

    for (const seam of ['newCombat', 'shortRest', 'longRest']) {
      clearAllExpirationEffects('Goblin', 'MyCampaign', seam);
      const writes = writesTo('Beholder', KEY);
      expect(writes.at(-1)[2]).toEqual([b2]); // rewritten byte-identical, never drained
      expect(live.targetEffects).toEqual([teRow('te_in', null)]); // its te was never dispatched away
    }
    expect(writesTo('campaign', 'targetEffects').length).toBe(0);
  });
});
