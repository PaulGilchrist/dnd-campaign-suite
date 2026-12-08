# Combat Narration — Phase 1: Narration toggle, AI words, templates, OS voice

**Status:** planned — owner-approved 2026-12-07 (conversation: spoken narration of major combat events on the Initiative tracker).
**Phase 2** (local neural voice via Kokoro-82M) is planned separately in `combat-narration-phase2-kokoro-voice.md`. Phase 1 ships without it: AI TTS mode speaks AI-written words through the OS voice in Phase 1 and upgrades its voice in Phase 2.

## Goal

Spoken narration of major combat events, per-client opt-in, three modes:

| Mode | Words | Voice |
|---|---|---|
| **Off** | — | — |
| **OS TTS** | Instant deterministic templates | OS built-in voice (`window.speechSynthesis`) — zero AI dependency, zero extra services |
| **AI TTS** | AI-written flavor line from the local model; strict timeout → template on timeout/failure | OS voice in Phase 1 (neural voice arrives in Phase 2) |

Event coverage (owner-chosen "recommended combat set", combat-scoped only):
round start · creature turn starts · damage taken / healing (with bloodied + "down!" callouts) · spell casts · death saves · encounter started/completed.

## Owner decisions to codify IN THE SAME CHANGE (docs, not just code)

1. **Any-client narration (supersedes the localhost-only idea from the original ask).** The narration control renders for every connected client (GM and visitors); each device opts in per-client, default Off. Two enabled devices both speak — self-managed by whoever opts in; no cross-client coordination lane. Origin: owner 2026-12-07 ("I am not always the GM … if the sound can be any single connected client …").
2. **`ai/narrate` answers non-localhost origins.** This is a deliberate exception to the §12 localhost authority in `server/routes/campaigns-ai.js:24-27,40-44` (AI surfaces are GM surfaces). Precedent: the visitor-writable `/spell-overlay` shared-table lane (owner decision 2026-11-08). The HARD gate stays: `aiConfigLive(cfg)` (campaign `aiConfig` mode ≠ off + valid local endpoint) — a player can never summon the model on a campaign whose AI is off. Update in the same change: the AGENTS.md "Map Lane Write Authority" matrix (new row) + a comment block in the narrate route naming this decision.
3. **Model policy switch.** Owner now runs `Qwen4-35B-A3B-oQ4e-mtp` for speed (verified present on oMLX `GET /v1/models` 2026-12-07, alongside `Qwen3.8-Flash-Next-oQ4e-mtp`). This supersedes the 2026-11-06 playbook pin of Qwen3.8-Flash for AI lanes. It is a campaign **config** change (Admin → AI, or `POST /api/campaigns/:c/aiConfig {value:{mode,provider:'openai',endpoint,model:'Qwen4-35B-A3B-oQ4e-mtp'}}`) — NO code hardcodes a model; the narrate lane follows `aiConfig.model` like every other lane. Record the policy change in `docs/test-setup-playbook.md` (AI rig + owner policy bullet). Owner note: the model "may be slow if not pre-loaded, but once loaded is very quick" → the warm-up ping below exists for exactly that.
4. **Three distinct modes (owner-confirmed).** OS TTS mode makes NO model calls (templates only). The model is used only in AI TTS mode.
5. **No game-state timers.** Warm-up ping fires inside the enabling click (user gesture); the AI-call bound is an AbortController fetch timeout — both are allowed no-timers categories ("network fetch timeouts", user-triggered one-shot). If `node .opencode/plans/no-timers-guard.mjs` flags the abort helper, add it to the guard allowlist with the one-line justification.

## Architecture

### Event sources (all existing lanes — nothing new is invented)

- **Log entries** → campaign log frames over the shared SSE connection. Frame shape per `src/hooks/runtime/useLog.js:29-39`: `event.key.startsWith('log-')`, `event.data` = the entry. Narrate-worthy structured types (shapes from `src/services/encounters/combatLoggingService.js` + `src/services/ui/logService.test.js`):
  - `hp_change` — `{ targetName, delta, currentHp, maxHp, isHealing, threshold? ('bloodied'|'dead'), tempHpAbsorbed?, tempHpBefore?, tempHpAfter?, sourceName?, isPlayer?, isUnconscious? }`
  - `spell` — caster/name/`targetName` (SP-127 target-name law: `targetName` names the chosen target when one was chosen)
  - `death_save` entries
  - `encounter` — `action: 'started' | 'completed'`
