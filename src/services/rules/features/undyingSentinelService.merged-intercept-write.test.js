// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Audit 2026-12-25: re-verified against undyingSentinelService.js — five tests,
// one per disjoint branch group (happy-path census / max-HP clamp / latch
// no-refire / guard silence / fail-loud throw); no in-file duplicates. Trim:
// the clamp test no longer re-drives the one-batch/one-PATCH wire census (the
// anchor test owns it); the silence test gains the addEntry zero-row pin.
// Network-shape lock for the merged Undying Sentinel intercept write: the
// drop-to-0 rescue must fire ONE setRuntimeBatch carrying all six keys
// (currentHitPoints, undyingSentinelUsed, deathSaves, deathFailures, isDead,
// activeConditions) — never the old six separate setRuntimeValue legs —
// riding the REAL useRuntimeState/store with both setters spy-wrapped
// (CharHitPoints.merged-revive-write template, db0ad4cf8 precedent) so BOTH
// censuses are assertions: one batch call + zero per-key calls (CLA-092
// write-batching law), and exactly ONE scoped PATCH whose body.value lands the
// merged bytes and nothing else. Functional bytes pinned here (owner declared
// in applyDamage.undyingSentinel.test.js header): 1+3xlevel heal capped at the
// stored max HP, death-bucket reset, case-insensitive Unconscious strip with
// other conditions preserved, hp_change rescue row with the W11(a)
// resurrection:true stamp, latch persistence
// across falls, feature-absent / malformed-allFeatures silence, missing-maxHp
// loud throw.
// NOT re-driven here (owners): store-level PATCH wire shape (slice-only body,
// arrays included, siblings excluded) → useRuntimeState.charBucketWrites.test.js;
// dispatch registration + non-lethal gate → applyDamage.undyingSentinel.test.js;
// throw propagation through the dispatcher + null-allFeatures tolerance →
// applyDamage.relentlessEndurance.test.js; long-rest latch recharge →
// restRules-longRest.boonOfRecoveryFT015.test.js.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { checkUndyingSentinel } from './undyingSentinelService.js';
import {
  clearRuntimeState,
  setRuntimeObject,
  setRuntimeValue,
  setRuntimeBatch,
} from '../../../hooks/runtime/useRuntimeState.js';

// Spy-wrap (not replace) the two setters: the real store/POST lane still runs
// so the fetch census below is the network assertion, while the mock-call
// census is the shape assertion. getRuntimeValue/setRuntimeObject stay real.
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

const NAME = 'GloryPaladin';
const CAMPAIGN = 'test-campaign';
const CHAR_URL = `/api/campaigns/${CAMPAIGN}/${NAME}`;
const SENTINEL = [{ name: 'Undying Sentinel' }, { name: 'Divine Sense' }];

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

function makeComputed(level, features = SENTINEL) {
  return {
    level,
    class: { name: 'Paladin', class_levels: [{ level }] },
    allFeatures: features,
  };
}

// Lane amended 2026-12-06 (two-tab field-merge fix): the merged batch is ONE
// scoped PATCH whose body is exactly the changed slice — untouched neighbours
// (hitPoints, tempHp) stay server-side, never re-shipped.
const charPosts = () =>
  requests.filter((r) => r.method === 'PATCH' && r.url === CHAR_URL);
const charWrites = (spy) =>
  spy.mock.calls.filter(([key]) => key === NAME);

