// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:23:37
// fixpass#96 follow-on family regression faces, END-TO-END: the real aiClient
// transport is under test here (the panel is prop-driven — no hook mocks are
// needed at all; the sibling AiReadinessPanel.test.jsx mocks the whole client,
// so it cannot exercise the degraded shape). Proves the whole chain for BOTH
// stuck-busy faces — fetch rejects (server down) → the degraded ok:false
// reaches the chip's fail branch: the badge leaves "checking…", the Run
// button re-enables (pre-fix `disabled={status === 'checking'}` latched
// forever because the throw skipped the fail branch), and the error text
// rides the hint line. Retry recovers without a remount. The transport
// contracts themselves are pinned in src/services/ai/aiClient.models-rejection.test.js
// and aiClient.referee-rejection.test.js.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

import AiReadinessPanel from './AiReadinessPanel.jsx';

const CFG = { mode: 'suggest', provider: 'ollama', endpoint: 'http://localhost:11434', model: 'llama3.2' };

afterEach(() => {
    vi.unstubAllGlobals();
});

/**
 * The named lane's fetch rejects on the FIRST call, then answers honestly
 * with `retryBody` (the recovery leg). Every other URL resolves inertly —
 * the panel is click-only, so nothing else fires unless a test clicks it.
 */
function stubRejectThen(retrySuffix, retryBody) {
    let calls = 0;
    const fetchFn = vi.fn(async (url) => {
        if (String(url).endsWith(retrySuffix)) {
            calls += 1;
            if (calls === 1) return Promise.reject(new TypeError('Failed to fetch'));
            return { ok: true, status: 200, json: async () => retryBody };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal('fetch', fetchFn);
    return fetchFn;
}

describe('AiReadinessPanel — network rejection (fixpass#96 follow-on family)', () => {
    it('① endpoint check: a rejected probe fails the chip honestly and re-enables Run — no stuck "checking…"', async () => {
        stubRejectThen('/api/ai/models', { ok: true, models: ['llama3.2'] });
        render(<AiReadinessPanel campaignName="test-campaign" aiConfig={CFG} />);

        fireEvent.click(screen.getByRole('button', { name: 'Run a check' }));

        // Pre-fix: the rejection skipped the fail branch — the badge froze on
        // "checking…" and Run stayed disabled (disabled={status === 'checking'}).
        await waitFor(() => expect(screen.getAllByText('fail')).toHaveLength(2)); // ① fail ⇒ ② derives fail
        expect(screen.getByText('Failed to fetch')).toBeInTheDocument(); // the error rides ①'s hint line
        expect(screen.queryByText('checking…')).toBeNull();
        expect(screen.getByRole('button', { name: 'Run a check' })).toBeEnabled();
        expect(screen.getByText('How to start a local model server')).toBeInTheDocument(); // recipes ride the fail state

        // The retry recovers — ① goes green and ② goes green on the listed model.
        fireEvent.click(screen.getByRole('button', { name: 'Run a check' }));
        await waitFor(() => expect(screen.getAllByText('pass')).toHaveLength(2));
    });

    it('③ test ruling: a rejected ask fails the chip with the bounded plain-English tail and re-enables the ask', async () => {
        stubRejectThen('/ai/referee', { ok: true, ruling: { type: 'dice', expression: '1d20+4' } });
        render(<AiReadinessPanel campaignName="test-campaign" aiConfig={CFG} />);

        fireEvent.click(screen.getByRole('button', { name: 'Ask test ruling' }));

        // Pre-fix: the same stuck "checking…" freeze — the throw skipped the
        // fail branch and the ask button stayed disabled forever.
        await waitFor(() => expect(screen.getByText(/the save request failed — nothing was changed\. \(details: Failed to fetch\)/)).toBeInTheDocument());
        expect(screen.getAllByText('fail')).toHaveLength(1); // ③'s badge flips to fail (①/② stay "not checked")
        expect(screen.queryByText('checking…')).toBeNull();
        expect(screen.getByRole('button', { name: 'Ask test ruling' })).toBeEnabled();

        // The retry recovers — the dry-run answer displays.
        fireEvent.click(screen.getByRole('button', { name: 'Ask test ruling' }));
        await waitFor(() => expect(screen.getByText(/Model answered: dice — 1d20\+4/)).toBeInTheDocument());
    });
});
