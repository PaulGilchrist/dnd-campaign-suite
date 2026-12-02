# Bug: feat daily free casts escalate to the caster's highest slot level (Shadow Magic False Life cast FREE at level 5 for 30 temp HP)

## Summary

Once-per-long-rest feat free casts (`free_spell` automation entries with `perSpellTracking` or `recharge`, e.g. 2024 Shadow Magic granting False Life/Invisibility, Magic Initiate's "Level 1 Spell") are authorized at ANY upcast level. On the warlock fixture — a NO-CHOICE caster whose popup defaults the "Cast at Level" selector to its only slot tier (5) — the spell-detail popup simultaneously shows "Free Cast — no spell slot consumed" and Level 5 selected, and the cast LANDS at level 5: 30 temp HP (`2d4 + 24`) for zero slot cost. The app's own CLA-312 law (SpellDetailPopup.jsx:297-299) states free casts are "fixed to their base level" and a higher upcast selection must revoke the free-cast affordance — it doesn't revoke, and the payment lane honors the escalated level.

## Steps to reproduce

1. In `test-campaign`, open character `HexWarlock` (2024 Warlock lv20, feats incl. Shadow Touched; `computedStats.automation.specialActions` carries `{"type":"free_spell","spell":["False Life","Invisibility"],"name":"Shadow Magic","uses":1,"recharge":"long_rest","perSpellTracking":true}`).
2. On the sheet, click **False Life** in the Actions (`.attacks`) spell section to open the spell-detail popup.
3. Observe the popup body: the "Cast at Level:" selector has **Level 5 pre-selected** (row reads `Level 5 · 2d4 + 24 · 4 slots`) AND a line `Free Cast — no spell slot consumed` renders beneath it.
4. Press **Cast Spell** (no target needed; it commits immediately).
5. Check the campaign Log and the runtime store.

## Expected behavior

A feat's once-per-rest free cast resolves at the spell's BASE level (False Life level 1: `2d4 + 4` → max 12 temp HP). Per CLA-312's own comment, selecting a higher upcast level must REVOKE the free-cast authorization (offer slot payment or clamp to base). The Log `spell` row should read `spellLevel: 1`.

## Actual behavior

The cast commits at the selected slot level, free:

- Log `ability_use`: `note: "Shadow Magic free cast of False Life — no spell slot consumed. False Life is spent this way until your next Long Rest."`
- Log `spell` row: **`spellLevel: 5`**
- Log `hp_change`: `delta: 30, isTempHp: true, note: "False Life (2d4 + 24)"` — the level-5 ladder rung.
- Runtime bucket: `spell_slots_level_5` stays **4** (nothing consumed).

Free-cast authorization at level 5 never revoked (`isFreeCastAuthorized(name, 'False Life', 5, …)` returns true — that's exactly why the popup shows the free row with Level 5 selected). The same ungated branch also serves `recharge` entries (Magic Initiate's "Level 1 Spell [Instance 1]" authorizes Burning Hands identically) and the CLA-252/CLA-308 `perSpellFreeCastAvailable` twins (Phantasmal Creatures, Shadow Arts) — none consult `spellLevel`. On full casters the default selector row happens to be their base tier, so the face only appears when the player manually clicks a higher level — but nothing blocks it there either.

## Likely location

Confident on the mechanism, guessing on the ideal fix site:

- `src/services/rules/spells/spellPreparationService.js` — `checkFreeCastEntry`: only the `uses_expression + usesMax + parseFeatureSpellLevel` branch (:98-105) gates on `spellLevel` (`featureLevel === spellLevel`). The `perSpellTracking` branch (:110-111) and `rechargeEntryGrantsCast` (:114) ignore `spellLevel` entirely; likewise `perSpellFreeCastAvailable` (:136-143).
- `src/components/char-sheet/char-spells/SpellDetailPopup.jsx` — CLA-312 (comment :297-299, `freeCastAuthorized` :305) intends higher-level selection to revoke; the revocation exists only for the Signature/Mastery lanes via their own level checks.
- Payment/exec follows `handleUpcastConfirm`'s `modifiedSpell = { ...spell, level: upcastLevel }` (`src/hooks/combat/useSpellUpcastFlow.js`), so the escalated level is what the heal ladder resolves at.

## Suggested fix

Decide the intended semantics and enforce them at the authorization seam, mirroring CLA-312: when `spellLevel > entry.baseSpellLevel` (the entry's declared spell level, or the spell row's `level` when the entry names a single spell), the feat free-cast checks must not return `true`. Concretely: pass a resolved base level into `perSpellTrackingDecision`/`rechargeEntryGrantsCast`/`perSpellFreeCastAvailable` and deny (`undefined` → keep scanning, or `false`) when `spellLevel` exceeds it — same shape as the `featureLevel === spellLevel` gate at spellPreparationService.js:101. Second belt (display): `SpellDetailPopup` should clamp/disable the "Cast at Level" selector to the free cast's fixed level while the free-cast row is offered (a warlock's popup currently pairs "Free Cast" with "Level 5" by default). Add pins: free cast at base lands level 1; popup renders NO selector (or base-clamped selector) for level-fixed grants; warlock feat-spell popup pays a slot when a higher level is chosen.

## Severity

Data integrity / rules enforcement — a daily resource silently grants highest-tier power for free (30 instead of ≤12 temp HP here; scales with caster level, and the same lane covers every feat/major daily free cast); exploitable by any caster who clicks a higher selector row.

## Resolution

