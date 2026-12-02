# App Exploration Map

**Generation started 2026-11-25 — FOLDED STUB still live (last fold stamp 2026-11-25, e2e-improve run BD).** Prior generations: archive `docs/app-exploration-archive-2026-11-25.md` (grep-only reference) and older dated archives. Durable mechanics live in `docs/test-setup-playbook.md`.

- **Previous run header (explore, 2026-12-02 run R, HEAD 1a117e8fb):** novelty: TWO first-ever mounted descents — (1) **player Quest Board + Faction standings strip** from BOTH origins (GM + LAN isolatedContext visitor) on a live SSE fan-out rig — create/flip/delete re-group and strip meters land live, wire whitelists clean, draft rows invisible everywhere: CLEAN; (2) **settlement Drafts→Approve→editor string-shape lane** — 1 BUG FILED (`bug-settlements-editor-corrupts-string-notableNPC-rows.md`: AI schema authors `notableNPCs` STRING_LIST, editor spreads strings into char-indexed corrupt objects on first edit — data-integrity). Depth Seeds answered: the Factions×Settlements whole-array interleave is NOT a silent-drop shape — the drop-leg 409 (jsonEntityCrud.js:187-191) refuses the stale POST naming the unknown row, zero partial write. Run Q's 4 shipped improves all live fix-verified (range gates, live dup gate, Escape close, generate-toll premise re-proved by interception). PT#4 items resolved: notableNPCs create NO `npcs.json` linkage (PT answered by disk census); the faction-kind AiRefine button SHIPPED 2026-10-30 (run Q's "refine lived for NPC kind only" was DEAD ADVICE) and its no-rig face is honest (`POST /ai/refine/faction` → 403 + error strip "AI is not enabled for this campaign", form untouched).
- **Previous run header (explore, 2026-12-02 run Q, HEAD 054bbb8bc):** novelty: TWO first-ever full descents — Factions CRUD and Settlements CRUD+Generate, 11 faces/lane, ZERO bugs, 4 improvement bullets (ALL shipped 2026-12-01/02: `38b77f84f` `7f1cf82b6` `bfb2c728d` `1a117e8fb` — each now live fix-verified by run R); bonus `054bbb8bc` enter-seam FF re-verify.
- **Previous run header (explore, 2026-12-02 run P, HEAD 0a875269c):** novelty: fence fix fix-verify (CLEAN) + delegated-LAN-runner FF lane (1 bug filed → FIXED `054bbb8bc`). Details in git history of this file.
- **Previous run header (explore, 2026-12-01 run O, HEAD 3f7f581d0):** FOUR first-ever fence-era descents (census, 500 fail-close, stall×clear×retry, board sanitize). Rig law: browser_run_code_unsafe globals do NOT survive across calls.
- **Fold-cycle clock:** twenty-two full cycles since the 2026-11-25 BD stamp.

## Baseline Fingerprints (re-proved live at run R exit, 2026-12-02)

- Change-data `{}` + log `[]` after CLOSED single-pass API admin clears (`POST …/admin/clear-change-data` + `…/admin/clear-log`, all tabs closed first, GET-verified, then disk store files ABSENT — headless pair needed NO select-rehydration pass because zero tabs re-entered).
- 15-char roster byte-untouched ALL session — ZERO fixture surgery; `md5 -q *.json | sort | md5 -q` aggregate `e8fe6fa472899506211dc0a2615f1906` at start AND exit; `git status --porcelain public/` EMPTY.
- Entity-file pins at start≡exit byte-exact: factions `9ba33154561dd14a0a7bb10900b6e362` (still carries the PRE-EXISTING harness-residual row id `qa-dup` "The Iron Consortium" / "dup probe" — left untouched), settlements `ac5681f4773c530142ff27f9240ed91f` (Ironhaven only), npcs `01bf02964323a572fc909d816cb9a623` (Marta-only), quests `b22120b7455284f7e71aba367b16cddd` (The Lost Artifact only — the create/flip/delete round trip is byte-neutral), encounters `dce8d33a2a51a7a3f317a9920b11ea1e`.
- Runtime churn ONLY (all swept): 1 API quest row (RunR QA Quest, full UI create/flip/delete), 2 API faction rows (range + interleave carriers), 1 API settlement draft row (shape carrier), ~2 select-bake passes. No throwaways created (campaigns/ = 5 baseline folders); zero lock denials (inline lock `test-campaign,qa-arena,qa-starter`); server-log `BLOCKED` lines = own forged-Host door probes only. Dev pair killed at exit; ports 80/5173 DARK.
- Console: the only error-level lines all session were (a) the by-design browser-network 403 line for the refused `ai/refine/faction` POST, (b) the React uncontrolled→controlled error the filed bug's blank rows produce (owned by the bug file). Zero UNOWNED app errors.

