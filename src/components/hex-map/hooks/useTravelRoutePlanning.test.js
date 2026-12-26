// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// useTravelRoutePlanning (travel-route-choices plan §3): the destination-click
// branching contract — feature OFF → today's single A* commit; visitor origin
// → named refusal toast + one advisory audit row (owner ruling: route choice
// is GM-only); GM → generate, then 0 candidates → today's commit / 1 →
// auto-commit (today's behavior, route identity attached) / 2–3 → the picker.
// Plus the commit leg (batch write + route_committed row + picker clear), the
// knowledge-roll legs (pre-commit candidate stamp / post-commit synced write,
// each with its knowledge_check audit row, one roll per hook), and the
// trip-death clear (cancel/arrival flip travel inactive → candidates die).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import useTravelRoutePlanning from './useTravelRoutePlanning.js';

vi.mock('../../../hooks/management/useJourneyChoices.js', () => ({ default: vi.fn() }));
vi.mock('../../../services/ui/dataLoader.js', () => ({
  loadTravelRouteArchetypes: vi.fn(() => Promise.resolve([{ id: 'arch' }])),
  loadTravelRouteKnowledge: vi.fn(() => Promise.resolve([{ id: 'hook' }])),
}));
vi.mock('../../../services/maps/travelRouteService.js', () => ({
  generateRouteCandidates: vi.fn(() => []),
}));
vi.mock('../../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 15),
}));

import useJourneyChoices from '../../../hooks/management/useJourneyChoices.js';
import { generateRouteCandidates } from '../../../services/maps/travelRouteService.js';
import { rollD20 } from '../../../services/dice/diceRoller.js';
import { ROUTE_CHOICE_VISITOR_REFUSAL } from '../../../services/maps/travelSession.js';

const PARTY = { col: 5, row: 5 };
const DEST = { col: 12, row: 8 };

const makeCandidate = (id, overrides = {}) => ({
  id,
  kind: id,
  name: `Route ${id}`,
  archetype: { id: 'wilderness', label: 'Wilderness', description: 'open', eventChanceBias: 0, eventWeights: {} },
  danger: 2,
  hexes: [{ col: 5, row: 5 }, { col: 12, row: 8 }],
  estHours: 13.5,
  knowledge: [{ id: 'k1', ability: 'History', dc: 13, revelation: 'Lore.', roll: null, success: null }],
  journeyChallenge: null,
  ...overrides,
});

function makeTravelMgmt(overrides = {}) {
  return {
    travelMode: 'planning', travelPace: 'normal', horseback: false,
    isTravelActive: true,
    currentPosition: null,
    travelRoute: null,
    startPlanning: vi.fn(), cancelTravel: vi.fn(),
    setDestinationAndPath: vi.fn(),
    commitRoute: vi.fn(() => true),
    rollRouteKnowledge: vi.fn(() => null),
    ...overrides,
  };
}

function setup({ journeyChoices = true, isLocalhost = true, tmOverrides = {} } = {}) {
  useJourneyChoices.mockReturnValue({ journeyChoices, saveJourneyChoices: vi.fn() });
  const travelMgmt = makeTravelMgmt(tmOverrides);
  const addEntry = vi.fn();
  const showMapToast = vi.fn();
  const { result } = renderHook(() => useTravelRoutePlanning({
    campaignName: 'test-campaign',
    mapName: 'test-map',
    isLocalhost,
    partyPosition: PARTY,
    hexCols: 30, hexRows: 30, terrain: {}, pois: [], weather: null,
    travelMgmt, addEntry, showMapToast,
  }));
  return { result, travelMgmt, addEntry, showMapToast };
}

beforeEach(() => {
  vi.clearAllMocks();
  generateRouteCandidates.mockReturnValue([]);
  rollD20.mockReturnValue(15);
});

