# bug-2024-wizard-background-pool-unvalidated

### Summary
The live character-creation wizard never validates the 2024 background ability-score pool (3-point max): over-allocating past 3 points (or under-allocating below 3) shows NO in-step warning and does NOT gate Next/Save — an illegal pool (+2/+2/+1 = 5 points) saves to disk byte-exact. The validation code exists but is wired to a dead prop lane; the hook that computes pool state (`totalAssigned`/`isValid`/`hasMaxSingleBonus`) is never consumed by the wizard.

### Steps to reproduce
1. In test-campaign (localhost), click **Add Character** to open the creation wizard.
2. Step 1: select **2024 Rules (Essentials)** → Next. Step 2: type any name (e.g. "QA BgPool Probe") → Next. Step 3: Race **Human** → Next. Step 4: Subrace (none) → Next. Step 5: Background **Acolyte** (Int/Wis/Cha pool) → Next. Step 6: Class **Wizard** → Next. Step 7: Major **Evoker** → Next. Step 8: Feats (skip) → Next.
3. Step 9 (Ability Scores): the **Background Ability Scores (Acolyte)** panel shows three +0/+1/+2 selects (Intelligence / Wisdom / Charisma). The panel's own rule text says: "Increase one ability by 2 and another by 1, or increase all three by 1."
4. Set all three selects to **+2/+2/+1** (total 5 — past the 3-point pool). Observe: NO warning appears (`.bg-ability-warning` count stays 0), **Next** stays enabled, sidebar **✓Save** stays enabled.
5. Also try the under-alloc face: set all three to +0 (total 0) — again NO warning, gates stay open.
6. Walk to the last step and click **Save**. The character saves successfully.
7. Disk check: `public/campaigns/test-campaign/QA_BgPool_Probe.json` carries `backgroundIncrease: 2/2/1` for Intelligence/Wisdom/Charisma — the illegal pool persisted.

Additional leg (adoption path): a stored over-alloc draft in `localStorage['_background_abilities_Acolyte']` (e.g. `{"Intelligence":1,"Wisdom":2,"Charisma":1}` = total 4) is adopted SILENTLY on wizard entry — the hook's `getPreSelectedBgAbilities` path validates nothing either. (Witnessed live 2026-12-29: the fresh wizard opened already at total 4 with zero warnings.)

### Expected behavior
The 3-point pool law is stated in the panel's own rule text and pinned by unit tests: `WizardStepAbilities.test.jsx:245-260` asserts the warnings "You must assign at least 3 points to your background abilities (+2 and +1, or +1 to all three). Currently assigned: N." (under) and "You have assigned N points to background abilities. The maximum is 3 (+2 and +1, or +1 to all three)." (over) fire — and `useWizardBackgroundAbility.test.js` pins `totalAssigned`/`isValid`/`hasMaxSingleBonus`. The live wizard should show the over-alloc warning (and ideally gate Save, per the max-3 law) exactly as those tests pin.

### Actual behavior
Zero warnings at every pool state tested (0, 4, 5 points); Next and Save fully enabled throughout; the illegal pool persists to the character JSON byte-exact. Confirmed live 2026-12-29 in test-campaign (character QA BgPool Probe, deleted after verification).

### Likely location
Confident — the full chain is code-traced:
1. `src/hooks/wizard/useWizardBackgroundAbility.js:114-121` — the hook returns `{backgroundAbilityNames, backgroundAbilityAssignments, updateBackgroundIncrease, totalAssigned, isValid, hasMaxSingleBonus}` — there is NO `backgroundValidationWarnings` in the return.
2. `src/components/character-creation/CharacterCreationWizard.jsx:351` — destructures `backgroundValidationWarnings` from that hook → always `undefined`.
3. `src/config/steps-config.js:140-142` — passes `backgroundAbilityChoices: backgroundAbilityNames` (always an ARRAY, never undefined) + `backgroundValidationWarnings: undefined` into step 9.
4. `src/components/character-creation/WizardStepAbilities.jsx:281` — `useProps = backgroundAbilityChoices !== undefined` → TRUE in the live wizard → the component's LOCAL warning lane (lines 396-419, which computes the under/over/max-2 warnings) is DISABLED (`if (useProps …) { setLocalBackgroundValidationWarnings([]); return; }`), and `effectiveBackgroundValidationWarnings = withDefault(undefined, []) = []` (lines 267, 285). `BackgroundAbilityPanel` renders `warnings=[]` → the `.bg-ability-warnings` block (line 43) is dead UI in the live wizard. The unit tests pass because `createProps` omits `backgroundAbilityChoices` → `useProps=false` → the local lane fires there only.
5. Save gating: `src/config/utils.js:213` — `validateAbilitiesStep` = `validateAbilityTotals` only (per-ability total cap ≤20/30); the pool total is checked NOWHERE (not in step validation, not in `validateSelectionCaps`, not in the wizard's `abilityCapBroken`/`selectionCapBroken` belts). The hook's `isValid`/`totalAssigned` have zero consumers in the wizard.

### Suggested fix
Two halves, both small:
1. **Warnings (copy law already pinned):** in `useWizardBackgroundAbility.js`, compute the same three warnings the local lane computes (under-3 / over-3 / single-max-2 — reuse the exact copy strings from `WizardStepAbilities.jsx:406/410/415` so the unit pins stay true) and return them as `backgroundValidationWarnings`; the wizard's existing destructure at :351 then picks them up and `BackgroundAbilityPanel` renders them with no other change. Delete the now-dead local warning lane (lines 396-419 + `localBackgroundValidationWarnings`) per the no-legacy policy, since `useProps` is always true from the live host.
2. **Save gate (owner-call on severity):** consume the hook's `totalAssigned !== 3` (or `isValid`) in the wizard's Save belt the way `abilityCapBroken`/`selectionCapBroken` are consumed (CharacterCreationWizard.jsx:558-561 + `getSaveCauseTitle` in steps-config.js) so an over/under-alloc pool disables Save with a cause sentence. NOTE: gating Save is a behavior change beyond the pinned warning copy — the warning-only fix is unambiguous; the gate should follow the same ruling pattern as the FT-002 selection-cap gates (which DO block Save). Flag for the fixer/owner whether the gate is in scope.

### Severity
Data integrity risk — a character saved through the wizard can carry an illegal ability-score pool (observed: +5 background points on a level-1 character), which then flows into rules math (ability totals, save DCs, spell attack bonuses) downstream with no correction point. The UI also actively misleads: the panel states the 3-point rule in its own copy while permitting any distribution 0-6.