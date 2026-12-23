# fixpass#1251 — S221 copy-honesty micro-cluster (H3+H4+H5 from #1247) — per-face census + verdicts

**Queue line:** S221 (.opencode/plans/test-maintain-bugs.md) — the copy-honesty micro-cluster: (H3) the envenom log copy hardcodes "2d6 Poison" [attackRiderHandler.js:802]; (H4) saveAttackHandler.js:50 `|| '10'` copy contradicts the book's 15 ft if it ever fires; (H5) InlineChoiceModals.jsx:139 hardcodes the "+5 bonus" chooser label.
**Fixpass:** #1251 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1247-s207-batch1-producer-tails.md` — faces 8-11 (the KEEP verdicts) + follow-ons H3/H4/H5.
**Governing principle (dispatch):** the display shows what the source writes [item-29=A display-honesty law] — align each face to the authored data, or keep-with-evidence with the census.

---

## PER-FACE CENSUS + VERDICTS

Method (per the dispatch): locate each face at current bytes → census what the copy CLAIMS vs what the SOURCE WRITES (producer/row face) → verdict ALIGN (the copy reads the authored face — minimal, the lane's display idiom) or KEEP-WITH-EVIDENCE (hardcode exact for every live producer AND stable face — record the census).

| # | Face (cite → current bytes) | Copy claims | Source writes | Census (producers/rows) | Verdict |
|---|---|---|---|---|---|
| H3 | `attackRiderHandler.js:802` (envenom log copy; located at :802 pre-edit, post-edit :808) | `2d6 Poison damage (${poisonDamage}) applied to ${targetName} on failed Cunning Strike poison save` — expression + type HARDCODED | The validated `damageExpression` / `damageType` locals (the #1247 gate :779-785 proves both non-empty strings before this line) — both IN SCOPE at the log site | The one live passive authors `damageExpression: "2d6"` + `damageType: "Poison"` (2024/classes.json:10017-10018 — the book's "2d6 Poison damage", description :10012). Hardcode exact for the live producer, but the authored face is one interpolation away and a future data change (e.g. 1d8) would make the copy lie — the cluster's own #1247 H3 follow-on said exactly this | **ALIGN** — the log row interpolates the two validated locals. Byte-identical for the live row (happy-path pin fixture authors 2d6/Poison — stayed green unedited). |
| H4 (PRIORITY) | `saveAttackHandler.js:50` (push case of getRiderDescription; located at :50 pre-edit, guard post-edit :62-66) | `the target is pushed ${dist} ft` with `dist = effectValue?... \|\| '10'` — a valueless effectValue laundries into **"10 ft"** | `auto.effectValue` — the authored face. Call sites :569 (effectOnlyPopup description) + :603 (roll notes); copy-only, zero writes (the enforcement value rides the te lane's own writes — #1247 faces #10/#11) | **Every `effectValue` row in public/data is `"15_ft"`** (repo-wide grep: exactly 3 — 2024/classes.json:4262 Wrath of the Sea, :4316/:4332 Oceanic Gift; no 2014 rows). The book fixes 15 ft (classes.json:4249 "pushed up to 15 feet"). The `\|\| '10'` tail is corrupt-only BUT its laundered copy CONTRADICTS the book — per the dispatch, a copy that can contradict the book is not a stable hardcode | **ALIGN — the honest-absence idiom** (the lane's own sanctioned pattern: fix#167, useAttackDamageResolution.js:1429-1438 — "No parseable number → loud console.error + general wording (no fabricated distance)"). `|| '10'` RETIRED: valueless/unparsable effectValue → loud `[saveAttackHandler]` console.error + `the target is pushed` (no fabricated distance; the push claim itself stays true — the effect's semantics). NOT `|| '15'`: that would still be a silent value-fabricating fallback (B5-13 class) claiming a distance the source did not write — the dispatch sanctioned "align to the book/data **or the honest-absence idiom**", and the data authors per-row values, so the honest face for a missing value is absence. |
| H5 | `InlineChoiceModals.jsx:139` (next_attack_bonus chooser hint; located at :139 pre-edit, post-edit :158 via helper :38-46) | `— Next attack against target gains +5 bonus` for ANY next_attack_bonus option — value HARDCODED | `opt.value` rides the option row (the modal maps FULL option rows: `riderOptions.map((opt, i) =>`) | **Producer census (the decisive find): NO live producer exists for the `attackRiderOptions` modal payload.** The producer (`combatSuperiorityHandler.js:550` — `{ maneuver, riderOptions, targetName, playerStats, campaignName, description }`) was removed 2026-08-10 (563f5e3fb; the brutal-strike rider now applies immediate via executeAttackRider.js `applyBrutalStrikeRider`). The routing branch (useAttackDamageResolution.js:1072) + display face + confirm lane (handleAttackRiderOptionSelect :1399) survive, exercised ONLY by test fixtures. The rows that WOULD ride a resurrected lane: Sundering Blow authors `value: 5` (2024/classes.json:581 lv13, :745 lv17 — the book's "+5 bonus to the roll", description :553); the GM-add lane prefills 5 (targetEffectDefinitions.js:70) | **ALIGN** — the hint reads the authored `opt.value` via the lane's fix#167 idiom (module-scope `nextAttackBonusHint`: finite + > 0 → exact `+N`; else loud console.error + general wording, never a fabricated bonus). Rationale: (1) the cluster's governing principle — display shows what the source writes; (2) the SAME lane's confirm leg was already converted by fix#167 for exactly this hardcode class (its comment names "feats.json Hamstring value:10, upcasts, homebrew" as the misreport variants) — leaving the chooser hint hardcoded makes the lane internally inconsistent; (3) minimal — one helper + one interpolation; (4) the face is test-exercised, so the align future-proofs a resurrected producer. The producerless-lane finding is recorded as follow-on F4 (dead-code-vs-restore is an owner/semantics question — NOT auto-dispatched). |

**Net:** 3 ALIGNS (H3 interpolation of the validated locals · H4 honest-absence retire of the book-contradicting tail · H5 authored-value hint with the lane's idiom) · 0 keeps among the named faces (the adjacent keeps are recorded below). No owner short-list item arose.

---

## Fixes (3 source files + 3 test files — the fence)

1. **`src/services/automation/handlers/combat/attackRiderHandler.js`** (:798-809) — the envenom log row's `description` interpolates `${damageExpression} ${damageType}` (the #1247-validated locals) instead of the hardcoded "2d6 Poison"; census comment at the face. The :755 header comment ("apply 2d6 Poison damage ignoring resistance") is KEPT — accurate for the live producer, and the fence is the :802 log-copy face ONLY (follow-on F5 notes it).
2. **`src/services/automation/handlers/combat/saveAttackHandler.js`** (:49-68) — push case: `|| '10'` retired → `const dist = effectValue?.replace('_ft','')?.replace('_','')`; falsy → loud `[saveAttackHandler] push rider authors no effectValue distance — logging the push without a fabricated distance (B5-13):` console.error + `return 'the target is pushed'`; authored values ride VERBATIM (byte-identical extraction for every live "15_ft" row and every test fixture). The :46 speed_reduction `|| '15'` twin is UNTOUCHED (#1247 face #10 KEEP — producerless case; fence is the :50 face ONLY; follow-on F3).
3. **`src/components/char-sheet/modals/InlineChoiceModals.jsx`** (:28-46 helper + :158 label) — module-scope `nextAttackBonusHint(value)`: `Number(value)` finite + > 0 → `— Next attack against target gains +${bonus} bonus`; else loud `[attackRiderOptions]` console.error + `— Next attack against target gains a bonus to the roll`. The label line calls it with `opt.value`. Census comment on the helper (incl. the producerless-lane note). The :138 disadvantage hint (no numeric claim) and the :156-157 push_15ft/speed_reduction hints are UNTOUCHED (F1/F2 record them).

**Test files (3):** attackRiderHandler.test.js (1 new pin — the happy-path pin stayed green unedited) · saveAttackHandler.handle-2.test.js (the laundered popup row MIGRATED out of the silent it.each table into its own loud pin; the three authored-value extraction rows stayed byte-identical) · CharActionModals.inline-modals.test.jsx (1 new pin — the existing chooser contract test stayed green unedited).

In-flight lanes untouched: #1248's census defers these two files' named copy faces to this fence (owned here); #1250's giantAncestryTraits.js, the held H1 d20RollComputation.js, conditionEffects.js, and the storeSpellLastAttack caller lanes — NOT touched. The attackRiderHandler.js/.test.js diffs carry PRE-EXISTING uncommitted landed work (#1247's guards + pins, other in-flight passes) — NOT this pass; this pass's hunks are the three faces + their pins above. `public/data/**` read-only census. Git strictly read-only. Campaign data: none (code-only lane).

---

## Pins (strongest form — no deletions-to-pass)

**MIGRATED (1):**
1. **saveAttackHandler.handle-2.test.js** — the it.each row `'push defaults to 10 ft and honors a saveType override'` (fixture `{ effect: 'push', saveType: 'STR' }` → pinned the laundered 'pushed 10 ft') LEFT the silent table and became its own pin (the face now errors loudly, so it cannot live in a table whose body asserts no spy). The row's falsifier role is preserved STRONGER: the new pin asserts the honest copy `'...the target is pushed.'` (full popup toEqual) + the EXACT loud message (second arg `undefined`). **The falsifier:** reverting the `|| '10'` tail re-adds "10 ft" and silences the error → fails. The three authored-value rows (roll-notes `'10_ft'`/`'5_ft'` → 'pushed 10 ft'/'pushed 5 ft', pushEffect-normalization `'10_ft'`) stayed byte-identical — extraction reads the authored value, unchanged. The it.each comment was updated to record the move (the no-legacy policy migrates the fixture with the removal).

**ADDED (2 new pins + 1 strengthened existing face):**
2. **attackRiderHandler.test.js** — `'Envenom Weapons log row shows the authored expression/type, not a hardcoded 2d6 Poison (fixpass#1251)'`: passive authors `damageExpression: '1d8'` + `damageType: 'Cold'` → `rollExpression` called with '1d8', `applyDamageToTarget` with `['Cold']` + total 6, and the log row `'1d8 Cold damage (6) applied to Goblin on failed Cunning Strike poison save'`. **The falsifier:** the hardcoded copy would print "2d6 Poison" → fails. The happy-path pin (fixture 2d6/Poison → byte-identical row) is the accept-face control; #1247's two envenom refusal pins stay green.
3. **CharActionModals.inline-modals.test.jsx** — `'attackRiderOptionsModal next_attack_bonus hint: authored value renders, valueless option refuses a fabricated bonus'`: option with `value: 3` → `/gains \+3 bonus/` present AND `queryByText(/\+5 bonus/)` ABSENT (the divergent-authored-value falsifier against the hardcode); valueless option → `/gains a bonus to the roll/` + the exact loud message (second arg `undefined`). The existing chooser contract test (push_15ft hint render + dispatch + Skip) stayed green unedited.
4. **saveAttackHandler.handle-2.test.js** — the migrated pin (#1 above) doubles as the accept/refusal pair carrier: the table rows pin the authored-value extraction accept faces; the standalone pin pins the refusal face.

**KEPT (green, unedited):** the #1247 landed pins (the two envenom refusal pins + the happy-path exact-row pin — all green under the H3 align; the conditionEffects/ac_penalty/brutalStrike/giantAncestry batch-1 pins — control batch 5 below); the saveAttackHandler extraction rows; the CharActionModals chooser contract test; the ConditionEffectBadges next_attack_bonus badge lane (reads `ctx.effects.riderAttackBonus` — already the authored face, out of fence). **No test deleted.** Net census-test count: +2 new its, 1 row migrated (table row count −1, standalone +1).

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-edit (final state).

**Affected (the 3 edited test files):**
```
npx vitest run src/services/automation/handlers/combat/attackRiderHandler.test.js \
               src/services/automation/handlers/combat/saveAttackHandler.handle-2.test.js \
               src/components/char-sheet/CharActionModals.inline-modals.test.jsx

 Test Files  3 passed (3)
      Tests  80 passed (80)
   Start at  05:38:14
   Duration  1.41s (environment 37%, transform 28%, import 15%, tests 12%, setup 7%)
```

**Control batch 1 — the rider/envenom lanes (all attackRiderHandler siblings, 10 files):**
```
npx vitest run attackRiderHandler

 Test Files  10 passed (10)
      Tests  78 passed (78)
   Start at  05:38:24
   Duration  886ms (environment 50%, transform 22%, import 16%, setup 9%, tests 3%, worker 1%)
```

**Control batch 2 — the save-attack lane family (3 files):**
```
npx vitest run saveAttackHandler

 Test Files  3 passed (3)
      Tests  82 passed (82)
   Start at  05:38:25
   Duration  780ms (environment 33%, transform 32%, import 23%, tests 6%, setup 6%)
```

**Control batch 3 — the modal host family (InlineChoiceModals mounts via CharActionModals, 30 files):**
```
npx vitest run CharActionModals

 Test Files  30 passed (30)
      Tests  130 passed (130)
   Duration  2.77s (environment 31%, transform 31%, import 27%, tests 6%, setup 5%)
```

**Control batch 4 — the chooser confirm-lane family (30 files):**
```
npx vitest run useAttackDamageResolution

 Test Files  30 passed (30)
      Tests  202 passed (202)
```

**Control batch 5 — #1247's batch-1 pin lanes (5 files; the sixth — attackRiderHandler.test.js — ran in the affected batch):**
```
npx vitest run src/services/combat/conditions/conditionEffectsCompute.test.js \
               src/hooks/combat/saveProcessing.ac-penalty.test.js \
               src/components/char-sheet/modals/shared/SaveAttackAoeModal.ac-penalty.test.jsx \
               src/services/combat/steps/attackRollDamageSteps-automationBonuses.test.js \
               src/services/automation/handlers/class-other/giantAncestry-frostsChill.test.js

 Test Files  5 passed (5)
      Tests  290 passed (290)
```

**ESLint (all 6 edited files, `--max-warnings 0`):**
```
npx eslint src/services/automation/handlers/combat/attackRiderHandler.js \
           src/services/automation/handlers/combat/attackRiderHandler.test.js \
           src/services/automation/handlers/combat/saveAttackHandler.js \
           src/services/automation/handlers/combat/saveAttackHandler.handle-2.test.js \
           src/components/char-sheet/modals/InlineChoiceModals.jsx \
           src/components/char-sheet/CharActionModals.inline-modals.test.jsx --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

**Syntax gate:** `node --check` on the two .js sources OK (InlineChoiceModals.jsx is JSX — covered by ESLint + the vitest render lane).

**Totals:** 81 file-runs / 862 test-runs passed across the affected + control batches; 0 failures (control batches re-ran affected files — overlaps counted per-run, as in the #1241/#1245/#1247 records).

---

## Follow-ons (report, don't touch)

- **(F1) `InlineChoiceModals.jsx:157` (pre-edit :141) — the speed_reduction chooser hint hardcodes "Reduce target's speed by 15 feet"** while the authored face is `opt.value` ("15_ft_until_start_of_next_turn" on BOTH live Hamstring Blow rows, 2024/classes.json:414/:571; the Slasher feat authors `value: 10` — feats.json:2867-2871, the book's "reduce the Speed of that creature by 10 feet"). This is the SAME hardcode class as H5 — fix#167's comment (useAttackDamageResolution.js:1434-1436) names exactly this variant ("feats.json Hamstring value:10, upcasts, homebrew") as the misreport class the confirm leg was already converted off. OUT of the named faces (the dispatch cites :139 three times; the fence is "ONLY on the verdicts above") → reported for its own turn. The lane is producerless today (F4).
- **(F2) `InlineChoiceModals.jsx:156` (pre-edit :140) — the push_15ft hint "Push target 15 feet" is a KEEP-WITH-EVIDENCE (census recorded):** the number is embedded in the authored EFFECT KEY itself ('push_15ft'; routing stays exact-match 'push_15ft' per useAttackDamageResolution.js:1442's comment, and the confirm leg parses the number FROM the key at :1444 — write and log share one number). The display mirrors what the key writes; both live Push rows (Brutal Strike Forceful Blow classes.json:409/:566, Open Hand Push :6801 — "pushed up to 15 feet") are exact-match. Stable.
- **(F3) `saveAttackHandler.js:46` — the speed_reduction `|| '15'` twin of the guarded push case:** #1247 face #10's KEEP verdict stands (case producerless from live data — all three effectValue rows are push "15_ft"). Census note for its own turn: the case's double-replace token shape ('15_ft_until_start_of_next_turn' → '15until_start_of_next_turn') is a latent garbage-copy face, equally producerless. Not a named face; not touched.
- **(F4) The producerless attackRiderOptions lane (the H5 census find):** the modal payload producer was removed 2026-08-10 (563f5e3fb — combatSuperiorityHandler.js:550; git log -S verified: added 2967ccc69 2026-07-14, removed 563f5e3fb). The routing branch (useAttackDamageResolution.js:1072-1073), the display face (InlineChoiceModals.jsx:133-170), and the confirm lane (handleAttackRiderOptionSelect :1399-1484, incl. the fix#167 write+log legs) survive, exercised only by test fixtures (maneuvers.test.js:422 fabricates the serviceResult; CharActionModals.inline-modals.test.jsx + the optionSelect/optionSelectLatch tests fabricate payloads). Whether this lane is dead code (charter Class E — verify-trace at the 100%-sure bar) or awaits a producer restore is a semantics/owner question → short-listed by classification, NOT auto-dispatched, NOT touched.
- **(F5) `attackRiderHandler.js:755` header comment** ("Envenom Weapons: when Poison option of Cunning Strike fails, apply 2d6 Poison damage ignoring resistance") — still says "2d6 Poison"; accurate for the live producer, and the fence scoped the H3 face to the :802 log-copy line only. A future comment pass may generalize it; recorded here so the census is not lost.
- **(Carried) #1247's H1/H2/H6 remain open** (d20RollComputation.js:123 twin — EXCLUDED from this fence by dispatch; the giantAncestryTraits.js damage-field twins — #1250's file; the EffectAdder cleared-input lane) — unchanged by this pass.

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read/git-history-verified this pass — the three faces located (H3 :802, H4 :50, H5 :139 — all at the cites, no drift); the producer censuses (the envenom passive classes.json:10011-10023; the repo-wide effectValue grep — exactly 3 rows, all push "15_ft"; the Sundering Blow rows :579-582/:743-746 + the book description :553; the Chooser-lane producer git archaeology — 2967ccc69 added, 563f5e3fb removed, HEAD has zero non-test producers); the lane-idiom precedents (fix#167 useAttackDamageResolution.js:1429-1438 — the authored-value-or-general-words idiom this cluster aligned to on BOTH H4 and H5); the call-site census (getRiderDescription :569/:603 copy-only; nextAttackBonusHint render-path).
- Fence honored: edited ONLY the 3 fenced source files' named faces + their 3 test files (+ this record). d20RollComputation.js / giantAncestryTraits.js / conditionEffects.js / the storeSpellLastAttack caller lanes — untouched. #1248's deferred fence (attackRiderHandler.js + saveAttackHandler.js named copy faces) — owned and executed here. `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): H3/H5 resolved as display-honesty ALIGNs (copy faces aligned to the authored face — the cluster's own verdict classes, no owner question); H4 resolved as the B5-13 no-fallback family (silent value-fabricating tail retired → loud + honest absence, zero fabricated value). F4 (the producerless lane) is the only item touching a semantics question (dead-code-vs-restore) → owner short-list by classification. No other owner items arose.
