// @maintained-by-ai
/**
 * Owner 2026-12-28: the Kokoro TTS engine is OPTIONAL. These tests pin the
 * auto-start contract — installed ⇒ spawn uvicorn with the guide's Run-section
 * environment; NOT installed ⇒ ONE console line naming the checkout + the
 * install guide, no spawn, no throw; already listening ⇒ reuse, no spawn;
 * spawn/child failures ⇒ honest console lines. The app must NEVER fail over
 * the optional engine (narration degrades to the OS voice either way).
 *
 * Owner 2027-01-02: startKokoroEngine does not resolve until the engine's
 * startup logging has SETTLED — serving (/health answers), spawn failed,
 * child exited, or the bounded give-up timeout — so the caller's GM/player
 * URL banner prints LAST in the console even on a cold start.
 */
import path from 'path';
import os from 'os';
import fs from 'fs';
import { startKokoroEngine, ENGINE_STARTUP_TIMEOUT_MS } from './kokoroEngine.js';
import { spawn } from 'child_process';

// ---------------------------------------------------------------------------
// Mocks: fs state, a port probe, and a spawn child that emits events on demand
// ---------------------------------------------------------------------------

const fsState = new Set();
vi.mock('fs', () => ({
    default: {
        existsSync: vi.fn((p) => fsState.has(p)),
    },
}));

let portOpen = false;
vi.mock('net', () => ({
    default: {
        createConnection: vi.fn(() => {
            const handlers = {};
            const socket = {
                setTimeout: vi.fn(),
                once: vi.fn((event, fn) => { handlers[event] = fn; }),
                destroy: vi.fn(),
            };
            // Fire the outcome a tick later — the real socket emits events
            // only after the isPortOpen handlers are registered.
            Promise.resolve().then(() => {
                if (portOpen) handlers.connect?.();
                else handlers.error?.();
            });
            return socket;
        }),
    },
}));

