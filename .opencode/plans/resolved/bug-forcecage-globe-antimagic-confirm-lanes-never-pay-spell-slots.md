# Bug: Forcecage / Globe of Invulnerability / Antimagic Field confirm lanes never pay spell slots (free casts)

## Summary
Casting Forcecage (lv7) through its roster-picker confirm lane spends the material component but NEVER deducts a spell slot — the lv7 slot count is byte-identical before and after the cast, and no slot-expended row is written. The same raw confirm handlers for Globe of Invulnerability (lv7) and Antimagic Field (lv8) share the defect by code inspection (zero `prepareSpellCast` calls in the whole file). The generic confirm lane (`createConfirmHandler` → `prepareSpellCast`) pays every non-cantrip cast, so these three high-level spells are an infinite-cast loophole and an inconsistency with every adjacent lane.

## Steps to reproduce
1. In test-campaign, open the 2024 lv20 DivinationWizard sheet (grant `Ruby Dust (1,500 gp)` into `inventory.backpack` first — sanctioned disk grant, see playbook; server already running).
2. Note server bucket state: `GET /api/campaigns/test-campaign/change-data` → `DivinationWizard.spell_slots_level_7 = 2` (also the Forcecage spell popup reads "Slots Remaining: 2 slots").
3. Cast Forcecage from the Spells tab: popup → `Cast Spell` → roster picker → `Cast Forcecage (N)` confirm.
4. Wait ~10 s (cache debounce), re-GET change-data.
5. Control (proves the payment lane works): cast Misty Step from the same sheet — `spell_slots_level_2` drops 3→2 through the generic gate.

## Expected behavior
A lv7 Forcecage cast consumes one lv7 (or higher) spell slot in the character's runtime bucket, exactly like every other spell-slot cast (`prepareSpellCast` in `useConfirmableFlow.createConfirmHandler` / `useComplexSpellHandlers`), and like the material + `spell` log rows the lane already writes.

## Actual behavior
- Step 4: `spell_slots_level_7` is STILL 2 after the cast — zero deduction, while the SAME cast wrote `material_consumed` (Ruby Dust removed from the DISK backpack, verified) + `spell` (Forcecage) + 3 `condition` rows, and armed 3 `targetEffects` forcecage rows + 3 caster clocks. No slot-related row of any type in the log.
- No console errors; the lane is silently free. Repeat casts cost only ruby dust.

## Likely location
Confident. `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.js` — `handleForcecageConfirm` (:37), `handleGlobeConfirm` (:8), `handleAntimagicFieldConfirm` (~:120+). These raw handlers call `cfClearPending` + `consumeMaterial` + `addEntry(spell)` + `executeHandler` but never `prepareSpellCast`. Every paying lane goes through `createConfirmHandler` (`src/hooks/combat/useConfirmableFlow.js:104`, pays at :139) or `useComplexSpellHandlers.js` (6× `prepareSpellCast`). `useAreaEffectHandlers.js` contains ZERO `prepareSpellCast` references (grep-verified live 2026-12-01). The gates (`gateForcecage` in `src/hooks/combat/spellGates.js:611`) don't pay either — payment is confirm-lane territory, which this file skips. Note the forcecageHandler.js comments ("the slot is ALREADY paid upstream") refer to the ESCAPE spell (e.g. Misty Step) lane, not to the Forcecage cast itself.

## Suggested fix
Mirror the `useComplexSpellHandlers` pattern inside the three confirm handlers: after `cfClearPending`, `await prepareSpellCast(pending.spell, {}, {playerName: playerStats.name, playerStats, campaignName, isUpcast, upcastLevel, ...})` before `executeHandler` (respect the free-cast authorization gate and cantrip short-circuit the way `createConfirmHandler` does — consider reusing `stampPaidSlotLevel`/`paidSpellLevel` so an upcasted cast pays the effective level). Simplest robust alternative: route these three confirms through `createConfirmHandler(type, applyFn, getTargets)` with `applyFn` = the current executeHandler body, which also gives them Skip-refund semantics for free. Add a bucket-delta pin per spell (cast → slot key −1) — the existing tests cover the picker rows but not the payment.

## Severity
Data integrity risk — three of the highest-level defensive spells (lv7/lv7/lv8) are infinitely castable at zero slot cost, silently desyncing resource truth from the books and from every other spell lane; easy to extend to future area-picker spells copied from this file.

## Resolution
FIXED 2026-12-01 (fix subagent run). The original diagnosis was correct.

