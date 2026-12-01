# bug-deathsave-concentration-prompts-never-remount-after-reload

## Summary
The `deathSavePrompt-*` and `concentrationPrompt-*` modal families never remount after a page reload, so a parked death save or concentration check becomes a silent, unrecoverable dead end: the server keys stay armed forever, the adjudication UI is gone on every client, and nothing errors. This is the SAME bug class the owner already ruled and fixed for the generic save prompt (`bug-armed-save-prompt-never-remounts-after-reload`, fixed by `56d2db595` adopting the enter-seam snapshot in `SavePromptModal`) — the fix was applied to only one of the three sibling modals.

## Steps to reproduce
1. Run the dev pair (`CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' npm run dev`), open http://localhost:5173 in a tab and enter **test-campaign** (GM/localhost origin).
2. With the tab mounted, arm two decoy prompts straight to change-data (playbook "cheapest save-prompt face rig" extended to the sibling families):
   - `POST /api/campaigns/test-campaign/deathSavePrompt-QAProbe` body `{"value":{"promptId":"qa-d-1","targetName":"QAProbe"}}` → both respond `Data saved successfully`.
   - `POST /api/campaigns/test-campaign/concentrationPrompt-QAProbe-qa-c-1` body `{"value":{"promptId":"qa-c-1","targetName":"QAProbe","spellName":"QA Probe Concentration","dc":12}}`
3. Witness the CONTROL leg live: both overlays mount instantly on the mounted tab — `.dsp-overlay` ("QAProbe must make a Death Saving Throw." + Roll Death Save/Cancel) and `.cnp-overlay` ("…CONSTITUTION saving throw to maintain concentration on QA Probe Concentration. DC 12" + Roll Con Save/Dismiss). Handler + payload rendering are correct (control PASS).
4. Reload the page (navigate to `http://localhost:5173/`), re-select **test-campaign**.
5. Probe the DOM: `!!document.querySelector('.dsp-overlay')` → `false`, `!!document.querySelector('.cnp-overlay')` → `false`.
6. Navigate to Initiative, and separately re-select the campaign in the same tab (Campaigns → test-campaign): both censuses stay `false` — no view or seam ever re-mounts them.
7. `GET /api/campaigns/test-campaign/change-data`: `deathSavePrompt-QAProbe` and `concentrationPrompt-QAProbe-qa-c-1` are BOTH still present with their armed payloads (data survives, consumer does not).
8. Console (`level:error`): zero messages — the failure is completely silent.

## Expected behavior
Per the owner ruling that produced `56d2db595`: an armed prompt key that exists at the enter-seam snapshot must RE-MOUNT its adjudication modal after a reload (SavePromptModal does this via its mount-time `readCampaignChangeData` adopt at `SavePromptModal.jsx:1057-1110`). A parked death save / concentration check must reappear after reload so someone can adjudicate it — or at minimum drain honestly.

## Actual behavior
After reload + re-select (and after any view navigation or same-tab re-select), zero `.dsp-overlay` / `.cnp-overlay` ever paint while the server keys stay armed indefinitely. The only recovery is a brand-new echo of the same key from another live tab, or a manual DELETE. Silent: no console error, no UI trace.

## Likely location
Confident (code-verified shape + live repro):
- `src/components/common/DeathSavePromptModal.jsx` and `src/components/common/ConcentrationPromptModal.jsx` feed their prompt queue ONLY from the `Subscriber` SSE handler (`Subscriber.jsx` → `subscribeToSSE` in `src/services/ui/sseClient.js`), which fans out live events with NO late-subscriber buffer — the connect-snapshot dispatch in `server/routes/sse.js` lands before these Subscribers mount (identical to the dead face documented for SavePromptModal pre-`56d2db595`).
- Neither file imports `readCampaignChangeData` (`src/services/campaign/changeDataSnapshot.js`) — the adopt lane exists only in `SavePromptModal.jsx`.
- `DeathSavePromptModal`'s mount-side stale re-verdict (`:110-157`) never runs either, since nothing seeds `prompts` — the stale-selfheal lane is itself unreachable post-reload.

## Suggested fix
Mirror the `56d2db595` pattern into both siblings: on mount, `readCampaignChangeData(campaignName)`, scan keys with prefix `change-<campaign>-deathSavePrompt-` / `change-<campaign>-concentrationPrompt-` (result keys too), and seed the prompt queue through the same dedupe (`promptId` identity) the SSE handler uses. The existing cleared-echo/race guards (`resolvedPromptIdsRef`, `deathSaveResult-*` mirrors) already protect against double-rolls. Note `DeathSavePromptModal` will need the adopt BEFORE its HP>0 auto-evict verdict runs so the re-verdict lane stays meaningful. Add reload-replay tests mirroring `SavePromptModal`'s adopt spec.

## Severity
Data integrity risk — in real play, a caster's concentration save or a downed PC's death save parked when any tab reloads silently vanishes from every client while its server key lingers forever (concentration fate never adjudicated, death saves stall); the identical face was owner-ruled a bug for the sibling save-prompt lane.

