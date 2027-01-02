// Combat narration (Phase 2, owner decision 2026-12-07) — the Kokoro voice
// lane. Pure-ish client service: per-client TTS prefs (localStorage UI prefs,
// same category as `narration-mode` — they describe the SPEAKING DEVICE, not
// the game), the speech synthesis call through the stateless server proxy
// (POST /api/tts/speech — the browser never talks to the engine directly),
// and the Web Audio playback leg. Every failure resolves to a signal (never
// a throw): the narrator degrades to the OS voice per line, and the failure
// is console.error'd — never silent.
//
// No-timers law: the synthesis bound is an AbortController fetch timeout
// (allowed category — same pattern as askAiNarrate); playback ordering rides
// BufferSource.onended events, never a clock.

export const DEFAULT_TTS_ENDPOINT = 'http://localhost:8880/v1';
export const DEFAULT_TTS_VOICE = 'af_heart';

const ENDPOINT_KEY = 'tts-endpoint';
const VOICE_KEY = 'tts-voice';
const NARRATION_VOLUME_KEY = 'narration-volume';

// The per-client narration volume (owner feedback 2027-01-01 — the mixing
// ask: "narration louder than the background"). Same localStorage UI-pref
// category as the endpoint/voice pair (they describe the SPEAKING DEVICE,
// not the game) and the audioCues sfx-volume/bed-volume shape: clamped
// 0–1, garbage-tolerant. Default 1.0 PRESERVES the pre-knob behavior — the
// OS voice's default utterance volume and unattenuated Kokoro playback.
// It rides BOTH voice lanes at the next spoken line: the OS lane sets
// SpeechSynthesisUtterance.volume (useNarration.js speakWithOsVoice), the
// Kokoro lane stamps a GainNode here in playWav. Never a wall-clock apply —
// an in-flight line keeps the volume it was spoken with.
export const DEFAULT_NARRATION_VOLUME = 1;

export function getNarrationVolume() {
    try {
        const raw = localStorage.getItem(NARRATION_VOLUME_KEY);
        if (raw === null) return DEFAULT_NARRATION_VOLUME; // Number(null) is 0 — absent means default
        const parsed = Number(raw);
        return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : DEFAULT_NARRATION_VOLUME;
    } catch { return DEFAULT_NARRATION_VOLUME; }
}

export function setNarrationVolume(volume) {
    const clamped = Math.min(1, Math.max(0, Number(volume) || 0));
    try { localStorage.setItem(NARRATION_VOLUME_KEY, String(clamped)); } catch { /* ignore */ }
}

// Cold engine (model load into memory) measured ~1.6s, warm ~0.9s on the
// owner's Mac; 8s is an honest bound with headroom for a slow machine. The
// server caps its own upstream fetch at 10s (two-sided timeout law).
const SYNTH_TIMEOUT_MS = 8000;

function storedOr(key, fallback) {
    try {
        const v = localStorage.getItem(key);
        return typeof v === 'string' && v.trim() ? v.trim() : fallback;
    } catch {
        return fallback;
    }
}

/** Per-client speaking-device prefs (endpoint + voice), defaults when unset. */
export function readTtsPrefs() {
    return {
        endpoint: storedOr(ENDPOINT_KEY, DEFAULT_TTS_ENDPOINT),
        voice: storedOr(VOICE_KEY, DEFAULT_TTS_VOICE),
    };
}

/** Persist prefs from the settings popover (validated honestly at synthesis time). */
export function writeTtsPrefs({ endpoint, voice }) {
    try {
        localStorage.setItem(ENDPOINT_KEY, String(endpoint).trim());
        localStorage.setItem(VOICE_KEY, String(voice).trim());
    } catch { /* storage full/blocked — the session prefs still apply */ }
}

// ── Web Audio lane ───────────────────────────────────────────────────────────
// One module-level AudioContext per page (created lazily; resumed inside the
// enabling click via primeAudioContext — the browser autoplay-policy gesture).

let audioContext = null;
let activeSource = null;

function ensureContext() {
    if (audioContext) return audioContext;
    try {
        const Ctor = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
        if (!Ctor) return null; // jsdom / exotic environment — the caller degrades to the OS voice
        audioContext = new Ctor();
        return audioContext;
    } catch (e) {
        console.error('[tts] AudioContext unavailable:', e);
        return null;
    }
}

/**
 * Test seam + teardown hygiene (localProvider.resetJsonSchemaProbe precedent):
 * forget the context and any in-flight source so suites stay isolated.
 */
export function resetAudioEngine() {
    activeSource = null;
    audioContext = null;
}

/** Create/resume the context INSIDE a user gesture (the AI-mode toggle click). */
export function primeAudioContext() {
    const ctx = ensureContext();
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => { /* the next playWav retries */ });
    }
    return ctx;
}

/**
 * Synthesize one sentence through the server proxy.
 * @returns {Promise<{ok:true, buffer:ArrayBuffer}|{ok:false, code:string, error:string}>}
 */
export async function synthesizeSpeech({ endpoint, text, voice, timeoutMs = SYNTH_TIMEOUT_MS }) {
    const controller = new AbortController();
    // Bounds the SYNTHESIS request only (a failed request, never a game
    // decision) — the narrator falls back to the OS voice on abort.
    const timeout = setTimeout(() => controller.abort(), timeoutMs); // fetch timeout
    try {
        const res = await fetch('/api/tts/speech', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint, text, voice }),
            signal: controller.signal,
        });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            return { ok: false, code: 'TTS_ERROR', error: data.error || `HTTP ${res.status}` };
        }
        return { ok: true, buffer: await res.arrayBuffer() };
    } catch (e) {
        const aborted = e && e.name === 'AbortError';
        return {
            ok: false,
            code: aborted ? 'TTS_TIMEOUT' : 'TTS_ERROR',
            error: aborted ? 'synthesis timed out' : String(e?.message || e),
        };
    } finally {
        clearTimeout(timeout);
    }
}

/**
 * Play a WAV buffer through Web Audio. Resolves true when the buffer played
 * to completion (or was stopped — onended fires on stop() too), false on ANY
 * failure (no AudioContext, empty buffer, decode error). Never throws; the
 * caller degrades to the OS voice on false.
 */
export function playWav(arrayBuffer) {
    return new Promise((resolve) => {
        const ctx = ensureContext();
        if (!ctx) {
            console.error('[tts] no AudioContext — OS voice speaks');
            resolve(false);
            return;
        }
        if (!arrayBuffer || arrayBuffer.byteLength === 0) {
            console.error('[tts] empty audio buffer — OS voice speaks');
            resolve(false);
            return;
        }
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume().catch(() => {});
        ctx.decodeAudioData(arrayBuffer).then((decoded) => {
            const source = ctx.createBufferSource();
            source.buffer = decoded;
            // The per-client narration volume rides the buffer through a
            // GainNode (BufferSourceNode has no volume property) — read at
            // PLAY time, so the knob takes effect on the next spoken line.
            const gain = ctx.createGain();
            gain.gain.value = getNarrationVolume();
            source.connect(gain);
            gain.connect(ctx.destination);
            activeSource = source;
            source.onended = () => {
                if (activeSource === source) activeSource = null;
                resolve(true);
            };
            source.start();
        }).catch((e) => {
            console.error('[tts] audio decode failed — OS voice speaks:', e);
            resolve(false);
        });
    });
}

/** Stop the currently playing buffer (mode-off / campaign swap / board clear). */
export function stopCurrentSpeech() {
    if (activeSource) {
        try {
            activeSource.stop();
        } catch { /* already stopped */ }
        activeSource = null;
    }
}
