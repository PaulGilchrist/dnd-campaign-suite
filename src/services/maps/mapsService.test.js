// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// mapsService.test.js — owner lane: maps CRUD transport (exact-fetch canon #1010).
// Every fetch pinned to method + URL + options/body BYTES (no objectContaining);
// responses consumed as the real server envelopes from server/routes/maps.js BY NAME
// (#977/#993 — shapes read from the route file, never transcribed from runtime data).
//
// This file is the ONLY place real mapsService transport bytes are pinned: every
// sibling consumer (App.*, components/map|hex-map|maps-manager/*, automation/*)
// vi.mocks this module. All 12 fetch lanes ride here — the 9 campaign-map lanes
// plus the world-atlas trio (loadWorldMaps/carveMap/refreshWorldMap) and the
// pagehide flush (saveMapDataKeepalive: keepalive:true bytes + fire-and-forget).
//
// Domain owners (maps domain map closed): walls → effectiveWalls.test.js (#1169),
// hex math → hexMapUtils.test.js (#1170), rays → lineOfSight.test.js (#1172),
// generators → dungeon/adjacent/hexTerrain generator tests, modal call tuples →
// Generate*/CarveWorldMapModal tests, empty-kebab/dotfile segment lanes and the
// collision resolve-not-throw → mapsService.empty-kebab.test.js.
//
// - Cache lane: loadMapData pins cache:'reload' (byte below) so name-keyed map
//   reads never serve a browser-cached doc; the server mirrors it with
//   Cache-Control: no-store (noStoreCampaignGets).
// - SSE: mapsService does not import EventSource/sseClient — N/A in this lane.
//   No timers in this service.
//
// 2026-12-11 audit trims: subsumed toKebabCase/formatMapName rows dropped (each
// dropped input rides a regex/branch another row already pins); createMap conflict
// table collapsed to its multi-word sanitize row (resolve-not-throw + '.json'
// composition also pinned in mapsService.empty-kebab.test.js); loadMaps slug test
// lost its object-identity pin (value assertions carry the behavior); the
// unparseable-body fallback became a 3-lane table (createMap/carveMap/
// refreshWorldMap each guard json parsing their own way).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { toKebabCase, formatMapName, loadMaps, createMap, loadWorldMaps, carveMap, refreshWorldMap, deleteMap, renameMap, activateMap, deactivateMap, saveMapData, saveMapDataKeepalive, loadMapData, updateMapDescription } from './mapsService.js';

const API = '/api/campaigns/testCampaign/maps';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

