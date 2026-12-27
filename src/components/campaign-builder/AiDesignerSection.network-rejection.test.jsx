// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:25:40
// fixpass#96 follow-on family regression faces, END-TO-END: the real aiClient
// transport is under test here (the sibling AiDesignerSection.test.jsx mocks
// the whole client, so it cannot exercise the degraded shape), with a
// URL-routing fetch stub — the mount lanes (status/conversation) settle
// honestly while the face under test rejects once. Proves the whole chain for
// the three stuck-busy faces — send, proposePlan, generate — the degraded
// ok:false reaches the section's existing error strip, busy releases (pre-fix
// every throw skipped setBusy(false) → the busy-gated buttons froze disabled),
// and a retry recovers without a remount. fixpass#97 follow-on (2026-12-14)
// adds the SILENT face: clearConversation — pre-fix its bare fetch rejected
// into the confirm modal's DISCARDED promise (unhandled rejection, no error
// surface, lane dead); the degrade now lands the existing setError strip. The
// transport contracts themselves are pinned in
// src/services/ai/aiClient.designer-rejection.test.js.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

import AiDesignerSection from './AiDesignerSection.jsx';

const CN = 'c';
const CONVERSATION = { messages: [{ role: 'ai', content: 'What are we building?', at: 1 }] };
const PLAN = { ok: true, scope: { scope: 'session', sessionNumber: 4, storySummary: 'The ferry ambush', entityPlan: [{ kind: 'encounter', count: 1 }] }, savedAt: 7 };
const GENERATED = { ok: true, created: { encounters: 1, npcs: 0, factions: 0, quests: 0, settlements: 0, sessions: 0, maps: 0 }, snapshot: 'c-2026.zip', errors: [] };

afterEach(() => {
    vi.unstubAllGlobals();
});

/**
 * URL-routing transport for the designer lanes. `faces` maps a URL suffix to
 * { rejectOnce?, body }: a face marked rejectOnce rejects its FIRST call (the
 * transport rejection under test) and answers honestly with `body` on every
 * later call (the retry leg). The mount lanes always resolve honestly; any
 * other URL throws, so stray traffic can never silently pass.
 */
function stubDesigner(faces) {
    const calls = {};
    const json = (body) => ({ ok: true, status: 200, json: async () => body });
    const fetchFn = vi.fn(async (url, opts) => {
        const u = String(url);
        if (u.endsWith('/ai/status')) return json({ configured: true });
        if (u.endsWith('/ai/designer/conversation')) return json(CONVERSATION);
        const suffix = Object.keys(faces).find(s => u.endsWith(s));
        if (!suffix) throw new Error(`unexpected designer transport: ${u} ${opts?.method}`);
        calls[suffix] = (calls[suffix] || 0) + 1;
        if (faces[suffix].rejectOnce && calls[suffix] === 1) return Promise.reject(new TypeError('Failed to fetch'));
        return json(faces[suffix].body);
    });
    vi.stubGlobal('fetch', fetchFn);
    return { fetchFn, calls };
}

