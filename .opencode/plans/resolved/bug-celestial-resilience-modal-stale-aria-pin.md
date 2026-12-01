# bug: CelestialResilienceModal.test.jsx pins glued picker-row aria bytes (2 stale reds)

**Filed:** 2026-12-01 (e2e-improve run, lapsed-gate-advisory-stamp full-suite census)
**Severity:** test-only (app behavior is correct; the test pins are stale)
**Repro:** `npx vitest run src/components/char-sheet/modals/CelestialResilienceModal.test.jsx` — 2 failed | 5 passed, deterministic isolated (not a parallel flake).

## Face

Both reds throw:

```
TestingLibraryElementError: Unable to find an accessible element with the role "checkbox" and name "Ally3(100% HP)"
```

at the `checkbox(name)` helper (`CelestialResilienceModal.test.jsx:74`, callers ~:120).

## Cause

Commit `c9b0720d7` (picker aria comma-separation, area-helper run-F census: rows now render
`"Name, <face>"` comma-separated instead of glued concatenation) changed the CreatureSelectionModal
row aria-labels. `CelestialResilienceModal.test.jsx` still pins the OLD glued bytes
`"Ally3(100% HP)"`, so the role-keyed locators miss the renamed rows.

## Fix

Update the two stale locator strings in the test to the current comma-separated aria face
(read the live rendered label — do not guess the exact separator/spacing). No app-code change.
Re-verify: file green isolated, then in the `char-sheet/modals` folder run.

## Notes

- Not in the playbook §2 known-red list (useLog/Subscriber SSE-mock lane) — this is a separate lane; §2 census pins should gain this file until fixed.
- Discovered while fix-verifying `improve(lapsed-gate-advisory-stamp)` (full suite 37345 passed / 2 failed, both this file; proven pre-existing by reverting that change's files to HEAD bytes).

## Summary

Fix stale picker-row aria pins in `CelestialResilienceModal.test.jsx` — the `Ally3` locator still
pinned the pre-`c9b0720d7` glued bytes `Ally3(100% HP)`; the row now renders the comma-separated
accessible name `Ally3, 100% HP`. Test-only change, no app-code edit.

## Resolution

**Fixed 2026-12-01 (fixer run).** The original diagnosis was correct and verified against source:
`CreatureSelectionModal.jsx` `rowAriaLabel()` (added by `c9b0720d7`) builds the checkbox accessible
name as `parts.join(', ')` with the HP segment `` `${hpDisplay} HP` `` — so the npc row 50/50 HP
renders `Ally3, 100% HP` (comma-space separator, NO parentheses in the aria name; the visible text
chip `(100% HP)` keeps its parens but no longer glues into the accessible name). Mirrored the
sibling pin idiom from `shared/CreatureSelectionModal.row-a11y.test.jsx` (`'NearAlly, 50% HP, …'`).

**Changed files:**
- `src/components/char-sheet/modals/CelestialResilienceModal.test.jsx` — `ALLY3` constant
  `'Ally3(100% HP)'` → `'Ally3, 100% HP'` (single locator pin; both reds rode the one constant at
  callers :94/:120) + the fixture comment now names the `rowAriaLabel` comma-separated law.

No app-code change (test-only, per the bug's severity flag). No browser/running-app repro needed —
reproduced by the failing test file, verified face read from component source per run scope.

**Verification:**
- `npx vitest run src/components/char-sheet/modals/CelestialResilienceModal.test.jsx` → 7 passed (was 2 failed | 5 passed).
- `npx vitest run src/components/char-sheet/modals/` → 268 files / 2173 tests, all passed (folder sanity run).
- `npm run lint` → clean, exit 0 (zero warnings).
- `git status --porcelain` → only the one test file modified.
