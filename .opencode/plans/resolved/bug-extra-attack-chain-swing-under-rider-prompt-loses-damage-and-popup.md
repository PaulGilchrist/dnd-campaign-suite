# Bug: Extra Attack chain swing advanced under a rider overlay silently loses its damage commit and its staged popup

## Summary

On the dual-ruleset board, a multi-swing Attack-action chain (2024 Extra Attack) whose swings interleave with rider overlays (Charger feat chooser + Shield Master save prompt) loses exactly one swing per ride: a swing whose attack roll lands while a rider overlay is mounted never presents its staged HIT/Done popup and its weapon damage is never committed — the log honestly records the HIT roll but no damage/`hp_change` pair ever appears for it. Reproduced 2/2 against two different live targets with a riderless control in the same session.

## Steps to reproduce

Start: dev pair (`CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter' npm run dev`), UI on :5173, in test-campaign, Initiative view, board = 15-PC skeleton (EvasiveFighter lv18 2024 Battle Master, feats Charger + Shield Master; FixtureFighter5e lv6 5e as control).

Ride A (dead target, first witness):
1. `+ Monster` → select Goblin → `Spawn 1× Goblin`.
2. Arm EvasiveFighter via `select[aria-label="EvasiveFighter target"]` → Goblin.
3. EvasiveFighter sheet → Glaive HIT chip (`+9` in `.attacks .clickable`).
4. Swing 1 of 3 MISS (d20 4) → click `Done` on the staged popup.
5. Swing 2 of 3 staged HIT appears → click `Done` → the **Charge Attack chooser** mounts (sp-overlay).
6. Click `Cancel` on the chooser.
7. Observe: the Shield Bash STR save prompt arms and in the same tick Swing 3's attack roll lands in the log — but NO Swing 3 popup ever renders and no further Done is possible. Finish the save chain (Roll Save → Done → Push/Prone chooser → Apply).
8. GET `/api/campaigns/test-campaign/log`: 2 glaive HIT rows, exactly 1 damage row + 1 `hp_change` row.

Ride B (live target, attribution census — 2/2 reproduction):
1. `+ Monster` → search `Ogre` → `Spawn 1× Ogre` (68 HP).
2. Scoped PATCH `/api/campaigns/test-campaign/combatSummary` `{"value":{"round":2}}` to re-arm the Extra-Attack turn latch.
3. Arm EvasiveFighter → Ogre; sheet → Glaive HIT chip.
4. Swing 1 of 3 HIT → `Done` → Charge chooser mounts (no damage face yet).
5. `Cancel` the chooser → damage 10 lands for Swing 1 (Ogre 58/68 ✓) but in the same flush Swing 2's HIT roll row lands and **no Swing 2 popup ever renders** (5 consecutive 400 ms censuses show `popup:null` while the Shield Bash prompt is mounted).
6. Roll the save → failed → effect chooser → `Skip`; Swing 3's popup finally stages (roll row had already fired at chooser-open time); `Done` commits 12 (Ogre 46/68); Dismiss the second Shield Bash prompt.
7. Board truth: Ogre **46/68 after 3 recorded HITs** — one hit's damage (~10–14) silently never applied; the log has 3 `roll` HIT rows but only 2 damage + 2 `hp_change` rows.

Control (same session, same board): FixtureFighter5e (5e, no feats/riders) Longsword chain: both staged HITs showed Done popups and each committed its own damage + `hp_change` row (2/2 — clean).

## Expected behavior

