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
