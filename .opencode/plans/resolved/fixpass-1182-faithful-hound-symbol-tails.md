# fixpass#1182 — faithfulHound twin faces + symbolHandler stored-record tails (program queue S108)

Date: 2026-12-22 · Fixpass #1182 · Class C census-first (per-face valves) · Fence: faithfulHoundHandler.js + its test file (symbolHandler.js UNTOUCHED — census exit taken, see face [c]).

Precedent recovery: `.opencode/plans/resolved/fixpass-1076*.md` does NOT exist (glob census of `.opencode/plans/**/*1076*` = empty) → per the brief, the twin's CURRENT BYTES are the precedent: `src/services/automation/handlers/spells/guardianOfFaithHandler.js` (read in full at current bytes; #1169's landed re-shape included — nothing misattributed).

## Root cause

faithfulHoundHandler is the IDENTICAL twin of guardianOfFaithHandler (both lane GZ, GX4=C owner ruling 2026-11-30; the hound header even cites the guardian's SP-112 force-record precedent). #1076-fu1 retired the guardian's `spell.level || 4` and `markerName || GUARDIAN_BUFF_NAME` fabrications but the SAME tails survived in the hound (the family #1076-fu1 should have swept — Class C):

- **[a]** `spell.level || 4` ×3: `resolveHoundDamageFormula`'s ladder-rung pick (old :60), `buildHoundBuffRow`'s stored `slotLevel` (old :132 — the summons log copy quotes it), and the ladder-refusal `console.error` interpolation (old :153). A corrupt/missing-level spell row launders a fabricated slot level 4 into the ladder rung AND the stored buff row. The 5e disk row authors level 4 (header census; 2024 has no Faithful Hound row at all).
- **[b]** `force.markerName || HOUND_BUFF_NAME` in `resolveHoundBiteTarget` (old :342): the range-gate marker input for `isWithinRange` was fabricated for a corrupt stored record. `isValidHoundForce` (#1057) proves damageFormula/damageType/attackBonus/biteRangeFt but NOT markerName — the queue's warning verified at current bytes. A fabricated markerName misidentifies the target token (the guardian-side twin's exact retired rationale).
- **[c]** symbolHandler.js stored-record tails (old :481/:487/:507/:539 + arm-time :257/:254) — CENSUS-FIRST candidate; census verdict below: keep-with-evidence, NOT forced.

## Fix (faithfulHoundHandler.js only — exact #1076-fu1 twin mirror)

1. **[a]** `handle()` now opens with the twin's validate-first guard: `const slotLevel = parseFiniteFace(spell.level)` (the file's existing #1081 `parseFiniteFace` idiom — finite faces, numeric strings included); null ⇒ loud `console.error` naming the corrupt row + honest popup `"...the spell row's level could not be resolved — zero writes."` with NO spend claim (S98/#1169 post-spend doctrine — handle() runs AFTER the slot pay) + ZERO state writes. Guard order mirrors the twin: level → ladder → damageType → duration.
2. **[a]** `resolveHoundDamageFormula(spell, slotLevel)` — the internal `spell.level || 4` read is DELETED; the rung pick rides the caller's validated face (the `resolveGuardianDamage(spell, slotLevel)` twin shape). The ladder refusal's `console.error` now interpolates the validated `${slotLevel}` (the twin's :235 shape).
3. **[a]** `buildHoundBuffRow({ slotLevel, playerStats, ... })` — `spell` param removed (it existed ONLY for the fabricated slotLevel); the stored row carries the bare validated pass-through (the `buildGuardianBuffRow` twin shape). Call site passes `slotLevel` from handle()'s guard.
4. **[b]** `resolveHoundBiteTarget` gains the consumption-seam guard immediately BEFORE the `isWithinRange` read (the `guardianForVictim` twin position): `typeof force.markerName !== 'string' || force.markerName.trim() === ''` (the file's own inline authored-text idiom from `isValidHoundForce`) ⇒ loud `console.error` + the bite lane's pinned corrupt-record refusal idiom (#1057 sibling: `houndRefusal` refusal row + popup, ZERO state writes — no latch, no bite log). The fabricated face never reaches the range gate; `isWithinRange(targetName, force.markerName, rangeFt)` is now a bare read. biteRangeFt needed no new guard — `isValidHoundForce` already proves it positive-finite (the caller's gate runs before `resolveHoundBiteTarget`).

## Faces handled

- **[a] FIXED** — three `spell.level || 4` faces retired; validate-first guard + validated pass-through, exact #1076-fu1 shape. Verified at current bytes first (all three cites alive; #1169's re-shape present and untouched).
- **[b] FIXED** — `force.markerName || HOUND_BUFF_NAME` retired; consumption-seam validate-first guard in the bite lane's own refusal idiom. `isValidHoundForce`'s bite-field coverage confirmed intact (its pins untouched).
- **[c] KEEP-WITH-EVIDENCE (census exit — no code change, symbolHandler.js untouched)** — arm-time table authorship covers EVERY healthy face:
  - Record producer census: `armSymbolGlyph` (:248-266) is the ONLY writer of symbol records; `updateSymbolRecord` patches only `phase`/`activeRound`/`__remove`. `findSymbolRecord` matches `effect === 'symbol'`.
  - `:481 record.dcSuccess || 'none'` (consumed in `applyDeathGlyphDamage` only): ALL 14 table rows (8× SYMBOL_GLYPHS_5E + 6× SYMBOL_GLYPHS_2024) author `dcSuccess` ('half' death / 'none' rest) ⇒ healthy records always carry a truthy value; tail dead on healthy paths.
  - `:487 record.damageType || 'Necrotic'`: `:487` sits in `applyDeathGlyphDamage`, reached only when `record.glyph === 'death'` (router :617 precedes the condition/te branches); BOTH tables' death rows author `damageType: 'Necrotic'` ⇒ tail dead on healthy death records.
  - `:507`/`:539 record.durationText || '1 minute'` (`applyConditionGlyph`/`applyTeGlyph`): death rows author `durationText: null` BUT death routes to `applyDeathGlyphDamage` at :617 BEFORE these branches; every condition row (fear/pain/sleep/stunning) and te row (discord/hopelessness/insanity) authors '1 minute'/'10 minutes' ⇒ tail dead on healthy records reaching these seams.
  - `:257 deathDamageExpression || SYMBOL_DEATH_DAMAGE_EXPRESSION` (arm-time): `handle()`'s payload sources `resolveDeathDamageExpression(spell)`, which ALWAYS returns a non-empty string — the row's ladder expression when authored (2024 row), else the BOOK-VERIFIED constant '10d10' for the 2014 row that authors no damage field (a pinned intentional contract, cited in-file — excluded from Class A per the charter); `SymbolGlyphModal.jsx:36` passes it through verbatim.
  - Corroboration: `symbolHandler.test.js` already pins the table authorship itself (death `dcSuccess: 'half'` :204/:326, sleep `durationText: '10 minutes'` :236-237, death record `damageType: 'Necrotic'` :170/:328).
  - Residual exposure: ONLY hand-corrupted `activeBuffs` records (edited outside the arm lane) — the same class #1074 guarded on the guardian READ side, but the queue designated this face census-first with an explicit keep-with-evidence exit; the census took it. Per charter hard gate (4) (behavior change not derivable from an existing ruling), a symbol-side read-side gate is NOT auto-dispatchable — see follow-ons.

## Pins flipped/added (faithfulHoundHandler.test.js)

FLIPPED: none — census found NO test pinning the old fallback behavior (every fixture seeds `level: 4` + `markerName`; `triggerSpellsGz.test.js` mocks `executeHandler` so the real handler never runs on its level-less fixture; `execution.laneGz.test.js:105` seeds `level: 4`). Nothing deleted, nothing weakened.

ADDED (regression pins — no sibling covers the hound faces; shapes mirror the twin's #1076-fu1 pins):
1. `Class A #1182: a spell row with a %s level refuses console-only with zero state writes (never fabricated slot level 4)` — it.each ×3 (missing / null / non-numeric level): errSpy called, `setRuntimeValue`/`addExpiration`/`addEntry` NOT called, popup contains ' — zero writes.' (the guardian twin's it.each shape).
2. Cast-recipe strengthening: `slotLevel: 4` added to the buff-row `toMatchObject` (the healthy validated face; the guardian twin pins its slotLevel the same way).
3. `Class C #1182: a stored record with a %s markerName refuses the bite LOUDLY — refusal row, no range read, no latch write (never fabricated)` — it.each ×2 (missing / empty-string-the-falsy-laundering case): exact console.error string pinned, `res.message` contains 'corrupt', `isWithinRange` NOT called (the fabricated face never reaches the gate), no latch write, exactly one `faithful_hound_refused` row + no bite log (the #1057 corrupt-record idiom).

## RAW vitest numbers

Scoped verification ONLY (per discipline — never the full suite):

```
npx vitest run src/services/automation/handlers/spells/faithfulHoundHandler.test.js
 Test Files  1 passed (1)
      Tests  19 passed (19)
   Duration  990ms
```

19 = 14 pre-existing (all still pass — no regression, no flip needed) + 3 level pins + 2 markerName pins. symbolHandler.test.js NOT run (file untouched by this fixpass).

```
npx eslint src/services/automation/handlers/spells/faithfulHoundHandler.js src/services/automation/handlers/spells/faithfulHoundHandler.test.js --max-warnings 0
(exit 0 — zero warnings, zero errors; complexity/max-statements budgets clear)
```

## Follow-ons (report, don't touch)

1. **symbolHandler read-side gate (OWNER SHORT-LIST candidate, hard gate 4):** the census proved the tails dead on healthy paths, so no guard was forced. IF the owner ever rules that hand-corrupted symbol records deserve the guardian's #1074 `isValidGuardianRecord`-style read-side gate, that is a semantics/design call — not auto-dispatchable under the charter. Recorded here so the census evidence survives.
2. **`resolveDeathDamageExpression` raw `spell.level` read (:137):** already pinned-safe by #1072 — `handle()`'s `spell.level == null` guard (:196) runs first and the in-file comment records handle() as the resolver's ONLY caller (verified: no other caller exists per grep census). No action; noted for completeness of the symbolHandler face-[c] read.
3. No timers, no campaign data, no server routes touched — code-only lane, test-campaign untouched.
