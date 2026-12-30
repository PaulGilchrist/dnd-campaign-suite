// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:37:19
// Quick mob spawn service (roadmap Item 4). The heart of the acceptance is
// REUSE: quickSpawnMonster runs the REAL encounterToInitiative join lane
// (only its network/dice/log boundaries are mocked — same harness shape as
// encounterToInitiative.test.js), proving the "+ Monster" picker's cards get
// the exact join-lane bytes: quantity expansion, numbering continuation, real
// HP/AC/save stats, initiative roll + sort and the turn-pointer re-anchor.
// Division of labor with the join-lane suite (do NOT re-pin their laws here):
// the joined-row shape, per-instance roll rows and the no-per-row-POST law
// live in encounterToInitiative.joined-row-ack-window.test.js (which drives
// this same service); the failed-write throw in join-write-failure.test.js;
// the quick-spawn seam shape — started rides the companion just before joined
// — in joined-row-ack-window (order + the producer's joined bytes) +
// encounter-seam.test.js (started-row bytes, foe-free/new-board opener); the
// plain-row renumber law in encounterToInitiative.series-renumber.test.js,
// which delegates the empty-board qty fan-out, the qty>1 series continuation
// and the pointer re-anchor to this file. This file pins only what
// quickSpawnMonster ITSELF adds: the npcs.json wire census (the ONLY keys
// written are combatSummary + activeCreatureName — no NPC row is ever
// created) and the opt-in stamp lane. The 2026-11-20 CCC opt-in leg pins the
// map-token stamp law: OFF = zero map traffic and zero pre-reads; ON = one
// full-doc PUT on the GM map lane whose token names EXACTLY equal the board
// names the join mints (suffix + renumber follow), a truncated batch placed
// with its shortfall logged loudly, and the skips — silent with no active
// map, loud with an outdoor map / board race / failed PUT.
// 2026-12-25 trim: the seam-opener-link test removed as sibling-owned (every
// facet it asserted — started→joined order, the producer's disclosure bytes,
// the foe-free opener — is pinned by the ack-window + encounter-seam suites
// through this same producer and lane); added the one previously unpinned
// reachable stamp branch: the partial-saturation shortfall.
// 2026-12-29 item-qty-gate family (owner ruling RUN8 triage A1): the
// invalid-qty refusal belt is pinned at the bottom — the picker's CTA gate +
// handleQuickSpawnMonster's guard are the upstream faces; this service guard
// is the LAST belt before the join lane, and a refusal must produce zero
// traffic (the guard runs before any read, join or write).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports (mirrors encounterToInitiative.test.js) ──────────

vi.mock('../dice/diceRoller.js', () => ({ rollD20: vi.fn() }));

vi.mock('../ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));

vi.mock('../ui/utils.js', () => ({ default: { getName: vi.fn((n) => n || 'Unknown') } }));

vi.mock('../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
  stampAuditText: vi.fn((entry) => entry),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  deleteRuntimeKey: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
  getRuntimeKeysByPrefix: vi.fn(() => []),
}));

vi.mock('./combatData.js', () => ({
  loadCombatSummary: vi.fn(() => null),
  setCombatSummaryCache: vi.fn(),
  setCombatSummaryCacheIfCurrent: vi.fn(() => true),
}));

vi.mock('../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
  saveMapData: vi.fn(),
}));

// ── Imports ───────────────────────────────────────────────────────────────

import { quickSpawnMonster } from './quickMonsterSpawn.js';
import { rollD20 } from '../dice/diceRoller.js';
import storage from '../ui/storage.js';
import { loadCombatSummary } from './combatData.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import * as mapsService from '../maps/mapsService.js';

const GOBLIN = {
  index: 'goblin', name: 'Goblin', type: 'humanoid', size: 'Small',
  challenge_rating: 0.25, xp: 50, environments: ['forest'],
  hit_points: 7, armor_class: 15, initiative_details: '+2',
  saving_throws: { dex: { modifier: 3 } },
};

beforeEach(() => {
  vi.clearAllMocks();
  // clearAllMocks keeps IMPLEMENTATIONS — reset the stamp-lane mocks so an
  // ON-test's active-map/loader stubs never leak into the next test.
  getRuntimeValue.mockReset().mockReturnValue(null);
  mapsService.loadMapData.mockReset();
  mapsService.saveMapData.mockReset();
  rollD20.mockReturnValue(10);
  loadCombatSummary.mockResolvedValue(null);
  // Legacy success semantics (undefined === acked), same as the sibling lane.
  storage.set.mockResolvedValue(undefined);
});

const boardRows = () =>
  storage.set.mock.calls.filter(([key]) => key === 'combatSummary').at(-1)[1].creatures;

