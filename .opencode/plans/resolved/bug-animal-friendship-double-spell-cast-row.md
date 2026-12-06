# bug: Animal Friendship commit lands TWO `type:'spell'` cast rows (double-producer stamp)

## Summary
Every Animal Friendship `Cast Animal Friendship (N)` confirm — whether it charms, or is refused by the handler's mid-dwell dead-target belt — writes TWO `type:'spell'` rows to the campaign log 14 ms apart: one from the shared `useConfirmableFlow.createConfirmHandler` seam (`stampCastRow`, message `"<caster> — Spell: Animal Friendship"`, carries `targets`), plus a second canonical row from the spell-execution lane (`logGenericSpellCast`, full `description`/`saveDC`/`concentration` fields, `targetName:null`). The shipped one-canonical-spell-row law (fix `a8c248a0c`, "every commit now lands exactly ONE canonical `spell` row") is violated on this lane.

## Steps to reproduce
1. In `test-campaign`, EB-join a `Wolf` (Encounters → search `Wolf` → `input.monster-checkbox[aria-label="Select Wolf"]` → `Join Encounter`).
2. Open FixtureLandDruid's sheet → Spells table → `Animal Friendship` row → `Cast Spell` (Level 1 default) → in the `CreatureSelectionModal` picker tick `Wolf` → press `Cast Animal Friendship (1)`.
3. After the result popup, `GET /api/campaigns/test-campaign/log` (raw array) and filter `type === 'spell'` rows after the baseline.
4. (Repro 2) Heal the wolf (`POST /:c/combatSummary` whole-board with `currentHp:11`), re-open the AF picker, tick the wolf, mid-dwell `POST /:c/combatSummary` with `currentHp:0`, press Confirm again — the belt-refused cast ALSO stamps two spell rows.

## Expected behavior
Exactly ONE `spell` row per commit (the canonical `logGenericSpellCast` row carrying the full description — the `a8c248a0c` invariant, live-verified on Globe/Forcecage/MM/Fire-Bolt lanes by runs AI/AJ and re-witnessed THIS run on the Globe control leg).

## Actual behavior
Two `spell` rows per AF commit, 2/2 reproduced (charm-success commit and belt-refused commit):
- Row A (seam): `{type:'spell', characterName:'FixtureLandDruid', targetName:'Wolf', targets:['Wolf'], spellName:'Animal Friendship', spellLevel:1, castingTime:'Action', message:'FixtureLandDruid — Spell: Animal Friendship'}` (no description/saveDC).
- Row B (canonical): `{type:'spell', characterName:'FixtureLandDruid', targetName:null, spellName:'Animal Friendship', spellLevel:1, castingTime:'Action', damageType:null, damageFormula:null, saveDC:17, concentration:false, description:'Level 1 Enchantment …'}`.
Timestamps 14 ms apart; both land for the SAME paid slot (slot1 4→3 on the first commit — payment is single, only the LOG row is doubled). CONTROL, same session: Globe of Invulnerability confirm (same `CreatureSelectionModal` seam) lands exactly ONE spell row + ONE automation protection row — the double is AF-lane-specific, not seam-wide.

## Likely location
Confident on the two producers (both observed emitting): `src/hooks/combat/useConfirmableFlow.js:188` (`stampCastRow`, ungated on the AF spec) and `src/services/rules/spells/spellCastService/execution/index.js:871` (`logGenericSpellCast`, reached via AF's applyFn running the full execution pipeline). The AF spec passes through `useComplexSpellHandlers.js` `handleAnimalFriendshipConfirm` (the lane `1b9fb0447` moved onto the shared `createConfirmHandler` seam — either the seam stamp became redundant there, or it always was; run AL's AF ledger never counted spell rows on the charm commits, so this is the first live witness). Provenance between AL-era and now not pinned — investigating `git log -L` on the AF spec wiring would settle it.

## Suggested fix
Audit which `createConfirmHandler` consumers ALSO run `executeSpellCast`/generic-execution logging (AF is the proven case; the `useTwoStageHandlers.js:38` lane states the one-row law) and suppress the redundant stamp on those lanes — the shipped precedent vocabulary is the revivify spec's `options.deferCastLog` opt-in (`useConfirmableFlow.js:199`, fix `82b66bdef`) extended as a `skipCastLog`/`castLogOwnedByExecution` option, OR the `a8c248a0c` fix shape (delete the duplicate producer, keep the canonical full-description row). Keep exactly ONE canonical row; do not dual-stamp. Flip any dup-counting test pins with the same change (no-legacy).

## Severity
Minor UX issue / law violation — gameplay state is honest (single slot payment, single effect chain); the defect is duplicate near-identical log rows, the same class the owner previously fixed as an improve (`attack-spell-double-cast-row`, `a8c248a0c`), and it bloats the log + any row-count consumer.

## Resolution (fix run, 2026-12-04)

**Status: FIXED.**

