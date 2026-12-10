# Plan: Spoken Travel Narration (AI + TTS)

**Status:** shipped 2026-12-10 · **Written:** 2026-12-09 · **Owner request:** 2026-12-09 planning discussion
**Program:** map/travel enhancement set (see `enhancements-program-2026-12.md`) — suggested build order 4 of 6
**Sources:** `src/services/ui/narrationService.js` (travelNarrationStep + TRAVEL_ADVANCE_EVERY + travel template family), `src/hooks/ui/useNarration.js` (travel seam closure + log-lane routing + map-activate retire), `src/components/initiative/NarrationControl.jsx` (+ `.css` travel-panel token override; `scope` prop), `src/components/hex-map/TravelPanel.jsx` (control in panel header), `server/routes/campaigns-ai-narrate.js` (travel validators), `server/services/ai/promptBuilder.js` (TRAVEL_NARRATION_SYSTEM + travel facts). Coverage: `docs/app-exploration.md` → "TRAVEL-NARRATION completion depth seeds". Evidence: `tests/e2e/screenshots/travel-narration-2026-12/` (01–04).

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

## Open questions — RESOLVED at implementation (2026-12-10)

1. **One global narration mode** shared by tracker + travel panel (the plan's recommended ruling). Implementation: both faces are the SAME `NarrationControl` (scope prop `combat` | `travel`) reading/writing the single per-client pref through the one `NarrationProvider` — the two surfaces cannot tell different stories. Live-proved: tracker face and travel-panel face show the same mode after a reload + view switch.
2. **Default density approved as written** — `TRAVEL_ADVANCE_EVERY = 3` (terrain change or every 3rd plain advance). Per-client preference remains future work (GM-settable later); the constant is the single source. Two cadence rulings fell out of the live ride and are pinned by tests: an `advance_with_event` hex speaks the event and does NOT count toward the every-3rd law (the event line owns that hex — anti-chatter), and `camp` restarts the count while `arrived` reseeds the bag FRESH.
3. **Arrival settlement names stay Phase 2** — needs the Plan 5 (map-campaign-weave) POI↔settlement bindings; the arrival template is the honest "You reach your destination." until then.

## Implementation log (2026-12-10)

- **Client:** `narrationService.js` gained `travelNarrationStep` (pure: travel log row → spoken descriptors + next density state), `TRAVEL_ADVANCE_EVERY`, `FRESH_TRAVEL_DENSITY`, and the travel template family (`advance`/`terrain`/`weather`/`event`/`route`/`challenge`/`camp`/`arrival`); `buildTemplateSentence` routes travel types to it (combat cases byte-unchanged). `useNarration.js` gained the travel seam closure (owns the density bag; recreated per subscribe = the LIVE-FRAMES-ONLY reseed analog), log-lane routing (`type:'travel'` rows ride the seam; combat rows unchanged), and the map-deactivate retire (`map-activate-<c>` frame with `activeMap: null` → `cancelAll()` + reseed). `NarrationControl` gained the `scope` prop + travel testids (`travel-narration-control`, `travel-narration-mode-<mode>`, `narration-ai-off-face` — the button's testid swaps to the off-face in the AI-unavailable state; the mode stays readable via class + aria); its CSS re-scoped from `.initiative` to the component's own wrap plus a `.travel-panel` token override (the travel panel is theme-agnostic dark chrome — the light-theme pass caught a white-chip-on-dark mismatch). `TravelPanel` renders `<NarrationControl scope='travel' />` in the header.
- **Server:** `campaigns-ai-narrate.js` travel validators join the same allowlist (Map dispatch — a hostile `type` like `toString` can never ride a prototype chain into a validator); `promptBuilder.js` gained `TRAVEL_NARRATION_SYSTEM` (road-worn chronicler; constraints identical to combat: no dice, no state, no facts beyond the descriptor) + travel facts; combat system prompt byte-unchanged. Unchanged laws honored: origin-blind, `aiConfigLive` hard gate, ephemeral (zero log rows — live-proved: 0 non-travel/session rows across the whole narrated session), shared timeout budget, TTS proxy rail untouched.
- **Stubs:** `route`/`challenge` descriptor kinds ship validator + prompt facts + templates + unit tests; their log seams arrive with the route-choices / events-expansion plans.
- **Live verification (Playwright, test-campaign, 2026-12-10):** OS-mode density ride on `Faerûn — Icewind Dale & the Spine` (terrain entry → two holds → every-3rd press-on; terrain-change boundary water→beach; event trigger + silent skip; camp ×4; arrival); AI-mode ride (model line "They make camp on the rain-slicked beach…" spoken with Kokoro DOWN via the per-line OS-voice degradation); AI-off face + template takeover (403 → deterministic line); mode persistence across reload + tracker ⇄ map switch; LAN-visitor isolated-context tab (control present, default off); ephemeral log census; screenshot matrix 01–04 (dark/light × desktop/phone). Server lane ride via curl (terrain from→to, arrival, malformed-terrain 400).
- **Rides left as-is:** the dev server was restarted onto the new code (nohup, still running); test-campaign state restored (aiConfig null, travel inactive, event frequency normal, theme dark). The party marker was dragged mid-sea → beach row (76,87)→(79,87) to get a rideable land route — play state, left as-is.

## Out of scope

- Remote/cloud TTS (localhost/RFC1918 rail is law).
- Narrating other players' private decisions.
- Music/ambience changes (the ambience player owns its own lane).
