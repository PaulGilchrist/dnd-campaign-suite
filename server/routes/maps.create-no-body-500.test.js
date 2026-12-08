// @maintained-by-ai
// ─── Lane: map-create no-body refusal (bug-maps-create-no-body-500) ─
// The create-map lane read `req.body.name` with NO `|| {}` guard, so a POST
// that arrived with no body left `req.body` undefined and threw
// `TypeError: Cannot read properties of undefined (reading 'name')` → HTTP 500
// with the raw JS message, instead of the lane's named 400 `Map name is
// required` + one `write_rejected` row. The sibling carve lane (`:1116`)
// already guarded with `req.body || {}`; the create lane now mirrors it, so a
// missing body falls through to the existing `!name` 400.
//
// WHY A RAW SOCKET (not supertest): the crash needs `req.body === undefined`,
// which happens only when body-parser never sets it. body-parser 2.x
// (read.js:51) skips parsing when `!hasBody(req)`, and type-is 2.x's `hasBody`
// is `!isNaN(content-length)` — so a request with NO Content-Length (close-
// delimited framing, exactly what `curl -X POST -H 'Content-Type: application/json'`
// sends) leaves req.body undefined. supertest AND Node's http.request both force
// `Content-Length: 0`, and body-parser special-cases an empty JSON body to `{}`
// (json.js:77) — which would MASK the crash (a false-negative test). The raw
// socket below reproduces the exact production framing. Harness (mock-fs +
// './log.js' mocked so the audit appender is asserted directly) mirrors
// maps.carve-create-write-rejected-audit.test.js.
import express from 'express';
import http from 'http';
import net from 'net';
import { request } from '../test-utils/localhostSupertest.js';
import maps from './maps.js';
import { addEntry } from './log.js';

const mockFsState = { exists: new Set(), files: new Map() };

vi.mock('fs', () => {
    const impl = {
        existsSync: vi.fn((p) => mockFsState.exists.has(p) || mockFsState.files.has(p)),
        mkdirSync: vi.fn((p) => { mockFsState.exists.add(p); }),
        writeFileSync: vi.fn((p, data) => { mockFsState.files.set(p, data); }),
        readFileSync: vi.fn((p) => {
            if (mockFsState.files.has(p)) return mockFsState.files.get(p);
            throw new Error('ENOENT');
        }),
        unlinkSync: vi.fn((p) => { mockFsState.files.delete(p); }),
        copyFileSync: vi.fn(),
    };
    return { default: impl, ...impl };
});

vi.mock('../utils/campaignPaths.js', () => ({
    campaignMapsDir: (name) => `/mock/campaigns/${name}/maps`,
    normalizeMapFile: (name) => (name.endsWith('.json') ? name : `${name}.json`),
}));

vi.mock('../utils/changeData.js', () => ({
    warnIfNewTopLevelKey: vi.fn(),
    publish: vi.fn(),
    activeMaps: new Map(),
    characterChangeData: new Map(),
    markDirty: vi.fn(),
}));

vi.mock('./log.js', () => ({
    addEntry: vi.fn(() => ({})),
}));

const MAPS_DIR = '/mock/campaigns/test-campaign/maps';
const CREATE_PATH = '/api/campaigns/test-campaign/maps';
const FOREIGN_HOST = '192.168.1.50';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

// A no-body POST over a raw socket: JSON content type, NO body, NO
// Content-Length/Transfer-Encoding (close-delimited) — the exact framing curl
// sends and the only shape that leaves req.body undefined. Returns
// { status, body } parsed from the HTTP response.
function rawNoBodyPost(app, host) {
    const server = http.createServer(app);
    return new Promise((resolve, reject) => {
        let timer = null;
        let settled = false;
        let live = null;
        const settle = (fn, arg) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            if (live) live.destroy();
            server.closeAllConnections?.();
            server.close();
            fn(arg);
        };
        server.once('error', (err) => settle(reject, err));
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            live = net.connect(port, '127.0.0.1', () => {
                live.write(
                    `POST ${CREATE_PATH} HTTP/1.1\r\n`
                    + `Host: ${host}\r\n`
                    + 'Content-Type: application/json\r\n'
                    + '\r\n'
                );
                live.end(); // half-close: the server sees an empty close-delimited body
            });
            let raw = '';
            timer = setTimeout(() => settle(reject, new Error('no-body POST timed out (deadlock?)')), 3000);
            live.on('data', (chunk) => { raw += chunk; });
            live.on('error', (err) => settle(reject, err));
            live.on('end', () => {
                const sep = raw.indexOf('\r\n\r\n');
                if (sep === -1) return settle(reject, new Error(`malformed response: ${JSON.stringify(raw)}`));
                const status = parseInt(raw.slice(0, sep).split(' ')[1], 10);
                const bodyStr = raw.slice(sep + 4);
                let body;
                try { body = JSON.parse(bodyStr); } catch { body = bodyStr; }
                settle(resolve, { status, body });
            });
        });
    });
}

// supertest control (the `{}` face) — mirrors the sibling audit test's helper.
const create = (body, host = 'localhost') =>
    request(createTestApp())
        .post(CREATE_PATH)
        .set('Host', host)
        .send(body);

// Assert the refusal answered honestly AND stamped EXACTLY ONE audit row of
// the canonical shape with the verbatim refusal copy beside the map name.
function expectOneAuditRow(res, { origin, key }) {
    expect(res.status).toBe(origin === 'gm-guard' ? 403 : 400);
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe('test-campaign');
    expect(entry).toMatchObject({
        type: 'write_rejected',
        origin,
        key,
        reason: res.body.error,
    });
    expect(entry.description).toContain(key.replace('maps/', ''));
    expect(entry.description).toContain(res.body.error);
}

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    vi.clearAllMocks();
    mockFsState.exists.add(MAPS_DIR);
});

describe('map create — no-body refusal (bug-maps-create-no-body-500)', () => {
    it('a no-body POST (raw socket, curl framing) from localhost answers the named 400, NEVER a 500, and stamps one write_rejected row', async () => {
        const res = await rawNoBodyPost(createTestApp(), 'localhost');
        // The regression lock: a missing body is a client error, not a crash.
        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', 'Map name is required');
        expect(JSON.stringify(res.body)).not.toMatch(/TypeError|Cannot read properties/);
        expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/(unnamed)' });
    });

    it('a no-body POST from a visitor still 403s with one gm-guard row (guard branch preserved)', async () => {
        // The visitor leg was never the crash face — refuseUnlessGm returns
        // before the unguarded body.name, using the safe body?.name — and the
        // fix must not change it.
        const res = await rawNoBodyPost(createTestApp(), FOREIGN_HOST);
        expect(res.status).toBe(403);
        expect(res.body).toHaveProperty('error', 'Access denied: GM-only feature');
        expectOneAuditRow(res, { origin: 'gm-guard', key: 'maps/(unnamed)' });
    });

    it('an empty-object body still answers the same named 400 (adjacent face unchanged)', async () => {
        // Control: the `{}` face reached the name validation correctly before
        // the fix and must keep doing so — the guard only affects the no-body
        // case, never a body that already parses to an object.
        const res = await create({});
        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', 'Map name is required');
        expectOneAuditRow(res, { origin: 'server-validator', key: 'maps/(unnamed)' });
    });
});