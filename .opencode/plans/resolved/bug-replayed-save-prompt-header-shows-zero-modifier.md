# Replayed save-prompt modal renders +0 save modifier while the roll adjudicates at the true bonus

## Summary
After the 2026-12-01 fix (`56d2db595`, SavePromptModal mount-time adopt of the enter-seam snapshot), a reload-replayed save prompt correctly re-mounts — but its armed header renders the save modifier as `CHA +0 = +0` even after the target's character sheet is mounted, while the same prompt armed live (pre-reload) renders `CHA -1 +5 (Aura of Protection) = +4`. The roll itself uses the correct +4 (landed `16 + 4 = 20 vs DC 19`), so the modal **displays a materially different probability than it adjudicates**.

## Steps to reproduce
1. In test-campaign, open the DivinationWizard sheet (2024 lv20 Wizard, CHA −1, standing in ElderPaladin's Aura of Protection ⇒ CHA save +4).
2. Cast Forcecage on self (needs Ruby Dust (1,500 gp) in backpack), then cast Misty Step → the teleport-attempt gate arms a CHA DC 19 save prompt (`.sp-overlay`). Verify the ARMED live header reads `CHA -1 +5 (Aura of Protection)= +4`.
3. WITHOUT resolving the prompt, reload the page (F5), re-select test-campaign. The replayed prompt now remounts at the select seam (the 56d2db595 fix) — header reads `CHA +0= +0`.
4. Open the DivinationWizard sheet (the save's own target). The header STILL reads `CHA +0= +0`.
5. Press `Roll Save`. The result line reads e.g. `SAVE SUCCESS Total: 20 vs DC 19 — d20 (16) + 4 (+5 aura from ElderPaladin)` — the adjudication used the true +4. The header line above it still says `+0`.

## Expected behavior
The replayed modal's header shows the same save modifier the live-mounted modal shows (`-1 +5 (Aura of Protection) = +4`), and refreshes once the target's stats are mounted on the page.

## Actual behavior
Header shows `CHA +0 = +0` at every sampled point on the replay lane (select seam, target-sheet mounted, post-roll), while the roll and `save_result` log row honestly use +4: `DivinationWizard succeeded CHA save (DC 19, rolled 16 +4 = 20 — full success)`. No console errors. Change-data books and the rescue lane (`save_result` + `save_lapsed` rows) all behave correctly — this is confined to the header modifier display.

## Likely location
Confident on the lane, guessing on the line: the mount-time adopt path added to `src/components/common/SavePromptModal.jsx` by `56d2db595` renders the modifier block from a stats snapshot captured at adopt time (page select seam — the host character is the auto-selected AasimarTest, and the target lookup finds no loaded stats → zero-default), and never re-derives when the target's real PlayerStats hydrate. The Roll Save click path evidently resolves stats live (correct +4 with aura attribution) — make the header share that derivation at render time. Note a decoy prompt for a fictitious target (`QAProbeVictim`) legitimately shows +0, so a naive fixture for this face must use a REAL target with nonzero save modifiers.

## Suggested fix
In `SavePromptModal.jsx`, derive the header ability bonus (and aura riders) from the current target stats at render (the same helper the roll click uses), re-computing whenever the target's stats become available; unit-pin: replay-adopt a prompt for a mounted target with a nonzero modifier and assert the header text matches the live-arm text.

## Severity
Minor UX issue — no data-integrity risk (adjudication and log rows are honest), but the armed face misstates the save odds on a DC-19 gate save, which is exactly the number a GM/player weighs when deciding Roll Save vs Dismiss.

## Resolution
FIXED 2026-12-01 (fixer run). Root cause confirmed as the mount-time read inside `usePreRollSaveBreakdown` (`src/components/common/SavePromptModal.jsx`), one refinement over the bug file's guess: there is no separate adopt-time "stats snapshot" — the breakdown effect's ONLY refresh keys were `[promptId, campaignName]`, and it read `characters` from a `latestRef` at effect-fire time. A reload-replayed prompt is adopted at the enter seam BEFORE App's `computedCharacters` hydrate, so the single effect pass resolved `resolveTargetSaveBonus` → zero-default + `computeAuraBonus` over an empty roster, and nothing ever re-ran the effect when the real stats landed (promptId never changes). The Roll Save click path (`computeSaveRollOutcome`) re-derives from live props at commit time — hence the display-vs-adjudication divergence.

Fix: added two SCALAR freshness keys to the effect deps — `charactersCount` (roster hydration flips 0→N even when the target's own bonus stays 0, e.g. aura-bearer arriving) and `liveSaveBonus` (the synchronously resolved target bonus flips the moment the target's stats become resolvable). Scalars only, preserving the existing doctrine that unstable prop identities never re-loop the effect; the async body still reads the freshest props via `latestRef` and the `active`/promptId staleness guard is untouched, so the prompt-swap eviction face (pinned by `.pre-roll-bonus`) is unchanged. No sibling needs the fix: the pre-roll breakdown lane exists ONLY in `SavePromptModal` (ConcentrationPromptModal resolves its aura at roll time; DeathSave has no modifier line), and the modal is ruleset-agnostic (single 2024/5e shared lane).

Files changed:
- `src/components/common/SavePromptModal.jsx` — `usePreRollSaveBreakdown` freshness keys + comments.
- `src/components/common/SavePromptModal.replay-header-hydration.test.jsx` — NEW regression: (1) control leg pins the live-arm header text `CHA -1 +5 (Aura of Protection)= +4`; (2) replay leg adopt-arms with `characters=[]`, asserts the zero-default `CHA +0= +0` face, rerenders with the hydrated roster and asserts the header re-derives to EXACTLY the live-arm text. Verified RED on the pre-fix deps (`[promptId, campaignName]` temp probe) and GREEN on the fix.

Verification:
- Live repro (before fix, lighter sanctioned face): DivinationWizard CHA DC 19 prompt armed via a mounted-tab decoy `savePrompt-DivinationWizard-qa-fix-*` POST for the REAL target — live-arm header `CHA -1 +5 (Aura of Protection)= +4`; reload → re-select → replay header `CHA +0= +0` at the select seam, target sheet mounted, AND post-roll, while the roll honestly landed `d20 (8) + 4 (+5 aura from ElderPaladin)`. All bug-file faces reproduced.
- Live re-verify (after fix, same rig): live-arm header unchanged (`-1 +5 = +4`); reload → re-select — the replayed header briefly renders the honest zero-default face while stats are in flight, then RE-DERIVES to `CHA -1 +5 (Aura of Protection)= +4` once the roster hydrates (confirmed within the 2 s seam window, before any view click, and after mounting the DivinationWizard sheet); Roll Save still adjudicates `d20 (12) + 4 (+5 aura from ElderPaladin)` — header and adjudication now agree. Done drains the overlay; console error-free (0 errors since last navigation).
- Tests: new file 2/2; touched folder `src/components/common/` 82 files / 694 tests green; `npm run lint` zero warnings; `node .opencode/plans/no-timers-guard.mjs` OK.
- Cleanup: both Admin clears (Change Data / Campaign Log) fired via the in-app DeleteConfirmModal, closed-tab GET-verified `change-data = {}` + `log = []`; dev pair (inline lock `test-campaign`) killed, ports 80/5173 dark, zero campaign-lock denials.