- **Round / turn seams** → `combatSummary` change-data frames over the SAME SSE connection (key `combatSummary`; fields include `round`, `activeCreatureName`, `creatures[]`, `boardVersion` — see `createConcentrationHandlers.js:93` writes + `sseHandlers.js` activeCreatureName echo lane). Diff against last-seen values: `round` increment → round line; `activeCreatureName` change → turn line. **Suppress the first frame after subscription** (seed last-seen silently) so enabling mid-combat never replays current state as a new event — narration is LIVE-FRAMES-ONLY, with no history replay at all.
- **Board clear** → the cleared-board retire frames (`sseHandlers.cleared-board-retire` tests) cancel the narration queue.

**SSE law (AGENTS.md gotcha):** subscribe ONLY via `subscribeToSSE(campaignName, handler)` from `src/services/ui/sseClient.js` — one shared connection per campaign, never `new EventSource`. The narrator's subscription joins the existing subscriber fan-out; it must not open a second connection.

### Client files

- **`src/services/ui/narrationService.js`** (pure, testable — chronicleService pattern):
  - `buildTemplateSentence(event)` — entry/seam → template sentence (table below). Align phrasing with `logService.describeHpChange` (`src/services/ui/logService.js:271`) so spoken words match the Log view; check `src/components/initiative/victoryLines.js` for encounter-end phrasing precedent.
  - `sanitizeAiLine(text)` — strip markdown/code fences/emoji/quotes, collapse whitespace, cap ~220 chars / ~35 words; return `null` when empty/unsafe → caller falls back to the template.
  - `buildNarrateEvent(frame)` — SSE frame → the compact event descriptor sent to the server (shape below), or `null` for frames not worth narrating.
  - Queue manager: **serialized slot processor** — one slot at a time; in AI TTS mode a slot awaits its AI call (bounded) before speaking, so order always matches event order; OS TTS mode speaks templates straight into the `speechSynthesis` queue. **Depth cap 8** — on overflow drop the OLDEST pending slot (extreme bursts favor freshness over completeness). `cancelAll()` for mode-off / board-clear.
- **`src/hooks/ui/useNarration.js`** (hooks start with `use`, ui/ folder per AGENTS.md):
  - Mode state `'off' | 'os' | 'ai'`, persisted per-client in localStorage key `narration-mode` — UI-pref category with direct precedent: theme (`App.jsx:1043`), `initiative-tv` (`useTvPresentation.js:20`), `MusicSfxControls.jsx:6` ("Settings are localStorage UI prefs"). NOT game state; `no-local-game-state` must stay green.
  - On mode → `'ai'`: (a) fire ONE warm-up completion (tiny prompt, e.g. "Reply with: ok") inside the click gesture to preload the model — one-shot, user-triggered, no timers; (b) `getAiStatus(campaignName)` (`src/services/ai/aiClient.js:10`) for an honest availability indicator (tooltip: "AI ready" / "AI unreachable — templates will speak").
  - Per-event AI call: `askAiNarrate` with a ~4s AbortController bound; success → `sanitizeAiLine` → speak; timeout/`ok:false`/throw → `console.error` (the degradation is the product, the failure is logged — never silent) → speak template.
  - Speech output: `window.speechSynthesis` + `SpeechSynthesisUtterance`, default voice, rate ~1.0. Quirks to handle: voices load async (`onvoiceschanged` — cache the voice list; do not assume `getVoices()` is populated at mount); sentences stay short (<15s) so Chrome's long-utterance auto-pause bug never bites; `speak()` before any user gesture is blocked by autoplay policy — the toggle click is the gesture (mode can only be turned on by a click, so this is structurally satisfied).
