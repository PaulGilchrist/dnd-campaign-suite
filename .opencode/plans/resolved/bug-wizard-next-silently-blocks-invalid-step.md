# Wizard "Next" silently blocks an invalid step — computed errors are discarded

## Summary
In the character wizard (Edit mode confirmed live; same code path as creation), clicking **Next** on a step that fails validation keeps the user on the step with **zero feedback** — no inline error, no toast, no disabled state. The validator already produces the exact message ("Background is required") but the navigation layer throws it away.

## Steps to reproduce
1. Run the app with a dev/prod server on localhost; open the app (Vite :5173 or :80) and enter **test-campaign**.
2. Open any **2024-ruleset** character's sheet (e.g. `QAFighter24` created for this repro, or an existing one) and click **Edit**.
3. In the wizard, navigate to **Step 5: Background** (sidebar step 5).
4. Set the "Background *" dropdown to the empty "Select a background" option (or simply leave it empty on a fresh 2024 build).
5. Click **Next** (repeat twice to be sure).

Result: the wizard stays on Step 5. No error message appears anywhere on the step (verified in DOM: no `[class*="error"]` node, no text matching "required"). The Next button is enabled and visually unresponsive.

## Expected behavior
The step shows its inline error — `validateBackgroundStep` already returns `{ background: 'Background is required' }` and `WizardStepBackground.jsx:47` renders `errors.background` — so the user should see "Background is required" under the dropdown (consistent with how `handleSubmit`/Save surfaces its `setErrors(...)` results).

## Actual behavior
Silent no-op. Console clean, no network call, no DOM error node. Reproduced live on current source via Vite (:5173), 2026-12-09.

## Likely location
Confident (code read matches live behavior):
- `src/components/character-creation/CharacterCreationWizard.jsx:481-486` — `handleNext` awaits `navigateNext()`; on `success` it calls `resetErrors()`, and **on failure does nothing**. It never calls `setErrors` with the failing step's errors.
- `src/hooks/wizard/useWizardNavigation.js:52-62` — `navigateNext` computes `stepErrors = await validateStep(currentStep, ...)`; when non-empty it just `return false`, discarding the error object (the hook has no `setErrors` wiring at all).
- Contrast: `handleSubmit` (`CharacterCreationWizard.jsx:488-500`) correctly does `setErrors(stepErrors)` — the Next lane is the orphan.

## Suggested fix
Have `navigateNext` return the errors it computed (e.g. `{ ok, errors }` or call a passed-in `setErrors`), and in `handleNext` do: `if (!success) setErrors(errors) else resetErrors()`. One-line-ish change in the two files above; existing `errors.<key>` renderers (`WizardStepBackground.jsx`, `WizardStepSubclass.jsx`, etc.) then light up for free across every step. Add a wizard suite pin: Next on 2024 with empty background renders "Background is required".

## Severity
Minor UX issue — validation itself is honest (no bad write, no data risk), but "silently fails instead of showing feedback" is exactly the class that traps players mid-wizard.

## Resolution
FIXED 2026-12-09.

**What was actually wrong** (verified live + in code): the diagnosis was right that the computed step errors were discarded, but the filed face was slightly off — the footer Next button is NOT enabled-but-unresponsive: `useWizardNavigation`'s validation effect already gates it via `isNextDisabled`, and a disabled button swallows the click, so `handleNext`'s missing `setErrors` branch was never the visible face. The real silent-block had TWO layers:
1. `useWizardNavigation.js` collapsed the validator's `stepErrors` into a bare boolean — the disabled Next rendered with NO cause title (unlike the sidebar steps and both Save controls, which got cause-naming titles in e8643bce3/803ffb3d1/b31aa3d27). A blocked step was explained nowhere.
2. `navigateNext` returned a bare `false` and `handleNext` only called `resetErrors()` on success — so during the revalidation window (button still armed after a field change, effect pending) a blocked press also landed inline nothing.

**Fix (canonical repo pattern — disabled controls name their cause + handleSubmit's setErrors idiom):**
- `src/hooks/wizard/useWizardNavigation.js` — new `nextDisabledTitle` output: the current step's validator messages joined, cleared when the step is valid; `navigateNext` now returns `{ success, errors }` instead of a bare boolean (the failing errors travel back to the wizard).
- `src/components/character-creation/CharacterCreationWizard.jsx` — `handleNext` mirrors `handleSubmit`: `if (success) resetErrors() else setErrors(stepErrors)`; passes `nextDisabledTitle` to the footer.
- `src/components/character-creation/WizardFooter.jsx` — disabled Next carries `title={nextDisabledTitle}` (enabled stays titleless, same gating idiom as Save Changes' `saveCause`).
- Migrated same-change test fixtures pinned to the old boolean shape: `useWizardNavigation.test.js`, `WizardStepNumbering.test.jsx`, `CharacterCreationWizard.submission.test.jsx` (navState mock).

The inline "Background is required" under the dropdown (the filed Expected) now lands via `handleNext`/`setErrors` on any blocked press inside the revalidation window; the settled blocked face names the same message on the disabled button. The pristine-arrival step stays nag-free per the a53f4361b touched-gate law.

**Tests:**
- New `src/hooks/wizard/useWizardNavigation.blocked-step-feedback.test.js` (4 pins: title names/clears, multi-error join, unblocked titleless, navigateNext returns computed errors).
- New `src/components/character-creation/CharacterCreationWizard.blocked-next.test.jsx` (wizard-suite pin requested by this file: edit-mode 2024, sidebar Step 5 Background empty → disabled Next titled "Background is required"; a blocked press surfaces the message inline via `.error-message` and stays on Step 5; picking a background clears gate+error and Next advances to Step 6).
- Extended `WizardFooter.test.jsx` with the Next cause-title truth table (3 cases).

**Results:** `npx vitest run` on the 5 touched/new files: 54/54 green. Full touched folders (`src/components/character-creation` + `src/hooks/wizard`): 76 files / 730 tests green. `npm run lint`: zero warnings. `no-timers-guard`: OK.

**Live re-verification (Playwright, :5173, test-campaign, Edit FixtureLandDruid → sidebar Step 5 → background cleared):**
- Settled face: stays on "Step 5: Background", Next `disabled=true`, `title="Background is required"`, no eager inline nag on arrival.
- Blocked-attempt face (clear + press Next inside the revalidation window, one sync task): inline `.error-message` renders exactly "Background is required", wizard still on Step 5, then the button settles disabled with the same title.
- Recovery + adjacent flow: re-pick Guard → inline error and title clear, Next enabled → advances to "Step 6: Class".
- Hygiene: wizard closed without saving; 15-char file aggregate `1ca2c38afd385150403df84954836ad2` byte-exact; browser closed before Admin clears; `change-data` `{}` + `log` `[]` GET-verified, store files disk-ABSENT.
