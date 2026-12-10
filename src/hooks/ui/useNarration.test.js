// Combat narration hook (Phase 1+2, owner decisions 2026-12-07) — mode
// persistence, SSE fan-in routing, LIVE-FRAMES-ONLY seeding, the AI→template
// fallback chain, the warm-up fired inside the enabling click, the Phase 2
// voice leg (Kokoro engine up/down × mixed-voice order), and the cancel
// semantics (mode-off / board-clear / log-clear). speechSynthesis is stubbed
// (jsdom ships none); sseClient, aiClient, and the ttsEngine synth/play legs
// are mocked so the hook is tested against the contracts, not the network.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));
vi.mock('../../services/ai/aiClient.js', () => ({
    askAiNarrate: vi.fn(),
    getAiStatus: vi.fn(),
}));
// The campaign aiConfig read (the derived narration budget's source): the
// AiRefineButton.test pattern — tests drive the stored config directly.
const runtime = vi.hoisted(() => ({ aiConfig: null }));
vi.mock('../runtime/useRuntimeState.js', () => ({
    useRuntimeValue: () => runtime.aiConfig,
}));
// Phase 2: the engine legs are mocked (prefs stay REAL — readTtsPrefs/writeTtsPrefs
// ride the localStorage the setup mocks). Per-test overrides decide whether
// Kokoro is up; the beforeEach default is engine-DOWN so the Phase 1 tests
// ride the unchanged OS-voice fallback leg.
vi.mock('../../services/ui/ttsEngine.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        synthesizeSpeech: vi.fn(),
        playWav: vi.fn(),
        stopCurrentSpeech: vi.fn(),
        primeAudioContext: vi.fn(),
    };
});

