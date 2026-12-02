# Bug: CampaignBuilder Approve-all — a kind's deferred-failure banner is silently erased by a sibling kind's in-flight reload (multi-kind concat never survives)

## Summary
The header `Approve all (n)` fires one `approveAll(kind, rows)` per kind concurrently. When TWO kinds have failing rows, only the LAST-completing kind's `N of M <kind> rows failed — they were NOT saved: …` sentence survives in the `.campaign-builder-error` banner; the first-completing kind's sentence is wiped mid-gesture by a plain `reload()` running inside the sibling kind's still-in-flight `runAction` step. The accumulate branch (`setError(prev => prev ? prev + ' ' + batch : batch)`, CampaignBuilder.jsx:217) can therefore NEVER land live across kinds — the exact overwrite it was written to prevent still happens, just via `reload()`'s `setError(null)` instead of a direct set.

## Steps to reproduce
1. In `test-campaign`, stage three malformed AI drafts via REST (cold API calls; rows carry `draft:true`):
   - `POST /api/campaigns/test-campaign/npcs` whole-array append of
     `{name:"QAU Broken Drummer", draft:true, actions:[{name:"Drum Beat"}]}` (action missing `description`) and
     `{name:"npc", draft:true, actions:[]}` (kind-word name → name-law refusal).
   - `PUT /api/campaigns/test-campaign/settlements/QAU%20Hollow` with unwrapped body `{name:"QAU Hollow", draft:true, size:"village", rumors:[{text:"an object rumor"}], …}` (object rumor → belt refusal).
2. Open the Drafts view — header shows `Approve all (3)`, sections Settlements (1) + NPCs (2).
3. Click `Approve all (3)`.
4. Read the `.campaign-builder-error` banner after both refusals settle (console shows `[CampaignBuilder] settlements action failed:` AND `[CampaignBuilder] npcs action failed:` lines — both refusals genuinely fired).
5. GET `/api/campaigns/test-campaign/settlements` — `QAU Hollow` is still `draft:true` (it was NOT saved).

## Expected behavior
Per the accumulate comment (CampaignBuilder.jsx:213-215, "the header 'Approve all (n)' fires one approveAll per kind concurrently — later kinds must not overwrite an earlier kind's failures"), the final banner must contain BOTH sentences concatenated: `1 of 1 settlements rows failed — …` + `2 of 2 npcs rows failed — …`. This is the run-T Blocked-ledger "multi-kind accumulation CONCAT branch" depth seed.

## Actual behavior
The final banner contains ONLY the npcs sentence (the kind that finished last, having two sequential rows). The settlements sentence is set briefly, then erased. Witnessed twice (identical outcome both clicks):
- Console proves the settlement refusal fired: `[CampaignBuilder] settlements action failed: Error: Not approved — rumors entry 1 of settlement draft “QAU Hollow” is not plain text…`
- Disk proves the row stayed pending (`draft:true`), and the pending header count stays `Approve all (3)` — data-side honesty is intact.
- The surviving banner is actively misleading: it names only the npc rows as "NOT saved", implying the settlement row WAS approved.
- Zero `ai_draft_approved/rejected` audit rows land (correct), so there is no other feedback channel.

