// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:43:47
// fixpass#96 follow-on family transport contract: askAiReferee NEVER rejects
// — a network rejection (server down, hiccup) degrades to the same ok:false
// shape the server path produces (refineEntity/dressMapProposal/askAiNarrate
// are the in-file precedents), so BOTH consumer faces release: AiAskConsole's
// "AI thinking…" button and AiReadinessPanel's stuck "checking…" chip. One
// law, one test: a rejected fetch RESOLVES the degraded shape (never rejects)
// AND the request it issued keeps its server contract — referee URL + POST +
// body. The actorStats body branching is pinned in
// AiRefereeSection.no-actor.test.jsx (real client, fetch stubbed); the
// end-to-end UI faces are pinned in
// src/components/campaign-admin/AiRefereeSection.test.jsx (network rejection
// describe) + AiReadinessPanel.network-rejection.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { askAiReferee } from './aiClient.js';

const REFEREE_ARGS = { campaignName: 'test-campaign', action: 'I swing at the goblin', characterName: 'Rakan' };

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('askAiReferee — network rejection degrades to ok:false', () => {
    it('a rejected fetch resolves the degraded shape and keeps the referee request contract', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        vi.stubGlobal('fetch', fetchStub);

        // Law 1 — the degraded resolve shape: never a rejection, the same
        // { ok:false, code, error } the server path returns, so BOTH
        // consumers' error lanes fire and their busy states release.
        await expect(askAiReferee(REFEREE_ARGS)).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
        // Law 2 — the request it issued keeps its server contract: the referee
        // endpoint URL, POST, and the action/characterName body.
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/referee',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ action: 'I swing at the goblin', characterName: 'Rakan' }),
            }),
        );
    });
});