describe('planRouteChoice — the branching contract', () => {
  it('journeyChoices OFF: commits today\'s single A* path (the feature switch is a switch)', async () => {
    const { result, travelMgmt } = setup({ journeyChoices: false });
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(travelMgmt.setDestinationAndPath).toHaveBeenCalledWith(DEST);
    expect(generateRouteCandidates).not.toHaveBeenCalled();
    expect(travelMgmt.commitRoute).not.toHaveBeenCalled();
  });

  it('visitor origin: named refusal toast + one advisory audit row, nothing committed', async () => {
    const { result, travelMgmt, addEntry, showMapToast } = setup({ isLocalhost: false });
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(showMapToast).toHaveBeenCalledWith(ROUTE_CHOICE_VISITOR_REFUSAL, 4000);
    expect(travelMgmt.setDestinationAndPath).not.toHaveBeenCalled();
    expect(travelMgmt.commitRoute).not.toHaveBeenCalled();
    expect(generateRouteCandidates).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
    const row = addEntry.mock.calls[0][0];
    expect(row.type).toBe('travel');
    expect(row.action).toBe('route_refused');
    expect(row.refusal).toBe('gm-only');
    expect(row.message).toMatch(/visitor origin/i);
  });

  it('GM + zero candidates: falls back to today\'s commit (the feature declines the board)', async () => {
    generateRouteCandidates.mockReturnValue([]);
    const { result, travelMgmt } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(travelMgmt.setDestinationAndPath).toHaveBeenCalledWith(DEST);
    expect(travelMgmt.commitRoute).not.toHaveBeenCalled();
  });

  it('GM + one candidate: auto-commits it (today\'s behavior, route identity attached)', async () => {
    const only = makeCandidate('direct');
    generateRouteCandidates.mockReturnValue([only]);
    const { result, travelMgmt, addEntry } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(travelMgmt.commitRoute).toHaveBeenCalledWith(only);
    expect(travelMgmt.setDestinationAndPath).not.toHaveBeenCalled();
    expect(result.current.routeCandidates).toEqual([]);
    const row = addEntry.mock.calls[0][0];
    expect(row.action).toBe('route_committed');
    expect(row.routeName).toBe('Route direct');
    expect(row.message).toContain('Route direct');
  });

  it('GM + two candidates: the picker opens (state only — nothing written)', async () => {
    const candidates = [makeCandidate('direct'), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    const { result, travelMgmt, addEntry } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(result.current.routeCandidates).toEqual(candidates);
    expect(travelMgmt.commitRoute).not.toHaveBeenCalled();
    expect(travelMgmt.setDestinationAndPath).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('feeds the generator the live board + party inputs (seed inputs are stable)', async () => {
    const { result } = setup({ tmOverrides: { travelPace: 'fast', horseback: true } });
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(generateRouteCandidates).toHaveBeenCalledWith(expect.objectContaining({
      start: PARTY,
      end: DEST,
      hexCols: 30,
      hexRows: 30,
      boardId: 'test-map',
      pace: 'fast',
      horseback: true,
    }));
  });
});

describe('commitRoute + picker lifecycle', () => {
  it('committing clears the picker and logs the route_committed row', async () => {
    const candidates = [makeCandidate('direct'), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    const { result, travelMgmt, addEntry } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(result.current.routeCandidates).toHaveLength(2);

    const chosen = candidates[1];
    act(() => { result.current.commitRoute(chosen); });
    expect(travelMgmt.commitRoute).toHaveBeenCalledWith(chosen);
    expect(result.current.routeCandidates).toEqual([]);
    const row = addEntry.mock.calls.find(([entry]) => entry.action === 'route_committed');
    expect(row[0].routeName).toBe('Route wary');
  });

  it('a refused commit (hook returns false) leaves the picker open and logs nothing', async () => {
    const candidates = [makeCandidate('direct'), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    const refused = makeTravelMgmt({ commitRoute: vi.fn(() => false) });
    useJourneyChoices.mockReturnValue({ journeyChoices: true, saveJourneyChoices: vi.fn() });
    const addEntry = vi.fn();
    const { result } = renderHook(() => useTravelRoutePlanning({
      campaignName: 'test-campaign', mapName: 'test-map', isLocalhost: true,
      partyPosition: PARTY, hexCols: 30, hexRows: 30, terrain: {}, pois: [], weather: null,
      travelMgmt: refused, addEntry, showMapToast: vi.fn(),
    }));
    await act(async () => { await result.current.planRouteChoice(DEST); });
    act(() => { result.current.commitRoute(candidates[0]); });
    expect(result.current.routeCandidates).toHaveLength(2);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('the picker dies with the trip (travel inactive clears the candidates)', async () => {
    const candidates = [makeCandidate('direct'), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    // Mutable travelMgmt holder: the hook's clear effect keys off
    // travelMgmt.isTravelActive, so flipping the flag + rerendering drives
    // the cancel/arrival face (the panel unmounts with the trip anyway).
    let currentMgmt = makeTravelMgmt();
    useJourneyChoices.mockReturnValue({ journeyChoices: true, saveJourneyChoices: vi.fn() });
    const { result, rerender } = renderHook(() => useTravelRoutePlanning({
      campaignName: 'test-campaign', mapName: 'test-map', isLocalhost: true,
      partyPosition: PARTY, hexCols: 30, hexRows: 30, terrain: {}, pois: [], weather: null,
      travelMgmt: currentMgmt, addEntry: vi.fn(), showMapToast: vi.fn(),
    }));
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(result.current.routeCandidates).toHaveLength(2);

    currentMgmt = makeTravelMgmt({ isTravelActive: false });
    rerender();
    expect(result.current.routeCandidates).toEqual([]);
  });
});

describe('knowledge rolls', () => {
  it('pre-commit: stamps the candidate hook (d20 ≥ dc) + logs the group check', async () => {
    const candidates = [makeCandidate('direct'), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    rollD20.mockReturnValue(15);
    const { result, addEntry } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });

    act(() => { result.current.rollCandidateKnowledge('direct', 0); });
    const stamped = result.current.routeCandidates.find(c => c.id === 'direct').knowledge[0];
    expect(stamped.roll).toBe(15);
    expect(stamped.success).toBe(true); // 15 ≥ 13
    // The untouched candidate keeps its hook unrolled.
    expect(result.current.routeCandidates.find(c => c.id === 'wary').knowledge[0].roll).toBeNull();
    const row = addEntry.mock.calls.find(([entry]) => entry.action === 'knowledge_check');
    expect(row[0].ability).toBe('History');
    expect(row[0].dc).toBe(13);
    expect(row[0].roll).toBe(15);
    expect(row[0].success).toBe(true);
    expect(row[0].routeName).toBe('Route direct');
    expect(row[0].message).toContain('success');
  });

  it('a failure stamps honestly (nothing surfaces)', async () => {
    const candidates = [makeCandidate('direct', {
      knowledge: [{ id: 'k1', ability: 'Arcana', dc: 16, revelation: 'Deep lore.', roll: null, success: null }],
    }), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    rollD20.mockReturnValue(4);
    const { result, addEntry } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });

    act(() => { result.current.rollCandidateKnowledge('direct', 0); });
    const stamped = result.current.routeCandidates.find(c => c.id === 'direct').knowledge[0];
    expect(stamped.roll).toBe(4);
    expect(stamped.success).toBe(false);
    const row = addEntry.mock.calls.find(([entry]) => entry.action === 'knowledge_check');
    expect(row[0].message).toContain('failure');
  });

  it('one roll per hook: a second press on a rolled hook changes nothing', async () => {
    const candidates = [makeCandidate('direct'), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    const { result, addEntry } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });

    act(() => { result.current.rollCandidateKnowledge('direct', 0); });
    const callsAfterFirst = addEntry.mock.calls.length;
    act(() => { result.current.rollCandidateKnowledge('direct', 0); });
    expect(addEntry.mock.calls.length).toBe(callsAfterFirst);
    expect(result.current.routeCandidates.find(c => c.id === 'direct').knowledge[0].roll).toBe(15);
  });

  it('post-commit: rolls through the synced key and logs the group check', async () => {
    const hook = { id: 'k1', ability: 'Survival', dc: 12, revelation: 'Lore.', roll: null, success: null };
    const travelRoute = {
      id: 'direct', name: 'Route direct', archetype: { id: 'wilderness' }, danger: 2,
      knowledge: [hook], journeyChallenge: null,
    };
    const rolled = { hook, roll: 9, success: false };
    const travelMgmt = makeTravelMgmt({ travelRoute, rollRouteKnowledge: vi.fn(() => rolled) });
    useJourneyChoices.mockReturnValue({ journeyChoices: true, saveJourneyChoices: vi.fn() });
    const addEntry = vi.fn();
    const { result } = renderHook(() => useTravelRoutePlanning({
      campaignName: 'test-campaign', mapName: 'test-map', isLocalhost: true,
      partyPosition: PARTY, hexCols: 30, hexRows: 30, terrain: {}, pois: [], weather: null,
      travelMgmt, addEntry, showMapToast: vi.fn(),
    }));

    act(() => { result.current.rollCommittedKnowledge(0); });
    expect(travelMgmt.rollRouteKnowledge).toHaveBeenCalledWith(0);
    const row = addEntry.mock.calls[0][0];
    expect(row.action).toBe('knowledge_check');
    expect(row.roll).toBe(9);
    expect(row.success).toBe(false);
    expect(row.routeName).toBe('Route direct');
  });

  it('post-commit with nothing to roll (no route / already rolled) logs nothing', async () => {
    const { result, addEntry } = setup(); // rollRouteKnowledge → null
    act(() => { result.current.rollCommittedKnowledge(0); });
    expect(addEntry).not.toHaveBeenCalled();
  });
});

describe('mount warm-up', () => {
  it('preloads both content pools so the first click pays no fetch', async () => {
    const { loadTravelRouteArchetypes, loadTravelRouteKnowledge } = await import('../../../services/ui/dataLoader.js');
    setup();
    await waitFor(() => expect(loadTravelRouteArchetypes).toHaveBeenCalled());
    expect(loadTravelRouteKnowledge).toHaveBeenCalled();
  });
});