import { subscribeToSSE } from '../../services/ui/sseClient.js';
import { askAiNarrate, getAiStatus } from '../../services/ai/aiClient.js';
import { synthesizeSpeech, playWav, stopCurrentSpeech, primeAudioContext, writeTtsPrefs } from '../../services/ui/ttsEngine.js';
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
        runtime.aiConfig = null;
        stubSpeech();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        askAiNarrate.mockResolvedValue({ ok: true, text: 'AI line.' });
        // REAL /ai/status shape: `reachable` is the nested probe object
        // (server/routes/campaigns-ai.js), never a boolean.
        getAiStatus.mockResolvedValue({ configured: true, mode: 'suggest', endpoint: 'http://localhost:8000/v1', model: 'x', reachable: { reachable: true, models: ['x'], dialect: 'openai' } });
        // Phase 2 default: engine DOWN — the AI-mode lines ride the OS-voice
        // fallback (the Phase 1 behavior the existing tests pin).
        synthesizeSpeech.mockResolvedValue({ ok: false, code: 'TTS_ERROR', error: 'engine down' });
        playWav.mockResolvedValue(false);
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
        expect(askAiNarrate).toHaveBeenCalledWith({ campaignName: CAMPAIGN, event: { type: 'round', round: 1 }, aiConfig: null });
        expect(getAiStatus).toHaveBeenCalledWith(CAMPAIGN);
        await vi.waitFor(() => expect(result.current.aiReady).toBe(true));
    });

    it('the campaign aiConfig threads into every narrate call (derived timeout budget, run BU)', async () => {
        runtime.aiConfig = { mode: 'suggest', provider: 'openai', endpoint: 'http://localhost:8000/v1', model: 'x', timeoutMs: 8000 };
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await vi.waitFor(() => expect(askAiNarrate).toHaveBeenCalledTimes(2)); // warm-up + event
        for (const call of askAiNarrate.mock.calls) {
            expect(call[0].aiConfig).toEqual(runtime.aiConfig);
        }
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

    it('a `Combat board cleared:` automation row mid-burst retires the queue (run BT fix)', async () => {
        // The initiative Clear ceremony re-bakes the 15-PC skeleton board, so
        // the combatSummary seam never presents creatures:[] — the audit row
        // is the retire signal (parity with the log-clear null-frame above).
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => {
            for (let i = 1; i <= 5; i++) {
                handler()({ key: `log-${CAMPAIGN}-hp-${i}`, data: { type: 'hp_change', targetName: `Hero${i}`, delta: -3 } });
            }
            handler()({
                key: `log-${CAMPAIGN}-clear`,
                data: {
                    type: 'automation',
                    automationType: 'new_combat_board_clear',
                    characterName: 'Campaign',
                    description: 'Combat board cleared: 1 monster evicted.',
                },
            });
        });
        await act(async () => { await Promise.resolve(); });
        // Fewer than all 5 burst lines speak (the in-flight one may finish —
        // parity with the log-clear class), and the audit row itself is silent.
        expect(window.speechSynthesis.speak.mock.calls.length).toBeLessThan(5);
        expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)
            .some(t => t.includes('Combat board cleared'))).toBe(false);
    });

    it('a non-clear automation row is silent and does NOT retire the queue', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        act(() => handler()({
            key: `log-${CAMPAIGN}-2`,
            data: { type: 'automation', automationType: 'attack_of_opportunity', characterName: 'Goblin', description: 'Goblin takes an opportunity attack.' },
        }));
        act(() => handler()({ key: `log-${CAMPAIGN}-3`, data: { type: 'spell', characterName: 'Gandalf', spellName: 'Shield' } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual([
            'Thorin takes 8 damage.',
            'Gandalf casts Shield.',
        ]));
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

    // ── Phase 2: the Kokoro voice leg ──────────────────────────────────────

    it('the enabling click primes Web Audio + fires exactly one engine probe ("ok", discarded)', async () => {
        synthesizeSpeech.mockResolvedValue({ ok: true, buffer: new ArrayBuffer(8) });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        expect(primeAudioContext).toHaveBeenCalledTimes(1);
        expect(synthesizeSpeech).toHaveBeenCalledTimes(1);
        expect(synthesizeSpeech).toHaveBeenCalledWith(expect.objectContaining({ text: 'ok' }));
        await vi.waitFor(() => expect(result.current.ttsReady).toBe(true));
        expect(playWav).not.toHaveBeenCalled(); // the probe buffer is never spoken
    });

    it('engine DOWN probe ⇒ ttsReady false + a logged probe failure (never silent)', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        await vi.waitFor(() => expect(result.current.ttsReady).toBe(false));
        expect(errorSpy).toHaveBeenCalledWith('[narration] Kokoro probe:', 'engine down');
    });

    it('popover Save re-probes the SAVED endpoint/voice and flips ttsReady (run BU stale-face backlog)', async () => {
        // beforeEach default: engine DOWN → the enabling-click probe flips
        // ttsReady false. NarrationControl's Save then persists new prefs and
        // calls the hook's probeTtsEngine — the SAME one-shot the enabling
        // click fires, against the just-saved prefs, updating the SAME
        // readiness state the tooltip reads (no second channel).
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        await vi.waitFor(() => expect(result.current.ttsReady).toBe(false));
        expect(synthesizeSpeech).toHaveBeenCalledTimes(1); // the enable-click probe

        writeTtsPrefs({ endpoint: 'http://localhost:9999/v1', voice: 'bm_george' });
        synthesizeSpeech.mockResolvedValue({ ok: true, buffer: new ArrayBuffer(8) });
        act(() => result.current.probeTtsEngine());
        expect(synthesizeSpeech).toHaveBeenCalledTimes(2); // exactly ONE probe per Save
        expect(synthesizeSpeech).toHaveBeenLastCalledWith({
            endpoint: 'http://localhost:9999/v1',
            voice: 'bm_george',
            text: 'ok',
        });
        await vi.waitFor(() => expect(result.current.ttsReady).toBe(true));
        expect(playWav).not.toHaveBeenCalled(); // the probe buffer is discarded, never spoken
    });

    it('AI mode + engine up: the resolved line speaks through Kokoro — the OS voice stays untouched', async () => {
        const buffer = new ArrayBuffer(8);
        synthesizeSpeech
            .mockResolvedValueOnce({ ok: true, buffer: new ArrayBuffer(4) }) // probe — discarded
            .mockResolvedValue({ ok: true, buffer });
        playWav.mockResolvedValue(true);
        askAiNarrate.mockResolvedValue({ ok: true, text: 'Thorin staggers under the blow!' });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await vi.waitFor(() => expect(playWav).toHaveBeenCalledWith(buffer));
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
        // The words lane still rode Phase 1's narrate route.
        expect(askAiNarrate).toHaveBeenCalledWith({
            campaignName: CAMPAIGN,
            event: { type: 'damage', targetName: 'Thorin', amount: 8 },
            aiConfig: null,
        });
    });

    it('AI mode + engine down: the OS voice speaks the SAME resolved AI line + honest console.error', async () => {
        askAiNarrate.mockResolvedValue({ ok: true, text: 'Thorin staggers under the blow!' });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual([
            'Thorin staggers under the blow!',
        ]));
        expect(playWav).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith('[narration] Kokoro engine unavailable — OS voice speaks:', 'engine down');
        await vi.waitFor(() => expect(result.current.ttsReady).toBe(false));
    });

    it('a decode failure (playWav false) still speaks the line through the OS voice', async () => {
        const buffer = new ArrayBuffer(8);
        synthesizeSpeech
            .mockResolvedValueOnce({ ok: true, buffer: new ArrayBuffer(4) })
            .mockResolvedValue({ ok: true, buffer });
        playWav.mockResolvedValue(false);
        askAiNarrate.mockResolvedValue({ ok: true, text: 'AI line.' });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual(['AI line.']));
        expect(playWav).toHaveBeenCalledWith(buffer);
    });

    it('OS TTS mode NEVER touches the engine — even with it up (zero Kokoro traffic)', async () => {
        synthesizeSpeech.mockResolvedValue({ ok: true, buffer: new ArrayBuffer(8) });
        playWav.mockResolvedValue(true);
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await vi.waitFor(() => expect(window.speechSynthesis.speak.mock.calls.map(([u]) => u.text)).toEqual([
            'Thorin takes 8 damage.',
        ]));
        expect(synthesizeSpeech).not.toHaveBeenCalled();
        expect(playWav).not.toHaveBeenCalled();
    });

    it('mixed voices keep board order: a Kokoro line completes before the next OS-voice line starts', async () => {
        const order = [];
        synthesizeSpeech
            .mockResolvedValueOnce({ ok: true, buffer: new ArrayBuffer(4) }) // probe — discarded
            .mockResolvedValueOnce({ ok: true, buffer: new ArrayBuffer(8) }) // event 1 — Kokoro
            .mockResolvedValue({ ok: false, code: 'TTS_ERROR', error: 'engine down' }); // event 2+ — OS
        playWav.mockImplementation(async () => { order.push('kokoro'); return true; });
        const origSpeak = window.speechSynthesis.speak.getMockImplementation();
        window.speechSynthesis.speak.mockImplementation((u) => { order.push(`os:${u.text}`); return origSpeak(u); });
        askAiNarrate
            .mockResolvedValueOnce({ ok: true, text: 'warm.' })
            .mockResolvedValueOnce({ ok: true, text: 'First line.' })
            .mockResolvedValue({ ok: true, text: 'Second line.' });

        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } }));
        await vi.waitFor(() => expect(order).toEqual(['kokoro']));
        act(() => handler()({ key: `log-${CAMPAIGN}-2`, data: { type: 'spell', characterName: 'Gandalf', spellName: 'Shield' } }));
        await vi.waitFor(() => expect(order).toEqual(['kokoro', 'os:Second line.']));
    });

    it('mode-off stops BOTH voice lanes (engine buffer + OS queue)', () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => result.current.setNarrationMode('off'));
        expect(stopCurrentSpeech).toHaveBeenCalled();
        expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    });

    // ── Travel narration (travel-narration plan, 2026-12-09 program) ───────

    const travelRow = (n, extra) => ({
        key: `log-${CAMPAIGN}-${n}`,
        data: { type: 'travel', terrain: 'plains', weather: 'Clear', ...extra },
    });
    const spokenLines = () => window.speechSynthesis.speak.mock.calls.map(([u]) => u.text);

    it('travel advances ride the density law: terrain entry, held hexes, every-3rd seam', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));

        // First advance — terrain memory seeds, entry line speaks.
        act(() => handler()(travelRow(1, { action: 'advance' })));
        await vi.waitFor(() => expect(spokenLines()).toEqual(['You cross into the plains.']));

        // Two more plains hexes hold (the density law).
        act(() => handler()(travelRow(2, { action: 'advance' })));
        act(() => handler()(travelRow(3, { action: 'advance' })));
        await act(async () => { await Promise.resolve(); });
        expect(spokenLines()).toHaveLength(1);

        // The 3rd plain advance speaks.
        act(() => handler()(travelRow(4, { action: 'advance' })));
        await vi.waitFor(() => expect(spokenLines()).toEqual([
            'You cross into the plains.',
            'You press on across the plains.',
        ]));
    });

    it('a terrain change mid-march speaks immediately (from→to)', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => handler()(travelRow(1, { action: 'advance' })));
        await vi.waitFor(() => expect(spokenLines()).toEqual(['You cross into the plains.']));
        act(() => handler()(travelRow(2, { action: 'advance', terrain: 'forest' })));
        await vi.waitFor(() => expect(spokenLines()).toEqual([
            'You cross into the plains.',
            'The plains gives way to forest.',
        ]));
    });

    it('advance_with_event / event_accept / camp / arrival / weather always speak', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => {
            handler()(travelRow(1, { action: 'advance_with_event', eventType: 'combat', eventTitle: 'Wolves on the Hunt' }));
            handler()(travelRow(2, { action: 'event_accept', eventType: 'npc', eventTitle: 'Travelling Merchant' }));
            handler()(travelRow(3, { action: 'camp', weather: 'Storm' }));
            handler()(travelRow(4, { action: 'extreme_weather', weather: 'Extreme' }));
            handler()(travelRow(5, { action: 'arrived' }));
        });
        await vi.waitFor(() => expect(spokenLines()).toEqual([
            'Something stirs on the road: Wolves on the Hunt.',
            'The party rises to meet it: Travelling Merchant.',
            'You make camp.',
            'Extreme weather halts the journey.',
            'You reach your destination.',
        ]));
    });

    it('non-seam travel rows (skip/reroll/forced_march) are silence', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => {
            handler()(travelRow(1, { action: 'event_skip' }));
            handler()(travelRow(2, { action: 'event_reroll' }));
            handler()(travelRow(3, { action: 'forced_march' }));
        });
        await act(async () => { await Promise.resolve(); });
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
    });

    it('travel speech and combat speech share the lane without interference', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => {
            handler()({ key: `log-${CAMPAIGN}-1`, data: { type: 'hp_change', targetName: 'Thorin', delta: -8 } });
            handler()(travelRow(2, { action: 'advance' }));
            handler()({ key: `log-${CAMPAIGN}-3`, data: { type: 'spell', characterName: 'Gandalf', spellName: 'Shield' } });
        });
        await vi.waitFor(() => expect(spokenLines()).toEqual([
            'Thorin takes 8 damage.',
            'You cross into the plains.',
            'Gandalf casts Shield.',
        ]));
    });

    it('AI mode speaks travel descriptors through the narrate lane', async () => {
        askAiNarrate.mockResolvedValue({ ok: true, text: 'The road bends toward the hills.' });
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('ai'));
        act(() => handler()(travelRow(1, { action: 'advance', terrain: 'hills' })));
        await vi.waitFor(() => expect(askAiNarrate).toHaveBeenCalledWith({
            campaignName: CAMPAIGN,
            event: { type: 'terrain', terrain: 'hills' },
            aiConfig: null,
        }));
        await vi.waitFor(() => expect(spokenLines()).toEqual(['The road bends toward the hills.']));
    });

    it('a map-deactivate frame retires pending travel narration + reseeds the density law', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        // A queued travel line + the deactivate frame in the SAME tick — the
        // retire wins (the board-clear analog).
        act(() => {
            handler()(travelRow(1, { action: 'advance' }));
            handler()({ key: `map-activate-${CAMPAIGN}`, data: { activeMap: null } });
        });
        await act(async () => { await Promise.resolve(); });
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
        // Reseeded: the next trip's first advance speaks the entry line again
        // (no stale terrain memory from the retired trip).
        act(() => handler()(travelRow(2, { action: 'advance', terrain: 'forest' })));
        await vi.waitFor(() => expect(spokenLines()).toEqual(['You cross into the forest.']));
    });

    it('a map-ACTIVATE frame never retires (only the null/deactivate seam)', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => {
            handler()({ key: `map-activate-${CAMPAIGN}`, data: { activeMap: 'wilds' } });
            handler()(travelRow(1, { action: 'advance' }));
        });
        await vi.waitFor(() => expect(spokenLines()).toEqual(['You cross into the plains.']));
    });

    it('a log-clear frame retires travel narration AND reseeds the density law', async () => {
        const { result } = renderHook(() => useNarration(CAMPAIGN));
        act(() => result.current.setNarrationMode('os'));
        act(() => {
            handler()(travelRow(1, { action: 'advance' }));
            handler()({ key: `log-${CAMPAIGN}-2`, data: null });
        });
        await act(async () => { await Promise.resolve(); });
        expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
        // Reseeded after the table reset: same terrain speaks the entry line.
        act(() => handler()(travelRow(3, { action: 'advance' })));
        await vi.waitFor(() => expect(spokenLines()).toEqual(['You cross into the plains.']));
    });
});