- Every swing of the chain presents its own staged HIT/Done popup and commits exactly one damage + `hp_change` pair per HIT (the `useExtraAttackChain.js` head comment's own doctrine: "the log must never assert attacks that never resolve"; the KA-era fix law: one row per attack, damage commits synchronously on Done).
- The next swing must never roll/advance while a rider overlay (chooser or save prompt) is mounted — documented OVERLAY DWELL DRAIN ORDER law.

## Actual behavior

- The chain's drain watcher advances (fires the next swing's `rollAttack`) while the Shield Bash save prompt is armed: Ride B Swing 2 roll row `1796238270663` lands 7 ms after the prompt arm row `…656`; Ride A Swing 3 roll row `1796237986316` lands 11 ms after the prompt arm `…305`.
- That under-prompt swing's staged popup NEVER renders (census `popup:null` throughout the prompt dwell) and its damage is never committed — 3 HIT rows vs 2 damage/hp pairs (Ride B), 2 HIT rows vs 1 pair (Ride A). The Goblin ride masked the HP loss (target already at 0); the Ogre ride proves real silent HP undercount (46/68 instead of ~30s).
- Swing 3's roll row (Ride B, `1796238324534`) also fired 18 ms after the effect chooser opened (`…516`) — that time the popup survived until the chooser drained, so the advance-under-overlay class fires on chooser↔prompt transitions too.
- Zero console errors — completely silent.

## Likely location

The drain watcher in `src/components/char-sheet/useExtraAttackChain.js` (lines ~143–171): it advances on transitions of `[popupHtml, sheetModalMounted, chainPromptArmed]`. The Shield Bash save prompt is produced by `createSavePrompt` outside whatever sets `chainPromptArmed` for this seam (or arms after the watcher's transition fires), so the moment the Charge chooser unmounts the watcher sees a not-dwelling frame, advances (staging the next swing's roll under the prompt that is arming at the same time), and the staged popup's `popupHtml` write is lost/overwritten — leaving an uncommitted swing whose Done face never existed. The commit stash side lives in `useAttackDamageResolution.js`. Confirmed-by-observation: the bug needs (a) multi-swing chain AND (b) a rider overlay mounted at a Done; a riderless chain and (per prior-run law) single-attack shield-bash chains are clean. Investigation needed to see which state write (`chainPromptArmed` producer) misses the Shield Bash chooser/prompt family and why the staged popup for the advanced swing is never mounted (popupHtml clobber vs `popupSeen` bookkeeping in `stageNextSwing`).

## Suggested fix

First read `useExtraAttackChain.js`'s `chainPromptArmed` producer (passed in from `CharActions`/`useCharActionsAttackHandlers`) and enumerate which overlay families flip it — the Shield Bash prompt/chooser family evidently does not gate it at the exact Done→arm seam. Then either (1) gate `stageNextSwing` on a hard "no chain-owned overlay mounted" re-read at roll time (not just the effect-transition snapshot), or (2) make the drain condition include the save-prompt/chooser overlay DOM/store state the same way the KA dwell-order law models it, so a swing can never roll between `prompt arm` and `chooser mount` transitions. Regression test: 3-swing chain, Done on swing k mounts a chooser; assert no swing k+1 roll row fires until ALL chain overlays drained AND swing k+1's popup is mounted with a commitable Done.

## Severity

Data integrity risk — a landed attack's damage silently vanishes from both the board state and the log ledger (no console trace), and the log keeps asserting HITs that never resolved, violating the chain's own stated doctrine. HP undercount on live monsters (and, symmetry aside, PCs using the same feat-chain lanes) is directly gameplay-relevant.

## Resolution

**FIXED 2026-12-02 (fixer subagent run, HEAD `e2efdd325`).**

**What was actually wrong** (refines the "Likely location" guess): the diagnosis pointed at `chainPromptArmed` missing the Shield Bash family and at a `popupHtml` clobber — the clobber was real, but the *trigger* lived one line earlier in the same watcher. The `commitPendingSeen` bridge ("the drain extends across the commit's own faces") stamped itself true on **any dwelling frame after Done** — including the Charger chooser mount, which (EF fixture law) happens **before** the weapon damage commits. So by the time the chooser was Cancelled, the bridge already read "commit seen"; the Cancel frame — popup null (chooser unmounted), no sheet modal, `chainPromptArmed` still false (the Shield Bash STR prompt arms ~7 ms later, async) — passed every gate, and `advanceOrFinish()` fired the next swing mid-commit. The new swing's staged-popup write then collided with the commit's own pending damage face (which mounts and is auto-retired under the arming prompt), so the swing's popup never mounted and its damage never committed. The drain-surface *membership* (`chainPromptArmed` attacker/target predicate) was NOT the defect — the prompt correctly flips it a beat later; the watcher simply advanced in the beat before.

