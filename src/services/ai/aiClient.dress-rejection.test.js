// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
// fixpass#76 follow-on transport contract: dressMapProposal NEVER rejects —
// a network rejection (server down, hiccup) degrades to the same ok:false
// shape the server path produces (refineEntity/askAiNarrate are the in-file
// precedents), so AiDressButton's error lane surfaces it and releases busy
// instead of leaving the modal stuck on "Thinking…" with its controls
// disabled. The end-to-end UI face is pinned in
// src/components/maps-manager/AiDressButton.network-rejection.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { dressMapProposal } from './aiClient.js';

const DRESS_ARGS = { campaignName: 'test-campaign', mapName: 'battle-arena', instruction: 'trap the throne room' };

afterEach(() => {
    vi.restoreAllMocks();
});

describe('dressMapProposal — network rejection degrades to ok:false', () => {
    it('a rejected fetch RESOLVES { ok: false, code: AI_ERROR, error } — never a rejection', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(dressMapProposal(DRESS_ARGS)).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
    });

    it('the degraded path keeps the request shape (dress URL + POST)', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new Error('socket hang up')));
        global.fetch = fetchStub;
        await dressMapProposal(DRESS_ARGS);
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/dress/battle-arena',
            expect.objectContaining({ method: 'POST' }),
        );
    });
});