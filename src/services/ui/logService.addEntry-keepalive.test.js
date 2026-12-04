// @maintained-by-ai 2026-12-04
// Lane: addEntry keepalive option (bug-quick-spawn-encounter-joined-row-lost-
// mid-ack-window). Join-fan-out audit rows fire right after the board ack and
// a tab reload used to cancel them mid-flight, hole-punching the append-only
// campaign log. `{ keepalive: true }` rides the pagehide-keepalive idiom
// (savePrompt strip, map-loader flush): an issued POST survives unload. The
// DEFAULT call must keep the historical fetch init bytes untouched
// (logService.test.js pins the exact two-key-plus-body shape).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { addEntry } from './logService.js';

describe('addEntry — keepalive option', () => {
  let fetchSpy;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes keepalive:true through to fetch so an issued POST survives a tab unload', async () => {
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(
      jsonResponse({ data: { id: 'e1' } }));

    await addEntry('test-campaign', { type: 'encounter', action: 'joined' }, { keepalive: true });

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/campaigns/test-campaign/log');
    expect(init.method).toBe('POST');
    expect(init.keepalive).toBe(true);
    // Text-stamping law rides unchanged: the derived message is on the wire.
    expect(JSON.parse(init.body).message).toBe('Encounter Joined');
  });

  it('default calls (no options arg) carry NO keepalive key at all', async () => {
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(
      jsonResponse({ data: { id: 'e1' } }));

    await addEntry('test-campaign', { type: 'note', noteText: 'GM note' });

    const [, init] = fetchSpy.mock.calls[0];
    expect('keepalive' in init).toBe(false);
  });

  it('falsy keepalive values (false/undefined) do not add the key', async () => {
    fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockReturnValueOnce(jsonResponse({ data: {} }))
      .mockReturnValueOnce(jsonResponse({ data: {} }));

    await addEntry('test-campaign', { type: 'note', noteText: 'a' }, { keepalive: false });
    await addEntry('test-campaign', { type: 'note', noteText: 'b' }, {});

    expect('keepalive' in fetchSpy.mock.calls[0][1]).toBe(false);
    expect('keepalive' in fetchSpy.mock.calls[1][1]).toBe(false);
  });
});

// Minimal response stub (mirrors logService.test.js): the service reads
// exactly .ok and .json().
function jsonResponse({ ok = true, data = null } = {}) {
  const json = vi.fn(async () => data);
  return { ok, json };
}
