// @maintained-by-ai 2026-12-12
// Lane: useTravelManagement's L5 §10.1 session-phase ownership seam
// (bug-autoencounter-travel-phase-clobber). THIS file pins ONLY the gate: an
// INACTIVE (travel-ended) exit restores exploration WHILE AND ONLY WHILE
// travel owns the phase. A foreign phase armed by another engine action
// (`encounter`) survives untouched on BOTH exit lanes that pay the law — the
// quiet cancelTravel seam call and the arrival setter-wrapper call — and a
// travel-owned phase is restored exactly once, with its audit.
// Owned elsewhere: the travel-mode state write and travel engine
// (useTravelManagement.test.js); the TRAVELING producer and the arrival
// positive restore (useTravelManagement.traveling-phase.test.js); the phase
// state-machine internals — same-phase dedupe, default-phase read,
// session_phase audit bytes (sessionService.test.js, #1021).
// Live repro being locked: accepting a travel COMBAT event with
// enforcement.autoEncounters on writes phase `encounter` (autoEncounterService),
// then the battle-map spawn remounts HexMap, whose useTravelToolSync fires
// cancelTravel() → INACTIVE — which must NOT regress the phase to
// 'exploration' while monsters sit on the initiative tracker.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]),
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
}));

// The lanes hook's mount pool warm-up stays hermetic — static event content
// this lane never fires must not ride a real fetch attempt.
vi.mock('../../services/ui/dataLoader.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    loadTravelEvents: vi.fn(() => Promise.resolve([])),
    loadTravelChallenges: vi.fn(() => Promise.resolve([])),
  };
});

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(() => []),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasSelfRestoration: vi.fn(() => false),
}));

// Runtime store mock (same shape as the sibling files): getRuntimeValue is the
// read readSessionPhase consults; setRuntimeValue calls are the assertions.
var _stores;
var _listeners;

vi.mock('../runtime/useRuntimeState.js', () => {
  if (!_stores) {
    _stores = new Map();
    _listeners = new Map();
  }
  return {
    getRuntimeValue: vi.fn(() => null),
    // File-resume seam (improve 2026-10-26-D): merged object write + key probe.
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
      const store = _stores.get(characterKey);
      if (store) store.set(propertyName, value);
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

// sessionService's audit transport — the hook stays REAL through
// sessionService so the phase-ownership gate is exercised end-to-end.
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../runtime/useRuntimeState.js');
const { addEntry } = await import('../../services/ui/logService.js');
const { calculatePath } = await import('../../services/campaign/travelService.js');

const CN = 'test-campaign';

// Arm the phase the way the live lane leaves it: the sessionState runtime key
// (read by readSessionPhase via the mocked store reader).
const phaseIs = (phase) => {
  getRuntimeValue.mockImplementation((who, key) =>
    who === 'campaign' && key === 'sessionState' && phase ? { phase } : null
  );
};

const phaseWrites = () =>
  setRuntimeValue.mock.calls.filter(([who, key]) => who === 'campaign' && key === 'sessionState');

describe('useTravelManagement — session-phase ownership (bug-autoencounter-travel-phase-clobber)', () => {
  const baseArgs = {
    hexCols: 10,
    hexRows: 10,
    terrain: { '1,0': 'plains', '2,0': 'plains' },
    partyPosition: { col: 0, row: 0 },
    onPartyMove: vi.fn(),
    weather: null,
    monsters: [],
    playerLevels: [19],
    roads: [],
    characters: [{ name: 'Hero' }],
    campaignName: CN,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    phaseIs(null);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
  });

  it('INACTIVE never clobbers an `encounter` phase — cancelTravel keeps the tracker-owned phase and writes no audit', async () => {
    // Mid-route planning, auto-encounter already armed `encounter` (live
    // repro order: Accept → auto phase write → tool-sync cancelTravel).
    phaseIs('encounter');
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });

    // async act flushes the setSessionPhase microtasks so the zero-write
    // assertion measures the settled state, not just the synchronous half.
    await act(async () => { result.current.cancelTravel(); });

    // Travel mode itself still goes inactive (that is the tool-sync contract)…
    expect(result.current.travelMode).toBe('inactive');
    // …but the phase is untouched: ZERO sessionState writes, ZERO session_phase
    // audit. (Pre-fix this wrote {phase:'exploration', changedBy:'travel
    // management'} over the auto-encounter's 'encounter'.)
    expect(phaseWrites()).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('arrival (advanceOneHex INACTIVE branch) likewise leaves an `encounter` phase alone', async () => {
    // The SECOND exit lane that pays the phase law: arrival rides the
    // per-key setter wrapper, cancelTravel the quiet seam call — both must
    // honor the same ownership gate (syncSessionPhaseForMode call sites).
    calculatePath.mockReturnValue([{ col: 0, row: 0 }, { col: 1, row: 0 }]);
    phaseIs('encounter');
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      initialTravelState: { travelMode: 'traveling' },
    }));
    act(() => { result.current.setDestinationAndPath({ col: 1, row: 0 }); });

    let res;
    await act(async () => { res = result.current.advanceOneHex(); });

    expect(res.arrived).toBe(true);
    expect(result.current.travelMode).toBe('inactive');
    expect(phaseWrites()).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('travel owns the phase ⇒ cancelTravel restores exploration exactly once with its session_phase audit', async () => {
    // The gate must not OVER-block: a travel-owned phase is returned to
    // exploration by the quiet exit — one write, one audit, previousPhase
    // naming the phase travel actually held.
    phaseIs('travel');
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });
    setRuntimeValue.mockClear();
    addEntry.mockClear();

    await act(async () => { result.current.cancelTravel(); });

    expect(phaseWrites()).toEqual([
      ['campaign', 'sessionState', expect.objectContaining({ phase: 'exploration', changedBy: 'travel management' }), CN],
    ]);
    expect(addEntry).toHaveBeenCalledWith(CN, expect.objectContaining({
      type: 'session_phase',
      phase: 'exploration',
      previousPhase: 'travel',
      changedBy: 'travel management',
      description: 'Session phase: travel → exploration (travel ended) — travel management.',
    }));
  });
});