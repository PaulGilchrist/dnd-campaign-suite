# Bug: CreatureTargetPopups fires the ASLAN-1 Animal Shapes data-hole console.error on every sheet render while no Animal Shapes flow is armed

## Summary
The Animal Shapes popup factory computes its `description` eagerly (before the guard check), so on ANY character-sheet render with no Animal Shapes flow active, `animalShapesPopupDescription(undefined)` takes its "cast row carries no authored string duration" loud-refusal branch and spam-fires a `console.error` whose own payload reads `{spellName: undefined, duration: undefined}`. The ASLAN-1 error channel (owner 2026-11-29: never fabricate a duration fallback) is meant to flag a REAL disk data hole on an actual cast row — it now cries wolf on every mount and re-render of every sheet, in every campaign.

## Steps to reproduce
1. Run the dev pair (`npm run dev`, or `CAMPAIGN_LOCK=… npm run dev`), open http://localhost:5173.
2. Select `test-campaign` (any campaign works — the misfire is not campaign-specific).
3. Open the browser console (or Playwright `browser_console_messages`), view any character sheet (default landing is a sheet view, e.g. AasimarTest).
4. Observe TWO errors, verbatim:
   `[CreatureTargetPopups] Animal Shapes cast row carries no authored string duration — dropping the duration copy (ASLAN-1: never a fabricated fallback) {spellName: undefined, duration: undefined}`
5. CONTROL: click a DIFFERENT character (e.g. War_Cleric). The error count GROWS (observed live 2026-11-30: 2 → 5 after one sheet switch). No Animal Shapes cast was ever initiated; the character switched to isn't even a druid.
6. Positive control (what the error SHOULD look like): the branch is only legitimate when an armed Animal Shapes flow carries a spell row with a missing/non-string `duration` — such rows cannot occur here because both rulesets' `spells.json` Animal Shapes rows carry authored duration strings (anchored by-name in `animalShapesSpellData.test.js`).

## Expected behavior
Zero console errors on sheet render unless an Animal Shapes flow is actually armed and its cast row genuinely lacks an authored duration. The loud-refusal must only fire on a real cast row (payload would carry `spellName: 'Animal Shapes'`).

## Actual behavior
The error fires on every CreatureTargetPopups render (×2 on mount, +3 on a sheet switch — it scales with every re-render) with `spellName: undefined, duration: undefined`, proving the "cast row" argument is `undefined` — no flow armed, no data hole. Console noise pollutes the shared error channel every QA run uses for regression censuses (every explore/fix run now starts dirty), and a REAL ASLAN-1 data hole would be buried in false alarms.

## Likely location
CONFIDENT (code-confirmed mechanism):
- `src/components/char-sheet/char-spells/CreatureTargetPopups.jsx`
  - Line ~69: `const ANIMAL_SHAPES_RENDERERS = [ (h) => ({ guard: h.flowAnimalShapes, …, description: animalShapesPopupDescription(h.flowAnimalShapes?.spell), … }) ]` — the description call executes when the object literal is built.
  - Line ~157: `{ANIMAL_SHAPES_RENDERERS.map((build) => renderCreaturePopup(build(props), props))}` — `build(props)` runs unconditionally on every render.
  - Line ~10: `renderCreaturePopup(spec, props)` gates AFTER spec construction: `if (!spec.guard) return null;` — too late; the error already fired inside the factory.

## Suggested fix
Make the description lazy, same pattern its siblings already use for `targets`/`maxTargets` (function-of-guard), and compute it inside `renderCreaturePopup` AFTER the guard passes:
1. In the factory, change `description: animalShapesPopupDescription(h.flowAnimalShapes?.spell)` → `description: (guard) => animalShapesPopupDescription(guard.spell)` (the static-string renderers can keep plain strings — normalize in the renderer: `typeof spec.description === 'function' ? spec.description(spec.guard) : spec.description`).
2. Keep the console.error branch unchanged — with laziness it now only fires for a genuinely armed flow whose disk row lacks a duration (the ASLAN-1 intent).
3. Add a regression pin: rendering `CreatureTargetPopups` with `flowAnimalShapes: null` must NOT call `console.error` (spy assertion), while an armed flow with `{ spell: { name:'Animal Shapes' } }` (no duration byte) must fire it exactly once.

