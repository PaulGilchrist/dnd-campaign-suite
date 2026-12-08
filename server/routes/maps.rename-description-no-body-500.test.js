// @maintained-by-ai
// ─── Lane: map-rename/description no-body refusal (bug-maps-rename-description-nobody-500) ─
// Both PUT lanes destructured `req.body` with NO `|| {}` guard, so a request
// that arrived with no body (close-delimited framing — no Content-Length, no
// Transfer-Encoding; body-parser 2.x leaves `req.body` undefined) threw a raw
// `TypeError: Cannot destructure property …` → HTTP 500 with the raw JS
// message, firing AHEAD of the GM gate (even a visitor's no-body probe got a
// 500 instead of the 403). The create lane (`1318b2ddf`) and the carve sibling
// already guard with `req.body || {}`; these lanes now mirror them.
//
// The rename lane's guard alone produces its existing named 400
// (`New map name is required`). The description lane needs MORE than the bare
// guard: an absent `description` would fall through to the `description || ''`
// write and silently CLEAR the stored description — a state write from a
// malformed request. Field PRESENCE is the contract: an explicit
// `{description: ''}` stays the tested clear face; an absent field (no-body,
// or `{}` behind the guard — the guard makes the two faces identical) is a
// named 400 refused before any write, mirroring the create lane's
// no-body ≡ `{}` symmetry.
//
// These lanes stay OUT of the write_rejected audit family (bug file: joining
// it is an owner ruling; this fix stays minimal) — pinned below by the
// zero-audit-rows assertions.
//
// WHY A RAW SOCKET (not supertest): the crash needs `req.body === undefined`,
// which happens only when body-parser never sets it. body-parser 2.x skips
// parsing when `!hasBody(req)`, and type-is 2.x's `hasBody` is
// `!isNaN(content-length)` — so a request with NO Content-Length
// (close-delimited framing) leaves req.body undefined. supertest AND Node's
// http.request both force `Content-Length: 0`, and body-parser special-cases
// an empty JSON body to `{}` — which would MASK the crash (false-negative
// test). Harness mirrors maps.create-no-body-500.test.js.
import express from 'express';
import http from 'http';
import net from 'net';
import fs from 'fs';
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
const RENAME_PATH = '/api/campaigns/test-campaign/maps/old-map.json/rename';
const DESCRIPTION_PATH = '/api/campaigns/test-campaign/maps/test-map.json/description';
const FOREIGN_HOST = '192.168.1.50';

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(maps);
    return app;
}

// A no-body request over a raw socket: JSON content type, NO body, NO
// Content-Length/Transfer-Encoding (close-delimited) — the exact framing curl
// sends and the only shape that leaves req.body undefined. Returns
// { status, body } parsed from the HTTP response.
function rawNoBodyRequest(app, method, path, host) {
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
                    `${method} ${path} HTTP/1.1\r\n`
                    + `Host: ${host}\r\n`
                    + 'Content-Type: application/json\r\n'
                    + '\r\n'
                );
                live.end(); // half-close: the server sees an empty close-delimited body
            });
            let raw = '';
            timer = setTimeout(() => settle(reject, new Error(`no-body ${method} timed out (deadlock?)`)), 3000);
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

// supertest control (framed bodies) — mirrors the sibling no-body test's helper.
const putJson = (path, body, host = 'localhost') =>
    request(createTestApp())
        .put(path)
        .set('Host', host)
        .send(body);

beforeEach(() => {
    mockFsState.exists.clear();
    mockFsState.files.clear();
    vi.clearAllMocks();
    mockFsState.exists.add(MAPS_DIR);
});

