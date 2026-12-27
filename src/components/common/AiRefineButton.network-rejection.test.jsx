// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:43:24
// run2#3066 regression face, END-TO-END: the real aiClient transport is under
// test here (only the runtime-hook read is mocked, as in AiRefineButton.test
// .jsx), so one pass proves the whole recovery chain — fetch rejects (server
// down) → the degraded ok:false reaches the error strip and busy releases
// (Apply back from "Thinking…", × and textarea live again), the dialog stays
// open and recoverable WITHOUT a page reload, and the retry really re-sends:
// the proposal applies and the stale error strip is gone with the dialog.
// The transport contract itself is pinned in
// src/services/ai/aiClient.refine-rejection.test.js; the mocked-client
// ok:false error-strip face is pinned in AiRefineButton.test.jsx — neither
// is re-proven here.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: () => null,
}));

import AiRefineButton from './AiRefineButton.jsx';

afterEach(() => {
    // Restores setup.js's inert fetch stub — the per-test mock never leaks.
    vi.unstubAllGlobals();
});

describe('AiRefineButton — network rejection (run2#3066)', () => {
    it('a rejected fetch surfaces the error and releases busy; the retry re-sends and applies — recovery without a page reload', async () => {
        const onReplaced = vi.fn();
        const fetchMock = vi.fn()
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, replacement: { name: 'X', description: 'Keeps a ledger' } }) });
        vi.stubGlobal('fetch', fetchMock);
        render(<AiRefineButton campaignName="test-campaign" kind="npc" entity={{ name: 'X' }} onReplaced={onReplaced} />);

        fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
        fireEvent.change(screen.getByPlaceholderText(/what should change/i), { target: { value: 'make him a cult spy' } });
        fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));

        // Phase 1 — the hiccup: busy released (pre-fix the rejection skipped
        // setBusy(false) and "Thinking…" never returned — the Apply getByRole
        // would fail while the label is still "Thinking…"), the degraded
        // ok:false reached the error strip, every control is live again with
        // the dialog still open (recoverable, no reload), and the failed ask
        // never reached the caller's form.
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('Failed to fetch');
        expect(screen.getByRole('button', { name: /apply to form/i }).disabled).toBe(false);
        expect(screen.getByRole('button', { name: /close ai refine/i }).disabled).toBe(false);
        expect(screen.getByPlaceholderText(/what should change/i).disabled).toBe(false);
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(onReplaced).not.toHaveBeenCalled();

        // Phase 2 — the retry really re-sends (fetch called twice, not a
        // client-side replay) and lands: the proposal applies, the dialog
        // collapses, and the failed attempt's error strip is gone.
        fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));
        await waitFor(() => {
            expect(onReplaced).toHaveBeenCalledWith({ name: 'X', description: 'Keeps a ledger' });
            expect(screen.queryByRole('dialog')).toBeNull();
        });
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(screen.queryByRole('alert')).toBeNull();
    });
});