describe('quickSpawnMonster — spawn through the shared encounter-join lane', () => {
  it('spawns 3 numbered cards with REAL bestiary stats, sorted by initiative', async () => {
    rollD20.mockReturnValueOnce(4).mockReturnValueOnce(18).mockReturnValueOnce(11);

    const summary = await quickSpawnMonster(GOBLIN, 3, [], 'test-campaign');

    // The accepted board is the returned summary, sorted high→low.
    expect(summary.creatures.map(c => c.name)).toEqual(['Goblin 2', 'Goblin 3', 'Goblin 1']);
    const goblins = boardRows();
    expect(goblins.map(c => c.name)).toEqual(['Goblin 2', 'Goblin 3', 'Goblin 1']);
    expect(goblins.map(c => c.initiative)).toEqual(['20', '13', '6']); // roll + authored +2, string bytes
    // Real stat bytes (join-lane contract, not +NPC placeholders):
    for (const row of goblins) {
      expect(row).toMatchObject({
        type: 'npc', monsterType: 'humanoid', size: 'Small', ac: 15,
        maxHp: 7, currentHp: 7, monsterIndex: 'goblin', targetName: null,
      });
      expect(row.saveBonuses).toEqual({ str: 0, dex: 3, con: 0, int: 0, wis: 0, cha: 0 });
    }
    // Turn pointer re-anchors to the top row (join-lane law).
    expect(storage.set).toHaveBeenCalledWith('activeCreatureName', 'Goblin 2', 'test-campaign');
  });

  it('continues an existing series: Goblin 1/2 on the board → joined rows are Goblin 3/4', async () => {
    loadCombatSummary.mockResolvedValue({ round: 2, creatures: [
      { name: 'Alice', type: 'player', initiative: '15', targetName: null },
      { name: 'Goblin 1', type: 'npc', initiative: '12', currentHp: 7, maxHp: 7 },
      { name: 'Goblin 2', type: 'npc', initiative: '9', currentHp: 7, maxHp: 7 },
    ] });

    await quickSpawnMonster(GOBLIN, 2, [{ name: 'Alice' }], 'test-campaign');

    const names = boardRows().map(c => c.name);
    expect(names).toContain('Goblin 3');
    expect(names).toContain('Goblin 4');
    expect(names.filter(n => /^Goblin/.test(n)).sort())
      .toEqual(['Goblin 1', 'Goblin 2', 'Goblin 3', 'Goblin 4']);
  });

  it('writes ZERO NPC rows — only combatSummary + activeCreatureName hit the store', async () => {
    await quickSpawnMonster(GOBLIN, 3, [], 'test-campaign');

    const keys = storage.set.mock.calls.map(([key]) => key);
    expect([...new Set(keys)].sort()).toEqual(['activeCreatureName', 'combatSummary']);
  });
});

// ── Opt-in map-token stamp (2026-11-20 CCC backlog) ────────────────────────

const indoorDoc = (over = {}) => ({
  name: 'qa-sandbox',
  displayName: 'QA Sandbox',
  type: 'indoor',
  gridSize: 20,
  walls: [],
  players: [{ id: 'alice', name: 'Alice', gridX: 3, gridY: 4 }],
  placedItems: [],
  ...over,
});

const putBody = () => mapsService.saveMapData.mock.calls.at(-1)[2];

// The stamp lane's only runtime-store read: the active map's name.
const mockActiveMap = (name) => getRuntimeValue.mockImplementation(
  (entity, key) => (entity === '__map__' && key === 'activeMapName') ? name : null);

