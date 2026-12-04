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

## Resolution

**FIXED 2026-12-03.** The diagnosis in "Likely location" was confirmed exactly: `handleMagicMissileConfirm` called `prepareSpellCast` and dispatched `onExecute` unconditionally, ignoring the honest `slotConsumed:false` from `consumeBaseSlot`, while every sibling confirm seam carries the SP-005 refuse-on-unpaid obligation.

**Repro (live, pre-fix, 1/1):** test-campaign, fresh pair + empty store; armed `select[aria-label="DivinationWizard target"]` → FeyRanger on the Initiative board; opened Magic Missile → Cast Spell (lv1) → dart popup dwelling with the server slot key still UNWRITTEN (bucket absent = the pay-at-Confirm face; note the fresh-baseline bucket pitfall — the file's mid-dwell `PATCH` 400s on an absent bucket, so the drain rode the wildcard `POST /DivinationWizard {"value":{"spell_slots_level_1":0}}` → 200). CTA stayed ENABLED across the dwell; the stale press committed UNPAID: slot1 stayed 0, `spell` row + dart ROLLUP (`missileCount:3, totalFinalDamage:13`) + `hp_change` (FeyRanger 89→76), zero other tiers touched.

**What changed:**

- `src/hooks/combat/useSpellMetamagicFlow/useComplexSpellHandlers.js` — module helper `resolveUnpaidMagicMissileRefusal(metaCtx, slotLevel, spellName)` mirrors the summon leaf's `resolveUnpaidSummonRefusal` (summonSpiritHandler.js): free/psionic/quick-ritual casts stay allowed and an UNSTAMPED metaCtx (undefined — cantrip early-return, mocked callers) never refuses; only an explicit `slotConsumed === false` does. `handleMagicMissileConfirm` now runs `prepareSpellCast`, and on refusal: does NOT `onExecute` (zero damage), logs exactly one `automation` row (`automationType: 'magic_missile_refused'`, copy `"<caster> — No spell slot available at level N — Magic Missile refused."`), returns the refusal string, and leaves pending ARMED so the dart popup stays open for re-selection or Cancel (the unpaid-skip law keeps that Cancel zero-write). `cfClearPending` moved to AFTER the gate (success + empty-dwell faces unchanged); the refusal itself writes nothing (`consumeBaseSlot`'s false branch spends no byte; MM never touches concentration/material legs).
- `src/components/char-sheet/popups/MagicMissileTargetPopup.jsx` — `handleConfirm` awaits `onConfirm` and renders a returned refusal string via a new `UnpaidRefusalNote` face using the popup's OWN established blocked-copy vocabulary (`sp-note sp-note-danger role="alert"`, the `58abb0dfe` `mm-current-target-blocked` pattern; kept as a module-level component to stay under the complexity-15 lint cap); cleared on the next press or any distribution change. Committed (paid) confirms unmount the host, so the transport is refusal-only.
- The optional mid-dwell CTA live-adoption (echo-subscription into the dart popup, the `52e60a1aa` SpellDetailPopup-only law) was NOT implemented — the Expected face is satisfied by the honest refuse-at-commit, and the file itself scoped adoption as optional.
- Dual-ruleset: this lane is single shared code for 5e and 2024 — no sibling module to mirror.
- **Sibling lanes checked per the Suggested fix**: `handleAnimalFriendshipConfirm` and the `handleTruePolymorphPathSelect` object-leg carry the SAME missing gate (code-confirmed) — filed as its own tracker `bug-complexspell-sibling-confirms-missing-unpaid-slot-gate.md` (kept out of this fix's scope: the AF refusal UX needs its own keep-popup-open wiring check through `CreatureTargetPopups`).

**Verification:**

- Live re-run of the repro post-fix: drain slot1→0 mid-dwell (server-GET confirmed 0) with an ENABLED CTA → stale press REFUSED: popup still open, `[data-testid="mm-unpaid-refusal"]` alert verbatim, slot1 stayed 0 (s2–s9 untouched/null), FeyRanger bucket frozen (no new `hp_change`), exactly ONE new log row (the `magic_missile_refused` automation row). Refill leg: `PATCH slot1:2` mid-dwell + re-press → popup closed, slot 2→1 paid, FR 76→65, ONE `spell` row + dart ROLLUP (`missileCount:3`) + `hp_change` — the paid path byte-honest.
- New regression test `src/hooks/combat/useSpellMetamagicFlow/useComplexSpellHandlers.magicMissile-unpaid.test.js` (real `prepareSpellCast`, store-backed runtime mock, the `useTwoStageHandlers.enhanceAbility.pay.test.js` template): unpaid refuse (zero-write, 1 automation row, pending armed), paid twin (single −1, `onExecute` carries distribution+slotLevel), refuse→refill→re-press pays, upcast refuses at the UPCAST level. 4/4 pass.
- Folder/touched-area suites: `src/hooks/combat/useSpellMetamagicFlow` + `src/hooks/combat` + `src/components/char-sheet/popups` + `char-spells` + `CharActionSpellPopups` — 309+51 files green (existing pins unaffected: the mocked `prepareSpellCast`s return unstamped metaCtx, which the `=== false` gate deliberately ignores).
- `npm run lint` — zero warnings.
- Console: zero app errors/warnings across the verification session. Store closed out: browser closed → both Admin clears via API → change-data `{}`, log `[]`, disk store files ABSENT; `git status --porcelain public/` EMPTY.

