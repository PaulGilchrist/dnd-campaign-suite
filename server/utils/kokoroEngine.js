/**
 * Kokoro TTS engine auto-start (combat-narration Phase 2 — owner 2026-12-28).
 *
 * The engine is OPTIONAL: docs/ai-tts-setup.md installs it out-of-tree (native
 * uv + Kokoro-82M weights). When it IS installed, the app server starts it at
 * boot — loopback :8880 with the guide's Run-section environment — and the
 * engine's output flows straight into the app console. When it is NOT
 * installed, this logs ONE plain-English line saying so and points at the
 * guide; the app NEVER fails over an optional engine. The /api/tts/speech
 * proxy already degrades to the per-line OS voice whenever the engine is
 * unreachable, so narration keeps working either way.
 *
 * Location: KOKORO_DIR env var when set, else ~/Source/Kokoro-FastAPI (this
 * owner's checkout convention — other machines simply log "not installed").
 * "Installed" means the checkout directory AND the model-weights file exist;
 * anything else (broken venv, missing uv) surfaces through the child's
 * error/exit console lines, never through a failed app start.
 */
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';

// docs/ai-tts-setup.md — the guide's port and the app's default endpoint.
const ENGINE_PORT = 8880;
const INSTALL_GUIDE = 'docs/ai-tts-setup.md';
const MODEL_WEIGHTS = path.join('api', 'src', 'models', 'v1_0', 'kokoro-v1_0.pth');

function engineDir() {
    return process.env.KOKORO_DIR || path.join(os.homedir(), 'Source', 'Kokoro-FastAPI');
}

/** True when something is already listening on the engine port. */
function isPortOpen(port) {
    return new Promise((resolve) => {
        const socket = net.createConnection({ host: '127.0.0.1', port });
        const finish = (open) => { socket.destroy(); resolve(open); };
        // Network-probe timeout (bounds the connect attempt) — never game state.
        socket.setTimeout(750, () => finish(false));
        socket.once('connect', () => finish(true));
        socket.once('error', () => finish(false));
    });
}

/**
 * Start the optional TTS engine at app boot. NEVER throws and NEVER rejects —
 * every outcome (installed, not installed, already running, spawn failure)
 * ends in a console line, because narration degrades to the OS voice either way.
 */
export async function startKokoroEngine() {
    try {
        const dir = engineDir();
        if (!fs.existsSync(dir) || !fs.existsSync(path.join(dir, MODEL_WEIGHTS))) {
            console.log(`[kokoro] TTS engine not installed — no Kokoro-FastAPI checkout with model weights at ${dir}. Combat narration will use the OS voice. Install guide: ${INSTALL_GUIDE}`);
            return;
        }

        if (await isPortOpen(ENGINE_PORT)) {
            console.log(`[kokoro] TTS engine already listening on port ${ENGINE_PORT} — reusing it.`);
            return;
        }

        console.log(`[kokoro] Starting TTS engine from ${dir} (warmup takes ~30s; the OS voice narrates until it is up).`);

        const child = spawn(
            'uv',
            ['run', '--no-sync', 'uvicorn', 'api.src.main:app', '--host', '127.0.0.1', '--port', String(ENGINE_PORT)],
            {
                cwd: dir,
                env: {
                    ...process.env,
                    // The guide's Run section (Apple Silicon / MPS posture).
                    USE_GPU: 'true',
                    PYTHONPATH: `${dir}:${path.join(dir, 'api')}`,
                    MODEL_DIR: 'src/models',
                    VOICES_DIR: 'src/voices/v1_0',
                    WEB_PLAYER_PATH: path.join(dir, 'web'),
                    DEVICE_TYPE: 'mps',
                    PYTORCH_ENABLE_MPS_FALLBACK: '1',
                },
                // Engine logs go straight into the app console (owner
                // 2026-12-28). The child shares this process group, so a
                // terminal Ctrl+C stops both; a non-group kill may leave the
                // engine running — harmless, the port probe reuses it.
                stdio: ['ignore', 'inherit', 'inherit'],
            }
        );

        let failed = false;
        child.once('error', (err) => {
            failed = true;
            console.error(`[kokoro] Failed to start TTS engine: ${err.message} — narration falls back to the OS voice (${INSTALL_GUIDE}).`);
        });
        child.once('exit', (code, signal) => {
            if (!failed) {
                console.error(`[kokoro] TTS engine exited (code ${code}, signal ${signal}) — narration falls back to the OS voice.`);
            }
        });
    } catch (e) {
        // The engine is optional — auto-start never fails the app.
        console.error(`[kokoro] TTS engine auto-start failed: ${e?.message || e} — narration falls back to the OS voice (${INSTALL_GUIDE}).`);
    }
}