// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
// fixpass#96 follow-on family transport contract: askAiReferee NEVER rejects
// — a network rejection (server down, hiccup) degrades to the same ok:false
// shape the server path produces (refineEntity/dressMapProposal/askAiNarrate
// are the in-file precedents), so BOTH consumer faces release: AiAskConsole's
// "AI thinking…" button and AiReadinessPanel's stuck "checking…" chip. The
// end-to-end UI faces are pinned in
// src/components/campaign-admin/AiRefereeSection.test.jsx (network rejection
// describe) + AiReadinessPanel.network-rejection.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { askAiReferee } from './aiClient.js';

const REFEREE_ARGS = { campaignName: 'test-campaign', action: 'I swing at the goblin', characterName: 'Rakan' };

afterEach(() => {
    vi.restoreAllMocks();
});

describe('askAiReferee — network rejection degrades to ok:false', () => {
    it('a rejected fetch RESOLVES { ok: false, code: AI_ERROR, error } — never a rejection', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(askAiReferee(REFEREE_ARGS)).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
    });

    it('the degraded path keeps the request shape (referee URL + POST + body)', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new Error('socket hang up')));
        global.fetch = fetchStub;
        await askAiReferee(REFEREE_ARGS);
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/referee',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ action: 'I swing at the goblin', characterName: 'Rakan' }),
            }),
        );
    });
});
