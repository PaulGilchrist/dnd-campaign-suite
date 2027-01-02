// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Combat narration (Phase 2) — the Kokoro voice lane: per-client prefs
// (defaults, persistence, garbage tolerance — endpoint/voice AND the
// narration-volume mixing pref), the proxy synthesis call with its
// two-sided timeout law, the Web Audio playback leg with honest degradation
// (every failure resolves a signal — never a throw) incl. the per-client
// volume GainNode, and the cancel seam. setup.js's inert fetch is overridden
// per test.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
    DEFAULT_TTS_ENDPOINT,
    DEFAULT_TTS_VOICE,
    DEFAULT_NARRATION_VOLUME,
    readTtsPrefs,
    writeTtsPrefs,
    getNarrationVolume,
    setNarrationVolume,
    synthesizeSpeech,
    playWav,
    stopCurrentSpeech,
    primeAudioContext,
    resetAudioEngine,
} from './ttsEngine.js';

const PREFS = { endpoint: 'http://localhost:8880/v1', text: 'The goblin staggers.', voice: 'af_heart' };

// A Web Audio fake whose sources auto-end on a microtask after start()
// (the same seam stubSpeech uses for speechSynthesis) unless autoEnd is off —
// the stopCurrentSpeech test turns it off so a source hangs until stopped.
// stop() ALWAYS fires onended (real AudioBufferSourceNode semantics).
// Instances are recorded for stop() assertions.
class FakeSource {
    constructor() {
        this.onended = null;
        this.started = false;
        this.stopped = false;
        FakeSource.instances.push(this);
    }
    connect() {}
    start() {
        this.started = true;
        if (FakeSource.autoEnd) Promise.resolve().then(() => { if (this.onended) this.onended(); });
    }
    stop() {
        this.stopped = true;
        Promise.resolve().then(() => { if (this.onended) this.onended(); });
    }
}
FakeSource.instances = [];
FakeSource.autoEnd = true;

// The per-client narration volume rides the buffer through a GainNode —
// recorded so the playWav tests can assert the stamped gain value.
class FakeGain {
    constructor() {
        this.gain = { value: 1 };
        FakeGain.instances.push(this);
    }
    connect() {}
}
FakeGain.instances = [];

class FakeContext {
    constructor() {
        this.state = 'running';
        this.destination = {};
        this.resume = vi.fn(() => Promise.resolve());
    }
    decodeAudioData(buf) {
        return FakeContext.decodeImpl ? FakeContext.decodeImpl(buf) : Promise.resolve({ decoded: true });
    }
    createBufferSource() {
        return new FakeSource();
    }
    createGain() {
        return new FakeGain();
    }
}
FakeContext.decodeImpl = null;

let errorSpy;

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetAudioEngine();
    FakeSource.instances = [];
    FakeSource.autoEnd = true;
    FakeGain.instances = [];
    FakeContext.decodeImpl = null;
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    errorSpy.mockRestore();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('ttsEngine — per-client prefs', () => {
    it('defaults when nothing is stored', () => {
        expect(readTtsPrefs()).toEqual({ endpoint: DEFAULT_TTS_ENDPOINT, voice: DEFAULT_TTS_VOICE });
        expect(DEFAULT_TTS_VOICE).toBe('af_heart');
    });

    it('writeTtsPrefs persists; readTtsPrefs returns the stored pair', () => {
        writeTtsPrefs({ endpoint: 'http://192.168.1.9:8880/v1', voice: 'bm_george' });
        expect(readTtsPrefs()).toEqual({ endpoint: 'http://192.168.1.9:8880/v1', voice: 'bm_george' });
        expect(localStorage.getItem('tts-endpoint')).toBe('http://192.168.1.9:8880/v1');
    });

    it('blank/whitespace stored values fall back to the defaults', () => {
        localStorage.setItem('tts-endpoint', '   ');
        localStorage.setItem('tts-voice', '');
        expect(readTtsPrefs()).toEqual({ endpoint: DEFAULT_TTS_ENDPOINT, voice: DEFAULT_TTS_VOICE });
    });

    it('the narration volume pref defaults to full (today\'s behavior) and persists clamped 0–1', () => {
        expect(getNarrationVolume()).toBe(DEFAULT_NARRATION_VOLUME);
        expect(DEFAULT_NARRATION_VOLUME).toBe(1);
        setNarrationVolume(0.4);
        expect(localStorage.getItem('narration-volume')).toBe('0.4');
        expect(getNarrationVolume()).toBe(0.4);
        setNarrationVolume(5);
        expect(getNarrationVolume()).toBe(1); // clamped high
        setNarrationVolume(-2);
        expect(getNarrationVolume()).toBe(0); // clamped low
        localStorage.setItem('narration-volume', 'garbage');
        expect(getNarrationVolume()).toBe(DEFAULT_NARRATION_VOLUME); // garbage → default
    });
});

