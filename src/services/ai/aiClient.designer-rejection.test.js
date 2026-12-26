// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
// fixpass#96 follow-on family transport contract: the designer exports
// NEVER reject — a network rejection (server down, hiccup) degrades each to
// the same ok:false shape its server path produces (refineEntity/
// dressMapProposal/askAiNarrate are the in-file precedents), so AiDesignerSection's
// send/proposePlan/generate release busy and surface the error strip instead
// of freezing every busy-gated control. The three exports share one lane and
// one consumer, so they share this sibling file (one describe each).
// fixpass#97 follow-on (2026-12-14): clearDesignerConversation — the SEVENTH
// export, the SILENT face — joins the same sibling (one more describe): its
// consumer sets no busy state, so its pre-fix rejection was an UNHANDLED
// PROMISE (the confirm modal's onConfirm discards it) with no error surface.
// Its degrade carries NO code — matching its own server-path ok:false shape
// (the route's 403 is GM-only, not AI-off; fetchAiModels is the codeless
// precedent). The end-to-end UI faces are pinned in
// src/components/campaign-builder/AiDesignerSection.network-rejection.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { designerChat, designerPlan, designerGenerate, clearDesignerConversation } from './aiClient.js';

afterEach(() => {
    vi.restoreAllMocks();
});

describe('designerChat — network rejection degrades to ok:false', () => {
    it('a rejected fetch RESOLVES { ok: false, code: AI_ERROR, error } — never a rejection', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(designerChat({ campaignName: 'test-campaign', message: 'A frost cult' })).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
    });

    it('the degraded path keeps the request shape (chat URL + POST + body)', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new Error('socket hang up')));
        global.fetch = fetchStub;
        await designerChat({ campaignName: 'test-campaign', message: 'A frost cult' });
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/designer/chat',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ message: 'A frost cult' }),
            }),
        );
    });
});

describe('designerPlan — network rejection degrades to ok:false', () => {
    it('a rejected fetch RESOLVES { ok: false, code: AI_ERROR, error } — never a rejection', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(designerPlan({ campaignName: 'test-campaign' })).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
    });

    it('the degraded path keeps the request shape (plan URL + POST)', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new Error('socket hang up')));
        global.fetch = fetchStub;
        await designerPlan({ campaignName: 'test-campaign' });
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/designer/plan',
            expect.objectContaining({ method: 'POST' }),
        );
    });
});

describe('designerGenerate — network rejection degrades to ok:false', () => {
    it('a rejected fetch RESOLVES { ok: false, code: AI_ERROR, error } — never a rejection', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(designerGenerate({ campaignName: 'test-campaign', scope: { scope: 'session' } })).resolves.toEqual({
            ok: false, code: 'AI_ERROR', error: 'Failed to fetch',
        });
    });

    it('the degraded path keeps the request shape (generate URL + POST + body)', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new Error('socket hang up')));
        global.fetch = fetchStub;
        await designerGenerate({ campaignName: 'test-campaign', scope: { scope: 'session' } });
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/designer/generate',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ scope: { scope: 'session' } }),
            }),
        );
    });
});

// fixpass#97 follow-on: the SEVENTH export's silent face. Same lane, same
// consumer — one more describe in this sibling. NO code in the degraded shape:
// clearDesignerConversation's own server path returns { ok:false, error }
// (route 403 = GM-only, 500 = clear failed — neither carries a code), and the
// consumer reads only res.error.
describe('clearDesignerConversation — network rejection degrades to ok:false', () => {
    it('a rejected fetch RESOLVES { ok: false, error } — never a rejection', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(clearDesignerConversation({ campaignName: 'test-campaign' })).resolves.toEqual({
            ok: false, error: 'Failed to fetch',
        });
    });

    it('the degraded path keeps the request shape (clear-conversation URL + POST)', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new Error('socket hang up')));
        global.fetch = fetchStub;
        await clearDesignerConversation({ campaignName: 'test-campaign' });
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/campaigns/test-campaign/ai/designer/clear-conversation',
            expect.objectContaining({ method: 'POST' }),
        );
    });
});
