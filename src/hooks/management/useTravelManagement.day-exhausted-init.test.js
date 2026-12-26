// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/*
 * useTravelManagement — over-budget MOUNT flag (improve 2026-10-26-E backlog).
 *
 * Live defect (run E): travel-accruedCost survives arrival BY DESIGN, so
 * arriving on a day where accrued + next-hex cost > budget left the NEXT
 * travel-tool mount stranded — disabled "Advance" and NO .travel-panel-
 * exhausted banner (Camp/Forced-March unreachable) until a cancel/re-press
 * (or a wasted reject-click) mount-flagged dayExhausted.
 *
 * Pinned contract (mount seam, mirrors the advance reject-and-flag producer):
 * - AC1: idle mount with accrued + cheapest affordable adjacent-hex cost
 *   OVER budget → dayExhausted true immediately, persisted through the SAME
 *   synced setRuntimeValue lane (change-data truth == rendered banner);
 * - AC3: the flag writes exactly ONCE — re-renders and re-presses never
 *   re-write;
 * - AC2 no false positives: accrued + cheapest <= budget (equality included)
 *   never flags. The scan prices EVERY in-bounds neighbor from the terrain
 *   dict (unknown keys play as 'plains' defaults — API-created maps ship an
 *   EMPTY terrain dict, the live defect shape) and keys off the CHEAPEST
 *   legal step only; out-of-bounds hexes are not legal steps, so an
 *   out-of-bounds cheap neighbor never rescues an over-budget edge day;
 * - extreme weather (every neighbor cost null) stays in the
 *   travel-impossible lane — no flag, no write;
 * - AC4: camp from the init-flagged banner refreshes the day and the mount
 *   effect never resurrects the flag (accrued → 0); forced march from the
 *   flagged banner clears it through its own lane.
 *
 * Lane map: the reject-and-flag advance is pinned by useTravelManagement.
 * test.js; the banner/advanceDisabled render gates by TravelPanel.test.jsx;
 * the FM penalty math by useTravelManagement.forced-march-day-budget.test.js;
 * THIS file owns the mount-time derivation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

// Real anchors (travelService.js): TERRAIN_MOVE_COST plains 0.75 / mountains 2
// (the real hills cost is 1 — a fabricated "hills 1.5" once lived in this mock
// and the adjacency math rode it), getDailyHexBudget('normal') 4. The cost
// mock keys off terrain so the adjacency scan runs mixed neighbors at REAL
// table values — aligning it with the service can never flip a pin.
vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]),
  getDailyHexBudget: vi.fn((paceId) => (paceId === 'slow' ? 2 : paceId === 'fast' ? 5 : 4)),
  getHexMoveCostWithRoad: vi.fn((terrainType) => (
    terrainType === 'plains' ? 0.75 : terrainType === 'mountains' ? 2 : null
  )),
  HORSEBACK_SPEED_MULTIPLIER: 2,
  TRAVEL_PACES: [
    { id: 'slow', name: 'Slow' },
    { id: 'normal', name: 'Normal' },
    { id: 'fast', name: 'Fast' },
  ],
  EXHAUSTION_LEVELS: 6,
  // Faithful 5/6 penalty so the AC4 forced-march budget byte is ground truth.
  applyExhaustionSpeedPenaltyToBudget: vi.fn((budget, stacks) => (
    stacks <= 0 ? budget : Math.floor(Math.pow(5 / 6, stacks) * budget)
  )),
}));

// shouldTriggerEvent is consumed by useTravelChallengeLanes (the hook's
// lanes sub-hook); generateRandomEvent was retired from the module graph.
vi.mock('../../services/campaign/randomEventService.js', () => ({
  shouldTriggerEvent: vi.fn(() => false),
}));

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(() => []),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasSelfRestoration: vi.fn(() => false),
}));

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

const { setRuntimeValue, getStore } = await import('../runtime/useRuntimeState.js');

