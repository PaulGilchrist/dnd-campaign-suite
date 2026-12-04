# Magic Missile dart-popup Confirm commits the full volley UNPAID when the slot was drained mid-dwell (no slotConsumed gate)

## Summary

The magic-missile lane pays at the distribute-popup Confirm (CLA-389, `handleMagicMissileConfirm` → `prepareSpellCast`). When the caster's level-1 slot is at 0 by the time Confirm is pressed — e.g. drained by a concurrent tab/API write while the popup dwells — `consumeBaseSlot` honestly reports `slotConsumed:false`, but `handleMagicMissileConfirm` NEVER checks it and executes the cast anyway: 3 darts roll, damage lands, and zero slot is paid. The app's own refuse-on-unpaid idiom (SP-005/SP-013/SP-095, enforced in the sibling confirm lanes) is missing on this one handler.

## Steps to reproduce

Start: test-campaign, fresh pair, store cleared; DivinationWizard (2024 lv20, knows Globe + Magic Missile).

1. On the DW sheet, cast Globe of Invulnerability (base lv6) and protect ElderPaladin (any ward works; the ward is not load-bearing for this bug — target FeyRanger instead if you prefer).
2. Initiative view: arm DW's card target select (`select[aria-label="DivinationWizard target"]`) to **FeyRanger** (unguarded).
3. Back on the DW sheet, open Magic Missile (`[data-testid="castable-row-magic-missile"]`), press **Cast Spell** (lv1 default). The `.magic-missile-popup` (distribute) opens — verify server `spell_slots_level_1` is still 4 (pay-at-Confirm seam; witness OK).
4. WHILE the popup dwells, drain the slot from another client: `PATCH /api/campaigns/test-campaign/DivinationWizard` body `{"value":{"spell_slots_level_1":0}}` → 200.
5. Observe the popup: the **Cast All Missiles** CTA stays ENABLED, no blocked copy, no adoption of the echo (~700 ms wait).
6. Press **Cast All Missiles**.

## Expected behavior

Either the popup live-adopts the drain and disables/gates the CTA (the resource-pool family law, `12decd2f8`/`87e103f66`: mid-dwell drain re-anchors, stale press REFUSED zero-write), or the commit refuses honestly with no damage ("You have no level 1 spell slots remaining") — mirroring the sibling confirm lanes that gate on `pending.slotConsumed` / `metaCtx.slotConsumed` (`useCustomHandlers.js:29,61,118,264,328,365`; `useTwoStageHandlers.js:38` documents the law: "payment only runs at confirm, so the skip gates read pending.slotConsumed"; SP-005 comment `spellPreparationService.js:1301-1305` exists precisely so handler seams can refuse an unpaid leveled cast).

## Actual behavior

The full volley commits with ZERO payment:

- Log gains `spell` (canonical `Magic Missile` `spellLevel:1`), the dart-ROLLUP row (`missileCount:3, totalFinalDamage:12`), and `hp_change` — `FeyRanger takes 12 damage (77/89 HP)`.
- `spell_slots_level_1` stays **0** (not negative — `consumeBaseSlot` returned false), and NO other slot tier is touched (`s2..s9` byte-unchanged). The engine knew payment failed and cast anyway.
- CTA was render-enabled throughout the dwell (no live adoption on this popup family).

CONTROL (same bucket, zero-slot): a FRESH MM popup with slot1=0 honestly renders lv1 `DISABLED` + `0 slots` and re-anchors the default to lv2 (`08ba70b15` face holds) — the leak is exclusively the open-popup confirm seam.

Reproduced 1/1; cold-state witness: server GET censuses before/after (slot1 0→0, FR 89→77, log tail rows above).

## Likely location

Confident: `src/hooks/combat/useSpellMetamagicFlow/useComplexSpellHandlers.js` `handleMagicMissileConfirm` (:222-254) — it destructures `preparedResult.modifiedSpell/metaCtx` and calls `onExecute` unconditionally, ignoring `preparedResult.slotConsumed` / `metaCtx.slotConsumed`. The payment leaf `consumeBaseSlot` (`src/services/rules/spells/spellPreparationService.js:1035-1058`) is honest (live `getRuntimeValue` re-read, returns false at 0); the guard obligation lands on the caller and only this caller omits it. Secondary (UX, same file/popup): `MagicMissileTargetPopup` never subscribes to slot echoes, so the CTA stays enabled across a mid-dwell drain (the `52e60a1aa` adoption law covers SpellDetailPopup only).

## Suggested fix

In `handleMagicMissileConfirm`, after `prepareSpellCast`, mirror the sibling idiom: when `!preparedResult.slotConsumed && !preparedResult.freeCastUsed` (a leveled cast that could not pay), do NOT `onExecute`; show the shared blocked-copy (`sp-note`/`.resource-pool-blocked` vocabulary) or a refusal popup + honest `automation` row, and keep the popup open for re-selection. Optionally also thread the `targetEffects`/slot echo adoption (the read-only `useRuntimeValue` trigger pattern) into the dart popup so the CTA disables live. Check the other `handle*Confirm` callers of `prepareSpellCast` in the same file for the same missing gate (`handleAnimalFriendshipConfirm` :212 dispatches identically without checking slotConsumed).

## Severity

Data integrity risk — a leveled spell commits with full damage and zero resource cost whenever the payment state changes (or is raced) mid-popup; slot accounting silently lies for that cast, and any tab with a stale open popup can fire free volleys.