describe('undyingSentinelService — merged intercept write (one batch, one PATCH)', () => {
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

  it('L15 drop-to-0 intercept writes all six keys in exactly ONE setRuntimeBatch and ONE char PATCH — zero per-key legs', () => {
    seedCharStore({
      currentHitPoints: 0,
      hitPoints: 150,
      undyingSentinelUsed: false,
      deathSaves: [true, true, false],
      deathFailures: [true, false, false],
      isDead: 1,
      // Strip is case-insensitive ('unconscious' dies); other conditions survive.
      activeConditions: ['unconscious', 'Poisoned', 'blinded'],
      tempHp: 3, // unrelated key must survive untouched in the same bucket
    });

    const creature = { name: NAME, type: 'player', currentHp: 0 };
    const result = checkUndyingSentinel(creature, makeComputed(15), CAMPAIGN);

    expect(result).toMatchObject({ intercepted: true, finalDamage: 0, newHp: 46 }); // 1 + 3*15
    // Combat-summary creature mirror still updated on the player lane.
    expect(creature.currentHp).toBe(46);

    // Shape census: exactly ONE batch call with the full six-key write-set…
    expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(setRuntimeBatch).toHaveBeenCalledWith(NAME, {
      currentHitPoints: 46,
      undyingSentinelUsed: true,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
      activeConditions: ['Poisoned', 'blinded'],
    }, CAMPAIGN);
    // …and ZERO residual per-key writes for this character.
    expect(charWrites(setRuntimeValue)).toHaveLength(0);

    // Network census (real setRuntimeBatch): ONE scoped PATCH whose body.value
    // carries every merged byte and NOTHING else — the untouched neighbours
    // (hitPoints, tempHp) never ride the wire; they survive server-side via
    // the merge.
    const posts = charPosts();
    expect(posts).toHaveLength(1);
    expect(posts[0].body.value).toEqual({
      currentHitPoints: 46,
      undyingSentinelUsed: true,
      deathSaves: [false, false, false],
      deathFailures: [false, false, false],
      isDead: 0,
      activeConditions: ['Poisoned', 'blinded'],
    });

    // Audit row (AC4, stamped 2026-12-19 BATCH 3): the hp_change heal-family
    // rescue leg carries the W11(a) resurrection:true discriminator (exact pin —
    // the pre-death intercept is a death→life crossing, mirroring the HoUoM/
    // Revivify writer rows).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'hp_change',
      targetName: NAME,
      delta: 46,
      currentHp: 46,
      maxHp: 150,
      isHealing: true,
      isUnconscious: false,
      sourceName: 'Undying Sentinel',
      resurrection: true,
    });
  });

  it('heal caps at the stored max HP (1 + 3x20 = 61 clamps to 50)', () => {
    seedCharStore({ currentHitPoints: 0, hitPoints: 50 });

    const result = checkUndyingSentinel(
      { name: NAME, type: 'player', currentHp: 0 },
      makeComputed(20),
      CAMPAIGN
    );

    expect(result).toMatchObject({ intercepted: true, newHp: 50 });
    // The CLAMPED value is what gets persisted, not just returned. The wire
    // census (exactly one batch + one scoped PATCH, exact slice body) is the
    // anchor test's job — not re-driven here.
    expect(setRuntimeBatch).toHaveBeenCalledWith(NAME, expect.objectContaining({
      currentHitPoints: 50,
    }), CAMPAIGN);
  });

  it('latch persists across falls: a second drop with undyingSentinelUsed set returns intercepted:false with zero writes and zero requests', () => {
    seedCharStore({
      currentHitPoints: 0,
      hitPoints: 150,
      undyingSentinelUsed: true,
      deathSaves: [true, true, false],
      deathFailures: [true, true, false],
      isDead: 0,
      activeConditions: ['Unconscious'],
    });

    const result = checkUndyingSentinel(
      { name: NAME, type: 'player', currentHp: 0 },
      makeComputed(15),
      CAMPAIGN
    );

    // Chain law: honest fall-through to the next interceptor — the latch-set
    // Sentinel must not re-fire, rewrite, or re-POST anything. The latched
    // death bytes stay armed for the honest drop (nothing was written).
    expect(result).toEqual({ intercepted: false });
    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(charWrites(setRuntimeValue)).toHaveLength(0);
    expect(requests).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('stays silent without the feature / malformed allFeatures — zero writes', () => {
    seedCharStore({ currentHitPoints: 0, hitPoints: 150 });

    expect(checkUndyingSentinel({ name: NAME }, { ...makeComputed(15), allFeatures: [{ name: 'Extra Attack' }] }, CAMPAIGN))
      .toEqual({ intercepted: false });
    expect(checkUndyingSentinel({ name: NAME }, { allFeatures: null }, CAMPAIGN))
      .toEqual({ intercepted: false });

    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(charWrites(setRuntimeValue)).toHaveLength(0);
    expect(requests).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('throws loudly (no silent fallback) when stored max HP is missing — no batch write', () => {
    seedCharStore({ currentHitPoints: 0 });

    expect(() => checkUndyingSentinel(
      { name: NAME, type: 'player', currentHp: 0 },
      makeComputed(15),
      CAMPAIGN
    )).toThrow('Undying Sentinel: hitPoints not found for GloryPaladin');

    expect(setRuntimeBatch).not.toHaveBeenCalled();
    expect(requests).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
  });
});