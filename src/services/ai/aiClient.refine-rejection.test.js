// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
// run2#3066 transport contract: refineEntity NEVER rejects — a network
// rejection (server down, hiccup) degrades to the same ok:false shape the
// server path produces (askAiNarrate is the in-file precedent), so the
// refine button's error lane surfaces it and releases busy instead of
// leaving a stuck "Thinking…" modal. The end-to-end UI face is pinned in
// src/components/common/AiRefineButton.network-rejection.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { refineEntity } from './aiClient.js';

const REFINE_ARGS = { campaignName: 'test-campaign', kind: 'npc', entity: { name: 'X' }, instruction: 'do it' };

afterEach(() => {
    vi.restoreAllMocks();
});

describe('refineEntity — network rejection degrades to ok:false', () => {
    it('a rejected fetch RESOLVES { ok: false, code: AI_ERROR, error } — never a rejection', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(refineEntity(REFINE_ARGS)).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
    });

    it('the degraded path keeps the request shape (refine URL + POST)', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new Error('socket hang up')));
        global.fetch = fetchStub;
        await refineEntity(REFINE_ARGS);
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/refine/npc',
            expect.objectContaining({ method: 'POST' }),
        );
    });
});