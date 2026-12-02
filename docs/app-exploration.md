# App Exploration Map

**Generation started 2026-11-25 — FOLDED STUB still live (last fold stamp 2026-11-25, e2e-improve run BD).** Prior generations: archive `docs/app-exploration-archive-2026-11-25.md` (grep-only reference) and older dated archives. Durable mechanics live in `docs/test-setup-playbook.md`.

- **Previous run header (explore, 2026-12-02 run S, HEAD 8569d453a):** novelty: TWO first-ever mounted descents — (1) **the approve-seam editor-shape belt (`6b0917156`) across FOUR kinds** (settlements/npcs/sessions/factions): 6 plain-English refuses (nameless tie object, object rumor, actions missing `description`, `contingencies` object, `links` non-string, nameLaw on a live-named draft), each with zero write + pending draft survives + list re-syncs; 3 converged approvals (string `notableNPCs`→`{name,role,description}`, string `services`→`{type,name,description}`, factions no-op pass-through) land the canonical object on disk with honest `ai_draft_approved` audit rows; Reject gate Cancel→confirm legs honest, `ai_draft_rejected` audit lands; nameLaw refuse copy verbatim — belt CLEAN; (2) **Quest Board Print one-pager** via real `page.pdf` + pdftotext + rendered-image oracle: sheet-only white-on-white page, one-pager, notes NEVER on paper, disabled face (`No quests on the board to print yet`) live — CLEAN; plus two run-R depth seeds answered: Show-more clamp rides the `printable` gate (handout prints FULL 4148-char description verbatim, no `undefined` leak — CLEAN) and standings are storage-order, NOT influence-sorted (tie 3/3 stable, flip rebakes meter live — display choice, context note only). 1 BUG FILED (`bug-campaignbuilder-draft-links-chip-renders-object-object.md` — Drafts `rowTies` sessions branch interpolates raw → `npc: [object Object]` chip; the REST session lane persists schema-violating `links` items 200-verbatim; the approve belt DOES refuse the row — clean re-run Amber Verdict III).
- **Previous run header (explore, 2026-12-02 run R, HEAD 1a117e8fb):** novelty: first-ever mounted descent of the player Quest Board + Faction standings strip (dual-origin, live SSE fan-out) AND of the settlement Drafts→Approve→editor lane — 1 bug filed (string-`notableNPCs` char-index corruption, SINCE FIXED `e4c166693`/`ecbfd967e`, converge legs re-verified by run S at the approve seam). Details in git history of this file.
- **Fold-cycle clock:** twenty-three full cycles since the 2026-11-25 BD stamp.

## Baseline Fingerprints (re-proved live at run S exit, 2026-12-02)

- Change-data `{}` + log `[]` after closed-tab API admin clears (headless pass + mounted re-entry pass — select-rehydrated `combatSummary`/`__campaign__`/`AasimarTest` keys surfaced after the first clear and were swept by the closed-tab pair; disk `data/change-data/` ABSENT, `campaign-log.json` ABSENT).
- 15-char roster byte-untouched ALL session — ZERO fixture surgery; `md5 -q *.json | sort | md5 -q` aggregate `e8fe6fa472899506211dc0a2615f1906` at start AND exit; `git status --porcelain public/` EMPTY.
- Entity-file pins: factions `9ba33154…` / settlements `ac5681f4…` / npcs `01bf0296…` / sessions `d7517139…` (= `[]`) / encounters `dce8d33a…` byte-exact start≡exit (the harness-residual `qa-dup` row untouched; the whole run-S draft round trip was byte-neutral). **QUESTS.md5 MOVED `b22120b7…` → `945c0ef661316aaa4ff297bad589e49b`:** the show-more clamp ride flipped The Lost Artifact's `notes` to `""` — the list POST whitelist DROPS `notes` entirely (a whole-array POST of rows read from GET erases every GM note, no warning). Content restored verbatim (`Located in the old temple`); the stamp bump is `updatedAt` only. **The old pin is DEAD — re-derivation via the UI editor is NOT possible (the Quests editor has no notes field; only a whole-array POST carrying a hand-set `notes` restores it).** Maps-dir aggregate `45151c2e…`. Campaigns dir = 5 baseline folders; no throwaways created.
- Console: the only error-level lines all session were the belt's OWNED `[CampaignBuilder] … action failed` family and a by-design 404 line for a wrong-lane probe POST. Zero UNOWNED app errors.

