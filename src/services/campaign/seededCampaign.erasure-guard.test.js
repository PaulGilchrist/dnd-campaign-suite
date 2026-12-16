// @maintained-by-ai 2026-11-12
// ─── Lane: seed-lane PUT body vs the server map-PUT guards ──────────────────
// bug-erase-guard-breaks-seeded-campaign-create: `persistDungeonMap()` POSTs a
// full indoor doc (type/gridSize/walls/placedItems all armed on disk) then
// PUTs the RAW generateDungeon()/carveArena() output — which has no `type` —
// so the generalized whole-map erasure guard (shipped 625db8fae) 400'd every
// seeded dungeon: arena/starter quick-create half-seeded and Regenerate
// adventure died. The fix stamps `type: 'indoor'` on the PUT body; these pins
// run the REAL seed lanes and assert every map-doc PUT body passes BOTH
// server guards (erasure + players-clobber) against the document the create
// route stores, and pin the regression itself (raw generator output alone
// still trips the guard — the fix must live client-side).
// Cat-1 (fixpass#52 discovery 2026-12-14, fixed 2026-12-15): the SAME class
// on the starter lane's outdoor hex PUT — the create route stamps `hexCols`
// (square law) and the guard set gained it 2026-12-08 (d271f4cd3), but the
// hand-built PUT body omitted it. The old `createdOutdoorDoc` fixture stored
// NO hexCols, so the guard's stored-doc-has-key test never fired here and the
// defect hid behind a stale fixture; the fixture now mirrors the real
// buildOutdoorMapData stamps and the starter pin asserts the body carries
// hexCols back. PP4 follow-on (2026-12-15): the SAME body on the same PUT
// also omitted miPerHex — then UNGUARDED, so the REPLACE 200'd and silently
// flattened the stored scale stamp; the body now carries DEFAULT_MI_PER_HEX
// back and the outdoor guard set names the omission.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { createSeededCampaign, regenerateAdventure } from './seededCampaign.js';
import * as mapsService from '../maps/mapsService.js';
import { generateDungeon } from '../maps/dungeonGenerator.js';
import { wholeMapErasureError, erasesStoredPlayers } from '../../../server/routes/maps.js';
import { hexColsForSquare, DEFAULT_MI_PER_HEX } from '../../config/outdoorConfig.js';
import { loadStarterSeed } from './starterSeedService.js';
import { loadQuests } from './questsService.js';
import { loadSettlement } from './settlementsService.js';

// Mock set mirrors seededCampaign.test.js (spied collaborators so the lanes
// run end-to-end without a server).
vi.mock('../maps/mapsService.js', () => ({
  toKebabCase: (n) => n.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
  createMap: vi.fn(async () => ({ name: 'm', fileName: 'm.json', slug: 'm' })),
  saveMapData: vi.fn(async () => ({ message: 'ok' })),
  loadMapData: vi.fn(async () => ({ name: 'wilds', type: 'outdoor', pois: [] })),
  activateMap: vi.fn(async () => ({ message: 'ok' })),
  deleteMap: vi.fn(async () => ({ message: 'ok' })),
}));

vi.mock('../encounters/encountersService.js', () => ({
  saveEncounter: vi.fn(async () => ({ message: 'ok' })),
  updateEncounter: vi.fn(async () => ({ message: 'ok' })),
}));

vi.mock('./settlementGenerator.js', () => ({
  generateSettlement: vi.fn(async () => ({
    name: 'Thornhollow',
    size: 'village',
    description: 'A quiet village.',
  })),
}));

