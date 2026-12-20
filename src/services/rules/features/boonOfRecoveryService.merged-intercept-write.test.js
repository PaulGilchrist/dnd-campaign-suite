// @maintained-by-ai 2026-12-13
// Network-shape lock for the merged Boon of Recovery (Last Stand) intercept
// write (backlog 2026-11-15 PW): the drop-to-0 rescue used to fire SIX
// separate setRuntimeValue legs (currentHitPoints,
// boonOfRecoveryLastStandUsed, deathSaves, deathFailures, isDead,
// activeConditions — one full-bucket POST + SSE echo each), the same shape
// fixed on the sheet-revive lane in db0ad4cf8. Rides the REAL
// useRuntimeState/store with both setters spy-wrapped (the
// undyingSentinelService twin's template) so BOTH censuses are assertions:
// exactly ONE setRuntimeBatch call carrying all six keys, ZERO per-key
// setRuntimeValue calls, one scoped PATCH whose body is exactly the changed
// slice (CLA-092 write-batching law + 2026-12-06 two-tab field-merge lane:
// untouched neighbours like hitPoints/tempHp stay server-side, never
// re-shipped). Functional bytes (1 + floor(maxHp/2) heal incl. the odd-floor
// branch, death-bucket reset, case-insensitive Unconscious strip with
// neighbours preserved, hp_change audit row with the W11(a)
// resurrection:true stamp) are pinned in the census test;
// latch no-refire, feature-absent silence and the missing-maxHp throw get
// their own negative tests.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { checkBoonOfRecoveryLastStand } from './boonOfRecoveryService.js';
import {
  clearRuntimeState,
  setRuntimeObject,
  setRuntimeValue,
  setRuntimeBatch,
} from '../../../hooks/runtime/useRuntimeState.js';

// Spy-wrap (not replace) the two setters: the real store/POST lane still
// runs so the fetch census below is the network assertion, while the
// mock-call census is the shape assertion the CLA-092 write-batching law asks
// for. getRuntimeValue/setRuntimeObject stay real (importOriginal spread).
vi.mock('../../../hooks/runtime/useRuntimeState.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    setRuntimeValue: vi.fn(actual.setRuntimeValue),
    setRuntimeBatch: vi.fn(actual.setRuntimeBatch),
  };
});

// Log lane is a separate POST family; mock it so every fetch counted below
// belongs to the char-bucket surface.
vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve({})),
}));

import { addEntry } from '../../ui/logService.js';

const NAME = 'StalwartPaladin';
const CAMPAIGN = 'test-campaign';
const CHAR_URL = `/api/campaigns/${CAMPAIGN}/${NAME}`;
const LAST_STAND = [{ name: 'Last Stand' }];

let requests;

function mockFetch() {
  requests = [];
  vi.stubGlobal('fetch', vi.fn((url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body ? JSON.parse(options.body) : null,
    });
    return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
  }));
}

// Seeded directly into the runtime store via setRuntimeObject WITHOUT a
// campaignName — memory-only, zero fetches (the pre-intercept mount state).
function seedCharStore(seed) {
  setRuntimeObject(NAME, seed);
}

function makeComputed(features = LAST_STAND) {
  return { allFeatures: features };
}

const charPosts = () =>
  requests.filter((r) => r.method === 'PATCH' && r.url === CHAR_URL);
const charWrites = (spy) =>
  spy.mock.calls.filter(([key]) => key === NAME);

