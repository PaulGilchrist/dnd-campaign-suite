// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
// fixpass#76 follow-on regression face, END-TO-END: the real aiClient
// transport is under test here (only the runtime-hook read is mocked, as in
// AiRefineButton.network-rejection.test.jsx), so the lane proves the whole
// chain — fetch rejects (server down) → the error strip surfaces the
// failure, busy releases (Dress map back from "Thinking…", × and textarea
// live again), and the dialog stays open and recoverable WITHOUT a page
// reload: a retry proposes again. The transport contract itself is pinned
// in src/services/ai/aiClient.dress-rejection.test.js.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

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

afterEach(() => {
    vi.restoreAllMocks();
});

function openWithInstruction(text) {
    fireEvent.click(screen.getByRole('button', { name: /dress "battle arena" with ai/i }));
    fireEvent.change(screen.getByPlaceholderText(/how should this map change/i), { target: { value: text } });
}

describe('AiDressButton — network rejection (fixpass#76 follow-on)', () => {
    it('a rejected fetch surfaces the error and releases busy — no stuck "Thinking…" modal', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        render(<AiDressButton campaignName="test-campaign" map={MAP} />);
        openWithInstruction('trap the throne room');
        fireEvent.click(screen.getByRole('button', { name: /dress map/i }));

        // Busy released: the ask button is back from "Thinking…" (pre-fix the
        // rejection skipped setBusy(false) and it never returned).
        await waitFor(() => expect(screen.getByRole('button', { name: /dress map/i })).toBeTruthy());
        // The degraded ok:false reached the user-facing error strip — no
        // silent fallback, no unhandled rejection left dangling.
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('Failed to fetch');
        // Every control is live again and the dialog stays open for a retry
        // or a clean close — recoverable, no reload.
        expect(screen.getByRole('button', { name: /close ai dress/i }).disabled).toBe(false);
        expect(screen.getByPlaceholderText(/how should this map change/i).disabled).toBe(false);
        expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('after a hiccup the retry proposes again — recovery without a page reload', async () => {
        global.fetch = vi.fn()
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValue({ ok: true, status: 200, json: async () => PROPOSAL });
        render(<AiDressButton campaignName="test-campaign" map={MAP} />);
        openWithInstruction('trap the throne room');

        fireEvent.click(screen.getByRole('button', { name: /dress map/i }));
        await screen.findByRole('alert'); // the hiccup surfaced; busy released
        fireEvent.click(screen.getByRole('button', { name: /dress map/i }));

        // The retry lands a real proposal: preview up, Apply live.
        await waitFor(() => {
            expect(screen.getByText('add chest at 12,8')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /apply to map/i }).disabled).toBe(false);
        });
    });
});