vi.mock('./settlementsService.js', () => ({
  saveSettlement: vi.fn(async () => ({})),
  loadSettlement: vi.fn(async () => null),
}));
vi.mock('./questsService.js', () => ({
  saveQuests: vi.fn(async () => {}),
  loadQuests: vi.fn(async () => []),
}));
vi.mock('./starterSeedService.js', () => ({
  loadStarterSeed: vi.fn(async () => null),
  saveStarterSeed: vi.fn(async () => ({})),
}));
vi.mock('../ui/dataLoader.js', () => ({
  loadMonsters: vi.fn(async () => [
    { name: 'Goblin', index: 'goblin', armor_class: 15, hit_points: 7, speed: { walk: '30 ft.' }, ability_score_modifiers: { dex: 2 } },
    { name: 'Kobold', index: 'kobold', armor_class: 12, hit_points: 5, speed: { walk: '30 ft.' }, ability_score_modifiers: { dex: 2 } },
    { name: 'Skeleton', index: 'skeleton', armor_class: 14, hit_points: 13, speed: { walk: '30 ft.' }, initiative: 3 },
    { name: 'Zombie', index: 'zombie', armor_class: 8, hit_points: 15, speed: { walk: '20 ft.' }, initiative: -2 },
    { name: 'Wolf', index: 'wolf', armor_class: 12, hit_points: 11, speed: { walk: '40 ft.' }, initiative: 2 },
    { name: 'Bandit', index: 'bandit', armor_class: 12, hit_points: 11, speed: { walk: '30 ft.' }, initiative: 1 },
    { name: 'Orc', index: 'orc', armor_class: 13, hit_points: 15, speed: { walk: '30 ft.' }, ability_score_modifiers: { dex: 1 } },
    { name: 'Hobgoblin', index: 'hobgoblin', armor_class: 18, hit_points: 11, speed: { walk: '30 ft.' }, ability_score_modifiers: { dex: 1 } },
    { name: 'Bugbear', index: 'bugbear', armor_class: 16, hit_points: 27, speed: { walk: '30 ft.' }, ability_score_modifiers: { dex: 2 } },
    { name: 'Giant Spider', index: 'giant-spider', armor_class: 14, hit_points: 26, speed: { walk: '30 ft.' }, initiative: 3 },
  ]),
}));

const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ message: 'created' }) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ message: 'created' }) }));
  mapsService.createMap.mockResolvedValue({ name: 'm', fileName: 'm.json', slug: 'm' });
  mapsService.saveMapData.mockResolvedValue({ message: 'ok' });
  mapsService.loadMapData.mockResolvedValue({ name: 'wilds', type: 'outdoor', pois: [] });
});

// The document POST /maps stores for the seed lane's create body (mirrors the
// server buildIndoorMapData / buildOutdoorMapData whitelists — every guarded
// key present, players as an array).
const createdIndoorDoc = (mapName, gridSize) => ({
  displayName: mapName,
  name: mapName,
  type: 'indoor',
  gridSize,
  walls: [],
  placedItems: [],
  paintCells: [],
  items: [],
  players: [],
  fog: [],
  terrain: {},
  pois: [],
});
const createdOutdoorDoc = (mapName, gridSize) => ({
  displayName: mapName,
  name: mapName,
  type: 'outdoor',
  gridSize,
  // buildOutdoorMapData stamps BOTH unconditionally on every outdoor create:
  // hexCols through the square law when the create body omits it (the seed
  // lane's create body does — Cat-1: the fixture stored no hexCols, so the
  // guard's stored-doc-has-key test never fired and the body's omission hid),
  // and miPerHex at the default scale — a guarded member since the PP4
  // follow-on (2026-12-15): before it, a body omitting the scale 200'd and
  // the REPLACE silently flattened the stamp the legend renders.
  hexCols: hexColsForSquare(gridSize),
  miPerHex: DEFAULT_MI_PER_HEX,
  terrain: {},
  pois: [],
  partyPosition: { col: 0, row: 0 },
});

// Assert one PUT body passes BOTH server guards against its stored doc.
// `kind` is the doc-kind enum the erasure guard selects its set by
// ('indoor' | 'outdoor' | 'settlement' — settlement-maps plan §3.4).
function expectGuardsPass(storedDoc, body, kind) {
  expect(wholeMapErasureError(storedDoc, body, kind)).toBeNull();
  expect(erasesStoredPlayers(storedDoc, body)).toBe(false);
}