**FIXED 2026-12-02 (fix subagent).** Reproduced live first (HexWarlock → False Life popup: Level 5 · `2d4 + 24` · "4 slots" pre-selected WITH `Free Cast — no spell slot consumed`; cast committed `spell` row `spellLevel: 5`, `hp_change +28` temp (`2d4 + 24`), `spell_slots_level_5` stayed 4, `_Shadow_Magic_False_Life_freeCastCount` → 0).

**Root cause (as diagnosed in the bug file, confirmed):** `checkFreeCastEntry`'s `perSpellTracking` branch and `rechargeEntryGrantsCast` branch, plus the CLA-252/CLA-308 `perSpellFreeCastAvailable` twins, never consulted `spellLevel` — only the `uses_expression` branch had the `featureLevel === spellLevel` CLA-312 gate. The popup then defaulted its "Cast at Level" selector to the caster's first row WITH slots (a warlock's Level 5 tier), pairing it with the free-cast row; the payment seam (`resolveFreeCastPayment`) honored the escalated level because the authorization did.

**Fix (enforced at the authorization seam, mirroring the existing `featureLevel === spellLevel` gate):**
- `src/services/rules/spells/spellPreparationService.js` — new `freeCastGrantPastBaseLevel(entry, playerStats, spellName, spellLevel)`: fixed level = the entry's declared "level N" annotation (`parseFeatureSpellLevel`) or the spell's own base level from the caster's `spellAbilities.spells` rows (spellCalc remaps feat-grant rows onto full DB detail, so `level` is present); unresolvable base (custom entry, spell off the list) cannot prove escalation and stays unguarded. Applied to the `perSpellTracking` branch (returns `undefined` — keep scanning, same shape as the declared-level decline), the `rechargeEntryGrantsCast` branch, the `uses_expression` no-declared-level sub-branch, and `perSpellFreeCastAvailable` (deny → `|| undefined` → keep scanning). `checkFreeCastEntry`/`scanFreeCastEntries`/`perSpellFreeCastAvailable` now thread the `isFreeCastAuthorized` ctx object (lint max-params 5; `rechargeEntryGrantsCast` signature untouched per the arity-unify lock); the pooled-uses branch extracted to `checkPooledUsesEntry` (complexity cap).
- `src/components/char-sheet/char-spells/SpellDetailPopup.jsx` — second belt (display): new module helpers `computeBaseFreeCastAuthorized` + `computeDefaultUpcastLevel` + `isUpcastRowDisabled`; when the base-level grant is live the selector DEFAULTS to the spell's base level (the warlock popup now shows "Level 1 · 2d4 + 4" next to the Free Cast row) and the base row stays selectable even at zero slots there (a NO-CHOICE warlock's lv1 row is slot-disabled — without this the daily free cast becomes unreachable once the player clicks a higher row). Manual escalation re-queries the service at the effective level → the free row vanishes → the cast pays (`handleCast` payload `freeCastAuthorized:false, isUpcast:true`).

**Regression tests (both new, co-located):**
- `src/services/rules/spells/spellPreparationService.featFreeCastBaseLevel.test.js` — disk-derived fixtures: perSpellTracking authorize at row base levels / deny at 5 (the warlock face); Magic Initiate recharge deny past lv1; Shadow Arts passive twin deny at escalated level; spent-counter halt face unchanged; unresolvable-row custom entry stays unguarded; payment seam: a flagged-free lv5 cast is REFUTED loud and pays `spell_slots_level_5` (4→3, latch never touched); free base cast lands `modifiedSpell.level:1` and consumes only the feat latch.
- `src/components/char-sheet/char-spells/SpellDetailPopup.featFreeCastBaseLevel.test.jsx` — component contract: base-level default checked + enabled at zero slots, payload `freeCastAuthorized:true / isUpcast:false`; manual Level 5 click revokes the banner and pays (`upcastLevel:5`); spent counter → no banner, no free default.

**Verification:** `npx vitest run src/services/rules/spells/ src/components/char-sheet/char-spells/` → 130 files / 1251 tests green; `src/hooks/combat` + `src/services/automation` → 800 files / 9202 green; `src/components/char-sheet` → 639 files / 5524 green; `npm run lint` zero warnings. Live re-run (test-campaign, locked dev pair): fresh popup shows Level 1 pre-selected + Free Cast row; **Cast Spell** → log `ability_use` (Shadow Magic free cast) + `spell` row **`spellLevel: 1`** + `hp_change delta 10, note "False Life (2d4 + 4)"`; `spell_slots_level_5` stayed 4; counter consumed to 0. Counter re-armed via scoped PATCH, escalation leg re-ridden: clicking Level 5 removed the "Free Cast" row; the cast then PAID — `spell_slots_level_5` 4→3, `spellLevel: 5` (`2d4 + 24`), feat counter untouched (`null`) — i.e. the revocation-offers-slot-payment semantics, never free-at-5. Adjacent sanity: Burning Hands (recharge lane) popup free at Level 1; Invisibility (lv2 row, no ladder) renders no selector, free row intact. Exit cleanup: browser closed BEFORE both Admin clears (change-data `{}` + log `[]`, disk ABSENT, 10-file baseline), dev pair killed, ports DARK.

**Out-of-scope notes:** the paid direct-cast lane writes no "Expended a level 5 spell slot" `ability_use` row for modal-free self-target casts (pre-existing behavior of that lane, slot itself IS consumed — logged in the log-delta census; not part of this bug). The run-Y backlog items (equal-rung Pact Magic notice suppression, warlock selector collapse) remain open; the base-row-enablement here coordinates with the selector-collapse item's first half.

