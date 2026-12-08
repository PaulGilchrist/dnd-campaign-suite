// Combat narration hook (Phase 1, owner decision 2026-12-07) — owns the
// per-client narration mode, the shared-SSE event fan-in, the AI-lane call
// with its template fallback, and the OS-voice output. Pure logic lives in
// src/services/ui/narrationService.js; the control UI is
// src/components/initiative/NarrationControl.jsx.
//
// Laws honored here:
//  - ONE shared SSE connection per campaign: subscribeToSSE only (never
//    `new EventSource`) — this handler joins the existing fan-out.
//  - LIVE-FRAMES-ONLY: the first combatSummary frame after (re)subscribe
//    seeds last-seen state silently — enabling mid-combat never replays it.
//  - No game-state timers: the AI bound is an AbortController fetch timeout
//    inside askAiNarrate (allowed category); the warm-up is a one-shot fired
//    inside the enabling click (user gesture — it also satisfies the browser
//    autoplay policy for speechSynthesis).
//  - The mode is a per-client UI pref (localStorage, theme/initiative-tv
//    precedent) — NOT game state; nothing here is written to the runtime
//    store or mirrored to other clients.

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { subscribeToSSE } from '../../services/ui/sseClient.js';
import { askAiNarrate, getAiStatus } from '../../services/ai/aiClient.js';
import {
    NARRATION_MODES,
    createNarrationQueue,
    narrateEventFromLogEntry,
    narrateSeamsFromCombatSummary,
    buildTemplateSentence,
    sanitizeAiLine,
} from '../../services/ui/narrationService.js';

const MODE_STORAGE_KEY = 'narration-mode';

function readStoredMode() {
    try {
        const stored = localStorage.getItem(MODE_STORAGE_KEY);
        return NARRATION_MODES.includes(stored) ? stored : 'off';
    } catch {
        return 'off';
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
        utterance.onend = () => resolve();
        utterance.onerror = () => resolve();
        synth.speak(utterance);
    });
}

// log-* frames: one entry → at most one descriptor. data null = the log was
// cleared — the table reset, pending narration retires.
function narrateLogFrame(event, queue) {
    if (event.data === null) {
        queue.cancelAll();
        return;
    }
    const descriptor = narrateEventFromLogEntry(event.data);
    if (descriptor) queue.push(descriptor);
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
    const [mode, setMode] = useState(readStoredMode);
    // null = not checked this session; true/false = last getAiStatus verdict.
    const [aiReady, setAiReady] = useState(null);
    const modeRef = useRef(mode);

    useEffect(() => {
        modeRef.current = mode;
    }, [mode]);

    const queue = useMemo(() => createNarrationQueue({
        resolveLine: async (event) => {
            if (modeRef.current === 'ai') {
                const result = await askAiNarrate({ campaignName, event });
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
        speakLine: speakWithOsVoice,
        // campaignName is an INTENTIONAL dependency: the queue belongs to one
        // campaign — swapping campaigns replaces it (the teardown effect below
        // cancels the old queue, so pending lines never cross over). View
        // switches never touch it: NarrationProvider mounts this hook once per
        // campaign above the view outlet (App.jsx persistence law).
    }), [campaignName]);

    // Queue teardown on campaign swap / unmount: silence + drop pending.
    useEffect(() => () => {
        queue.cancelAll();
        if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    }, [queue]);

    useEffect(() => {
        if (!campaignName || mode === 'off') return undefined;
        const combatSummarySeams = createCombatSummarySeams(queue);
        return subscribeToSSE(campaignName, (event) => {
            const key = typeof event?.key === 'string' ? event.key : '';
            if (key.startsWith('log-')) {
                narrateLogFrame(event, queue);
            } else if (key === `change-${campaignName}-combatSummary`) {
                combatSummarySeams(event.data);
            }
        });
    }, [campaignName, mode, queue]);

    const setNarrationMode = useCallback((next) => {
        if (!NARRATION_MODES.includes(next) || next === modeRef.current) return;
        try {
            localStorage.setItem(MODE_STORAGE_KEY, next);
        } catch { /* storage full/blocked — the session mode still flips */ }
        modeRef.current = next; // immediate: a queued resolve may run before the effect sync
        setMode(next);
        if (next === 'off') {
            queue.cancelAll();
            if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
            return;
        }
        if (next === 'ai') {
            // Warm-up: one throwaway completion fired INSIDE this click gesture
            // preloads the model (owner: "slow if not pre-loaded, very quick
            // once loaded"). The sentence is discarded; a failure only logs —
            // events fall back to templates until the model answers.
            askAiNarrate({ campaignName, event: { type: 'round', round: 1 } }).then((result) => {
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
    }, [campaignName, queue]);

    return { mode, setNarrationMode, aiReady };
}
