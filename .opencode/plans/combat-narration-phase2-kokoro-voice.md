# Combat Narration — Phase 2: Kokoro local neural voice

**Status:** planned — owner-approved 2026-12-07. **Prerequisite: Phase 1 shipped** (`combat-narration-phase1.md` — narration toggle, AI words lane, templates, queue). Do not start Phase 2 until Phase 1 is verified live.

## Goal

Upgrade the **AI TTS** mode's voice from the OS built-in voice to a **local open-source neural TTS engine** — owner constraint: open source, downloadable, runs locally ("only open source local TTS that we can download and make available to the app locally"). No cloud TTS, no API keys, no per-character cost. Chosen engine (owner-confirmed 2026-12-07): **Kokoro-82M via Kokoro-FastAPI**.

Mode semantics after Phase 2 (Phase 1 decisions stay pinned):

| Mode | Words | Voice |
|---|---|---|
| Off | — | — |
| OS TTS | Templates only — **zero model calls, zero TTS-service calls** (unchanged) | OS voice |
| AI TTS | AI-written line (Phase 1 lane) | **Kokoro neural voice when the engine is up → OS voice fallback per line when down** |

## Engine choice rationale (research 2026-12-07)

- **Kokoro-82M** (hexgrad): Apache 2.0 code AND weights (no per-voice license checks, no commercial clauses), 82M params, 54 voices / 8 languages, top of the TTS-Arena leaderboard (v1), runs on CPU with MPS fallback on Apple Silicon — ideal on the owner's Mac. Kokoro-FastAPI (active wrapper, pushed Nov 2026) serves an **OpenAI-compatible `POST /v1/audio/speech`** endpoint (text → WAV) plus a `/web` player and streaming — the same integration shape as the oMLX LLM setup.
- **Install caveat (security):** Kokoro's Hugging Face account was compromised in Nov 2026 and weights were altered — **pin the download version and verify its SHA-256** before first run. Record the pinned version + hash in this plan's Work log once the owner installs.
- Rejected: **Piper** (GPL engine, per-voice dataset licenses, flatter prosody, project seeking maintainers) — kept as the documented lightweight alternative; **cloud TTS** (owner ruled out); heavier cloners (Chatterbox archived, Qwen3-TTS/Fish Speech/CosyVoice — GPU-class or license risk).

## Owner-side install (documented here so the implementer can verify, not guess)

1. Install Kokoro-FastAPI (Docker image or pip wrapper — prefer the CPU/MPS Docker image; budget ~4.9 GB disk).
2. Verify the Kokoro weights download (pinned version + SHA-256 per the advisory above).
3. Run it; note the actual listen port from its README/config (commonly 8880 — **confirm at install, do not assume**) and that `POST /v1/audio/speech {input, voice, response_format:'wav'}` returns WAV bytes (`curl --max-time 10` a one-word synthesis as the health check).
4. Work log: record the endpoint URL + port + pinned version here.

## Architecture

### Transport decision: server-side speech proxy (no CORS gamble)

The browser page is served over plain http (dev :5173 / prod :80); a direct browser fetch to the Kokoro port is cross-origin and Kokoro-FastAPI's CORS posture is not guaranteed. Instead of betting on CORS headers, synthesis rides a new Express route that fetches server-side and returns the bytes:

