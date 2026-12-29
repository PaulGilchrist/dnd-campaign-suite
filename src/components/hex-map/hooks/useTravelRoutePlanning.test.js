// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:35:48
// useTravelRoutePlanning (travel-route-choices plan §3): the destination-click
// branching contract — feature OFF → today's plain advisor target (setDestination,
// no pathfinding — the manual-step model); visitor origin
// → named refusal toast + one advisory audit row (owner ruling: route choice
// is GM-only); GM → generate, then 0 candidates → today's commit / 1 →
// auto-commit (today's behavior, route identity attached; the live board +
// party seed inputs ride the generator) / 2–3 → the picker.
// Plus the commit leg (write + route_committed row + picker clear; a refused
// commit leaves the picker open), the trip-death clear (travel inactive →
// candidates die), the knowledge-roll legs (pre-commit candidate stamp /
// post-commit synced write, each with its knowledge_check audit row, one roll
// per hook), and the mount warm-up of both content pools.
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
    setDestination: vi.fn(),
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
  const { result, rerender } = renderHook(() => useTravelRoutePlanning({
    campaignName: 'test-campaign',
    mapName: 'test-map',
    isLocalhost,
    partyPosition: PARTY,
    hexCols: 30, hexRows: 30, terrain: {}, pois: [], weather: null,
    travelMgmt, addEntry, showMapToast,
  }));
  return { result, rerender, travelMgmt, addEntry, showMapToast };
}

beforeEach(() => {
  vi.clearAllMocks();
  generateRouteCandidates.mockReturnValue([]);
  rollD20.mockReturnValue(15);
});