**The fix** (one predicate, one file — `src/components/char-sheet/useExtraAttackChain.js`): the bridge is now satisfied ONLY by the commit's real damage-applied result face — `chain.commitPending && popupHtml?.damageApplied === true` — never by a rider chooser/save-prompt dwell. This is exactly the predicate CharActions' damageApplied auto-retire law already proves is observable on a mounted frame (the staged Done-pending face carries `autoDamage` but never `damageApplied`), so no new state, no cross-hook plumbing, no timers. On a rider chain the Cancel-drain frame now holds (no damage face yet ⇒ bridge unsatisfied); the next swing stages only after the damage face mounted AND every commit overlay drained. Two earlier designs were explored and rejected as riskier for the same coverage: a pipeline-in-flight mirror threaded through `useAttackDamageResolution → useCharActionModals → CharActions` (stale-stuck-true risk on abandoned pauses like the attackRiderOptions chooser, whose close never resumes the pipeline) and a dwell-set variant (would stamp the bridge on pipeline-only frames and let the advance fire while the damage popup write is still in flight).
- Dual-ruleset: no twin needed — the chain hook + this bridge are ruleset-agnostic (5e and 2024 lanes both flow through it; the riderless 5e control re-verified live below).

**Verification**

- Live repro, PRE-fix (test-campaign, :5173, exactly the Steps-to-reproduce Ride B): Ogre spawn 68 HP, EF glaive chain — after Charger Cancel the Swing-2 roll row `1796240021506` landed **8 ms** after the Shield Bash arm row `…021498`, census `.popup-modal` = null throughout the prompt dwell, and the run finished **3 HIT rows / 2 damage / 2 hp_change, Ogre 37/68**; zero app console errors (only harness-attributable ones).
- Live re-verify, POST-fix (same rig, round-PATCH re-arm): every swing presented its own staged Done popup (`Swing 1/2/3 of 3 ✓ HIT` each witnessed) and committed its own pair — run ledger **3 attack rows → 3 damage rows → 3 hp_change rows, Ogre 68 → 29** (12+16+11 = 39, exact). The Cancel seam census showed NO extra attack row between the chooser unmount and the prompt chain (old signature dead). The full rider sequence exercised Charger Cancel + two Shield Bash STR prompts + a Push chooser Apply — all drained to zero overlays, console 0 errors.
- Adjacent sanity (riderless control): FixtureFighter5e lv6 Longsword 2-swing chain — both swings staged Done popups and committed hit-for-hit (2 hits → 2 damage → 2 hp; Ogre 29 → 19 → 11). Plain-path behavior byte-clean.
- Regression test (new): `src/components/char-sheet/useExtraAttackChain.rider-commit-bridge.test.jsx` — 3 pins: (1) lv18 3-swing chooser-Cancel seam never advances before the damage face mounts, next swing stages only after the full rider chain drains, ordinals `swing 2 of 3`/`3 of 3` intact; (2) a chooser-only dwell never satisfies the bridge; (3) the grant row still rides the first ADVANCE. `npx vitest run` on it: 3/3 pass.
- Touched folder: `npx vitest run src/components/char-sheet` → **638 files / 5521 tests all pass** (includes the original `useExtraAttackChain.test.jsx` suite — the rider-chooser + save-prompt-hold pins pass unchanged because they resolve via DAMAGE_POPUP dwell).
- `npm run lint` → zero warnings. `node .opencode/plans/no-timers-guard.mjs` → OK (48 sites, all benign).
- Exit cleanup: Admin panel clears (in-app `DeleteConfirmModal` — `Yes, Clear Change Data` / `Yes, Clear Log`) → GET change-data `{}`, log `[]`, browser closed after.

**Files changed:** `src/components/char-sheet/useExtraAttackChain.js` (fix + comment) · `src/components/char-sheet/useExtraAttackChain.rider-commit-bridge.test.jsx` (new regression test).

