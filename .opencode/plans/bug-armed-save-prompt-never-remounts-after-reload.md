# Bug: Armed save prompt never remounts after reload — adjudication stuck unreachable (Forcecage escape-save witness)

## Summary
A save prompt that is armed at the moment a tab reloads (or a brand-new tab joins the campaign) NEVER remounts as an overlay in any view, despite the documented "SSE snapshot law — savePrompt-* keys remount as overlays by design" (`src/services/automation/common/savePrompt.js:365`). The prompt key stays armed server-side indefinitely with no UI anywhere to answer it: the awaiting producer chain (here the Forcecage teleport-escape CHA save) dead-ends silently, and the consumerless-rescue lane (fix `37c12b1e4`) is unreachable because the modal never mounts. Regression of the `bug-shieldbash-save-resolved-after-reload-is-a-dead-end` face that was fixed and live-verified 2026-11-18 (MA/NB eras witnessed remount ~3.5 s after re-select).

## Steps to reproduce
1. In test-campaign (dev pair, localhost GM), with the 15-PC select-baked board and an active indoor map, cast **Forcecage** from DivinationWizard's sheet trapping self (see docs/test-setup-playbook.md Forcecage area-helper rig — grant `Ruby Dust (1,500 gp)` to the backpack first).
2. From the same sheet cast **Misty Step** (self, bonus action). A `.sp-overlay` CHA escape-save prompt arms: "Saving Throw Required — DivinationWizard must make a CHA saving throw. DC 19 … Source: Forcecage (DivinationWizard)" with `Roll Save` / `Dismiss`. Do NOT answer.
3. Verify the server state: `GET /api/campaigns/test-campaign/change-data` shows `savePrompt-DivinationWizard-<uuid>` armed, plus `pendingSavePrompts` and `pendingSaveListenerPrompts` entries for the promptId.
4. Reload the tab (navigate to `http://localhost:5173`), let the campaign re-select/restore complete (~5 s). Observe: NO save-prompt overlay anywhere (Characters sheet of the prompt target mounted specifically, and Initiative view — both hosts of `SavePromptModal` — stay clean).
5. Control A (host + SSE healthy): from a shell POST a decoy prompt `savePrompt-QAProbe-<id>` `{value:{promptId,targetName:'QAProbe',saveType:'CHA',saveDc:12,sourceName:'RunE Probe'}}` to `/api/campaigns/test-campaign/savePrompt-QAProbe-<id>` — the overlay mounts ~instantly on the mounted tab. (Dismiss it afterwards.)
6. Control B: open a completely fresh tab (new EventSource), select test-campaign, poll `.sp-overlay` for 5 s — still no remount of the step-3 prompt.
7. Same-tab Campaigns → re-select test-campaign — still no remount.

## Expected behavior
Per the code's own law (savePrompt.js:364-366 and the rider-latch/reload laws in the playbook): "a save prompt REPLAYS after a tab reload (SSE snapshot law — savePrompt-* keys remount as overlays by design)". The reloaded (or newly-joined) tab should re-display the armed prompt so it can be answered (Roll Save / Dismiss), and a consumerless answer should route through `resolveConsumerlessSavePrompt` (save_result + save_lapsed rows).

## Actual behavior
- After reload/re-entry, zero `.sp-overlay` prompts in every host view, while `savePrompt-DivinationWizard-<uuid>` remains fully armed in change-data (GET-verified across the session, along with both books `pendingSavePrompts` / `pendingSaveListenerPrompts`).
- A FRESHLY POSTed prompt echo mounts immediately on the same page (control A) → the modal host and SSE fan-out work; only the connect-time SNAPSHOT replay of pre-existing keys never reaches the modal.
- Consequence: the Forcecage gate is in permanent limbo — the Misty Step slot was already paid (bucket `spell_slots_level_2` 3→2), no `spell` row, te rows + 3 caster clocks intact; no refusal/escape row can ever be written, and no tab can answer the prompt. Console: 0 errors — completely silent.

## Likely location
Confident on mechanism, guessing on the exact commit. The server (`server/routes/sse.js:40-47`) writes the full change-data snapshot IMMEDIATELY on EventSource connect. `src/services/ui/sseClient.js` fans events only to the handler set registered AT DISPATCH time — `entry.handlers.add(handler)` for late subscribers has no buffered replay (`sseClient.js:102`). `SavePromptModal` gets its events only via its `<Subscriber>` child (`SavePromptModal.jsx:1208-1216`), which mounts with the sheet/Initiative view AFTER the enter-seam gate resolves — by then the snapshot bytes have been dispatched to whoever subscribed first and are dropped. The modal has no mount-time re-scan of armed `savePrompt-*` keys (grep: no `pendingSavePrompts`/prefix scan on mount; only handleEvent). Timing likely flipped post-Nov-18 by the single-GET enter-seam work (`caa1d0b0c`, `src/services/campaign/changeDataSnapshot.js`) and/or the SSE hub client-id change (2026-11-25) — MA/NB witnessed the remount on Nov 18.

## Suggested fix
First check the ordering empirically (log sseClient connect vs Subscriber registration at select). Options:
1. Hydrate on mount: on `SavePromptModal` mount, read the change-data mirrors (the enter-seam GET already lands every `savePrompt-*` key) — e.g. `getRuntimeKeysByPrefix('savePrompt-')` / the store snapshot — and seed `prompts` for any unarmed-by-this-page key, mirroring handleEvent's append path.
2. Or buffer the last connect-snapshot in `sseClient.subscribeToSSE` and re-fan it to handlers added within the snapshot window (careful: dedupe already-handled handlers).
Whichever lane is chosen, re-verify BOTH legs of the MA-era law: live same-page chain byte-unchanged, and consumerless resolution (Roll Save after reload → save_result + save_lapsed + FT-082 restore; for the Forcecage gate, confirm the gate's own continuation rows — forcecage_teleport_refused/escape — or explicitly decide the lapse copy honest for gate producers).

## Severity
Broken feature / data integrity risk — any mid-prompt reload silently strands an adjudication prompt that no client can answer (permanent limbo for the waiting chain: rider stashes un-restored, gate refusals unlogged, slot already spent, clocks parked); rescue is an admin clear only. Affects all listener-family producers (Shield Bash riders, zone sweeps, Forcecage gate), not just this witness.