describe('AiDesignerSection — network rejection (fixpass#96 follow-on family)', () => {
    it('send: a rejected chat fetch surfaces the error and releases busy — the retry lands the reply', async () => {
        const { calls } = stubDesigner({ '/ai/designer/chat': { rejectOnce: true, body: { ok: true, reply: 'Love the cult idea — what is its public face?' } } });
        render(<AiDesignerSection campaignName={CN} />);
        await screen.findByText('What are we building?'); // the conversation rehydrates

        fireEvent.change(screen.getByPlaceholderText('What are we building?'), { target: { value: 'A frost cult' } });
        fireEvent.click(screen.getByRole('button', { name: /send/i }));

        // Pre-fix: the rejection skipped setBusy(false) — no error ever
        // surfaced and every busy-gated control stayed frozen.
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('Failed to fetch');
        expect(screen.getByText('A frost cult')).toBeTruthy(); // the GM message stays in the thread
        // Busy released: Propose (gated on busy) comes back — Send itself is
        // disabled only because the failed send left the composer empty.
        await waitFor(() => expect(screen.getByRole('button', { name: /propose build plan/i })).toBeEnabled());

        // The retry recovers — the reply lands.
        fireEvent.change(screen.getByPlaceholderText('What are we building?'), { target: { value: 'A frost cult, really' } });
        fireEvent.click(screen.getByRole('button', { name: /send/i }));
        await screen.findByText(/public face/);
        expect(screen.queryByRole('alert')).toBeNull(); // the failed attempt's error strip cleared on recovery
        expect(calls['/ai/designer/chat']).toBe(2);
    });

    it('proposePlan: a rejected plan fetch surfaces the error and releases busy — the retry opens the editor', async () => {
        stubDesigner({ '/ai/designer/plan': { rejectOnce: true, body: PLAN } });
        render(<AiDesignerSection campaignName={CN} />);
        await screen.findByText('What are we building?');

        fireEvent.click(screen.getByRole('button', { name: /propose build plan/i }));

        const alert = await screen.findByRole('alert'); // pre-fix: never appeared — busy latched
        expect(alert.textContent).toContain('Failed to fetch');
        await waitFor(() => expect(screen.getByRole('button', { name: /propose build plan/i })).toBeEnabled());

        fireEvent.click(screen.getByRole('button', { name: /propose build plan/i }));
        await screen.findByText('Review the build plan');
        expect(screen.queryByRole('alert')).toBeNull(); // the failed attempt's error strip cleared on recovery
    });

    it('generate: a rejected generate fetch surfaces the error and releases busy — the retry lands the drafts', async () => {
        const { calls } = stubDesigner({
            '/ai/designer/plan': { body: PLAN },
            '/ai/designer/generate': { rejectOnce: true, body: GENERATED },
        });
        const onGenerated = vi.fn();
        render(<AiDesignerSection campaignName={CN} onGenerated={onGenerated} />);
        await screen.findByText('What are we building?');

        fireEvent.click(screen.getByRole('button', { name: /propose build plan/i })); // the plan proposal resolves
        await screen.findByText('Review the build plan');
        fireEvent.click(screen.getByRole('button', { name: /generate drafts/i }));

        const alert = await screen.findByRole('alert'); // pre-fix: never appeared — "Drafting…" froze
        expect(alert.textContent).toContain('Failed to fetch');
        // Busy released: both editor actions come back from the frozen state.
        await waitFor(() => expect(screen.getByRole('button', { name: /generate drafts/i })).toBeEnabled());
        expect(screen.getByRole('button', { name: /back to chat/i })).toBeEnabled();
        expect(onGenerated).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: /generate drafts/i }));
        await screen.findByText(/restore point/);
        expect(screen.queryByRole('alert')).toBeNull(); // the failed attempt's error strip cleared on recovery
        expect(onGenerated).toHaveBeenCalledTimes(1);
        expect(calls['/ai/designer/generate']).toBe(2);
    });

    // fixpass#97 follow-on — the SILENT face (no busy state anywhere in the
    // lane): pre-fix the bare fetch rejected into the confirm modal's
    // DISCARDED promise (onConfirm :496) — an unhandled rejection with no
    // error surface and the conversation untouched. The degrade now lands the
    // EXISTING setError strip (:285) and a retry blanks the ledger.
    it('clearConversation: a rejected clear fetch surfaces the error instead of dying silently — the retry blanks the ledger', async () => {
        const { calls } = stubDesigner({ '/ai/designer/clear-conversation': { rejectOnce: true, body: { ok: true, notes: { storySummary: null, messages: [], plans: [], pendingPlan: null, lastError: null } } } });
        render(<AiDesignerSection campaignName={CN} />);
        await screen.findByText('What are we building?'); // the conversation rehydrates

        fireEvent.click(screen.getByRole('button', { name: /clear designer conversation/i }));
        fireEvent.click(await screen.findByRole('button', { name: /yes, clear/i }));

        const alert = await screen.findByRole('alert'); // pre-fix: never appeared — unhandled rejection
        expect(alert.textContent).toContain('Failed to fetch');
        expect(screen.getByText('What are we building?')).toBeTruthy(); // conversation preserved on failure

        // The retry lands — the ledger blanks and the fresh-campaign empty copy returns.
        fireEvent.click(screen.getByRole('button', { name: /clear designer conversation/i }));
        fireEvent.click(await screen.findByRole('button', { name: /yes, clear/i }));
        await screen.findByText(/tell the AI your story ideas/i);
        expect(screen.queryByRole('alert')).toBeNull(); // the failed attempt's error strip cleared on recovery
        expect(screen.queryByText('What are we building?')).toBeNull();
        expect(calls['/ai/designer/clear-conversation']).toBe(2);
    });
});