const CLOUDY = { label: 'Cloudy', moveCostMod: 1.0, budgetMod: 1.0 };
const EXTREME = { label: 'Blizzard', moveCostMod: null, budgetMod: 0 };

// Party at OFFSET (0,0) on a 10×10 grid — the production shape HexMap passes
// (the hook reads .col/.row through offsetNeighbors). Odd-r neighbors of
// (0,0): in-bounds (1,0) and (0,1); (-1,0) (-1,-1) (0,-1) (-1,1) are
// out-of-bounds and never legal steps. Unknown terrain keys play as 'plains'
// via the hook's `terrain[key] || 'plains'` default.
const baseArgs = (overrides = {}) => ({
  hexCols: 10,
  hexRows: 10,
  terrain: { '1,0': 'plains' },
  partyPosition: { col: 0, row: 0 },
  onPartyMove: vi.fn(),
  weather: CLOUDY,
  monsters: [],
  playerLevels: [1],
  roads: [],
  characters: [{ name: 'Hero' }],
  campaignName: 'test-campaign-init-exhaust',
  ...overrides,
});

// Reload-resume shape: the post-arrival day keys already sit in change-data
// BEFORE the hook mounts (App seeds the store on campaign select). Normal
// pace × cloudy = budget 4; the flag starts false.
const seedDay = (accruedCost, over = {}) => {
  const store = getStore('campaign');
  store.set('travel-mode', 'inactive');
  store.set('travel-accruedCost', accruedCost);
  store.set('travel-dailyBudget', 4);
  store.set('travel-dayExhausted', false);
  Object.entries(over).forEach(([k, v]) => store.set(k, v));
};

const exhaustedWrites = () => setRuntimeValue.mock.calls.filter(
  ([who, key]) => who === 'campaign' && key === 'travel-dayExhausted',
);

