// TTS voice lane (combat-narration Phase 2, owner decision 2026-12-07) —
// the endpoint safety rail (localhost/RFC1918 only, IP literals only), the
// OpenAI-compatible upstream forwarding shape, honest 502 degradation, and
// the any-origin law (no GM gate — a per-client listening utility).
import { request } from '../test-utils/localhostSupertest.js';
import express from 'express';

import ttsRoutes, { isLocalOrLanEndpoint } from './tts.js';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(ttsRoutes);
    return app;
}

const TTS_URL = '/api/tts/speech';
const BODY = { endpoint: 'http://localhost:8880/v1', text: 'The goblin staggers, bloodied and bleeding.', voice: 'af_heart' };

// Upstream stub answering with identifiable WAV-ish bytes.
function stubUpstream(impl) {
    const fn = vi.fn(impl);
    vi.stubGlobal('fetch', fn);
    return fn;
}

function okUpstream() {
    return stubUpstream(async () => ({ ok: true, status: 200, arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer }));
}

function post(app, body, headers = {}) {
    let test = request(app).post(TTS_URL).buffer(true);
    for (const [name, value] of Object.entries(headers)) test = test.set(name, value);
    return test.send(body);
}

beforeEach(() => {
    vi.clearAllMocks();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('POST /api/tts/speech — the endpoint safety rail', () => {
    it.each([
        ['internet host', 'https://api.elevenlabs.io/v1'],
        ['public IP', 'http://8.8.8.8/v1'],
        ['LAN hostname (DNS-rebinding question — IP literals only)', 'http://mybox.local/v1'],
        ['non-http scheme', 'ftp://localhost:8880/v1'],
        ['garbage', 'not-a-url'],
    ])('refuses a %s with 400 plain-English and zero upstream traffic', async (_label, endpoint) => {
        const fetchFn = stubUpstream(async () => { throw new Error('must not be called'); });
        const res = await post(createTestApp(), { ...BODY, endpoint });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('localhost');
        expect(fetchFn).not.toHaveBeenCalled();
    });

    it.each([
        ['localhost', 'http://localhost:8880/v1'],
        ['127.0.0.1', 'http://127.0.0.1:8880'],
        ['192.168 LAN (a visitor pointing at their own engine)', 'http://192.168.1.50:8880/v1'],
        ['10.x LAN', 'http://10.0.0.7:8880/v1'],
        ['172.16-31 LAN', 'http://172.20.9.1:8880/v1'],
    ])('accepts %s', async (_label, endpoint) => {
        const fetchFn = okUpstream();
        const res = await post(createTestApp(), { ...BODY, endpoint });
        expect(res.status).toBe(200);
        expect(fetchFn).toHaveBeenCalled();
    });

    it('the validator itself: RFC1918 ranges in, everything else out (pinned)', () => {
        expect(isLocalOrLanEndpoint('http://localhost:8880/v1')).toBe(true);
        expect(isLocalOrLanEndpoint('http://127.0.0.1:8880/v1')).toBe(true);
        expect(isLocalOrLanEndpoint('http://192.168.0.44:8880/v1')).toBe(true);
        expect(isLocalOrLanEndpoint('http://172.31.255.255:8880/v1')).toBe(true);
        expect(isLocalOrLanEndpoint('http://172.15.0.1:8880/v1')).toBe(false); // just outside RFC1918
        expect(isLocalOrLanEndpoint('http://172.32.0.1:8880/v1')).toBe(false);
        expect(isLocalOrLanEndpoint('http://100.64.0.1:8880/v1')).toBe(false); // CGNAT — not RFC1918
        expect(isLocalOrLanEndpoint('https://example.com/v1')).toBe(false);
    });
});

describe('POST /api/tts/speech — the body contract', () => {
    it.each([
        ['empty text', { ...BODY, text: '   ' }],
        ['oversized text', { ...BODY, text: 'x'.repeat(501) }],
        ['missing text', { endpoint: BODY.endpoint, voice: BODY.voice }],
        ['missing voice', { endpoint: BODY.endpoint, text: BODY.text }],
        ['oversized voice', { ...BODY, voice: 'v'.repeat(65) }],
    ])('refuses %s with 400 and zero upstream traffic', async (_label, body) => {
        const fetchFn = stubUpstream(async () => { throw new Error('must not be called'); });
        const res = await post(createTestApp(), body);
        expect(res.status).toBe(400);
        expect(fetchFn).not.toHaveBeenCalled();
    });

    it('forwards the OpenAI-compatible speech shape to the engine (model fixed server-side)', async () => {
        const fetchFn = okUpstream();
        await post(createTestApp(), BODY);
        const [url, opts] = fetchFn.mock.calls[0];
        expect(url).toBe('http://localhost:8880/v1/audio/speech');
        expect(JSON.parse(opts.body)).toEqual({ model: 'kokoro', input: BODY.text, voice: 'af_heart', response_format: 'wav' });
        expect(opts.signal).toBeDefined(); // the two-sided timeout law: a bound always rides the call
    });

    it('joins the endpoint without doubling /v1', async () => {
        const fetchFn = okUpstream();
        await post(createTestApp(), { ...BODY, endpoint: 'http://localhost:8880' });
        expect(fetchFn.mock.calls[0][0]).toBe('http://localhost:8880/v1/audio/speech');
    });
});

describe('POST /api/tts/speech — passthrough + honest failure', () => {
    it('200 audio/wav passthrough of the engine bytes', async () => {
        okUpstream();
        const res = await post(createTestApp(), BODY);
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toContain('audio/wav');
        expect(Buffer.from(res.body)).toEqual(Buffer.from([1, 2, 3, 4]));
    });

    it('engine HTTP error ⇒ plain-English 502', async () => {
        stubUpstream(async () => ({ ok: false, status: 404, json: async () => ({}) }));
        const res = await post(createTestApp(), BODY);
        expect(res.status).toBe(502);
        expect(res.body).toEqual({ error: 'speech engine returned HTTP 404' });
    });

    it('engine down (fetch throws) ⇒ plain-English 502 — the client falls back to the OS voice', async () => {
        stubUpstream(async () => { throw new TypeError('fetch failed'); });
        const res = await post(createTestApp(), BODY);
        expect(res.status).toBe(502);
        expect(res.body.error).toContain('unreachable');
    });

    it('no GM gate: a non-localhost Host header still gets 200 (any-client listening lane)', async () => {
        okUpstream();
        const res = await post(createTestApp(), BODY, { Host: '192.168.0.44:5173' });
        expect(res.status).toBe(200);
    });
});
