// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: useTravelManagement's L5 §10.1 session-phase producer (bug-travel-phase-
// traveling-never-set). The phase-OWNERSHIP seam (who may clobber an armed
// phase) is owned by useTravelManagement.session-phase.test.js — including the
// cancelTravel→exploration restore leg — and the phase state machine internals
// by sessionService.test.js. THIS file pins the PRODUCER itself: a successful
// mid-route STEP must write travel-mode 'traveling' (the producer call site of
// MODES.TRAVELING; the skip-after-mid-route-event restore below is the second)
// and arm sessionState.phase='travel' with its session_phase audit line.
// Pre-fix: travel ran entirely in 'planning'/'paused', the key never existed,
// and the whole cycle logged ZERO session_phase entries.
//
// HEX-CRAWL REWORK (owner ruling 2026-12-27): ARRIVAL is GONE — the former
// "arrival INACTIVE branch restores exploration" test is deleted with the
// feature (the INACTIVE→exploration restore is cancelTravel's, owned by
// session-phase.test.js). The producer is now the STEP seam (stepToHex).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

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

// Travel-events-expansion: the fire lane's event SOURCE is the pool picker
// (pickTravelEvent); mock it to the legacy fixture (everything else in
// travelEventPool stays REAL). The dataLoader mock keeps the lanes hook's
// mount pool warm-up from fetching.
vi.mock('../../services/campaign/travelEventPool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    pickTravelEvent: vi.fn(() => ({ instance: { type: 'encounter', title: 'Random Event' }, reskinned: false })),
  };
});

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
// sessionService so the producer → phase → audit chain is exercised
// end-to-end.
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../runtime/useRuntimeState.js');
const { addEntry } = await import('../../services/ui/logService.js');
const { shouldTriggerEvent } = await import('../../services/campaign/randomEventService.js');

const CN = 'test-campaign';

// Seed the sessionState runtime key the way a prior phase move would leave it
// (null ⇒ key unset ⇒ readSessionPhase defaults to 'exploration').
const phaseIs = (phase) => {
  getRuntimeValue.mockImplementation((who, key) =>
    who === 'campaign' && key === 'sessionState' && phase ? { phase } : null
  );
};

const phaseWrites = () =>
  setRuntimeValue.mock.calls.filter(([who, key]) => who === 'campaign' && key === 'sessionState');

const modeWrites = (value) =>
  setRuntimeValue.mock.calls.filter(
    ([who, key, v]) => who === 'campaign' && key === 'travel-mode' && (value === undefined || v === value)
  );