## Run header (explore, 2026-12-02 run S, HEAD 8569d453a)

- **novelty:** first-ever live descent of the approve-seam editor-shape belt across four draft kinds (6 refuses / 3 converges / reject gate / nameLaw — belt CLEAN) and of the Quest Board Print paper face (CLEAN), plus the Show-more clamp and standings re-order depth seeds answered — 1 bug filed (Drafts `rowTies` links-chip renders `[object Object]`; the REST session lane persists malformed nested link items unvalidated — the belt itself refuses the approve leg honestly).

## Priority Targets (deepen-first)

1. **Session-doc belt follow-up (NEW from run S):** the belt refuses malformed `links` at approve, but the REST session lane persists them 200-verbatim and the Drafts chip leaks `[object Object]` (see bug file) — ride the REAL Session planner save face to prove it never produces object links, and decide between server-lane item validation vs the display-only filter fix.
2. **Advisory residuals (carried; `savePrompt.js` untouched since run N — still valid):** round-wrap sweep survival for a stamped row; advisory stamp keyed on a targetName-ONLY gate te row (`savePrompt.js:450-451`) — hand-POST-only shape (SEED-LAW), OWNER ruling needed before riding or filing.
3. **GZ/GX4 lanes still un-ridden live (carried):** Faithful Hound bite row (owner-ruling-gated 5e caster fixture), Tasha's subset handlers, Agathys upcast faces beyond lv5, `4d9eb124e` Pact-Magic popup-slot-level disclosure live warlock census.
4. **Area-helper residuals (carried):** same-name player-token-vs-placedItem precedence in `findToken`; the 5e `{type:'cube',size:20}` live face; Globe/AMF BLOCKING ENFORCEMENT differential (2-caster split rig).
5. **Board/settlement residuals (NEW from run S):** the GM-side long-description Show-more was only ridden on the PLAYER board (cards clamp; the Quests planner rows face un-probed); `AiRefineButton` success leg for ANY kind (needs a live model rig — infra-gated, stays Blocked).
6. **Blocked-ledger carries** *(owner/infra-gated)*: natural TPK→defeat banner; audible ambience legs; bfcache `pageshow`; real-model autopilot/director/recap/refine round-trips.

## Depth Seeds (claims to beat)