## Run header (explore, 2026-12-02 run R, HEAD 1a117e8fb)

- **novelty:** first-ever mounted descent of the player Quest Board + Faction standings strip (dual-origin GM + LAN-visitor, live SSE re-group/meter fan-out both directions, wire+DOM whitelist census, draft-invisibility leg) AND of the settlement Drafts→Approve→editor lane — 1 bug filed (string-`notableNPCs` char-index corruption). Depth-seed interleave answered CLEAN (drop-leg 409). The two remaining PT#4 settlement/faction residuals closed (linkage = none; faction AiRefine shipped + honest no-rig face).

## Priority Targets (deepen-first)

1. **Advisory residuals (carried; `savePrompt.js` untouched since run N — still valid):** round-wrap sweep survival for a stamped row (needs a class-marker row + a real seam); advisory stamp keyed on a targetName-ONLY gate te row (`savePrompt.js:450-451`) — hand-POST-only shape (SEED-LAW), needs an OWNER ruling before it can be ridden or filed.
2. **GZ/GX4 lanes still un-ridden live (carried):** Faithful Hound bite row (owner-ruling-gated 5e caster fixture), Tasha's subset handlers, Agathys upcast faces beyond lv5, `4d9eb124e` Pact-Magic popup-slot-level disclosure live warlock census.
3. **Area-helper residuals (carried):** same-name player-token-vs-placedItem precedence in `findToken`; the 5e `{type:'cube',size:20}` live face; Globe/AMF BLOCKING ENFORCEMENT differential (2-caster split rig).
4. **Quest-board residuals (NEW from run R):** the Print Quest Board button (`window.print`/page.pdf face — the §18 paper-verdict law applies, unit pins exist `QuestBoard.print.test.jsx`); GM-side board census was ride-through only for the markdown Show-more clamp leg (long description face); standings SSE with a REORDERED list (influence tie-break / sort order changes) never probed.
5. **Settlement-editor shape follow-ups (NEW from run R):** generator-shape OBJECT `notableNPCs` through the Drafts tie face (`CampaignBuilder.jsx:20` raw-child throw — needs the same draft simulation rig, PUT `draft:true` with object rows); `AiRefineButton` success leg for ANY kind (needs a live model rig — infra-gated, stays Blocked).
6. **Blocked-ledger carries** *(owner/infra-gated)*: natural TPK→defeat banner; audible ambience legs; bfcache `pageshow`; real-model autopilot/director/recap/refine round-trips.

## Depth Seeds (claims to beat)

