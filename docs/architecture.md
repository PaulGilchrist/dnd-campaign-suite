# Architecture — D&D Campaign Suite ("CharSheets")

> Generated **2026-12-27** by the `architecture-docs` command (three-segment repository survey: server/data layer, frontend core, tooling/tests/docs). Replaces the 2026-12-08 edition in full. Verified against repo HEAD `d72681072` (2026-12-27) and `docs/project-stats.md` (2026-12-27).

---

## 1. High-Level Overview

A **complete, self-hosted D&D virtual tabletop**: character sheets, real-time party sync, indoor 2D/3D maps, outdoor hex travel maps, encounter building, initiative combat with an event-chain rules pipeline, world management (NPCs/quests/factions/settlements/sessions/inventory), a shared campaign log, server-authoritative dice, optional local-AI referee/designer, and spoken combat narration with optional local neural TTS. No accounts, no database, no subscriptions — LAN-hosted; the GM shares a link and players join from their own devices.

**Stack:** React 19 (JSX, no TypeScript) + Vite 8 frontend; Express 5 backend on port 80 (`PORT` overridable); flat-JSON persistence under `public/campaigns/`; Server-Sent Events for real-time fan-out; Vitest + Testing Library (jsdom) for unit/integration tests; Playwright configured but currently vacuous.

**The defining idea is server-first state.** Every piece of game state flows through an Express in-memory store (`server/utils/changeData.js`) that is the single coordination point. Clients are optimistic mirrors: they write locally first, POST to the server, and adopt the server's SSE broadcast as truth. Persistence is eventual and debounced (write-behind). This is enforced by three custom ESLint rules (§6.15) — game state in `localStorage` or `window.__*` is a build error.

**Deliberate omissions** (equally architectural): no routing library (a single `activeView` string in `App.jsx`), no Context/Redux (module-level pub/sub stores), no database (flat JSON on disk), no TypeScript, no auth/accounts (LAN trust, origin-based GM identity), no game timers (strictly turn-based).

### Scale (project-stats, 2026-12-27)

| Metric | Production | Test |
|---|---|---|
| Source files | 1,693 | 4,113 |
| Source lines | 365,998 | 978,575 |

Test-to-code ratio: **243% by files, 267% by lines**. Languages: JavaScript (5,795 files incl. tests) + 11 small Python art-pipeline scripts. Rules DB: 41 data JSON files / 184,753 lines. 32 npm dependencies (13 runtime + 19 dev).

### Runtime topology

- **Dev** (`npm run dev`): Express `DEV_MODE=1` on :80 + Vite on :5173, run concurrently. Vite proxies `/api`, `/subscribe`, `/spell-overlay` → `localhost:80` with **`changeOrigin: false` — load-bearing**: all server GM guards read `req.hostname` from the Host header, so flipping this would make every LAN client a GM. The contract is regression-locked by `vite.config.test.js` (runs inside the unit suite). In `DEV_MODE=1`, `dist/` is never served (stale-bundle hazard); non-API GETs get a pointer page to :5173.
- **Prod** (`npm start` → `npm install && vite build && node server.js`): Express serves `public/` **first** (live `/data/*` and `/campaigns/*` must never be shadowed by stale dist copies), then `dist/` with content-hash immutable caching.
- **Server hardening:** `keepAliveTimeout=15000` / `headersTimeout=120000` (Safari stale-connection hazard), a 60s self-GET `/health` keep-alive probe, exit-flush of both debounce clocks, and plain-English listen-error handling.

---

## 2. Repository Layout

```
dnd-campaign-suite/
├── server.js                  # Express entry point (345 lines) — middleware + mount order is law
├── server/
│   ├── routes/                # 29 route modules + 165 co-located tests (194 files)
│   ├── services/              # AI subsystem (providers, authoring, prompts, narration)
│   ├── utils/                 # changeData.js (store hub), campaignLock, jsonEntityCrud, campaignPaths, gmGuard…
│   ├── validation/            # keyValidators.js — per-key server-side write authority
│   └── test-utils/            # localhostSupertest.js (IPv4-bound harness for GM-guard tests)
├── src/
│   ├── main.jsx               # 14-line root render (no StrictMode — deliberate)
│   ├── App.jsx                # 1,650-line app shell: view routing, SSE subscriber, always-mounted overlays
│   ├── components/            # 2,740 files, 37 top-level folders (char-sheet is the giant)
│   ├── hooks/                 # 506 files: combat/ (350), wizard/ (52), management/ (46), ui/ (31), runtime/ (19)
│   ├── services/              # 2,360 files: automation/ (899), rules/ (603), combat/ (315), maps/ (90)…
│   ├── routes/                # config.js — declarative view registry (not a router)
│   ├── config/                # constants, map/outdoor/encounter/settlement configs, token cosmetics
│   ├── models/                # SpellOverlay.js — the one data model
│   ├── encounters/            # legacy path shim (re-export; removal candidate)
│   └── test/                  # setup.js (inert fetch/EventSource mocks), mockComponents
├── public/
│   ├── data/                  # 5e rules DB: 29 JSON + 2024/ (8) + world-maps/ (3) + homebrew/ (1)
│   ├── campaigns/             # per-campaign runtime data (gitignored except tracked campaigns)
│   ├── audio/ images/ models/ # cue pack, sprite PNGs, Three.js GLBs
│   └── *.png                  # README/marketing screenshots
├── scripts/                   # generators (audio cues, complexity baseline, Faerûn world map, manifests), migrations, art pipelines
├── docs/                      # this document + exploration/test playbooks + generated manifests
├── qa/                        # dev-only Playwright capture harnesses (settlement art; never bundled)
├── .opencode/                 # OpenCode commands (15) + plans (166 resolved bug/fix plans)
└── config/                    # generated ESLint complexity baseline (currently empty)
```

