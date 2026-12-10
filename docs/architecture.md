# D&D Campaign Suite — Architecture

> **Generated:** 2026-12-08 · Full regeneration from a sequential 5-segment repository survey (server, app shell + hooks, services, components + data, tooling + drift). This document supersedes the 2026-11-25 version and incorporates everything merged since: combat narration + TTS voice, player-character authoring, the Faerûn world-map lane, the runtime-store write-lane overhaul, campaign audio uploads, and the duration-ladder law.

---

## 1. High-Level Overview

D&D Campaign Suite is a full-stack, browser-based virtual tabletop: character sheets for two coexisting rulesets (5e and 2024 Essentials), encounter building, initiative-tracked combat with an event-chain rules pipeline, tactical indoor grids (2D SVG + 3D Three.js) and outdoor hex-travel maps with fog of war, a 462×345-hex Faerûn world-atlas carve lane, campaign world management (NPCs, quests, factions, settlements, sessions, inventory, notes, handouts), a shared campaign log + chronicle, server-authoritative dice, a visitor-writable spell-overlay lane, per-client combat narration with optional local neural TTS, and a locally-hosted AI referee/designer integration.

The defining architectural idea is **server-first state**. All game state (HP, conditions, combat, map positions, buffs, prompts) lives in an Express-hosted in-memory store that is the single coordination point for every client. The React client is optimistic: writes POST to the server, the server fans out over **one shared SSE connection per campaign**, and echo adoption is memory-only (`skipSync`) to prevent re-POST loops. Disk persistence is eventual (debounced write-behind); clients are immediate.

Deliberate omissions: **no routing library** (a single `activeView` string in `App.jsx`), **no React Context/Redux** (a module-level pub/sub store), **no database** (flat JSON files), **no TypeScript** (JS/JSX only), **no accounts** (LAN trust model), and **no game timers** (strictly turn-based; timers exist only for benign UI concerns).

### Repository shape (top level)

| Path | Role |
|---|---|
| `server.js` | Single Express 5 entry point (323 lines): middleware chain, wildcard-capture route mounting, static serving, SSE + SPA fallback |
| `server/` | Express layer: 28 route files, 17 utils (change-data store, CRUD factory, locks, guards), 21 AI service files, key validators |
| `src/` | React 19 app: `App.jsx` shell (1,556 lines), `components/` (34 feature folders), `hooks/` (incl. the runtime store), `services/` (rules engine, combat pipeline, automation), `config/`, `models/`, `routes/` |
| `public/data/` | Read-only rules JSON: 25 root files (5e) + `2024/` (8 files) + `world-maps/` (Faerûn atlas, overview, sections) + `homebrew/rules.json` |
| `public/campaigns/:name/` | Runtime campaign data: character JSONs at root, `data/*.json` entity + store files, `maps/`, `images/` |
| `config/`, `scripts/` | ESLint complexity baseline (currently **empty — 0 entries**); codegen scripts (audio cues, complexity ratchet, monster manifest, Faerûn atlas, hex-offset migration) |
| `eslint-plugin-custom/` | The `server-first/*` custom lint rules (no-window-access, no-local-game-state, require-synced-state) |
| Root `*.mjs`/`*.cjs` | Dev/authoring tools only: dungeon + hex-terrain generator CLIs (wrappers over `src/services/maps`), JSON compressor, coverage analyzer |

**Scale (measured 2026-12-08, `docs/project-stats.md`):** 1,565 production files / 294,990 lines; 3,842 test files / 893,872 lines (test:code ≈ 245% by files, 303% by lines — the suite is the primary behavioral spec); 100% JavaScript. Repo: 6,224 commits on `main`, 3,295 in the trailing 90 days. Server layer: 28 route files, 17 utils, 21 AI services. Components: 34 folders, ~720 non-test files (~116K lines). Services: ~797 non-test files. Hooks: 109 non-test files.

### Runtime topology

- **Dev:** `npm run dev` runs Express (:80) + Vite (:5173) concurrently. Vite proxies `/api`, `/subscribe`, `/spell-overlay` with `changeOrigin: false` — **load-bearing**: server GM-guards read `req.hostname` from the real Host header (a LAN-origin tab must honestly present as a visitor; a past `changeOrigin: true` made every LAN client a GM). `/subscribe` proxy has `timeout: 0` for SSE. Regression-locked by `vite.config.test.js`.
- **Prod:** `npm start` → install + Vite build to `dist/` + `node server.js`. Express serves `public/` **before** `dist/` so live rule/campaign files are never shadowed by stale Vite-copied builds; hashed `dist` assets are immutable-cached 1 year, everything else no-store.
- **`DEV_MODE=1`:** Express serves a self-contained pointer page instead of `dist/` (stale-bundle hazard, run K 2026-12-01); `/api`, `/subscribe`, `/spell-overlay`, `/health` pass through.
- Server listens on `PORT || 80`; `keepAliveTimeout 15s` / `headersTimeout 120s` tuned to kill Safari stale-idle POST failures (SSE is immune via its own 15s pings). A 60s self-`http.get` keepalive probe runs in-process; `process.on('exit')` flushes the debounce window.

---

## 2. Module-by-Module Breakdown

### 2.1 Server (`server/`)

**Composition (`server.js`).** Middleware order: CAMPAIGN_LOCK phase-1 path guard → `express.json({limit:'5mb'})` (base64 image uploads) → lock phase-2 body guards (campaign create + rename) → CORS `*` → no-store headers on campaign GETs → missing-campaign 404 guard → static `public/` → (DEV pointer page | prod `dist/`) → SSE routes → JSON-parse error handler (mounted LAST). `app.listen()` is called **before** the API routers are mounted — legal in Express (stack resolved per request) but unusual.

