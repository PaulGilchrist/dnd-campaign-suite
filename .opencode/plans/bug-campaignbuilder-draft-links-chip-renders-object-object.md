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