---

## 3. Module-by-Module Breakdown

### 3.1 Server (`server.js`, `server/`)

#### Middleware stack (order is law — each position has a documented reason)

| # | Middleware | Why here |
|---|---|---|
| 1 | Campaign-lock path phase | Refuse off-target mutations **before** body parsing |
| 2 | `express.json({ limit: '5mb' })` | 5MB for base64 image uploads |
| 3 | Campaign create/rename guards | Body-aware lock phase 2 (new name lives in `req.body`) — must run after the JSON parser |
| 4 | CORS (`*`) | LAN open |
| 5 | `no-store` on campaign GETs | Prevents heuristic caching / phantom resurrection |
| 6 | Missing-campaign-folder guard | Deleted-campaign ghost reads → honest 404, never re-materialize |
| 7 | `express.static(public/)` | **First** static server so live data isn't shadowed by stale dist copies |
| 8 | dist static / dev pointer page | Prod: hashed immutable caching; dev: never serve stale bundle |
| 9 | SSE routes + React Router fallback | `/subscribe`, `/health`, SPA fallback |
| 10 | JSON-parse error handler | Mounted **last** so it never reorders routes |

#### Route mount order (the `:campaign/:key` wildcard is the catch-all everything specific must outrun)

Specific lanes mount **before** the generic change-data wildcard (`campaigns-character.js` → `.json` files; `campaigns-roll.js`; AI lanes; `tts.js`; `starter-seed`; `meta`; `token-image`; `campaign-audio`), because the generic `:campaign/:key` router would otherwise swallow them. The log router is the deliberate exception: it mounts **after** changedata and works because changedata defers `key === 'log'` via `next()`.

#### Route domains (29 modules)