// Fixtures mirror server/routes/maps.js response shapes BY NAME (#977/#993).
const MAPS_LIST = { maps: [{ name: 'Dungeon', fileName: 'dungeon.json', slug: 'dungeon', type: 'indoor', isActive: true }] };
const MAP_DATA = { displayName: 'Dungeon', name: 'dungeon', type: 'indoor', gridSize: 20, walls: [], items: [], players: [], fog: [], zoom: 1, panX: 0, panY: 0 };
const http = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('mapsService', () => {
  beforeEach(() => {
    vi.spyOn(global, 'fetch'); // no default response: an unpinned fetch fails loudly, no real network
    vi.spyOn(console, 'error').mockImplementation(() => {}); // service catch-blocks log; keep suite output clean
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('toKebabCase', () => {
    it.each([
      ['UPPER CASE MAP', 'upper-case-map'], // lowercase + space→dash
      ['My Map.json', 'my-map'], // .json strip
      ['map   name', 'map-name'], // multi-space collapse (\s+)
      ['Map #1!', 'map-1'], // special-strip, digits/dash kept
      ['already-kebab', 'already-kebab'], // idempotent no-op
      ['!@#$%', ''], // all-special → empty (drives the mapSegment fallback)
    ])('%s → %s', (input, output) => {
      expect(toKebabCase(input)).toBe(output);
    });
  });

  describe('formatMapName', () => {
    it.each([
      ['dungeon-map', 'Dungeon Map'], // split/capitalize/join
      ['dungeon-map.json', 'Dungeon Map'], // .json strip + format
      ['dungeon', 'Dungeon'], // single word, no dash
      [null, ''], // falsy guard ('' and undefined ride the same branch)
    ])('%s → %s', (input, output) => {
      expect(formatMapName(input)).toBe(output);
    });
  });

  describe('transport lanes — fetch bytes exact, envelope consumed verbatim (#1010)', () => {
    it.each([
      ['loadMaps GETs maps-list envelope', () => loadMaps('testCampaign'), API, { method: 'GET', headers: JSON_HEADERS }, 200, MAPS_LIST],
      ['createMap POSTs name with default type indoor', () => createMap('testCampaign', 'Dungeon'), API, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ name: 'Dungeon', type: 'indoor' }) }, 201, { message: 'Map created successfully', map: { name: 'Dungeon', fileName: 'dungeon.json' } }],
      ['loadWorldMaps GETs the published atlas metadata', () => loadWorldMaps(), '/api/world-maps', { method: 'GET', headers: JSON_HEADERS }, 200, { atlases: [{ atlas: 'faerun-world' }] }],
      ['carveMap POSTs the carve body verbatim', () => carveMap('testCampaign', { preset: 'icewind-dale', name: 'Icewind Dale' }), `${API}/carve`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ preset: 'icewind-dale', name: 'Icewind Dale' }) }, 201, { message: 'Map carved successfully', gridSize: 20, clamped: false, map: { name: 'Icewind Dale', fileName: 'icewind-dale.json', slug: 'icewind-dale' } }],
      ['refreshWorldMap POSTs slug/world-map with no body', () => refreshWorldMap('testCampaign'), `${API}/world-map`, { method: 'POST', headers: JSON_HEADERS }, 200, { message: 'World map refreshed from the atlas', gridSize: 20, clamped: false, map: { name: 'Faerûn', fileName: 'faerun-overview.json', slug: 'faerun-overview' } }],
      ['deleteMap DELETEs slug with no headers', () => deleteMap('testCampaign', 'Dungeon'), `${API}/dungeon`, { method: 'DELETE' }, 200, { message: 'Map deleted successfully' }],
      ['renameMap PUTs slug/rename with newName body', () => renameMap('testCampaign', 'Old Name', 'New Name'), `${API}/old-name/rename`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ newName: 'New Name' }) }, 200, { message: 'Map renamed successfully', map: { name: 'New Name', fileName: 'new-name.json' } }],
      ['activateMap PUTs slug/activate', () => activateMap('testCampaign', 'Dungeon'), `${API}/dungeon/activate`, { method: 'PUT', headers: JSON_HEADERS }, 200, { message: 'Map activated successfully', activeMap: 'dungeon' }],
      ['deactivateMap PUTs slug/deactivate', () => deactivateMap('testCampaign', 'Dungeon'), `${API}/dungeon/deactivate`, { method: 'PUT', headers: JSON_HEADERS }, 200, { message: 'Map deactivated successfully', activeMap: null }],
      ['saveMapData PUTs data as exact body bytes', () => saveMapData('testCampaign', 'Dungeon', MAP_DATA), `${API}/dungeon`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(MAP_DATA) }, 200, { message: 'Map saved successfully' }],
      ['loadMapData GETs map-data envelope cache:reload (no stale token reads)', () => loadMapData('testCampaign', 'Dungeon'), `${API}/dungeon`, { method: 'GET', headers: JSON_HEADERS, cache: 'reload' }, 200, MAP_DATA],
      ['updateMapDescription PUTs slug/description', () => updateMapDescription('testCampaign', 'Dungeon', 'A dark dungeon'), `${API}/dungeon/description`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ description: 'A dark dungeon' }) }, 200, { message: 'Map description updated successfully' }],
    ])('%s', async (_title, invoke, url, options, status, body) => {
      global.fetch.mockResolvedValueOnce(http(status, body));

      const result = await invoke();

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledWith(url, options);
      expect(result).toEqual(body);
    });

    it('createMap merges options over defaults into the body bytes', async () => {
      const options = { type: 'outdoor', gridSize: 30, terrain: {} };
      global.fetch.mockResolvedValueOnce(http(201, { message: 'Map created successfully', map: { name: 'Wilds', fileName: 'wilds.json' } }));

      await createMap('testCampaign', 'Wilds', options);

      expect(fetch).toHaveBeenCalledWith(
        API,
        { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ name: 'Wilds', ...options }) }
      );
    });

    it('percent-encodes campaign names and slugs map names before building the URL', async () => {
      global.fetch.mockResolvedValueOnce(http(200, MAPS_LIST));
      await loadMaps('Ice Cave');
      expect(fetch).toHaveBeenLastCalledWith('/api/campaigns/Ice%20Cave/maps', { method: 'GET', headers: JSON_HEADERS });

      global.fetch.mockResolvedValueOnce(http(200, { message: 'Map deleted successfully' }));
      await deleteMap('Ice Cave', 'Ice Cave');
      expect(fetch).toHaveBeenLastCalledWith('/api/campaigns/Ice%20Cave/maps/ice-cave', { method: 'DELETE' });
    });

    // Backlog maps-list-slug: loadMaps surfaces `slug` on every row — server
    // value passes through verbatim; legacy rows without it gain fileName minus .json.
    it('loadMaps surfaces slug on every row (passthrough + fileName back-fill)', async () => {
      global.fetch.mockResolvedValueOnce(http(200, MAPS_LIST));
      const fresh = await loadMaps('testCampaign');
      expect(fresh.maps[0].slug).toBe('dungeon');

      const legacy = { maps: [{ name: 'Old', fileName: 'old-map.json' }] };
      global.fetch.mockResolvedValueOnce(http(200, legacy));
      const back = await loadMaps('testCampaign');
      expect(back.maps[0].slug).toBe('old-map');
    });

    // Pagehide flush (backlog 2026-11-24 QE): the unload twin of saveMapData.
    // keepalive:true is the whole point of the lane (request survives
    // navigation); the .catch makes it fire-and-forget — a rejecting fetch on
    // a leaving page must never become an unhandled rejection.
    it('saveMapDataKeepalive PUTs with keepalive:true and never rejects', async () => {
      global.fetch.mockResolvedValueOnce(http(200, { message: 'Map saved successfully' }));
      await saveMapDataKeepalive('testCampaign', 'Dungeon', MAP_DATA);
      expect(fetch).toHaveBeenCalledWith(`${API}/dungeon`, {
        method: 'PUT',
        headers: JSON_HEADERS,
        body: JSON.stringify(MAP_DATA),
        keepalive: true,
      });

      global.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await expect(saveMapDataKeepalive('testCampaign', 'Dungeon', MAP_DATA)).resolves.toBeUndefined();
    });
  });

  describe('createMap conflict resolves instead of throwing (#945)', () => {
    it('sanitizes the collision into fileName and carries the server error', async () => {
      global.fetch.mockResolvedValueOnce(http(400, { error: 'A map with that name already exists' }));

      // error rides along so UI lanes surface the collision instead of
      // swallowing it (bug-map-name-empty-kebab); encounter lane ignores it.
      await expect(createMap('testCampaign', 'My Map')).resolves.toEqual({ name: 'My Map', fileName: 'my-map.json', alreadyExists: true, error: 'A map with that name already exists' });
      expect(fetch).toHaveBeenCalledTimes(1); // resolve-not-throw never retries the POST
    });
  });

  describe('error honesty — every lane throws, never swallows (#945)', () => {
    const LANES = [
      ['loadMaps', () => loadMaps('testCampaign')],
      ['createMap', () => createMap('testCampaign', 'Dungeon')],
      ['loadWorldMaps', () => loadWorldMaps()],
      ['carveMap', () => carveMap('testCampaign', { preset: 'icewind-dale', name: 'Icewind Dale' })],
      ['refreshWorldMap', () => refreshWorldMap('testCampaign')],
      ['deleteMap', () => deleteMap('testCampaign', 'Dungeon')],
      ['renameMap', () => renameMap('testCampaign', 'Old Name', 'New Name')],
      ['activateMap', () => activateMap('testCampaign', 'Dungeon')],
      ['deactivateMap', () => deactivateMap('testCampaign', 'Dungeon')],
      ['saveMapData', () => saveMapData('testCampaign', 'Dungeon', MAP_DATA)],
      ['loadMapData', () => loadMapData('testCampaign', 'Dungeon')],
      ['updateMapDescription', () => updateMapDescription('testCampaign', 'Dungeon', 'desc')],
    ];
    const FALLBACKS = {
      loadMaps: 'Failed to load maps',
      createMap: 'Failed to create map',
      loadWorldMaps: 'Failed to load world maps',
      carveMap: 'Failed to carve map section',
      refreshWorldMap: 'Failed to refresh the world map',
      deleteMap: 'Failed to delete map',
      renameMap: 'Failed to rename map',
      activateMap: 'Failed to activate map',
      deactivateMap: 'Failed to deactivate map',
      saveMapData: 'Failed to save map data',
      loadMapData: 'Failed to load map data',
      updateMapDescription: 'Failed to update map description',
    };

    it.each(LANES)('%s propagates the server error message', async (name, invoke) => {
      global.fetch.mockResolvedValueOnce(http(404, { error: 'Map not found' }));

      await expect(invoke()).rejects.toThrow('Map not found');
    });

    it.each(LANES)('%s throws its own generic message when the body has no error field', async (name, invoke) => {
      global.fetch.mockResolvedValueOnce(http(500, {}));

      await expect(invoke()).rejects.toThrow(FALLBACKS[name]);
    });

    it.each(LANES)('%s re-throws network rejects', async (_name, invoke) => {
      global.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));

      await expect(invoke()).rejects.toThrow('Failed to fetch');
    });

    // The three lanes whose server leg can hand back a non-JSON body guard
    // json parsing their own way (createMap: inner try/catch; carve/refresh:
    // .catch(() => ({}))) — a garbage body must still surface the generic
    // message, never a SyntaxError.
    it.each([
      ['createMap', () => createMap('testCampaign', 'Dungeon')],
      ['carveMap', () => carveMap('testCampaign', { preset: 'icewind-dale', name: 'Icewind Dale' })],
      ['refreshWorldMap', () => refreshWorldMap('testCampaign')],
    ])('%s falls back to its generic message when a failed body cannot be parsed', async (name, invoke) => {
      global.fetch.mockResolvedValueOnce({ ok: false, status: 500, json: async () => { throw new SyntaxError('Unexpected token < in JSON'); } });

      await expect(invoke()).rejects.toThrow(FALLBACKS[name]);
    });

    // 4xx fail-fast (backlog 2026-12-05 run BA): the loaders tell a
    // deterministic validator refusal from a transient leg off the thrown
    // error's HTTP status (mapSaveFailure.js), so saveMapData must stamp it.
    // Network rejects carry no status above — they keep the retry ladder.
    it('saveMapData stamps the HTTP status on a refused save for the loader fail-fast', async () => {
      global.fetch.mockResolvedValueOnce(http(400, { error: 'Map save rejected: unknown map field(s): bogusField' }));

      await expect(saveMapData('testCampaign', 'Dungeon', MAP_DATA))
        .rejects.toMatchObject({ message: 'Map save rejected: unknown map field(s): bogusField', status: 400 });
    });
  });
});