describe('quickSpawnMonster — opt-in map-token stamp', () => {
  let errorSpy;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('OFF/default performs byte-identical historical traffic: the join\'s own strict read only, ZERO map requests', async () => {
    // The legacy 4-arg call shape (no options) — Boolean(undefined) is the
    // same OFF branch the component's normalized { placeToken: false } rides.
    const off = await quickSpawnMonster(GOBLIN, 2, [], 'test-campaign');

    expect(off.creatures.map(c => c.name).sort()).toEqual(['Goblin 1', 'Goblin 2']);
    expect(loadCombatSummary).toHaveBeenCalledTimes(1); // no stamp pre-read
    expect(mapsService.loadMapData).not.toHaveBeenCalled();
    expect(mapsService.saveMapData).not.toHaveBeenCalled();
  });

  it('ON + active indoor map: ONE full-doc PUT adds fixture-shaped tokens named EXACTLY after the board (suffix law)', async () => {
    mockActiveMap('qa-sandbox');
    mapsService.loadMapData.mockResolvedValue(indoorDoc());
    mapsService.saveMapData.mockResolvedValue({ ok: true });

    await quickSpawnMonster(GOBLIN, 2, [], 'test-campaign', { placeToken: true });

    expect(mapsService.loadMapData).toHaveBeenCalledWith('test-campaign', 'qa-sandbox');
    expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
    expect(mapsService.saveMapData.mock.calls[0][1]).toBe('qa-sandbox');
    const body = putBody();
    // Whole-doc write keeps every existing field (players guard, editor contract).
    expect(body.players).toEqual(indoorDoc().players);
    expect(body.type).toBe('indoor');
    expect(body.gridSize).toBe(20);
    expect(body.placedItems).toEqual([
      { id: 'quick-spawn-goblin-1-5-4', type: 'npc', name: 'Goblin 1', gridX: 5, gridY: 4, visible: true },
      { id: 'quick-spawn-goblin-2-4-3', type: 'npc', name: 'Goblin 2', gridX: 4, gridY: 3, visible: true },
    ]);
  });

  it('ON + second spawn renumbers the plain row AND follows its token: Goblin→Goblin 1 keeps measuring, Goblin 2 gets a fresh token', async () => {
    loadCombatSummary.mockResolvedValue({ round: 1, creatures: [
      { name: 'Goblin', type: 'npc', initiative: '5' },
    ] });
    mockActiveMap('qa-sandbox');
    mapsService.loadMapData.mockResolvedValue(indoorDoc({ placedItems: [
      { id: 'quick-spawn-goblin-5-4', type: 'npc', name: 'Goblin', gridX: 5, gridY: 4, visible: true },
    ] }));
    mapsService.saveMapData.mockResolvedValue({ ok: true });

    const summary = await quickSpawnMonster(GOBLIN, 1, [], 'test-campaign', { placeToken: true });

    expect(summary.creatures.map(c => c.name).sort()).toEqual(['Goblin 1', 'Goblin 2']);
    const rows = putBody().placedItems;
    // Renamed in place (same cell/id) + one new row for the spawned instance.
    expect(rows.find(r => r.id === 'quick-spawn-goblin-5-4').name).toBe('Goblin 1');
    const fresh = rows.filter(r => r.name === 'Goblin 2');
    expect(fresh).toHaveLength(1);
    expect(fresh[0]).toMatchObject({ type: 'npc', visible: true });
  });

  it('ON with NO active map: zero map requests (and the join is untouched)', async () => {
    const summary = await quickSpawnMonster(GOBLIN, 1, [], 'test-campaign', { placeToken: true });

    expect(summary.creatures.map(c => c.name)).toEqual(['Goblin']);
    expect(mapsService.loadMapData).not.toHaveBeenCalled();
    expect(mapsService.saveMapData).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('ON with an OUTDOOR active map logs the skip loudly and writes nothing', async () => {
    mockActiveMap('hex-board');
    mapsService.loadMapData.mockResolvedValue({ name: 'hex-board', type: 'outdoor', gridSize: 20 });

    await quickSpawnMonster(GOBLIN, 1, [], 'test-campaign', { placeToken: true });

    expect(mapsService.saveMapData).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('indoor grid maps'));
  });

  it('ON with a saturated neighbourhood: the truncated batch is placed, the shortfall logged loudly (1 of 2), held items untouched', async () => {
    // 2×2 grid, party at (1,1): every cell but (0,0) is held — a 2-name batch
    // truncates to 1 and the caller must say so instead of stamping silently.
    mockActiveMap('qa-sandbox');
    mapsService.loadMapData.mockResolvedValue(indoorDoc({
      gridSize: 2,
      players: [{ id: 'alice', name: 'Alice', gridX: 1, gridY: 1 }],
      placedItems: [
        { id: 'held-1', type: 'npc', name: 'Orc', gridX: 0, gridY: 1, visible: true },
        { id: 'held-2', type: 'npc', name: 'Orc 1', gridX: 1, gridY: 0, visible: true },
      ],
    }));
    mapsService.saveMapData.mockResolvedValue({ ok: true });

    const summary = await quickSpawnMonster(GOBLIN, 2, [], 'test-campaign', { placeToken: true });

    expect(summary.creatures.map(c => c.name).sort()).toEqual(['Goblin 1', 'Goblin 2']);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('no free cell within scan range'));
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('1 of 2 token(s) not placed'));
    expect(mapsService.saveMapData).toHaveBeenCalledTimes(1);
    const rows = putBody().placedItems;
    // Only the FIRST name of the batch is placed; the held items survive the
    // whole-doc write (cell math itself is spawnTokenPlacement.test.js's).
    const placed = rows.filter(r => r.name.startsWith('Goblin'));
    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ name: 'Goblin 1', type: 'npc', visible: true });
    expect(rows.filter(r => r.name.startsWith('Orc'))).toHaveLength(2);
  });

  it('a failed map PUT never falsifies the committed board join', async () => {
    mockActiveMap('qa-sandbox');
    mapsService.loadMapData.mockResolvedValue(indoorDoc());
    mapsService.saveMapData.mockRejectedValue(new Error('403'));

    const summary = await quickSpawnMonster(GOBLIN, 1, [], 'test-campaign', { placeToken: true });

    expect(summary.creatures.map(c => c.name)).toEqual(['Goblin']);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('map token stamp failed'), expect.any(Error));
  });

  it('a board race between the pre-read and the join SKIPS the stamp with named copy (no wrong-named token)', async () => {
    loadCombatSummary
      .mockResolvedValueOnce(null) // pre-read: series looks brand new
      .mockResolvedValue({ round: 1, creatures: [{ name: 'Goblin', type: 'npc', initiative: '9' }] }); // another tab joined mid-flight
    mockActiveMap('qa-sandbox');

    const summary = await quickSpawnMonster(GOBLIN, 1, [], 'test-campaign', { placeToken: true });

    expect(summary.creatures.map(c => c.name).sort()).toEqual(['Goblin 1', 'Goblin 2']);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('reshaped the Goblin series'));
    expect(mapsService.loadMapData).not.toHaveBeenCalled();
    expect(mapsService.saveMapData).not.toHaveBeenCalled();
  });

  // The mirror law's player-name guard face — the one face of the join-lane
  // numbering law the stamp tests above never exercise: a PLAYER named Goblin
  // is never renamed (normalizeMonsterSeries skips player rows) but the draw
  // still avoids the collision, so the spawn mints 'Goblin 1' beside the
  // player. The mirror helper is module-private, so this pins the law through
  // the production surface: the token's very existence proves prediction and
  // join AGREED on the guarded name (a guard break on either side flips the
  // token name or trips the board-race skip above), and the summary pin proves
  // the player row itself survived un-renamed.
  it('ON + a PLAYER named Goblin: the player keeps its name, the spawn mints Goblin 1 and its token follows', async () => {
    loadCombatSummary.mockResolvedValue({ round: 1, creatures: [
      { name: 'Goblin', type: 'player', initiative: '15', targetName: null },
    ] });
    mockActiveMap('qa-sandbox');
    mapsService.loadMapData.mockResolvedValue(indoorDoc());
    mapsService.saveMapData.mockResolvedValue({ ok: true });

    const summary = await quickSpawnMonster(GOBLIN, 1, [], 'test-campaign', { placeToken: true });

    // Guard face 1: the plain-row probe skips players — the player is never renamed.
    expect(summary.creatures.map(c => c.name).sort()).toEqual(['Goblin', 'Goblin 1']);
    // Guard face 2: the draw avoids the player collision — and the token follows.
    const rows = putBody().placedItems;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: 'npc', name: 'Goblin 1', visible: true });
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