describe('boonOfRecoveryService — merged Last Stand intercept write (one batch POST)', () => {
  beforeEach(() => {
    mockFetch();
    addEntry.mockClear();
    setRuntimeValue.mockClear();
    setRuntimeBatch.mockClear();
    clearRuntimeState(NAME);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('drop-to-0 intercept writes all six keys in exactly ONE setRuntimeBatch and ONE char POST', () => {
    seedCharStore({
      currentHitPoints: 0,
      hitPoints: 180,
      boonOfRecoveryLastStandUsed: false,
      deathSaves: [true, false, false],
      deathFailures: [true, false, false],
      isDead: 1,
      // Mixed-case seeds: the strip is case-insensitive, every other
      // condition (and its casing) is preserved verbatim.
      activeConditions: ['unconscious', 'Poisoned'],
      tempHp: 3, // unrelated key must survive untouched in the same bucket
    });

    const creature = { name: NAME, type: 'player', currentHp: 0 };
    const result = checkBoonOfRecoveryLastStand(creature, makeComputed(), CAMPAIGN);

    expect(result).toMatchObject({ intercepted: true, finalDamage: 0, newHp: 91 }); // 1 + floor(180/2)
    // Combat-summary creature mirror still updated on the player lane.
    expect(creature.currentHp).toBe(91);

    // Shape census: exactly ONE batch call with the full six-key write-set…
    expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(setRuntimeBatch).toHaveBeenCalledWith(NAME, {
      currentHitPoints: 91,
      boonOfRecoveryLastStandUsed: true,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
      activeConditions: ['Poisoned'],
    }, CAMPAIGN);
    // …and ZERO residual per-key writes for this character.
    expect(charWrites(setRuntimeValue)).toHaveLength(0);

    // Network census (real setRuntimeBatch): ONE scoped PATCH whose body.value
    // is EXACTLY the six merged bytes — the strict equality also proves the
    // unchanged neighbours (hitPoints, tempHp) never ride the wire; they
    // survive untouched server-side via the field-merge, so a stale mirror
    // copy can no longer revert another tab's fresher byte.
    const posts = charPosts();
    expect(posts).toHaveLength(1);
    expect(posts[0].body.value).toEqual({
      currentHitPoints: 91,
      boonOfRecoveryLastStandUsed: true,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
      activeConditions: ['Poisoned'],
    });

    // Audit row (AC4, stamped 2026-12-19 BATCH 3): the hp_change heal-family
    // rescue leg carries the W11(a) resurrection:true discriminator (exact pin —
    // the pre-death intercept is a death→life crossing, mirroring the HoUoM/
    // Revivify writer rows; the undyingSentinel twin's shape).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'hp_change',
      targetName: NAME,
      delta: 91,
      currentHp: 91,
      maxHp: 180,
      isHealing: true,
      isUnconscious: false,
      sourceName: 'Boon Of Recovery - Last Stand',
      resurrection: true,
    });
  });

  it('functional bytes: an odd max HP floors the half (101 -> 51)', () => {
    seedCharStore({ currentHitPoints: 0, hitPoints: 101 });

    const result = checkBoonOfRecoveryLastStand(
      { name: NAME, type: 'player', currentHp: 0 },
      makeComputed(),
      CAMPAIGN
    );

    expect(result).toMatchObject({ intercepted: true, newHp: 51 });
    expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(setRuntimeBatch).toHaveBeenCalledWith(NAME, expect.objectContaining({
      currentHitPoints: 51,
    }), CAMPAIGN);
  });

  it('latch persists across falls: a second drop with boonOfRecoveryLastStandUsed set returns intercepted:false with zero writes and zero POSTs', () => {
    seedCharStore({
      currentHitPoints: 0,
      hitPoints: 180,
      boonOfRecoveryLastStandUsed: true,
      deathSaves: [true, true, false],
      deathFailures: [true, true, false],
      isDead: 0,
      activeConditions: ['Unconscious'],
    });

    const result = checkBoonOfRecoveryLastStand(
      { name: NAME, type: 'player', currentHp: 0 },
      makeComputed(),
      CAMPAIGN
    );

    // Chain law: honest fall-through to the next interceptor — the latched
    // Last Stand must not re-fire, rewrite, or re-POST anything.
    expect(result).toEqual({ intercepted: false });
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(charWrites(setRuntimeValue)).toHaveLength(0);
    expect(requests).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('stays silent without the feature / malformed allFeatures — zero writes', () => {
    seedCharStore({ currentHitPoints: 0, hitPoints: 180 });

    expect(checkBoonOfRecoveryLastStand(
      { name: NAME },
      makeComputed([{ name: 'Extra Attack' }]),
      CAMPAIGN
    )).toEqual({ intercepted: false });
    expect(checkBoonOfRecoveryLastStand({ name: NAME }, { allFeatures: null }, CAMPAIGN))
      .toEqual({ intercepted: false });

    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(charWrites(setRuntimeValue)).toHaveLength(0);
    expect(requests).toHaveLength(0);
  });

  it('throws loudly (no silent fallback) when stored max HP is missing — no batch write', () => {
    seedCharStore({ currentHitPoints: 0 });

    expect(() => checkBoonOfRecoveryLastStand(
      { name: NAME, type: 'player', currentHp: 0 },
      makeComputed(),
      CAMPAIGN
    )).toThrow('Last Stand: hitPoints not found for StalwartPaladin');

    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(requests).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
  });
});