### What was actually wrong
Confirmed both producers, with one correction to the "Likely location": the live AF confirm runner is **not** in `useComplexSpellHandlers.js` — it lives in `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js` (`runAnimalFriendship`, `SIMPLE_SPELL_SPECS` row `animalFriendship`). `runAnimalFriendship` hand-offs to `onExecute` → `useSpellCastExecutor.castAction` → `executeSpellCast`, which unconditionally stamps the canonical `logGenericSpellCast` row (`execution/index.js:871`). The shared `createConfirmHandler` seam (`useConfirmableFlow.js`) stamped its own compact row on EVERY gated chooser spec un-gated — correct for the ~40 specs whose runners never reach the execution pipeline (their seam row IS the only row), redundant on the execution hand-off lanes. The `a8c248a0c` fix deleted duplicates on the Metamagic-chooser/no-spell-chip producers but never audited the `createConfirmHandler` seam, so the AF lane kept double-producing from `1b9fb0447` onward (first live witness was run AM).

**Audit of `createConfirmHandler` consumers (as the Suggested fix directed):** the SIMPLE_SPECS runners that reach `executeSpellCast` are `animalFriendship`, `cureWounds`, `hex` and `prismatic_spray`. `hex` is already guarded INSIDE `logGenericSpellCast` (`execution/index.js:277` returns early for Hex — its seam row is that lane's ONLY row), so it stays unflagged. `animalFriendship`, `cureWounds` and `prismatic_spray` are the same double-producer class as AF (code-proven: `logGenericSpellCast` fires unconditionally for their names) and got the same suppression. The `useComplexSpellHandlers.js` `createConfirmHandler('animalShapes'/'truePolymorph', …)` consumers never touch `executeSpellCast` — untouched.

### The fix (mirror of the revivify `deferCastLog` opt-in vocabulary)
- `src/hooks/combat/useConfirmableFlow.js` — new `createConfirmHandler` option `castLogOwnedByExecution`; stamp decision extracted to module-level `confirmLaneStampMode(options)` → `'none' | 'deferred' | 'pre'` (keeps the handler's ESLint complexity at its previous ceiling; `'deferred'` = the untouched 82b66bdef revivify family, `'pre'` = byte-identical default for every unflagged lane).
- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js` — spec-loop forwards `castLogOwnedByExecution` and the three `onExecute` hand-off specs (`animalFriendship`, `cureWounds`, `prismatic_spray`) carry `castLogOwnedByExecution: true`.
- `src/hooks/combat/useSpellMetamagicFlow.cla086-upcast-slot.test.js` — flipped the dup-counting pin: the Cure Wounds `viaOnExecute` row now asserts the seam stamps NO `type:'spell'` twin (canonical row is hub-owned); the Healing Word (non-exec) row keeps the seam-row pin verbatim. No-legacy: one canonical shape, no dual-reader.
- NEW `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.one-cast-row.test.js` — regression lock, both halves: the REAL `useConfirmableFlow` seam with the flag pays the slot / runs the runner / fires the rider with ZERO rows (control: unflagged lane keeps exactly ONE byte-shape row) + the spec-wiring census (three flagged lanes; hex/revivify/bless stay unflagged).

Dual-ruleset: the seam + spec loop are shared by 5e and 2024 (AF is disk-native in both `public/data/spells.json` and `public/data/2024/spells.json`); one fix covers both, no twin-module change needed.

### Verification
Live re-verify in `test-campaign` (Playwright, `npm run dev` pair, fresh HMR reload):
1. Charm-success AF commit (Wolf EB-joined, picker tick, `Cast Animal Friendship (1)`): log delta EXACTLY ONE `type:'spell'` row — the canonical `logGenericSpellCast` row (`saveDC:17`, full description, NO `targets` key). The seam twin is dead.
2. Repro 2 belt-refused commit (heal Wolf via whole-array `combatSummary` POST → picker tick → mid-dwell `currentHp:0` POST → Confirm): refusal popup verbatim + exactly ONE `spell` row (canonical) + exactly ONE `animal_friendship_refused {reason:'dead_target'}` automation row. Was 2 spell rows pre-fix, witnessed live at the start of this run.
3. Seam-stamp CONTROL (lane that legitimately keeps the seam row): Charm Person confirm at a PC → exactly ONE `spell` row (unflagged lane byte-unchanged).
4. Globe control leg (the bug file's control): DivinationWizard `Activate Globe (1)` → exactly ONE `spell` row + the protection automation row.
Pre-fix repro witnessed first: two `spell` rows 18 ms apart, bytes matching the bug file exactly.

Tests/lint: `npx vitest run` on the new test file 4/4; `src/hooks/combat` folder 261 files / 1949 tests PASS; `src/services/rules/spells/spellCastService` 62 files / 510 tests PASS; full suite 3740/3741 files green — the single failure `ElementalAttunementModal.phase-flow.test.jsx` PASSES 12/12 in isolation, has zero import relation to the touched lanes, and is a load flake in the 225 s full run (notched, not fixed, per instructions); `npm run lint` zero warnings. Exit ceremony: Admin clears (in-app `DeleteConfirmModal`, Yes buttons) with the tab closed — change-data `{}`, log `[]`, `git status --porcelain public/` EMPTY, campaigns/ = 5 baseline folders.

### Changed/added files
- `src/hooks/combat/useConfirmableFlow.js`
- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js`
- `src/hooks/combat/useSpellMetamagicFlow.cla086-upcast-slot.test.js` (pin flipped)
- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.one-cast-row.test.js` (NEW)
