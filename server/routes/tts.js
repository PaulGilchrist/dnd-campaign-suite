/**
 * TTS voice lane (combat-narration Phase 2, owner decision 2026-12-07) —
 * stateless speech proxy for the initiative tracker's spoken narration.
 *
 * POST /api/tts/speech { endpoint, text, voice }
 *   Forwards one sentence to a LOCAL Kokoro-FastAPI engine
 *   (POST {endpoint}/v1/audio/speech → WAV) and returns the bytes. The
 *   browser never talks to the engine directly: the page is served over
 *   plain http and the engine's CORS posture is not guaranteed, so the
 *   server-side fetch removes the CORS gamble (plan §Architecture).
 *
 * AUTHORITY — like the narrate lane, this answers EVERY origin: narration is
 * a per-client listening choice (owner decision 2026-12-07; precedent: the
 * visitor-writable /spell-overlay lane, owner 2026-11-08). A player may even
 * point `endpoint` at a TTS engine running on THEIR machine (LAN-reachable);
 * this server fetches it. The safety rail is the endpoint validation:
 * localhost OR RFC1918 private LAN ranges only — never the internet
 * (isLocalEndpoint's posture from the AI provider contract, extended with
 * private ranges). This is a forwarding route, not an open proxy.
 *
 * EPHEMERAL: no log rows, no state writes, no campaign coupling — the route
 * reads nothing from change-data. Failure is a plain-English 502/400; the
 * client degrades to the OS voice per line (the fallback IS the product).
 */
import express from 'express';
import { isLocalEndpoint } from '../services/ai/providers/localProvider.js';

const router = express.Router();

// Sanitized narration lines cap at 220 chars client-side (NARRATION_MAX_CHARS);
// the template sentences are shorter. 500 leaves honest headroom without
// letting a client ask the engine for a podcast.
const TTS_TEXT_MAX = 500;
const TTS_VOICE_MAX = 64;
// Synthesis of a ≤500-char sentence is seconds-class (measured: ~0.9s warm,
// ~1.6s cold with model load). The bound stops a hung engine stalling the
// narration lane — a failed REQUEST, never a game-state clock.
const TTS_TIMEOUT_MS = 10_000;

/**
 * isLocalEndpoint's posture (http(s) + localhost/127.0.0.1/::1) extended with
 * RFC1918 private LAN ranges — the owner's own engine on the GM machine or a
 * visitor's own engine on the LAN. IP literals only: a hostname would make
 * the forwarding target a DNS-rebinding question, and nothing in this app
 * needs one.
 */
export function isLocalOrLanEndpoint(url) {
    if (isLocalEndpoint(url)) return true;
    try {
        const u = new URL(url);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
        const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(u.hostname);
        if (!m) return false;
        const octets = m.slice(1, 3).map(Number);
        const [a, b] = octets;
        return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
    } catch {
        return false;
    }
}

/** Join endpoint + speech path without doubling '/v1' (localProvider.joinApi posture). */
function speechUrl(endpoint) {
    let base = String(endpoint).replace(/\/+$/, '');
    if (/\/v1$/i.test(base)) base = base.replace(/\/v1$/i, '');
    return `${base}/v1/audio/speech`;
}

router.post('/api/tts/speech', async (req, res) => {
    const raw = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const { endpoint, text, voice } = raw;

    if (!isLocalOrLanEndpoint(endpoint)) {
        return res.status(400).json({
            error: 'endpoint must be a local http(s) URL — localhost or a private LAN address (10.x / 172.16-31.x / 192.168.x)',
        });
    }
    if (typeof text !== 'string' || text.trim().length === 0 || text.length > TTS_TEXT_MAX) {
        return res.status(400).json({ error: `text must be a non-empty string of at most ${TTS_TEXT_MAX} characters` });
    }
    if (typeof voice !== 'string' || voice.trim().length === 0 || voice.length > TTS_VOICE_MAX) {
        return res.status(400).json({ error: `voice must be a non-empty string of at most ${TTS_VOICE_MAX} characters` });
    }

    try {
        const upstream = await fetch(speechUrl(endpoint), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: 'kokoro', input: text.trim(), voice: voice.trim(), response_format: 'wav' }),
            signal: AbortSignal.timeout(TTS_TIMEOUT_MS), // fetch timeout — bounds the call, never a game clock
        });
        if (!upstream.ok) {
            console.error(`[tts:speech] engine returned HTTP ${upstream.status}`);
            return res.status(502).json({ error: `speech engine returned HTTP ${upstream.status}` });
        }
        const wav = Buffer.from(await upstream.arrayBuffer());
        res.status(200).set('Content-Type', 'audio/wav').send(wav);
    } catch (e) {
        // Unreachable engine / timeout / bad upstream body — the client falls
        // back to the OS voice; the failure is logged, never silent.
        console.error('[tts:speech] synthesis failed:', e?.message || e);
        res.status(502).json({ error: 'speech engine unreachable or timed out' });
    }
});

export default router;
