# bug-campaignbuilder-draft-links-chip-renders-object-object

## Summary

A session row whose `links.<key>` list holds a NON-string entry is persisted UNREFUSED by the REST CRUD lane (which shape-checks top-level fields only, never list-item types inside `links`), and the CampaignBuilder Drafts panel renders it as a story-ties chip literally reading `npc: [object Object]` — a client-side `[object Object]` leak in the GM's only review surface, the same class the 2026-12-02 shape-seam program (`rowTies` settlement branch name-filter, the approve belt) exists to kill. The approve seam itself DOES refuse the row (belt-legit), so the garbage never reaches disk LIVE — but the pending-draft chip face is broken, and a pre-belt legacy row (any draft staged before `6b0917156`) can already sit approved-with-garbage in stored data.

## Steps to reproduce

1. In `test-campaign` (GM/localhost), stage a session draft with a malformed link entry via REST:
   `PUT /api/campaigns/test-campaign/sessions/The%20Amber%20Verdict%20III` with body
   `{"name":"Amber Verdict III","summary":"clean approve-leg rerun","draft":true,"contingencies":["clean"],"links":{"npcs":[{"deep":"object"}]}}` → **200, row persists verbatim** (server 200; no item-type validation on the session lane).
2. Open the **Drafts** view → Refresh. The row renders a `.campaign-builder-tie` chip with text **`npc: [object Object]`** (live witness 2026-12-02, HEAD 8569d453a: chips census `["npc: [object Object]"]`).
3. (Belt leg, for contrast) Click **Approve**: the belt refuses honestly — `Not approved — links.npcs entry 1 of session draft "Amber Verdict III" is not plain text — session link entries must be plain strings. Reject this draft and regenerate it with the AI designer instead.` — draft stays pending. So the leak is DISPLAY-side (plus the unvalidated persist lane), not approve-passthrough.
4. Control probes (same session): the sibling session field IS policed on BOTH legs — `contingencies: [{bad:'shape'}]` refuses at the belt AND the schema (`STRING_LIST`) keeps the AI lane honest; the settlement branch of `rowTies` renders a name-less malformed tie as NO chip (`.map(notableNpcName).filter(Boolean)`). Only the sessions branch of `rowTies` interpolates values raw.

## Expected behavior

`rowTies`' sessions branch must render name-based labels or drop unlabelable entries — never `[object Object]` — mirroring the settlement branch right above it. Server-side, a malformed nested `links` item persisting 200-verbatim contradicts the shape-seam program's doctrine (one canonical shape, refusal at the seam that owns the write); the AI schema already authors all six lists as `STRING_LIST`, so the REST lane should hold the same line.

## Actual behavior

- Wire: object link entries accepted by `PUT /sessions` with zero validation (server 200, verbatim round trip).
- DOM: chip text `npc: [object Object]` in `.campaign-builder-tie`.
- No console error accompanies the chip itself (the only console line is the OWNED `[CampaignBuilder] … action failed` family from sibling refusals).

## Likely location

Confident: `src/components/campaign-builder/CampaignBuilder.jsx:39-42` — the sessions branch of `rowTies` interpolates the value raw: `(values || []).map(v => \`${key.replace(/s$/, '')}: ${v}\`)`. The settlements branch (lines 31-37) name-seams + `filter(Boolean)`s precisely to avoid this; the sessions branch has no equivalent guard.
Guess (needs a live re-check during fixing): whether the step-4 approve passed because the loaded bundle predates `6b0917156` or because the session case drops the belt leg — `src/services/campaign/draftActions.js` `approveReadyRow`/`shapeLinks` (lines 183-199) DOES police `links` at HEAD.
Context: `server/services/ai/authoring/entitySchemas.js:228-239` authors `links` correctly (all six keys `STRING_LIST`, `additionalProperties:false`) — so the AI lane is covered; the hole is the RAW server CRUD lane + the un-seamed display.

## Suggested fix

In `rowTies`' sessions branch, keep only string entries: `.filter(v => typeof v === 'string')` (or route through a tiny `linkLabel` seam mirroring `notableNpcName`). One-line, display-side, kills the `[object Object]` face on every stored or REST-staged malformed row without touching the belt. If the step-4 approve-pass reproduces on a guaranteed post-`6b0917156` bundle, that is a SECOND, worse bug — the belt not running on the session lane — and belongs in `draftActions.js`.

## Severity

Minor UX issue (a review-panel chip) sitting on a data-hygiene hole (raw lanes persist schema-violating session docs unrefused). Not gameplay-breaking; cosmetic-garbage class, cheap fix.

## Resolution (2026-12-02, fix run)

**FIXED — both legs, exactly as the Expected paragraph called for.**

What was actually wrong (verified against live code + browser):

