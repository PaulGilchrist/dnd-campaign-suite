// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
/**
 * Adopt-lane clear fence (backlog 2026-12-01 run N) — src/services/campaign/
 * changeDataSnapshot.js `filterLiveAdoptedPrompts`.
 *
 * A stale enter-seam snapshot delivered across an Admin clear window carries
 * `*Prompt-*` keys the server already wiped; the retire echoes flew while the
 * tab was gate-parked, so the zero-fetch mount-time adopt would birth ghost
 * overlays from dead bytes. The fence verifies each armed key against the
 * live store via the scoped `GET /api/campaigns/:campaign/:key` route before
 * the adopt lanes mount anything. Laws pinned here (the fence's own return-
 * value contract — the consumer-level faces are pinned by
 * DeathSavePromptModal.adopt-fence.test.jsx / ConcentrationPromptModal.
 * adopt-fence.test.jsx, which run this function REAL behind the modals):
 *  - clean snapshot (zero armed events) ⇒ ZERO fetches: the enter-seam
 *    single-GET law stays intact;
 *  - wiped key (200 `{ value: null }` wildcard envelope) OR present-but-null
 *    payload ⇒ skipped; present key ⇒ adopted with the LIVE stored value;
 *    a same-key re-ARM under a different promptId mounts the live value,
 *    never the stale snapshot payload — disclosed once via console.warn
 *    (bug-adopt-fence-key-existence-admits-stale-replaced-prompt); a legit
 *    replay (byte-identical, promptId-bearing OR promptId-less bare-target
 *    shape) adopts unchanged with NO warning;
 *  - campaign name and key are URL-encoded on the existence GET;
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

  it('existence shapes: wildcard-wiped and null-payload keys skip, the present key adopts — order preserved, one scoped GET per key', async () => {
    const gone = armedEvent('concentrationPrompt-QAProbe-gone');
    const nulled = armedEvent('savePrompt-QAProbe-nulled');
    const live = armedEvent('concentrationPrompt-QAProbe-live', { promptId: 'p-2', targetName: 'QAProbe' });
    const bodies = {
      // Wiped key: the wildcard envelope answers `{ value: null }` — no such property.
      [`/api/campaigns/${CAMPAIGN}/concentrationPrompt-QAProbe-gone`]: okResponse({ value: null }),
      // Cleared shape: the key property exists but its payload is null.
      [`/api/campaigns/${CAMPAIGN}/savePrompt-QAProbe-nulled`]: okResponse({ 'savePrompt-QAProbe-nulled': null }),
      // Present: the store still holds the key's value.
      [`/api/campaigns/${CAMPAIGN}/concentrationPrompt-QAProbe-live`]: okResponse({ 'concentrationPrompt-QAProbe-live': live.data }),
    };
    const fetchMock = vi.fn(async (url) => bodies[url]);
    vi.stubGlobal('fetch', fetchMock);

    const kept = await filterLiveAdoptedPrompts(CAMPAIGN, [gone, nulled, live]);
    expect(kept).toEqual([live]);
    // Exactly one scoped existence GET per armed key, on the encoded route.
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `/api/campaigns/${CAMPAIGN}/concentrationPrompt-QAProbe-gone`,
      `/api/campaigns/${CAMPAIGN}/savePrompt-QAProbe-nulled`,
      `/api/campaigns/${CAMPAIGN}/concentrationPrompt-QAProbe-live`,
    ]);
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

    // The surviving event carries the LIVE d2 value — a Roll from this tab can
    // never adjudicate (or even name) the superseded d1 promptId — and the
    // swap is disclosed exactly once.
    const kept = await filterLiveAdoptedPrompts(CAMPAIGN, [stale]);
    expect(kept).toEqual([{ key: stale.key, data: liveValue }]);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain('adopt fence');
    expect(warnSpy.mock.calls[0][0]).toContain('qa-fence-d2');
  });

  it.each([
    ['promptId-bearing', { promptId: 'qa-fence-d1', targetName: 'QAProbe' }],
    ['promptId-less bare-target', { targetName: 'QAProbe', promptId: undefined }],
  ])('a legit replay (%s) adopts unchanged with no warning', async (_label, data) => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const event = armedEvent('deathSavePrompt-QAProbe', data);
    vi.stubGlobal('fetch', vi.fn(async () => okResponse({ 'deathSavePrompt-QAProbe': { ...data } })));

    await expect(filterLiveAdoptedPrompts(CAMPAIGN, [event])).resolves.toEqual([event]);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('the campaign name and key are URL-encoded on the existence GET', async () => {
    const fetchMock = vi.fn(async () => okResponse({ value: null }));
    vi.stubGlobal('fetch', fetchMock);

    await filterLiveAdoptedPrompts('My Campaign', [
      { key: 'change-My Campaign-deathSavePrompt-Goblin 1', data: { targetName: 'Goblin 1' } },
    ]);
    expect(fetchMock).toHaveBeenCalledWith('/api/campaigns/My%20Campaign/deathSavePrompt-Goblin%201');
  });

  it.each([
    ['non-ok response', async () => ({ ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) })],
    ['transport failure', async () => { throw new TypeError('Failed to fetch'); }],
  ])('a %s counts as absent: key skipped, one console.error trace', async (_label, fetchImpl) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(fetchImpl));

    await expect(filterLiveAdoptedPrompts(CAMPAIGN, [armedEvent('savePrompt-QAProbe-p-9')])).resolves.toEqual([]);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('adopt fence');
  });
});