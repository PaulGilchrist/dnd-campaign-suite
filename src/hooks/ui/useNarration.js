// Spoken narration hook (combat Phase 1+2, owner decisions 2026-12-07; travel
// extension per the travel-narration plan, 2026-12-09 program) — owns the
// per-client narration mode, the shared-SSE event fan-in, the AI-lane call
// with its template fallback, and the voice output: OS TTS mode speaks
// templates through speechSynthesis; AI TTS mode speaks AI/template lines
// through the Kokoro engine (ttsEngine) with a per-line OS-voice degradation.
// Pure logic lives in src/services/ui/narrationService.js; the voice engine
// in src/services/ui/ttsEngine.js; the control UI is
// src/components/initiative/NarrationControl.jsx (shared by the initiative
// tracker AND the travel panel via its `scope` prop — one global mode).
//
// Laws honored here:
//  - ONE shared SSE connection per campaign: subscribeToSSE only (never
//    `new EventSource`) — this handler joins the existing fan-out.
//  - LIVE-FRAMES-ONLY: the first combatSummary frame after (re)subscribe
//    seeds last-seen state silently — enabling mid-combat never replays it.
//  - No game-state timers: the AI bound is an AbortController fetch timeout
//    inside askAiNarrate (derived from the campaign aiConfig via the shared
//    narrationTimeoutMs) and the synthesis bound inside synthesizeSpeech
//    (allowed category); the warm-up + engine probe are one-shots fired
//    inside the enabling click (user gesture — it also satisfies the browser
//    autoplay policy for speechSynthesis AND Web Audio).
//  - The mode is a per-client UI pref (localStorage, theme/initiative-tv
//    precedent) — NOT game state; nothing here is written to the runtime
//    store or mirrored to other clients. DEFAULT POLICY (owner directive
//    2027-01-02 — sound is ON by default): no stored choice resolves to 'os'
//    and a one-shot probe promotes the session to 'ai' when the campaign's
//    model is available AND selected; any explicit choice (incl. 'off') wins.
//  - OS TTS mode never touches the TTS engine (zero Kokoro traffic — the
//    mode stays deterministic; pinned by tests).

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { subscribeToSSE } from '../../services/ui/sseClient.js';
import { askAiNarrate, getAiStatus } from '../../services/ai/aiClient.js';
import { useRuntimeValue } from '../runtime/useRuntimeState.js';
import { isMasterMuted, subscribeMasterMute } from '../../services/ui/soundMaster.js';
import {
    readTtsPrefs,
    synthesizeSpeech,
    playWav,
    stopCurrentSpeech,
    primeAudioContext,
    getNarrationVolume,
} from '../../services/ui/ttsEngine.js';
import {
    NARRATION_MODES,
    createNarrationQueue,
    narrateEventFromLogEntry,
    narrateSeamsFromCombatSummary,
    travelNarrationStep,
    FRESH_TRAVEL_DENSITY,
    buildTemplateSentence,
    sanitizeAiLine,
    isBoardClearLogEntry,
} from '../../services/ui/narrationService.js';

const MODE_STORAGE_KEY = 'narration-mode';

// NULL when the user has NEVER chosen (the honest unset) — the default policy
// (owner directive 2027-01-02: sound is ON by default) resolves an unset mode
// to 'os' and lets the AI-availability probe in useNarration promote the
// session to 'ai' when the campaign's model is available AND selected. An
// explicit stored choice — 'off' included — always wins.
function readStoredMode() {
    try {
        const stored = localStorage.getItem(MODE_STORAGE_KEY);
        return NARRATION_MODES.includes(stored) ? stored : null;
    } catch {
        return null;
    }
}

// The OS voice lane. jsdom has no speechSynthesis — the guard keeps tests
// (and any exotic environment) honest instead of throwing; real browsers
// always have it, and the enabling click is the autoplay-policy gesture.
// Ctor resolved off `window` (the bare global trips no-undef in eslint).
function speakWithOsVoice(text) {
    return new Promise((resolve) => {
        const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
        const Utterance = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : null;
        if (!synth || typeof Utterance !== 'function' || !text) {
            resolve();
            return;
        }
        const utterance = new Utterance(text);
        // The per-client narration volume (owner feedback 2027-01-01 mixing
        // ask) — read at speak time, so the knob takes effect on the NEXT
        // line; the Kokoro lane stamps the same pref in ttsEngine.playWav.
        utterance.volume = getNarrationVolume();
        utterance.onend = () => resolve();
        utterance.onerror = () => resolve();
        synth.speak(utterance);
    });
}

