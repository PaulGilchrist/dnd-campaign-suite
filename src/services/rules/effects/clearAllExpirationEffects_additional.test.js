// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Lanes owned by this file (all driven through the PUBLIC
 * clearAllExpirationEffects entry, so the seam wiring is exercised by every
 * assertion):
 *   1. expiration-queue lanes — own outgoing drain/normalization, incoming
 *      "to me" scan (case-insensitive match, foreign preservation, non-string
 *      key guard, reload-merge late arrival),
 *   2. self buffs + owned cover/majesty/sanctuary flags riding the ONE merged
 *      self write (§5 MA-0809),
 *   3. effect-type routing owned by this lane: remove_heroism_buff,
 *      remove_target_effect (FT-082 scoping), max-HP buff reverts (the
 *      revertHpBuff factory + both validate-first NaN gates), and
 *      bait_and_switch_clear against a remote target,
 *   4. the per-creature sweep-class ladder (owner duration law 2026-11-29) —
 *      class × seam matrix on both queue lanes, drain-to-evict, and the
 *      unmarked day-scale LIVE-DEFECT pin.
 *
 * Neighbouring ownership maps live in each describe header. Effect-type
 * handler internals: clearExpirationEffects.test.js + the per-spell
 * clearExpirationEffects.* files; rest-scene cleanup:
 * clearAllExpirationEffects_rest_cleanup.test.js; queue-module law:
 * expirationQueue.test.js; the §5 write-race harness:
 * clearAllExpirationEffects.write-race.test.js.
 *
 * 2026-12-25 pass: removed 8 inert vi.mocks (the module graph loads without
 * them — proved by the write-race file — and none are exercised here);
 * trimmed the NaN-GATE faces 4→2 per guard ('abc'/'{}'/NaN all fold to NaN
 * at the same guard branch; Infinity is the distinct historical face);
 * consolidated the ladder's own+incoming seam pair into one test per seam.
 * 33 → 26 cases, no assertion weakened.
 */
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
  // The seam now dispatches only class-marked entries the seam drains — the
  // full class × seam matrix is pinned in the ladder describe below. This
  // test owns the retired-sentinel tolerance: the MARKER, not the round
  // count, drives the drain. Vehicle: aura_of_life_hp_protection_end (the
  // tashas_laughter_expiration vehicle died with its dead damageTrigger leg —
  // the sentinel-tolerance purpose is vehicle-independent).
  it('drains an until:combat entry carrying the retired Infinity expiryRounds sentinel — legacy disk shape still dispatches at the seam', () => {
    const legacy = { target: 'Human', effects: [{ type: 'aura_of_life_hp_protection_end' }], appliedRound: 1, expiryRounds: Infinity, until: 'combat' };
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [legacy];
      if (key === KEY) return [];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign'); // default seam 'newCombat'

    // Dispatched: the target's Aura-of-Life HP-protection flag resets...
    expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'auraOfLifeHpMaxProtected', false, 'MyCampaign');
    // ...and the drained entry leaves the queue via the merged self write.
    expect(writesTo('Goblin', KEY).length).toBe(0);
    const selfWrites = objectWritesTo('Goblin');
    expect(selfWrites.length).toBe(1);
    expect(selfWrites[0][1][KEY]).toEqual([]);
  });

  it('normalizes a null outgoing queue to [] in the merged self write', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return null;
      if (key === KEY) return [];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    // The non-array guard answers with an empty survivor list, so the empty
    // stamp rides the merged self write — no stale per-key full-store
    // snapshot of my own bucket is issued (§5 MA-0809).
    expect(writesTo('Goblin', KEY).length).toBe(0);
    const selfWrites = objectWritesTo('Goblin');
    expect(selfWrites.length).toBe(1);
    expect(selfWrites[0][1][KEY]).toEqual([]);
  });

  it('incoming scan: drains the case-insensitive "to me" match, preserves foreign targets verbatim, never writes non-string store keys', () => {
    const humanForeign = { target: 'Human', effects: [{ type: 'blinded' }], appliedRound: 2 };
    getAllStoreKeys.mockReturnValue(['Orc', 123, null]);
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Orc') return [
        // Lowercase target still matches "to me" at the seam.
        { target: 'goblin', effects: [{ type: 'condition', condition: 'stunned' }], appliedRound: 1, until: 'combat' },
        humanForeign,
      ];
      if (key === KEY) return [];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    // Partial clear: the drained entry is gone; the Human-targeted foreign
    // entry stays, verbatim bytes. (Class survival of unmarked/higher-class
    // entries is pinned by the ladder describe; the condition strip itself
    // by clearExpirationEffects.test.js:152.)
    const orcCalls = writesTo('Orc', KEY);
    expect(orcCalls.length).toBe(1);
    expect(orcCalls[0][2]).toEqual([humanForeign]);
    // Non-string store keys never become write targets.
    const junkCalls = setRuntimeValue.mock.calls.filter((c) => typeof c[0] !== 'string');
    expect(junkCalls.length).toBe(0);
  });

  // NB-1 on the INCOMING lane (the zero-doomed guard added 2026-12-14 must
  // not erode it): the drained face keeps the exact reload-merge rewrite —
  // an entry armed on the foreign store MID-DISPATCH (a grant leg's nested
  // addExpiration, surfaced here as a second read differing from the first)
  // survives because the merge re-reads and drops only the swept identities.
  it('incoming scan NB-1: a clock armed on the foreign store mid-dispatch survives the reload-merge rewrite', () => {
    const doomedEntry = { target: 'Goblin', effects: [{ type: 'condition', condition: 'stunned' }], appliedRound: 1, until: 'combat' };
    const lateArrival = { target: 'Goblin', effects: [{ type: 'condition', condition: 'blinded' }], appliedRound: 2, until: 'combat' };
    let orcReads = 0;
    getAllStoreKeys.mockReturnValue(['Orc']);
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Orc') {
        // Read 1 (the incoming scan) sees only the doomed entry; the dispatch
        // leg arms the late clock before the reload-merge re-read.
        orcReads++;
        return orcReads === 1 ? [doomedEntry] : [doomedEntry, lateArrival];
      }
      if (key === KEY) return [];
      return null;
    });

    clearAllExpirationEffects('Goblin', 'MyCampaign');

    const orcCalls = writesTo('Orc', KEY);
    expect(orcCalls.length).toBe(1);
    expect(orcCalls[0][2]).toEqual([lateArrival]);
    expect(orcCalls[0][2].includes(lateArrival)).toBe(true); // raw identity, not a JSON flatten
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
});