## Likely location
Confident (read the code): `src/components/campaign-builder/CampaignBuilder.jsx` —
- `reload()` (line ~156) clears the banner: `if (options?.keepError !== true) setError(null);`
- `runAction()` calls plain `await reload()` on BOTH the success (line ~181) and deferred-failure (line ~192) paths.
Interleaving: kind S fails → its post-loop `setError` lands batch S → kind N's still-looping step's catch (or a later step's success) calls plain `reload()` → `setError(null)` erases batch S → kind N's post-loop accumulate sees `prev = null` and sets its batch alone. The functional-set accumulation only guards direct set-vs-set races, not reload-clears.

## Suggested fix
While a gesture is in flight, deferred steps must not clobber sibling banners: in `runAction`, when `options?.deferError === true`, call `await reload({ keepError: true })` on both the success and failure paths (the gesture-boundary `setError(null)` at the top of `approveAll` stays the only clear; SSE reloads already use `keepError`). Alternative: hoist the per-kind reload out of the loop (reload once after each kind's loop with `keepError`, and converge the two kinds' post-loops through one shared accumulate). Add a regression test mirroring `CampaignBuilder.approve-all-batch-errors.test.jsx` with TWO failing kinds asserting the concatenated banner survives.

## Severity
Minor UX issue / honest-feedback defect — no data corruption (refused rows stay pending, zero writes, audit law holds), but a shipped UI control misreports its own outcome: one refused kind goes completely invisible and the banner implies it was saved. It is a regression of the exact "mid-loop failures go invisible" family backlog 2026-11-01 AU closed for the single-kind case.

## Repro extras (quote-family verification observed in passing — PASS)
The `2b555efc4` curly-quote consistency is live-correct on both new faces: banner wrapper `“QAU Broken Drummer”:`, belt root `npc draft “QAU Broken Drummer” is missing "description"` and name-law copy `name “npc” is a kind word` — entity names curly, field keys straight, one convention per line.

## Resolution (fix-verified live 2026-12-02)

**Root cause — as diagnosed in the bug file (confirmed against the code):** `runAction` in
`src/components/campaign-builder/CampaignBuilder.jsx` called a plain `await reload()` on BOTH
the success and the deferred-failure path. `reload()` opens with `setError(null)` when called
without `keepError`, so while the header gesture's per-kind batches ran concurrently, the
still-looping kind's reload erased the finishing kind's already-landed batch sentence — the
accumulate branch (`setError(prev => prev ? prev + ' ' + batch : batch)`) could never concat
across kinds.

**Fix (minimal, as suggested):** a deferred batch step (`options.deferError === true`) now
calls `await reload({ keepError: true })` on both the success and the failure paths
(`reloadOptions` const in `runAction`). The gesture-boundary `setError(null)` at the top of
`approveAll` stays the only clear for batch steps; non-deferred single-row calls are byte-
unchanged (plain reload still clears, keeping the e1f282a42 error-after-reload contract and the
AT SSE-persistence contract). Reuses the existing `keepError` option — no new abstractions.
Same component serves both rulesets (no dual-ruleset sibling to mirror).

**Files changed:**
- `src/components/campaign-builder/CampaignBuilder.jsx` — `runAction` keepError reload for
  deferred steps + comment update.
- `src/components/campaign-builder/CampaignBuilder.approve-all-cross-kind-batch.test.jsx` — NEW
  regression test (2 tests): (1) two failing kinds with the sibling loop parked mid-flight via a
  gate promise — asserts the final banner contains BOTH sentences concatenated, settlements
  first; fails pre-fix exactly as the live bug looked (`Received: "2 of 2 npcs rows failed…"`
  without the settlements half — pre-fix probe confirmed); (2) the healthy-row-across-failing-
  sibling success-path face named in "Blocked" (a sibling kind's post-success reload must not
  erase the other kind's failure batch).

**Live verification (test-campaign, `npm run dev:locked`):** re-ran the original repro exactly
(REST-staged the same three malformed `QAU …` drafts, Drafts view, `Approve all (3)`). PRE-fix
the final banner carried ONLY the npcs sentence (bug reproduced, console showed both owned
refusal lines, all rows stayed `draft:true`, zero audit). POST-fix, replayed twice: the final
banner contains BOTH sentences in completion order — `1 of 1 settlements rows failed — they were
NOT saved: “QAU Hollow”: … 2 of 2 npcs rows failed — they were NOT saved: “QAU Broken
Drummer”: …; “npc”: …`. Disk honesty unchanged (rows stay `draft:true`, zero `ai_draft_*` audit
rows). Adjacent-flow sanity: per-kind `Approve all settlements` banner lands alone; single-row
(non-deferred) approve still REPLACES the banner; user Refresh clears it; a healthy staged draft
(`QAU Sound Cooper`) approves cleanly via the row button — no banner, row promoted draft-flag-
stripped, exactly one `ai_draft_approved` audit row.

**Test/lint:** `npx vitest run src/components/campaign-builder/` → 15 files / 83 tests passed
(includes the pre-existing approve-all-batch-errors, error-persistence, action-error-reload and
sse-sync banner-contract suites). `npm run lint` → clean (zero warnings). `no-timers-guard` OK.

**Cleanup:** all staged `QAU …` rows deleted; Admin clear-change-data + clear-log POSTed from a
closed tab — log `[]`, change-data `{}`, store files absent; all six entity pins byte-exact
start≡exit (npcs `01bf0296…`, settlements `ac5681f4…`, factions `9ba33154…`, sessions
`d7517139…`, encounters `dce8d33a…`, quests `945c0ef6…`); dev pair killed, ports dark; console
showed only the owned `[CampaignBuilder] … action failed` refusal family.