// log-* frames: one entry → at most one descriptor. data null = the log was
// cleared — the table reset, pending narration retires (travel density state
// reseeds with it). A `Combat board cleared:` audit row (any of the three
// board-wipe producers) is a retire point too: the initiative Clear re-bakes
// the 15-PC skeleton, so the combatSummary seam never shows an empty board —
// this row is the cancel signal the log lane carries (run BT law). The row
// itself stays silent. Travel rows (type:'travel') ride the travel seam —
// the density law owns their gate; every other narratable row is the combat
// set (narrateEventFromLogEntry).
function narrateLogFrame(event, queue, travelSeams) {
    if (event.data === null) {
        queue.cancelAll();
        travelSeams.reset();
        return;
    }
    if (isBoardClearLogEntry(event.data)) {
        queue.cancelAll();
        return;
    }
    if (event.data && typeof event.data === 'object' && event.data.type === 'travel') {
        travelSeams.handle(event.data);
        return;
    }
    const descriptor = narrateEventFromLogEntry(event.data);
    if (descriptor) queue.push(descriptor);
}

// Travel log rows → spoken descriptors through the pure density step
// (narrationService.travelNarrationStep). The hook owns the state bag; the
// closure is recreated on every subscribe, so (re)enabling mid-trip seeds the
// terrain memory fresh — the travel analog of the combatSummary
// LIVE-FRAMES-ONLY law. `reset()` is the retire seam (log clear / campaign
// swap / map deactivate).
function createTravelSeams(queue) {
    let state = FRESH_TRAVEL_DENSITY;
    return {
        handle(entry) {
            const step = travelNarrationStep(state, entry);
            state = step.state;
            for (const descriptor of step.events) queue.push(descriptor);
        },
        reset() {
            state = FRESH_TRAVEL_DENSITY;
        },
    };
}

// combatSummary frames → round/turn seams, carrying the LIVE-FRAMES-ONLY
// seeding law: the first frame after (re)subscribe seeds last-seen state
// silently — enabling mid-combat never replays the current board as events.
function createCombatSummarySeams(queue) {
    let seeded = false;
    let lastRound = null;
    let lastActive = '';
    return (doc) => {
        if (doc === null) {
            // Key deleted (Admin clear family) — full retire + reseed.
            queue.cancelAll();
            seeded = false;
            lastRound = null;
            lastActive = '';
            return;
        }
        if (!seeded) {
            seeded = true;
            lastRound = typeof doc.round === 'number' ? doc.round : null;
            lastActive = typeof doc.activeCreatureName === 'string' ? doc.activeCreatureName : '';
            return;
        }
        const creatures = Array.isArray(doc.creatures) ? doc.creatures : [];
        if (creatures.length === 0) {
            // Cleared board retires pending narration (the victory seam already
            // spoke through the log lane); last-seen stays so a NEW combat's
            // round-1/first-turn seams still announce.
            queue.cancelAll();
            return;
        }
        for (const seam of narrateSeamsFromCombatSummary({ round: lastRound, activeCreatureName: lastActive }, doc)) {
            queue.push(seam);
        }
        lastRound = typeof doc.round === 'number' ? doc.round : null;
        lastActive = typeof doc.activeCreatureName === 'string' ? doc.activeCreatureName : '';
    };
}