describe('seed dungeon PUT vs the whole-map erasure guard', () => {
  it('pins the regression: raw generator output alone trips the guard', () => {
    const raw = generateDungeon({ gridSize: 24, density: 0.55, seed: 3 });
    // The generator really does omit `type` — the client merge is the fix.
    expect(raw.type).toBeUndefined();
    const message = wholeMapErasureError(createdIndoorDoc('raw', raw.gridSize), raw, 'indoor');
    expect(message).toMatch(/^Map save rejected: a whole-map save must include the /);
    expect(message).toContain('"type"');
  });

  it('pins the Cat-1 regression: an outdoor body without hexCols trips the guard against the real stored doc', () => {
    // The seed lane's create body omits hexCols, so buildOutdoorMapData stamps
    // the square-law value (gridSize 12 → 10 cols); a follow-up whole-doc PUT
    // that drops it 400s — the body must carry it back (fixpass#52 2026-12-14).
    const stored = createdOutdoorDoc('wilds', 12);
    expect(stored.hexCols).toBe(10);
    const bodyWithoutHexCols = { type: 'outdoor', gridSize: 12, terrain: {}, pois: [] };
    const message = wholeMapErasureError(stored, bodyWithoutHexCols, 'outdoor');
    expect(message).toMatch(/^Map save rejected: a whole-map save must include the /);
    expect(message).toContain('"hexCols"');
  });

  it('pins the PP4 regression: an outdoor body without miPerHex trips the guard against the real stored doc', () => {
    // The create leg stamps DEFAULT_MI_PER_HEX on the stored doc and the guard
    // set now names it — a follow-up whole-doc PUT that drops the scale 400s
    // instead of 200-ing into a REPLACE that flattens the legend's stamp
    // (PP4 follow-on, 2026-12-15; the body must carry the stamp back).
    const stored = createdOutdoorDoc('wilds', 12);
    expect(stored.miPerHex).toBe(DEFAULT_MI_PER_HEX);
    const bodyWithoutMiPerHex = { type: 'outdoor', gridSize: 12, hexCols: 10, terrain: {}, pois: [] };
    const message = wholeMapErasureError(stored, bodyWithoutMiPerHex, 'outdoor');
    expect(message).toMatch(/^Map save rejected: a whole-map save must include the /);
    expect(message).toContain('"miPerHex"');
    expect(message).toContain('how many miles one hex spans');
  });

  it('arena preset: both carved-hall PUT bodies pass the guards', async () => {
    await createSeededCampaign('arena', { name: 'qa-arena', seed: 3 });
    expect(mapsService.saveMapData).toHaveBeenCalledTimes(2);
    for (const [, mapName, body] of mapsService.saveMapData.mock.calls) {
      expect(body.type).toBe('indoor');
      expect(body.walls.length).toBeGreaterThan(0); // carved walls ride the same PUT
      expectGuardsPass(createdIndoorDoc(mapName, body.gridSize), body, 'indoor');
    }
  });

  it('starter preset: dungeon AND hex PUT bodies pass their per-type guards', async () => {
    await createSeededCampaign('starter', { name: 'qa-starter', seed: 5 });
    const dungeonPut = mapsService.saveMapData.mock.calls.find(([, , b]) => b.type === 'indoor');
    const hexPut = mapsService.saveMapData.mock.calls.find(([, , b]) => b.type === 'outdoor');
    expect(dungeonPut).toBeTruthy();
    expect(hexPut).toBeTruthy();
    // Exact PUT-body shape pin (Cat-1): the hex body carries the SAME square-
    // law hexCols the create lane stamped on the stored doc (gridSize 12 →
    // 10) — omitting it 400'd the whole-doc REPLACE against the erasure guard.
    expect(hexPut[2].hexCols).toBe(hexColsForSquare(hexPut[2].gridSize));
    expect(hexPut[2].hexCols).toBe(10);
    // Exact PUT-body shape pin (PP4): the hex body carries the SAME scale
    // stamp the create leg stored (DEFAULT_MI_PER_HEX, literally 6) — the
    // create builder stamps it unconditionally, so the REPLACE body must echo
    // it back or the stored stamp the legend renders is flattened.
    expect(hexPut[2].miPerHex).toBe(DEFAULT_MI_PER_HEX);
    expect(hexPut[2].miPerHex).toBe(6);
    expectGuardsPass(createdIndoorDoc(dungeonPut[1], dungeonPut[2].gridSize), dungeonPut[2], 'indoor');
    expectGuardsPass(createdOutdoorDoc(hexPut[1], hexPut[2].gridSize), hexPut[2], 'outdoor');
  });

  it('regenerateAdventure: the fresh dungeon PUT body passes the guard', async () => {
    loadStarterSeed.mockResolvedValue({
      version: 1,
      seed: 99,
      layer: 1,
      createdAt: 1,
      regeneratedAt: null,
      entities: {
        settlement: 'Thornhollow',
        hexMap: { name: 'Thornhollow Countryside', slug: 'thornhollow-countryside' },
        dungeonMap: { name: 'Old Keep', slug: 'old-keep' },
        dungeonTitle: 'Old Keep',
        quests: ['Starter — Into the Ruins'],
        encounters: ['Dungeon Wave 1', 'Dungeon Wave 2', 'Dungeon Wave 3'],
      },
    });
    loadQuests.mockResolvedValue([]);
    loadSettlement.mockResolvedValue(null);
    const result = await regenerateAdventure('qa-starter');
    const dungeonPut = mapsService.saveMapData.mock.calls.find(([, , b]) => b.type === 'indoor');
    expect(dungeonPut).toBeTruthy();
    expect(dungeonPut[1]).toBe(result.dungeonTitle);
    expectGuardsPass(createdIndoorDoc(dungeonPut[1], dungeonPut[2].gridSize), dungeonPut[2], 'indoor');
  });
});
