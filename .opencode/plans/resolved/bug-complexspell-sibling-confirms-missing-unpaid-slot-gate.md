# Sibling confirm lanes in useComplexSpellHandlers still commit leveled casts UNPAID at zero slots (Animal Friendship + True Polymorph path-select)

## Summary

Follow-up tracker filed while fixing `bug-magic-missile-dart-confirm-commits-unpaid-at-zero-slots` (resolved 2026-12-03). The Magic Missile dart-confirm seam now carries the SP-005 refuse-on-unpaid gate (`resolveUnpaidMagicMissileRefusal` in `useComplexSpellHandlers.js`), but the SAME missing gate — flagged for checking by that bug's "Suggested fix" — still lives on two sibling lanes in the same file:

1. `handleAnimalFriendshipConfirm` — calls `prepareSpellCast` and dispatches `onExecute(preparedResult.modifiedSpell, preparedResult.metaCtx)` unconditionally, never reading `preparedResult.slotConsumed`.
2. `handleTruePolymorphPathSelect` (the `object_into_creature` leg) — `await prepareSpellCast(...)` then `applyTruePolymorph(...)` with the prepared result discarded entirely, so an unpaid leveled cast applies anyway.

## Steps to reproduce (Animal Friendship leg — same class as the MM repro, not yet live-ridden)

Start: test-campaign, caster that knows Animal Friendship with level-1 slots at max.

1. Arm the caster's Initiative card target select at any valid beast/creature target, open Animal Friendship, press Cast Spell — the creature picker (`CreatureTargetPopups`, `confirmLabel: 'Cast Animal Friendship'`) opens (lane pays at confirm).
2. WHILE the picker dwells, drain the slot from another client: `PATCH /api/campaigns/test-campaign/<Caster>` body `{"value":{"spell_slots_level_1":0}}` → 200.
3. Press **Cast Animal Friendship**.

## Expected behavior

Mirror the MM/SP-005 idiom (now in `handleMagicMissileConfirm` + `summonSpiritHandler.resolveUnpaidSummonRefusal`): when `metaCtx.slotConsumed === false` and no `freeCastUsed`/`_psionicUsed`/`quickRitualUsed` stamp, REFUSE — zero effect, one honest `automation` refusal row, and the popup kept open for re-selection/Cancel.

## Actual behavior

`onExecute` fires regardless: the full cast resolves (charm attempt, consequences, canonical `spell` row) with `spell_slots_level_1` staying 0 — the same zero-payment data-integrity leak the MM bug described. True Polymorph path-select is identical except the `prepareSpellCast` return value is never inspected at all.

## Likely location

`src/hooks/combat/useSpellMetamagicFlow/useComplexSpellHandlers.js`:
- `handleAnimalFriendshipConfirm` (prepareSpellCast → onExecute with no slotConsumed gate)
- `handleTruePolymorphPathSelect` (`object_into_creature` branch — prepared result dropped)

Payment leaf `consumeBaseSlot`/`consumeUpcastSlot` (`spellPreparationService.js`) are honest (live `getRuntimeValue` re-read, return false at 0); the guard obligation lands on the caller.

## Suggested fix

Port the shipped MM idiom: `resolveUnpaid*Refusal(metaCtx, slotLevel, spellName)` returning copy, refuse with one `automation` row + honest face, never `onExecute`/apply. Note the AF lane's popup-close wiring goes through `createConfirmHandler`/`CreatureTargetPopups`, so the keep-popup-open transport needs its own check before landing the refusal UX.

## Severity

Same class as the resolved MM bug (data integrity — leveled cast with full consequences, zero resource cost, whenever payment state is raced mid-dwell), narrower reach (two less-used lanes). CODE-CONFIRMED (2026-12-03, grep + read of both handlers); live reproduction NOT yet performed.

## Resolution

**FIXED 2026-12-04.** Both leaks reproduced LIVE first (test-campaign, fresh pair, empty store; mid-dwell drain rode wildcard `POST /:c/<Name> {"value":{"spell_slots_level_N":0}}` per the fresh-baseline bucket law). The bug file's "Likely location" was HALF stale:

- **Animal Friendship's live lane is NOT `handleAnimalFriendshipConfirm` in `useComplexSpellHandlers.js`** — that handler is DEAD code (never destructured: `index.js:75` exports the `simpleHandlers` twin, and the AF picker's `onConfirm` is `createConfirmHandler('animalFriendship', …)`). The real leak sat in the SHARED seam `useConfirmableFlow.createConfirmHandler`: it discarded `prepareSpellCast`'s result, unconditionally stamped `pending.slotConsumed = true`, pre-stamped the canonical `spell` row BEFORE payment, and cleared pending at entry. Live face: drain slot1→0 mid-picker → stale press committed the FULL charm chain (2 `spell` rows + `ability_use` + WIS save resolution) with `spell_slots_level_1` frozen at 0. Gating only the dead handler would have fixed nothing, so the root-cause gate landed on the shared seam — which honestly pays off every `SIMPLE_SPELL_SPECS` pay-at-confirm picker (AF + ~40 siblings), not AF alone.
- **True Polymorph path-select** reproduced exactly as filed: lv9 drained to 0 mid-dwell → "Object into Creature" opened the CR≤9 form chooser with `spell_slots_level_9` frozen at 0 (prepared result dropped entirely).