## Severity
Minor UX issue / test-signal integrity risk — nothing gameplay-breaking (the popup never shows, the fallthrough copy is correct), but it makes the console-error census an unreliable oracle for every future QA/fix run and defeats the purpose of the owner's "LOUD data-hole" policy by drowning it in guaranteed false alarms.

## Resolution
FIXED 2026-11-30 (subagent run). The diagnosis in this file was confirmed verbatim against the code and reproduced live before touching anything.

**What was actually wrong:** exactly as diagnosed — `ANIMAL_SHAPES_RENDERERS` built its spec object literal with `description: animalShapesPopupDescription(h.flowAnimalShapes?.spell)` evaluated EAGERLY, before `renderCreaturePopup`'s `if (!spec.guard) return null` gate. Every sheet render with no Animal Shapes flow armed called `animalShapesPopupDescription(undefined)` and false-fired the ASLAN-1 loud data-hole `console.error` with `{spellName: undefined, duration: undefined}`.

**Live repro (test-campaign, fresh browser context):** entry on AasimarTest sheet → 2 errors, verbatim payload `{spellName: undefined, duration: undefined}`; one sheet switch to CelestialWarlock → error count grew 2 → 5. No Animal Shapes flow ever armed.

**Fix (files changed):**
- `src/components/char-sheet/char-spells/CreatureTargetPopups.jsx`
  - Animal Shapes renderer now carries a LAZY description: `description: (guard) => animalShapesPopupDescription(guard.spell)` — the same function-of-guard pattern `targets`/`maxTargets` already use.
  - `renderCreaturePopup` normalizes: `description={typeof spec.description === 'function' ? spec.description(spec.guard) : spec.description}` — computed only AFTER the guard passes. Static-string renderers are byte-unchanged.
  - The `console.error` branch in `animalShapesPopupDescription` is UNCHANGED — with laziness it now fires only for a genuinely armed flow whose disk cast row lacks an authored duration string (ASLAN-1 intent preserved: no fabricated fallback).
- Grep census: no sibling popup factory (`SpellTargetPopups.jsx`, `TargetSpellPopups.jsx`, the other two renderer arrays in this file) computes a description eagerly — the pattern was unique to this one renderer. Single module serves both rulesets; no 2024 sibling needs the fix.

**New regression test:** `src/components/char-sheet/char-spells/CreatureTargetPopups.idle-render.test.jsx` (3 cases):
1. Idle render (`flowAnimalShapes: null`) → ZERO `console.error`, no popup — the misfire is pinned dead.
2. GENUINE bad data still LOUD: armed flow with `spell: { name: 'Animal Shapes' }` (no duration byte) → `console.error` fires exactly ONCE with payload `spellName: 'Animal Shapes'`, fallthrough copy renders without the duration sentence (the guard-exemption verification required by the task).
3. Armed flow with a good 5e row → duration copy renders (`Concentration, up to 24 hours.`), zero errors.

**Verification:**
- `npx vitest run` on the new test + `CreatureTargetPopups.animal-shapes-copy.test.js`: 2 files / 7 tests PASS.
- `npx vitest run src/components/char-sheet/char-spells/`: 35 files / 346 tests PASS.
- `npm run lint`: clean, zero warnings.
- Live re-run of the original repro (fresh browser context, Vite HMR serving the fix): select test-campaign → sheet mount → **0 console errors, total 0** (was 2); two sheet switches (AasimarTest → CelestialWarlock → ElderPaladin) → still **0** (was growing 2 → 5). Adjacent sanity: sheets render normally, no new errors/warnings of any kind.
- Cleanup: `POST /admin/clear-change-data` + `/admin/clear-log` on test-campaign both 200.
