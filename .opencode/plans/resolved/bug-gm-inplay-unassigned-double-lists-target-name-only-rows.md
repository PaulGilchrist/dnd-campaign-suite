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

## Resolution
FIXED 2026-12-01 (fixer run). The "Likely location" was confirmed exactly: `GMScreenInPlay.jsx:143` `campaignOnly` filtered on the raw `te.target`, so a `targetName`-only fallback row never matched a party name and fell into the "Unassigned effects" bucket while `CharacterActivity` (line 23) ALSO rendered it via `resolveTeTarget`.

**Fix (one line):** `zones.filter(te => !partyNames.has(resolveTeTarget(te)))` — the shared resolver is already imported in this file; rows resolving to `undefined` (ghost rows missing BOTH fields) still correctly land in "Unassigned effects".

**Sweep result:** grepped all of `src/components/gm-screen/` for raw `.target` reads — line 143 was the ONLY residual consumer. `StatusBadges.jsx` receives pre-filtered rows and never reads `.target`; the `ZoneBadge` feeder consumes spell-overlay transport rows (`shape`/`label`/grid fields only, no target subject); `GMScreenPartyTable.jsx:95` already uses `resolveTeTarget`. No dual-ruleset (5e/2024) sibling — display-only resolver lane is ruleset-agnostic.

**Files changed:**
- `src/components/gm-screen/GMScreenInPlay.jsx` (line 143 filter)
- `src/components/gm-screen/GMScreenInPlay.test.jsx` (new regression test "fallback-shape rows (targetName only) resolve to their party member and are never double-listed as unassigned" — pins the control pair: target-row AND targetName-only-row both on the character line, "Unassigned effects" absent, plus a ghost-row leg pinning that a row missing BOTH fields still lists as unassigned)

**Verification:**
- Live repro (pre-fix): seeded the control pair via `POST /api/campaigns/test-campaign/targetEffects`; GM Screen In Play showed `AasimarTest Forcecage HP Max Reduced` AND `Unassigned effects HP Max Reduced` — exact described duplication, control leg clean (target-shaped forcecage absent from Unassigned).
- Test red/green: the new test FAILS against the reverted raw-`.target` filter (1 failed | 10 passed) and passes with the fix (11 passed).
- Folder suite: `npx vitest run src/components/gm-screen/` → 5 files, 35 tests, all green.
- `npm run lint` → zero warnings, exit 0.
- Live re-verification (post-fix, Vite HMR, fresh nav): seeded rows render ONLY as `AasimarTest143 / 143 Forcecage HP Max Reduced` (combat row) and `AasimarTest Forcecage HP Max Reduced` (activity row) — the "Unassigned effects" line is GONE. Adjacent sanity: adding a third target-less `hp_max_reduce` row brought back exactly one `Unassigned effects HP Max Reduced` line (ghost leg intact, both resolved rows unchanged).
- Cleanup: closed tab, admin `clear-change-data` + `clear-log` POST-verified — GET shows `{}` and `[]`.
