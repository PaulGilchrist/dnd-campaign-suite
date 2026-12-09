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