- **`POST /api/tts/speech`** — body `{ endpoint, text, voice }`:
  - Validate `endpoint` as a **local/LAN http(s) URL** — reuse the `isLocalEndpoint` posture from `server/services/ai/providers/localProvider.js` (the same validator that keeps `aiConfig.endpoint` honest: http(s) + localhost/127.0.0.1/LAN). 400 plain-English otherwise. This is a forwarding route, not an open proxy.
  - Bounded timeout (AbortController, ~10s — speech synthesis of a ≤35-word sentence is seconds-class; the bound prevents a hung engine stalling the lane).
  - Upstream `POST {endpoint}/v1/audio/speech` with `{ input: text, voice, response_format: 'wav' }`; stream/return the WAV bytes with `Content-Type: audio/wav`.
  - Failure → plain-English 502/400 `{error}` (the app's JSON error shape); the client falls back (below).
  - **No GM gate** — like the narrate lane, this is a per-client listening utility (owner decision 2026-12-07, any-client narration); the endpoint-validation is the safety rail. Note: a player narrating from their own device may point `endpoint` at a TTS engine running on THEIR machine (LAN-reachable) — the proxy fetches it server-side; if unreachable, honest 502 → OS-voice fallback.
- Mount in `server.js` as its own small router file (`server/routes/tts.js`); no change-data wildcard interaction (concrete path, but mount before `campaigns-changedata.js` anyway per the route-order law).

### Client files

- **`src/services/ui/ttsEngine.js`** (pure, testable):
  - `synthesizeSpeech({ endpoint, text, voice })` → `ArrayBuffer` (WAV) via the proxy route; throws/returns a failure signal on non-ok.
  - `playWav(arrayBuffer)` — Web Audio API: `AudioContext.decodeAudioData` → `BufferSource.start()`; a module-level `AudioContext` resumed on the first user gesture (the narration toggle click — same autoplay-policy satisfaction as Phase 1's speechSynthesis).
  - Failure policy: ANY synthesis failure (engine down, bad audio, proxy 5xx) → `console.error` + return failure → the narrator speaks the line with the OS voice instead. Retry is natural: the NEXT event tries synthesis again (no timers, no backoff machinery — local fetch fails fast).
- **Phase 1 seam to upgrade — the voice leg of the queue:** `narrationService.js`'s serialized slot processor gains a voice step. Each resolved slot (AI line or template) is played by the **active voice engine for the current mode**: AI TTS mode → try Kokoro (`ttsEngine.synthesizeSpeech` + `playWav`), on failure → `speechSynthesis`. OS TTS mode → always `speechSynthesis` (unchanged, never touches the TTS endpoint). Order preservation: the sequencer awaits each utterance's completion before the next slot — `speechSynthesis` utterance `onend` / Web Audio `BufferSource.onended` (event callbacks, not timers). The depth-cap-8 drop-oldest and cancelAll behavior from Phase 1 carry over unchanged (cancelAll must also stop the currently playing buffer).
- **Per-client TTS config (localStorage UI prefs — same category as `narration-mode`, theme precedent):**
  - `tts-endpoint` — default `http://localhost:8880/v1`-style value confirmed at install (Work log); editable in a tiny settings popover attached to NarrationControl (input + save; no live validation on keystrokes — validation happens honestly at synthesis time with the OS-voice fallback).
  - `tts-voice` — default `af_heart` (Kokoro's top-rated A-grade American voice per the 2026 research); free-text field in the same popover. A voice-picker UI is explicitly deferred (54 voices; out of scope until the owner picks favorites).
  - These prefs describe the SPEAKING DEVICE, not the game — per-client is correct (a player may run their own engine); `no-local-game-state` stays green.
- **`NarrationControl.jsx`**: small gear/settings affordance visible in AI TTS mode (endpoint + voice fields); availability tooltip in AI mode gains the engine state ("Kokoro ready" / "Kokoro unreachable — OS voice" — probed on mode-toggle and refreshed after failures; NO periodic polling timers).

### What does NOT change

- The words pipeline (Phase 1 `ai/narrate` lane, templates, sanitizer, queue caps) — untouched.
- OS TTS mode — byte-identical behavior (zero Kokoro traffic, ever).
- Server AI services — untouched (no model calls added here).
- No new campaign/server state: TTS prefs are per-client localStorage; the proxy route is stateless.

## Compliance checklist

- **No timers:** synthesis bound = AbortController fetch timeout (allowed category); sequencing = completion events; probe = on-toggle + on-failure only. Run `node .opencode/plans/no-timers-guard.mjs`.
- **No backward compat:** one voice path per mode; no "legacy OS-only" dual branches — the fallback is the product's degradation ladder, pinned by tests, not a compat shim.
- **No silent fallbacks:** every engine failure `console.error`s before the OS-voice fallback speaks.
- **Endpoint safety:** `isLocalEndpoint` validation server-side; the proxy never forwards to arbitrary internet hosts.
- **Code style:** JS, ES modules, scoped CSS, Font Awesome, co-located tests.
- **Campaign lockdown:** live verification in `test-campaign` only.

## Tests

1. `ttsEngine.test.js` — synthesize success → ArrayBuffer; proxy non-ok → failure signal; `playWav` wiring with a mocked AudioContext; failure → caller-visible signal (no throw leaks).
2. Sequencer upgrade tests (extend Phase 1 `narrationService`/`useNarration` suites) — AI TTS + engine up: Kokoro plays, `speechSynthesis` untouched; AI TTS + engine down: OS voice speaks the SAME resolved text (AI line when available, template on AI failure); order preserved across mixed voices; cancelAll stops a playing buffer; OS mode never fetches the proxy.
3. `server/routes/tts.test.js` — 400 on non-local endpoint (pin the validator), 400 on empty text, 502 plain-English on upstream failure, 200 `audio/wav` passthrough on success (mocked upstream), no auth/GM gate (pins any-client decision).
4. `NarrationControl` settings-popover tests — visible only in AI TTS mode; endpoint/voice persist to localStorage; no validation fetches on keystroke.

## Live verification (after owner installs Kokoro-FastAPI; test-campaign only)

1. `npm run lint` + `npm run test:run` + no-timers guard.
2. Health-check the engine per the install section (`curl --max-time 10` one-word synthesis → WAV).
3. GM tab, AI TTS mode + engine up: run a fight → narration speaks in the Kokoro voice (audibly distinct from the OS voice); AI words still ride the Phase 1 lane.
4. Kill the engine → next lines fall back to the OS voice with console errors, no queue stall; restart engine → next events return to Kokoro (no reload needed).
5. OS TTS mode with engine UP: zero proxy traffic (network census) — the mode stays deterministic.
6. LAN-visitor tab with `tts-endpoint` pointed at the GM machine's LAN IP: visitor narrates through the engine via the proxy (any-client + per-client-endpoint live-proved).
7. Cold/warm model behavior unchanged from Phase 1 (words lane untouched).
8. Hygiene per playbook: pins byte-stable; no campaign churn beyond test-campaign.

## Work log (fill during implementation)

- Kokoro-FastAPI version pinned: _TBD_ · weights SHA-256 verified: _TBD_ · endpoint/port: _TBD_ · default voice: `af_heart`

## Out of scope (Phase 2)

- Voice-picker UI (endpoint + voice-name fields only until the owner curates favorites).
- Streaming synthesis (whole-sentence WAV first; streaming is an optimization if latency ever demands it).
- Narrating with cloned/custom voices, multi-voice character dialogue.
- TV-tier control variant (Phase 1 follow-up).
- Out-of-combat narration (owner chose combat-only).