- The original diagnosis of the display leak stands: `rowTies`' sessions branch interpolated raw `links.<key>` entries into template strings, so any non-string item rendered `npc: [object Object]` in the Drafts chip. The settlements branch right above it already dropped unlabelable entries; the sessions branch had no equivalent guard.
- The REST hole also stands: both session write lanes (the per-row `PUT /sessions/:name` upsert and the whole-array `POST /sessions` via the factory's `validateList`, which only ran the duplicate-name check) persisted malformed nested `links` items 200-verbatim.
- The "needs a live re-check" guess in Likely location resolved cleanly: the approve belt DOES run on the session lane at HEAD — live Approve on the malformed draft refused with the exact `Not approved — links.npcs entry 1 of session draft "Amber Verdict III" is not plain text …` copy and the draft stayed pending. No second belt bug.
- **Correction to the original write-up found while mirroring the contract server-side:** `contingencies` is NOT single-shaped on the REST lane. The Session planner's own `ContingencySection` authors STRUCTURED rows `{id, ifText, thenText, branch}` (`Sessions.jsx:475 newContingency()`) and saves them through the same PUT lane — the AI schema's `STRING_LIST` is the DESIGNER shape, and `SessionPlannerModal.jsx:310-315` explicitly preserves the planner's structured rows over a refine replacement. So policing `contingencies` strings-only on the server would have broken a legitimate GM flow (caught live: a real planner Save with a structured contingency row must stay 200). The server guard therefore polices ONLY `links` — the field the bug's Expected names ("the AI schema already authors all six lists as STRING_LIST, so the REST lane should hold the same line"), where planner pickers, AI schema (`entitySchemas.js sessionSchema`) and the belt's `shapeLinks` all agree on strings. The belt's pre-existing `contingencies` stringsOnly spec (drafts only) was left untouched.

Files changed:

- `src/components/campaign-builder/CampaignBuilder.jsx` — `rowTies` sessions branch now keeps only `typeof v === 'string'` entries before mapping to labels; unlabelable items get NO chip (mirrors the settlements branch drop rule), string entries chip exactly as before.
- `server/routes/sessions.js` — new write-seam shape guard (`sessionShapeError` + `stringListError`): `links` must be one object of plain-string lists; refused with the belt's plain-English copy (minus approve wording) on BOTH the PUT upsert and the whole-array POST (`validateList`), BEFORE any disk write. Absent/blank fields pass through (belt parity).
- `server/routes/sessions.shape-guard.test.js` (NEW) — 8 pins: PUT 400 verbatim-copy + zero-write for an object link item; 1-based entry naming inside a valid list; structured planner contingency rows stay 200; links container-shape refuses (non-object, non-list value); legitimate planner doc (string links + `checklist` + extra fields) 200; absent/blank pass; whole-array POST 400-verbatim-copy with disk untouched; all-valid array 200.
- `src/components/campaign-builder/CampaignBuilder.session-links-chip.test.jsx` (NEW) — 2 pins: mixed string/object/number/null `links.npcs` chips ONLY the string entry, zero `[object Object]`/`undefined`/`null` leak; all-unlabelable links render NO ties container while the row stays approve/reject actionable.

Verification:

- Live repro pre-fix (browser, test-campaign): REST PUT staged `links.npcs:[{deep:"object"}]` → 200 verbatim; Drafts panel chip census `["npc: [object Object]"]`; Approve refused honestly at the belt, draft pending.
- Live re-verify post-fix (dev pair restarted so :80 carried the new route): malformed PUT → `400 "links.npcs entry 1 of session \"…\" is not plain text — session link entries must be plain strings"`, zero write; whole-array POST with `links.quests:[{}]` → 400, disk unchanged; planner-shape structured-contingency PUT → 200; the stale on-disk garbage row (persisted pre-fix) now renders NO chip (`chips:[]`, no ties container) while healthy drafts chip legibly (`npc: Oldhem the Ferryman`, `map: Cave Entrance`), page-wide `[object Object]` count 0; Approve belt refuse copy unchanged (adjacent sanity); REAL Session planner Save face ridden live through the new guard → PUT 200, modal closes clean.
- Tests: `npx vitest run server/routes` → 138 files / 2129 tests green (incl. all five pre-existing sessions-* suites); `src/components/campaign-builder` + `src/components/sessions` + `src/services/campaign` all green. `npm run lint` exit 0 (zero warnings). `node .opencode/plans/no-timers-guard.mjs` OK.
- Cleanup: all three probe session rows DELETEd — `sessions.json` byte-back to baseline `d7517139…` (`[]`); both Admin clears ridden in-app (`Yes, Clear Change Data` / `Yes, Clear Log`) plus the closed-tab API clear pair — change-data and campaign-log files ABSENT on disk at exit.

Playbook note for the next run: the planner-vs-designer contingency split (structured `{id,ifText,thenText,branch}` planner rows vs `STRING_LIST` designer rows) is the live reason the REST session lane polices `links` only; a `stringsOnly` belt spec on `contingencies` contradicts the planner's own save face — do not "converge" the two shapes without an owner ruling. Unrelated pre-existing face witnessed en route (out of scope, not fixed): opening the planner on a DESIGNER-shaped string-contingency row fires the React `unique "key"` console warning (`SessionPlannerModal.jsx:106 key={c.id}` — string rows carry no `.id`) plus the known uncontrolled-input class; the planner editor only truly binds structured rows.