describe('useTravelManagement — over-budget mount flag (exhausted-day arrival)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
  });

  it('AC1: mount with accrued + cheapest step over budget flags dayExhausted at once', () => {
    // The exact post-arrival bytes of the live repro: 5 plains legs on the
    // day (3.75) survived arrival; the next hex (0.75) busts the 4 budget.
    seedDay(3.75);

    const { result } = renderHook(() => useTravelManagement(baseArgs()));

    // Banner gate + advanceDisabled read dayExhausted — true on this mount,
    // BEFORE any route is planned (the pre-fix state showed false + a dead
    // "Advance" button with Camp/Forced-March unreachable).
    expect(result.current.dayExhausted).toBe(true);
    // AC1 persistence + AC3 exactly-once: ONE write, through the SAME synced
    // lane the reject-and-flag producer uses (full census — no duplicates).
    expect(exhaustedWrites()).toEqual([
      ['campaign', 'travel-dayExhausted', true, 'test-campaign-init-exhaust'],
    ]);
    expect(getStore('campaign').get('travel-dayExhausted')).toBe(true);
  });

  it('AC3: flags exactly once — re-renders and re-presses never re-write', () => {
    seedDay(3.75);

    const { result, rerender } = renderHook(
      ({ args }) => useTravelManagement(args),
      { initialProps: { args: baseArgs() } },
    );
    expect(result.current.dayExhausted).toBe(true);

    setRuntimeValue.mockClear();
    act(() => { result.current.startPlanning(); });   // travel-tool re-press
    rerender({ args: baseArgs({ weather: CLOUDY }) }); // SSE-echo churn
    expect(result.current.dayExhausted).toBe(true);
    expect(exhaustedWrites()).toEqual([]);
  });

  it('AC2: accrued + cheapest step EXACTLY equals budget does not flag (strict >)', () => {
    // 3.25 + 0.75 = 4.0 — the move IS still affordable.
    seedDay(3.25);

    const { result } = renderHook(() => useTravelManagement(baseArgs()));

    expect(result.current.dayExhausted).toBe(false);
    expect(exhaustedWrites()).toEqual([]);
  });

  // Adjacency economics: the scan prices every IN-BOUNDS neighbor from the
  // terrain dict and flags only when the CHEAPEST legal step busts the day.
  // At accrued 3 (budget 4): plains 0.75 → 3.75 stays open; mountains 2 → 5
  // is over. A terrain-blind scan would answer "no flag" for every case but
  // the first; a bounds-blind scan would answer "no flag" for the third.
  it.each([
    {
      name: 'cheapest in-bounds step wins (one affordable neighbor keeps the day open)',
      terrain: { '1,0': 'plains', '-1,0': 'mountains', '0,1': 'mountains' },
      expected: false,
    },
    {
      name: 'every in-bounds neighbor expensive flags (mountains priced, not defaulted)',
      terrain: { '1,0': 'mountains', '0,1': 'mountains' },
      expected: true,
    },
    {
      name: 'an out-of-bounds cheap neighbor does not rescue the day (bounds filter)',
      terrain: { '1,0': 'mountains', '0,1': 'mountains', '-1,0': 'plains' },
      expected: true,
    },
  ])('adjacency: $name', ({ terrain, expected }) => {
    seedDay(3);

    const { result } = renderHook(() => useTravelManagement(baseArgs({ terrain })));

    expect(result.current.dayExhausted).toBe(expected);
    expect(exhaustedWrites()).toHaveLength(expected ? 1 : 0);
  });

  it('API-created map (EMPTY terrain dict) plays as plains defaults and flags', () => {
    // Live 2026-10-26 finding: POST /maps {type:'outdoor'} ships terrain {}
    // — advanceOneHex/calculatePath default unknown IN-BOUNDS hexes to
    // plains 0.75, so the mount scan must agree: 3.75 + 0.75 = 4.5 > 4.
    seedDay(3.75);

    const { result } = renderHook(() => useTravelManagement(baseArgs({ terrain: {} })));

    expect(result.current.dayExhausted).toBe(true);
    expect(exhaustedWrites()).toHaveLength(1);
  });

  it('extreme weather (every cost null) stays in the travel-impossible lane', () => {
    // accrued 3.75 is over budget, but no neighbor has a comparable cost —
    // the weather lane owns the prompt, the budget flag must stay dark.
    seedDay(3.75);

    const { result } = renderHook(() => useTravelManagement(baseArgs({ weather: EXTREME })));

    expect(result.current.dayExhausted).toBe(false);
    expect(exhaustedWrites()).toEqual([]);
  });

  it('AC4: camp from the init-flagged banner refreshes the day and the flag never resurrects', () => {
    seedDay(3.75, { 'travel-mode': 'planning' });

    const { result, rerender } = renderHook(
      ({ args }) => useTravelManagement(args),
      { initialProps: { args: baseArgs() } },
    );
    expect(result.current.dayExhausted).toBe(true);

    act(() => { result.current.forceCamp(CLOUDY); });

    expect(result.current.dayExhausted).toBe(false);
    expect(result.current.accruedCost).toBe(0);

    // The mount effect re-runs on the fresh day (accrued 0 + 0.75 <= 4) and
    // must not re-derive the flag — a re-render never resurrects it.
    setRuntimeValue.mockClear();
    rerender({ args: baseArgs({ weather: CLOUDY }) });
    expect(result.current.dayExhausted).toBe(false);
    expect(exhaustedWrites()).toEqual([]);
  });

  it('AC4: forced march from the init-flagged banner clears the flag', () => {
    seedDay(3.75, { 'travel-mode': 'planning' });

    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    expect(result.current.dayExhausted).toBe(true);

    let returned;
    act(() => { returned = result.current.forcedMarch(); });

    // The penalty math (floor(4 × 5/6) = 3, message, exhaustion store writes)
    // is pinned by forced-march-day-budget / the main suite — the unique pin
    // HERE is that FM clears the MOUNT-flagged day (every other FM test
    // starts unflagged, where "cleared" would be vacuous).
    expect(returned).toBe(true);
    expect(result.current.dayExhausted).toBe(false);
  });
});