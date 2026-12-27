// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:25:47
// fixpass#76 follow-on regression face, END-TO-END: the real aiClient
// transport is under test here (only the runtime-hook read is mocked, as in
// AiRefineButton.network-rejection.test.jsx), so this lane proves the whole
// recovery chain — fetch rejects (server down) → the degraded ok:false
// reaches the user-facing error strip, busy releases ("Dress map" returns
// from "Thinking…", × and textarea live again), the dialog stays open and
// recoverable WITHOUT a page reload, and the retry really re-proposes. The
// transport contract itself is pinned in
// src/services/ai/aiClient.dress-rejection.test.js; the mocked-client ok:false
// error-strip face is pinned in AiDressButton.test.jsx ("dress errors
// surface inline…") — neither is re-proven here.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    // A configured aiConfig — the ask gate (aiLive) must be open for the
    // transport lane to be reachable at all.
    useRuntimeValue: () => ({ endpoint: 'http://localhost:11434/v1', model: 'stub-llm', mode: 'suggest' }),
}));

import AiDressButton from './AiDressButton.jsx';

const MAP = { name: 'Battle Arena', fileName: 'battle-arena.json', slug: 'battle-arena' };
const PROPOSAL = {
    ok: true,
    map: 'battle-arena',
    ops: [{ op: 'add', target: 'item', item: { type: 'chest' }, gridX: 12, gridY: 8 }],
    preview: ['add chest at 12,8', 'remove torch-0-2-4'],
    updated: { name: 'battle-arena', draft: true, placedItems: [] },
};

describe('AiDressButton — network rejection (fixpass#76 follow-on)', () => {
    it('a rejected fetch surfaces the error and releases busy, then the retry re-proposes — recovery without a page reload', async () => {
        global.fetch = vi.fn()
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValue({ ok: true, status: 200, json: async () => PROPOSAL });
        render(<AiDressButton campaignName="test-campaign" map={MAP} />);

        fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
        fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: 'trap the throne room' } });
        fireEvent.click(screen.getByRole('button', { name: /dress map/i }));

        // Phase 1 — the hiccup: busy released (pre-fix the rejection skipped
        // setBusy(false) and "Thinking…" never returned), the degraded ok:false
        // reached the user-facing error strip — no silent fallback, no dangling
        // rejection — and every control is live again with the dialog still
        // open: recoverable, no reload.
        await waitFor(() => expect(screen.getByRole('button', { name: /dress map/i })).toBeInTheDocument());
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('Failed to fetch');
        expect(screen.getByRole('button', { name: /close ai dress/i }).disabled).toBe(false);
        expect(screen.getByPlaceholderText(/how should this map change/i).disabled).toBe(false);
        expect(screen.getByRole('dialog')).toBeInTheDocument();

        // Phase 2 — the retry lands a real proposal: preview up, Apply live,
        // and the stale error strip gone beside it.
        fireEvent.click(screen.getByRole('button', { name: /dress map/i }));
        await waitFor(() => {
            expect(screen.getByText('add chest at 12,8')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /apply to map/i }).disabled).toBe(false);
            expect(screen.queryByRole('alert')).toBeNull();
        });
    });
});