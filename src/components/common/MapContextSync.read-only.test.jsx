// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * Regression lock for bug-player-clients-clobber-fog-reset (the '__map__'
 * co-writer lane): a read-only (network) client must NEVER POST '__map__' —
 * the server owns that key via the activate route and every client mirrors it
 * through SSE. Clients populate their LOCAL runtime store with skipSync=true
 * so grid distances still work. The GM-only restriction is MAP-KEY-SPECIFIC:
 * the '__campaign__' force-stamp lane runs for every origin.
 *
 * The GM (localhost) write lane — exactly ONE '__map__' POST per sync via the
 * guard-free force-stamp + the skipSync single-writer mirror lock
 * (improvement-map-open-double-writes) — is pinned by the siblings
 * (MapContextSync.null-stamp census + normalization, MapContextSync.dedupe),
 * not restated here.
 */
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapContextSync, { _resetForTests } from './MapContextSync.jsx';
import { setRuntimeObject } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeObject: vi.fn(),
}));

function stampRequests(fetchMock) {
  return fetchMock.mock.calls.map(([url, init]) => ({
    key: decodeURIComponent(url.split('/').pop()),
    method: init?.method,
    value: JSON.parse(init?.body).value,
  }));
}

function stampsFor(fetchMock, key) {
  return stampRequests(fetchMock).filter((req) => req.key === key);
}

function storeCallsFor(key) {
  return setRuntimeObject.mock.calls.filter(([storeKey]) => storeKey === key);
}

describe('MapContextSync — read-only client (non-localhost)', () => {
  let fetchMock;

  beforeEach(() => {
    _resetForTests(); // fresh module-cache state per test (improvement-2026-10-26-C)
    setRuntimeObject.mockClear();
    fetchMock = vi.fn(() => Promise.resolve({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
  });

  it('never POSTs __map__ (map key is GM-only) but still mirrors LOCALLY and stamps __campaign__', () => {
    render(
      <MapContextSync campaignName="test-campaign" activeMapName="test-map.json" isLocalhost={false} />,
    );

    // The regression lock: zero server writes on the map lane.
    expect(stampsFor(fetchMock, '__map__')).toHaveLength(0);
    // Local mirror, skipSync=true ⇒ no server post, grid distances still work.
    expect(storeCallsFor('__map__')).toEqual([
      ['__map__', { activeMapName: 'test-map' }, 'test-campaign', true],
    ]);
    // The restriction is map-key-specific, not a blanket visitor write-silence:
    // the '__campaign__' force-stamp lane still runs for a read-only client.
    expect(stampsFor(fetchMock, '__campaign__')).toEqual([
      { key: '__campaign__', method: 'POST', value: { campaignName: 'test-campaign' } },
    ]);
  });
});