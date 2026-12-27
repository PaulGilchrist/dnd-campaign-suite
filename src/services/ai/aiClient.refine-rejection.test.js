// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:46:49
// run2#3066 transport contract: refineEntity NEVER rejects — a network
// rejection (server down, hiccup) degrades to the same ok:false shape the
// server path produces (askAiNarrate is the in-file precedent), so the
// refine button's error lane surfaces it and releases busy instead of
// leaving a stuck "Thinking…" modal. ONE rejected fetch proves BOTH laws:
// the degraded RESOLVE shape (never a rejection) AND the request it issued
// keeps its server contract (refine URL + POST + body). The body is pinned
// NOWHERE else — the component-level stubs (AiRefineButton.test.jsx,
// NPCFormModal.ai-refine.test.jsx, SessionPlannerModal/EncounterBuilder
// .ai-refine) mock aiClient.js entirely, so they assert mocked-call args,
// never the fetch body. The end-to-end UI face is pinned in
// src/components/common/AiRefineButton.network-rejection.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { refineEntity } from './aiClient.js';

const REFINE_ARGS = { campaignName: 'test-campaign', kind: 'npc', entity: { name: 'X' }, instruction: 'do it' };

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('refineEntity — network rejection degrades to ok:false, never rejects', () => {
    it('a rejected fetch resolves the degraded shape and keeps the refine request contract', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        vi.stubGlobal('fetch', fetchStub);

        // Law 1 — the degraded resolve shape: never a rejection, the same
        // { ok:false, code, error } the server path returns, so the caller's
        // error lane fires and the modal releases busy.
        await expect(refineEntity(REFINE_ARGS)).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
        // Law 2 — the request it issued keeps its server contract: the refine
        // endpoint URL, POST, and the entity/instruction body (pinned nowhere
        // else — component tests mock this module and never see the body).
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/refine/npc',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ entity: { name: 'X' }, instruction: 'do it' }),
            }),
        );
    });
});