// Combat narration hook (Phase 1, owner decision 2026-12-07) — mode
// persistence, SSE fan-in routing, LIVE-FRAMES-ONLY seeding, the AI→template
// fallback chain, the warm-up fired inside the enabling click, and the cancel
// semantics (mode-off / board-clear / log-clear). speechSynthesis is stubbed
// (jsdom ships none); sseClient + aiClient are mocked so the hook is tested
// against the contracts, not the network.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));
vi.mock('../../services/ai/aiClient.js', () => ({
    askAiNarrate: vi.fn(),
    getAiStatus: vi.fn(),
}));

import { subscribeToSSE } from '../../services/ui/sseClient.js';
import { askAiNarrate, getAiStatus } from '../../services/ai/aiClient.js';
import useNarration from './useNarration.js';

const CAMPAIGN = 'test-campaign';
const CS_KEY = `change-${CAMPAIGN}-combatSummary`;

// jsdom has no speechSynthesis — record every spoken line, auto-end each
// utterance on a microtask (the queue's speak promise then resolves like a
// real browser), and mirror Chrome's cancel() erroring in-flight utterances.
function stubSpeech() {
    const spoken = [];
    let inFlight = [];
    window.speechSynthesis = {
        speak: vi.fn((utterance) => {
            spoken.push(utterance.text);
            inFlight.push(utterance);
            // queueMicrotask is not an eslint global here — a resolved-promise
            // continuation is the same microtask seam.
            Promise.resolve().then(() => {
                const idx = inFlight.indexOf(utterance);
                if (idx !== -1) {
                    inFlight.splice(idx, 1);
                    if (utterance.onend) utterance.onend();
                }
            });
        }),
        cancel: vi.fn(() => {
            inFlight.forEach((u) => { if (u.onerror) u.onerror({ error: 'canceled' }); });
            inFlight = [];
        }),
    };
    vi.stubGlobal('SpeechSynthesisUtterance', class FakeUtterance {
        constructor(text) { this.text = text; this.onend = null; this.onerror = null; }
    });
    return { spoken, synth: window.speechSynthesis };
}

// Latest subscribed handler (the hook re-subscribes on mode switches).
const handler = () => subscribeToSSE.mock.calls.at(-1)[1];

