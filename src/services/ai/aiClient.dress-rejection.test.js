// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:35:02
// fixpass#76 follow-on transport contract: dressMapProposal NEVER rejects —
// a network rejection (server down, hiccup) degrades to the same ok:false
// shape the server path produces (refineEntity/askAiNarrate are the in-file
// precedents), so AiDressButton's error lane surfaces it and releases busy
// instead of leaving the modal stuck on "Thinking…" with its controls
// disabled. ONE rejected fetch proves BOTH laws at once: the degraded RESOLVE
// shape (never a rejection) AND the request it issued keeps its server
// contract (dress URL + POST + body). The body is pinned NOWHERE else — the
// component-level stub (AiDressButton.test.jsx) mocks aiClient.js entirely
// and routes by URL, ignoring request opts. The end-to-end UI face is pinned
// in src/components/maps-manager/AiDressButton.network-rejection.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { dressMapProposal } from './aiClient.js';

const DRESS_ARGS = { campaignName: 'test-campaign', mapName: 'battle-arena', instruction: 'trap the throne room' };

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('dressMapProposal — network rejection degrades to ok:false, never rejects', () => {
    it('a rejected fetch resolves the degraded shape and keeps the request contract', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        vi.stubGlobal('fetch', fetchStub);

        // Law 1 — the degraded resolve shape: never a rejection, the same
        // { ok:false, code, error } the server path returns, so the caller's
        // error lane fires and busy releases.
        await expect(dressMapProposal(DRESS_ARGS)).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
        // Law 2 — the request it issued keeps its server contract: the dress
        // endpoint URL, POST, and the instruction body (pinned nowhere else).
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/dress/battle-arena',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ instruction: 'trap the throne room' }),
            }),
        );
    });
});