vi.mock('child_process', () => ({
    spawn: vi.fn(() => {
        const handlers = {};
        return {
            // Model Node's EventEmitter: MANY listeners per event — the module
            // registers its logging handlers AND the boot-wait settle handlers
            // for 'error'/'exit', and emit must run them all in order.
            once: vi.fn((event, fn) => {
                handlers[event] = handlers[event] || [];
                handlers[event].push(fn);
            }),
            emitEvent: (event, ...args) => (handlers[event] || []).forEach((fn) => fn(...args)),
        };
    }),
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DIR = '/fake/kokoro-fastapi';
const WEIGHTS = path.join(DIR, 'api', 'src', 'models', 'v1_0', 'kokoro-v1_0.pth');
const DEFAULT_DIR = path.join(os.homedir(), 'Source', 'Kokoro-FastAPI');

let logSpy;
let errorSpy;

beforeEach(() => {
    fsState.clear();
    portOpen = false;
    delete process.env.KOKORO_DIR;
    vi.mocked(spawn).mockClear();
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    logSpy.mockRestore();
    errorSpy.mockRestore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

function installed() {
    process.env.KOKORO_DIR = DIR;
    fsState.add(DIR);
    fsState.add(WEIGHTS);
}

describe('startKokoroEngine — engine not installed', () => {
    it('logs ONE plain-English line naming the checkout and the install guide, and never spawns', async () => {
        // No KOKORO_DIR and nothing on disk → the default checkout is absent.
        await expect(startKokoroEngine()).resolves.toBeUndefined();
        expect(spawn).not.toHaveBeenCalled();
        const lines = logSpy.mock.calls.map((call) => call.join(' '));
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain('not installed');
        expect(lines[0]).toContain(DEFAULT_DIR);
        expect(lines[0]).toContain('docs/ai-tts-setup.md');
    });

    it('treats a checkout without the model-weights file as not installed', async () => {
        process.env.KOKORO_DIR = DIR;
        fsState.add(DIR); // checkout present, weights missing
        await startKokoroEngine();
        expect(spawn).not.toHaveBeenCalled();
        const line = logSpy.mock.calls.map((call) => call.join(' ')).join('\n');
        expect(line).toContain('not installed');
        expect(line).toContain(DIR);
        expect(line).toContain('docs/ai-tts-setup.md');
    });
});

describe('startKokoroEngine — engine already running', () => {
    it('reuses a listening engine on the port instead of double-starting', async () => {
        installed();
        portOpen = true;
        await expect(startKokoroEngine()).resolves.toBeUndefined();
        expect(spawn).not.toHaveBeenCalled();
        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('already listening'));
    });
});

describe('startKokoroEngine — installed and port free', () => {
    it('spawns uvicorn with the guide Run-section environment', async () => {
        installed();
        const promise = startKokoroEngine();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        const [cmd, args, opts] = vi.mocked(spawn).mock.calls[0];
        expect(cmd).toBe('uv');
        expect(args).toEqual(['run', '--no-sync', 'uvicorn', 'api.src.main:app', '--host', '127.0.0.1', '--port', '8880']);
        expect(opts.cwd).toBe(DIR);
        // Engine logs go straight to the app console (owner 2026-12-28).
        expect(opts.stdio).toEqual(['ignore', 'inherit', 'inherit']);
        expect(opts.env.USE_GPU).toBe('true');
        expect(opts.env.DEVICE_TYPE).toBe('mps');
        expect(opts.env.PYTORCH_ENABLE_MPS_FALLBACK).toBe('1');
        expect(opts.env.MODEL_DIR).toBe('src/models');
        expect(opts.env.VOICES_DIR).toBe('src/voices/v1_0');
        expect(opts.env.PYTHONPATH).toBe(`${DIR}:${path.join(DIR, 'api')}`);
        expect(opts.env.WEB_PLAYER_PATH).toBe(path.join(DIR, 'web'));
        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('Starting TTS engine'));
        // Settle the boot wait through the child's exit so the promise
        // resolves; the serving path is pinned in the boot-wait suite below.
        const child = vi.mocked(spawn).mock.results[0].value;
        child.emitEvent('exit', 0, null);
        await promise;
    });
});

describe('startKokoroEngine — boot wait: the URL banner must be last (owner 2027-01-02)', () => {
    it('holds the promise until the engine serves, then a short settle — never before', async () => {
        installed();
        const fetchMock = vi.fn(async () => ({}));
        vi.stubGlobal('fetch', fetchMock);
        const promise = startKokoroEngine();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        // No probe can succeed before the first poll; the promise must still
        // be pending right after spawn.
        await Promise.resolve();
        expect(fetchMock).not.toHaveBeenCalled();
        await promise; // first poll ≈1s later → serving → settle → resolve
        expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(1);
        expect(String(fetchMock.mock.calls[0][0])).toBe('http://127.0.0.1:8880/health');
    });

    it('gives up after the bounded timeout with ONE honest line — never holds the banner hostage', async () => {
        vi.useFakeTimers();
        installed();
        vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNREFUSED'); }));
        const promise = startKokoroEngine();
        // One async advance: yields to the port-probe microtask (spawn + the
        // wait timers arm at t≈0), fires every failing probe, and reaches the
        // give-up timeout at ENGINE_STARTUP_TIMEOUT_MS.
        await vi.advanceTimersByTimeAsync(ENGINE_STARTUP_TIMEOUT_MS + 5_000);
        await promise;
        expect(spawn).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('still not serving'));
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('docs/ai-tts-setup.md'));
    });
});

describe('startKokoroEngine — child failures never fail the app', () => {
    it('logs a failed start when the child errors (e.g. uv missing) without a duplicate exit line', async () => {
        installed();
        const promise = startKokoroEngine();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        const child = vi.mocked(spawn).mock.results[0].value;
        child.emitEvent('error', new Error('spawn ENOENT'));
        await promise; // the error settles the boot wait
        child.emitEvent('exit', -1, null);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Failed to start'));
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('docs/ai-tts-setup.md'));
        expect(errorSpy).toHaveBeenCalledTimes(1); // the exit line is suppressed after an error
    });

    it('logs honestly when the engine exits on its own', async () => {
        installed();
        const promise = startKokoroEngine();
        await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(1));
        const child = vi.mocked(spawn).mock.results[0].value;
        child.emitEvent('exit', 0, null);
        await promise; // the exit settles the boot wait
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('exited'));
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('OS voice'));
    });

    it('never throws — an internal error becomes a console line, not a failed start', async () => {
        vi.mocked(fs.existsSync).mockImplementation(() => { throw new Error('disk on fire'); });
        await expect(startKokoroEngine()).resolves.toBeUndefined();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('auto-start failed'));
        expect(spawn).not.toHaveBeenCalled();
    });
});