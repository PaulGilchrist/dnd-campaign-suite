# fixpass #1192 — S173: Mantle of Majesty activation-semantics census

**Queue line:** S173 (test-maintain-bugs.md:72) — [#1186 follow-on], census-first. Fixpass #1192, 2026-12-23.
**Method:** book-verify → census at current bytes → verdict. **ZERO files edited** (verdict: keep-with-evidence; the two residual faces are outside the grant lane and feature-sized — see Follow-ons).

---

## 1. Book cite (web-verified, two independent 2024-PHB mirrors)

**Mantle of Majesty** — 2024 PHB, Bard, College of Glamour, level 6 (dnd2024.wikidot.com/bard:college-of-glamour + aidedd.org/en/bard-2024#glamour, identical text; #1186's record :84-88 web-verified the same):

> "You always have the *Command* spell prepared. As a Bonus Action, you cast *Command* without expending a spell slot, and you take on an unearthly appearance for 1 minute or until your Concentration ends. During this time, you can cast *Command* as a Bonus Action without expending a spell slot."

Three grant faces: **(1)** always-prepared Command · **(2)** activation: bonus action → free Command + unearthly appearance, 1 min or until Concentration ends · **(3)** at-will-while-active: free Command casts (bonus action) during the appearance. No counter pool, no per-rest limit anywhere in the text.

Supporting book fact: **Command (2024) is Instantaneous, NO concentration** (`public/data/2024/spells.json` index `command`: `"duration": "Instantaneous", "concentration": false` — matches the 2024 PHB). Consequence: recasting Command cannot end the mantle's concentration → the at-will lane genuinely supports unlimited casts while active.

## 2. Census trace (current bytes, content-grep located)

**Disk row:** `public/data/2024/classes.json` Bard → majors College of Glamour → "Mantle of Majesty" lv6: `{ type: 'free_spell', spell: 'Command', freeCasts: 'at_will_while_active', action: 'bonus_action', duration: '1_minute', concentration: true, casting_time: '1 bonus action' }`. Glamour `spells[]` also lists Command lv1.

**Collection:** `automationInfoBuilder/spell.js` free_spell handler (:4-47) passes the row through; `recharge: auto.recharge || ''` (:36 — #1186's honest-absence guard); `freeCasts` passes through at :42. Router (`automationRouter.js` :21/:31, casting_time '1 bonus action') → **bonusActions** bucket. `automation/index.js:325` dispatches `free_spell: handleSpellCast`.

**Activation (how the holder obtains the lane):** click "Mantle of Majesty" in bonus actions → `useCharActionsAutomation.js` :579 charges the **bonusAction** economy slot (`bucketForAction`, :589 reads casting_time/action) → `spellCastHandler.js` `isMantleOfMajestyCast` (:503-504: name + `free_spell` + truthy concentration) → `handleMantleOfMajesty` (:86-130):
- already-active → refusal popup, **zero writes** (no refresh abuse);
- stamps `activeBuffs += { name: 'Mantle of Majesty', effect: 'mantle_of_majesty' (write-only by design), duration: '1_minute' }`;
- arms the G2 **backstop**: `addExpiration(remove_active_buff 'Mantle of Majesty')` with `clauseDurationClock('1_minute')` → `{ rounds: 10, until: 'combat' }` (owner duration law: 1 min = 10 rounds, combat-class marker; finite count, no Infinity);
- `addConcentration(combatSummary, name, 'Mantle of Majesty', saveDc)` — **concentration is the primary ender**;
- logs `ability_use`. Activation is **slotless BY CONSTRUCTION** (never consults the gate — #1186 record :89-91, still true).

**At-will-while-active (the grant lane proper):** `spellPreparationService.js` FREE_CAST_CHECKS index 10 ("gate #11", :565-566): `activeBuffFreeCast(playerName, spellName, 'activeBuffs', active => active.some(b => b.name === 'Mantle of Majesty') && spellName === 'Command')` — case-exact buff name, Command only, **unlimited** (no counter, no uses, no latch). `resolveFreeCastPayment` (:600-606) intersects caller flag × live re-query; a refuted flag is loud + consumed normally (B5-13 shape).

**The counter channel stays dark (#1186 control):** the row declares no recharge; the builder emits `recharge: ''`; `rechargeEntryGrantsCast` (:101-105) bails on falsy `entry.recharge` → **no phantom free-Command pool without the mantle**. The `freeCasts: 'at_will_while_active'` string has **zero production value-consumers** (grep: data + tests + comments only) — it is descriptive authorship; enforcement is the buff-name gate. The row's own scan path (`checkFreeCastEntry` via bonusActions, check #9) returns `undefined` (no pool, no `_Mantle_of_Majesty_freeCast` array writer exists) → falls through to gate #11. Scan-order interleave (majesty before the spent specialActions tracker) pinned in `spellPreparationService.uncovered.isFreeCastAuthorized.test.js:350`.

**What ends the mantle (first seam wins):**
1. **Concentration ends** (primary — save fail / manual break / replace / rest): `createConcentrationHandlers.js` :168/:180 → `cleanupConcentrationEffects(caster, 'Mantle of Majesty', …)` → `cleanupBuffsByName` (concentrationService.js:499-523) removes the unattributed same-name buff → gate #11 denies → Command reverts to paid. Rest path: `clearAllConcentrations` :47 same call.
2. **10-round backstop** at initiative seams (`until: 'combat'` → new initiative roll / short rest / long rest, whichever first — owner duration ladder).
3. **Board-clear/rest seam**: `clearAllExpirationEffects.js` `buildSelfBuffClearUpdates` (:37-52) keeps ONLY Mage Armor/Death Ward (8-hour buffs) → the 1-minute mantle buff is dropped; the legacy `mantleOfMajestyActive` flag is cleared defensively at the same seam (:22/:42 — cross-module defensive clear, not this lane's producer).

**Always-prepared face (book grant 1):** `spellCalc2024.js` :113-150 — "Add subclass (major) spells as always prepared": Glamour `majors[].spells` (incl. Command) → `prepared: 'Always'`. ✓

**No fabrication found:** the lane grants exactly activation + at-will-while-active free Command; nothing more (post-#1186 the pool is dead), nothing extra (no uses, no latch, no duration beyond the book's 1 minute, re-activation refused).

## 3. VERDICT

**KEEP-WITH-EVIDENCE — the grant lane implements the book grant correctly.** Activation (bonus action, slotless by construction, appearance + concentration + finite 10-round combat-class backstop, no refresh) and at-will-while-active (case-exact Command-only free-cast gate while the buff lives; unlimited; ends with concentration / backstop / board-clear) match the book text face-for-face. The #1186 guard left the designed lanes intact: no behavior gap, no phantom pool, no missing book benefit **inside the grant lane**.

**No fix applied** (census-first discipline: no proven book divergence IN the grant lane → no Class B/C work). Two residual faces sit OUTSIDE the grant lane and are feature-sized → owner short-list (Follow-ons), per the charter hard gates (feature-sized builds; shared spell-cast pipeline semantics).

## 4. Fix

**NONE.** Zero files edited. No data migration, no code change, no pin work owed by this pass.

## 5. Pins flipped/added

**None.** The existing pins are strongest-form and were verified at current bytes (not flipped — nothing changed):
- `spellCastHandler.majesty.test.js` — activation contract: exact buff stamp, backstop `{rounds: 10, until: 'combat'}`, concentration at saveDc, already-active zero-write refusal, code-stamped '1_minute' regardless of automation extras, gate discrimination (wrong name / not-free_spell), DC fallbacks, null-summary + non-array-buffs faces.
- `spellPreparationService.isFreeCastAuthorized.test.js` — gate #11: buff-present Command allow / absent deny / case-exact name / off-spell deny; disk drift-throw guards on the row (`freeCasts !== 'at_will_while_active'` → load error, :92-95); #1186 recharge-honesty section (:366-386: `recharge: ''` authorizes NOTHING, declared recharge grants).
- `automationInfoBuilder/spell.test.js` :452-496 — the majesty builder envelope pins `recharge: ''` + declared passthrough control.
- `spellPreparationService.uncovered.isFreeCastAuthorized.test.js` :350 — majesty (#11) precedes the spent specialActions tracker (#12).

## 6. RAW vitest numbers (scoped controls, current bytes, zero edits)

```
npx vitest run spellCastHandler.majesty.test.js \
  spellPreparationService.isFreeCastAuthorized.test.js \
  automationInfoBuilder/spell.test.js \
  spellPreparationService.uncovered.isFreeCastAuthorized.test.js

Test Files  4 passed (4)
     Tests  41 passed (41)
  Duration  700ms
```

Lint: **N/A — zero files edited** (no affected source files; the only file written by this pass is this record).

## 7. Follow-ons (report, don't touch)

1. **[Owner short-list — feature-sized, shared pipeline] The "as a Bonus Action" casting-time face is not modeled.** The book's at-will casts are bonus actions; the app's Command casts keep Command's own casting time (**Action** — correct for the spell itself; the bonus-action face belongs to the feature grant). With `enforcement.actionEconomy` ON (default OFF — canTakeAction.js:37), the free cast charges the **action** bucket (`classifyBucket(spell)` at the `useActionSpellMetamagic.js` :240/:290/:403/:439 charge sites), not the bonus-action bucket. Implementing a per-feature casting-time override for granted casts is a feature-sized build in the SHARED spell-cast/economy pipeline (hard gate #2 + #5) — the app's existing "change casting time to bonus action" mechanism is Quickened Spell metamagic (sorcery-point based, a different lane). Owner ruling required; NOT auto-dispatchable. Note the activation itself IS correctly a bonus action (row casting_time + `bucketForAction` charge, useCharActionsAutomation.js:579/:589).
2. **[Owner short-list — feature-sized, UX bundling] Activation does not bundle the first Command cast.** The book's activation sentence casts Command AND takes the appearance in one bonus action; the app splits them (activation stamps the appearance; the holder then casts Command — still slot-free via gate #11, available immediately). Granted SCOPE is identical (no lost or extra benefit); bundling would require a target-selection modal inside `handleMantleOfMajesty` — a build, not a minimal fix. Report-only.
3. **[Informational — closed by this census] `freeCasts: 'at_will_while_active'` is descriptive-only** (zero production value-consumers; enforcement is the buff-name gate). Kept as authorship truth + drift-throw guard; no action needed.
4. **[Informational] #1186 follow-on #3 (fixpass-1186 record :210-214) is now ANSWERED by this census** — the at-will half (check #11) was verified untouched and correct; S173 can be marked resolved.
