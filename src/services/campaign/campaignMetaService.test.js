// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Campaign meta client lane (server/routes/campaigns-meta.js twin):
// getCampaignTypes stays defensive ({}) — a failed list read must never
// brick the campaign screen. loadCampaignMeta is a PURE read of the server
// contract (resolved type + normalized toolbelt) and THROWS on failure:
// defaulting policy lives in useCampaignMeta, so no caller silently paints
// defaults over live data mid-session. saveCampaignToolbelt /
// saveCampaignJourneyChoices ride PUT /meta (GM-only, partial upsert — the
// stored type is never sent, never touched).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getCampaignTypes, loadCampaignMeta, saveCampaignToolbelt, saveCampaignJourneyChoices } from './campaignMetaService.js';

const CAMPAIGN = 'qa-arena';

const jsonResponse = (body, ok = true, status = 200) => ({
  ok,
  status,
  statusText: ok ? 'OK' : 'Bad Request',
  json: async () => body,
});

let fetchMock;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('getCampaignTypes', () => {
  it('returns the name→type map from the list endpoint', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ folders: [CAMPAIGN], types: { [CAMPAIGN]: 'arena' } }));
    await expect(getCampaignTypes()).resolves.toEqual({ [CAMPAIGN]: 'arena' });
    expect(fetchMock).toHaveBeenCalledWith('/api/campaigns');
  });

  it('stays defensive: {} on a failed fetch or a missing types field', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    await expect(getCampaignTypes()).resolves.toEqual({});
    fetchMock.mockResolvedValueOnce(jsonResponse({ folders: [CAMPAIGN] }));
    await expect(getCampaignTypes()).resolves.toEqual({});
  });
});

describe('loadCampaignMeta', () => {
  it('passes the server-resolved type and toolbelt through', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      type: 'starter',
      toolbelt: { hiddenViews: ['music', 'mapsManager'] },
      journeyChoices: true,
    }));
    await expect(loadCampaignMeta(CAMPAIGN)).resolves.toEqual({
      type: 'starter',
      hiddenViews: ['music', 'mapsManager'],
      journeyChoices: true,
    });
    expect(fetchMock).toHaveBeenCalledWith(`/api/campaigns/${CAMPAIGN}/meta`);
  });

  it('normalizes a malformed payload to the documented defaults instead of crashing', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    await expect(loadCampaignMeta(CAMPAIGN)).resolves.toEqual({
      type: 'standard',
      hiddenViews: [],
      journeyChoices: true,
    });
  });

  it('passes a stored journeyChoices:false through (the gate is a boolean, not a guess)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ type: 'standard', toolbelt: { hiddenViews: [] }, journeyChoices: false }));
    await expect(loadCampaignMeta(CAMPAIGN)).resolves.toEqual({ type: 'standard', hiddenViews: [], journeyChoices: false });
  });

  it('REJECTS on a failed read (the hook owns the default policy)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'boom' }, false, 500));
    await expect(loadCampaignMeta(CAMPAIGN)).rejects.toThrow(/500/);
  });
});

// Both saves are the same partial-upsert lane with different bodies; the
// parameterized cases pin each function's exact payload and error honesty.
const SAVE_CASES = [
  {
    name: 'saveCampaignToolbelt',
    call: () => saveCampaignToolbelt(CAMPAIGN, ['music']),
    body: { toolbelt: { hiddenViews: ['music'] } },
    fallbackLabel: 'sidebar toolbelt',
  },
  {
    name: 'saveCampaignJourneyChoices',
    call: () => saveCampaignJourneyChoices(CAMPAIGN, false),
    body: { journeyChoices: false },
    fallbackLabel: 'journey-choices setting',
  },
];

describe.each(SAVE_CASES)('$name', ({ call, body, fallbackLabel }) => {
  it('PUTs exactly the partial (stored type/toolbelt ride untouched)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: 'Campaign meta saved successfully' }));
    await call();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/campaigns/${CAMPAIGN}/meta`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual(body);
  });

  it('quotes the server plain-English refusal', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'Only the GM (localhost) can set the campaign meta' }, false, 403));
    await expect(call()).rejects.toThrow('Only the GM (localhost) can set the campaign meta');
  });

  it('names the status when the refusal carries no body copy', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => { throw new Error('html page'); } });
    await expect(call()).rejects.toThrow(new RegExp(`${fallbackLabel} \\(500\\)`));
  });
});