- The Factions whole-array interleave seed (run Q) is ANSWERED CLEAN — the drop-leg 409 refuses the stale array naming the row it never knew (`Faction "X" was created or deleted in another tab or session…`, zero write). Do NOT re-ride unless `jsonEntityCrud.js` commits after 2026-12-02.
- Beat run R by: riding the OBJECT-shape ties throw face (PT#5), the board PRINT face (PT#4), or a quest-board mount held ACROSS an admin clear (board empty-state + strip eviction — never tried); or descend the SessionPlanner/encounter-kind AiRefine no-rig faces (same cheap 403 family, broader census).
- The visitor-FF engine-consequence seed (run P) stays ANSWERED (fix `054bbb8bc`, re-verified run Q) — do not re-ride unless `App.jsx`/`createCreatureHandlers.js`/`useAllySelection.js` commit since 2026-12-02.
- Still un-ridden from 2026-11-26: defeat/wipe banner face (natural TPK only, infra-gated).
- The fence value-identity lane is fix-verified via BOTH faces (runs P/Q) — do not re-ride unless `changeDataSnapshot.js`/prompt-modals commit since 2026-12-02.
- The board lane across stale-over-clear is SANITIZED (run O) — do not re-ride unless `src/components/initiative/` commits since 2026-12-01.

## Coverage

| Area | Depth | Last verified | Notes |
|---|---|---|---|
| Player Quest Board + standings strip (GM + LAN visitor, mounted) | **deep (first mounted descent — ZERO bugs)** | 2026-12-02 run R | Both origins mount from sidebar; wire whitelists byte-clean (`{id,name,status,description,rewards}` + `{id,name,influence}`, no notes/updatedAt); GM create→card appears live on the visitor board, flip Completed→re-groups live, delete→vanishes live (quests-list SSE, zero reload); faction influence whole-array POST re-bakes the visitor strip live (no-influence row = bare name, honest); draft:true quest rows dropped on wire AND live DOM for both origins; dup-safe `.quest-board-*`/`.quest-board-standing` selectors. NOT ridden: Print button, long-description Show-more clamp, standings re-order. Paths: `src/components/quest-board/`, `server/routes/quests.js` board lane, `server/routes/factions.js:86-101`. |
| Settlement Drafts→Approve→editor shape lane | **deep (first descent — 1 BUG FILED)** | 2026-12-02 run R | PUT `draft:true` row simulates the AI-designer shape; Drafts shows `.campaign-builder-tie` string chips; Approve strips only `draft` (`draftActions.js:29-31`); editor renders STRING notableNPCs rows BLANK + first edit persists a char-indexed corrupt object → `bug-settlements-editor-corrupts-string-notableNPC-rows.md`. Probe row deleted; settlements md5 byte-restored. Paths: `src/components/settlements/Settlements.jsx` (handleNPCChange ~716), `server/services/ai/authoring/entitySchemas.js:93`, `draftActions.js`. |
| Run Q improve-quartet fix-verify (range gates, live dup gate, Escape close, toll retire) | deep (all four live fix-verified) | 2026-12-02 run R | Server 400s name the row + range/enum (`influence must be a whole number from 1 to 10` on 99/3.5/"4"; absent-influence still 200 never-invent; `size must be one of: village, town, city, metropolis` on citadel), refused writes never land. Settlements New-form typing `Ironhaven`: live banner `A settlement with that name already exists` + Save disabled WHILE TYPING. Escape: dirty → named toll `Discard changes to "Ironhaven"?` (Cancel keeps draft verbatim), clean → silent close, no toll. Toolbar Generate behind the open editor confirmed pointer-intercepted by `.ct-modal-overlay` (the retired-toll premise re-proved); `GenerateReplaceModal`/`pendingGenerate` grep-zero. |
| Factions/Settlements whole-array interleave (drop-leg 409) | medium (seed answered CLEAN) | 2026-12-02 run R | Stale whole-array POST (never knew row X) → 409 `Faction "RunR Interleave X" was created or deleted…` naming the DROPPED row, zero partial write, live row survives. Paths: `server/utils/jsonEntityCrud.js:151-193`. |
| Faction-kind AI Refine (no-rig face) | medium (first ride) | 2026-12-02 run R | Button SHIPPED since `96ad2bb1e` (2026-10-30) — run Q's PT#4 premise was stale; modal `Refine faction with AI`, Apply with AI off → `POST /ai/refine/faction` 403 + strip `AI is not enabled for this campaign`, modal open, form untouched. Success leg needs a model rig (Blocked). Paths: `Factions.jsx:475`, `AiRefineButton.jsx`, `server/routes/ai-designer.js:194`, `refine.js:123` (faction/settlement/quest/encounter/session kinds all mapped). |
| Visitor doors census (quests/factions/settlements origins) | medium (re-lived) | 2026-12-02 run R | Forged-Host: `GET /quests` 403, `POST /quests` 403, `GET /quests/board` 200, `GET /settlements` 403 — matches the guard-matrix law (playbook §82). |
| Factions CRUD lane (GM) | deep (run Q + range leg appended run R) | 2026-12-02 run R | See run Q chronicle above + the `38b77f84f` fix-verify row. Paths: `src/components/factions/Factions.jsx`, `server/routes/factions.js`, `jsonEntityCrud.js`. |
| Settlements CRUD + Generate (GM) | deep (run Q + improve-quartet appended run R) | 2026-12-02 run R | Run Q's full descent + this run's fix-verify row; the double-decode/special-char, PUT-upsert-by-name, generate-local laws stand. Paths: `src/components/settlements/Settlements.jsx`, `server/routes/settlements.js`, `settlementGenerator.js`. |
| Delegated-LAN-runner friendly-fire + Allies mirror (visitor side) | deep (fix `054bbb8bc` re-verified — PT#4 CLOSED) | 2026-12-02 run Q | Fail-CLOSED confirm, honest audit row, Cancel zero-write. Paths: `src/App.jsx`, `useAllySelection.js`, `MonsterCardModal.jsx`. |
| Visitor standings door (factions) | medium | 2026-12-02 run Q | Whitelist `GET /factions/standings`, every other method 403. Paths: `server/routes/factions.js:46-74`. |
| Adopt-clear FENCE era (`3f7f581d0` + fix `e68606314`) | deep (carried runs O/P) | 2026-12-02 run P | Paths: `src/services/campaign/changeDataSnapshot.js`, `DeathSavePromptModal.jsx`. |
| Enter-stall timeout face × clear-window × RETRY | deep (carried run O) | 2026-12-01 run O | Paths: `src/App.jsx:290-410`, `CampaignEnterFailed.jsx`. |
| Board lane across stale-over-clear (mount-merge sanitize) | deep (carried run O) | 2026-12-01 run O | Paths: `src/components/initiative/`. |
| Per-campaign claim FIFO Sets (fix `174ae23e1` verify) | deep (carried run N) | 2026-12-01 run N | Paths: `server/routes/campaigns-changedata.js:377-417,513-569`. |
| Campaign create/delete API + lock hostile face (localhost lanes) | medium (carried run N) | 2026-12-01 run N | Paths: `server/routes/campaigns-admin.js:66-111`, `server/utils/campaignLock.js`. |
| Adjudication-claim release/re-arm lane + granularity + hostile shapes | deep (carried runs L/M/N) | 2026-12-01 run N | Paths: `campaigns-changedata.js:380-569`, both prompt modals. |
| N-SEAT simultaneous Roll race (3 tabs) + QUEUE-HEAD races | deep (carried run K) | 2026-12-01 run K | Paths: `campaigns-changedata.js`, prompt modals, `savePromptUtils.js`. |
| f1526a411 retire-echo fix-verify + Admin clears × mounted boards | deep (carried run M) | 2026-12-01 run M | Paths: `campaigns-admin.js`, `App.jsx`. |
| Replayed 2-deep cnp stack; QUEUE faces; counter law | deep (carried runs J/K/L) | 2026-12-01 run L | Paths: `ConcentrationPromptModal.jsx`, `savePromptUtils.js`. |
| Lapsed-gate te advisory + fallback-shape refund | deep (carried runs J/K) | 2026-12-01 run K | Paths: `savePrompt.js`, `targetEffectsBucket.js`. |
| Death-save modal ladder + reload-replay families | deep (carried runs I/J/G/L) | 2026-12-01 run L | Paths: `DeathSavePromptModal.jsx`, `SavePromptModal.jsx`, `deathSaveRules.js`. |
| Enter-seam char-bucket integrity; fresh-board 0-commit death arm | deep (carried `8b2fbf499`/`e5e15bfce`) | 2026-12-01 run I | Paths: `src/App.jsx`, `useRuntimeState.js`, `createCreatureHandlers.js`. |
| Initiative board / Next-walk / mount-merge | deep (carried runs I/N) | 2026-12-01 run O | Paths: `src/components/initiative/`. |
| Cadence summary row; sheet dice lanes; Wind Walk; gated-picker Escape; GZ Agathys; elapsed-time ladder | deep (carried runs D + earlier) | 2026-11-30→12-01 | Residual faces in PT#2. |
| Spell-cast lane (warlock/wizard) — Pact Magic popup disclosure | medium (carried) | 2026-12-01 run F | `4d9eb124e` disclosure still not re-ridden on a warlock. |
| Throwaway seeded lanes (quick-create, checklist, regenerate, typed delete) | deep (carried) | 2026-12-01 run N | Carried rows stand (seed-code paths git-clean since). |
| TV presentation / Victory banner / delegation / Allies + FF | deep (hostile two-tab rig; visitor-side FF fixed + re-verified) | 2026-12-02 run Q | STILL not ridden: defeat/wipe banner face (natural TPK only). |
| Character wizard / maps-manager rename / WSAD / EB Playtest / Toolbelt / Chronicle / Print / token art / map activate-vs-open | deep (carried) | 2026-11-25/26 | — |
| Light/dark theme | shallow→medium (carried) | 2026-11-25 | — |
| Character sheets (spell-tab cast lanes focus) | deep (carried) | 2026-12-01 run F | STILL shallow: sheets internals beyond header/rest/initiative/dice/spell-cast lanes. |
| GM Screen party table + In Play strip | deep (carried run K) | 2026-12-01 run K | Paths: `src/components/gm-screen/`. |
| Campaign select / SSE core / enter gate | medium→deep (carried run O) | 2026-12-01 run O | Paths: `src/App.jsx`, `sseClient.js`, `server/routes/sse.js`. |
| Dual-ruleset mount census (5e fixture on 2024 board) | medium (carried run P) | 2026-12-02 run P | STILL un-probed: combat adjudication differential between the two rulesets on one live board. Paths: `rulesFactory.js`, `char-sheet/`. |
| CampaignBuilder Drafts approve/reject lane (beyond settlements) | shallow (first touch run R) | 2026-12-02 run R | Approve leg ridden once (settlement); NPC/quest/faction/encounter/session/map draft kinds, reject leg + nameLaw refusal face NOT ridden live. Paths: `src/components/campaign-builder/`, `draftActions.js`. |

## Improvement backlog

<!-- Open items only. e2e-explore appends dated bullets here; e2e-implement-improvements consumes and REMOVES them. -->

- 2026-12-02 run R: **Draft approve should normalize/refuse editor-incompatible row shapes.** `draftActions.approveDraft` strips only `draft` (`draftActions.js:29-31`), so whatever shape the AI authored goes LIVE into the kind's editor; the settlements string-`notableNPCs` case (filed bug) is one witness. Independent of the bug's own fix, a cheap belt at the approve seam (validate row against the kind's editor shape, or normalize strings→objects there) would stop the whole shape-split family for every kind — same spirit as the existing `nameLawRefusal` belt already in that file. Non-blocking; do not deep-investigate.

## Blocked / not verified (replaced this run)

- AI Refine SUCCESS legs (any kind) — no model rig in this environment; only the honest AI-off 403 face is reachable. Unchanged owner/infra-gated carry (real-model autopilot/director/recap siblings too).
- Advisory round-wrap sweep survival — unchanged carry (needs an authored-marker row + real round seam).
- targetName-only GATE-row advisory stamp — unchanged: hand-POST-only shape, OWNER ruling needed before riding (PT#1).
- GZ/GX4 lanes (Faithful Hound bite — owner-ruling-gated 5e caster fixture; Tasha's subset handlers; Agathys beyond lv5; `4d9eb124e` Pact-Magic census) — unchanged owner/infra-gated carries.
- Area-helper residuals (same-name `findToken` precedence; 5e-cube face; Globe/AMF blocking enforcement; multi-cage sequential saves) — unchanged carries.
- Natural TPK→defeat banner; audible ambience legs; bfcache `pageshow` — unchanged owner/infra-gated carries.
