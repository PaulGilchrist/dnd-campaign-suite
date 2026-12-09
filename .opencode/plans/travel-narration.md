# Plan: Spoken Travel Narration (AI + TTS)

**Status:** planned · **Written:** 2026-12-09 · **Owner request:** 2026-12-09 planning discussion
**Program:** map/travel enhancement set (see `enhancements-program-2026-12.md`) — suggested build order 4 of 6

## Goal

Give travel the same spoken-narration affordance combat already has: a **per-client** narrator that speaks the journey aloud — hex advances, terrain changes, weather shifts, event triggers/resolves, route commitment, journey challenges, camps, and arrivals — using OS voice (zero setup) or the local AI's prose optionally voiced by the local Kokoro TTS engine, degrading honestly to the OS voice when the engine is down.

## Current state (grounded 2026-12-09)

- Combat narration is fully built: pure logic in `src/services/ui/narrationService.js` (log entry → descriptor → template sentence → serialized queue), side effects in `src/hooks/ui/useNarration.js`, mounted once above the view outlet (`NarrationProvider`), visible control in `initiative/NarrationControl.jsx`.
- Lanes: `POST /api/campaigns/:c/ai/narrate` (origin-blind, `aiConfigLive`-gated, **ephemeral** — zero log rows, zero state writes; owner ruling 2026-12-07) and `POST /api/tts/speech` (stateless local/RFC1918 proxy, per-line OS-voice fallback; `server/routes/tts.js`). Install record: `docs/ai-tts-setup.md`.
- Travel already writes a rich log family (advance/arrive/camp/weather/event accepted/skipped/re-rolled/extreme-weather halt) — narration can **read** existing seams; it must never write new ones.
- `NARRATION_MODES = ['off','os','ai']` and the two-sided sanitizer mirror law (client `sanitizeAiLine` ⇄ server `promptBuilder.js`) are pinned by tests on both sides.

## Design

### 1. Travel descriptors (new descriptor kinds)

Extend `narrationService.js` with travel descriptor builders fed by the existing travel log rows + new seams:

| kind | source seam | example template line |
|---|---|---|
| `advance` | travel advance log (density-gated, see §3) | "You cross into the foothills." |
| `terrain` | terrain change under the party marker | "The grass gives way to loose shale." |
| `weather` | weather roll / change event | "Rain sweeps in from the west." |
| `event` | event triggered / accepted / resolved | "Something moves in the treeline ahead." |
| `route` | route committed (Plan 1) | "The party takes the High Pass — the short, cruel road." |
| `challenge` | journey challenge opened / resolved (Plan 2) | "Three minds must solve the door, or it never opens." |
| `camp` | camp seam | "You make camp under a half-moon." |
| `arrival` | arrival toast seam | "You reach Nightstone as the bells ring vespers." |

Template sentences mirror `logService.describe*` phrasing law (spoken line and log row never contradict). AI mode sends the descriptor to the narrate lane; sanitizer + 220-char cap + fail-closed-to-template unchanged.

### 2. Server extension (minimal, same laws)

- `server/routes/campaigns-ai-narrate.js`: add the travel descriptor kinds to the per-type event validators (the route already validates every type; travel types join the same allowlist).
- `server/services/ai/promptBuilder.js`: travel narration prompt section (voice: road-worn chronicler; constraints identical — no dice, no state, no new facts beyond the descriptor).
- **Unchanged laws:** origin-blind (owner ruling 2026-12-07 — do NOT add a GM gate), `aiConfigLive` hard gate (AI-off campaigns 403 every origin), ephemeral (zero log rows, zero state writes), shared ≤20s timeout budget, TTS proxy endpoint rail untouched.

### 3. Density law (anti-chatter)

Advancing every hex would be noise. Default density: **advance/terrain lines fire on terrain change or every 3rd hex**; weather, events, route, challenge, camp, arrival always speak. Density is a per-client preference (later: GM-settable); no timers anywhere — density counts seams, never wall-clock.

### 4. UI

- Narration control moves from combat-only to a shared component: `NarrationControl` gains a `scope` prop (`combat` | `travel`), or a slim `TravelNarrationControl` sibling in `TravelPanel` — same mode toggle (off/os/ai), same Kokoro voice prefs, same per-client persistence. Owner decision needed only if the two controls should share one global mode (recommended: **one global mode**, one place to set it — the control surfaces on both the tracker and the travel panel).
- `NarrationProvider` already mounts above the outlet, so travel speech survives view switches (verify the hex-map view is inside the provider's scope — it should be; regression-test it).
- Board-clear retire law: travel narration retires at campaign switch / map deactivate (analog of the combat board-clear retire).

## Data & state

- No new persisted keys (narration is per-client, ephemeral, like combat). Per-client voice/mode prefs follow the existing storage law used by `useNarration` (client prefs, not game state).
- No data files.

## Authority & laws

- **Ephemeral law invariant:** the travel narrate lane writes zero log rows and zero game state. Travel log rows are READ, never written, by this feature.
- **No game timers** — the queue is event-driven; density counts seams.
- No-legacy: new descriptor kinds are additive; combat descriptors byte-unchanged.
- Origin-blind lane stays origin-blind (never re-add `isLocalhost` — the owner is not always the GM at the table).

## Verification (Playwright — mandatory, live)

Headless browsers cannot hear audio, so verification targets the **control surface, queue state, and honest-failure faces**:

1. `test-campaign` travel panel: narration control present on every origin (GM + LAN visitor tab), default **off**, mode persists across reload and across view switches (tracker ⇄ map).
2. OS mode: advance hexes → speechSynthesis call log (stubbed in test rig) receives template lines at the density law (terrain-change boundary + every-3rd-hex).
3. AI mode with AI configured: descriptor POST observed (bounded), sanitized line spoken; **AI off**: honest "AI unavailable" face + template takeover (mirror of the combat face).
4. Kokoro engine down (probe `docs/ai-tts-setup.md` rig, or refuse the endpoint): per-line OS-voice degradation, no silent stall.
5. Ephemeral proof: after a narrated travel session, campaign log row count is **unchanged** by narration, and no new change-data keys appear.
6. Screenshot: the travel narration control × {dark, light} × phone width.
7. Unit tests: descriptor builders + template sentences + both-side sanitizer mirror cases; `npm run lint`, `npm run test:run`, no-timers guard clean.

## Discoverability (future `/e2e-explore` runs)

- testids: `travel-narration-control`, `travel-narration-mode-<mode>`, `narration-ai-off-face`.
- Coverage rows on completion + depth seeds: *narration × view-switch mid-line*, *AI-on × engine-down fallback ladder*, *density law at camp seam*, *two clients, independent modes*.

## Interactions with other plans

- Consumes seams from **Plan 1** (route commit) and **Plan 2** (challenge open/resolve) — build after both, or stub the `route`/`challenge` descriptor kinds with unit tests first.
- Shares the control-component pattern with `initiative/NarrationControl.jsx` (extract, don't duplicate).

## Open questions

1. One global narration mode shared by tracker + travel panel (recommended) vs independent modes per surface?
2. Default density (terrain-change + every 3rd hex) — approve, or different?
3. Should arrival lines pull the destination's settlement name (needs Plan 5 binding) — Phase 2?

## Out of scope

- Remote/cloud TTS (localhost/RFC1918 rail is law).
- Narrating other players' private decisions.
- Music/ambience changes (the ambience player owns its own lane).
