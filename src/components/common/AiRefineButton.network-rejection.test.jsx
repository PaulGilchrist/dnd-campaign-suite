// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
// run2#3066 regression face, END-TO-END: the real aiClient transport is under
// test here (only the runtime-hook read is mocked, as in AiRefineButton.test
// .jsx), so the lane proves the whole chain — fetch rejects (server down) →
// the error strip surfaces the failure, busy releases (Apply back from
// "Thinking…", × and textarea live again), and the dialog stays open and
// recoverable WITHOUT a page reload: a retry applies. The transport contract
// itself is pinned in src/services/ai/aiClient.refine-rejection.test.js.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: () => null,
}));

import AiRefineButton from './AiRefineButton.jsx';

afterEach(() => {
    vi.restoreAllMocks();
});

function openWithInstruction(text) {
    fireEvent.click(screen.getByRole('button', { name: /refine with AI/i }));
    fireEvent.change(screen.getByPlaceholderText(/what should change/i), { target: { value: text } });
}

describe('AiRefineButton — network rejection (run2#3066)', () => {
    it('a rejected fetch surfaces the error and releases busy — no stuck "Thinking…" modal', async () => {
        global.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        render(<AiRefineButton campaignName="test-campaign" kind="npc" entity={{ name: 'X' }} onReplaced={vi.fn()} />);
        openWithInstruction('make him a cult spy');
        fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));

        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('Failed to fetch');
        // Busy released: the Apply label is back from "Thinking…" (getByRole
        // would fail while busy), every control is live again, and the dialog
        // stays open for a retry or a clean close — recoverable, no reload.
        expect(screen.getByRole('button', { name: /apply to form/i }).disabled).toBe(false);
        expect(screen.getByRole('button', { name: /close ai refine/i }).disabled).toBe(false);
        expect(screen.getByPlaceholderText(/what should change/i).disabled).toBe(false);
        expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('after a hiccup the retry applies — recovery without a page reload', async () => {
        const onReplaced = vi.fn();
        global.fetch = vi.fn()
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, replacement: { name: 'X', description: 'Keeps a ledger' } }) });
        render(<AiRefineButton campaignName="test-campaign" kind="npc" entity={{ name: 'X' }} onReplaced={onReplaced} />);
        openWithInstruction('make him a cult spy');

        fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));
        await screen.findByRole('alert'); // the hiccup surfaced; busy released
        fireEvent.click(screen.getByRole('button', { name: /apply to form/i }));

        await waitFor(() => {
            expect(onReplaced).toHaveBeenCalledWith({ name: 'X', description: 'Keeps a ledger' });
            expect(screen.queryByRole('dialog')).toBeNull();
        });
    });
});