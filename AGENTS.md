# AGENTS.md — D&D Character Sheet

## Architecture

**Full-stack React 19 + Express 5 app.** Vite dev server proxies `/api`, `/subscribe`, `/spell-overlay` to Express on port 80. Production: `npm start` installs deps, builds React to `dist/`, then Express serves the bundle + API.

- `src/` — React frontend (JSX, no TypeScript)
  - `src/components/` — React component folders (PascalCase) with co-located CSS
  - `src/hooks/` — Custom hooks (`runtime/`, `management/`, `wizard/`, `combat/`, `ui/`)
  - `src/services/` — Business logic (rules engine, combat pipeline, automation handlers, map utilities)
  - `src/routes/config.js` — Client-side view config
- `server/` — Express API
  - `server/routes/` — One route file per domain (campaigns, maps, NPCs, encounters, log, SSE, etc.)
  - `server/utils/` — `changeData.js` (in-memory cache → disk, 2s debounce; log route has its own 1s debounce), `jsonEntityCrud.js` (CRUD factory), `imageUtils.js`
- `public/data/` — 5e JSON rule data (24 files)
- `public/data/2024/` — 2024 Essentials JSON rule data (8 files)
- `public/campaigns/:name/` — Runtime campaign data (character JSON, maps, logs, encounter/faction/quest data)

## Data Authority (MANDATORY — every future change)

**JSON data files (`public/data/**`) are the app's single canonical authority for rules content — but they must match the actual written textbook/SRD rules (the books, not the code).**

