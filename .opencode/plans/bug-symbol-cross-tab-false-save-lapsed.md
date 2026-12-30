# bug-symbol-cross-tab-false-save-lapsed

### Summary
In the cross-tab Symbol player-save flow (GM triggers the glyph on one tab; the PLAYER answers the save on another — the realistic flow fix `0aeb27f4a` explicitly targeted), the answering tab stamps a **false** `save_lapsed` audit row claiming "effect not applied, no chooser available," even though the modal tab consumes the save and applies the effect (attributed verdict row + hp_change damage both land, and the GM tab's SymbolTriggerModal shows the outcome). The campaign log ends up self-contradictory.

### Steps to reproduce
1. In **test-campaign**, on the GM tab (tab 0), open DivinationWizard's sheet and cast **Symbol** (the 2024 fixture carries it after the sanctioned surgery; any armed glyph works — Death was used). Confirm the glyph arms (card badge "Symbol: Death — Armed").
2. On the GM tab, open **Initiative**. Click the caster's "Symbol: Death — Armed" badge → the trigger picker opens (13 creature checkboxes). Select one **player** target (e.g. "ElderPaladin, 100% HP") → press **"Trigger glyph (1)"**.
3. The GM tab's SymbolTriggerModal now shows *"Symbol (Death) — Waiting on 1 player save — prompts wait indefinitely."* Leave it open (do NOT click Done).
4. On a **second tab** (tab 1) in the same campaign — standing in for the player answering on their own device — the save-prompt modal appears: *"Saving Throw Required — ElderPaladin must make a CON saving throw. DC 19."*
5. On tab 1, press **"Roll Save"** (it resolves, e.g. SAVE SUCCESS 29 vs DC 19), then press **"Done"**.
6. Observe the campaign log (`GET /api/campaigns/test-campaign/log`) and both tabs.

### Expected behavior
The save resolves once, cleanly. Because the modal tab's SymbolTriggerModal is alive and consumes the save (it applies the glyph effect and shows the outcome), there should be **no** `save_lapsed` row — or at minimum no row asserting the opposite of what happened. The log should carry the attributed verdict (`save_result` success:true) and the effect (`hp_change`), with no contradicting lapse claim.

### Actual behavior
The log carries a self-contradictory cluster for the same save:
- row 9: `automation` / `symbol_triggered` — "DivinationWizard's Symbol (Death) is triggered! …"
- row 10: `save_result` `success: null` — "ElderPaladin must make a CON save (DC 19) …" (the pending booking row)
- **row 11: `automation` / `save_lapsed`** — *"ElderPaladin's CON save (DC 19) against DivinationWizard was resolved from another window — the DivinationWizard awaiting it lapsed (**effect not applied, no chooser available**)."* · reason: *"save resolved from another live window — awaiting effect chain parked on that page"*
- row 12: `save_result` `success: true` — "ElderPaladin succeeded on CON save against Symbol (Death)." (the attributed verdict)
- row 13: `hp_change` — ElderPaladin `currentHp 196 / maxHp 224` (28 necrotic = the Death glyph's half-on-success)

Row 11's three claims are all false: the effect **was** applied (row 13 + the GM tab's modal outcome text *"ElderPaladin takes 28 Necrotic from the Death glyph (half — the save succeeded)"*); a chooser **was** available (the GM tab's SymbolTriggerModal drained to "All saves resolved" with the outcome); and the awaiting chain did **not** lapse — it consumed the save. The false row is stamped *before* the true outcome (row 11 precedes rows 12–13), because the answering tab's Done seam runs the consumerless check synchronously before dispatching the save-result.

### Likely location
`src/services/automation/common/savePrompt.js` — `resolveConsumerlessSavePrompt` (≈:510) and the page-local registry `const liveSaveListenerIds = new Set()` (≈:227). The liveness guard `if (liveSaveListenerIds.has(promptId)) return;` is **page-local**: the SymbolTriggerModal calls `registerLiveSaveListener(promptId)` only on the tab where the modal is mounted (the GM tab, tab 0 — `SymbolTriggerModal.jsx` ≈:151-164). When the player answers on a different tab (tab 1), tab 1's registry does not contain the promptId, while the campaign-level `pendingSaveListenerPrompts` book does (stamped by `createSaveListener` at trigger time). Tab 1 therefore concludes "no live consumer" and stamps the lapse pair — blind to the modal on tab 0 that is about to consume the save. (Confident on the mechanism: the "from another window" copy branch proves the answering tab saw the foreign `ownerTab` marker yet still stamped "effect not applied.")

This is a residual gap of fix `0aeb27f4a`: that fix made cross-tab answers **resolve** (the effect now applies — rows 12–13 prove it; before the fix they orphaned at `success:null` forever), but it did not stop the answering tab from also stamping the false `save_lapsed` beside the real application. It is the cross-tab twin of the already-fixed same-page phantom (bug-aoe-live-save-stamped-reload-lapse), whose `registerLiveSaveListener` shield only works when the modal and the answer share a page.

### Suggested fix
The consumerless guard needs a **cross-tab** liveness signal for prompts whose live consumer is a modal parked on another tab — the page-local `liveSaveListenerIds` cannot see it. Investigation needed to pick the cleanest signal; candidate directions:
- A **campaign-level** "modal consumer alive" marker that the SymbolTriggerModal sets on mount and clears on unmount (and that `resolveConsumerlessSavePrompt` consults before stamping the lapse). Note `pendingSaveListenerPrompts` membership alone is insufficient — it is booked at trigger time and not cleared when the modal unmounts, so it can't distinguish "modal still mounted on some tab" from "modal gone."
- Or have the modal tab **claim** the prompt (mark it consumer-claimed) at trigger time so the answering tab's consumerless lane stands down for claimed prompts.
- Or suppress the `save_lapsed` row whenever the prompt carries a live-listener booking, accepting a slightly less precise lapse audit in exchange for never contradicting a real application.
Whichever route, the fix must keep the genuine reload-lapse behavior intact (a save answered after the modal page truly died must still write the honest lapse pair) — verify both legs.

### Severity
**Data integrity risk.** Live game state is correct (the glyph effect applies, damage is dealt, the conditions/HP are right) — but the persistent campaign log is the authoritative audit trail, and a row asserting the opposite of what happened ("effect not applied, no chooser available" when 28 damage was dealt and the outcome chooser was shown) is a false record. Any GM or future review of whether the glyph landed is misled by the contradiction. This is squarely the Class D log-row-honesty family: a `save_lapsed` row must make the same claim the outcome rows make, not contradict them.

### Related observation (needs a ruling — NOT filed as part of this bug)
A **single-tab** variant exists but is murkier: if the GM clicks **"Done"** on the SymbolTriggerModal *while a save is still pending* (the modal says "prompts wait indefinitely" yet offers Done), then answers the save on the same tab, the save_result row orphans at `success:null` and the lapse row is stamped with the **"resolved after a page reload"** copy — but no reload occurred (the cause was closing the modal, which unregistered the live listener on the same page). Here "effect not applied" is genuinely true (no modal left to consume), so the row is half-right, but the "page reload" attribution is false and the verdict row is orphaned. Whether closing the modal while a save is pending is a supported "abandon the wait" action or a gap is a semantics question — recorded here for the fix workflow / owner, not filed as a confirmed break.