// ── Invalid-qty refusal belt (item-qty-gate family, 2026-12-29) ────────────
// The retired `Math.max(1, parseInt(qty, 10) || 1)` fabricated a 1 from
// blank/0/1.5/-3 and drove a real-statblock join. The belt refuses loudly
// with ZERO traffic — the guard runs before any read, join or write.
describe('quickSpawnMonster — invalid-qty refusal belt', () => {
  let errorSpy;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each(['0', '', '1.5', '-3', 'seven'])('qty %j refuses loudly with zero writes — the join lane is never reached', async (qty) => {
    await expect(quickSpawnMonster(GOBLIN, qty, [], 'test-campaign')).rejects.toThrow(/whole number ≥ 1/);

    expect(storage.set).not.toHaveBeenCalled();
    expect(loadCombatSummary).not.toHaveBeenCalled();
    expect(mapsService.loadMapData).not.toHaveBeenCalled();
    expect(mapsService.saveMapData).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('refusing spawn'));
  });

  it('undefined refuses loudly with zero writes', async () => {
    await expect(quickSpawnMonster(GOBLIN, undefined, [], 'test-campaign')).rejects.toThrow(/whole number ≥ 1/);

    expect(storage.set).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('refusing spawn'));
  });

  it('a valid whole qty still joins — the string draft rides as Number(qty)', async () => {
    const summary = await quickSpawnMonster(GOBLIN, '2', [], 'test-campaign');

    expect(summary.creatures.map(c => c.name).sort()).toEqual(['Goblin 1', 'Goblin 2']);
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