**What was actually wrong:** `gateGlobe`/`gateForcecage`/`gateAntimagicField` (`src/hooks/combat/spellGates.js:593-618`) arm their pendings via `makePending` (`spellGateHelpers.js:98`) which carries NO payment, and the three raw confirm handlers in `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.js` (`handleGlobeConfirm`/`handleForcecageConfirm`/`handleAntimagicFieldConfirm`) did `cfClearPending` + `consumeMaterial` + `addEntry(spell)` + `executeHandler` without ever calling `prepareSpellCast` — so every confirm-lane cast was slot-free. The gated siblings pay at confirm time: `useConfirmableFlow.createConfirmHandler` (:132-154) and the `useComplexSpellHandlers.js` inlined blocks (`handleTruePolymorphPathSelect`, `handleAnimalFriendshipConfirm`, `handleMagicMissileConfirm`). The 2024/5e split is irrelevant — payment flows through the shared `prepareSpellCast`. Skip lanes were already safe (`createSkipHandler` refunds only a `pending.slotConsumed`-stamped pending; these lanes never stamped, so Skip was a true zero-spend, and remains so).

**Fix (mirrors the paying-sibling pattern, no new architecture):**
- `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.js` — added a module-level `payConfirmSlot(pending, playerStats, campaignName)` helper that replicates the `createConfirmHandler`/`handleTruePolymorphPathSelect` payment block byte-for-byte (cantrip short-circuit on `spell.level === 0`; free-cast authorization gate `isFreeCastAuthorized` at the EFFECTIVE gate level (CLA-312); upcast `isUpcast`/`upcastLevel` threaded into `prepareSpellCast`), and called it in all three confirm handlers immediately after `cfClearPending` (before `consumeMaterial`/`addEntry`/`executeHandler`).
- `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.slot-payment.test.js` — NEW regression test (folder conventions: renders the real `useSpellMetamagicFlow`, gates real disk spell rows from `public/data/spells.json`, sibling mock set). Pins per spell (Globe lv6 / Forcecage lv7 / Antimagic Field lv8): confirm calls `prepareSpellCast` exactly once with `{playerName, playerStats, campaignName, isUpcast:false, upcastLevel:undefined, freeCastAuthorized}` at the base level + `isFreeCastAuthorized` at the base gate level; an upcast-8 Forcecage pins `isUpcast:true, upcastLevel:8` and gateLevel 8; a level-0 pending executes but pays nothing (cantrip control); a double-confirm (no pending) pays/executes nothing. **Falsification-checked:** with the payment call neutered, all 4 payment pins go red.

**Live verification (Playwright, test-campaign, DivinationWizard lv20 2024 fixture + sanctioned Ruby Dust backpack grant):**
- Pre-fix repro re-run: Forcecage confirm trapped 2 creatures, wrote `material_consumed` + `spell` + 2 `condition` rows + 2 `targetEffects` forcecage rows, and `spell_slots_level_7` stayed **2→2** with zero slot rows — bug witnessed exactly as filed.
- Post-fix re-run of the same lane, all three spells + controls:
  - Globe of Invulnerability: `spell_slots_level_6` **2→1**
  - Antimagic Field: `spell_slots_level_8` **1→0**
  - Forcecage (original repro steps: popup → Cast Spell → roster picker → `Cast Forcecage (1)`): `spell_slots_level_7` **2→1**, Ruby Dust still consumed from DISK backpack, spell/condition rows unchanged in shape (no slot-specific row existed in the paying lanes before either — payment truth is the bucket delta, matching every sibling lane)
  - Controls: Blade Ward cantrip cast wrote its spell/automation rows with ZERO slot-key movement; Web lv2 through the gated confirm family still paid `spell_slots_level_2` **3→2** (generic gate unaffected).
- Cleanup: Admin in-app clears (Change Data + Campaign Log via DeleteConfirmModal) → GET-verified `change-data {}` + `log []` after browser close, disk store files ABSENT; DivinationWizard.json restored byte-exact from cp-copy (md5 `e754d3e7488c18524699f70bca9521fa`, registry pin-match); `git status --porcelain public/` EMPTY.

**Test/lint results:** `npx vitest run useAreaEffectHandlers.slot-payment.test.js` 6/6 green; touched area `src/hooks/combat/` + `src/components/char-sheet/char-spells/` = 292 files / 2280 tests green (known-red `useLog.test.js` lanes did not enter this selection); `npm run lint` zero warnings.
