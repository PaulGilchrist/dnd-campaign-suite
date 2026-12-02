// @maintained-by-ai
/**
 * Adopt-lane clear fence (backlog 2026-12-01 run N) — src/services/campaign/
 * changeDataSnapshot.js `filterLiveAdoptedPrompts`.
 *
 * A stale enter-seam snapshot delivered across an Admin clear window carries
 * `*Prompt-*` keys the server already wiped; the retire echoes flew while the
 * tab was gate-parked, so the zero-fetch mount-time adopt would birth ghost
 * overlays from dead bytes. The fence verifies each armed key against the
 * live store via the scoped `GET /api/campaigns/:campaign/:key` route before
 * the adopt lanes mount anything. Laws pinned here:
 *  - clean snapshot (zero armed events) ⇒ ZERO fetches: the enter-seam
 *    single-GET law stays intact;
 *  - wiped key (200 `{ value: null }` wildcard envelope) ⇒ skipped;
 *  - present key (`{ [key]: value }`) ⇒ adopted with the LIVE stored value
 *    (replay face); a same-key re-ARM under a different promptId mounts the
 *    live value, never the stale snapshot payload — disclosed once via
 *    console.warn (bug-adopt-fence-key-existence-admits-stale-replaced-prompt);
 *  - present key with null payload ⇒ skipped (cleared shape);
 *  - transport failure / non-ok response ⇒ skipped with a console.error trace
 *    (a key the fence cannot confirm never mounts a ghost);
 *  - exactly ONE scoped GET per armed key on the encoded URL, input order
 *    preserved.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { filterLiveAdoptedPrompts } from './changeDataSnapshot.js';

const CAMPAIGN = 'test-campaign';

function okResponse(payload) {
  return { ok: true, status: 200, statusText: 'OK', json: async () => payload };
}

const armedEvent = (key, data = { promptId: 'p-1', targetName: 'QAProbe' }) => ({
  key: `change-${CAMPAIGN}-${key}`,
  data,
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('filterLiveAdoptedPrompts — adopt-lane clear fence', () => {
  it('a snapshot with NO armed prompt keys costs ZERO fetches (single-GET law intact)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(filterLiveAdoptedPrompts(CAMPAIGN, [])).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('skips keys the store no longer has, adopts keys that still exist, order preserved', async () => {
    const gone = armedEvent('concentrationPrompt-QAProbe-gone');
    const live = armedEvent('concentrationPrompt-QAProbe-live', { promptId: 'p-2', targetName: 'QAProbe' });
    const fetchMock = vi.fn(async (url) =>
      url.includes('-gone') ? okResponse({ value: null }) : okResponse({ 'concentrationPrompt-QAProbe-live': live.data })
    );
    vi.stubGlobal('fetch', fetchMock);

    const kept = await filterLiveAdoptedPrompts(CAMPAIGN, [gone, live]);
    expect(kept).toEqual([live]);
    // Exactly one scoped existence GET per armed key, on the encoded route.
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `/api/campaigns/${CAMPAIGN}/concentrationPrompt-QAProbe-gone`,
      `/api/campaigns/${CAMPAIGN}/concentrationPrompt-QAProbe-live`,
    ]);
  });

  it('a stored-but-null payload for the key is the cleared shape — skipped', async () => {
    const events = [armedEvent('savePrompt-QAProbe-p-1')];
    vi.stubGlobal('fetch', vi.fn(async () => okResponse({ 'savePrompt-QAProbe-p-1': null })));

    await expect(filterLiveAdoptedPrompts(CAMPAIGN, events)).resolves.toEqual([]);
  });

  it('a same-key RE-ARM replaces the stale payload: the live value is adopted, never the stale promptId', async () => {
    // bug-adopt-fence-key-existence-admits-stale-replaced-prompt: the target-
    // wide deathSavePrompt-<Target> key is REPLACE-shaped — the store now
    // holds d2 under the same key the stale snapshot claims with d1. Key
    // EXISTENCE alone must not mount the dead payload.
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const stale = armedEvent('deathSavePrompt-QAProbe', { promptId: 'qa-fence-d1', targetName: 'QAProbe' });
    const liveValue = { promptId: 'qa-fence-d2', targetName: 'QAProbe' };
    vi.stubGlobal('fetch', vi.fn(async () => okResponse({ 'deathSavePrompt-QAProbe': liveValue })));

    const kept = await filterLiveAdoptedPrompts(CAMPAIGN, [stale]);
    // The surviving event carries the LIVE d2 value — a Roll from this tab
    // can never adjudicate (or even name) the superseded d1 promptId.
    expect(kept).toEqual([{ key: stale.key, data: liveValue }]);
    expect(kept[0].data.promptId).toBe('qa-fence-d2');
    expect(JSON.stringify(kept)).not.toContain('qa-fence-d1');
    // The swap is disclosed once.
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('adopt fence');
    expect(warnSpy.mock.calls[0][0]).toContain('qa-fence-d2');
    warnSpy.mockRestore();
  });

  it('a legit replay (stored value byte-identical to the snapshot) adopts unchanged with no warning', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const event = armedEvent('deathSavePrompt-QAProbe', { promptId: 'qa-fence-d1', targetName: 'QAProbe' });
    vi.stubGlobal('fetch', vi.fn(async () => okResponse({ 'deathSavePrompt-QAProbe': event.data })));

    await expect(filterLiveAdoptedPrompts(CAMPAIGN, [event])).resolves.toEqual([event]);
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('non-prompt promptId-less shapes keep working: the live value still replaces the snapshot data', async () => {
    // Legacy bare-target echoes carry promptId undefined on both sides — the
    // identity swap is value-replacement, never a hard promptId equality gate.
    const event = armedEvent('deathSavePrompt-QAProbe', { targetName: 'QAProbe' });
    const liveValue = { targetName: 'QAProbe', promptId: undefined };
    vi.stubGlobal('fetch', vi.fn(async () => okResponse({ 'deathSavePrompt-QAProbe': liveValue })));

    await expect(filterLiveAdoptedPrompts(CAMPAIGN, [event])).resolves.toEqual([{ key: event.key, data: liveValue }]);
  });

  it('the campaign name is URL-encoded on the existence GET', async () => {
    const events = [armedEvent('deathSavePrompt-Goblin 1')];
    const fetchMock = vi.fn(async () => okResponse({ value: null }));
    vi.stubGlobal('fetch', fetchMock);

    await filterLiveAdoptedPrompts('My Campaign', [
      { key: 'change-My Campaign-deathSavePrompt-Goblin 1', data: events[0].data },
    ]);
    expect(fetchMock).toHaveBeenCalledWith('/api/campaigns/My%20Campaign/deathSavePrompt-Goblin%201');
  });

  it('a non-ok response counts as absent: key skipped, one console.error trace', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) })));

    await expect(filterLiveAdoptedPrompts(CAMPAIGN, [armedEvent('savePrompt-QAProbe-p-9')])).resolves.toEqual([]);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('adopt fence');
  });

  it('a transport failure counts as absent: key skipped, one console.error trace', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));

    await expect(filterLiveAdoptedPrompts(CAMPAIGN, [armedEvent('deathSavePrompt-DyingHero-p-3')])).resolves.toEqual([]);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('adopt fence');
  });
});
