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
