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

## Resolution

**FIXED 2026-12-09.** The filed diagnosis was correct as written: `payConfirmSlot` awaited `prepareSpellCast` and discarded the result, so `consumeBaseSlot`'s honest `false` at zero slots never reached a gate, and the three raw confirm handlers also cleared pending *before* paying (which would have closed the picker on a refusal).

**What changed**

- `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.js` — `payConfirmSlot` now returns the SP-005 verdict from the shipped leaf `resolveUnpaidConfirmRefusal(preparedResult.metaCtx, gateLevel, pending.spellName)` (imported from `../useConfirmableFlow.js`, the exact sibling pattern in `createConfirmHandler` and `handleTruePolymorphPathSelect` — no new abstraction, no new event type). Each of `handleGlobeConfirm` / `handleForcecageConfirm` / `handleAntimagicFieldConfirm` now pays FIRST, and on a refusal logs one `addUnpaidCastRefusalRow(...)` audit row and RETURNS the refusal string without `cfClearPending` — no spell row, no effect rows, no execution, pending stays armed so the picker stays open. Forcecage's `consumeMaterial` (Ruby Dust) moved behind the refusal check, so a refused cast spends no material either. Genuinely free lanes stay free by construction: `resolveUnpaidConfirmRefusal` short-circuits on `freeCastUsed`/`quickRitualUsed`/`_psionicUsed`, and cantrip-shaped pendings still short-circuit in `payConfirmSlot`. The lane is ruleset-shared (5e and 2024 disk rows agree: Globe lv6 / Forcecage lv7 / Antimagic Field lv8), so no 2024 twin needed a change.
- `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.unpaid-confirm.test.js` (NEW) — 6 tests over all three lanes with the REAL `prepareSpellCast` + REAL refusal leaf and a store-backed `useRuntimeState` mock (the `useComplexSpellHandlers.truePolymorph-unpaid.test.js` template): drain-to-0 refuses (exact copy, zero `spell_slots_*` writes, zero `type:'spell'` rows, one `automation | <spell>_refused` row, `cfClearPending` NOT called, no execution, no material consume) + the paid twin spends exactly one slot, executes, clears pending, logs no refusal. The sibling `useAreaEffectHandlers.slot-payment.test.js` keeps the payment-call-shape pin (its `prepareSpellCast` stub returns an unstamped `metaCtx` → never refuses).
- `docs/test-setup-playbook.md` — appended the raw-area-confirm unpaid-refusal rig + the `page.evaluate` scope pitfall.

**How verified**

1. **Pre-fix failure proof (unit):** temporarily making `payConfirmSlot` discard its result (the filed defect) turned the 3 refusal tests RED (`AssertionError: expected undefined to be 'No spell slot available at level 6 — …'`) with the 3 paid twins still green — the test locks the exact broken behavior.
2. **Live repro (pre-fix source restored via `git show HEAD:…`):** in `test-campaign` as GM on `:5173`, `POST /DivinationWizard {spell_slots_level_6:2}` → sheet → Globe `Cast Spell` → picker → mid-dwell `PATCH {spell_slots_level_6:0}` adopted (`getRuntimeValue === 0`, `activeBuffs` null at the press) → `Activate Globe (2)` committed the FULL cast for free: `spell | Globe of Invulnerability` + two `… is protected by Globe of Invulnerability.` rows + the `activeBuffs` Globe entry, slot byte frozen at 0, zero refusal face, picker closed. Matches the filed Actual exactly.
3. **Live re-verification (fix restored):** identical steps → `Activate Globe (2)` refused with `.sp-note.sp-note-danger[role=alert][data-testid=picker-unpaid-refusal]` reading `No spell slot available at level 6 — Globe of Invulnerability refused. Nothing was spent — Skip, or cast again once slots are available.`, ONE `automation | globe_of_invulnerability_refused` row, slot stayed 0, `activeBuffs` stayed null, picker stayed OPEN. Adjacent-behavior sanity legs in the same session: (a) re-arming `spell_slots_level_6:2` mid-picker and re-pressing the SAME picker committed honestly and spent 2→1 (spell row + 2 protection rows + `activeBuffs`, picker closed, no refusal); (b) the AMF twin refused identically at level 8 (`antimagic_field_refused`, lv8 stayed 0); (c) `Skip` on the refused, still-armed picker was ZERO-write (log count and lv8 byte unchanged). Console: 0 errors / 0 warnings.
4. **Suites:** new test 6/6 → `npx vitest run src/hooks/combat/` 265 files / 2009 tests green → `npm run test:run` 3861 files / 39050 tests green → `npm run lint` zero warnings → `node .opencode/plans/no-timers-guard.mjs` OK.
5. **Hygiene:** browser closed before the Admin clears; `test-campaign` change-data GET `{}` and log GET `[]`, `data/` store files absent; `git status --porcelain public/ data/` empty; dev pair killed (PGID 46664), :80 + :5173 dark. Forcecage's live unpaid leg was NOT re-ridden (its Cast press is gated behind the Ruby Dust material check for this fixture and the sanctioned ruby grant/restore is a file edit) — that lane is covered by its refusal + paid-twin unit legs.

