# Bug: GM-screen "In Play" strip double-lists targetName-only te rows (also shown as "Unassigned effects")

## Summary
The `GMScreenInPlay` "Unassigned effects" group filters on the RAW `te.target` field, while its sibling per-character renderers resolve the subject through the shared `resolveTeTarget(te)` fallback law (fix `1acc4a2e2` / `4068856f3`). A te row in the tolerated fallback shape (`targetName` only, no `target` — what any hand/API wildcard write produces, and what `4068856f3` explicitly taught the party table + in-play per-character lanes to honor) is therefore displayed TWICE in the In Play strip: once under its resolved character and again under "Unassigned effects". This is a residual raw-`.target` consumer inside the very file the te-badge-removal fix swept — exactly the `PT#1 spot-check (~25 raw .target consumers)` class.

## Steps to reproduce
1. Dev pair on `:80`/`:5173`; tab on `http://localhost:5173`, select **test-campaign**.
2. Seed a control pair on the campaign `targetEffects` key (one normalized row, one fallback-shape row, same character):
   `POST /api/campaigns/test-campaign/targetEffects` body `{"value":[{"effect":"forcecage","target":"AasimarTest","source":"QA-J Cage"},{"effect":"hp_max_reduce","targetName":"AasimarTest","source":"QA-J Ghost3","baseMax":143}]}`
3. Open the **GM Screen** view and look at the "In Play" section (`.gm-inplay-line` rows).

## Expected behavior
Both rows resolve to AasimarTest via `resolveTeTarget`, so both appear only on the `AasimarTest` activity line; "Unassigned effects" lists only rows that resolve to NO party member (true zones/markers).

## Actual behavior
Observed `.gm-inplay-line` content after the seed:
- `AasimarTest 143 / 143 Forcecage HP Max Reduced` (activity strip row — correct)
- `AasimarTest Forcecage HP Max Reduced` (per-character line — correct)
- `Unassigned effects HP Max Reduced` ← the SAME targetName-only row again; the `target`-shaped forcecage row correctly does NOT appear there (control leg).
Witnessed a second time earlier the same session: with two targetName-only `hp_max_reduce` rows (EvasiveFighter + AasimarTest) the strip showed `Unassigned effects HP Max Reduced HP Max Reduced` alongside both named lines. Zero console errors — a silent display duplication.

## Likely location
Confident: `src/components/gm-screen/GMScreenInPlay.jsx` line ~143 —
`const campaignOnly = useMemo(() => zones.filter(te => !partyNames.has(te.target)), …)` reads raw `te.target`; every other consumer in the same file already imports and uses `resolveTeTarget` (line 10 import, used by `CharacterActivity`). `te.target === undefined` on fallback-shape rows never matches a party name, so the row falls into the unassigned bucket while `CharacterActivity` ALSO renders it.

## Suggested fix
One-line: filter with the shared resolver — `zones.filter(te => !partyNames.has(resolveTeTarget(te)))`. Also grep the rest of the file (and the sweep list in the resolved `bug-te-badge-removal-inert-on-target-name-only-rows.md`) for any other raw `.target` reads on the GM-screen lanes (StatusBadges grouping, ZoneBadge feeder) and convert them to `resolveTeTarget` in the same pass. Add a GMScreenInPlay test pinning the control pair above (target-row absent AND targetName-only-row absent from the unassigned line).

## Severity
Minor UX issue — no state corruption (display-only), but the In Play strip is the GM's authoritative readout of what is on the table, and listing an assigned marker as "Unassigned" is actively misleading while fallback-shape rows are an app-tolerated (and API-producible) shape.