describe('useTravelManagement — MODES.TRAVELING producer arms the travel phase (bug-travel-phase-traveling-never-set)', () => {
  const baseArgs = {
    hexCols: 10,
    hexRows: 10,
    terrain: { '1,0': 'plains', '2,0': 'plains', '3,0': 'plains' },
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
    // clearAllMocks KEEPS implementations — reset the event trigger here so
    // no test leaks its armed state into the next one.
    shouldTriggerEvent.mockReturnValue(false);
    setRuntimeValue.mockReturnValue(undefined);
    addEntry.mockResolvedValue(undefined);
  });

  it('mid-route step arms travel-mode traveling + session phase travel with audit; repeated steps churn nothing', async () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.startPlanning(); });
    setRuntimeValue.mockClear();
    addEntry.mockClear();

    let res;
    await act(async () => { res = result.current.stepToHex({ col: 1, row: 0 }); });

    expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
    // The broken fingerprint: this write NEVER happened (mode stayed planning).
    expect(result.current.travelMode).toBe('traveling');
    expect(modeWrites('traveling')).toEqual([['campaign', 'travel-mode', 'traveling', CN]]);
    // …and neither did the phase arm: sessionState never existed app-wide.
    expect(phaseWrites()).toEqual([
      ['campaign', 'sessionState', expect.objectContaining({ phase: 'travel', changedBy: 'travel management' }), CN],
    ]);
    expect(addEntry).toHaveBeenCalledWith(CN, expect.objectContaining({
      type: 'session_phase',
      phase: 'travel',
      previousPhase: 'exploration',
      changedBy: 'travel management',
      description: 'Session phase: exploration → travel (travel started) — travel management.',
    }));

    // Second mid-route step: the same-value guard skips the redundant mode
    // write — and with it the phase arm (one of each for the whole trip).
    // The step walks ON (the ring advanced with the believed position).
    await act(async () => { result.current.stepToHex({ col: 2, row: 0 }); });
    expect(result.current.travelMode).toBe('traveling');
    expect(modeWrites('traveling')).toHaveLength(1);
    expect(phaseWrites()).toHaveLength(1);
  });

  it('first-step event parks paused with ONE mode write; skip restores planning (no traveling churn)', async () => {
    shouldTriggerEvent.mockReturnValue(true);
    phaseIs('travel');
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.startPlanning(); });
    setRuntimeValue.mockClear();
    addEntry.mockClear();

    let res;
    await act(async () => { res = result.current.stepToHex({ col: 1, row: 0 }); });

    expect(res.event).toBeTruthy();
    expect(result.current.travelMode).toBe('paused');
    // One mode write for the whole step — never TRAVELING-then-PAUSED in
    // the same tick (same-endpoint POSTs race, see stepToHex comment).
    expect(modeWrites()).toEqual([['campaign', 'travel-mode', 'paused', CN]]);
    // PAUSED never moves the phase — the armed 'travel' phase stays untouched.
    expect(phaseWrites()).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();

    // Skip: the interrupted mode was PLANNING (first step) — skip keeps it
    // there and never writes TRAVELING (no session_phase arm either).
    act(() => { result.current.skipEvent(); });
    expect(result.current.pendingEvent).toBeNull();
    expect(result.current.travelMode).toBe('planning');
    // Full census: the skip restores PLANNING directly — no traveling byte
    // anywhere in the cycle, and the restore is exactly one write.
    expect(modeWrites()).toEqual([
      ['campaign', 'travel-mode', 'paused', CN],
      ['campaign', 'travel-mode', 'planning', CN],
    ]);
    expect(phaseWrites()).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
  });

  // Improve 2026-10-26 (run-E backlog): an event that fires MID-ROUTE must not
  // demote the party to 'planning' when it is skipped — it restores the mode
  // the pause interrupted (TRAVELING) with zero session_phase churn (the phase
  // is already 'travel'; the mode guard skips the redundant arm).
  it('mid-route event → skip restores traveling with zero session_phase churn, next step moves on', async () => {
    phaseIs('travel');
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.startPlanning(); });
    setRuntimeValue.mockClear();
    addEntry.mockClear();

    // Step 1: plain move — arms TRAVELING (phase write deduped by phaseIs).
    await act(async () => { result.current.stepToHex({ col: 1, row: 0 }); });
    // Step 2: fires the event — parks PAUSED. The step walks ON (the ring
    // advanced with the believed position after step 1).
    shouldTriggerEvent.mockReturnValue(true);
    let res;
    await act(async () => { res = result.current.stepToHex({ col: 2, row: 0 }); });
    expect(res.event).toBeTruthy();
    expect(result.current.travelMode).toBe('paused');

    // Skip: pre-fix landed PLANNING mid-trip (the cosmetic defect).
    act(() => { result.current.skipEvent(); });
    expect(result.current.pendingEvent).toBeNull();
    expect(result.current.travelMode).toBe('traveling');
    expect(modeWrites()).toEqual([
      ['campaign', 'travel-mode', 'traveling', CN],
      ['campaign', 'travel-mode', 'paused', CN],
      ['campaign', 'travel-mode', 'traveling', CN],
    ]);
    // AC2: no spurious phase churn anywhere in the cycle.
    expect(phaseWrites()).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();

    // AC1: the next step moves the party normally — traveling guard skips a
    // redundant mode write. The target is adjacent to the believed position
    // (the ring law rings what the party thinks it stands on).
    shouldTriggerEvent.mockReturnValue(false);
    let next;
    await act(async () => { next = result.current.stepToHex({ col: 1, row: 0 }); });
    expect(next).toEqual({ moved: true, actual: { col: 1, row: 0 } });
    expect(modeWrites('traveling')).toHaveLength(2);
  });

  it('accept leg keeps its PLANNING restore (skip-only mode resume)', async () => {
    phaseIs('travel');
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.startPlanning(); });
    setRuntimeValue.mockClear();
    addEntry.mockClear();

    await act(async () => { result.current.stepToHex({ col: 1, row: 0 }); }); // traveling
    shouldTriggerEvent.mockReturnValue(true);
    await act(async () => { result.current.stepToHex({ col: 2, row: 0 }); }); // paused (event)
    shouldTriggerEvent.mockReturnValue(false);

    // The accept leg navigates away to the encounter map — its mode handling
    // is a separate lane and must NOT resume TRAVELING (unchanged bytes).
    let evt;
    await act(async () => { evt = result.current.acceptEvent(); });
    expect(evt).toBeTruthy();
    expect(result.current.travelMode).toBe('planning');
    expect(modeWrites()).toEqual([
      ['campaign', 'travel-mode', 'traveling', CN],
      ['campaign', 'travel-mode', 'paused', CN],
      ['campaign', 'travel-mode', 'planning', CN],
    ]);
    expect(phaseWrites()).toHaveLength(0);
    expect(addEntry).not.toHaveBeenCalled();
  });
});