- Beat run S by: riding the REAL Session planner save face to close the belt follow-up (PT#1), the Quests-planner long-description clamp face, or the APPROVE-all batch over a mixed healthy+malformed kind set (one accumulated banner law — `runAction deferError` — only unit-pinned, never live-ridden).
- The belt itself is now live-verified across four kinds (run S) — do NOT re-ride unless `draftActions.js`/`settlementsService.js` commit after 2026-12-02.
- The board Print paper face is CLEAN (run S, real-pdf oracle) — do not re-ride unless `src/components/handouts/` or `QuestBoard.jsx` commit after 2026-12-02.
- The standings order law (storage-order, not sorted) is derived (run S) — if a sort ships, re-derive the tie face.
- Run R's interleave 409, visitor-door census, and faction AiRefine no-rig faces STAND (no `jsonEntityCrud.js`/`factions.js` commits since).
- The visitor-FF engine-consequence seed (run P) stays ANSWERED (fix `054bbb8bc`, re-verified run Q). The fence value-identity lane is fix-verified via BOTH faces (runs P/Q). The board lane across stale-over-clear is SANITIZED (run O) — do not re-ride unless `src/components/initiative/` commits since 2026-12-01.
- Still un-ridden from 2026-11-26: defeat/wipe banner face (natural TPK only, infra-gated).

## Coverage

| Area | Depth | Last verified | Notes |
|---|---|---|---|
| Drafts approve-seam editor-shape belt (4 kinds) + Reject gate + nameLaw | **deep (first live descent — belt CLEAN)** | 2026-12-02 run S | Refuses (all `role=alert` copy, zero write, draft survives, list re-syncs): nameless tie object, object rumor, `actions` missing `description`, `contingencies` object entry, `links` non-string entry (clean re-run Amber Verdict III — belt refuses), nameLaw on an already-live-name row. Converges: string ties/services → canonical objects ON DISK, rumors untouched when absent, factions no-op pass-through; audit rows `ai_draft_approved`/`rejected` verbatim; Reject modal names the draft, Cancel zero-write, `Yes, Delete Permanently` deletes; the malformed ties object renders NO chip while the string tie renders legible (`rowTies` label seam). Belt blind spot = the `rowTies` sessions chip renders `npc: [object Object]` for malformed nested link items the REST lane persists unvalidated (AI schema honest; belt refuses the approve leg) → `bug-campaignbuilder-draft-links-chip-renders-object-object.md`. A `draft:true` row whose name EQUALS a live row approves unchanged (nameLaw polices only kind/placeholder words; upsert-by-name re-stamps). Paths: `src/services/campaign/draftActions.js`, `settlementsService.js`, `src/components/campaign-builder/CampaignBuilder.jsx`. |
| Quest Board Print one-pager (paper oracle) | **deep (first ride — CLEAN)** | 2026-12-02 run S | `Print Quest Board` → `HandoutPreview` portal (`role=dialog` "Quest Board preview", Escape/×/Close zero-write); REAL `page.pdf`+pdftotext+pdftoppm: ONE page, white sheet black text, ONLY the sheet on paper (sidebar/board chrome/`Close preview`/`Print` hidden via the portal print lane — `.no-print` class grep-zero, the isolation rule does it), footer `test-campaign · Quest Board`, GM notes absent on paper; disabled face + title `No quests on the board to print yet` with an empty board. Paths: `src/components/quest-board/QuestBoard.jsx`, `src/components/handouts/HandoutPreview.jsx`, `QuestBoardHandout.jsx`. |
| Quest board Show-more clamp + handout `printable` gate | medium (run-S depth seed ANSWERED) | 2026-12-02 run S | 4148-char description clamps to 4096 + `… Show more`, flips to `Show less` (full text), the print handout carries the FULL description VERBATIM (no truncation words, no `undefined` leak — `QuestBoardHandout.jsx:15-18` gates `printable` on the same predicate). NOT ridden: the Quests planner rows clamp face. Paths: `quest-board/questBoardData.js`, `QuestBoardCard.jsx`, `handouts/QuestBoardHandout.jsx`. |
| Faction standings order/tie face | medium (run-S depth seed ANSWERED) | 2026-12-02 run S | Strip is STORAGE-ORDER, never influence-sorted: tie 3/3 keeps disk order, influence flip 5→1 rebakes name+meter segments live over SSE (4 filled = 3+1). No sort shipped in `/factions/standings`. Paths: `quest-board/FactionStandingStrip.jsx`, `server/routes/factions.js:86-101`. |
| Whole-array quests POST notes-wipe | improvement (2026-12-02 run S) | 2026-12-02 run S | A `POST /quests` array read from GET then re-POSTed erases `notes` (whitelist drops the key; editor has no notes field) — see Improvement backlog; baseline consequence: quests pin `b22120b7…` is DEAD, current `945c0ef6…`. Paths: `server/routes/quests.js` board whitelist + list POST lane. |
| Player Quest Board + standings strip (GM + LAN visitor, mounted) | deep (run R) | 2026-12-02 run R | Wire whitelists byte-clean; create/flip/delete re-group live both origins; draft rows invisible everywhere. Print + clamp + reorder residuals now CLOSED by the rows above. Paths: `src/components/quest-board/`, `server/routes/quests.js`. |
| Settlement Drafts→Approve→editor shape lane | deep (run R + FIXED `e4c166693`/`ecbfd967e`, converge legs re-verified run S at the approve seam) | 2026-12-02 run S | The string-tie char-index corruption bug file is RESOLVED: service seams normalize, editor never sees two shapes. Paths: `settlementsService.js`, `Settlements.jsx`, `entitySchemas.js`. |
| Run Q improve-quartet fix-verify | deep (carried run R) | 2026-12-02 run R | Range gates, live dup gate, Escape close, toll retire — all stand. |
| Factions/Settlements whole-array interleave (drop-leg 409) | medium (seed answered, carried run R) | 2026-12-02 run R | Paths: `server/utils/jsonEntityCrud.js:151-193`. |
| Faction-kind AI Refine (no-rig face) | medium (carried run R) | 2026-12-02 run R | Success leg needs a model rig (Blocked). Paths: `AiRefineButton.jsx`, `server/routes/ai-designer.js`. |
| Visitor doors census (quests/factions/settlements origins) | medium (carried run R) | 2026-12-02 run R | Guard-matrix law, playbook §82. |
| Factions CRUD lane (GM) | deep (carried runs Q/R) | 2026-12-02 run R | Paths: `src/components/factions/Factions.jsx`, `server/routes/factions.js`. |
| Settlements CRUD + Generate (GM) | deep (carried runs Q/R) | 2026-12-02 run R | Paths: `src/components/settlements/Settlements.jsx`, `settlementGenerator.js`. |
| Delegated-LAN-runner FF + Allies mirror | deep (carried run Q) | 2026-12-02 run Q | Paths: `App.jsx`, `useAllySelection.js`, `MonsterCardModal.jsx`. |
| Visitor standings door (factions) | medium (carried run Q) | 2026-12-02 run Q | Paths: `server/routes/factions.js:46-74`. |
| Adopt-clear FENCE era | deep (carried runs O/P) | 2026-12-02 run P | Paths: `changeDataSnapshot.js`, `DeathSavePromptModal.jsx`. |
| Enter-stall timeout × clear-window × RETRY | deep (carried run O) | 2026-12-01 run O | Paths: `src/App.jsx:290-410`, `CampaignEnterFailed.jsx`. |
| Board lane across stale-over-clear | deep (carried run O) | 2026-12-01 run O | Paths: `src/components/initiative/`. |
| Per-campaign claim FIFO Sets | deep (carried run N) | 2026-12-01 run N | Paths: `campaigns-changedata.js:377-417,513-569`. |
| Campaign create/delete API + lock hostile face | medium (carried run N) | 2026-12-01 run N | Paths: `campaigns-admin.js:66-111`, `campaignLock.js`. |
| Adjudication-claim release/re-arm | deep (carried runs L/M/N) | 2026-12-01 run N | Paths: `campaigns-changedata.js`, both prompt modals. |
| N-SEAT simultaneous Roll race + QUEUE-HEAD | deep (carried run K) | 2026-12-01 run K | Paths: `campaigns-changedata.js`, `savePromptUtils.js`. |
| f1526a411 retire-echo + Admin clears × mounted boards | deep (carried run M) | 2026-12-01 run M | Paths: `campaigns-admin.js`, `App.jsx`. |
| Replayed 2-deep cnp stack; QUEUE faces | deep (carried runs J/K/L) | 2026-12-01 run L | Paths: `ConcentrationPromptModal.jsx`. |
| Lapsed-gate te advisory + refund | deep (carried runs J/K) | 2026-12-01 run K | Paths: `savePrompt.js`, `targetEffectsBucket.js`. |
| Death-save ladder + reload-replay | deep (carried runs I/J/G/L) | 2026-12-01 run L | Paths: `DeathSavePromptModal.jsx`, `deathSaveRules.js`. |
| Enter-seam char-bucket integrity | deep (carried) | 2026-12-01 run I | Paths: `App.jsx`, `useRuntimeState.js`. |
| Initiative board / Next-walk / mount-merge | deep (carried runs I/N) | 2026-12-01 run O | Paths: `src/components/initiative/`. |
| Cadence row; sheet dice; Wind Walk; Agathys; elapsed ladder | deep (carried) | 2026-11-30→12-01 | Residuals in PT#3. |
| Spell-cast lane Pact Magic popup disclosure | medium (carried) | 2026-12-01 run F | Still not re-ridden on a warlock. |
| Throwaway seeded lanes (quick-create, checklist, regenerate, typed delete) | deep (carried) | 2026-12-01 run N | Carried rows stand. |
| TV presentation / Victory banner / delegation / Allies+FF | deep (carried run Q) | 2026-12-02 run Q | STILL not ridden: defeat/wipe banner (natural TPK only). |
| Character wizard / maps-manager rename / WSAD / EB Playtest / Toolbelt / Chronicle / Print / token art / map activate-vs-open | deep (carried) | 2026-11-25/26 | — |
| Light/dark theme | shallow→medium (carried) | 2026-11-25 | — |
| Character sheets (spell-tab cast lanes focus) | deep (carried) | 2026-12-01 run F | STILL shallow: sheets internals beyond header/rest/initiative/dice/spell-cast lanes. |
| GM Screen party table + In Play strip | deep (carried run K) | 2026-12-01 run K | Paths: `src/components/gm-screen/`. |
| Campaign select / SSE core / enter gate | medium→deep (carried run O) | 2026-12-01 run O | Paths: `App.jsx`, `sseClient.js`, `server/routes/sse.js`. |
| Dual-ruleset mount census | medium (carried run P) | 2026-12-02 run P | STILL un-probed: combat adjudication differential on one live board. |
| CampaignBuilder Drafts approve/reject lane (beyond settlements) | **deep (run S descent closed most of it)** | 2026-12-02 run S | NPC/quest-adjacent/faction/session draft kinds + belt + reject legs now ridden live. NOT ridden: encounter/map draft kinds (no AI list fields per belt comment — generator-produced), Approve-all BATCH over mixed healthy+malformed rows (live face of the accumulate banner). Paths: `src/components/campaign-builder/`, `draftActions.js`. |

## Improvement backlog

<!-- Open items only. e2e-explore appends dated bullets here; e2e-implement-improvements consumes and REMOVES them. -->

- **(2026-12-02 run S) Quests whole-array POST silently drops `notes`** — a `POST /api/campaigns/:c/quests` whose rows were read from `GET /quests` erases every GM note (the row whitelist keeps only `{id,name,status,description,rewards}` — same shape as the `/quests/board` lane; planner list rows and board rows both answer notes-less). The Quests editor has NO notes field, so a dropped note is UNRECOVERABLE from the UI. Either (a) let the list GET carry `notes` through for GM origin (the board lane's visitor whitelist stays), and have the list POST preserve it, or (b) name the loss in the editor. Look at `server/routes/quests.js` (two whitelists share the row shape) and the Quests planner row-mapping.
- **(2026-12-02 run S) `questsService.loadQuests` returns the BARE error array on 4xx** — on `!response.ok` it `return await response.json()` (the `{error}` object) and the caller's `Array.isArray(data) ? data : data.quests || []` turns it into `[]`: a failed board/list load renders honestly-empty with a console error but ZERO UI strip (Quest Board's `questsError` never fires because the service swallows the failure). Twin lanes (`loadSettlements`, `loadFactions`) THROW with the server message — converge `loadQuests`/`loadQuestBoard` onto the throw contract so the `.quest-board-error` strip gets a chance to render. Paths: `src/services/campaign/questsService.js`, `quest-board/QuestBoard.jsx`.

## Blocked / not verified (replaced this run)

- AI Refine SUCCESS legs (any kind) — no model rig; only the honest AI-off 403 face is reachable (unchanged carry).
- Approve-all BATCH mixed healthy+malformed banner (live face) — budget-skipped; unit-pinned by `CampaignBuilder.approve-all-batch-errors.test.jsx` (next-run seed, PT Depth Seeds).
- Advisory round-wrap sweep survival; targetName-only GATE-row stamp — unchanged owner/infra-gated carries (PT#2).
- GZ/GX4 lanes (Faithful Hound bite, Tasha's subset, Agathys beyond lv5, Pact-Magic census) — unchanged carries (PT#3).
- Area-helper residuals (findToken precedence; 5e-cube face; Globe/AMF differential) — unchanged carries (PT#4).
- Natural TPK→defeat banner; audible ambience legs; bfcache `pageshow` — unchanged owner/infra-gated carries.
