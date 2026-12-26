// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
// fixpass#96 follow-on family transport contract: askNpcDirector NEVER rejects
// — a network rejection (server down, hiccup) degrades to the same ok:false
// shape the server path produces (refineEntity/dressMapProposal/askAiNarrate
// are the in-file precedents), so AiDirectorPanel's ask releases askingRef +
// busy and surfaces the notice instead of latching askingRef TRUE and killing
// the panel for the whole mount (the census PRIORITY face). The end-to-end UI
// face is pinned in src/components/initiative/AiDirectorPanel.test.jsx
// (network rejection describe).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { askNpcDirector } from './aiClient.js';

const DIRECTOR_ARGS = { campaignName: 'test-campaign', creatureName: 'Goblin 1' };

afterEach(() => {
    vi.restoreAllMocks();
});

describe('askNpcDirector — network rejection degrades to ok:false', () => {
    it('a rejected fetch RESOLVES { ok: false, code: AI_ERROR, error } — never a rejection', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(askNpcDirector(DIRECTOR_ARGS)).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
    });

    it('the degraded path keeps the request shape (director URL + POST)', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new Error('socket hang up')));
        global.fetch = fetchStub;
        await askNpcDirector(DIRECTOR_ARGS);
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/director',
            expect.objectContaining({ method: 'POST' }),
        );
    });
});
