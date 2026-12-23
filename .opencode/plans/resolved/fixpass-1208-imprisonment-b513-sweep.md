# fixpass #1208 — B5-13 residual sweep: imprisonment/Slumber family (S183, #1205 follow-ons 2+3+4)

Queue line: `.opencode/plans/test-maintain-bugs.md` S183 — three faces from #1205's
documented residuals: (a) the read-side `duration || 'Until dispelled'` sibling tail,
(b) the write-side `roll ?? 0`/`total ?? 0` [test-pinned], (c) automationInfoBuilder/save.js
`options: auto.options || []`. Date: 2026-12-23. Leaf executor, LOCAL. CENSUS-FIRST per
face — guard ONLY proven fabrications; keep-with-evidence is the designed outcome for
honest-absence shapes and book-true faces.

## VERDICT SUMMARY (all three faces exist at current bytes; verify-first satisfied)

| Face | Location (current bytes) | Verdict |
|---|---|---|
| (a) `duration \|\| 'Until dispelled'` | `ConditionEffectBadges.jsx:318` (buildImprisonmentBadge) | **KEEP-WITH-EVIDENCE** — book-true display metadata for the sole displayed class |
| (b) `roll ?? 0` / `total ?? 0` | `imprisonmentHandler.js:125-126` (failure leg) + `:310-311` (success leg) | **KEEP-WITH-EVIDENCE** — pinned-intentional fleet contract, unreachable on live paths |
| (c) `options: auto.options \|\| []` | `automationInfoBuilder/save.js:308` | **KEEP-WITH-EVIDENCE** — honest-absence shape, no fabrication-reachable consumer |

**Zero edits, zero pin flips** — no face is a proven fabrication. Fence respected;
in-flight lanes untouched (#1206 Stone Skin, #1207 MA-0013 Counterspell — no file
outside the census was even modified).

---

## Face (a) — read-side `duration || 'Until dispelled'`