- **Campaign meta/admin:** `campaigns-basic` (list + character roster), `campaigns-admin` (create/rename/delete, snapshots/rollback/census/clear — all `isLocalhost`-gated), `campaigns-meta`, `campaigns-starter-seed`, `server-config`.
- **Character lane:** `campaigns-character` — GET/PUT/PATCH/DELETE `/api/campaigns/:campaign/:file` + POST create. Sheet-load shape guard, name normalization, rename detection, base64 image processing. **Only DELETE is GM-gated** (owner ruling 2026-12-07; create/edit are player lanes on every device).
- **Change-data store:** `campaigns-changedata` (58KB, largest lane) — the generic `:campaign/:key` runtime store, plus `change-data` full read, `positioning`, validated `music` merge, all-or-nothing `batch-change-data`, and the companion-log-row seam (combatSummary join trio commits atomically). Per-key server validators, first-write-wins adjudication claims (409), stale-base 409s, GM-only delete keys, honest 404 on missing-key DELETE.
- **Maps:** `maps.js` (~2,900 lines) — indoor/outdoor/settlement map CRUD, carve, world-map, resize, activate/deactivate, description. GM-gated except narrow visitor lanes (outdoor party-travel fields; settlement player tokens).
- **Entity CRUD lanes:** `dungeons`, `factions`, `notes`, `npcs`, `quests`, `sessions`, `settlements` — all built by the `jsonEntityCrud` factory; `encounters` is hand-rolled (draft invisibility, board rows).
- **Log:** `log.js` — GET (last 500) / POST; exports `addEntry()` (server-stamped id/timestamp/session — producers can't forge) and `flushLogs()`. Own 1s debounce. Shape gate, server-only types (`session_recap`), AI GM-only types, author gate (visitors post `note` as roster PCs only; `narrative` GM-only).
- **SSE:** `sse.js` — the hub (§4.2).
- **Spell overlay:** `spell-overlay.js` — visitor-writable shared-table authoring (owner decision 2026-11-08); only gate is campaign-lock.
- **TTS:** `tts.js` — stateless forward to a **local/LAN-only** Kokoro-FastAPI endpoint (`isLocalOrLanEndpoint`; hostnames/internet 400 — DNS-rebinding posture); honest 502 when the engine is down; zero state writes.
- **AI lanes:** `campaigns-ai` (referee/NPC-director/world-keeper/recap — GM + `aiConfigLive`), `campaigns-ai-narrate` (any-origin, ephemeral, per-type event validators), `ai-designer` (campaign authoring chat/plan/generate/refine), `ai-key` / `ai-models` (localhost `::1`).
- **Other:** `campaigns-roll` (server dice oracle, `crypto.randomInt`, `NdM±K` only, audited + broadcast), `token-image`, `campaign-audio` (GM-gated art/audio uploads).

#### Persistence model — three tiers

1. **Cached + debounced (2s):** `server/utils/changeData.js` — `characterChangeData: Map<campaign, Map<key, value>>` in memory; hydrated at boot from `public/campaigns/<c>/data/character-change-data.json`; writes go memory-first → `markDirty()` → 2s debounce → diff-checked disk write; exit-flush via `process.on('exit')`. Spell overlays share this clock (empty array removes the file; disk is authoritative at boot).
2. **Cached + debounced (1s):** the campaign log (`log.js` own timer, `data/campaign-log.json`). Snapshots force both clocks (`saveFile()` + `flushLogs()`) before zipping.
3. **Direct-to-disk (no cache):** maps (`maps/<slug>.json`), character files (`<NormalizedName>.json`), entity JSON lists (`data/<entity>.json`), images, audio.

`server/utils/campaignPaths.js` is the single path authority. `jsonEntityCrud.js` is the CRUD factory for 7 entity lanes with an optimistic-concurrency model: every row carries `updatedAt`; echoed stamp ≠ disk stamp → 409 "modified"; stamped row absent from disk → resurrection 409; disk row missing from incoming array → dropped-row 409; `draft:true` rows are invisible to non-localhost callers (list filter + single-GET 404).

#### AI subsystem (`server/services/ai/`)

Provider contract (`providers/localProvider.js`): `isLocalEndpoint` (localhost only — **never the internet**), `chat`, bounded `probe`, key store. `AI_MODES = {off, suggest, autopilot}`; `aiConfigLive` gates every AI lane. Supporting modules: `promptBuilder` (re-sanitizes untrusted input), `schemas`, `monsterActions` (monsters.json action allowlist; unresolvable names fail closed to `needs_human`), `storyMemory`, `recapContext`, `worldContext`. The **authoring subsystem** (`authoring/`: designer → plan → generate → apply with forced `draft:true`, schema validation, pre-apply snapshots via `campaignSnapshots.js`) is the campaign-designer lane. Narration: `POST …/ai/narrate` with 15 event-type validators; over-cap names 400, never truncated; ephemeral (zero log rows/state writes); client falls back to deterministic templates.

#### Auth/GM gating model

**GM identity is origin-based, never session-based:** GM iff `req.hostname` is localhost/127.0.0.1/::1 (Host header, not socket peer — a LAN tab browsing via the en0 IP is honestly a visitor). Canonical home: `server/utils/gmGuard.js`. The lane matrix (full detail in AGENTS.md "Map Lane Write Authority"):

| Lane class | Gate |
|---|---|
| Campaign create/rename/delete/admin/snapshots | localhost GM |
| Maps create/delete/rename/activate/description; entity-lane writes | localhost GM |
| Character DELETE; GM-only change-data keys; `loot-draft` DELETE | localhost GM |
| Character create/edit (every device); change-data wildcard; `/spell-overlay`; `/ai/narrate`; `/tts/speech` | **open — intentional** (owner rulings 2026-11-08 / 2026-12-07) |
| AI referee/director/world/recap; `ai_*` log types; `narrative` log type | GM + `aiConfigLive` (or GM for ai_* types) |
| AI key/models; TTS endpoint | localhost + RFC1918 literals |

**Campaign lock** (`CAMPAIGN_LOCK` env, set-form `"a,b,c"` permits throwaways) has three enforcement points: path middleware (before body parsing), create guard (body name must be a lock member), rename guard (only throwaway↔throwaway renames; the primary entry is never renamable). Out-of-namespace lanes (spell-overlay) check the module-level `activeCampaignLockAllows`.

### 3.2 Frontend (`src/`)

#### Entry points

`index.html` → `src/main.jsx` (14 lines: global CSS incl. Font Awesome, `createRoot().render(<App/>)`, **no `React.StrictMode`** — double-mount would double-fire server-first write lanes) → `src/App.jsx` (1,650 lines). The only providers are `NarrationProvider` (survives view switches) and `ErrorBoundary` (keyed by campaign/view). No React Router anywhere.

**View routing is plain state:** `showCampaignSelection` gate → loading overlays → `activeView` string (`charSheet` keyed-remount, `initiative`, `gmScreen`, `mapsManager`, plus an `OverlayViews` lookup table for encounter/notes/quests/npcs/settlements/dungeons/sessions/factions/campaign-builder/party-inventory/log/chronicle/…). Always-mounted around the outlet: `SidebarShell`, `MusicPlayer`, root `Subscriber` (SSE→store mirror), `CharacterCreationWizard`, save/death-save/concentration/condition prompt modals, `CombatCues`, `HelpDrawer`, `MapContextSync`, etc. `src/routes/config.js` is a **declarative view registry** (`VIEWS`, `SIDEBAR_VIEWS`, `getDocumentTitle`) — documentation-as-code, not a router; labels derive from `services/ui/sidebarNav.js` (single source).

#### Component tree (37 folders, 2,740 files — biggest first)

| Folder | Files | Role |
|---|---|---|
| `char-sheet/` | 1,000 | Character sheet; `modals/` (481) are the action/adjudication modal lane; `useAttackDamageResolution.js` is the pipeline entry |
| `encounter/` | 450 | GM Encounter Builder + AI refine |
| `initiative/` | 209 | Initiative tracker; monster-card modal lane (`mc-dice-link` → engine roll); AI director panel |
| `map/` | 201 | Indoor 2D map editor/viewer (SVG furniture components) |
| `common/` | 171 | `Subscriber`, `CreatureBadge`, prompt modals, `CombatCues`, popups |
| `hex-map/` | 148 | Outdoor hex travel (marching order, terrain, fog) |
| `character-creation/` | 99 | 17-step wizard (create + edit lanes) |
| `log/`, `campaign-admin/`, `maps-manager/`, `settlement-map/` | 55/42/36/30 | Log view; GM admin/rollback; map listing; settlement planner |
| remainder | ~30 each or fewer | music, settlements, npcs, campaign-builder, sessions, party-inventory, sidebar, handouts, campaign-selection, quests, gm-screen, factions, notes, dice-roller, chronicle, level-up, narration, error-boundary… |

#### State management — server-first as implemented

Core lives in `src/hooks/runtime/`:

- **`useRuntimeState.js`** (632 lines) — the store core. Module-level `stores = Map<characterKey, Map<property, value>>` + listener registry. Exports `getRuntimeValue` (arity-2), `setRuntimeValue(characterKey, property, value, campaignName)` (equality guard → local set+notify → HTTP), `setRuntimeObject`, `setRuntimeBatch`, `deleteRuntimeKey`, `replaceRuntimeObject` (**memory-only full-bucket replace — the skipSync law**: an SSE echo is never re-POSTed), `useRuntimeValue` hook, plus campaign-switch eviction and bucket-presence tri-state Maps (skip doomed PATCH probes).
- **`useSyncedState.js`** — `[value, setValue]` tuple identical to `useState`; the preferred component API.
- **`useAppData.js`** — boot load of both rulesets' JSON in parallel via `dataLoader`.
- **`useLog.js`** — initial log fetch + `subscribeToSSE` filtering `log-*` keys.

Write dispatch by shape: campaign keys → direct POST; `undefined` value → whole-bucket mirror POST (the only lane that can express key-gone); otherwise → **scoped PATCH** of the changed slice only (two-tab field-merge protection), with 404 → creation-POST fallback.

`campaignName` originates in `useCampaignManagement` (selection state, **not in the URL during a session**; boot-time injectors: `/character/<name>?campaign=<c>` deep link and post-rollback sessionStorage notice) and is threaded as a prop/argument everywhere. Client-side GM-lane gating mirrors the server via `services/ui/isLocalhostBrowser.js`; character-authoring permissions via `services/ui/characterPermissions.js` (origin-neutral).

#### Services (`src/services/`, 2,360 files)

- **Rules engine (dual ruleset):** `rulesFactory.js` selects by the character's `rules` field (`'5e'` default | `'2024'`) between paired modules — `race-rules/5e.js|2024.js`, `classRules.js|classRules2024.js`, `proficiencyUtils.js|2024.js`. `getPlayerStats()` produces the canonical `PlayerStats`. **2024 "majors" == 2014 "subclasses"** (different field name per ruleset — `majors` in `public/data/2024/classes.json`; the 2024 files have no `subclasses` field at all). `dataLoader.getDataPath()` routes `/data/` vs `/data/2024/`; shared data (equipment, monsters, conditions…) exists once. `rules/features/` holds ~103 per-spell/per-feature service files.
- **Combat pipeline (event chain):** `combat/actionPipeline.js` (88 lines) — `createPipeline()` with `step({name, subscribe, emit, condition, handler})`, observers, and **modal pause/resume**: a step result carrying `modal` snapshots the context into a `resumeRef` and returns; the modal's confirm calls `pipeline.resume()`. `steps/index.js` assembles per action; only the attack-roll→damage lane survives (direct-spell/generic lanes deleted as verified-dead, with inline Class-E records). Production entry: `char-sheet/useAttackDamageResolution.js`.
- **Automation registry (~200+ handlers):** features carry an `automation` metadata object **inside `public/data/**` JSON** (142 blocks in `classes.json` alone). `automationCollector` → `automationRouter` routes each `automation.type` into buckets (passives/actions/bonusActions/reactions/…) with validate-first guards; `src/services/automation/index.js` is an explicit static import map of handlers organized by class/combat domain (`handlers/class-barbarian…`, `combat/`, `feats/`, `reactions/`, `spells/`…). 618 combat automations are tracked in `docs/automations-manifest.json`.
- **Maps:** generators (BSP dungeon, adjacent dungeon, hex terrain, cavern contours), geometry (`hexMapUtils`, `effectiveWalls`, `areaMembership`), rendering (lighting, sprites, journey trail), placement (doors/furniture/items). Settlement building occupancy is **derived geometry** (`settlementGeometry.js`), never stored.
- **UI services:** `sseClient.js` (single shared EventSource per campaign — §4.2), `storage.js` (**misnomer**: the combatSummary server lane with sequential write queue + 120ms/250ms coalescing — not localStorage; the only legitimate localStorage use is `theme`), `logService`, `sidebarNav`, `characterPermissions`, `sheetDeepLink`, audio/narration/TTS clients, `musicService`/`ambiencePlayer`, `gmHost`, `tvModeStore`, `sanitize` (DOMPurify+marked).
- **Encounters:** module-level `combatSummary` cache (`combatData.js` — the primary combat state source; there is no "out of combat" state), `initiativeService`, monster-rule services (recharge, legendary uses, shape shift).

#### Test infrastructure

Co-located `*.test.{js,jsx}` everywhere (~4,118 files; dot-suffix convention like `App.map-activate.test.jsx`). `src/test/setup.js` installs an **inert global fetch stub** (tests can never hit a live server → cannot mutate campaign disk), inert `EventSource`, `MockAudio` census, localStorage mock, ResizeObserver polyfill; `afterEach` does RTL cleanup + area-effect-modal registry clear + one real-macrotask drain. `server/test-utils/localhostSupertest.js` binds a fresh **IPv4** ephemeral listener before handing the app to supertest (works around a macOS wildcard-IPv6 bind bug that would bypass the localhost GM guard).

### 3.3 Data (`public/data/`, `public/campaigns/`)

**Rules DB — JSON is the canonical authority for rules content** (Data Authority law: when code and JSON disagree, JSON wins; when JSON and the textbook disagree, the JSON is fixed).

- `public/data/` — 29 top-level 5e files: core rules (`classes` 616KB, `spells`, `races`, `feats`, `equipment`, `magic-items` 616KB, `conditions`, `actions`, `fighting-styles`, `alignments`, `languages`, `abilities`…), bestiary (`monsters` **3.2MB, largest file in the repo**), world-gen tables (settlement/npc/shop/guild names, travel challenges/events/routes), `rules-validation.json` metadata, `wild-magic-surge`. Subfolders: `world-maps/` (Faerûn atlas ~460×345 hexes, generated deterministically by `scripts/generate-faerun-world-map.mjs`), `homebrew/`.
- `public/data/2024/` — 8 Essentials files (`classes`, `spells`, `races`, `backgrounds`, `feats`, `maneuvers`, `weapon-mastery`, `rules-validation`). Shared data exists only in `/data/`.

**Campaign runtime layout** (`public/campaigns/<Campaign>/`):

```
<Campaign>/
├── <NormalizedName>.json      # character files (spaces→underscores)
├── data/
│   ├── character-change-data.json   # runtime store (2s debounce)
│   ├── campaign-log.json            # log (1s debounce)
│   ├── encounters.json  npcs.json  quests.json  factions.json
│   ├── notes.json  sessions.json  settlements.json  (inventory.json)
│   └── spell-overlays.json          # when non-empty
├── maps/<slug>.json            # one JSON per map
├── images/                     # character/NPC/token art
└── audio/                      # GM ambience uploads (server-minted names)
```

Snapshot zips live at `public/campaigns/.snapshots/` (retention 4). `.gitignore` keeps `Testing G1/G2/G3` + `Frostfall` tracked; per-campaign change-data/log files are ignored.

### 3.4 Tooling & repo utilities

- **Build:** `vite.config.js` (react plugin, hashed immutable assets, proxy contract); `compress.cjs` is an unwired manual post-build JSON minifier.
- **Lint:** flat `eslint.config.js` (authoritative) — recommended → node/mjs → browser JS/JSX (react 19, hooks, refresh) → complexity block (`complexity ≤15`, `max-depth ≤4`, `max-statements ≤60`, `max-params ≤5`; warnings, ratcheted against generated `config/complexity-baseline.js`, currently 0 entries) → custom **`server-first` plugin** (`no-window-access` ERROR, `no-local-game-state` ERROR, `require-synced-state` WARN). Zero-warning policy (`--max-warnings 0`). No formatter exists (adding one requires an owner ruling).
- **Test:** Vitest 5 + jsdom + Testing Library; v8 coverage. `guard:no-timers` (`.opencode/plans/no-timers-guard.mjs`) enforces the no-game-timers law.
- **E2E:** Playwright config points at `./tests/e2e`, which does not exist — `npm run test:e2e` currently runs nothing; E2E is effectively manual/Playwright-MCP-driven.
- **Generators (`scripts/`):** deterministic audio-cue synthesizer, complexity-baseline ratchet, Faerûn world-map rasterizer (only `scripts/` file with a test), monster-actions manifest; one-shot cold-disk migrations (`migrate-hex-offset-rectangular.mjs`); Python art pipelines for settlement/POI sprites. Root: `dungeon-generator.mjs` / `hex-terrain-generator.mjs` (CLI wrappers over `src/services/maps` generators), `coverage-analysis.mjs`.
- **Docs/registries:** `app-exploration.md` (+7 archives), `test-setup-playbook.md` (~768KB, mandatory append protocol), `users-guide.md`, `ai-tts-setup.md` (permanent), `test-character/monster-registry.json` (session state pins), `automations-manifest.json` (618), `monster-actions-manifest.json` (2,080 actions / 636 monsters), `gm-enforced-triage.csv`, `project-stats.md`.

---

## 4. Data Flow Summary

### 4.1 The canonical write path (client → disk → peers)

```
UI click → setRuntimeValue / useSyncedState setter
 → valuesEqual no-op guard → store.set + notify        # optimistic local re-render
 → PATCH /api/campaigns/:c/:characterKey {value:{…}}   # scoped slice (or POST create / mirror)
 → server: campaign-lock + no-store + read guards passed
 → campaigns-changedata wildcard:
     key==='log' → next() → log.js
     '.json' suffix → 400 · combatSummary stale base → 409
     adjudication claim held → 409
     validateRuntimeWrite(key, value) → fail: denied-* SSE + write_rejected log row + 400
     memory-first merge → markDirty() → 2s debounce → diff-write character-change-data.json
 → publish(`change-<campaign>-<key>`, mergedBucket) → SSE fan-out to all peers
Client side: sseClient fan-out → root <Subscriber> → App.handleRuntimeEvent
 → replaceRuntimeObject (adopt-and-evict, memory-only — skipSync law: echoes never re-POSTed)
 → notify() → useSyncedState/useRuntimeValue listeners → re-render everywhere
```

Reads: runtime state hits the server memory Map (`GET /:campaign/:key`, full `change-data`); entity lanes read disk directly (missing file → `[]`); maps/character files bypass the cache entirely. SSE reconnect replays the **full memory snapshot** (snapshot-on-connect), so new clients need no fetch-bootstrap.

### 4.2 SSE architecture

One `EventSource` per campaign, ever: `src/services/ui/sseClient.js` keeps a module-level `sources` Map; `subscribeToSSE(campaign, handler)` fans handlers out over the single connection (all secondary subscribers — `useLog`, combatSummary, `CombatCues`, `MapContextSync` — share it; multiple connections would exhaust the browser's ~6-per-host pool). Connection bootstrap: `client-id` event (hub-issued GUID → `/api/sse-clients?exclude=` answers "who else is connected"), then full change-data snapshot as `change-*` frames, then overlay snapshot. Server hub (`sse.js`): 15s comment pings, removal on close, `publish(key, data, campaign)` with explicit-campaign targeting.

**Event-key families:** `change-<c>-<key>`, `denied-<c>-<key>`, `log-<c>`, `spell-overlay-<c>`, `positioning-<c>`, `maps-list-<c>`, `map-data-<c>-<slug>`, `map-activate-<c>`, `character-<c>-<file>` (+create/delete), `encounters-list-<c>`, `<entity>-list-<c>` (npcs/quests/factions/notes/sessions/settlements/dungeons/inventory), `server-roll-<c>`, `starter-seed-<c>`, `reload-<c>`, `campaigns-list` (global).

### 4.3 Combat action flow

Monster-card dice chip (or sheet action) → `useAttackDamageResolution` → `buildPipelineForAction(action)` → `pipeline.run('housekeeping:do', ctx, resumeRef)` → step chain (bonuses → damage calc → feature riders → post-damage → housekeeping) → a `result.modal` pauses into `resumeRef` (e.g. save prompt, area-effect picker) → modal confirm → `pipeline.resume()` → observers write log rows → `POST …/log` → SSE `log-*` → `useLog` renders. Every automation logs when triggered (mandatory).

### 4.4 Ephemeral vs durable lanes (explicit design category)

`/ai/narrate`, `/tts/speech`, and overlay broadcast pings write **nothing** (zero log rows, zero state). Everything else is either cached-durable (change-data, overlays, log) or direct-disk (maps, characters, entities, media).

---

## 5. Dependency Graph (textual)

```
index.html → main.jsx → App.jsx
                          │
        components/* ─────┼───── hooks/* (useSyncedState, useRuntimeValue, useLog, combat hooks)
                          │            │
                          │            ▼
                          │   hooks/runtime/useRuntimeState  ←── store core (module-level Maps)
                          │            │ setRuntimeValue / replaceRuntimeObject
                          │            ▼
        services/* ───────┼──── services/ui/sseClient (single EventSource) ←── server /subscribe
        (rules, combat,   │            ▲                                      (sse.js hub)
         automation,      │            │ change-*/log-*/… frames
         maps, ai)        │            │
                          │   root <Subscriber> → App.handleRuntimeEvent → applyStoreUpdate
                          │
        services/rules/rulesFactory ──► 5e | 2024 module pairs ──► dataLoader ──► /data[/2024]/*.json
        services/combat/actionPipeline + steps/ ──► automation registry (src/services/automation)
                          │
                          ▼  HTTP (fetch)
server.js ──► routes/* (29 modules, mount order = law)
                │            │
                │            ├──► validation/keyValidators.js (per-key authority)
                │            ├──► utils/gmGuard.js (origin-based GM) / campaignLock.js
                │            └──► routes/log.js addEntry  ←── AI/roll/validator paths (universal audit sink)
                ▼
        utils/changeData.js  ←── HUB: imported by sse, spell-overlay, ai, roll, changedata, snapshots, log, basic
                │  (one inverted edge: changeData imports filterRenderableOverlays from routes/spell-overlay.js)
                ▼
        utils/campaignPaths.js (single path authority)
                ▼
        public/campaigns/<c>/{data/*.json, maps/*.json, <Name>.json, images/, audio/}
        public/data/** (rules DB — read-only, served static-first)
```

**Hub nodes:** `changeData.js` (server store + broadcast source), `useRuntimeState.js` (client store), `log.js addEntry` (audit sink), `campaignPaths.js` (path authority), `sseClient.js` (client connection singleton), `rulesFactory.js` (ruleset dispatch). **Layering law:** components → hooks → services → HTTP/SSE → routes → utils → disk; the single known inversion is the changeData→spell-overlay import.

---

## 6. Key Architectural Decisions (ADR-style)

1. **Server-first state.** *Decision:* all game state lives in the Express in-memory store; clients are optimistic mirrors with SSE echo adoption. *Why:* one coordination point makes multi-device sync trivial without WebSockets/CRDTs; the server is the only writer to disk. *Consequence:* custom ESLint rules make violations build errors; `skipSync` echo-adoption law prevents feedback loops.
2. **One shared SSE connection per campaign.** *Why:* browser per-host connection pools (~6) are easily exhausted; duplicate EventSources starved normal fetches in prod. *Consequence:* `subscribeToSSE` is the only sanctioned entry; all subscribers share it.
3. **Write-behind JSON persistence.** *Decision:* no database; flat JSON on disk with in-memory caches and debounced flushes (2s change-data/overlays, 1s log; exit-flush; snapshot pre-flush). *Why:* zero-ops self-hosting, human-inspectable campaign files, git-friendly. *Consequence:* two debounce clocks with an explicit flush-coordination seam; diff-before-write.
4. **Origin-based GM identity.** *Decision:* GM = Host header is localhost; no accounts/sessions. *Why:* LAN trust model; the owner is not always the GM at the table. *Consequence:* `changeOrigin: false` in the Vite proxy is load-bearing and regression-locked; a LAN tab is honestly a visitor.
5. **Intentional visitor-writable lanes.** `/spell-overlay` (shared-table authoring, 2026-11-08), character authoring (2026-12-07), `/ai/narrate` + `/tts/speech` (per-client listening, 2026-12-07). *Consequence:* never re-add `isLocalhost` gates to these; the hard gate is `aiConfigLive`, not origin.
6. **Event-chain combat pipeline with modal pause/resume.** *Decision:* steps subscribe to events, emit next events; modals snapshot context into a resume ref instead of blocking. *Why:* 20+ step weapon attacks and adjudication prompts that wait indefinitely (no timers). *Consequence:* only one live lane (attack-roll→damage); dead lanes deleted with inline verification records (Class E hygiene).
7. **Dual rulesets via factory + paired modules.** *Decision:* `rulesFactory` dispatches on the character's `rules` field; both rulesets coexist in one campaign. *Why:* 5e and 2024 Essentials are genuinely different rule shapes (e.g. majors vs subclasses). *Consequence:* every rules touchpoint is doubled by design; data paths split `/data/` vs `/data/2024/`.
8. **JSON data files are the canonical rules authority.** *Decision:* code follows data; data follows the books (cold migration + code follow-through; no dual-reading compat branches). *Why:* 200+ automations and thousands of monster actions must derive from one inspectable source. *Consequence:* `rules-validation.json`, generated manifests, and the Defect Class Charter triage regime.
9. **No game timers.** *Decision:* strictly turn-based; durations are finite round counts (1 round = 6s) with sweep-class markers (`combat`/`rest`/`longRest`); indeterminate durations are GM-manual only. *Why:* unlimited real time to act; no wall-clock state mutation. *Consequence:* `guard:no-timers` script; `setTimeout` allowed only in benign UI categories.
10. **No backward compatibility.** *Decision:* never released → no legacy formats, no dual-readers, no repair branches; stored-data shape changes migrate cold disk in the same change. *Consequence:* the one remaining shim (`src/encounters/`) is a flagged removal candidate.
11. **Route mount order as law.** *Decision:* specific lanes outrun the generic `:campaign/:key` wildcard; log is the deliberate `next()`-deferral exception. *Why:* Express first-match semantics; a mis-mount silently swallows lanes. *Consequence:* every mount carries a comment citing the hazard.
12. **Validate-first, no silent fallbacks (Class A no-fallback law).** *Decision:* every silent value-fabricating default (`||6`, fail-open) is a guard + loud `console.error` + honest refusal with zero writes; refusals audit persistently (`write_rejected` rows) and transiently (`denied-*` SSE). *Consequence:* 409/400/404 honesty everywhere (missing-key DELETE → 404, not blanket 200).
13. **Single-GM-machine doctrine.** *Decision:* the GM edits from one active tab; concurrent GM-tab editor races are not bugs and get no merge machinery. *Why:* matches real table use; concurrency guards exist only on genuinely multi-human lanes (entity stamps, combatSummary baseVersion, adjudication claims, overlay authoring).
14. **Factory + options for entity lanes.** `jsonEntityCrud` builds 7 lanes; shared conflict discriminators are exported so per-entity PUTs "can never drift apart"; draft invisibility is a server fact enforced in two seams.
15. **Tooling-enforced conventions.** Server-first ESLint rules (2 error / 1 warn); zero-warning lint; complexity ratchet; no-timers guard; proxy-contract regression test inside the unit suite; inert-fetch test setup (tests physically cannot mutate campaign disk).

---

## 7. Known Constraints & Assumptions

- **Port 80** default (privileged port; `PORT` env overrides). 5MB JSON body limit (base64 images).
- **LAN trust model:** no authn/authz beyond origin checks; CORS `*`; any network client can read campaign data. Not internet-facing by design.
- **Single GM machine:** GM-only editor lanes have no concurrent-edit protection (ruling: such races are not bugs).
- **campaignName is in-memory only** after selection (deep link + post-rollback sessionStorage are one-shot boot injectors); a mid-session reload returns to campaign selection unless a deep link was present.
- **Safari keep-alive hazard** handled via 15s `keepAliveTimeout` + 60s self-ping; SSE needs `X-Accel-Buffering: no` and infinite proxy timeout.
- **Two debounce clocks** (2s / 1s) — the snapshot path must remember to force-flush both.
- **Draft invisibility** hides `draft:true` rows from non-localhost callers (server-enforced, two seams).
- **AI is optional and local-only:** `aiConfigLive` 403s every AI lane when off; provider endpoints must be localhost (TTS additionally RFC1918); engine down ⇒ honest 502 / per-line OS-voice fallback.
- **Test isolation:** the inert-fetch setup means unit tests never exercise real HTTP; supertest harnesses must bind IPv4 explicitly (macOS IPv6 wildcard bug would bypass GM guards).
- **Branding split:** package name `dnd-campaign-suite`, browser title "CharSheets" (intentional, but worth knowing).

---

## 8. Recommended Future Improvements

Drawn from the three-segment survey's drift findings (all verified 2026-12-27):

**Correctness-adjacent**
1. **`isLocalhost` duplication:** ~12 route files carry local copies of the GM gate that omit `::1` (campaigns-admin, maps, npcs, quests, factions, settlements, sessions, inventory, notes, token-image, changedata DELETE, character DELETE) while `gmGuard.js` is the declared canonical home. An IPv6-loopback tab is GM on gmGuard lanes but a visitor on copied-gate lanes. Consolidate on `gmGuard` (comments say copies "stay untouched" — needs an owner ruling).
2. **Util→route layering inversion:** `changeData.js` imports `filterRenderableOverlays` from `routes/spell-overlay.js` — the only such edge; move the validator to utils.
3. **Vacuous Playwright e2e:** `playwright.config.js` targets a non-existent `./tests/e2e`; zero `*.spec.js` files exist. Either build a real suite or remove the config/scripts/`.gitignore` references (incl. the `screensets` typo).

**Hygiene / dead weight**
4. Delete stale `.eslintrc.cjs` (ESLint 9 never reads it; flat config explicitly ignores it; rule sets have diverged).
5. Remove the `src/encounters/` legacy shim (no-legacy policy candidate) and rename `services/ui/storage.js` (it's the combatSummary server lane, not storage).
6. Vestigial `markDirty(_campaign)` parameter (global debounce ignores it); dead `codeSplitting: true` rollup key in `vite.config.js`; unused `@vitest/coverage-istanbul` and `@types/node` in a JS-only project; unwired `compress.cjs`; stray `.opencode/fix-door-*.mjs`; empty `docs/checkpoints/`; `.vitest/` not gitignored.
7. AGENTS.md sync: says 24 files in `public/data/` (actual: 29), documents a subset of package.json scripts, and references a missing `.opencode/agents/` directory.

**Structural (larger effort)**
8. **Extract `App.jsx`** (1,650 lines, at the ESLint statement ceiling — already forcing logic into module-scope hooks; it's the top churn source file among real code paths).
9. **Consolidate the dice-roll hook family** in `hooks/combat/` (350 files; overlapping `useDiceRoll`/`useLoggedDiceRoll*`/`useSimpleDamageRoll` families).
10. **Consider merging the two debounce clocks** or documenting the flush seam more defensively (snapshot path is the only coordinated consumer today).
11. `sse.js` mixes concerns (React Router fallback lives inside the SSE route file; `publish()` has a campaign-prefix regex fallback for callers that omit the explicit arg) — split the SPA fallback out and make the explicit-campaign arg mandatory.

---

## 9. Generation Notes

- **Method:** `architecture-docs` command — three Explore subagent segments (server/data layer; frontend core; tooling/config/tests/docs) with disjoint file fences, synthesized by the orchestrator; load-bearing facts spot-verified directly (file line counts, route/data file counts, HEAD commit).
- **Sources:** repository at HEAD `d72681072` (2026-12-27); `AGENTS.md` (standing law); `docs/project-stats.md` (2026-12-27 deterministic scan); README.md.
- **Supersedes:** the 2026-12-08 edition of this document (scale figures in it — 1,565 prod files / 294,990 lines — are stale; current figures are in §1).
- **Companion docs:** `docs/users-guide.md` (end-user), `docs/test-setup-playbook.md` (test rigs), `docs/app-exploration.md` (live exploration), `docs/ai-tts-setup.md` (TTS install), `docs/project-stats.md` (deterministic stats).