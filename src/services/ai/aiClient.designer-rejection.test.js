// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:30:55
// fixpass#96 follow-on family transport contract: the designer exports NEVER
// reject — a network rejection (server down, hiccup) degrades each to the same
// ok:false shape its server path produces (refineEntity/dressMapProposal/
// askAiNarrate are the in-file precedents), so AiDesignerSection's
// send/proposePlan/generate release busy and surface the error strip instead
// of freezing every busy-gated control. fixpass#97 (2026-12-14) added the
// SILENT face — clearDesignerConversation: its consumer sets no busy state, so
// its pre-fix rejection was an UNHANDLED PROMISE (the confirm modal's onConfirm
// discards it) with no error surface; its degrade carries NO code, matching its
// own server-path ok:false shape (the route's 403 is GM-only, not AI-off —
// fetchAiModels is the codeless precedent). The end-to-end UI faces (real
// client: error strip + busy release + retry recovery) are pinned in
// src/components/campaign-builder/AiDesignerSection.network-rejection.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { designerChat, designerPlan, designerGenerate, clearDesignerConversation } from './aiClient.js';

afterEach(() => {
    vi.unstubAllGlobals();
});

// One row per export, one law per row: a rejected fetch RESOLVES the degraded
// shape (never rejects) AND the request it issued keeps its server contract —
// endpoint URL + POST + body. The body shapes are pinned NOWHERE else: the
// component-level stub routes by URL and ignores request opts. The three AI
// faces degrade with code 'AI_ERROR'; the silent face degrades codeless.
const FACES = [
    {
        name: 'designerChat',
        call: () => designerChat({ campaignName: 'test-campaign', message: 'A frost cult' }),
        url: '/api/campaigns/test-campaign/ai/designer/chat',
        init: { method: 'POST', body: JSON.stringify({ message: 'A frost cult' }) },
        degraded: { ok: false, code: 'AI_ERROR', error: 'Failed to fetch' },
    },
    {
        name: 'designerPlan',
        call: () => designerPlan({ campaignName: 'test-campaign' }),
        url: '/api/campaigns/test-campaign/ai/designer/plan',
        init: { method: 'POST' },
        degraded: { ok: false, code: 'AI_ERROR', error: 'Failed to fetch' },
    },
    {
        name: 'designerGenerate',
        call: () => designerGenerate({ campaignName: 'test-campaign', scope: { scope: 'session' } }),
        url: '/api/campaigns/test-campaign/ai/designer/generate',
        init: { method: 'POST', body: JSON.stringify({ scope: { scope: 'session' } }) },
        degraded: { ok: false, code: 'AI_ERROR', error: 'Failed to fetch' },
    },
    {
        name: 'clearDesignerConversation',
        call: () => clearDesignerConversation({ campaignName: 'test-campaign' }),
        url: '/api/campaigns/test-campaign/ai/designer/clear-conversation',
        init: { method: 'POST' },
        degraded: { ok: false, error: 'Failed to fetch' },
    },
];

describe('designer exports — network rejection degrades to ok:false, never rejects', () => {
    it.each(FACES)('$name: a rejected fetch resolves the degraded shape and keeps the request contract', async ({ call, url, init, degraded }) => {
        const fetchStub = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        vi.stubGlobal('fetch', fetchStub);

        await expect(call()).resolves.toEqual(degraded);
        expect(fetchStub).toHaveBeenCalledWith(url, expect.objectContaining(init));
    });
});