// ---------------------------------------------------------------------------
// clearAllExpirationEffects — self buffs and owned feature flags
// (8-hour preservation is owned by
// clearAllExpirationEffects_rest_cleanup.test.js, activeBuffs preservation)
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
// revertHpBuff factory in clearExpirationEffects.js; pin both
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

  // NaN-GATE family corrupt-face pins (fixpass#18 idiom, #361 pattern) — the two
  // validate-first guards in revertHpMaxIncrease. FACE 1: a corrupt hpKey bucket —
  // pre-fix, Infinity survived the `|| 0` fold and `Infinity <= 0` is FALSE, so the
  // revert ZEROED a finite currentHitPoints bucket (corrupt-driven HP write). The
  // guard checks the UNFOLDED coercion, so it refuses BOTH distinct coercion
  // outcomes — the NaN family ('abc'/'{}'/NaN all fold to NaN) and Infinity —
  // loudly with zero writes (the buff-removal leg is independent and still lands).
  it.each([
    ['a non-numeric string (NaN family)', 'abc'],
    ['an infinite number', Infinity],
  ])('FACE 1: refuses the revert loudly with zero writes when the increase bucket is %s', (_label, corrupt) => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [
        { target: 'Human', effects: [{ type: 'remove_heroes_feast_buff', buffName: 'HeroesFeast', hpKey: 'heroesFeastHpMaxIncrease' }], appliedRound: 1, until: 'combat' },
      ];
      if (key === KEY) return [];
      if (name === 'Human' && key === 'activeBuffs') return [{ name: 'HeroesFeast', duration: 3 }];
      if (name === 'Human' && key === 'heroesFeastHpMaxIncrease') return corrupt;
      if (name === 'Human' && key === 'currentHitPoints') return 25;
      return null;
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[clearExpirationEffects] Refusing HP-max revert — stored increase bucket is not a finite number:',
        'Human', 'heroesFeastHpMaxIncrease', corrupt,
      );
      // Zero-write census on the revert leg — the finite HP bucket is NOT zeroed.
      expect(writesTo('Human', 'currentHitPoints').length).toBe(0);
      expect(writesTo('Human', 'heroesFeastHpMaxIncrease').length).toBe(0);
      // The buff-removal leg is independent of the refused revert and still lands.
      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'activeBuffs', [], 'MyCampaign');
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // FACE 2: a corrupt currentHitPoints bucket with a finite increase — pre-fix,
  // Math.max(0, NaN − increase) RETURNED NaN and wrote it to currentHitPoints; the
  // guard refuses the WHOLE revert (the hpKey reset rides the same leg — zero writes,
  // no half-reverted state). Same two coercion outcomes as FACE 1.
  it.each([
    ['a non-numeric string (NaN family)', 'abc'],
    ['an infinite number', Infinity],
  ])('FACE 2: refuses the revert loudly with zero writes when currentHitPoints is %s', (_label, corrupt) => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [
        { target: 'Human', effects: [{ type: 'remove_heroes_feast_buff', buffName: 'HeroesFeast', hpKey: 'heroesFeastHpMaxIncrease' }], appliedRound: 1, until: 'combat' },
      ];
      if (key === KEY) return [];
      if (name === 'Human' && key === 'activeBuffs') return [{ name: 'HeroesFeast', duration: 3 }];
      if (name === 'Human' && key === 'heroesFeastHpMaxIncrease') return 5;
      if (name === 'Human' && key === 'currentHitPoints') return corrupt;
      return null;
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[clearExpirationEffects] Refusing HP-max revert — stored currentHitPoints bucket is not a finite number:',
        'Human', corrupt,
      );
      expect(writesTo('Human', 'currentHitPoints').length).toBe(0);
      expect(writesTo('Human', 'heroesFeastHpMaxIncrease').length).toBe(0);
      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'activeBuffs', [], 'MyCampaign');
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite numeric-string faces ride the historical revert path untouched', () => {
    getRuntimeValue.mockImplementation((name, key) => {
      if (key === KEY && name === 'Goblin') return [
        { target: 'Human', effects: [{ type: 'remove_heroes_feast_buff', buffName: 'HeroesFeast', hpKey: 'heroesFeastHpMaxIncrease' }], appliedRound: 1, until: 'combat' },
      ];
      if (key === KEY) return [];
      if (name === 'Human' && key === 'activeBuffs') return [{ name: 'HeroesFeast', duration: 3 }];
      if (name === 'Human' && key === 'heroesFeastHpMaxIncrease') return '5';
      if (name === 'Human' && key === 'currentHitPoints') return '25';
      return null;
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      clearAllExpirationEffects('Goblin', 'MyCampaign');

      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'currentHitPoints', 20, 'MyCampaign');
      expect(setRuntimeValue).toHaveBeenCalledWith('Human', 'heroesFeastHpMaxIncrease', 0, 'MyCampaign');
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// bait_and_switch_clear queue dispatch against ANOTHER character (the
// self-lane pair above covers clearSelfBuffs; the turn-start producer is
// owned by applyTurnStartEffects.test.js, bait_and_switch trio).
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
// — nukes that violated the law included day-scale immunity clocks (the
// B2-keeper gaze-immunity 14400-round hold — an unmarked legacy shape — and
// the Frightful-Presence 24-hr immunity, whose producer now law-marks it
// until:'longRest'). Now the seam drains ONLY its class set:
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

  // The three PRODUCTION seam signatures. The default-seam parameter
  // (seam omitted → 'newCombat') is pinned by every unseamed call in the
  // describes above; the drain sets themselves are the law table verbatim
  // (expirationQueue.test.js SWEEP_CLASS_SEAMS).
  const seams = [
    { label: 'initiative-per-creature (explicit newCombat, the production call)', seam: 'newCombat', drains: ['combat'] },
    { label: 'short rest', seam: 'shortRest', drains: ['combat', 'rest'] },
    { label: 'long rest', seam: 'longRest', drains: ['combat', 'rest', 'longRest'] },
  ];

  for (const { label, seam, drains } of seams) {
    it(`@ ${label}: drains [${drains.join(', ')}] on BOTH lanes — own dispatched exactly once with identity survivors, incoming foreign/higher-class verbatim`, () => {
      const ownEntries = CLASSES.map(ownEntry);
      const incomingEntries = CLASSES.map(incomingEntry);
      const live = statefulRuntime({
        own: ownEntries,
        foreign: { Ogre: incomingEntries },
        teRows: [
          ...CLASSES.map((c) => teRow('te_own', c)),
          ...CLASSES.map((c) => teRow('te_in', c)),
        ],
      });

      clearAllExpirationEffects('Goblin', 'MyCampaign', seam);

      // One dispatch per drained entry per lane, exactly once.
      expect(writesTo('campaign', 'targetEffects').length).toBe(2 * drains.length);
      expect(live.targetEffects).toEqual([
        ...CLASSES.filter((c) => !drains.includes(c)).map((c) => teRow('te_own', c)),
        ...CLASSES.filter((c) => !drains.includes(c)).map((c) => teRow('te_in', c)),
      ]);
      // Own lane: the class survivors ride the seam's ONE merged self write,
      // by raw identity (no JSON flatten).
      const ownSurvivors = ownEntries.filter((e) => !drains.includes(e.until));
      const selfWrites = objectWritesTo('Goblin');
      expect(selfWrites.length).toBe(1);
      expect(selfWrites[0][1][KEY]).toEqual(ownSurvivors);
      ownSurvivors.forEach((e) => expect(selfWrites[0][1][KEY].includes(e)).toBe(true));
      // Incoming lane: the foreign store is rewritten ONCE — only the class
      // set targeting me drains; foreign-target and higher-class entries
      // survive verbatim.
      const ogreWrites = writesTo('Ogre', KEY);
      expect(ogreWrites.length).toBe(1);
      expect(ogreWrites[0][2]).toEqual(incomingEntries.filter((e) => !drains.includes(e.until)));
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

  it('LIVE-DEFECT PIN (the B2 fix): an UNMARKED 14400-round day-scale immunity clock survives initiative, short AND long per-creature seams with zero writes — manual GM action stays its only drain', () => {
    const b2 = incomingEntry(null);
    // Day-scale RAW duration, UNMARKED — the law rung "unmarked ⇒ NEVER drain
    // at any seam". (The FP producer's own clock now carries until:'longRest'
    // — law-legal; that shape is pinned by the ladder's longRest rung above.)
    b2.expiryRounds = 14400;
    const live = statefulRuntime({
      own: [],
      foreign: { Beholder: [b2] },
      teRows: [teRow('te_in', null)],
    });

    for (const seam of ['newCombat', 'shortRest', 'longRest']) {
      clearAllExpirationEffects('Goblin', 'MyCampaign', seam);
      // MIGRATED 2026-12-14 for the zero-doomed byte-parity fix (write
      // amplification): pre-fix this pinned a byte-identical FULL-QUEUE
      // rewrite per seam — the redundant setRuntimeValue calls were masked
      // at the wire only by the runtime's deep valuesEqual gate. Zero
      // drained ⇒ the queue is unchanged by construction ⇒ ZERO writes:
      // the unmarked clock survives by never being touched.
      expect(writesTo('Beholder', KEY).length).toBe(0);
      expect(live.targetEffects).toEqual([teRow('te_in', null)]); // its te was never dispatched away
    }
    expect(writesTo('campaign', 'targetEffects').length).toBe(0);
  });
});
