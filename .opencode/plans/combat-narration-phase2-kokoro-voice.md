# Combat Narration — Phase 2: Kokoro local neural voice

**Status:** CODE COMPLETE + server-side live-verified 2026-12-07 — remaining:
owner browser listen-test (hard reload → AI TTS mode → deal damage → hear the
Kokoro voice; gear popover for endpoint/voice). Plan is disposable per the owner
rule once that listen confirms.
**Prerequisite: Phase 1 SHIPPED + LIVE-VERIFIED** (commits `9acec7670` + `da9cfe37b`
"TTS Audio Phase 1", committed by the owner; this plan's Phase 1 predecessor file
`combat-narration-phase1.md` was removed per the owner rule "when a phase is complete
and fully tested, remove the plan file" — recoverable via git at those commits).

## Shipped state (Phase 1 — the base this plan upgrades; do NOT rebuild)

- **Persistence law (owner listen 2026-12-07):** the audio lane mounts ONCE per
  campaign at the APP level — `src/components/narration/NarrationProvider.jsx` wraps
  the ErrorBoundary above the view outlet in `src/App.jsx` (MusicPlayer persistence
  pattern: sound happens regardless of which view/component is loaded).
  `NarrationControl.jsx` (initiative header) is a pure context consumer
  (`src/hooks/ui/NarrationContext.js` — inert default OFF outside a provider, so
  bare renders in unit tests are safe); TV mode hides the button, audio keeps
  running; campaign swap cancels pending lines.
- **Core hook:** `src/hooks/ui/useNarration.js` — mode `'off'|'os'|'ai'` persisted in
  localStorage `narration-mode`; SSE fan-in via the ONE shared connection
  (`subscribeToSSE`); AI-mode warm-up ping + `getAiStatus` fired inside the enabling
  click; OS speech lane via `window.speechSynthesis`.
- **Pure logic:** `src/services/ui/narrationService.js` — event descriptors from log
  SSE frames (`hp_change`/`spell`/`death_save`/`encounter`) + round/turn seams from
  `change-<c>-combatSummary` frames (first frame seeds silently — no history replay);
  template sentences; `sanitizeAiLine`; serialized queue (order == board order,
  depth cap 8 drops oldest, generation-token cancel).
- **Words lane:** `POST /api/campaigns/:campaign/ai/narrate`
  (`server/routes/campaigns-ai-narrate.js`) — ANY origin (owner §12 exception,
  precedent spell-overlay 2026-11-08; recorded in AGENTS.md lane matrix); hard gate
  `aiConfigLive`; EPHEMERAL (zero log rows, zero state writes); `askNarrator` in
  `server/services/ai/index.js` (single attempt, 20s cap); narrator prompt +
  `sanitizeNarrationLine` in `server/services/ai/promptBuilder.js`; client
  `askAiNarrate` in `src/services/ai/aiClient.js` (4s AbortController → template
  fallback + `console.error` — the degradation is the product, never silent).
- **Round-leg law (owner listen 2026-12-07):** turn events carry NO round leg ANYWHERE
  (client seam builder, server validator drops a round field, prompt facts, plus
  system-prompt rule 5) — round announcements belong to the round seam only.
- **0-HP vocabulary TYPE-SPLIT:** monsters "is Defeated!", players "falls
  unconscious!" (ZA 2026-11-23 law; producer stamps `isPlayer` at applyDamage.js).
- **Model pin:** campaign `aiConfig` = `Qwen4-35B-A3B-oQ4e-mtp` at
  `http://localhost:8000/v1` (oMLX, live-verified). Cold-model calls honestly hit
  the 4s client abort → template fallback (by design; warm-up covers it).
- **Docs already codified:** AGENTS.md (combat-narration exception bullet + "AI
  narration words" matrix row), `docs/test-setup-playbook.md` ("Combat narration rig"
  bullet), `docs/app-exploration.md` (Coverage row drives future e2e-explore).

## Goal

Upgrade the **AI TTS** mode's voice from the OS built-in voice to a **local
open-source neural TTS engine** — owner constraint: open source, downloadable, runs
locally ("only open source local TTS that we can download and make available to the
app locally"). No cloud TTS, no API keys, no per-character cost. Engine (owner-
confirmed 2026-12-07): **Kokoro-82M via Kokoro-FastAPI**.

| Mode | Words | Voice after Phase 2 |
|---|---|---|
| Off | — | — |
| OS TTS | Templates only — **zero model calls, zero TTS-service calls** (UNCHANGED) | OS voice (byte-identical) |
| AI TTS | AI-written line (Phase 1 lane, untouched) | **Kokoro neural voice when the engine is up → OS voice fallback per line when down** |

## Engine rationale (research 2026-12-07 — settled, do not re-litigate)

- **Kokoro-82M** (hexgrad): Apache-2.0 code AND weights, 82M params, 54 voices /
  8 languages, top TTS-Arena leaderboard, runs on CPU including Apple Silicon.
  **Kokoro-FastAPI** (`github.com/remsky/Kokoro-FastAPI`, active wrapper) serves an
  OpenAI-compatible `POST /v1/audio/speech` (text → WAV), `GET /v1/audio/voices`,
  `/web` player — port **8880**.
- Rejected: Piper (GPL, flatter prosody — recorded as alternative in the permanent
  guide), cloud TTS (owner ruled out), GPU-class cloners.
- Security: Kokoro's HF account was compromised Nov 2026 — **pin the image/release
  tag + verify weights SHA-256** at install (advisory documented in the guide).

## Install (PERMANENT guide — pointer, not duplicated here)

Setup lives in **`docs/ai-tts-setup.md`** — a PERMANENT, git-tracked doc (owner
ruling 2026-12-07: never delete; anyone who pulls the project uses it to set up TTS
on their own machine; deliberately NOT in `.opencode/plans/` which gets cleaned).
**Owner decision 2026-12-07: NATIVE install — no Docker.** The guide's primary path
is the repo's native uv flow: clone → `uv sync --frozen --extra cpu` → hash-verified
`docker/scripts/download_model.py` → uvicorn with the `start-gpu_mac.sh` env
(MPS, loopback bind 127.0.0.1:8880). Health checks: `/v1/audio/voices` + one-word
`/v1/audio/speech` synthesis; `af_heart` default voice. Docker route kept in the
guide as the documented alternative only.

Machine quirk during install (recorded in the guide's troubleshooting): this Mac's
Command Line Tools were incomplete at install time — clang's toolchain
`usr/include/c++/v1` was a stale 2023 directory, so C++ builds failed
(`'fstream' file not found`). The `pyopenjtalk` build completed with
`export CXXFLAGS="-isystem $(xcrun --show-sdk-path)/usr/include/c++/v1"`; the
owner repaired the CLT the same day (system C++ verified healthy after — the
workaround is no longer needed on this machine, but the guide keeps the entry for
other pullers).

Implementation note: the code below is fully buildable + unit-testable WITHOUT the
engine running (engine-down is the OS-fallback path anyway) — the engine is only
needed for the live-verification section.

## Architecture

### Transport: server-side speech proxy (no CORS gamble)

The page is served over plain http (dev :5173 / prod :80); a direct browser fetch to
the Kokoro port is cross-origin and Kokoro's CORS posture is not guaranteed.
Synthesis rides a new stateless Express route that fetches server-side:

- **`POST /api/tts/speech`** — new file `server/routes/tts.js`, body
  `{ endpoint, text, voice }`:
  - Validate `endpoint` as a **local/LAN http(s) URL** — reuse the `isLocalEndpoint`
    posture from `server/services/ai/providers/localProvider.js` (the validator that
    keeps `aiConfig.endpoint` honest). 400 plain-English otherwise. This is a
    forwarding route, not an open proxy.
  - Bounded timeout (AbortController, ~10s — one sentence is seconds-class; the
    bound stops a hung engine stalling the lane).
  - Upstream `POST {endpoint}/v1/audio/speech` with
    `{ input: text, voice, response_format: 'wav' }`; return WAV bytes with
    `Content-Type: audio/wav`.
  - Failure → plain-English 502/400 `{error}` (the app's JSON error shape); the
    client falls back.
  - **No GM gate** — like the narrate lane, a per-client listening utility (owner
    any-client decision 2026-12-07). A player may point `endpoint` at a TTS engine
    on THEIR machine (LAN-reachable); the proxy fetches it server-side, honest 502
    → OS-voice fallback if unreachable.
  - Mount in `server.js` as its own small router BEFORE `campaigns-changedata.js`
    per the route-order law (concrete path, but position-proven order wins).

### Client files

- **`src/services/ui/ttsEngine.js`** (pure, testable):
  - `synthesizeSpeech({ endpoint, text, voice })` → `ArrayBuffer` (WAV) via the
    proxy; failure signal (not throw) on non-ok.
  - `playWav(arrayBuffer)` — Web Audio API: module-level `AudioContext`, `resume()`
    on the first user gesture (the narration toggle click — same autoplay-policy
    satisfaction as Phase 1's speechSynthesis), `decodeAudioData` →
    `BufferSource.start()`.
  - Failure policy: ANY synthesis failure (engine down, bad audio, proxy 5xx) →
    `console.error` + failure signal → the line speaks with the OS voice instead.
    Retry is natural: the NEXT event tries synthesis again (no timers/backoff —
    local fetch fails fast).
- **Sequencer upgrade — the voice leg of the queue** (Phase 1 seam):
  `useNarration.js`'s serialized slot processor gains a voice step. Each resolved
  slot (AI line or template) is spoken by the active voice engine for the current
  mode: AI TTS → try Kokoro (`synthesizeSpeech` + `playWav`), on failure →
  `speechSynthesis`; OS TTS → always `speechSynthesis` (never touches the TTS
  endpoint, byte-identical). Order preserved: the sequencer awaits each utterance's
  completion before the next slot — `speechSynthesis` `onend` / Web Audio
  `BufferSource.onended` (event callbacks, NOT timers). Depth-cap-8 drop-oldest and
  cancelAll carry over unchanged; cancelAll must also stop a currently playing
  buffer.
- **Per-client TTS config (localStorage UI prefs — same category as `narration-mode`,
  theme precedent; `no-local-game-state` stays green):**
  - `tts-endpoint` — default `http://localhost:8880/v1` (confirm actual port at
    install; record in Work log); editable in a tiny settings popover attached to
    NarrationControl. No validation on keystrokes — validation happens honestly at
    synthesis time with the OS-voice fallback.
  - `tts-voice` — default `af_heart` (Kokoro's top-rated A-grade American voice);
    free-text field in the same popover. Voice-picker UI explicitly deferred.
  - These prefs describe the SPEAKING DEVICE, not the game — per-client is correct
    (a player may run their own engine).
- **`NarrationControl.jsx`**: small gear/settings affordance visible ONLY in AI TTS
  mode (endpoint + voice fields, scoped CSS); AI-mode availability tooltip gains
  engine state ("Kokoro ready" / "Kokoro unreachable — OS voice" — probed on
  mode-toggle and after failures; NO periodic polling timers).

### What does NOT change

- The words pipeline (narrate lane, templates, sanitizer, queue caps) — untouched.
- OS TTS mode — byte-identical (zero Kokoro traffic, ever).
- Server AI services — untouched (no model calls added here).
- No new campaign/server state: TTS prefs are per-client localStorage; the proxy
  route is stateless.

## Compliance checklist

- **No timers:** synthesis bound = AbortController fetch timeout (allowed category);
  sequencing = completion events; probe = on-toggle + on-failure only. Run
  `node .opencode/plans/no-timers-guard.mjs`.
- **No backward compat:** one voice path per mode; the fallback is the product's
  degradation ladder pinned by tests, not a compat shim.
- **No silent fallbacks:** every engine failure `console.error`s before the OS
  voice speaks.
- **Endpoint safety:** `isLocalEndpoint` validation server-side; never forwards to
  arbitrary internet hosts.
- **Code style:** JS, ES modules, scoped CSS (no inline styles, no `!important`),
  Font Awesome, co-located tests.
- **Campaign lockdown:** live verification in `test-campaign` ONLY.
- **Commits:** the OWNER commits work themselves — agent git is read-only.

## Tests (co-located, minimal-set-first; full suite once at the end)

1. `ttsEngine.test.js` — synthesize success → ArrayBuffer; proxy non-ok → failure
   signal; `playWav` wiring with a mocked AudioContext; failure → caller-visible
   signal (no throw leaks).
2. Sequencer upgrade tests (extend Phase 1 `narrationService`/`useNarration`
   suites) — AI TTS + engine up: Kokoro plays, `speechSynthesis` untouched; AI TTS
   + engine down: OS voice speaks the SAME resolved text (AI line when available,
   template on AI failure); order preserved across mixed voices; cancelAll stops a
   playing buffer; OS mode never fetches the proxy.
3. `server/routes/tts.test.js` — 400 non-local endpoint (pin the validator), 400
   empty text, 502 plain-English on upstream failure, 200 `audio/wav` passthrough
   on success (mocked upstream), no auth/GM gate (pins any-client decision).
4. `NarrationControl` settings-popover tests — visible only in AI TTS mode;
   endpoint/voice persist to localStorage; no validation fetches on keystroke.

## Live verification (after owner installs Kokoro-FastAPI; test-campaign only)

1. `npm run lint` + `npm run test:run` + no-timers guard.
2. Health-check the engine per `docs/ai-tts-setup.md` (`curl --max-time 10`
   one-word synthesis → WAV).
3. GM tab, AI TTS mode + engine up: run a fight → narration speaks in the Kokoro
   voice (audibly distinct from the OS voice); AI words still ride the Phase 1 lane.
4. Kill the engine → next lines fall back to the OS voice with console errors, no
   queue stall; restart engine → next events return to Kokoro (no reload needed).
5. OS TTS mode with engine UP: zero proxy traffic (network census) — deterministic.
6. LAN-visitor tab with `tts-endpoint` pointed at the GM machine's LAN IP: visitor
   narrates through the engine via the proxy (any-client + per-client-endpoint
   live-proved).
7. Persistence-law regression from Phase 1: damage narrated while sitting on a
   character sheet/map view still speaks in the new voice.
8. Hygiene per playbook: pins byte-stable; no campaign churn beyond test-campaign.

## Work log (fill during implementation)

- **Engine install (native, no Docker — owner decision 2026-12-07):**
  repo `/Users/paulgilchrist/Source/Kokoro-FastAPI` @ commit
  `b59f648ba180460f7768c523d277d3c3c9c5a3a9` (2026-11-26) · service version
  `0.10.1-rc1` · venv CPython 3.12.11 (uv, `--frozen --extra cpu`) · torch 2.8.0
  (macOS MPS build; `DEVICE_TYPE=mps` + `PYTORCH_ENABLE_MPS_FALLBACK=1`) · model
  pinned HF commit `41e5892b9d8b43e56fc560f892312a328a410973`, `kokoro-v1_0.pth`
  SHA-256 `496dba11…ad1e4` (verified by the repo's own download script at fetch
  time) · endpoint `http://localhost:8880/v1` (loopback bind) · default voice
  `af_heart` · **server verified live 2026-12-07**: `/v1/audio/voices` 200 +
  `af_heart` present; cold synthesis 1.6 s, warm 0.87 s (HTTP 200 `audio/wav`,
  PCM 16-bit mono 24 kHz). Engine currently RUNNING in a background shell
  (uvicorn `api.src.main:app`, MPS env per the guide). Optional inno clone-tuner
  weights fetched but its config drifted from the pin digest — unused by
  `/v1/audio/speech`, recorded, not chased.
- Build quirk: CXXFLAGS isystem workaround for this Mac's incomplete CLT (see
  Install section + guide troubleshooting). Owner repaired the CLT the same day.
- **Implementation (2026-12-07):** `server/routes/tts.js` (+ `tts.test.js` —
  endpoint rail, body contract, passthrough, honest 502s, any-origin pin) mounted
  in `server.js` before the changedata wildcard · `src/services/ui/ttsEngine.js`
  (+ `ttsEngine.test.js` — prefs, proxy call + TTS_TIMEOUT bound, Web Audio leg,
  stopCurrentSpeech, resetAudioEngine test seam) · `useNarration.js` voice leg
  (AI mode: synthesize → playWav → per-line OS-voice degradation keeping the SAME
  resolved words; engine probe + primeAudioContext inside the enabling click;
  off/teardown stop BOTH lanes) · `NarrationContext` gains `ttsReady` ·
  `NarrationControl` gear popover (AI-mode only; Save/Cancel; no keystroke
  fetches) + scoped CSS · `useNarration.test.js` +8 voice-leg tests (engine
  down default keeps the Phase 1 suite on the unchanged fallback leg; mixed-voice
  board-order test).
- **Gates:** targeted 134 tests / 6 files green · lint 0/0 · no-timers guard 51
  sites OK (new site = the synthesis fetch-timeout abort) · full suite 3830/3835
  files pass — only the 5 known campaign-data-drift suites fail (baseline
  unchanged, owner-ruling territory).
- **Live (test-campaign machine, via Express):** proxy → real engine 200
  `audio/wav` 125 KB PCM ✓ · visitor origin (Host `192.168.0.44:5173`) 200 ✓
  (any-client law live-proved) · internet endpoint 400 plain-English ✓ · empty
  text 400 ✓ · engine down (dead port) honest 502 ✓. Browser listen-test:
  _pending owner_.

## Known environment notes (post-compact context)

- **5 failing suites are campaign-data drift, NOT code — do not chase:**
  `rules-carryingCapacity.test.js` + `spellPreparationService.uncovered.prepareSpellCast.test.js`
  (HexWarlock.json load), `trackedResourcesOwnership.test.js` (EvasiveFighter hp 3/3
  vs 4/4), `party.test.js` (pins roster 15, disk has 12), `storyBible.test.js`.
  Owner attempted `97c4f85cf` without a fix sticking; editing `public/campaigns/**`
  requires an owner Data-Authority ruling. Baseline for Phase 2: narration scope is
  149 test files green.
- oMLX live at `http://localhost:8000/v1` serving `Qwen4-35B-A3B-oQ4e-mtp`;
  `test-campaign` aiConfig already seeded. Dev pair runs via `npm run dev`
  (background shell); Express does NOT hot-reload — restart it after server-side
  edits. Browser tabs need a HARD reload after App-level hook changes.

## Out of scope (Phase 2)

- Voice-picker UI (endpoint + voice-name fields only until the owner curates
  favorites).
- Streaming synthesis (whole-sentence WAV first; streaming only if latency demands).
- Cloned/custom voices, multi-voice character dialogue.
- TV-tier control variant (Phase 1 follow-up).
- Out-of-combat narration (owner chose combat-only).