- When code and JSON disagree: JSON wins, code follows.
- When JSON and the textbook disagree: **fix the JSON** (cold migration, then code follows the corrected data). Never patch code to paper over a data error, and never leave a dual-reading compatibility branch (no-legacy policy).
- Discovered mismatches get recorded in `.opencode/plans/test-maintain-bugs.md` and fixed at their turn; editing `public/data/**` requires an owner ruling, which then authorizes the cold-disk migration + same-change code follow-through.
- Origin + worked examples: petrification ruling 2026-11-29 (app-invented `petrified_hours: 24` contradicted the textbook's "until cured" → JSON migrates to indefinite/GM-only, engine class 5, no hours field survives).

## Defect Class Charter (owner-approved 2026-12-20 — STANDING LAW; governs bug-fix dispatch intake)

**Purpose:** stop per-item adjudication inflation. The owner rules a CLASS once; instances of a ruled class become dispatch work, not new owner questions. The orchestrator MUST triage EVERY subagent follow-on at filing time into exactly one of: **(A) auto-dispatch under a charter class**, **(B) owner short-list (a hard gate)**, or **(C) close-as-by-design / informational with the record**. Only (B) reaches the owner.

**DEFAULT TO SELF-ADJUDICATION — (B) is a LAST RESORT, never a reflex (owner directive restated 2026-12-29, verbatim: "there should be no owner blocked work"; the orchestrator has repeatedly and wrongly parked settle-able items as owner-gated — escalating a settle-able item is ITSELF the defect to avoid).** An item is (B) ONLY when it genuinely hits a hard gate below AND the BOOK, the DATA, the CODE, AND landed precedents/standards are ALL exhausted. ALWAYS orchestrator-decided as (A) or (C) — NEVER (B): anything the book answers · anything an existing standard / landed precedent settles · **internal-consistency defects** (a save whose type/ability/DC disagree, a mismatched record shape) · value-fabricating fallbacks (Class A / B5-13) · identical instances of an already-ruled class (Class C). The orchestrator DECIDES and dispatches — the owner is NOT a per-item approver. When in doubt, rule + dispatch + record the hierarchy cite; do not park.

- **Class A — No-fallback law** (owner ruling B5-13, 2026-12-20): every silent value-fabricating fallback (`||6`, `||0`, `||700`, fail-open defaults) → validate-first guard + loud `console.error` + honest refusal, zero writes. Instances auto-dispatch. Pinned intentional contracts are EXCLUDED (report them).
- **Class B — Book-text data corrections** (owner ruling B1-4 "objective data errors" + the Data Authority law): objective, unambiguous errors in `public/data/**` where the book/SRD text is known → markers-only fix + JSON-validity + diff evidence in the record. Auto-dispatch. Book-silent/ambiguous cases go to the owner short-list.
- **Class C — Family extension** (owner ruling B4-1 "extend the fix to the family"): an adjudicated fix's proven shape applied to IDENTICAL instances elsewhere → auto-dispatch. Divergent or ambiguous instances return to the owner.
- **Class D — Log-row honesty families** (owner rulings B3-5 sign-stamp, B3-11 hp_change family, B2-3 no-save-no-claim): the same row class → the same stamps/types/claims. Auto-dispatch.
- **Class E — Dead code** (owner B7 policy, codified): verify-trace at the 100%-sure bar → DELETE + honest pin handling. Auto-dispatch.

**Hard gates — ALWAYS owner short-list, never auto:** (1) book-silent design calls (e.g. the B2-6 DC formula); (2) feature-sized builds; (3) semantics questions (what a field means / how lanes route); (4) behavior changes not derivable from an existing ruling; (5) shared-lane semantic changes (e.g. the interceptionHandler protection grant); (6) campaign/production data (Frostfall — never).

**Origin:** owner directive 2026-12-20 (SESSION 29) — "each time I adjudicate EVERYTHING the next session there are hundred+ new adjudications needed" → class-level standing rulings + triage-at-filing. The charter codifies rulings the owner ALREADY gave piecemeal (B5-13 no-fallback · SESSION 20 W1(a) uses floor · B4-1 family extension · B3-5/B3-11 row families · B7 dead code); it adds no new law, only the intake discipline.

## Commands

```bash
npm install && npm run build && node server.js   # Production (full start)
npm run dev                                       # Dev mode (Vite + Express concurrently)
npm run api                                       # API server only (port 80)
npm run dev:react                                 # Vite dev server only
npm run build                                     # Production build to dist/
npm run lint                                      # ESLint (zero warnings, flat config)
npm test                                          # Vitest (watch mode)
npm run test:run                                  # Vitest single run
npm run test:coverage                             # Vitest with coverage (v8 → ./coverage)
```

**Always run `npm run lint` and `npm run test:run` after changes.** Lint enforces zero warnings.

## Plan Files (MANDATORY — every agent and subagent)

All planning documents for this project are written to **`.opencode/plans/`** (the repo folder, git-visible). **NEVER write project plans to the global `~/.opencode/plan/` folder** — unless the user explicitly directs otherwise for a specific file. If a harness instruction names the global folder, the project folder wins.

## Git Permissions

Read-only inspection only: `git log`, `git show`, `git diff`, `git status`, `git blame`, `git grep`, `git ls-files`, `git stash list`, `git stash show`, `git remote -v`, `git branch`.

**Strictly forbidden:** `commit`, `checkout`, `switch`, `restore`, `push`, `pull`, `fetch`, `merge`, `rebase`, `cherry-pick`, `reset`, `revert`, `clean`, `stash push/pop/drop`, `branch -d/-D`, `tag -d`, `rm`, `mv`.

- mv is ONLY permitted when refactoring a folder into multiple subfolders.

## CreatureBadge Component (unified badge rendering)

**`CreatureBadge.jsx`** is a shared presentational component for ALL badges across the app. It renders as `<button>` (with `onClick`) or `<span>` (no click). Props: `{ icon, label, cls, tooltip, removable, onRemove, onClick, disabled }`. The remove button has title `"Remove effect"`.

**CSS** in `CreatureBadge.css` with semantic color classes: `effect-buff` (blue), `effect-debuff` (red), `effect-neutral` (purple), `effect-condition` (red for saves). Backward-compatible aliases exist for all old effect class names.

**Consumers:**
- `ConditionEffectBadges.jsx` — renders target effects via CreatureBadge
- `CreatureCard.jsx` — all condition/target/feature badges via CreatureBadge
- `char-sheet/char-summary/CharConditions.jsx` — condition save badges and concentration via CreatureBadge
- `char-sheet/char-summary/CharSummary.jsx` — `char-summary-badges` section with ConditionEffectBadges + special feature badges (Wild Shape, Majesty, Wrath of the Sea, Sanctuary, Reckless Attack, Hunter's Mark marked-by, Concentration)

**Key gotcha:** All remove buttons now have the same title `"Remove effect"`. Tests that check for remove buttons must account for possible duplicates from multiple active badges.

## Repo Tooling

- `eslint.config.js` — Flat config (ESM) with custom `server-first` plugin enforcing no localStorage game state, no `window.__state`, and requiring `useSyncedState` for game data
- **No formatter** — there is no Prettier/Biome/dprint (not installed, no config, no `format` script) and `eslint.config.js` contains zero formatting rules. Match the surrounding file's style by hand, and never run `npx prettier`/auto-format: with no config it would reformat whole files and swamp a diff. Adding a formatter requires an owner ruling.
- `vitest.config.js` — jsdom environment, globals enabled, setup in `src/test/setup.js` (mocks localStorage, auto-cleans DOM)
- `src/test/setup.js` — Auto-cleans DOM and area effect modal instances after each test
- `.opencode/agents/` and `.opencode/commands/` — Custom OpenCode agents and slash commands

## Code Conventions

- **JavaScript, not TypeScript** — `.js` and `.jsx` only
- **ES modules** — `import`/`export`, `"type": "module"` in package.json
- **React 19** — functional components, hooks (no `React.StrictMode` in `main.jsx` — mounting the whole tree twice would double-fire the server-first write lanes)
- **No inline styles** — use CSS files; component-specific styles must be scoped to that component
- **Font Awesome** — `@fortawesome/fontawesome-free` imported globally in `main.jsx`; use `<i className="fa-solid fa-...">`
- **Lodash** — available (`cloneDeep`, `merge`, etc.)
- **DOMPurify + marked** — for rendering user-facing markdown safely
- **File naming** — services use camelCase, components use PascalCase folders, hooks start with `use`
- **Test files** — co-located with source, matching `*.test.{js,jsx}` pattern

## No Backward Compatibility (MANDATORY — every future change)

This application has **never been released** — we want no legacy code. When adding or changing application functionality, NEVER add backward-compatibility: no legacy-format fallbacks (`newKey ?? legacyKey` dual-readers), no alias/effect-name tolerance, no inference or repair branches for older data shapes, no "legacy row" leniency in guards.

- Keep exactly ONE canonical data shape per concept in the code.
- When a change alters what the code expects from stored data, adjust `public/campaigns/**` (and any repo-tracked JSON the code owns) **once, in the same change**, to match the new code expectations — migrate on COLD disk (no server running), then delete (never write) the compat branch.
- Test fixtures that pin a legacy shape are updated with the migration, not kept as regression-protectors of the removed branch.
- Origin: owner policy 2026-11-16. The dedicated sweep plan (`.opencode/plans/no-legacy-compat-sweep.md`) is COMPLETE and was retired from the plans folder — recover it from git history if a worked example is ever needed.

## Key Gotchas

- **Server-first state:** All game state flows through the runtime store (`useRuntimeState` / `useSyncedState`). Never use localStorage for game data. ESLint rules enforce this (`no-window-access`, `no-local-game-state` = ERROR; `require-synced-state` = WARN).
- **SSE re-render loop:** Always use `skipSync=true` in `setRuntimeObject` when applying SSE-echoed data. The server already has the data; re-POSTing causes loops.
- **ONE shared SSE connection per campaign:** Never `new EventSource` directly. Use `subscribeToSSE(campaignName, handler)` from `src/services/ui/sseClient.js` (or the `Subscriber` component / `useLog` hook). Multiple EventSources exhaust the browser's ~6-connection-per-host pool, starving normal fetches — map create/delete showed as endless spinners + `TypeError: Load failed` in prod (dev masks it because Vite's proxy on :5173 has its own pool).
- **PlayerStats is single source of truth:** `rulesFactory.getPlayerStats()` → `PlayerStats` is the canonical character data. Don't derive state from elsewhere.
- **Route order matters in Express:** `campaigns-changedata.js` must be mounted after `campaigns-character.js` in `server.js` so `.json` character file routes aren't captured by the `:key` wildcard. Same reason `campaigns-starter-seed.js` (GET/PUT `/api/campaigns/:campaign/starter-seed`) and `campaigns-meta.js` (GET/PUT `/api/campaigns/:campaign/meta`) are mounted BEFORE `campaigns-changedata.js` — otherwise the generic `:campaign/:key` wildcard swallows `/starter-seed` or `/meta` as a change-data key. The log routes are the reverse case: they mount AFTER `campaigns-changedata.js` and depend on its `key === 'log'` guards calling `next()` (`campaigns-changedata.js:81`, `:305`) so `/api/campaigns/:campaign/log` falls through — never remove those guards.
- **GM monster execution flow:** the GM clicks a monster's avatar in Initiative → `MonsterCardModal` opens (full stat block) → clicking an action's dice chip (`mc-dice-link`) rolls through the engine (`handleAttack`). **Invariant (owner): `npcs.json` is reserved for CUSTOM NPCs — pre-made monsters NEVER live there; they join via the Encounter Builder and pull real stats from `monsters.json`.** Enforced at the server (npcs CRUD bestiary-name guard, plain-English 400); a same-named placeholder NPC otherwise shadow-blocks the real stat block in the avatar→modal lane (found live 2026-10-13).
- **Dual ruleset data paths:** 5e data lives in `/data/`, 2024 data in `/data/2024/`. Shared data (equipment, monsters) is only in `/data/`. See `src/services/ui/dataLoader.js` `getDataPath()`.
- **2024 "majors" == 2014 "subclasses" (equivalent concept, different field name per ruleset):** a class's specialization path (e.g. Wizard → Evoker/Evocation) is stored under `subclasses` in the 2014/5e class data (`public/data/classes.json`) but under **`majors`** in the 2024 class data (`public/data/2024/classes.json`) — the 2024 ruleset calls them "majors," and the 2024 files have NO `subclasses` field at all. They are the SAME concept; only the field name differs by ruleset. **NEVER conclude "a 2024 class ships zero specializations" by looking for `subclasses` in the 2024 data — read `majors` instead** (and never look for `majors` in the 2014 data). This exact confusion produced the bogus :1098 "2024 wizard ships ZERO subclasses" filing — the 2024 wizard DOES have majors (Abjurer/Diviner/Evoker/Illusionist; Evoker carries Evocation Savant / Potent Cantrip / Soulstitch Spells / Empowered Evocation / Overchannel). Any class-subclass data-completeness audit or ruleset-aware class code MUST use the ruleset-correct field name. (Owner directive 2026-12-19 — recorded to prevent recurrence.)
- **GM features are localhost-only:** Encounter builder, map editing, quest/faction/NPC management are enabled on localhost; network clients get read-only view. **Exception (owner-ratified 2026-11-08):** the spell-overlay transport is visitor-writable shared-table authoring — see "Map Lane Write Authority" below. **Exception (owner-ratified 2026-12-07):** PLAYER CHARACTER authoring is a player lane — `+ Add Character`, the sheet's `Edit`/`Upload`, the level-up wizard handoff and the zero-character card render on every device, and `POST /api/campaigns/:c` + `PUT /api/campaigns/:c/<Name>.json` answer every origin (only `DELETE` stays GM-gated). All five doors read `src/services/ui/characterPermissions.js`, never the hostname; never re-add an `isLocalhost` gate there — the gating that rule replaced (bug-player-view-can-create-characters, bug-visitor-edit-wizard-unguarded-character-file-put) policed the UI while the origin-neutral runtime store already let any client write any character's keys. **Exception (owner-ratified 2026-12-07, combat narration; defaults SUPERSEDED 2027-01-02):** the spoken-narration control is a PER-CLIENT listening lane — `useNarration` renders its mode on every device, and its AI-words lane `POST /api/campaigns/:c/ai/narrate` answers every origin (the §12 localhost-authority exception is documented in the route file; precedent: the 2026-11-08 spell-overlay ruling). The hard gate is `aiConfigLive` — AI-off campaigns 403 EVERY origin. Never re-add an `isLocalhost` gate to the narration control or the narrate route; the owner is not always the GM at the table. **Owner directive 2027-01-02 (the SOUND-VIEW rebuild):** `NarrationControl` now lives ONLY in the Sound view (the renamed Music view — view key `sound`, `src/components/sound/SoundPlayer.jsx`), retired from the initiative tracker and travel panel; **sound is ON by default** — no stored `narration-mode` resolves to the OS voice and a one-shot `/ai/status` probe promotes the session to AI when the campaign's model is configured AND reachable, while any explicit choice (stored `off` included) always wins and the promotion never writes localStorage. The MapAudioChip toolbars popover is DELETED (all three toolbars); its SFX + bed-volume channels live in the Sound view's Audio settings card; the shared change-data key is `sound` (was `music`), but the LOG lane keeps its `music` row type (Frostfall production history — never migrated). The Phase 2 (2026-12-07) voice leg follows the same law: AI-mode lines synthesize through the stateless `POST /api/tts/speech` proxy (localhost/RFC1918 endpoint rail — never the internet; engine down ⇒ per-line OS-voice fallback). Install + pin record: the permanent `docs/ai-tts-setup.md`.
- **5MB JSON body limit:** Image uploads are base64-encoded; Express JSON body parser is configured for 5MB.
- **Settlement building occupancy is DERIVED geometry — never stored:** the footprint cells a building occupies are recomputed from `x/y/w/h/rotation` by `src/services/maps/settlementGeometry.js` (overlap predicate, road-merge order, render points); autoFacing re-derives rotation from the nearest road on every road edit. Any future collision/stacking feature reads the geometry module, never a stored cell list.
- **`isWithinRange` (rangeCheck.js) is the SINGLE SOURCE OF TRUTH for range — fail-OPEN, never fail-closed (owner ruling 2026-12-29):** maps are OPTIONAL (Theater of the Mind) — the app must be usable with maps as much or as little as the group of players decides. `isWithinRange(source, target, rangeFt)` returns TRUE (in range) whenever distance cannot be measured: no active map, null range, no map data, no positioned tokens, or the attacker/target NOT FOUND on the map (unplaced). Only a genuinely-placed attacker+target farther than `rangeFt` returns false — the one legitimate out-of-range. NEVER add a fail-closed range rejection (e.g. `if (!hasPosition(...)) return false`); the full rule table is pinned by `src/services/rules/combat/rangeCheck.theater-of-the-mind-rule.test.js` — a future lane re-introducing one trips that file.

## Map Lane Write Authority

Per-lane matrix of who may WRITE each map-surface lane, verified against the route code (live-proved 2026-11-08 from a LAN-IP origin on `test-campaign`). "GM" = `req.hostname` is `localhost`/`127.0.0.1` (`maps.js:53` `isLocalhost` — it follows the **Host header**, and the Vite proxy keeps the real one via `changeOrigin: false`, so a LAN tab browsing `http://<en0-ip>:5173` is honestly a visitor). "Visitor" = any network client.

| Lane | Endpoint | GM | Visitor | Guard mechanism (verified in code) |
|---|---|---|---|---|
| Overlay read | `GET /spell-overlay?campaign=` | read | read | Open to all (`spell-overlay.js:23`) |
| Overlay add/update/remove/clear | `POST /spell-overlay?campaign=` | **write** | **write — INTENTIONAL** | **CAMPAIGN_LOCK only** — `refuseLockedOffTargetWrite` (`spell-overlay.js:38-45`, enforced `:191`); NO `refuseUnlessGm`/`isLocalhost` anywhere in the file, and all four actions share the one gate (no per-action difference — the gate runs before the `applyOverlayAction` branches at `:152-184`). Malformed rows/actions 400 regardless of origin. |
| AI narration words | `POST /api/campaigns/:campaign/ai/narrate` | **write** | **write — INTENTIONAL** | **`aiConfigLive` only** — NO `isGM` check (owner exception 2026-12-07: combat narration is a per-client listening choice; the owner is not always the GM; precedent: the 2026-11-08 spell-overlay ruling). AI-off campaigns 403 EVERY origin. Event-descriptor validation + output sanitizer are origin-blind; the lane is EPHEMERAL — zero log rows, zero state writes (contrast: referee/director/world propose applied actions and audit-log them). Sibling AI lanes keep the §12 localhost gate. |
| TTS speech proxy | `POST /api/tts/speech` | **write** | **write — INTENTIONAL** | **Endpoint validation only** — `isLocalOrLanEndpoint` (`server/routes/tts.js`: localhost/127.0.0.1/::1 + RFC1918 IP literals; hostnames and internet hosts 400). Stateless forward to a local Kokoro-FastAPI engine (`/v1/audio/speech` → WAV, 10s bound); NO `isGM` check (owner decision 2026-12-07 — per-client listening utility, combat narration Phase 2); zero log rows, zero state writes. Engine down ⇒ honest 502; the client degrades to the per-line OS voice. |
| Map create | `POST /api/campaigns/:c/maps` | write | 403 | `refuseUnlessGm` (`maps.js:397`) |
| Map data PUT (indoor) | `PUT /api/campaigns/:c/maps/:slug` | write | 403 | `refuseUnlessGm` (`maps.js:496`) |
| Map data PUT (outdoor) | same | write | narrow all-tab lane | Non-GM may PUT party-travel fields (partyPosition/travelState/marchingOrder/zoom/pan/weather); any editor-scope delta (terrain/rivers/roads/pois/gridSize/draft) 403s — `outdoorEditorDelta` (`maps.js:68-79`, enforced `:497-498`) |
| Map delete | `DELETE /api/campaigns/:c/maps/:slug` | write | 403 | `refuseUnlessGm` (`maps.js:542`) |
| Map rename | `PUT …/rename` | write | 403 | `refuseUnlessGm` (`maps.js:570`) |
| Map activate | `PUT …/activate` | write | 403 | `refuseUnlessGm` (`maps.js:633`) |
| Map deactivate | `PUT …/deactivate` | write | 403 | `refuseUnlessGm` (`maps.js:671`) |
| Map description | `PUT …/description` | write | 403 | `refuseUnlessGm` (`maps.js:716`) |
| Ruler / measurement | — (no server lane) | local | local | Purely per-client `useState` in `src/components/map/hooks/useRuler.js` — never sent to the server, never shared |
| 3D toggle | — (no server lane) | local | local | `viewMode` in `Map.jsx` + labels/torch toggles in `Map3D.jsx` are local `useState` — per-client view state |
| Runtime/change-data keys | `POST/PATCH/PUT /api/campaigns/:c/:key` | write | write | Shared runtime store by design (Server-First Pattern): players write their own character keys; gate is CAMPAIGN_LOCK path middleware (`server/utils/campaignLock.js`) + key validation, no GM gate. Overlay state deliberately lives OUTSIDE this store (`spellOverlayData` map, `data/spell-overlays.json`). |
| Settlement map editor (roads, buildings, gridSize, feetPerCell, settlementId, placedItems, draft) | `PUT /api/campaigns/:c/maps/:slug` | write | 403 | `settlementEditorDelta` deep-match (mirrors `outdoorEditorDelta`) + audit; the GM-only editor lane |
| Settlement player tokens + view state | same `PUT` lane | write | **write — INTENTIONAL** (ruling 8) | players[] shape/erasure/coord guards; own-token rule is a client convention (`useSettlementTokenDragging.pressAllowed`: visitor drags only the token named as their active character) — the `/spell-overlay` trust precedent |

**`/spell-overlay` visitor-writability is INTENTIONAL (owner decision 2026-11-08):** shared-table authoring — anyone at the table may place effect zones and Clear-All removes overlays placed by everyone. Do NOT add `refuseUnlessGm` to that route. The sibling 403s above are the contrast: a LAN-origin map create/PUT/activate refused with "Access denied: GM-only feature" while the same origin's overlay add/clear returned 200.

## Single GM Machine (MANDATORY — every future change and QA run)

The GM is **one person on one computer**. The GM may have two or more tabs open, but **only one is ever active at a time** — there is NO scenario in which a GM concurrently edits GM-only editor lanes from two tabs/windows. Concurrent multi-tab GM interleave races (two tabs' debounced whole-doc map PUTs, or two tabs' autosaves, winning/losing against each other mid-edit) are **not bugs** — never fix them, never design merge-on-adoption protection for them, never file them in QA, and never reproduce them as a two-GM-tab simultaneous-edit scenario in exploration scripts. Sequential use of two tabs (finish and settle in one, then edit in the other) is fine and already self-serializes.

- Scope of the ruling: GM-only editor lanes only (indoor/outdoor map wall/fog/terrain painting, encounter builder, quest/faction/NPC management, editor PUTs). Normal multi-tab GM setups are fine and expected — e.g. a TV/screen tab alongside a working tab, or a map tab alongside an initiative-tracker tab — but those extra tabs are display/mirror surfaces: the GM's edits (clicks, drags, typing) only ever happen in the one active tab.
- A genuine race means **two or more people on two or more machines**: the only supported multi-writer scenarios are player↔player and player↔GM on lanes more than one human can write — own-character keys in the shared runtime store, `/spell-overlay` shared-table authoring (owner decision 2026-11-08), the all-tab outdoor party-travel PUT lane, delegated monster cards. Concurrency/merge protection work belongs on those lanes only; laws there are unchanged.
- Origin: owner decision 2026-12-05. Two prior same-family merges already shipped and stay as-is — indoor `players[]` (`bdbdb850d`) and hex `marchingOrder` (`09c806b5e`) — but the `mergeUnflushed*` pattern must NOT be extended to any further GM-editor lane (e.g. `walls`, `revealed`, `items`, `pois`); the third fix in that family was cancelled at this ruling.

## Server-First Pattern

**Every piece of game state MUST go through the runtime store.** This is the core architecture that makes all players see the same data.

```
// READ/WRITE — preferred (returns [value, setValue] like useState)
const [value, setValue] = useSyncedState(characterKey, 'myKey', defaultValue, campaignName);

// READ ONLY — when you don't need a setter
const value = useRuntimeValue(characterKey, 'myKey', campaignName);

// LEGACY: standalone read/write (still used in services/automation handlers)
const value = getRuntimeValue(characterKey, 'myKey');
setRuntimeValue(characterKey, 'myKey', newValue, campaignName);
```

- `useSyncedState` — React hook, preferred in components. Returns `[value, setValue]` tuple identical to `useState`. The `setValue` function POSTs to the server and broadcasts via SSE.
- `useRuntimeValue` — React hook, read-only. Use when you need to subscribe to changes but don't need to write.
- `getRuntimeValue` / `setRuntimeValue` — standalone functions used in service/automation code (non-React context). `setRuntimeValue` is synchronous (returns a Promise from `fetch` but you don't need to await it).

**Goes in runtime store:** HP, SP, conditions, buffs, pipeline state, save prompts, travel state, combat UI state.
**Stays local (per-client):** Ephemeral UI flags (`isLoading`, `showModal`), DOM refs (`useRef`), display formatting (`theme`, `expandedSections`).

## Combat & Rules

- **No "out of combat" state** — there are always creatures; always a `combatSummary`. Use `getCombatSummary` as the primary source.
- **Distance checks**, Always use isWithinRange for any range check.
- **Every automation must log** to the campaign log when triggered with event details. Check for logging in any automation you modify.
- **Dual ruleset architecture:** `src/services/rules/rulesFactory.js` selects between 5e and 2024 rule modules at runtime. Each character has a `rules` field (`'5e'` or `'2024'`). Both rulesets coexist in one campaign. Every core rules module has two implementations (`abilityCalc.js` / `abilityCalc2024.js`, etc.).
- **Combat pipeline:** Event-chain architecture (`actionPipeline`). Weapon attacks have 20+ steps, spells have 6 steps. Steps subscribe to events and emit new events. Feature riders (19 modules) are pluggable. Modals can pause/resume the pipeline.
- **Automation registry:** 200+ handler functions in `src/services/automation/`. Features declare automation metadata (type, trigger, damage expressions) that is collected, categorized, and dispatched at runtime.
- **Per-spell feature services:** ~74 service files in `src/services/rules/features/`, each implementing automation for a specific spell or class feature.

## No Game Timers (MANDATORY — every future change)

This game is **strictly turn-based**. Game state NEVER advances, expires, resolves, or penalizes on wall-clock time. Users have unlimited time to execute their turn.

- **"Clock" means a round counter**, matured only at initiative seams (turn end, round wrap, new initiative roll). Never a `Date.now()` comparison or a scheduled callback that moves game state.
- **Duration policy (owner law, restated 2026-11-29 — supersedes the 2026-10 Infinity-sentinel program):** **1 round = 6 seconds. Every authored duration stores as a FINITE round count converted strictly at that rate: 1 minute → 10 rounds, 10 minutes → 100, 1 hour → 600, 24 hours → 14,400.** A spell that says "duration 1 minute" lasts 10 rounds — that is the canonical example. Counts advance ONLY at round seams (turn end, round wrap) — never on wall-clock. **Two sweep classes:** (1) COMBAT-SCOPED — durations ≥ 1 minute and < 1 hour carry `until: 'combat'` and are cleared by a new initiative roll (board clear), a short rest, OR a long rest, whichever hits first. (2) DAY-SCALE — authored durations ≥ 24 hours carry `until: 'longRest'` and are cleared **ONLY by a long rest or a manual GM action — never by a short rest or an initiative roll**. **THE ELAPSED-TIME LADDER IS UNIVERSAL (owner ruling 2026-11-29, applies to ALL authored durations — conditions, buffs, zones, immunities alike); the marker is the first seam whose elapsed time provably exceeds the duration:** < 1 minute ⇒ NO marker (count/maturity only); ≥ 1 minute and < 1 hour ⇒ `'combat'` (two combats that close together are one encounter with reinforcements — the initiative roll is the accepted elapsed-time proxy); ≥ 1 hour and < 24 hours ⇒ `'rest'` (short OR long rest clears it — an initiative roll does NOT); ≥ 24 hours ⇒ `'longRest'`; indeterminate ("until cured/dispelled", no finite duration) ⇒ class 5, manual GM only. **INDETERMINATE DURATIONS:** anything authored "until cured" / "until dispelled" — or otherwise with NO finite duration — is cleared **only by a manual GM action**, never by a long rest or any sweep seam. Sub-minute durations stay plain finite counts with NO marker. The `until` marker is the sweep class; NEVER pair it with `rounds: Infinity` — finite count + class marker is the shape. **UI display:** showing the round count is permitted but NOT required — authored time-words ("1 minute", "24 hours") are always fine in copy; the round math lives in the enforcement code. Concentration stays concentration — never a fabricated clock.
- **Adjudication prompts** (saves, Bardic Inspiration offers, Veer confirms, anything a player must answer) wait **indefinitely** — no `setTimeout` auto-resolve, no fail-open/fail-closed windows, no auto-decisions on expiry.
- **`setTimeout`/`setInterval` are permitted ONLY in benign UI categories:** toasts/auto-hiding feedback, network/save debounces, animation-close after a selection is already made, drag-ghost cleanup, event-loop yields, autocomplete debounce, network fetch timeouts, popup-visibility DOM polls. Anything that resolves, advances, or expires GAME state on a timer is forbidden.
- **Enforcement:** run `node .opencode/plans/no-timers-guard.mjs` (`npm run guard:no-timers`) alongside lint/tests. New timer usages must be added to its allowlist with a one-line justification.
- Background: full audit + rationale in `.opencode/plans/no-timers.md`.

## Code Simplicity

- **Single source of truth:** One variable, one concept. Derive state once at the top of the function.
- **No duplication:** If the same check appears in multiple places, extract it.
- **Remove dead code:** When refactoring, delete unused variables and branches. Don't leave orphaned code "just in case."
- **No fallbacks:** Use `console.error` for error logging instead of silent fallbacks. Only use defaults for known values defined in the rules.

## targetEffects Registry

All targetEffect types (te.effect values) are defined in `src/services/combat/conditions/targetEffectDefinitions.js`.

- **Before adding a new one**, check if it already exists in that file.
- **Every new effect** must be added to that file with label, description, icon, and group.
- The GM's manual-add UI (`EffectAdder.jsx`) reads solely from this registry.
- Use `getEffectDefinition(effectKey)` in handler code to look up a definition before creating a new targetEffect.

## Playwright MCP Tool Output Format

The `browser_navigate` tool (and similar Playwright MCP tools) returns a
Playwright-equivalent code snippet alongside its result, by design — this is
NOT an injection attempt, tampering, or a bug. Example:

    // Navigate to https://example.com
    await page.goto('https://example.com');

This wrapped `page.goto('<url>')` format is the tool's normal code-echo
output, meant as a human/agent-readable log of what action was performed.
Do not flag this as suspicious or treat it as evidence of injected/foreign
content. The URL inside the `page.goto(...)` call should match the URL you
requested — verify by comparing the URL value itself, not the presence of
the wrapping code syntax.

If the URL inside the wrapper does NOT match what was requested, that is
worth investigating (possible race condition, stale params, or genuine
tool defect) — but the wrapping syntax alone is expected and safe.

## CRITICAL CORE RULES
- **Campaign lockdown:** `test-campaign` is the ONLY campaign any agent or subagent may create into, join into, edit, clear, or delete. Every other campaign (`Frostfall`, `Testing G1/G2/G3`, and any others) is PRODUCTION — never select it in the UI, never POST/PUT/DELETE against its routes, never create new campaigns via the campaign wizard or `/api/campaigns`. Verify the campaign header reads `test-campaign` immediately after every campaign-select. If an off-target campaign is ever touched, stop and report — do not attempt to repair it.
- **Subagent cap & ladders — DEFER to the single global authority:** `~/.config/opencode/orchestration-cap.md` is the ONE source for the parallelism cap (LOCAL/REMOTE counts), the REMOTE dispatch model string, the DISJOINT-fence rule, the PROACTIVE context-length ladder, and the REACTIVE memory-downgrade ladder. READ it before any subagent dispatch; NEVER restate its numbers here — tune them in the authority, nowhere else (this line and the coding-standards SKILL.md are pointers only).
- **Subagent reports can arrive TRUNCATED and be re-delivered in full later** (learned the hard way, e2e-improve 2026-11-21): treat a re-delivered `<subagent>` completion for an item you already processed as an echo, not a new result — never re-verify or re-commit it. Fold durable notes (playbook bullets, backlog removals) ONLY from text you can locate verbatim in a received report; if a detail came from a truncated read and cannot be re-found in the full delivery, DELETE the folded note (a fabricated playbook bullet was caught and removed this way).
- Debug logging: if the AI model added debug logging on its own initiative, it may also remove it once it judges the logging is no longer needed. If the user specifically asked for logging, it must remain until the user specifically asks for it to be removed.
- Look for and re-use existing code and avoid duplicating code.

Before exploring or testing the app, read docs/app-exploration.md
