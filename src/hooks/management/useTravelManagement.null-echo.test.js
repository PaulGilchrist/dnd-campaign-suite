// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/*
 * useTravelManagement — cleared-key null echoes must never blank the SPA
 * (bug-hex-arrival-null-echo-blank-screen, 2026-10-27 run L).
 *
 * HEX-CRAWL REWORK (owner ruling 2026-12-27): the manual-step model retired
 * path/pathIndex — and with them the render-phase `path.length` crash vector
 * and the safePath/safePathIndex coercions (there is NO path derivation left;
 * currentPosition IS the partyPosition prop). The original blank-screen crash
 * (travel-path null echo → `path.length` TypeError) is therefore DEAD.
 *
 * The regression CLASS survives, though: a trip exit (cancelTravel now —
 * ARRIVAL is gone) still DELETEs the completed-trip keys, and those DELETEs
 * broadcast `data: null` change-echoes. This file pins the hook's render-phase
 * tolerance for the SURVIVING cleared keys in BOTH cleared-key shapes (raw null
 * still in the mirror, keys removed): the hook observes the cleared bytes and
 * renders idle defaults — never a TypeError blanking the SPA.
 *
 * Pinned contract (two layers):
 * - root fix (App.jsx applyStoreUpdate): a null echo REMOVES the campaign
 *   key so the hook observes its declared idle defaults — locked by
 *   App.runtime-events.test.jsx; NOT re-pinned here;
 * - this file: the hook's render-phase tolerance for a cleared
 *   travel-destination in BOTH shapes — destination lands on its idle null,
 *   currentPosition stays the partyPosition prop (a store echo can never blank
 *   it the way a cleared path used to), and the retired path/pathIndex exports
 *   stay GONE (the crash vector is dead).
 *
 * Lane map: the full cancel-exit sequence and the per-key DELETE census are
 * pinned by useTravelManagement.quiet-cancel.test.js; this file owns ONLY the
 * echo-tolerance of the render paths.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

// Real anchors: cost 1 per hex, budget 6 (same shape as the
// navigation-restore harness) so the 1-hex trip advances cleanly.
vi.mock('../../services/campaign/travelService.js', () => ({
  getDailyHexBudget: vi.fn(() => 6),
  getHexMoveCost: vi.fn(() => 1),
  HORSEBACK_SPEED_MULTIPLIER: 2,
  TRAVEL_PACES: [
    { id: 'slow', name: 'Slow' },
    { id: 'normal', name: 'Normal' },
    { id: 'fast', name: 'Fast' },
  ],
  EXHAUSTION_LEVELS: 6,
  applyExhaustionSpeedPenaltyToBudget: vi.fn((budget) => budget),
}));

vi.mock('../../services/campaign/randomEventService.js', () => ({
  shouldTriggerEvent: vi.fn(() => false),
}));

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(() => []),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasSelfRestoration: vi.fn(() => false),
}));

// Module-level stores/listeners stand in for the app's module-level runtime
// store (same rig as useTravelManagement.day-exhausted-init.test.js).
var _stores;
var _listeners;

vi.mock('../runtime/useRuntimeState.js', () => {
  if (!_stores) {
    _stores = new Map();
    _listeners = new Map();
  }
  return {
    getRuntimeValue: vi.fn(() => null),
    setRuntimeObject: vi.fn((characterKey, properties) => {
      if (!properties || typeof properties !== 'object') return;
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      const store = _stores.get(characterKey);
      Object.entries(properties).forEach(([k, v]) => store.set(k, v));
      const set = _listeners.get(characterKey);
      if (set) set.forEach(fn => fn());
    }),
    hasRuntimeValue: vi.fn((characterKey, propertyName) => {
      const store = _stores.get(characterKey);
      return !!store && store.has(propertyName);
    }),
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => {
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      _stores.get(characterKey).set(propertyName, value);
      const set = _listeners.get(characterKey);
      if (set) set.forEach(fn => fn());
    }),
    getStore: vi.fn((key) => {
      if (!_stores.has(key)) {
        _stores.set(key, new Map());
      }
      return _stores.get(key);
    }),
    listeners: _listeners,
  };
});

const { getStore, listeners } = await import('../runtime/useRuntimeState.js');

const DEST = { col: 1, row: 0 };

const baseArgs = (overrides = {}) => ({
  hexCols: 10,
  hexRows: 10,
  terrain: { '1,0': 'plains' },
  partyPosition: { col: 0, row: 0 },
  onPartyMove: vi.fn(),
  weather: null,
  monsters: [],
  playerLevels: [1],
  roads: [],
  characters: [{ name: 'Hero' }],
  campaignName: 'test-campaign',
  ...overrides,
});

// Live one-hex trip bytes (the post-rework shape: no path/pathIndex — the
// manual-step model retired them; the step reads the store's budget/accrual).
const seedTrip = () => {
  const store = getStore('campaign');
  store.set('travel-mode', 'traveling');
  store.set('travel-destination', DEST);
  store.set('travel-accruedCost', 0);
  store.set('travel-dailyBudget', 6);
  return store;
};

// Simulate the SSE fan-out the store mirror performs after App.jsx applies a
// change-echo (notify('campaign') wakes every useSyncedState listener).
const echoCampaignStore = (mutate) => {
  act(() => {
    mutate(getStore('campaign'));
    const set = listeners.get('campaign');
    if (set) set.forEach(fn => fn());
  });
};

describe('useTravelManagement — cleared-key null echoes (blank-screen regression)', () => {
  beforeEach(() => {
    _stores.clear();
    _listeners.clear();
  });

  it.each([
    {
      label: 'raw nulls land in the mirror (pre-fix 947b9702c shape)',
      echo: (store) => {
        store.set('travel-destination', null);
      },
    },
    {
      label: 'keys are REMOVED (App.jsx applyStoreUpdate post-fix shape)',
      echo: (store) => {
        store.delete('travel-destination');
      },
    },
  ])('renders null-proof idle bytes when a cleared trip key echoes: $label', ({ echo }) => {
    seedTrip();
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    // The trip is live before the echo lands.
    expect(result.current.destination).toEqual(DEST);

    echoCampaignStore(echo);

    // Every render-path read is null-proof and lands on the idle bytes —
    // never a TypeError blanking the SPA.
    expect(result.current.destination).toBeNull();
    // currentPosition IS the party position now (a prop — no path derivation,
    // so a cleared store key can NEVER blank it the way a cleared path used
    // to in the pre-rework crash).
    expect(result.current.currentPosition).toEqual({ col: 0, row: 0 });
    // The retired path exports stay GONE — the render-phase crash vector is
    // dead (nothing reads a path off the store anymore).
    expect(result.current.path).toBeUndefined();
    expect(result.current.pathIndex).toBeUndefined();
    expect(result.current.remainingSteps).toBeUndefined();
    expect(result.current.hexesRemaining).toBeUndefined();
  });
});