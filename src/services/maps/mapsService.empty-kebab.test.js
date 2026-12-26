// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// mapsService.empty-kebab.test.js — regression for bug-map-name-empty-kebab-undeletable-dotfile.
// mapSegment() is the only URL-segment builder for the campaign-map lanes. A name
// whose kebab handle is empty (punctuation-only like '!!!', a legacy '.json'
// dotfile, non-Latin scripts) must NOT collapse the lane URL to `/maps/` — the
// runtime-store wildcard DELETE/GET `/:campaign/:key` answers that with a false
// 200 (delete lies, open phantom-blanks). So: kebab when bytes exist, raw name
// (the row's fileName, percent-encoded) otherwise, loud throw when nothing
// usable exists at all.
//
// Lane bytes for normal names and error propagation live in mapsService.test.js
// (not duplicated here); the server refusal and the UI gate are pinned in
// server/routes/maps.empty-kebab-create.test.js and
// MapsManager.empty-kebab-gate.test.jsx. This file owns the segment fallback
// lanes and the kebab-collision resolve-not-throw '.json' composition.
// Fetch-bytes convention mirrors mapsService.test.js (exact URL + options #1010).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMap, deleteMap, renameMap, activateMap, deactivateMap, saveMapData, loadMapData, updateMapDescription } from './mapsService.js';

const API = '/api/campaigns/testCampaign/maps';
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const http = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('mapsService — empty-kebab lane segments (bug-map-name-empty-kebab)', () => {
  beforeEach(() => {
    vi.spyOn(global, 'fetch'); // no default response: an unpinned fetch fails loudly, no real network
    vi.spyOn(console, 'error').mockImplementation(() => {}); // service catch-blocks log; keep suite output clean
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('every lane targets a non-empty URL segment', () => {
    it.each([
      // Kebab WINS when bytes exist: the '.json' fileName strips to its kebab,
      // never rides the raw fallback (the fallback is for empty kebabs only).
      ['deleteMap battle-arena.json', () => deleteMap('testCampaign', 'battle-arena.json'), `${API}/battle-arena`, { method: 'DELETE' }],
      // Legacy '.json' dotfile rows (display name kebabbed to '') still carry
      // their fileName — all seven lanes must send it, not toKebabCase('') → ''.
      ['deleteMap .json', () => deleteMap('testCampaign', '.json'), `${API}/.json`, { method: 'DELETE' }],
      ['renameMap .json', () => renameMap('testCampaign', '.json', 'Fixed Name'), `${API}/.json/rename`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ newName: 'Fixed Name' }) }],
      ['activateMap .json', () => activateMap('testCampaign', '.json'), `${API}/.json/activate`, { method: 'PUT', headers: JSON_HEADERS }],
      ['deactivateMap .json', () => deactivateMap('testCampaign', '.json'), `${API}/.json/deactivate`, { method: 'PUT', headers: JSON_HEADERS }],
      ['loadMapData .json', () => loadMapData('testCampaign', '.json'), `${API}/.json`, { method: 'GET', headers: JSON_HEADERS, cache: 'reload' }],
      ['saveMapData .json', () => saveMapData('testCampaign', '.json', { name: 'x' }), `${API}/.json`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ name: 'x' }) }],
      ['updateMapDescription .json', () => updateMapDescription('testCampaign', '.json', 'd'), `${API}/.json/description`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ description: 'd' }) }],
      // A punctuation-only DISPLAY name rides through verbatim (! is URL-safe).
      ['deleteMap !!!', () => deleteMap('testCampaign', '!!!'), `${API}/!!!`, { method: 'DELETE' }],
      // The fallback segment is still percent-encoded: a '#' must never become
      // a URL fragment (which would silently collapse the path back to /maps/).
      ['deleteMap #!', () => deleteMap('testCampaign', '#!'), `${API}/%23!`, { method: 'DELETE' }],
    ])('%s targets %s (no wildcard collapse)', async (_name, invoke, url, options) => {
      global.fetch.mockResolvedValueOnce(http(200, { message: 'ok' }));

      await invoke();

      expect(fetch).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledWith(url, options);
    });
  });

  describe('fully empty names fail loudly, never mis-route', () => {
    it.each([
      ['deleteMap', () => deleteMap('testCampaign', '')],
      ['renameMap', () => renameMap('testCampaign', '', 'New')],
      ['activateMap', () => activateMap('testCampaign', null)],
      ['deactivateMap', () => deactivateMap('testCampaign', null)],
      ['loadMapData', () => loadMapData('testCampaign', '')],
      ['saveMapData', () => saveMapData('testCampaign', null, {})],
      ['updateMapDescription', () => updateMapDescription('testCampaign', undefined, 'd')],
    ])('%s with an unusable name throws without fetching', async (_name, invoke) => {
      await expect(invoke()).rejects.toThrow('Map name must contain letters or numbers');
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('createMap kebab-collision resolve-not-throw', () => {
    it('empty-kebab collision ("??") composes the ".json" dotfile fileName and carries the server error', async () => {
      // '??' while '!!!' exists: both sanitize to the same file handle, the
      // client display-name dup-check misses it, the server answers 400 —
      // the message must survive for the UI to show it, and the composed
      // fileName is the bare '.json' dotfile (multi-word collision row lives
      // in mapsService.test.js).
      global.fetch.mockResolvedValueOnce(http(400, { error: 'A map with that name already exists' }));

      await expect(createMap('testCampaign', '??')).resolves.toEqual({
        name: '??',
        fileName: '.json',
        alreadyExists: true,
        error: 'A map with that name already exists',
      });
    });
  });
});