export default function useNarration(campaignName) {
    // Default policy (owner directive 2027-01-02 — sound is ON by default):
    // no stored choice ⇒ 'os' (the OS voice speaks), promoted to 'ai' by the
    // availability probe below when the campaign's model is available AND
    // selected. userChosenRef marks ANY explicit choice (stored at mount or
    // clicked later) — the promotion never overrides one.
    const [mode, setMode] = useState(() => readStoredMode() ?? 'os');
    const userChosenRef = useRef(readStoredMode() !== null);
    // null = not checked this session; true/false = last getAiStatus verdict.
    const [aiReady, setAiReady] = useState(null);
    // Phase 2 engine face: null = not probed this session; true/false = last
    // Kokoro verdict (probed on the enabling click + on every popover Save +
    // refreshed after every synthesis — never a polling timer).
    const [ttsReady, setTtsReady] = useState(null);
    // Master mute (owner ask 2027-01-02): the per-device "no sound from THIS
    // machine" gate. Reactive here because the voice lanes must CANCEL pending
    // lines and drop the SSE subscription the moment it flips (the delay-echo
    // remedy), and re-subscribe on unmute — a bare localStorage read could not
    // notify this hook. audioCues/SoundPlayer read the pref synchronously.
    const [masterMuted, setMasterMutedLive] = useState(isMasterMuted);
    useEffect(() => subscribeMasterMute((muted) => setMasterMutedLive(muted)), []);
    const modeRef = useRef(mode);
    // One-shot ENGINE probe (no timers): synthesizes a throwaway sentence to
    // drive the control's honest engine face. The buffer is discarded, never
    // spoken; a failure only logs — events fall back to the OS voice until the
    // engine answers. Fired on the enabling click AND on a popover Save (Save
    // is a deliberate click — the zero-keystroke-fetch law does not forbid it)
    // so the tooltip face never goes stale against saved prefs.
    const probeTtsEngine = useCallback(() => {
        synthesizeSpeech({ ...readTtsPrefs(), text: 'ok' }).then((result) => {
            setTtsReady(!!result.ok);
            if (!result.ok) console.error('[narration] Kokoro probe:', result.error || result.code);
        });
    }, []);
    // The campaign's AI config from the runtime store (read-only, the
    // AiDressButton/AiRefineButton precedent): it carries `timeoutMs`, so the
    // narration abort budget matches the campaign's own model budget instead
    // of a blind constant (run BU 2026-12-08 — shared narrationTimeoutMs).
    const aiConfig = useRuntimeValue('campaign', 'aiConfig', campaignName);
    const aiConfigRef = useRef(aiConfig);

    useEffect(() => {
        modeRef.current = mode;
    }, [mode]);

    useEffect(() => {
        aiConfigRef.current = aiConfig;
    }, [aiConfig]);

    // AI availability probe + AI-preferred default (owner directive 2027-01-02
    // — "use AI if a model is available and selected"). The ONE-SHOT status
    // probe runs for EVERY user on campaign entry — its verdict is the
    // control's face truth for ANY mode, so an explicit stored 'ai' chooser
    // who reloads into an AI-off campaign keeps the honest "AI unreachable,
    // template lines will speak" down-face (the probe used to be
    // userChosenRef-gated, which lost the face on reload —
    // bug-narration-ai-down-indicator-lost-on-reload-for-explicit-choosers).
    // The MODE PROMOTION stays gated to users who have NEVER chosen: it
    // promotes the session to 'ai' iff the campaign's AI is configured AND
    // reachable. The promotion is session-level — it NEVER writes localStorage
    // (faking a choice would strand the mode after the config changes).
    // Pre-gesture Kokoro playback degrades to the OS voice per line through
    // the existing speakLine lane, so the promotion is honest before the first
    // click; the words lane (askAiNarrate) is a plain fetch and runs from any
    // state. A probe failure keeps the current face and logs — never silent,
    // never a fabricated face.
    useEffect(() => {
        if (!campaignName) return undefined;
        let cancelled = false;
        getAiStatus(campaignName)
            .then((status) => {
                if (cancelled) return;
                const aiAvailable = !!(status.configured && status.reachable?.reachable);
                setAiReady(aiAvailable); // face truth for ANY mode
                if (!userChosenRef.current && aiAvailable && modeRef.current === 'os') {
                    modeRef.current = 'ai'; // promotion stays chooser-gated; immediate: mirrors setNarrationMode's ref law
                    setMode('ai');
                }
            })
            .catch((e) => {
                console.error('[narration] AI availability probe failed — current face stands:', e?.message || e);
            });
        return () => { cancelled = true; };
    }, [campaignName]);

    const queue = useMemo(() => createNarrationQueue({
        resolveLine: async (event) => {
            if (modeRef.current === 'ai') {
                const result = await askAiNarrate({ campaignName, event, aiConfig: aiConfigRef.current });
                if (result.ok && typeof result.text === 'string') {
                    const clean = sanitizeAiLine(result.text);
                    if (clean) return clean;
                }
                // The degradation is the product (owner decision); the failure
                // is still logged — never silent.
                console.error('[narration] AI line unavailable — template speaks:', result.code || result.error || 'empty line');
            }
            return buildTemplateSentence(event);
        },
        // Phase 2 voice leg: AI TTS mode speaks through the Kokoro engine when
        // it is up; ANY failure degrades to the OS voice PER LINE (the engine
        // voice and the OS voice speak the SAME resolved text — the words
        // lane never changes with the voice). OS TTS mode never touches the
        // engine. The queue awaits this promise, so order == board order
        // across mixed voices.
        speakLine: async (text) => {
            if (modeRef.current === 'ai') {
                const result = await synthesizeSpeech({ ...readTtsPrefs(), text });
                if (result.ok) {
                    const played = await playWav(result.buffer);
                    if (played) {
                        setTtsReady(true);
                        return;
                    }
                    // playWav already logged the decode failure — fall through.
                } else {
                    console.error('[narration] Kokoro engine unavailable — OS voice speaks:', result.error || result.code);
                    setTtsReady(false);
                }
            }
            return speakWithOsVoice(text);
        },
        // campaignName is an INTENTIONAL dependency: the queue belongs to one
        // campaign — swapping campaigns replaces it (the teardown effect below
        // cancels the old queue, so pending lines never cross over). View
        // switches never touch it: NarrationProvider mounts this hook once per
        // campaign above the view outlet (App.jsx persistence law).
    }), [campaignName]);

    // Queue teardown on campaign swap / unmount: silence + drop pending
    // (both voice lanes — the Kokoro buffer AND any queued OS utterance).
    useEffect(() => () => {
        queue.cancelAll();
        stopCurrentSpeech();
        if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    }, [queue]);

    // Master mute cancels pending speech AND stops both voice lanes the moment
    // it flips (placed after the queue declaration — the dep array reads it).
    useEffect(() => {
        if (!masterMuted) return;
        queue.cancelAll();
        stopCurrentSpeech();
        if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    }, [masterMuted, queue]);

    useEffect(() => {
        if (!campaignName || mode === 'off' || masterMuted) return undefined;
        const combatSummarySeams = createCombatSummarySeams(queue);
        const travelSeams = createTravelSeams(queue);
        return subscribeToSSE(campaignName, (event) => {
            const key = typeof event?.key === 'string' ? event.key : '';
            if (key.startsWith('log-')) {
                narrateLogFrame(event, queue, travelSeams);
            } else if (key === `change-${campaignName}-combatSummary`) {
                combatSummarySeams(event.data);
            } else if (key === `map-activate-${campaignName}` && event.data?.activeMap === null) {
                // Map-deactivate retire (plan §4): the journey's map is gone
                // (deactivated or deleted) — pending narration retires (the
                // combat board-clear analog) and the travel density law
                // reseeds for the next trip. Activation frames carry a
                // non-null activeMap and never retire.
                queue.cancelAll();
                travelSeams.reset();
            }
        });
    }, [campaignName, mode, masterMuted, queue]);

    const setNarrationMode = useCallback((next) => {
        if (!NARRATION_MODES.includes(next) || next === modeRef.current) return;
        userChosenRef.current = true; // the AI-default promotion never overrides an explicit choice
        try {
            localStorage.setItem(MODE_STORAGE_KEY, next);
        } catch { /* storage full/blocked — the session mode still flips */ }
        modeRef.current = next; // immediate: a queued resolve may run before the effect sync
        setMode(next);
        if (next === 'off') {
            queue.cancelAll();
            stopCurrentSpeech();
            if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
            return;
        }
        if (next === 'ai') {
            // Web Audio's autoplay gate: this click IS the gesture that lets
            // the page create/resume the AudioContext.
            primeAudioContext();
            probeTtsEngine();
            // Warm-up: one throwaway completion fired INSIDE this click gesture
            // preloads the model (owner: "slow if not pre-loaded, very quick
            // once loaded"). The sentence is discarded; a failure only logs —
            // events fall back to templates until the model answers.
            askAiNarrate({ campaignName, event: { type: 'round', round: 1 }, aiConfig: aiConfigRef.current }).then((result) => {
                if (!result.ok) console.error('[narration] warm-up:', result.code, result.error);
            });
            // The status route's `reachable` is the nested probe OBJECT
            // ({reachable:false, reason}) whenever configured — never a
            // boolean; bare truthiness coerced the down face dead (run BT
            // bug). Same read as AiConfigRow's AiStatusBadge.
            getAiStatus(campaignName)
                .then((status) => setAiReady(!!(status.configured && status.reachable?.reachable)))
                .catch(() => setAiReady(false));
        }
    }, [campaignName, queue, probeTtsEngine]);

    return { mode, setNarrationMode, aiReady, ttsReady, probeTtsEngine };
}
