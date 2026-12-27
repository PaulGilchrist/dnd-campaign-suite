// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:42:53
// fixpass#96 follow-on family transport contract: fetchAiModels NEVER rejects
// — a network rejection (server down, hiccup) degrades to the same
// { ok: false, error } shape the server path produces (this export's JSDoc
// contract carries no `code`, unlike the referee/director lanes), so BOTH
// consumer faces surface: AiReadinessPanel's runEndpoint chip leaves
// "checking…" for an honest fail, and AiConfigRow's probe effect reaches its
// existing setModelError(r.error) branch instead of going silent. The
// end-to-end readiness face is pinned in
// src/components/campaign-admin/AiReadinessPanel.network-rejection.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchAiModels } from './aiClient.js';

afterEach(() => {
    vi.unstubAllGlobals();
});

// One row per export, one law per row: a rejected fetch RESOLVES the degraded
// shape (never rejects) AND the request it issued keeps its server contract —
// models URL + POST + body. Both were previously split across two tests that
// exercised the same rejected-fetch path; the body shape is pinned NOWHERE
// else (the component-level stubs mock the aiClient module itself, so the
// real fetch's URL/method/body are never inspected there).
const FACES = [
    {
        name: 'fetchAiModels',
        call: () => fetchAiModels({ endpoint: 'http://localhost:11434', provider: 'ollama' }),
        url: '/api/ai/models',
        init: { method: 'POST', body: JSON.stringify({ endpoint: 'http://localhost:11434', provider: 'ollama' }) },
        degraded: { ok: false, error: 'Failed to fetch' },
    },
];

describe('fetchAiModels — network rejection degrades to ok:false, never rejects', () => {
    it.each(FACES)('$name: a rejected fetch resolves the degraded shape and keeps the request contract', async ({ call, url, init, degraded }) => {
        const fetchStub = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        vi.stubGlobal('fetch', fetchStub);

        await expect(call()).resolves.toEqual(degraded);
        expect(fetchStub).toHaveBeenCalledWith(url, expect.objectContaining(init));
    });
});
