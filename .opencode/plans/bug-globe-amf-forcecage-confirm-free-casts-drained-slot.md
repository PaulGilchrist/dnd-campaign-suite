# bug: Globe/AMF/Forcecage confirm lanes free-cast a leveled spell when the slot drains to zero while the picker dwells

## Summary

The three raw-confirm area-effect spell lanes (Globe of Invulnerability, Antimagic Field, Forcecage) pay their spell slot at confirm via `payConfirmSlot`, which **discards the return value of `prepareSpellCast`** and never checks the `slotConsumed`/`resolveUnpaidConfirmRefusal` gate. When the caster's runtime slot byte drains to 0 while the target picker is open (the supported multi-writer own-character-key lane — e.g. a second device spending the last slot), the confirm press commits the FULL leveled cast — spell row, effect rows, activeBuffs, pendingExpirations — while `consumeBaseSlot` silently spends nothing. The `CreatureSelectionModal` already ships the SP-005 unpaid-refusal transport (`[data-testid=picker-unpaid-refusal]`), but these three `onConfirm` handlers never return a refusal string, so the picker's refusal face is dead code for them.

## Steps to reproduce

Starting from a fresh dev pair, in `test-campaign` as GM (localhost), with DivinationWizard (L20, carries Globe of Invulnerability as a `spells[]` string):

1. Seed the picker context (any indoor board works; the drain race itself does not depend on it): create an indoor sandbox map, stamp `__map__` + an overlay row, or simply skip ahead — the picker opens either way.
2. Clean-slate the caster bucket: `DELETE /api/campaigns/test-campaign/DivinationWizard`, then `PATCH /api/campaigns/test-campaign/DivinationWizard {"value":{"spell_slots_level_6":2}}`.
3. Navigate to `http://localhost:5173/character/DivinationWizard?campaign=test-campaign`, click the `Globe of Invulnerability` spell name → `Cast Spell` → the `CreatureSelectionModal` picker opens (wait ~700 ms).
4. WHILE the picker is open, drain the slot from another writer: `PATCH /api/campaigns/test-campaign/DivinationWizard {"value":{"spell_slots_level_6":0}}`.
5. Wait until the client store adopts the drained byte — probe with:
   `import('/src/hooks/runtime/useRuntimeState.js')` then `getRuntimeValue('DivinationWizard','spell_slots_level_6','test-campaign') === 0` (adopted within ~1–2 s via the SSE echo).
6. Press the confirm CTA (`Activate Globe (N)`).

## Expected behavior

Per the shipped SP-005 law (`useConfirmableFlow.js` gated-chooser lanes: `resolveUnpaidConfirmRefusal` + `addUnpaidCastRefusalRow`, and the modal's `UnpaidRefusalNote`), the confirm must REFUSE: `No spell slot available at level 6 — Globe of Invulnerability refused.` rendered as `.sp-note.sp-note-danger[data-testid=picker-unpaid-refusal][role=alert]` inside the still-open picker, ONE `automation | globe_of_invulnerability_refused` audit row, zero slot bytes, zero spell row, zero effect rows. (This is exactly what the True Polymorph chooser leg and Magic Missile popup do.)

## Actual behavior

The cast fully commits for free: `spell | DivinationWizard — Spell: Globe of Invulnerability` row + `automation | <target> is protected by Globe of Invulnerability.` row(s) + `activeBuffs` Globe entry + `pendingExpirations` clock — while the slot byte STAYS 0 (no spend, no negative, no refusal row, no refusal note; the picker closes normally). Reproduced 4× in one session; the decisive leg was probe-gated (`getRuntimeValue(...)==0` and `activeBuffs==0` verified at the client store immediately before the press). Control leg same session: identical lane with `spell_slots_level_6: 2` at confirm → cast commits AND the slot honestly consumes 2→1 — the defect is specific to paying-from-zero proceeding unpaid. Console showed no error either way.

## Likely location

High confidence (code read matches every observed face): `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.js` — `payConfirmSlot` (:16-31) `await`s `prepareSpellCast(...)` and DROPS the result; the three callers `handleGlobeConfirm` (:33), `handleForcecageConfirm` (:64), `handleAntimagicFieldConfirm` (:~100) then proceed straight to `addEntry` + `executeHandler`. The proven- refusing pattern is the sibling lane `useConfirmableFlow.js` `createConfirmHandler` (:170-199): `preparedResult.metaCtx.slotConsumed === false` → `resolveUnpaidConfirmRefusal` → `addUnpaidCastRefusalRow` → RETURN the refusal string (the modal renders it via `UnpaidRefusalNote`). `consumeBaseSlot` (`spellPreparationService.js:1090-1114`) is honest — it spends nothing and returns false on zero; the callers just never look.

## Suggested fix

Have `payConfirmSlot` return the `slotConsumed` outcome (or the refusal string) — mirror `createConfirmHandler`: compute `gateLevel`, call `prepareSpellCast`, then `resolveUnpaidConfirmRefusal(preparedResult.metaCtx, gateLevel, pending.spellName)`; if it returns a string, `addUnpaidCastRefusalRow(...)` and RETURN it from the confirm handler WITHOUT `cfClearPending` (pending stays armed, picker stays open for re-selection or Skip — unpaid-skip law already zero-write). The modal already renders the returned string; no UI work needed. Watch the free-cast/toggle-off family: `concentrationRecastFreeCast` authorizes a free REcast while the globe is active — a refusal must not fire for genuinely free lanes (`freeCastUsed === true` short-circuits inside `resolveUnpaidConfirmRefusal` already).

## Severity

Data integrity risk — the app's core payment invariant (leveled spell ⇒ one slot spent) silently bypasses on a SUPPORTED multi-writer lane (own-character runtime keys may be written from more than one device), minting free 6th-level Globe/AMF/Forcecages plus full audit rows claiming a cast the ledger never paid for.