describe('planRouteChoice — the branching contract', () => {
  it('journeyChoices OFF: sets the plain advisor destination (the feature switch is a switch)', async () => {
    const { result, travelMgmt } = setup({ journeyChoices: false });
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(travelMgmt.setDestination).toHaveBeenCalledWith(DEST);
    expect(generateRouteCandidates).not.toHaveBeenCalled();
    expect(travelMgmt.commitRoute).not.toHaveBeenCalled();
  });

  it('visitor origin: named refusal toast + one advisory audit row, nothing committed', async () => {
    const { result, travelMgmt, addEntry, showMapToast } = setup({ isLocalhost: false });
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(showMapToast).toHaveBeenCalledWith(ROUTE_CHOICE_VISITOR_REFUSAL, 4000);
    expect(travelMgmt.setDestination).not.toHaveBeenCalled();
    expect(travelMgmt.commitRoute).not.toHaveBeenCalled();
    expect(generateRouteCandidates).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
    const row = addEntry.mock.calls[0][0];
    expect(row.type).toBe('travel');
    expect(row.action).toBe('route_refused');
    expect(row.refusal).toBe('gm-only');
    expect(row.message).toMatch(/visitor origin/i);
  });

  it('GM + zero candidates: falls back to the plain destination commit (the feature declines the board)', async () => {
    const { result, travelMgmt } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(travelMgmt.setDestination).toHaveBeenCalledWith(DEST);
    expect(travelMgmt.commitRoute).not.toHaveBeenCalled();
  });

  it('GM + one candidate: auto-commits it — the live board inputs ride the generator, route identity attached', async () => {
    const only = makeCandidate('direct');
    generateRouteCandidates.mockReturnValue([only]);
    const { result, travelMgmt, addEntry } = setup({ tmOverrides: { travelPace: 'fast', horseback: true } });
    await act(async () => { await result.current.planRouteChoice(DEST); });
    // The seed inputs are the live board + party state — pace/horseback ride
    // through, and the warmed content pools feed the generator.
    expect(generateRouteCandidates).toHaveBeenCalledWith(expect.objectContaining({
      start: PARTY,
      end: DEST,
      hexCols: 30,
      hexRows: 30,
      boardId: 'test-map',
      pace: 'fast',
      horseback: true,
      terrain: {},
      pois: [],
      archetypes: [{ id: 'arch' }],
      knowledgePool: [{ id: 'hook' }],
    }));
    expect(travelMgmt.commitRoute).toHaveBeenCalledWith(only);
    expect(travelMgmt.setDestination).not.toHaveBeenCalled();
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
    expect(travelMgmt.setDestination).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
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

  it('a refused commit (travelMgmt returns false) leaves the picker open and logs nothing', async () => {
    const candidates = [makeCandidate('direct'), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    const { result, travelMgmt, addEntry } = setup({
      tmOverrides: { commitRoute: vi.fn(() => false) },
    });
    await act(async () => { await result.current.planRouteChoice(DEST); });
    act(() => { result.current.commitRoute(candidates[0]); });
    expect(travelMgmt.commitRoute).toHaveBeenCalledWith(candidates[0]);
    expect(result.current.routeCandidates).toHaveLength(2);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('the picker dies with the trip (travel inactive clears the candidates)', async () => {
    const candidates = [makeCandidate('direct'), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    const { result, travelMgmt, rerender } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });
    expect(result.current.routeCandidates).toHaveLength(2);

    // Cancel/end-travel flips travelMgmt.isTravelActive (the panel unmounts
    // with the trip anyway); the rerender drives the hook's clear effect.
    travelMgmt.isTravelActive = false;
    rerender();
    expect(result.current.routeCandidates).toEqual([]);
  });
});

describe('knowledge rolls', () => {
  it.each([
    { ability: 'History', roll: 15, dc: 13, success: true },
    { ability: 'Arcana', roll: 4, dc: 16, success: false },
  ])('pre-commit: stamps the $ability hook honestly and logs the group check ($success)', async ({ ability, roll, dc, success }) => {
    rollD20.mockReturnValue(roll);
    const candidates = [
      makeCandidate('direct', {
        knowledge: [{ id: 'k1', ability, dc, revelation: 'Lore.', roll: null, success: null }],
      }),
      makeCandidate('wary'),
    ];
    generateRouteCandidates.mockReturnValue(candidates);
    const { result, addEntry } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });

    act(() => { result.current.rollCandidateKnowledge('direct', 0); });
    const stamped = result.current.routeCandidates.find(c => c.id === 'direct').knowledge[0];
    expect(stamped.roll).toBe(roll);
    expect(stamped.success).toBe(success);
    // The untouched candidate keeps its hook unrolled.
    expect(result.current.routeCandidates.find(c => c.id === 'wary').knowledge[0].roll).toBeNull();
    const row = addEntry.mock.calls.find(([entry]) => entry.action === 'knowledge_check');
    expect(row[0].ability).toBe(ability);
    expect(row[0].dc).toBe(dc);
    expect(row[0].roll).toBe(roll);
    expect(row[0].success).toBe(success);
    expect(row[0].routeName).toBe('Route direct');
    expect(row[0].message).toContain(success ? 'success' : 'failure');
  });

  it('one roll per hook: a second press on a rolled hook changes nothing', async () => {
    const candidates = [makeCandidate('direct'), makeCandidate('wary')];
    generateRouteCandidates.mockReturnValue(candidates);
    // First roll lands 15 (a success on DC 13); any re-roll would land 7
    // (a failure) — the stamped hook must not move.
    rollD20.mockReturnValueOnce(15).mockReturnValue(7);
    const { result, addEntry } = setup();
    await act(async () => { await result.current.planRouteChoice(DEST); });

    act(() => { result.current.rollCandidateKnowledge('direct', 0); });
    const callsAfterFirst = addEntry.mock.calls.length;
    act(() => { result.current.rollCandidateKnowledge('direct', 0); });
    expect(addEntry.mock.calls.length).toBe(callsAfterFirst);
    const stamped = result.current.routeCandidates.find(c => c.id === 'direct').knowledge[0];
    expect(stamped.roll).toBe(15);
    expect(stamped.success).toBe(true);
  });

  it('post-commit: rolls through the synced key and logs the group check', async () => {
    const hook = { id: 'k1', ability: 'Survival', dc: 12, revelation: 'Lore.', roll: null, success: null };
    const travelRoute = {
      id: 'direct', name: 'Route direct', archetype: { id: 'wilderness' }, danger: 2,
      knowledge: [hook], journeyChallenge: null,
    };
    const rolled = { hook, roll: 9, success: false };
    const { result, travelMgmt, addEntry } = setup({
      tmOverrides: { travelRoute, rollRouteKnowledge: vi.fn(() => rolled) },
    });

    act(() => { result.current.rollCommittedKnowledge(0); });
    expect(travelMgmt.rollRouteKnowledge).toHaveBeenCalledWith(0);
    const row = addEntry.mock.calls[0][0];
    expect(row.action).toBe('knowledge_check');
    expect(row.roll).toBe(9);
    expect(row.success).toBe(false);
    expect(row.routeName).toBe('Route direct');
  });

  it('post-commit with nothing to roll (travelMgmt declines) logs nothing', async () => {
    const { result, addEntry } = setup(); // rollRouteKnowledge → null
    act(() => { result.current.rollCommittedKnowledge(0); });
    expect(addEntry).not.toHaveBeenCalled();
  });
});

describe('mount warm-up', () => {
  it('preloads both content pools so the first click pays no fetch', async () => {
    const { loadTravelRouteArchetypes, loadTravelRouteKnowledge } = await import('../../../services/ui/dataLoader.js');
    setup();
    await waitFor(() => {
      expect(loadTravelRouteArchetypes).toHaveBeenCalled();
      expect(loadTravelRouteKnowledge).toHaveBeenCalled();
    });
  });
});