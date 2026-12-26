// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/*
 * useTravelManagement — cleared-key null echoes must never blank the SPA
 * (bug-hex-arrival-null-echo-blank-screen, 2026-10-27 run L).
 *
 * Live defect: arrival's clearCompletedTripKeys per-key DELETEs broadcast
 * `data: null` change-echoes (campaigns-changedata.js DELETE publishes null);
 * the 947b9702c mirror stored the raw null for travel-path, and the hook's
 * render-phase `path.length` threw TypeError inside useTravelManagement —
 * with no error boundary the ENTIRE app blanked until reload.
 *
 * Pinned contract (two layers):
 * - root fix (App.jsx applyStoreUpdate): a null echo REMOVES the campaign
 *   key so the hook observes its declared idle defaults — locked by
 *   App.runtime-events.test.jsx; NOT re-pinned here;
 * - this file: the hook's render-phase tolerance for BOTH cleared-key shapes
 *   (raw null still in the mirror, keys removed) — safePath/safePathIndex
 *   coercions keep every returned path read (HexMap next-hex, TravelPanel,
 *   TravelPathLayer) off the crash path and land on the idle bytes.
 *
 * Lane map: the full arrival sequence and the per-key DELETE trio are pinned
 * by useTravelManagement.test.js ("arrival deactivates the trip … clears the
 * completed-trip keys"); this file owns ONLY the echo-tolerance of the
 * render paths.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

// Real anchors: cost 1 per hex, budget 6 (same shape as the
// navigation-restore harness) so the 1-hex trip advances cleanly.
vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ col: 0, row: 0 }, { col: 1, row: 0 }]),
  getDailyHexBudget: vi.fn(() => 6),
  getHexMoveCostWithRoad: vi.fn(() => 1),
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
  generateRandomEvent: vi.fn(() => ({ type: 'encounter', title: 'Random Event' })),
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

const PATH = [{ col: 0, row: 0 }, { col: 1, row: 0 }];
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

// Live one-hex trip bytes (advanceOneHex drives off the refs, which seed from
// the mount-time SYNCED values — this store IS the synced path).
const seedTrip = () => {
  const store = getStore('campaign');
  store.set('travel-mode', 'traveling');
  store.set('travel-destination', DEST);
  store.set('travel-path', PATH);
  store.set('travel-pathIndex', 0);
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
        store.set('travel-path', null);
        store.set('travel-pathIndex', null);
      },
    },
    {
      label: 'keys are REMOVED (App.jsx applyStoreUpdate post-fix shape)',
      echo: (store) => {
        store.delete('travel-destination');
        store.delete('travel-path');
        store.delete('travel-pathIndex');
      },
    },
  ])('renders null-proof idle bytes when a cleared trip key echoes: $label', ({ echo }) => {
    seedTrip();
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    // The trip is live before the echo lands.
    expect(result.current.hexesRemaining).toBe(1);

    echoCampaignStore(echo);

    // Every render-path read is null-proof and lands on the idle bytes —
    // never a TypeError blanking the SPA.
    expect(result.current.destination).toBeNull();
    expect(result.current.path).toEqual([]);
    expect(result.current.pathIndex).toBe(0);
    expect(result.current.currentPosition).toBeNull();
    expect(result.current.remainingSteps).toEqual([]);
    expect(result.current.hexesRemaining).toBe(0);
  });
});