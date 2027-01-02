// mapsService.mapExists.test.js — regression for
// bug-mint-probe-expected-404-logs-console-error.
// The arena re-mint door, the hex POI linked-map probe, and the settlement
// building-link probe ask "is a map with this name already there?" — a
// dedicated existence probe. The 404 is the NORMAL "not there yet / no
// longer there" answer and must stay QUIET (the fresh-mint path 404s by
// design); routing that answer through loadMapData stamped a false
// `Error loading map data` console.error on every fresh mint. Genuine
// failures (5xx / network) still log loudly and answer false.
//
// The loud-failure discipline of loadMapData itself is NOT weakened: its
// 404 still logs and re-throws (pinned below as the contrast leg, mirroring
// mapsService.test.js's error-honesty table). Fetch-bytes convention
// mirrors mapsService.test.js (exact URL + options #1010).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mapExists, loadMapData } from './mapsService.js';

const API = '/api/campaigns/testCampaign/maps';
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const http = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('mapsService — mapExists probe (bug-mint-probe-expected-404-logs-console-error)', () => {
  let consoleError;

  beforeEach(() => {
    vi.spyOn(global, 'fetch'); // no default response: an unpinned fetch fails loudly, no real network
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GETs the map-data URL cache:reload and answers true on 200', async () => {
    global.fetch.mockResolvedValueOnce(http(200, { name: 'dungeon' }));

    await expect(mapExists('testCampaign', 'Dungeon')).resolves.toBe(true);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(`${API}/dungeon`, {
      method: 'GET',
      headers: JSON_HEADERS,
      cache: 'reload',
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  // THE regression pin: the expected absence is a normal answer, not a
  // failure. The fresh-mint probe 404s on every new arena — zero console
  // noise, and the body is never consumed (no second failure mode).
  it('answers false with NO console.error on the expected 404', async () => {
    const json = vi.fn(async () => ({ error: 'Map not found' }));
    global.fetch.mockResolvedValueOnce({ ok: false, status: 404, json });

    await expect(mapExists('testCampaign', 'Fresh Arena')).resolves.toBe(false);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(`${API}/fresh-arena`, {
      method: 'GET',
      headers: JSON_HEADERS,
      cache: 'reload',
    });
    expect(consoleError).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled(); // the body is irrelevant to the probe
  });

  it.each([
    ['a 5xx server failure', http(500, { error: 'boom' })],
    ['another 4xx (not the expected absence)', http(403, { error: 'forbidden' })],
  ])('logs loudly and answers false on %s', async (_name, response) => {
    global.fetch.mockResolvedValueOnce(response);

    await expect(mapExists('testCampaign', 'Dungeon')).resolves.toBe(false);

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0][0])).toContain('Error probing map existence');
  });

  it('logs loudly and answers false on a network reject', async () => {
    global.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(mapExists('testCampaign', 'Dungeon')).resolves.toBe(false);

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0][0])).toContain('Error probing map existence');
  });

  // Contrast leg: the probe's quietness must NOT leak into loadMapData —
  // a genuine load failure (including a 404 someone actually TRIES to open)
  // still logs and re-throws (the error-honesty discipline).
  it('loadMapData still logs and re-throws on a 404 (discipline unchanged)', async () => {
    global.fetch.mockResolvedValueOnce(http(404, { error: 'Map not found' }));

    await expect(loadMapData('testCampaign', 'Dungeon')).rejects.toThrow('Map not found');

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0][0])).toContain('Error loading map data');
  });
});
