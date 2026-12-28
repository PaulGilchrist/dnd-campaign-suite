// @maintained-by-ai
/**
 * Owner 2026-12-28: the Kokoro TTS engine is OPTIONAL. These tests pin the
 * auto-start contract — installed ⇒ spawn uvicorn with the guide's Run-section
 * environment; NOT installed ⇒ ONE console line naming the checkout + the
 * install guide, no spawn, no throw; already listening ⇒ reuse, no spawn;
 * spawn/child failures ⇒ honest console lines. The app must NEVER fail over
 * the optional engine (narration degrades to the OS voice either way).
 */
import path from 'path';
import os from 'os';
import fs from 'fs';
import { startKokoroEngine } from './kokoroEngine.js';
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
            once: vi.fn((event, fn) => { handlers[event] = fn; }),
            emitEvent: (event, ...args) => handlers[event]?.(...args),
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
        await expect(startKokoroEngine()).resolves.toBeUndefined();
        expect(spawn).toHaveBeenCalledTimes(1);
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
    });
});

describe('startKokoroEngine — child failures never fail the app', () => {
    it('logs a failed start when the child errors (e.g. uv missing) without a duplicate exit line', async () => {
        installed();
        await startKokoroEngine();
        const child = vi.mocked(spawn).mock.results[0].value;
        child.emitEvent('error', new Error('spawn ENOENT'));
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Failed to start'));
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('docs/ai-tts-setup.md'));
        child.emitEvent('exit', -1, null);
        expect(errorSpy).toHaveBeenCalledTimes(1); // the exit line is suppressed after an error
    });

    it('logs honestly when the engine exits on its own', async () => {
        installed();
        await startKokoroEngine();
        const child = vi.mocked(spawn).mock.results[0].value;
        child.emitEvent('exit', 0, null);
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