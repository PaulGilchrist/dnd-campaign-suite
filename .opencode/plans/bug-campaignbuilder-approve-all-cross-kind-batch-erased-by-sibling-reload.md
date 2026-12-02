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