describe('useNarration', () => {
    let errorSpy;
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        stubSpeech();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        askAiNarrate.mockResolvedValue({ ok: true, text: 'AI line.' });
        // REAL /ai/status shape: `reachable` is the nested probe object
        // (server/routes/campaigns-ai.js), never a boolean.
        getAiStatus.mockResolvedValue({ configured: true, mode: 'suggest', endpoint: 'http://localhost:8000/v1', model: 'x', reachable: { reachable: true, models: ['x'], dialect: 'openai' } });
    });
    afterEach(() => {
        errorSpy.mockRestore();
        vi.unstubAllGlobals();
    });

    it('defaults to off and subscribes to NOTHING while off', () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        expect(result.current.mode).toBe('off');
        expect(subscribeToSSE).not.toHaveBeenCalled();
    });

    it('the stored mode survives a remount (per-client UI pref)', () => {
        const first = renderHook(() => useNarration(CAMPAIGN));
        act(() => first.result.current.setNarrationMode('os'));
        expect(localStorage.getItem('narration-mode')).toBe('os');
        first.unmount();
        const second = renderHook(() => useNarration(CAMPAIGN));
        expect(second.result.current.mode).toBe('os');
    });

    it('an invalid stored mode falls back to off (one canonical enum)', () => {
        localStorage.setItem('narration-mode', 'telepathy');
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        expect(result.current.mode).toBe('off');
    });

    it('OS mode speaks template lines from log frames — and NEVER touches the AI lane', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        expect(subscribeToSSE).toHaveBeenCalledWith(CAMPAIGN, expect.any(Function));

        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8, sourceName: 'Goblin' } }));
        act(() => handler()({ key: `log-${CAMPAIGN}-2`, data: { type: 'spell', characterName: 'Gandalf', spellName: 'Fire Bolt', targetName: 'Goblin' } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual([
            'Thorin takes 8 damage from Goblin.',
            'Gandalf casts Fire Bolt on Goblin.',
        ]));
        expect(askAiNarrate).not.toHaveBeenCalled();
    });

    it('non-narratable log frames are silence', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'roll', rollType: 'attack', characterName: 'Thorin', total: 17 } }));
        await act(async () => { await Promise.resolve(); });
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
    });

    it('the first combatSummary frame seeds silently; later seams speak (LIVE-FRAMES-ONLY)', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));

        // Frame 1 — the current board state. Enabling mid-combat must NOT
        // replay it: silence, but last-seen is now armed.
        act(() => handler()({ key: CS_KEY, data: { round: 3, activeCreatureName: 'Goblin', creatures: [{ name: 'Goblin' }] } }));
        await act(async () => { await Promise.resolve(); });
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();

        // Frame 2 — round advance + turn hand-over in one doc: round first,
        // then turn (board order).
        act(() => handler()({ key: CS_KEY, data: { round: 4, activeCreatureName: 'Orc', creatures: [{ name: 'Goblin' }, { name: 'Orc' }] } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual([
            'Round 4.',
            "Orc's turn.",
        ]));
    });

    it('AI mode: the enabling click fires exactly one warm-up + a status check', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        expect(askAiNarrate).toHaveBeenCalledTimes(1);
        expect(askAiNarrate).toHaveBeenCalledWith({ campaignName: CAMPAIGN, event: { type: 'round', round: 1 } });
        expect(getAiStatus).toHaveBeenCalledWith(CAMPAIGN);
        await vi.waitFor(() => expect(result.current.aiReady).toBe(true));
    });

    it('AI mode: a dead endpoint (nested reachable.reachable:false) reads aiReady false (run BT down-face regression)', async () => {
        // The real GET /:c/ai/status answers `reachable` as the probe OBJECT
        // ({reachable:false, reason:'fetch failed'}) — truthy as a whole, so
        // the hook must read the nested flag (useNarration.js, AiStatusBadge
        // pattern). Pinning the boolean shape here is what hid the bug.
        getAiStatus.mockResolvedValue({ configured: true, mode: 'suggest', endpoint: 'http://localhost:9/v1', model: 'capture-mock', reachable: { reachable: false, reason: 'fetch failed' } });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        await vi.waitFor(() => expect(result.current.aiReady).toBe(false));
    });

    it('AI mode: a good model answer speaks (sanitized), the template stays silent', async () => {
        askAiNarrate.mockResolvedValue({ ok: true, text: '**Thorin staggers under the goblin’s blow!**' });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual([
            'Thorin staggers under the goblin’s blow!',
        ]));
        // The warm-up ran; the event line ran — no extra calls.
        expect(askAiNarrate).toHaveBeenCalledTimes(2);
    });

    it('AI failure degrades to the template with a console.error (never silent)', async () => {
        askAiNarrate.mockResolvedValue({ ok: false, code: 'AI_ERROR', error: 'endpoint unreachable' });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual([
            'Thorin takes 8 damage.',
        ]));
        // The warm-up ALSO fails in this test (same mock) and logs its own
        // row — assert the event-line fallback log specifically.
        expect(errorSpy).toHaveBeenCalledWith('[narration] AI line unavailable — template speaks:', 'AI_ERROR');
    });

    it('AI_OFF (campaign AI switched off mid-session) also falls back to templates', async () => {
        askAiNarrate.mockResolvedValue({ ok: false, code: 'AI_OFF' });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'spell', characterName: 'Gandalf', spellName: 'Shield' } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual([
            'Gandalf casts Shield.',
        ]));
    });

    it('an unusable AI line (empty after sanitizing) falls back too', async () => {
        askAiNarrate.mockResolvedValue({ ok: true, text: '```' });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual([
            'Thorin takes 8 damage.',
        ]));
    });

    it('switching off voids an in-flight AI line (generation token — no timers)', async () => {
        const resolvers = [];
        askAiNarrate.mockImplementation(() => new Promise((resolve) => { resolvers.push(resolve); }));
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        await act(async () => { resolvers[0]({ ok: true, text: 'warm.' }); }); // warm-up answered
        expect(resolvers).toHaveLength(1);

        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await act(async () => { await Promise.resolve(); });
        expect(resolvers).toHaveLength(2); // the event line is now in flight

        act(() => result.current.setNarrationMode('off'));
        expect(window.speechSynthesis.cancel).toHaveBeenCalled();

        // The in-flight call answers AFTER the cancel — the generation token
        // voids it; nothing speaks, and no frame is even subscribed anymore.
        await act(async () => { resolvers[1]({ ok: true, text: 'Late line.' }); });
        await act(async () => { await Promise.resolve(); });
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
    });

    it('a cleared board (empty creatures) retires pending narration', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => handler()({ key: CS_KEY, data: { round: 1, activeCreatureName: 'Goblin', creatures: [{ name: 'Goblin' }] } })); // seed
        // Damage queued, then the clear frame lands in the SAME tick — the
        // drain is suspended on its first await, so the cancel wins.
        act(() => {
            handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } });
            handler()({ key: CS_KEY, data: { round: 1, activeCreatureName: 'Goblin', creatures: [] } });
        });
        await act(async () => { await Promise.resolve(); });
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
    });

    it('a log-clear frame (data null) retires pending narration', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => {
            handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } });
            handler()({ key: `log-${CAMPAIGN}-2`, data: null });
        });
        await act(async () => { await Promise.resolve(); });
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
    });

    it('a campaign swap cancels the previous campaign’s in-flight line', async () => {
        const resolvers = [];
        askAiNarrate.mockImplementation(() => new Promise((resolve) => { resolvers.push(resolve); }));
        const { result, rerender } = renderHook(
            ({ campaign }) => useNarration(campaign),
            { initialProps: { campaign: 'campaign-a' } },
        );
        act(() => result.current.setNarrationMode('ai'));
        await act(async () => { resolvers[0]({ ok: true, text: 'warm.' }); }); // warm-up answered
        act(() => handler()({ key: 'log-campaign-a-1', data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await act(async () => { await Promise.resolve(); });
        expect(resolvers).toHaveLength(2); // campaign-a's line is in flight

        rerender({ campaign: 'campaign-b' }); // queue replaced — the old one is cancelled
        await act(async () => { resolvers[1]({ ok: true, text: 'Late line.' }); });
        await act(async () => { await Promise.resolve(); });
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
    });

    it('unmount unsubscribes from the shared SSE lane', () => {
        const unsubscribe = vi.fn();
        subscribeToSSE.mockReturnValue(unsubscribe);
        const { result, unmount } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        unmount();
        expect(unsubscribe).toHaveBeenCalled();
    });

    it('a status check that throws leaves aiReady false (honest unknown face)', async () => {
        getAiStatus.mockRejectedValue(new Error('network'));
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        await vi.waitFor(() => expect(result.current.aiReady).toBe(false));
    });
});
