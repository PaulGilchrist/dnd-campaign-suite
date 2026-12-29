// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:22:41
import { isWithinRange } from './rangeCheck.js';
import * as mapsService from '../../maps/mapsService.js';

vi.mock('../../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => {
  const state = { activeMapName: 'test-map', campaignName: 'test-campaign' };
  return {
    getRuntimeValue: vi.fn((key, prop) => {
      if (key === '__map__' && prop === 'activeMapName') return state.activeMapName;
      if (key === '__campaign__' && prop === 'campaignName') return state.campaignName;
      return null;
    }),
    setRuntimeMockState: (patch) => Object.assign(state, patch),
    getStore: vi.fn(() => ({ keys: () => [] })),
  };
});

const { setRuntimeMockState } = await import('../../../hooks/runtime/useRuntimeState.js');

const mapWith = (players = [], placedItems = []) => ({ players, placedItems });

// THEATER-OF-THE-MIND RULE GUARD (owner ruling 2026-12-29): "unplaced creature
// should be in range." Maps are OPTIONAL — the app must be usable with maps as
// much or as little as the group decides — so isWithinRange is FAIL-OPEN
// whenever distance cannot be measured. This file pins the FULL rule as one
// table so a future lane re-introducing a fail-closed range rejection (e.g.
// `if (!hasPosition(...)) return false`) trips it:
//   (a) no active map                        → true
//   (b) inRangeDistance null                 → true
//   (c) map with no positioned tokens        → true
//   (d) unplaced source (missing / unplaced) → true
//   (e) unplaced target (missing / unplaced) → true
//   (f) both placed, distance > range        → FALSE (the ONE legitimate out-of-range)
//   (g) both placed, distance <= range       → true
describe('rangeCheck — theater-of-the-mind rule (owner ruling 2026-12-29)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setRuntimeMockState({ activeMapName: 'test-map', campaignName: 'test-campaign' });
  });

  it('(a) no active map → in range (maps are optional — Theater of the Mind)', async () => {
    setRuntimeMockState({ activeMapName: null });
    expect(await isWithinRange('Alice', 'Bob', 5)).toBe(true);
    expect(mapsService.loadMapData).not.toHaveBeenCalled();
  });

  it('(b) null range → in range before the map is even loaded', async () => {
    mapsService.loadMapData.mockResolvedValue(mapWith(
      [{ name: 'Alice', gridX: 1, gridY: 1 }],
      [{ name: 'Bob', gridX: 20, gridY: 20 }],
    ));
    expect(await isWithinRange('Alice', 'Bob', null)).toBe(true);
    expect(mapsService.loadMapData).not.toHaveBeenCalled();
  });

  it.each([
    ['(c) map has only unplaced tokens (gridless face)', mapWith([{ name: 'Alice' }, { name: 'Bob' }])],
    ['(c) map has no tokens at all', mapWith()],
  ])('%s → in range (distance cannot be measured)', async (_label, data) => {
    mapsService.loadMapData.mockResolvedValue(data);
    expect(await isWithinRange('Alice', 'Bob', 30)).toBe(true);
  });

  it.each([
    ['(d) source missing from a positioned map', mapWith([], [{ name: 'Bob', gridX: 1, gridY: 1 }])],
    ['(d) source present but unplaced', mapWith([{ name: 'Alice' }], [{ name: 'Bob', gridX: 1, gridY: 1 }])],
    ['(e) target missing from a positioned map', mapWith([{ name: 'Alice', gridX: 1, gridY: 1 }], [])],
    ['(e) target present but unplaced', mapWith([{ name: 'Alice', gridX: 1, gridY: 1 }], [{ name: 'Bob' }])],
  ])('%s → in range ("unplaced creature should be in range")', async (_label, data) => {
    mapsService.loadMapData.mockResolvedValue(data);
    expect(await isWithinRange('Alice', 'Bob', 30)).toBe(true);
  });

  // Grid cells are 5 ft, Euclidean via getDistanceFeet — boundary rows falsify
  // off-by-one mutants in both directions alongside the rule rows above.
  it.each([
    ['(f) placed 35 ft apart vs 30 ft range → OUT of range', 1, 1, 1, 8, 30, false],
    ['(f) placed diagonally ≈7.1 ft apart vs 5 ft range → OUT of range', 6, 9, 7, 10, 5, false],
    ['(g) placed 30 ft apart vs 30 ft range (exact boundary) → in range', 1, 1, 1, 7, 30, true],
    ['(g) placed adjacent 5 ft vs 5 ft range (exact boundary) → in range', 6, 10, 7, 10, 5, true],
  ])('%s', async (_label, sx, sy, tx, ty, rangeFt, expected) => {
    mapsService.loadMapData.mockResolvedValue(mapWith(
      [{ name: 'Alice', gridX: sx, gridY: sy }],
      [{ name: 'Bob', gridX: tx, gridY: ty }],
    ));
    expect(await isWithinRange('Alice', 'Bob', rangeFt)).toBe(expected);
  });
});