- **`src/components/initiative/NarrationControl.jsx`** + co-located scoped CSS (PascalCase component convention; no inline styles; no `!important`; Font Awesome icons — suggest Off `fa-volume-xmark`, OS `fa-comment`, AI `fa-wand-magic-sparkles`; reuse existing button classes from the `.ct-*` toolbar kit where they fit):
  - Three-state control (cycle button or segmented) + availability dot/tooltip in AI mode.
  - **Mounts in the Initiative header for ALL origins — outside the `isLocalhost` gate** that wraps `GmTrackerToolbar` (`Initiative.jsx:1252`). Visitors get the same operable control as the GM (narration is a personal listening choice, like the target-select lanes players already have).
  - TV presentation tier: icon-only variant is a noted follow-up (TV header precedent: `TvMusicTransport.jsx`) — NOT in Phase 1 scope.
- **`src/services/ai/aiClient.js`**: add `askAiNarrate({ campaignName, event })` following the `askReferee` shape (`:22-33`) — returns `{ ok, text?, code? ('AI_OFF'|'AI_ERROR'), error? }`.

### Server files

- **New route `POST /api/campaigns/:campaign/ai/narrate`** — new sibling file `server/routes/campaigns-ai-narrate.js` (one domain per file), mounted adjacent to `campaigns-ai.js` in `server.js`, BEFORE the `campaigns-changedata.js` wildcard per the route-order gotcha in AGENTS.md (concrete `/ai/...` paths are already proven safe in that position by the referee/director routes).
  - Gate: `aiConfigLive(cfg)` → else 403 plain-English (copy mirrors `campaigns-ai.js:72-74`). **NO `isGM(req)` check** — comment block naming owner decision 2026-12-07 + the spell-overlay precedent.
  - Body: the event descriptor (shape below). Validate: whitelist of `type` values, per-type required string/number fields, string length caps (names ≤ 120 chars), reject unknown/oversized with 400 plain-English.
  - Service: add `askNarrator` to `server/services/ai/` following the `askReferee`/`askNpcDirector` pattern in `server/services/ai/index.js`, reusing the `providers/localProvider.js` chat-completion transport (`chatPath: '/v1/chat/completions'`, `:120`). Bounded timeout like the existing lanes (the client's 4s abort is the primary bound; the server bound prevents orphaned generation).
  - Prompt: system — "You are a tabletop narrator for a D&D combat tracker. Respond with ONE sentence, present tense, vivid but concise, max ~25 words. Use the exact creature names given. No markdown, no quotes, no emoji, no preamble." User — the compact event facts. Reasoning-model budget: Qwen4-35B-A3B is fast when warm but the playbook warns short `max_tokens` makes reasoning models fail-look — reuse the same completion settings the referee lane already runs successfully with the current model; do not invent a new budget without a live probe.
  - Response: sanitize server-side too (same rules as `sanitizeAiLine`), return `{ ok: true, text }` or `{ ok: false, code: 'AI_EMPTY'|'AI_ERROR', error }` — referee response shape.
- **Event descriptor shape** (client → server; only facts the client already sees — the server reads no campaign data for this route):
  ```js
  { type: 'round',     round }
  { type: 'turn',      creatureName, round }
  { type: 'damage',    targetName, amount, threshold?, sourceName?, currentHp?, maxHp? }
  { type: 'healing',   targetName, amount, sourceName? }
  { type: 'spell',     casterName, spellName, targetName? }
  { type: 'deathSave', creatureName, success, roll? }
  { type: 'encounter', action: 'started' | 'completed', encounterName? }
  ```

### Template sentence table (OS TTS mode + every AI fallback)

| Event | Sentence |
|---|---|
| round | `Round ${round}.` |
| turn | `${creatureName}'s turn.` |
| damage | `${targetName} takes ${amount} damage.` — append ` Bloodied.` when `threshold === 'bloodied'`; when the row hits 0 (`threshold === 'dead'` / `currentHp === 0`) speak `${targetName} is down!` INSTEAD of the bare damage line (one utterance, the dramatic one) |
| healing | `${targetName} recovers ${amount} hit points.` |
| spell | `${casterName} casts ${spellName}.` + ` on ${targetName}.` when `targetName` present |
| deathSave | pass: `${creatureName} passes the death saving throw.` / fail: `${creatureName} fails a death saving throw.` |
| encounter | started: `The encounter begins.` / completed: reuse `victoryLines.js` phrasing precedent if it fits; else `The encounter is over.` |

Cross-check phrasing against `logService.describeHpChange` output so the spoken line and the Log row never contradict each other (temp-HP-absorbed cases: speak the absorbed number the Log view speaks, or skip — decide once, in one place, pinned by tests).

## Compliance checklist (AGENTS.md)

- **No timers:** warm-up = one-shot on click; AI bound = AbortController fetch timeout; queue trimming = depth-based, never time-based. Run `node .opencode/plans/no-timers-guard.mjs` and allowlist with justification ONLY if the guard flags the abort helper.
- **Single SSE connection:** `subscribeToSSE` only.
- **Server-first:** narration mode is a per-client UI pref (localStorage, theme precedent) — NOT game state; nothing new is persisted server-side; the narrate route is stateless generation.
- **No backward compat:** one canonical mode enum (`'off'|'os'|'ai'`), no legacy reads, no dual shapes.
- **No fallbacks rule:** AI-failure → template is a PRODUCT requirement (owner decision), and every failure path `console.error`s — never silent.
- **Code style:** JS not TS, ES modules, no inline styles, scoped CSS, Font Awesome, lodash available, tests co-located `*.test.js(x)`.
- **Campaign lockdown:** all live verification in `test-campaign` ONLY.

## Tests (co-located, minimal-set-first per AGENTS.md, full suite once at the end)

1. `narrationService.test.js` — template matrix (every type + threshold/dead/healing/temp-Hp edge), `sanitizeAiLine` (fences, emoji, over-length, empty), descriptor builder (log frame → descriptor; non-narratable frames → null), queue (serialization order, depth cap drops oldest, cancelAll).
2. `useNarration.test.js(x)` — SSE frame routing (log + combatSummary), first-frame suppression (no replay on enable), mode persistence, AI-success speaks AI line, AI-timeout/ok:false speaks template + console.error, OS mode makes ZERO fetches, board-clear cancels.
3. `campaigns-ai-narrate.test.js` — 403 when aiConfig off/unconfigured; **non-localhost origin gets 200 on a valid event (pins the owner exception)**; localhost 200; 400 on malformed/oversized events; sanitizer rejects empty model output (`ok:false, code:'AI_EMPTY'`).
4. `NarrationControl.test.jsx` — renders for GM AND visitor origins; cycles off→os→ai→off; enabling AI fires exactly one warm-up; tooltip reflects status.

## Live verification (test-campaign only; GM tab + LAN-visitor tab)

1. `npm run lint` (zero warnings) + `npm run test:run` + no-timers guard.
2. Owner sets `aiConfig.model` to `Qwen4-35B-A3B-oQ4e-mtp` (Admin → AI) — confirm via `GET /api/campaigns/test-campaign/ai/status` `{configured, mode, model, reachable:true}`.
3. GM tab: enable OS TTS → run a fight (QuickMonsterSpawn) → hear round/turn/damage/bloodied/down/spell/death-save lines; verify spoken vs Log-row phrasing consistency.
4. GM tab: enable AI TTS → first event may fall back to template while the model warms (honest cold face) → subsequent events speak AI flavor lines; verify order matches the board.
5. LAN-visitor tab (isolated context at `http://<en0-ip>:5173`): NarrationControl present, visitor origin narrates (OS + AI modes) — the any-client exception live-proved; `curl` the narrate route from a non-localhost Host header → 200 shape.
6. AI-off campaign (or `aiConfig` mode off): AI TTS mode honestly degrades (status dot + templates); 403 face.
7. Multi-tab: two GM tabs both enabled → both speak (documented self-managed behavior); toggle off on one → that tab silent, other continues.
8. Hygiene per playbook: no campaign churn beyond test-campaign; pins byte-stable after the ride.

## Out of scope (Phase 1)

- Neural voice engine (Phase 2 — `combat-narration-phase2-kokoro-voice.md`).
- Out-of-combat narration (travel/rest/loot) — owner chose combat-only.
- TV-tier header variant of the control.
- Cross-client speaker coordination / narration ownership lane.
- Voice/rate/pitch pickers (OS default voice only in Phase 1).
