// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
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

const MODELS_ARGS = { endpoint: 'http://localhost:11434', provider: 'ollama' };

afterEach(() => {
    vi.restoreAllMocks();
});

describe('fetchAiModels — network rejection degrades to ok:false', () => {
    it('a rejected fetch RESOLVES { ok: false, error } — never a rejection', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(fetchAiModels(MODELS_ARGS)).resolves.toEqual({
            ok: false, error: 'Failed to fetch',
        });
    });

    it('the degraded path keeps the request shape (models URL + POST + body)', async () => {
        const fetchStub = vi.fn(() => Promise.reject(new Error('socket hang up')));
        global.fetch = fetchStub;
        await fetchAiModels(MODELS_ARGS);
        expect(fetchStub).toHaveBeenCalledWith(
            '/api/ai/models',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ endpoint: 'http://localhost:11434', provider: 'ollama' }),
            }),
        );
    });
});