**What changed:**

- `src/hooks/combat/useConfirmableFlow.js` — exported SP-005 leaves `resolveUnpaidConfirmRefusal(metaCtx, slotLevel, spellName)` (byte-twin of the MM/summon refusals: free/psionic/quick-ritual stay allowed, UNSTAMPED metaCtx never refuses, only explicit `slotConsumed === false` does) + `addUnpaidCastRefusalRow(...)` (one `automation` row, `automationType: "<snake_spell>_refused"`, MM copy shape). `createConfirmHandler` reordered: pay FIRST; on refusal → zero slot bytes, NO cast row, NO applyFn, NO rider, pending stays ARMED (unpaid-skip law keeps the later Skip zero-write — `pending.slotConsumed` never stamped) and the refusal string is RETURNED; paid path byte-identical (clear pending → stamp `spell` row → applyFn → finally-stamp → rider).
- `src/hooks/combat/useSpellMetamagicFlow/useComplexSpellHandlers.js` — `handleTruePolymorphPathSelect` object-leg now captures the prepared result, gates it via the shared leaf, refuses with one `true_polymorph_refused` row + returned copy, `cfClearPending` moved AFTER the gate. Deleted the DEAD `handleAnimalFriendshipConfirm` duplicate (orphan from the AF→SIMPLE_SPECS migration; it is what mis-led the filing) and fixed the MM comment that pointed at it.
- `src/components/char-sheet/modals/shared/CreatureSelectionModal.jsx` + `src/components/char-sheet/modals/TruePolymorphPathModal.jsx` — shipped MM transport ported verbatim: module-level `UnpaidRefusalNote` (`sp-note sp-note-danger role="alert"`, testids `picker-unpaid-refusal` / `tp-path-unpaid-refusal`), `handleConfirm`/path buttons AWAIT `onConfirm` and paint a returned string; cleared on the next press / selection change. Committed confirms unmount the host, so the transport is refusal-only (grep-proved no flow lane returns a string except refusals).
- Dual-ruleset: both seams are single shared code for 5e and 2024 — no sibling module.
- Known face (documented, matches the §345 paid-chooser-cancel + summon-lane precedents): a REFUSED concentrating spell (e.g. True Polymorph) leaves the combatSummary concentration bookkeeping stamped by `prepareSpellCast` (the slot stays unpaid, zero spell rows, manual GM break clears it). The AF disk row is NON-concentrating in both rulesets — zero side effects there.

**Verification:**

- Live re-run post-fix, AF lane: picker dwelling at 4 slots → server drain to 0 → stale press at an ENABLED CTA REFUSED: picker stayed OPEN with the verbatim alert (`No spell slot available at level 1 — Animal Friendship refused. Nothing was spent — Skip, or cast again once slots are available.`), slot1 stayed 0, exactly ONE new log row (`animal_friendship_refused`), zero spell rows. Skip on the refused chooser: zero writes. Refill→re-open→press: PAID honest (slot1 2→1, canonical `spell` row + `ability_use` + save chain, byte-identical to the pre-fix paid face).
- Live re-run post-fix, TP lane: path modal dwelling at 1 slot → drain to 0 → "Object into Creature" REFUSED: modal stayed OPEN, verbatim `tp-path-unpaid-refusal` alert, NO form chooser, slot9 stayed 0, exactly ONE row (`true_polymorph_refused`). Refill→re-press: PAID (slot9 1→0), chooser opened, Cancel zero-write.
- Regression tests: NEW `src/hooks/combat/useConfirmableFlow.unpaid-confirm.test.js` (4: unpaid refuse incl. Skip zero-write, paid twin incl. rider + spell row, refuse→refill→re-press pays, upcast refuses at the UPCAST level) and NEW `useSpellMetamagicFlow/useComplexSpellHandlers.truePolymorph-unpaid.test.js` (3: object-leg refuse, paid twin, non-object paths pay nothing at path-select) — 7/7 pass, real `prepareSpellCast` over the store-backed runtime mock (magicMissile-unpaid template). MM unpaid test's `useConfirmableFlow` factory mock extended with the two new exports (lane-unchanged).
- Touched-area suites: `src/hooks/combat` 260/260 files (1942 tests) + `src/components/char-sheet` 663/663 files (5666 tests) green. `npm run lint` zero warnings; `no-timers-guard` OK.
- Store closed out: browser closed → both Admin clears via API → census `null`, log `[]`, disk store files ABSENT; dev pair killed, :80+:5173 DARK; `git status --porcelain public/` EMPTY; char aggregate `1ca2c38afd385150403df84954836ad2` re-proved at entry (char files never touched).
