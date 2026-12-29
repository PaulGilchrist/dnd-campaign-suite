// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:41:34
// Starter-seed client lane: GET unwraps { seed } → value-or-null; PUT sends the
// { seed } envelope the route expects and surfaces server error text.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { loadStarterSeed, saveStarterSeed } from './starterSeedService.js';

const CAMPAIGN = 'qa-starter';
const URL = `/api/campaigns/${CAMPAIGN}/starter-seed`;

const jsonResponse = (body, ok = true, status = 200) => ({
  ok,
  status,
  json: async () => body,
});

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('loadStarterSeed', () => {
  it.each([
    ['a starter campaign', { seed: { version: 1, seed: 3 } }, { version: 1, seed: 3 }],
    ['a regular campaign', { seed: null }, null],
  ])('GETs the route and unwraps { seed } for %s', async (_label, body, expected) => {
    fetchMock.mockResolvedValue(jsonResponse(body));
    await expect(loadStarterSeed(CAMPAIGN)).resolves.toEqual(expected);
    expect(fetchMock).toHaveBeenCalledWith(URL);
  });

  it('throws the server error on failure', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'boom' }, false, 500));
    await expect(loadStarterSeed(CAMPAIGN)).rejects.toThrow('boom');
  });
});

describe('saveStarterSeed', () => {
  it('PUTs the { seed } envelope the route expects', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: 'ok' }));
    await expect(saveStarterSeed(CAMPAIGN, { version: 1 })).resolves.toEqual({ message: 'ok' });
    const [url, opts] = fetchMock.mock.calls[0];
    expect(url).toBe(URL);
    expect(opts.method).toBe('PUT');
    expect(opts.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(opts.body)).toEqual({ seed: { version: 1 } });
  });

  it('throws the server error text (e.g. the GM-only 403)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'Only the GM (localhost) can write the starter seed' }, false, 403));
    await expect(saveStarterSeed(CAMPAIGN, {})).rejects.toThrow(/Only the GM/);
  });
});