describe('map rename — no-body refusal (bug-maps-rename-description-nobody-500)', () => {
    it('a no-body PUT from localhost answers the existing named 400, NEVER a 500, and writes nothing', async () => {
        const res = await rawNoBodyRequest(createTestApp(), 'PUT', RENAME_PATH, 'localhost');
        // The regression lock: a missing body is a client error, not a crash.
        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', 'New map name is required');
        expect(JSON.stringify(res.body)).not.toMatch(/TypeError|Cannot destructure/);
        // Minimal-fix posture: this lane stays out of the write_rejected audit family.
        expect(addEntry).not.toHaveBeenCalled();
        expect(fs.writeFileSync).not.toHaveBeenCalled();
        expect(fs.unlinkSync).not.toHaveBeenCalled();
    });

    it('a no-body PUT from a visitor answers the 403 — the gate fires before any body handling (the old crash fired AHEAD of it)', async () => {
        const res = await rawNoBodyRequest(createTestApp(), 'PUT', RENAME_PATH, FOREIGN_HOST);
        expect(res.status).toBe(403);
        expect(res.body).toHaveProperty('error', 'Access denied: GM-only feature');
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('an empty-object body still answers the same named 400 (the guard makes no-body ≡ {} — create-lane symmetry)', async () => {
        const res = await putJson(RENAME_PATH, {});
        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', 'New map name is required');
    });

    it('a with-body rename still succeeds through the guard (happy path unchanged)', async () => {
        mockFsState.files.set(`${MAPS_DIR}/old-map.json`, JSON.stringify({ displayName: 'Old Map', name: 'old-map', type: 'indoor' }));
        const res = await putJson(RENAME_PATH, { newName: 'Renamed Map' });
        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('message', 'Map renamed successfully');
        expect(mockFsState.files.has(`${MAPS_DIR}/renamed-map.json`)).toBe(true);
        expect(mockFsState.files.has(`${MAPS_DIR}/old-map.json`)).toBe(false);
    });
});

describe('map description — no-body refusal (bug-maps-rename-description-nobody-500)', () => {
    it('a no-body PUT from localhost answers the named 400, NEVER a 500, and leaves the stored description untouched', async () => {
        const stored = JSON.stringify({ displayName: 'Test Map', description: 'Stored description' });
        mockFsState.files.set(`${MAPS_DIR}/test-map.json`, stored);
        const res = await rawNoBodyRequest(createTestApp(), 'PUT', DESCRIPTION_PATH, 'localhost');
        // The regression lock: a missing body is a client error, not a crash.
        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', 'Map description is required');
        expect(JSON.stringify(res.body)).not.toMatch(/TypeError|Cannot destructure/);
        // The bare-`|| {}` trap: a no-body PUT must NOT fall through to the
        // `description || ''` write and silently clear the stored description.
        expect(fs.writeFileSync).not.toHaveBeenCalled();
        expect(mockFsState.files.get(`${MAPS_DIR}/test-map.json`)).toBe(stored);
        // Minimal-fix posture: this lane stays out of the write_rejected audit family.
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('a no-body PUT from a visitor answers the 403 — the gate fires before any body handling (the old crash fired AHEAD of it)', async () => {
        const res = await rawNoBodyRequest(createTestApp(), 'PUT', DESCRIPTION_PATH, FOREIGN_HOST);
        expect(res.status).toBe(403);
        expect(res.body).toHaveProperty('error', 'Access denied: GM-only feature');
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('an empty-object body answers the same named 400 (field absent ≡ no-body behind the guard)', async () => {
        mockFsState.files.set(`${MAPS_DIR}/test-map.json`, JSON.stringify({ displayName: 'Test Map' }));
        const res = await putJson(DESCRIPTION_PATH, {});
        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error', 'Map description is required');
        expect(fs.writeFileSync).not.toHaveBeenCalled();
    });

    it('an explicit empty-string description still CLEARS (the tested clear face survives the field-presence check)', async () => {
        mockFsState.files.set(`${MAPS_DIR}/test-map.json`, JSON.stringify({ displayName: 'Test Map', description: 'Old description' }));
        const res = await putJson(DESCRIPTION_PATH, { description: '' });
        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('message', 'Map description updated successfully');
        const updated = JSON.parse(mockFsState.files.get(`${MAPS_DIR}/test-map.json`));
        expect(updated.description).toBe('');
    });

    it('a with-body description still sets (happy path unchanged)', async () => {
        mockFsState.files.set(`${MAPS_DIR}/test-map.json`, JSON.stringify({ displayName: 'Test Map', description: 'Old description' }));
        const res = await putJson(DESCRIPTION_PATH, { description: 'New description' });
        expect(res.status).toBe(200);
        expect(res.body).toHaveProperty('message', 'Map description updated successfully');
        const updated = JSON.parse(mockFsState.files.get(`${MAPS_DIR}/test-map.json`));
        expect(updated.description).toBe('New description');
    });
});