# AI TTS Setup — Kokoro-82M via Kokoro-FastAPI (PERMANENT GUIDE)

> **This document is permanent — never delete it.** Owner ruling 2026-12-07: anyone who
> clones/pulls this project uses it to set up local text-to-speech on their own computer.
> It is deliberately kept OUT of `.opencode/plans/` (plan files are removed when a phase
> completes; this guide outlives every phase).

## Why this exists

The D&D Campaign Suite's combat narration (initiative tracker, "AI TTS" mode) speaks
through the OS built-in voice by default. For a natural narrator voice, the owner chose
**open-source, local-only TTS** (no cloud services, no API keys, no per-character cost):
**Kokoro-82M**, served by **Kokoro-FastAPI** (`github.com/remsky/Kokoro-FastAPI`,
Apache-2.0, actively maintained). Kokoro is the most-downloaded open TTS model on
Hugging Face, tops the TTS-Arena leaderboard, and runs comfortably on Apple Silicon
(Apple GPU / MPS) or CPU.

Once running, the app's Phase 2 voice lane points at it (per-client endpoint setting,
default `http://localhost:8880/v1`). The service is also useful standalone for any
OpenAI-compatible TTS client.

## Requirements

- **uv** (Astral's Python manager — `brew install uv` or
  `curl -LsSf https://astral.sh/uv/install.sh | sh`). **No Docker needed** — the owner
  chose the native install 2026-12-07.
- ~3–4 GB disk for the venv (PyTorch et al) + model weights (one-time).

## Install (native uv — recommended)

```bash
git clone https://github.com/remsky/Kokoro-FastAPI.git
cd Kokoro-FastAPI

# 1. Environment (locked, deterministic; on macOS this resolves the MPS-capable torch build)
uv sync --frozen --extra cpu

# 2. Model weights — hash-verified download (see the security note below)
uv run --no-sync python docker/scripts/download_model.py --output api/src/models/v1_0
```

### Run it (Apple Silicon, MPS)

```bash
cd Kokoro-FastAPI
export USE_GPU=true
export PYTHONPATH="$PWD:$PWD/api"
export MODEL_DIR=src/models
export VOICES_DIR=src/voices/v1_0
export WEB_PLAYER_PATH="$PWD/web"
export DEVICE_TYPE=mps
export PYTORCH_ENABLE_MPS_FALLBACK=1   # CPU fallback for ops MPS lacks
uv run --no-sync uvicorn api.src.main:app --host 127.0.0.1 --port 8880
```

- The repo ships this as **`./start-gpu_mac.sh`** (same steps; binds `0.0.0.0` by
  default — override with `HOST=127.0.0.1 ./start-gpu_mac.sh`). Binding loopback is
  recommended: the app reaches the engine server-side from the same machine, so there
  is no need to expose it on the LAN.
- **First synthesis loads the model** — first call is slower, subsequent calls are
  seconds-class.
- **If MPS misbehaves**, run on CPU instead: omit the `USE_GPU`/`DEVICE_TYPE`/
  `PYTORCH_ENABLE_MPS_FALLBACK` exports and start uvicorn the same way — Kokoro-82M
  is fast enough on CPU for one-sentence narration.
- Intel Macs / Linux CPU: same flow, just no MPS exports (`DEVICE_TYPE` unset → CPU).

## Security note (November 2026 Hugging Face advisory)

The Kokoro project's Hugging Face account was briefly compromised in Nov 2026
(researchers registered a lapsed `hexgrad.com` domain and reset the password; they
fine-tuned a copy of the weights as a **security demonstration — nothing was uploaded**
and the account was secured). **The native install path is covered by the repo's own
safeguards** (`docker/scripts/download_model.py`):

- Weights download from a **pinned HF commit** (`41e5892…`) and are checked against
  **hardcoded SHA-256 hashes**; files move into place only after the checksum passes.
- A checksum failure falls back to the project's own GitHub release mirror
  (`v0.1.4` assets); if that also fails, **the server refuses to start**.
- Existing on-disk weights are re-validated on every start; upstream `config.json`
  drift logs a warning.

Record of what is installed here (update on every deliberate upgrade):