**Route mounting is a wildcard-capture discipline.** Specific campaign-scoped routers (server-config, maps, encounters, notes, npcs, quests, factions, settlements, sessions, inventory, basic, character, roll, ai, ai-narrate, ai-designer, ai-key, ai-models, tts, starter-seed, meta, token-image, audio) mount **before** the generic `campaigns-changedata.js` `:campaign/:key` wildcard. The log route mounts **after** and depends on the wildcard's explicit `next()` fallthrough when `key === 'log'`. The PUT wildcard handles only the `spell-overlay` sentinel and defers everything else.

**Route domains (28 files):**
- *Runtime store:* `campaigns-changedata.js` (1,139 lines — GET/POST/PATCH/PUT/DELETE wildcard over the in-memory `characterChangeData` map; `change-data`, `positioning`, `music`, `batch-change-data` lanes; combatSummary stale-baseVersion 409s, saveResult first-write-wins adjudication claims with per-campaign tombstones, server-adjudicated once-per-round latch 409s, `validateRuntimeWrite` per-key validators → `denied-*` SSE + `write_rejected` audit rows; `loot-draft` DELETE is GM-only).
- *Characters/admin:* `campaigns-character.js` (per-character JSON CRUD — **origin-blind for GET/PUT/PATCH/POST** per the 2026-12-07 owner ruling: player character authoring is a player lane; **DELETE is GM-only**; `updatedAt` concurrent-save guard → 409 fail-CLOSED), `campaigns-basic.js`, `campaigns-admin.js` (795 lines — campaign create/rename/delete, census, clear-log, full-reset, snapshot/rollback, multer upload; every route GM-gated).
- *Maps:* `maps.js` (1,922 lines, largest route — CRUD/activate/rename/description GM-gated; narrow non-GM all-tab PUT lane for outdoor party-travel fields only via `outdoorEditorDelta`; **NEW world-map lanes:** `POST …/maps/carve` (carve a section out of the atlas), `POST …/maps/world-map` (re-publish overview), `GET /api/world-maps` (atlas metadata); `MAP_DOC_TOP_LEVEL_KEYS` unknown-key 400s; refused whole-doc PUTs stamp `write_rejected` audit rows), `token-image.js`, `campaign-audio.js` (NEW — base64 audio upload lane, minted `amb-*` names, GM-gated).
- *Entity CRUD:* `notes/npcs/quests/factions/settlements/sessions.js` (shared factory; sessions/factions/settlements/quests are **entirely GM** read+write; notes/npcs reads open with draft filtering; npcs carries the **bestiary-name guard**), `encounters.js` (origin-blind writes; draft invisibility on reads), `inventory.js` (item/adjust GM; `transfer` GM unless player-to-party; retired whole-doc POST refuses with plain-English 400).
- *AI:* `campaigns-ai.js` (referee/director/world/recap — **GM-gated**, proposals only, fail-closed to `needs_human`), `campaigns-ai-narrate.js` (NEW 2026-12-07 — `POST /:campaign/ai/narrate`, **origin-blind intentional** per owner ruling; hard gate `aiConfigLive`; per-type event validators; **ephemeral: zero log rows, zero state writes**), `ai-designer.js` (draft-generating designer, GM), `ai-key.js`/`ai-models.js` (GM, localhost-only).
- *TTS:* `tts.js` (NEW 2026-12-07 — `POST /api/tts/speech`, **origin-blind intentional**; safety rail `isLocalOrLanEndpoint` (localhost/127.0.0.1/::1 + RFC1918 IP literals only; hostnames/internet 400); stateless forward to a local Kokoro-FastAPI engine (`/v1/audio/speech` → WAV, 10s `AbortSignal.timeout`); 502 on engine down — the client degrades to the per-line OS voice).
- *Infrastructure:* `campaigns-roll.js` (server crypto dice, gated by `enforcement.serverDice`), `sse.js` (`/subscribe` registry + boot snapshot replay + 15s pings + SPA fallback regex `^(?!/(api|spell-overlay)).*`), `spell-overlay.js` (visitor-writable shared-table authoring; per-map scoping, board-scoped Clear), `server-config.js`, `log.js` (author rules: narrative rows GM-only, non-GM authors must be in the party roster, own 1s debounce), `campaigns-meta.js` (campaign type + toolbelt hidden-views), `campaigns-starter-seed.js`.