## Resolution
FIXED 2026-12-01 (bug-fix run).

**What was actually wrong:** exactly the "Likely location" guess — both sibling modals fed their prompt queue ONLY from the `Subscriber` SSE fan-out, `server/routes/sse.js` dispatches the connect snapshot before those Subscribers mount, and `sseClient` keeps no late-subscriber buffer. Neither file imported `readCampaignChangeData`, so the owner-ruled `56d2db595` adopt lane existed only in `SavePromptModal.jsx`. Live repro confirmed first: control leg mounted `.dsp-overlay`/`.cnp-overlay` instantly from decoy POSTs on a mounted tab; after reload + re-select (plus Initiative nav and same-tab re-select) both probes stayed `false` while `GET /change-data` still carried both armed payloads and the console stayed at zero errors.

**What changed:**
- `src/components/common/DeathSavePromptModal.jsx` — extracted the SSE branch's promptId-identity dedupe into a module-level `appendDeathSavePrompt(prev, event, prefix)` (shared by echo + adopt, mirroring `SavePromptModal`'s `appendSavePrompt`); added a mount-time `readCampaignChangeData(campaignName)` adopt that scans `deathSavePrompt-*` snapshot keys (non-null object values only), re-wraps them as `change-<campaign>-…` events, and seeds through the SAME gate. The adopt effect is DECLARED BEFORE the HP>0 stale re-verdict effect so replayed prompts still ride that lane (stale revived-target prompts auto-evict; genuine parked saves re-surface answerable). Both rulesets share this one common/ component (App.jsx mounts it once).
- `src/components/common/ConcentrationPromptModal.jsx` — same mirror: `appendConcentrationPrompt(prev, event, prefix)` (keeps the per-promptId key-suffix target derivation + promptId dedupe) + identical mount-time adopt scanning `concentrationPrompt-*`. No evict lane here, so no ordering constraint.
- Existing sibling tests `DeathSavePromptModal.stale-mount-recheck.test.jsx` and `DeathSavePromptModal.gm-cancel.test.jsx` — mock `changeDataSnapshot` to an empty snapshot so their exact fetch-count/once-mock censuses stay byte-exact (the adopt GET is not their seam).
- New regression tests mirroring `SavePromptModal.reload-replay.test.jsx`'s conventions: `DeathSavePromptModal.reload-replay.test.jsx` (4 specs) + `ConcentrationPromptModal.reload-replay.test.jsx` (5 specs, incl. key-suffix target derivation): armed snapshot key mounts the overlay with ZERO SSE events and is answerable; null/non-prompt snapshot entries seed nothing; a live-mounted prompt is not doubled by the later adopt; rejected reads stay silent and the live lane remains.

**Verification:**
1. `npx vitest run` on both new files — 9/9 pass.
2. `npx vitest run src/components/common/` — 84 files / 703 tests pass (incl. the untouched-by-behavior stale-recheck/gm-cancel/roll-single-write lanes); `npx vitest run src/App.` — 22 files / 153 tests pass.
3. `npm run lint` — zero warnings; `node .opencode/plans/no-timers-guard.mjs` — OK (no timers added; the adopt is a promise effect).
4. Live re-verify (dev pair, inline `CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter'`, Playwright on :5173):
   - Post-fix reload + re-select with both decoy keys still server-armed: `.dsp-overlay` ("QAProbe must make a Death Saving Throw.") AND `.cnp-overlay` ("…CONSTITUTION saving throw to maintain concentration on QA Probe Concentration. DC 12") BOTH remount.
   - Resolution from the re-adopted modals: Dismiss (concentration, promptId-scoped clear) then Cancel (death save) drain both overlays with no double-prompt; `GET /change-data` afterwards shows the whole prompt family ABSENT (the mirror-gated clear lanes fired honestly).
   - Live (non-reload) path intact: fresh decoy POST onto the mounted tab mounts `.dsp-overlay` instantly via the SSE echo; Cancel drains it.
   - Shared-adopt sanity: a three-family reload (death + concentration + generic `savePrompt-*`) replays all three overlays at the select seam with `spCount: 1` (no duplicates) — the generic SavePromptModal lane unchanged.
   - Console `level:error` census across the session: 0 messages.
5. Cleanup: Admin clears (headless twin `POST /admin/clear-change-data` + `/admin/clear-log`) after final browser close → change-data `{}`, log `[]`, store files ABSENT on disk (data dir back to the 10-file baseline); decoy keys all drained; dev pair killed by PID, ports 80/5173 dark.

**Pitfall learned (durable):** the two sibling overlays are independent fixed-position overlays, so `.cnp-overlay` stacks over `.dsp-cancel-btn` and intercepts its clicks — answer the concentration modal FIRST, then the death-save one (same overlay-dwell drain discipline as the `.sp-overlay`-over-`.popup-modal` law).