describe('ttsEngine — synthesizeSpeech (the proxy call)', () => {
    it('ok response ⇒ { ok, buffer }; the request shape pins endpoint/text/voice', async () => {
        const bytes = Uint8Array.from([9, 9]).buffer;
        const fetchFn = vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes }));
        vi.stubGlobal('fetch', fetchFn);
        const result = await synthesizeSpeech(PREFS);
        expect(result).toEqual({ ok: true, buffer: bytes });
        const [url, opts] = fetchFn.mock.calls[0];
        expect(url).toBe('/api/tts/speech');
        expect(JSON.parse(opts.body)).toEqual({ endpoint: PREFS.endpoint, text: PREFS.text, voice: PREFS.voice });
        expect(opts.signal).toBeDefined();
    });

    it('proxy error response ⇒ { ok:false, code:TTS_ERROR } carrying the plain-English error', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: false, status: 502, json: async () => ({ error: 'speech engine unreachable or timed out' }),
        })));
        expect(await synthesizeSpeech(PREFS)).toEqual({ ok: false, code: 'TTS_ERROR', error: 'speech engine unreachable or timed out' });
    });

    it('unparseable error body still reports the HTTP status honestly', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, json: async () => { throw new Error('no json'); } })));
        const result = await synthesizeSpeech(PREFS);
        expect(result.ok).toBe(false);
        expect(result.error).toBe('HTTP 500');
    });

    it('a rejected fetch ⇒ { ok:false, code:TTS_ERROR } with the message (never a throw)', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Network load failed'); }));
        const result = await synthesizeSpeech(PREFS);
        expect(result.ok).toBe(false);
        expect(result.code).toBe('TTS_ERROR');
        expect(result.error).toContain('Network load failed');
    });

    it('the abort bound maps to TTS_TIMEOUT (fetch-timeout category, no game clock)', async () => {
        vi.stubGlobal('fetch', vi.fn((url, opts) => new Promise((resolve, reject) => {
            opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        })));
        vi.useFakeTimers();
        const pending = synthesizeSpeech(PREFS);
        await vi.advanceTimersByTimeAsync(8001);
        expect(await pending).toEqual({ ok: false, code: 'TTS_TIMEOUT', error: 'synthesis timed out' });
    });
});

describe('ttsEngine — playWav (the Web Audio leg)', () => {
    it('no AudioContext (jsdom) ⇒ resolves false + an honest console.error', async () => {
        expect(await playWav(new ArrayBuffer(16))).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith('[tts] no AudioContext — OS voice speaks');
    });

    it('an empty buffer ⇒ resolves false + a console.error (the inert-fetch shape)', async () => {
        vi.stubGlobal('AudioContext', FakeContext);
        expect(await playWav(new ArrayBuffer(0))).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith('[tts] empty audio buffer — OS voice speaks');
    });

    it('decodes, starts, and resolves true when the buffer ends', async () => {
        vi.stubGlobal('AudioContext', FakeContext);
        expect(await playWav(new ArrayBuffer(16))).toBe(true);
        expect(FakeSource.instances).toHaveLength(1);
        expect(FakeSource.instances[0].started).toBe(true);
        expect(errorSpy).not.toHaveBeenCalled();
    });

    it('stamps the per-client narration volume on a GainNode (default 1, stored pref honored)', async () => {
        vi.stubGlobal('AudioContext', FakeContext);
        // Default (no pref): full volume — the pre-knob behavior.
        expect(await playWav(new ArrayBuffer(16))).toBe(true);
        expect(FakeGain.instances).toHaveLength(1);
        expect(FakeGain.instances[0].gain.value).toBe(DEFAULT_NARRATION_VOLUME);
        // The knob takes effect on the NEXT spoken line: a stored pref stamps
        // the following playback (read at play time, never scheduled).
        setNarrationVolume(0.4);
        expect(await playWav(new ArrayBuffer(16))).toBe(true);
        expect(FakeGain.instances).toHaveLength(2);
        expect(FakeGain.instances[1].gain.value).toBe(0.4);
    });

    it('a decode failure ⇒ resolves false + a console.error (never silent)', async () => {
        vi.stubGlobal('AudioContext', FakeContext);
        FakeContext.decodeImpl = () => Promise.reject(new Error('not a wav'));
        expect(await playWav(new ArrayBuffer(16))).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith('[tts] audio decode failed — OS voice speaks:', expect.any(Error));
    });

    it('stopCurrentSpeech stops the playing source (mode-off / campaign swap)', async () => {
        vi.stubGlobal('AudioContext', FakeContext);
        FakeSource.autoEnd = false; // the source hangs until stopped
        const pending = playWav(new ArrayBuffer(16));
        await vi.waitFor(() => expect(FakeSource.instances).toHaveLength(1));
        stopCurrentSpeech();
        expect(await pending).toBe(true); // stop() fires onended — the queue's slot completes
        expect(FakeSource.instances[0].stopped).toBe(true);
    });

    it('primeAudioContext resumes a suspended context (the enabling-click gesture)', () => {
        vi.stubGlobal('AudioContext', FakeContext);
        const ctx = primeAudioContext();
        expect(ctx).toBeTruthy();
        expect(ctx.resume).not.toHaveBeenCalled(); // running — nothing to resume
        ctx.state = 'suspended';
        primeAudioContext();
        expect(ctx.resume).toHaveBeenCalledTimes(1);
    });
});