### Census (verified at current bytes, content-grep)
- **Location**: `src/components/initiative/ConditionEffectBadges.jsx:318` inside
  `buildImprisonmentBadge` (#1205's hoisted builder). Repo-wide grep: this is the ONLY
  `|| 'Until dispelled'` display tail in the component (all other hits are handler/
  test/disk-row occurrences, not display tails).
- **What routes through it**: BADGE_SPECS `:670-671` — `find: ctx =>
  findDirect(ctx, 'imprisonment')` → `build: buildImprisonmentBadge`. ONLY
  `effect === 'imprisonment'` te rows reach this builder. No other effect class can.
- **The two producers of imprisonment te rows**:
  1. `imprisonmentHandler.js:119` (applyImprisonmentEffect) — stamps
     `duration: 'Until dispelled'` VERBATIM on every spell-lane row. The tail NEVER
     fires for these rows (the field is always present).
  2. GM manual-add — te registry `targetEffectDefinitions.js:1326-1333` declares
     `fields: ['source', 'value']` (verified at current bytes): manual-add writes a
     `value` and NEVER a `duration`. These rows lack the field → the tail fires.
- **Book-truth for the fired class** (Imprisonment):
  - Duration law (owner ruling 2026-11-29, AGENTS.md): indeterminate durations
    ("until cured/dispelled", no finite duration) ⇒ ladder CLASS 5 — cleared ONLY by a
    manual GM action, at no sweep seam.
  - BOTH disk rows author `duration: 'Until dispelled'` (verified at current bytes:
    `public/data/spells.json` 5e row + `public/data/2024/spells.json` 2024 row — the
    2024 row also carries `automation.options
    ['Burial','Chaining','Hedged Prison','Minimus Containment','Slumber']`; the 5e row
    carries NO automation — #1205 census unchanged).
  - The registry's own description (`targetEffectDefinitions.js:1328`): "Only Dispel
    Magic at 9th level can end it" — indeterminate by the book's own design.
  - The fleet info builder hardcodes the same string for this spell
    (`automationInfoBuilder/save.js:307`) — authored metadata, not a fallback.
  - The duration law's own test treats 'Until dispelled' as the class-5 marker string
    (`concentrationBackstopDrainMatrix.test.js:173,184-188` — "class-5 Imprisonment
    ('Until dispelled') gets NO fabricated clock").
- **No finite-duration imprisonment row can exist**: the sole writer stamps
  'Until dispelled' unconditionally; manual-add cannot author duration. The tail
  therefore displays the spell's book-true duration in EVERY reachable case — it can
  never diverge from truth, which is the exact test that separates a fabrication from
  book-true display metadata.
- **Pinned as lane behavior**: #1205's own added absence-face pin
  (`ConditionEffectBadges.control-spells.test.jsx:174` — exact title
  `Imprisoned by Wizard. Until dispelled` + `queryByTitle(/Slumber/)` absent) pins the
  current display: absence claims NOTHING about prisonType, while duration displays the
  class-5 truth.

### Verdict: KEEP-WITH-EVIDENCE — book-true display metadata (queue's first branch)
Citations: duration law class 5 (owner ruling 2026-11-29) · both disk rows author
'Until dispelled' (verified) · the writer stamps it verbatim (:119) · registry
description "Only Dispel Magic at 9th level can end it" · #1205's absence-face pin.
The tail fabricates for NO effect (the sole routed class is Imprisonment) and for no
row shape (the fired case — manual-add — is precisely where the book-true duration is
the correct display). NO GUARD. Contrast with #1205's prisonType fix: prisonType is a
CHOICE-dependent face (a row without it genuinely does not know which of the five was
chosen → absence-claims-nothing), while duration is INVARIANT class metadata for this
spell (same value in every source, stamped by the lane's own writer).

## Face (b) — write-side `roll ?? 0` / `total ?? 0`

### Census 1 — live-producer completeness (can a dice-less saveResult reach the handler?)
Every path that resolves the promise `handle` awaits (imprisonmentHandler.js:304):
1. **NPC leg**: `rollNpcImprisonmentSave` → `rollSaveForCreature`
   (`applyDamage.js:141-151`) ALWAYS returns `{ roll: finalRoll, total, bonus, success,
   rawRolls }` — numeric, always present. `createAutoResolvedSave` (savePrompt.js:373-397)
   copies roll/total into the resolved detail (:380-381).
2. **Player leg, local**: SavePromptModal `submitResultAndClear` dispatches
   `buildResultDispatchDetail` (`SavePromptModal.jsx:274-288, :389-391`) — roll/total
   come from the actual dice (`rollSaveDice` + bonus, :239-270). Always present.
3. **Player leg, cross-tab**: `sendSaveResult` (`savePromptService.js:70-77`) POSTs the
   modal's `resultData`; the SSE value echo feeds `redispatchSaveResult`
   (`App.jsx:108-118, :210`) which replays the SAME stored bytes. Always present.
4. **Reroll leg**: SavePromptModal :451-457 carries roll/total.
5. **Dismiss**: imprisonment does NOT set `resolveOnDismiss` → the promise NEVER
   resolves on dismiss (savePrompt.js:304-324 never-resolves doctrine). The handler
   never sees a dismissed shape.
6. **`refusedNoEffectResult`** (`roll: null`, savePrompt.js:643-645): consumed ONLY as
   modal-local drain `results` state (BlindnessDeafnessModal:270, SaveAttackHealModal:338,
   SetConditionModal:336, AOEConditionModal:765, SaveAttackAoeModal:2349) — never
   dispatched as a 'save-result' event; imprisonment's generic SavePromptModal lane does
   not import it.
7. **Consumerless rescue lane**: gated by the `liveSaveListenerIds` registry — fires
   only when NO live listener exists; cannot resolve a live handler's promise.

⇒ **On EVERY live production path the awaited saveResult carries numeric roll/total.**
The `?? 0` is unreachable defense. The pinned test's mock shape (`{ success }` with no
dice, imprisonmentHandler.test.js:395-408) is producible by NO live producer.

### Census 2 — where could the zeros land (even if reachable)?
- Only into the `lastAttack.targetResults` ledger via `addTargetResult`. The shared
  ledger ALREADY normalizes: `damageRollback.js:242-243` (`roll: result.roll ?? 0` /
  `total: result.total ?? 0`) with JSDoc `:228-229` documenting roll/total as OPTIONAL
  params (`[result.roll]`, `[result.total]`) — the ledger's DOCUMENTED contract accepts
  dice-less results and records 0/0. The handler's `?? 0` is a redundant application of
  the same fleet idiom (`savePrompt.js resolveSaveOutcome :119/:121` does the identical
  normalization for the generic save row). A handler-only guard would be ceremony with
  ZERO behavior delta (the ledger normalizes identically either way), and refusing a
  fully-adjudicated save outcome over a bookkeeping field would be a RULES error.
- **Consumers of targetResults entries read ONLY**: `targetName` + `saveResult`
  (MonsterCardHelpers.js:1834; monsterSpellReflection.js:72/:85) and `appliedDamage` +
  `conditions` (damageRollback.js rollbackAllTargets :351-352). NO consumer reads
  roll/total from a targetResults entry (repo-wide grep).
- **Zero reach**: the campaign-log rows (imprisonmentHandler :148-167, :315-324) carry
  NO roll/total — the composed strings are dice-free; the popups carry none either.

### Census 3 — the pin
`imprisonmentHandler.test.js:395-408` — "save result missing roll/total on the %s path
falls back to 0/0 in the recorded result" (it.each success/failure). Pins the handler's
normalization for the mock-only dice-less shape. PASSES at current bytes (see RAW).

### Verdict: KEEP-WITH-EVIDENCE — pinned-intentional (charter Class A EXCLUSION)
The charter's Class A law excludes "pinned intentional contracts … (report them)".
This face meets the exclusion on all three legs:
1. **Pinned**: :395-408 pins the 0/0 normalization explicitly, both paths.
2. **Intentional fleet contract**: damageRollback JSDoc optional-fields + its own
   `?? 0` normalization + savePrompt resolveSaveOutcome's identical twin — "absent dice
   record as 0/0" is the fleet's deliberate save-record contract, applied consistently
   three lanes over.
3. **Unreachable + zero-reach**: every live producer carries real dice (Census 1); the
   zeros reach no log row, no popup, and no consumer (Census 2).
NO GUARD, NO PIN FLIP. The queue's census question answers itself: the zeros do NOT
reach game state/logs/popups as fabricated values on any live path; the shape is the
pinned-intentional "an absent roll displays/records as 0" contract.

## Face (c) — `options: auto.options || []` (automationInfoBuilder/save.js:308)

### Census
- **Family idiom, not a lone tail**: the identical `options: auto.options || []` appears
  in 17+ sibling builders — temp.js:100/:200, attack.js:144, passive.js:15, damage.js:81,
  core-handlers.js:298/:358/:633/:656/:667/:678, class-feature-handlers.js:105,
  psionic.js:69, combatStance.js:11, combatSuperiority.js:65, spell.js:123, save.js:308.
- **Empty list is the family's pinned expected default**: damage.test.js:40/:124
  (`expect(result.options).toEqual([])`), starry.test.js:201-202 (a declared EMPTY array
  passes through), save.test.js BARE.imprisonment `options: []` (:197-205) + the
  propagation pin (:355-357 — a declared options list rides through verbatim).
- **Consumer trace (the decider)**: the imprisonment info row routes via routeSaveStyle
  → `result.actions` (automationRouter.js:184-191, :18-26). EVERY options-reading
  consumer in the repo is type-gated away from imprisonment:
  - `useCharActionsAutomation.js:165`, `CharSpecialActions.jsx:351/:1024`,
    `handleNpcSaveDamage.js:168/:546` — `type === 'damage_bonus' && options?.length > 0`
    gates (imprisonment rows are type 'imprisonment' — excluded).
  - `monsterSummon.js:46-47` gates `Array.isArray(options) && length > 0` BEFORE
    MonsterAction.jsx:297 maps (summon lane — excluded).
  - `ShieldBashChoiceModal.jsx:40` — shield bash attack-rider lane only (and THAT lane
    carries its own fallback — see follow-on 3; not this row, out of fence).
  - `LogSpellEntry.jsx:90` `entry.options?.map` — the LOG lane (different producer; log
    rows never carry info-builder rows); `[]` maps to nothing anyway.
  - **NO consumer keyed on type 'imprisonment' reads `options` anywhere.**
- **The info row never feeds the handler**: the write-side guard reads the ORIGINAL
  spell automation (2024 disk row / imprisonmentService.js:22 envelope — #1205 census),
  never the collector's info row. The info row's `options` cannot fabricate a prison
  type into the te row — the only prisonType stamper is #1205's validate-first guard,
  which REFUSES on absent options.
- **`[]` claims nothing**: every reachable render path maps/gates — an empty list renders
  nothing (honest absence). It asserts no prison type, no default, no choice.

### Verdict: KEEP-WITH-EVIDENCE — honest-absence shape (claims nothing)
The empty-list fallback is the family's pinned, type-gated-away idiom; no consumer
fabricates from it (the fabrication-shaped options fallbacks in the repo live in OTHER
lanes — follow-on 3). NO GUARD.

---

## Fixes
**NONE.** All three faces are keep-with-evidence; the fence saw zero writes. In-flight
lanes #1206 (Stone Skin) and #1207 (MA-0013 Counterspell) untouched — no file outside
the three census targets was modified (none were modified at all).

## Pins flipped/added
**NONE.** No guard verdicts ⇒ no pin flips were warranted (the standing law's flip
mandate attaches to guard fixes only; "never delete-a-test-to-pass" is moot — nothing
was deleted). The evidence pins cited above were verified PASSING at current bytes:
- Face (a): `ConditionEffectBadges.control-spells.test.jsx:174` absence-face pin.
- Face (b): `imprisonmentHandler.test.js:395-408` 0/0 normalization pin (both paths).
- Face (c): `save.test.js` BARE.imprisonment `options: []` + :355-357 propagation pin.
- #1205 controls: the 5-face refusal suite (imprisonmentHandler.test.js:435-459) and
  the badge-family 21-file lane — both green (RAW below).

## RAW vitest numbers
Scoped run (affected + lane files — imprisonmentHandler.test.js,
imprisonmentHandler.restore-balance.test.js, imprisonmentHandler.helpers.test.js,
imprisonmentService.test.js, ConditionEffectBadges.control-spells.test.jsx,
automationInfoBuilder/save.test.js):

    Test Files  6 passed (6)
         Tests  89 passed (89)
      Duration  1.55s

Badge-family control (ALL 21 `ConditionEffectBadges*.test.*` files — #1180/#1205's
lane, byte-identical to #1205's control numbers):

    Test Files  21 passed (21)
         Tests  137 passed (137)
      Duration  2.46s

Lint (`npx eslint` on the three face files — ConditionEffectBadges.jsx,
imprisonmentHandler.js, automationInfoBuilder/save.js — `--max-warnings 0`):
**LINT CLEAN** (zero warnings). No-timers guard: N/A (zero edits). Full suite NOT run
(scoped-verify law).

## Follow-ons (report, don't touch)
1. **Fleet dice-absence normalization points** — `damageRollback.js:242-243`
   (addTargetResult `?? 0` + optional-fields JSDoc) and `savePrompt.js:119/:121`
   (resolveSaveOutcome `?? 0`). Face (b)'s census shows THESE are the fleet's
   canonical normalization sites. If the owner ever rules absent dice should be
   refused/loud rather than recorded 0/0, the change lands there (fleet-wide,
   semantics question — owner short-list candidate). Out of fence here:
   damageRollback.js is #1207 Counterspell in-flight territory.
2. **#1205 follow-on 1 still open** — te registry fields mismatch
   (`targetEffectDefinitions.js:1332` `fields: ['source', 'value']`): the GM
   manual-add form still cannot author prisonType/duration. Owner short-list
   (semantics: should manual-add author them?). Face (a)'s verdict stands
   REGARDLESS — for manual-add rows the book-true duration display is correct.
3. **ShieldBashChoiceModal.jsx:40** — `action?.options?.length ? action.options :
   [{ name: 'Push' }, { name: 'Prone' }]`: a fabrication-SHAPED options fallback found
   during face (c)'s consumer trace (shield bash lane). Out of fence/out of S183
   scope — queue-worthy if the owner wants a sibling sweep.
4. **5e Imprisonment disk row carries NO automation field** (#1205 census, unchanged
   at current bytes) — informational; the imprisonmentService envelope covers the
   handler lane and the 2024 row authors options for the info builder.