**`server/utils/` (17 files — the server's heart):**
- `changeData.js` — module-owned singletons (`characterChangeData` Map, `spellOverlayData` Map, `activeMaps`, `subscribers`); boot hydration via `readFile()` (two nested-key migration passes + overlay load with disk-authoritative deletion); `markDirty()` → single shared **2s debounce** → `saveFile()` (read-compare-then-`writeFileSync`, **not atomic**; empty overlay array ⇒ file unlink); `publish(key, data, campaign)` fans out to SSE subscribers filtered by campaign; character-purge on delete/rename.
- `jsonEntityCrud.js` — `createJsonEntityRouter(entityName, options)` factory writing `public/campaigns/:c/data/<entity>.json`. Optimistic stamp concurrency: `updatedAt` epoch stamps; stale echo / missing-disk-row / resurrection each 409; stamps forced strictly greater (`max(now, prev+1)`) so same-ms saves never tie; `hideDraftsFromPlayers`.
- `campaignLock.js` — env `CAMPAIGN_LOCK` (comma-separated set form supported) restricts all writes to listed campaigns (path middleware + create/rename body guards).
- `gmGuard.js` — canonical `isLocalhost(req)` (Host-header based, includes `::1`). **Legacy per-route copies remain in ~12 routes (drift, §6).**
- Others: `jsonParseErrorHandler.js` (NEW — `entity.parse.failed` → plain-JSON 400), `campaignAudio.js` (audio naming law + supersede-prune), `imageUtils.js`, `campaignPaths.js`, `campaignSnapshots.js` (zip snapshots, retention 4), `campaignReadGuard.js`, `characterName.js` (server-owned filename recipe, byte-identical client mirror), `changeDataKeys.js`, `nameUniqueness.js`, `noStoreApi.js`, `asyncHandler.js`, `resolveTrackTitles.js` (YouTube oEmbed enrichment), `encounterUtils.js`.

**`server/services/ai/` (21 files)** — provider abstraction (local OpenAI-compatible endpoint; key + config in gitignored `server/config/ai-local.json` 0600, never returned unmasked, never in change-data/SSE); `aiConfigLive` funnel; referee/director/world/recap ask-functions (schema-validate, retry once, fail-closed `needs_human`); `askNarrator` (ephemeral, no audit; timeout budget from the shared `src/services/ai/narrationTimeout.js`); `authoring/` (12 files — designer chat/plan/blueprint, apply through existing gated entity lanes, drafts forced `draft:true`, snapshots, story bible, referential validation against monsters.json).

**`server/validation/keyValidators.js`** — per-key schema validators for wildcard change-data writes (`enforcement` master-switch canonicalizer, `turnState`, `activeConditions`, `sessionState`, `aiConfig` endpoint must be local, authority keys GM-gated); monster-economy props scan; validator defects fail open with a loud log. Imports browser-free ESM from `src/` (`tokenCosmetics.js`, `SpellOverlay.js`) — a sanctioned server→src single-source-of-truth pattern.

### 2.2 App shell (`src/main.jsx`, `src/App.jsx`, `src/routes/`)

- `main.jsx` (13 lines) renders `<App/>` with **no StrictMode** (double-mount would double-fire server-first write lanes); imports global CSS + token-cosmetics CSS + Font Awesome.
- `App.jsx` (1,556 lines, at the ESLint statement ceiling — module-scope hooks/components hoisted by documented precedent): single `activeView` string drives rendering via inline JSX conditionals; **the `VIEWS` registry in `routes/config.js` is descriptive metadata, not render wiring** (only `getDocumentTitle` is consumed live).
- **Campaign enter seam:** `useCampaignEnterGate` gates all rendering on ONE bounded 10s change-data GET (`changeDataSnapshot.js` — the single-GET law); entry adopts **every roster character's AND every board-row creature's** server bucket before the gate opens (bucket-presence marking + entry census kill the 404-noise class); skeleton-HP re-bake at all three bake seams; failure shows a retry face.
- **Active-map authority (owner ruling 2026-12-06):** `resolveTableMap` — the `__map__` change-data pointer is canonical; list `isActive` is the fallback; GM activation arms context but never navigates ("never hijack").
- **SSE consumption:** exactly one root `<Subscriber>`; `handleRuntimeEvent` fans in `character-*` roster mirrors, `map-activate-<campaign>` frames, and `change-<campaign>-<key>` echoes (null echo = key REMOVE; character buckets adopt via `replaceRuntimeObject`, memory-only).
- **Persistent shell mounts** (outside the view outlet): hidden upload input (stable node), `<NarrationProvider>` (wraps ErrorBoundary + outlet so narration outlives view switches — owner decision 2026-12-07), MusicPlayer, TvExitButton, wizard overlays + dialog hosts, SavePrompt/DeathSave/Concentration/ConditionChoice modals, HelpDrawer, LevelUpCelebration, CombatCues, CampaignReloadNotice, MapContextSync, FirstSessionChecklist, PlaytestBanner.
- `routes/config.js` — 22-entry `VIEWS` registry + `getDocumentTitle` tab-title law; `viewHelp.js` — per-view Help-drawer copy. Sidebar labels/nav items live in `services/ui/sidebarNav.js` (single label source).

### 2.3 Hooks (`src/hooks/`) — 109 non-test files, 348 test files

- **`runtime/` — the client store (6 files).** `useRuntimeState.js` (632 lines) owns `Map<characterKey, Map<key,value>>` + listeners + bucket-presence tri-state + entry-bucket census. Writes: `setRuntimeValue` dedupes via deep-equality then rides a **field-merging scoped PATCH** carrying only the changed slice (two-tab same-character edits no longer revert ACKed sibling fields), falling back to a whole-mirror REPLACE POST on 404; `setRuntimeBatch` commits multi-key as one PATCH; `setRuntimeObject(..., skipSync)` merges object writes; `replaceRuntimeObject` is SSE-echo adoption (evicts absent keys, never POSTs); `deleteRuntimeKey` drains-to-evict; `claimOncePerRoundLatch` awaits a server-adjudicated first-write-wins verdict (**fail toward PAID, never free**). `useSyncedState` exposes the `useState`-shaped tuple and returns the server POST promise on campaign-key writes. `useAppData` loads both rulesets' JSON; `useLog`, `useSSEEqualityGuard`, `useTrackedResource` (read-clamp to derived max) round it out.
- **`management/` (8)** — campaign selection/rename/delete, campaign meta (type chip + toolbelt hidden-views; replaced the retired `useCampaignType`), character roster + upload lane (fail-closed multi-file parse, `updatedAt` 409 → "Reload list" recovery), encounters, gm-copilot tips, map-history stack, reload/draft-guard, and `useTravelManagement` (855 lines — hex/world travel: modes, daily budget, exhaustion, forced-march refusal laws, wander events from the party-matched roster).
- **`wizard/` (19)** — `useCharacterWizard` orchestrator + ~15 step hooks + new `useWizardCloseGuard`/`useWizardEscape` (unsaved-changes toll on every close path).
- **`combat/` (54)** — the roll engine: pure pipeline modules (`saveProcessing.js` 1,936 lines is the largest in scope, `d20RollComputation`, `hitResolution`, `attackPostProcessing`, `spellGates`), the logged-roll lane (`useLoggedDiceRoll*` — dice→log→SSE), the spell-cast lane (metamagic/upcast/confirm flows with shared refuse-on-unpaid gates), `useSpellMetamagicFlow/` (9 handler modules), and `handlers/` damage application (`handlePlainDamage.js` 1,361 lines).
- **`ui/` (17)** — small-screen, modal-dismiss, focus, roving-menu, held-key camera, TV-mode, spell-name index, equipment search; **NEW:** `NarrationContext.js` + `useNarration.js` (combat narration: per-client mode off/os/ai, SSE log+round/turn fan-in, AI words lane with shared timeout budget, Kokoro voice via `ttsEngine` with per-line OS-voice degradation, engine probe, board-clear retire), `useCtModalDismiss`, `useHandoutPreview`, `useMusicUploads`, `useRailClipped`.
- **root (4)** — `useAsyncData`, `useCrudList`/`useEntityManagement` (planner CRUD factory with stale-then-swap loading and **`<kind>-list` SSE payload adoption — zero refetches**), `useAllySelection` (plain functions).

### 2.4 Services (`src/services/`) — ~797 non-test files, the domain brain

- **`rules/rulesFactory.js`** — dual-ruleset switch: reads `character.rules` (`'5e'`/`'2024'`) and selects paired core modules (`abilityCalc.js` ↔ `abilityCalc2024.js`, `attackCalc`, `spellCalc`; 16 files in `core/`). `getPlayerStats()` builds the canonical **PlayerStats** object (cloneDeep of playerSummary + proficiency/class/race resolution, automation-passive defense merges, `_trackedResources`) consumed everywhere downstream.
- **`rules/features/` (92 services)** — one file per spell/feature; **manual-import discovery** via `rules/spells/spellCastService/execution/triggerSpells.js` (~40 trigger imports, `SERVICE_HANDLED_SPELLS` set) + `triggerSpellsGz.js` (4 hour-scale spells, split specifically to keep 22 hub-test mocks byte-identical). The cast hub is `spellCastService/execution/index.js` (1,078 lines) with block checks, save/no-save paths, modal spells.
- **`rules/effects/` (17)** — expiration/sweep engine: `expirationQueue.js` (canonical law surface, `SWEEP_CLASS_SEAMS`), **NEW `durationLadder.js`** — the universal elapsed-time ladder (<10 rounds ⇒ no marker; 10–599 ⇒ `'combat'`; 600–14,399 ⇒ `'rest'`; ≥14,400 ⇒ `'longRest'`; 1 round = 6s), rest rules, turn start/end effects, zone clocks.
- **`combat/actionPipeline.js`** — event-chain runner: steps declare `{subscribe, emit, condition(ctx), handler(ctx)}`; result `{data?, modal?, popup?, nextEvent?}`; `null` aborts; observers (`'*'` wildcard) carry log rows. **Modal pause/resume** snapshots ctx into a resume ref and re-enters at the paused step's emit. Lanes: attack = **24 steps** (`combat/steps/`), direct spell damage = **6 steps**; the former generic lane was deleted as unreachable (census-documented). `steps/features/` holds **21 feature-rider modules**.
- **`combat/conditions/` (14)** — `targetEffectDefinitions.js` (1,667 lines, **139 effect definitions** in 6 groups) is the single registry; siblings compute/apply conditions, save prompts (indefinite waits), death saves, exhaustion; NEW `targetEffectsBucket.js` (drain-to-evict writer parity). Also `combat/`: auras/ (12), buffs/ (+NEW `sightBuffs.js` zero-import leaf), concentration/, **NEW `sessionService.js`** (L5 phase state machine — `sessionState.phase ∈ exploration|encounter|travel|roleplay`, action-driven only), turnState, movementBudget, opportunity attacks, teleport/thief's-reflexes, charge economy.
- **`automation/` (319 prod files)** — *dispatch half:* `index.js` (726 lines) holds **`HANDLER_MAP` = 284 entries** mapping `auto.type` → handler; `executeHandler` dispatches; `contextBuilder-sync.js` (834) assembles attack context; `common/` (15) holds shared infra incl. NEW `refusalLog.js` (fleet refusal-row pattern), `savePromptConsequence.js` (durable replayed-save lane), `buffBackstopClock.js`; `handlers/` — 18 domain subfolders, ~299 files (`spells/` 80, `buffs/` 31, `combat/` 28, class folders, `reactions/`, `feats/`). *Collection half* lives in `combat/automation/`: `automationCollector` + `automationRouter` bucket JSON-declared `automation` metadata into passives/actions/bonusActions/reactions/specialActions on PlayerStats; `automationInfoBuilder/` (26 files). **Every triggered automation logs to the campaign log.**
- **`maps/` (34)** — view-agnostic generators (BSP dungeon, adjacent-dungeon, room, hex-terrain, settlement lives in `campaign/`), seeded `rng.js` (mulberry32; explicit never-`sort(()=>rng()-0.5)` law), LOS/lighting/reachability math, NEW `areaMembership.js` (Forcecage cube predicate), `mapSaveFailure.js` (shared fail-fast-4xx retry ladder), `tokenOwnership.js` (device-identity law), `spellOverlayService.js`. `mapsService.js` carries the **world-map lanes** (`loadWorldMaps`, `carveMap`, `refreshWorldMap`) against the Faerûn atlas.
- **`ui/` (27)** — `sseClient.js` (**the ONE EventSource per campaign**: module-level source map, handler fan-out, reconnect-error severity policy), `logService.js`, `dataLoader.js` (`getDataPath()` 5e vs 2024), **NEW `sidebarNav.js`** (VIEW_LABELS + 16 NAV_ITEMS with `localhostOnly?`/`arenaHidden?`/`playerLabel?`), **NEW narration lanes** (`narrationService.js` — event/seam descriptor → narration queue; `ttsEngine.js` — Kokoro client, default `http://localhost:8880/v1`, voice prefs, WAV playback, OS-voice degradation), `ai/narrationTimeout.js` (shared client/server budget, capped 20s), **NEW `characterPermissions.js`** (the single seam every character-authoring door asks), `chronicleService.js` (compose + markdown export), `listFrameAdoption.js`, `musicConfig/musicService/musicTransport/ambiencePlayer` (renamed from youtubePlayer — one queue, YouTube + local arms), `audioCues.js`, `soundOwner.js`, `storage.js` (combatSummary write queue), `saveErrorCopy.js`.
- **Others:** `encounters/` (33 — `combatData.js` homes `getCombatSummary`; initiative service; encounter→initiative seam; 18 monster-* GM-execution services; NEW `difficultyBands.js`), `character/` (35 — class/race rules both rulesets, NEW `race-rules/damageResistanceTypes.js`, skill validation), `campaign/` (22 — campaign CRUD, NEW `campaignMetaService.js`, travel service + NEW `travelEventProse.js`, drafts, settlements, quests, sessions, notes, inventory, weather, seeded-campaign arena orchestrator), `ai/` (12 — `aiClient` + proposal-apply lanes + copy laws), `npcs/` (7 — incl. client-side bestiary guard mirror), `dice/` (diceRoller), `items/` (loot + auto-reward), `shared/` (13 pure utils).

### 2.5 Components (`src/components/`, 34 folders)

- **Campaign lifecycle:** `campaign-selection`, `campaign-builder` (AI-assisted design), `campaign-starter`, `campaign-empty-state`, `campaign-enter-failed`.
- **Character:** `char-sheet` (the largest surface: 933 files, ~112 feature modals across `modals/arcane|divine|racial|shared/`, `char-summary/`, `char-spells/`, `char-feats/`, `popups/`; handlers factored to `CharSheet.handlers.js`; pipeline-pausing modals orchestrated by `CharActionModals.jsx`; **`SheetMiniStatBar.jsx`** (2026-12-10, player-experience-polish: the phone-only pinned vital-stats bar, rendered from `CharSummary` so its speed figure shares the summary context's own effective-speed lane)), `character-creation` (wizard + choice modals), `level-up`.
- **Maps:** `map` (2D is **SVG**: `Map.jsx` + ~30 one-file-per-prop `*SVG.jsx` layers + `Map3D/` wrapping an imperative Three.js scene sharing visibility predicates via `map3dVisibility.js`; 17 co-located hooks incl. `useFogOfWar`, `usePlayerDragging`, `useRuler` (purely local)), `hex-map` (outdoor travel, own `HexMap3D/` (`hex3dScene.js` 1,239 lines), weather/travel/POI layers, co-located hooks), `maps-manager` (GM CRUD + generation/dress modals + **`CarveWorldMapModal`** world-map carve lane).
- **Combat:** `initiative` (board + TV presentation + loot + handler factories; **`NarrationControl.jsx` lives here**), `encounter` (Encounter Builder + GM monster lane: avatar → `MonsterCardModal` (3,419) → dice chips roll through `handleAttack`; helpers in `MonsterCardHelpers.js` (3,532 — now the repo's largest file); one test file per monster action), `gm-screen` (read-only in-combat lookup), `playtest` (snapshot/rollback banner).
- **Entity CRUD screens:** `npcs`, `quests`/`quest-board`, `factions`, `settlements`, `sessions`, `notes`, `party-inventory`, **NEW `handouts`** (print sheet suite: stat cards, quest-board/session one-pagers, preview) — same screen pattern via the client CRUD-list factory.
- **Shared:** `log` (~27 entry-type components via the `ENTRY_COMPONENTS` dispatcher, paired by law with the server's `ALLOWED_LOG_TYPES` gate), **NEW `chronicle`** (shared story read — plus **`PreviouslyCard.jsx`** (2026-12-10, player-experience-polish): the campaign-enter ritual hook reading the origin-open log lane through `chronicleService`'s beat builder, per-recap client-side dismiss pref), **NEW `narration`** (`NarrationProvider.jsx` only — mounts `useNarration` once per campaign above the outlet; the visible control lives in `initiative/`), `music`, `common` (CreatureBadge — adoption **complete**, 9 consumers, zero stragglers; Subscriber; SavePromptModal 1,133 lines after the 2026-12-10 prompt-surface extraction — `savePromptBreakdown.js` + `PreRollBreakdown.jsx` (the pre-roll bonus face shared by the save AND concentration prompts), `promptStakes.js`/`promptStakes.css`/`promptFlourish.css` (the one-plain-English stakes sentence + the one-shot resolve flourish), `TallyPips.jsx` (the challenge tally's pip language, shared with the death-save ladder), `YourTurnCue.jsx` (the device-side turn pill, tracker + sheet header); avatars; dialogs), `sidebar` (imports NAV_ITEMS from `services/ui/sidebarNav.js`), `error-boundary`, `campaign-admin` (referee/AI config, enforcement, session, backups), `GMCopilot`, `HelpDrawer`.

### 2.6 Data layer

- **Static rules data:** `public/data/` (25 root files — classes, races, feats, spells, monsters (75.5K lines), equipment, magic-items, conditions, name tables, …) + `public/data/2024/` (8 files) + `public/data/world-maps/` (Faerûn atlas — `faerun-world.json` minified 2.96 MB, 462×345 hex at 6 mi/hex; overview; sections) + `public/data/homebrew/rules.json`. Shared data (equipment, monsters) exists only under `/data/`. Immutable-cached in prod.
- **Campaign runtime:** `public/campaigns/:name/` — character JSONs at campaign root, `images/`, `maps/` (incl. world-map hex boards), and `data/`: `character-change-data.json` (whole runtime store), `campaign-log.json`, `spell-overlays.json` (deleted when empty to prevent resurrection), `campaign-meta.json`, and one file per entity lane (`npcs/quests/factions/settlements/sessions/notes/encounters/inventory`). Audio uploads land via `campaign-audio.js` under the campaign folder (no `audio/` dir observed on current disk).

---

## 3. Data Flow Summary

**Read path (client boot):** `main.jsx` → `App.jsx` → campaign selection → `useCampaignEnterGate` single GET (change-data snapshot + rules preload) → every roster/board-row bucket seeded into the runtime store → `<Subscriber>` opens the one EventSource → server `/subscribe` replays a per-key boot snapshot + spell-overlay snapshot from the same in-memory Maps → late joiners converge without a second fetch.

**Write path (game state):** component calls `useSyncedState` setter / service calls `setRuntimeValue` → optimistic local store set + listener notify (instant UI) → field-merging scoped PATCH (or mirror POST on 404) `/api/campaigns/:campaign/:key` → server key validators → Map mutation → `publish()` SSE fan-out to all same-campaign clients (immediate) + `markDirty()` 2s debounced disk write (eventual) → originating client adopts its own echo with `skipSync` (memory-only; re-POSTing would loop).

**Combat flow:** UI action → combat hooks build context (`contextBuilder`) from PlayerStats + runtime buckets → `actionPipeline.run()` steps through rolls/riders/damage, pausing on modal results and resuming from user answers (no timers may auto-resolve) → handlers write HP/conditions/targetEffects via the store and `addEntry()` to the log → log + change-data SSE broadcasts update every client's initiative board and sheet. TargetEffects render through the registry → CreatureBadge on sheet and cards.

**Narration/TTS lanes (NEW):** log rows + combatSummary round/turn seams fan into `useNarration` (per-client, default off) → mode `os` speaks locally; mode `ai` POSTs event descriptors to `/api/campaigns/:c/ai/narrate` (origin-blind, `aiConfigLive`-gated, ephemeral) → sanitized AI words; if the client's TTS voice preference is Kokoro, each line goes through the stateless `/api/tts/speech` proxy (local/RFC1918 endpoint only) → WAV playback, with per-line OS-voice fallback when the engine is down.

**Character authoring lane (NEW authority model):** any origin may create/edit characters (`characterPermissions.js` is the single client-side seam; server routes answer every origin, DELETE stays GM-gated); concurrent saves collide on `updatedAt` → server 409 fail-CLOSED → "Reload list" recovery.

**Planner lists:** entity writes broadcast `<kind>-list` frames carrying row mutations; mounted views merge via `listFrameAdoption`/`updateItems` with zero refetches.

**Server dice / AI lanes:** roll endpoint computes with crypto RNG, logs + broadcasts (gated by enforcement flag). AI referee produces schema-validated *proposals* only; application re-enters through the same gated lanes; AI never writes directly.

**Overlay lane (deliberate exception):** `/spell-overlay` is visitor-writable shared-table authoring (per-map scoped; Clear is board-scoped) — gated only by CAMPAIGN_LOCK, stored off the runtime store in its own Map/file, replayed on SSE connect.

---

## 4. Dependency Graph (textual)

```
main.jsx
 └─ App.jsx ──────────────┬─ routes/config.js (getDocumentTitle only; VIEWS is descriptive)
     │                    ├─ hooks/management/* (campaign, characters, meta)
     │                    ├─ hooks/runtime/*   ◄── the client store (all game state)
     │                    ├─ services/ui/sseClient (1 EventSource/campaign)
     │                    ├─ components/narration/NarrationProvider → hooks/ui/useNarration
     │                    └─ components/* (34 folders; view switch inline)
     │
components/* ─────────────► hooks/runtime (useSyncedState/useRuntimeValue)
 │                        ► services/rules/rulesFactory → PlayerStats (canonical)
 │                        ► services/combat/* (pipeline, steps, conditions)
 │                        ► services/automation (HANDLER_MAP dispatch)
 │                        ► services/ui/logService.addEntry → POST /log
 └───────────────────────► services/maps/* (generators, LOS/lighting, world-map)

services/* ───────────────► hooks/runtime (getRuntimeValue/setRuntimeValue)   [445 files]
 ├─ combat/automation ─────► rules/features triggerX + conditions/targetEffects
 ├─ ui/chronicleService ───► components/log/log-utils.js  [the ONE services→components edge]
 └─ ui/narration* / ai ───► POST /ai/narrate, POST /api/tts/speech (origin-blind lanes)

server.js ────────────────► server/routes/* ──► server/utils/changeData (Maps)
 entity routes ───────────► utils/jsonEntityCrud ──► public/campaigns/:c/data/*.json
 changeData.publish ───────► routes/sse (/subscribe fan-out + boot replay)
 routes/ai* ───────────────► services/ai/{providers,authoring} ─► local LLM endpoint
 routes/log.addEntry ◄───── 7 routes + authoring/apply (the audit spine)
 keyValidators ───────────► src/config + src/models (browser-free ESM, sanctioned)
 client ⇄ server: fetch (REST) + EventSource (SSE) only — Vite proxy preserves Host header
```

Layering rules: components → hooks/services → store/fetch; services almost never import components (one edge); the store module is the sole client-side state owner. Server utils are shared by routes; routes rarely import each other (the changedata→log fallthrough is middleware `next()`, not an import). Folder-level import cycles exist between services (`rules↔automation`, `combat↔automation`) and one true circular pair on the server (`utils/changeData.js ⇄ routes/spell-overlay.js`).

---

## 5. Key Architectural Decisions (ADR-style)

1. **Server-first runtime store** — All game state flows through the Express in-memory store; localStorage for game data is forbidden (custom ESLint rules `no-window-access`, `no-local-game-state` = error; `require-synced-state` = warn). *Consequence:* multiple tabs/clients converge by construction; complexity moves into echo/skipSync discipline.
2. **One shared SSE connection per campaign** — `sseClient.js` multiplexes handlers on a single EventSource; direct `new EventSource` is banned (browser ~6-connection cap starved fetches in prod).
3. **Flat-file JSON persistence with write-behind** — no database; 2s debounce + content-diff writes; log has its own 1s debounce; overlay files unlink when empty. *Consequence:* trivially inspectable state, snapshots/rollback for free; **not atomic** — a crash inside the debounce window can truncate.
4. **Optimistic writes + skipSync echo adoption** — instant UI; SSE echoes applied memory-only (`replaceRuntimeObject`); null echo = key removal. Character-bucket commits ride a **field-merging PATCH** so two-tab edits never revert ACKed sibling fields.
5. **Dual-ruleset via paired modules + factory switch** — every core rules module has a `*2024.js` twin selected per character by `rulesFactory`; both rulesets coexist in one campaign; shared data (equipment, monsters) exists only in `/data/`.
6. **Event-chain combat pipeline with modal pause/resume** — snapshot-and-resume context instead of linear async scripts; 24 attack steps, 6 direct-spell steps, any of which may pause indefinitely for a user modal; the unreachable generic lane was deleted rather than kept.
7. **Metadata-driven automation** — rules JSON declares `automation` blocks; a collector/router buckets them onto PlayerStats; a 284-entry `HANDLER_MAP` dispatches. Adding a feature = data + one handler + registry entry.
8. **Strictly turn-based: no game timers (owner policy)** — game state never advances on wall-clock time; 1 round = 6s; the universal elapsed-time ladder (`durationLadder.js`) maps authored durations to sweep classes (`combat`/`rest`/`longRest`/manual); adjudication prompts wait forever. Enforced by `npm run guard:no-timers`.
9. **GM authority = Host-header localhost; named origin-blind exceptions** — `isLocalhost(req)` follows the Host header (Vite proxy preserves it). Deliberately origin-blind lanes (owner-ratified): `/spell-overlay` writes (2026-11-08), `POST /ai/narrate` + `POST /api/tts/speech` (2026-12-07), the shared runtime store + character authoring GET/PUT/PATCH/POST (2026-12-07), encounters writes, inventory player-to-party transfers.
10. **Server-adjudicated contention** — first-write-wins claims instead of client latches where races are real: saveResult adjudication tombstones, once-per-round latch claims (fail toward PAID), `updatedAt` character concurrent-save 409 fail-CLOSED.
11. **No backward compatibility (owner policy)** — never released ⇒ no legacy-format fallbacks; one canonical shape per concept; stored campaign JSON migrated once, on cold disk (e.g. `migrate-hex-offset-rectangular.mjs`).
12. **Bestiary-name invariant enforced at the server** — pre-made monsters never live in `npcs.json`; a plain-English 400 guard prevents placeholder shadowing of real `monsters.json` stat blocks.
13. **AI is proposal-only and fail-closed; narration/TTS are ephemeral** — referee/director/world/recap output is schema-validated and executed only through existing gated lanes; designer output is `draft:true` and hidden from non-GMs; the narrate lane writes zero log rows and zero state; the TTS proxy is stateless with a localhost/RFC1918 endpoint rail; keys never leave the server.
14. **Active-map authority is the `__map__` change-data pointer (owner ruling 2026-12-06)** — list `isActive` is only a fallback; GM activation arms context but never navigates a visitor's view.
15. **No router, no Context** — an `activeView` string and a module-level pub/sub store replace both; the `VIEWS` registry exists as descriptive metadata + document titles.
16. **Test-heavy co-location** — 3,842 test files sit beside source (~2.5:1); scenario-split naming (`hook.lane.test.js`); global setup mocks fetch/EventSource/Audio/localStorage inert so tests can never touch a live server or disk.
17. **Named-400 philosophy + audit rows** — refusals carry plain-English copy naming the real lane; validator/map/guard refusals persist `write_rejected` rows; the log route is the audit spine imported by 7+ routes.

---

## 6. Known Constraints & Assumptions

- **Single-process server; in-memory authority.** Horizontal scale-out is impossible without replacing `changeData.js` singletons; disk writes are plain `writeFileSync` (no atomic tmp+rename) — a hard crash can lose or truncate the last debounce window.
- **Route mount order is load-bearing** (six routers must precede the `:campaign/:key` wildcard; log must follow it via `next()` guards; character routes precede it for `.json` files). Reordering can silently capture lanes as phantom change-data keys; defenses are comments + reserved-key 400 guards.
- **GM gating trusts the Host header** — correct under the shipped Vite proxy, but any fronting reverse proxy that rewrites Host would misclassify visitors as GMs. Additionally, the localhost predicate exists in ~15 copies with a 2-value vs 3-value (`::1`) split — an IPv6-loopback tab is GM on some lanes and a visitor on others (§ drift).
- **CAMPAIGN_LOCK allows a comma-separated campaign set** (env); `test-campaign` is the only agent-permitted campaign.
- **Character stores are bare-name-keyed** across campaigns; correctness depends on the rescope eviction seam (`useCampaignScopeRescope` + entry-bucket census).
- **TTS requires a local Kokoro-FastAPI engine** (install + pin record: `docs/ai-tts-setup.md`); engine down ⇒ honest 502 ⇒ per-line OS-voice fallback. AI requires a local OpenAI-compatible endpoint (`server/config/ai-local.json`, gitignored); narration timeouts share one bounded formula (≤20s) across client and server.
- **SSE keepalive is Safari-sensitive** (15s pings, `timeout: 0` proxy lane); bfcache is disqualified while an EventSource is open.
- **5MB JSON body limit** bounds base64 payloads; images are decoded to disk immediately (base64 never persisted).
- **No auth beyond origin gating** — LAN trust model: localhost = GM, others = visitors; no accounts or per-player characters. Encounters writes are origin-blind server-side (client-side gating only).
- **App.jsx sits at the lint statement ceiling**; new shell behavior must land in module-scope hooks.
- **The e2e floor is currently zero** — `tests/e2e/` was deleted 2026-11-30; `playwright.config.js`, `test:e2e*` scripts, and Playwright devDeps are orphaned (§ drift).

### Architectural drift observed (2026-12-08)

- **~15 localhost-predicate copies:** canonical `utils/gmGuard.js` has only 4 consumers; per-route 2-value copies live in maps/notes/npcs/quests/factions/settlements/sessions/inventory/character/changedata/token-image/ai-designer/admin, plus `jsonEntityCrud.isLocalHost` and `keyValidators.isLocalhostReq`. Client side duplicates it too (`ui/gmHost.js` vs `ui/isLocalhostBrowser.js`).
- **Non-atomic persistence everywhere:** `changeData.saveFile`, `saveOverlayFiles`, `jsonEntityCrud.saveEntityList`, and `log.persistLogs` all `writeFileSync` directly.
- **Circular import:** `utils/changeData.js ⇄ routes/spell-overlay.js` (the boot-screening `filterRenderableOverlays` lives in the route).
- **Monolith hotspots:** `MonsterCardHelpers.js` 3,532 · `MonsterCardModal.jsx` 3,419 · `saveProcessing.js` 1,936 · `maps.js` 1,922 · `targetEffectDefinitions.js` 1,667 · `App.jsx` 1,581 · `PartyInventory.jsx` 1,565 · `applyDamage.js` 1,418 · `Initiative.jsx` 1,364 · `spellPreparationService.js` 1,368 · `handlePlainDamage.js` 1,361 · `SavePromptModal.jsx` 1,133 (13 service/hook files >800 lines).
- **Stale/dead artifacts:** `playwright.config.js` + `test:e2e*` scripts (e2e deleted); vestigial `.eslintrc.cjs`; `.gitignore` entries for the deleted `tests/e2e/` (incl. a "screensets" typo); `src/encounters/combatData.js` path-convenience shim (13 consumers) cutting against the no-legacy law; `docs/checkpoints/` empty; committed `README.pdf`; `test:count` script uses a non-standard `vitest list` subcommand.
- **Three equality implementations inside the runtime layer** (deep `valuesEqual` with coercion, strict `===` in `useSyncedState`, Set-aware guard in `useSSEEqualityGuard`); `getRuntimeValue` is arity-2 while every writer takes `campaignName` (documented wart).
- **Naming drift:** `shared/spell-utils.js` (kebab among camelCase); `rules/psiBolsteredKnack.js` breaks the `rules-*` family; `HelpDrawer/` and `GMCopilot/` PascalCase among 32 kebab-case component folders; two overlapping "automation" concepts (`services/automation/` execution registry vs `combat/automation/` info collection) confuse newcomers; prod files matching `*test*` (`playtestService.js`, `castableRowTestId.js`) defeat naive filters.
- **Documented near-duplicate:** `handlers/handleSanctuarySave.js` vs `handlers/sanctuarySave.js` (tracked as Duplication #1 in `.opencode/plans/analysis_report.md`).
- **Inconsistent co-location policy:** `map/` and `hex-map/` own co-located `hooks/` folders; `char-sheet/` (largest surface) does not.
- **`config/complexity-baseline.js` is now EMPTY (0 entries)** — the ratchet grandfathers nothing; the complexity debt ledger has been paid down to zero at current thresholds.
- **AGENTS.md figures have grown stale:** "200+ handler functions" → ~326 files in `src/services/automation/`; "~74 feature services" → 92; `.opencode/agents/` is claimed but absent (only `commands/` + `plans/` exist).
- **Misc server quirks:** wildcard GET envelope inconsistency (`{value:null}` vs `{key:data}`); `subscribers` exported as mutable `export let`; CORS `Allow-Methods` omits DELETE while DELETE lanes exist; `publish()` key-prefix campaign parsing is regex-ambiguous for hyphenated campaign names (the explicit param exists because of this); `activeMaps` lives in `changeData.js` rather than a maps module; routers mounted after `app.listen()`.

---

## 7. Recommended Future Improvements

1. **Retire the e2e lane honestly:** either restore two Playwright invariants the unit suite cannot cover (campaign-enter single-GET seam; SSE echo/skipSync loop guard) or delete `playwright.config.js`, the `test:e2e*` scripts, the devDeps, and the `.gitignore` remnants together.
2. **Consolidate the localhost predicate:** migrate all route copies to `utils/gmGuard.js` (fixing the `::1` split at the same time), delete both client duplicates in favor of one predicate, and pin behavior with the shared `localhostSupertest` helper.
3. **Atomic persistence:** tmp-file + rename in `changeData.js`/`jsonEntityCrud.js`/`log.js` writes; closes the crash-window hole — the last non-durable path in the system.
4. **Break the changeData ⇄ spell-overlay cycle:** move `filterRenderableOverlays` (and the overlay load/screening helpers) into `server/utils/` so the boot dependency points one way.
5. **Decompose hotspots:** apply the proven char-sheet handler-extraction pattern to `MonsterCardHelpers.js`/`MonsterCardModal.jsx`, `saveProcessing.js`, `PartyInventory.jsx`, and `applyDamage.js`; fold `map/` and `hex-map/` shared behavior (toolbars, visibility, avatar resolution) into common modules.
6. **Delete the `src/encounters/combatData.js` shim** — repoint the 13 `combat/steps` consumers at the direct service path (no-legacy law).
7. **Unify equality semantics** in the runtime layer (one deep-equality module used by store, hook, and SSE guard) and close the `getRuntimeValue` arity asymmetry when the store is next touched.
8. **Clarify the two "automation" surfaces** — rename or document `combat/automation/` (info collection) vs `automation/` (dispatch) so the naming stops misleading; consider JSDoc typedefs for `PlayerStats`/combat-summary/targetEffect shapes to compensate for the missing type system.
9. **Refresh AGENTS.md counts** (automation files, feature services, `.opencode/agents/` claim) and fix the `no-local-game-state` rule docstring (says warn, configured error).
10. **Normalize small server quirks:** consistent wildcard GET envelope, `const` + mutate-in-place for `subscribers`, add DELETE to CORS methods, and consider grouping the route mounts in `server.js` into an order-documented table so the capture-order contract is mechanical rather than line-order.

---

*End of document. Generated 2026-12-08 by sequential 5-segment subagent survey; re-run the `architecture-docs` command to regenerate in full.*

*Targeted refresh 2026-12-10 (player-experience-polish completion): the `architecture-docs` command file is NOT present in `.opencode/commands/`, so the survey's stale facts invalidated by that ride were refreshed by hand — the shared prompt-surface extraction (`common/`), `PreviouslyCard` in `chronicle/`, the `SheetMiniStatBar` phone cockpit bar in `char-sheet/`, and the hotspot line counts. A full regeneration still owes the missing command.*