| Item | Value |
|---|---|
| Repo clone | `/Users/paulgilchrist/Source/Kokoro-FastAPI` |
| Repo commit | `b59f648ba180460f7768c523d277d3c3c9c5a3a9` (2026-11-26) |
| Service version | `0.10.1-rc1` (repo `VERSION`) |
| Model commit (HF) | `41e5892b9d8b43e56fc560f892312a328a410973` |
| `kokoro-v1_0.pth` SHA-256 | `496dba118d1a58f5f3db2efc88dbdc216e0483fc89fe6e47ee1f2c53f18ad1e4` (verified by the download script) |
| Default voice | `af_heart` |
| Installed & verified | 2026-12-07 — native uv (MPS env), loopback bind `127.0.0.1:8880`; `/v1/audio/voices` 200 with `af_heart`; cold synthesis 1.6 s, warm 0.87 s (HTTP 200 `audio/wav`, PCM 16-bit mono 24 kHz) |

## Verify it works

```bash
# 1. Voice list (also the cheapest health check)
curl --max-time 10 localhost:8880/v1/audio/voices

# 2. Real synthesis + playback (macOS)
curl --max-time 30 -X POST localhost:8880/v1/audio/speech \
  -H 'Content-Type: application/json' \
  -d '{"model":"kokoro","input":"The goblin staggers, bloodied and bleeding.","voice":"af_heart","response_format":"wav"}' \
  -o /tmp/kokoro-test.wav && afplay /tmp/kokoro-test.wav
```

- **Web UI:** `http://localhost:8880/web` — test voices in the browser.
- **API docs:** `http://localhost:8880/docs` (OpenAI-compatible `/v1/audio/speech`).

## Choosing a voice

Default for the app: **`af_heart`** (top-rated A-grade American English voice). Full
list: `GET /v1/audio/voices` (ids like `af_bella`, `bm_george`, `bf_emma`…). Voice
combining (`"af_sky+af_bella"`) is supported by the endpoint but not by the app's
Phase 2 config (single voice name).

## How the app uses it (Phase 2)

The app never talks to Kokoro directly from the browser (avoids a CORS dependency):
a stateless Express proxy (`POST /api/tts/speech`, local-endpoint-validated) forwards
text to your Kokoro service and returns the WAV. The narration control's AI TTS mode
speaks through the engine when it's up and falls back to the OS voice per line when
it's down. See `.opencode/plans/combat-narration-phase2-kokoro-voice.md` for the
implementation plan (that file IS disposable; this guide is not).

## Updating

```bash
cd Kokoro-FastAPI
git pull
uv sync --frozen --extra cpu     # re-sync the venv against the updated lock
# weights re-validate automatically on next start; re-download only if invalidated
```

Re-verify with the health checks above after every update, and update the pin table.

## Troubleshooting

- **Port already taken:** start uvicorn with `--port 8881` (and point the app's TTS
  endpoint setting at the new port).
- **Server logs:** printed to the console where you started uvicorn.
- **First synthesis is slow:** the model loads into memory on first use — subsequent
  calls are seconds-class. Inference is synchronous (one synthesis at a time), which
  is fine for one-sentence narration lines.
- **No audio from the app:** check the narration control's AI-mode status (engine
  unreachable means the OS voice spoke instead; the browser console logs the failure).
- **`uv sync` fails building `pyopenjtalk` with `fatal error: 'fstream' file not
  found`** (a standalone `#include <fstream>` test also fails): your Command Line
  Tools are incomplete — clang searches a stale/empty
  `/Library/Developer/CommandLineTools/usr/include/c++/v1` while the real headers
  live in `SDKs/MacOSX.sdk/usr/include/c++/v1`, which isn't in the search path.
  `pyopenjtalk` is source-only on PyPI (no wheels; the prebuilt `pyopenjtalk-plus`
  fork publishes wheels under a different dist name that can't satisfy the lock),
  so the C++ build is unavoidable on macOS. Fix (either):
  - Reinstall the CLT properly: `sudo rm -rf /Library/Developer/CommandLineTools
    && xcode-select --install`, or
  - Build-time workaround (no sudo):
    `export CXXFLAGS="-isystem $(xcrun --show-sdk-path)/usr/include/c++/v1"`
    before `uv sync --frozen --extra cpu`.

## Alternative engine (not used — recorded for completeness)

**Piper** (`pip install "piper-tts[http]"`, built-in server on port 5000,
`/synthesize`) is faster on tiny hardware but was rejected by owner decision
2026-12-07: flatter prosody, GPL engine, per-voice dataset licenses, project seeking
maintainers.

**Docker route** (not used on the owner's machine — owner chose native 2026-12-07):
`docker run --name kokoro-tts --restart unless-stopped -d -p 8880:8880
ghcr.io/remsky/kokoro-fastapi-cpu:latest` — same API, same pin table discipline.
