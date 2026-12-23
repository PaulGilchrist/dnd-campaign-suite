# fixpass#1226 — S203 push/shove-lane residual census (census-first batch)

**Queue line:** S203 — push/shove-lane residual census [#1224 follow-ons 1+2] (census-first batch)
**Fixpass:** #1226 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1224-push-lane-residuals.md` — the family precedent [face (b1): parse-only-what-s-authored + loud `console.error` + honest null/name, the apply-side guard refuses at application; face (b2): validate-first + loud + honest log where the effect itself is condition-driven and the distance is a narrative rider] + the data-row census method [verify every row reaching the lane authors its value; 10/5 are not rules facts unless a book row states them].

---

## (a) psionicStrikeHandler.js:265/269 — twin-chain hardcoded 10s census → **CLOSE-AS-RECORD (latent flagged debt)**

**Target (current bytes verified):** `resolveThrustChain`'s committed-fail tail —
- `:265` log row: `` description: `${playerStats.name} pushed ${targetName} 10 feet away.` ``
- `:269` popup string: `` return `${targetName} failed the ${saveType} save (DC ${saveDc}) — Prone + pushed 10ft.` ``

Both hardcode the distance; the chain **never reads `option.value`** (re-verified: zero `option.value` hits in the file — the chain reads only `thrustAutomation.saveType/saveDc/oncePerTurn` + `_trackedResources.telekineticThrustUses`).

**Row census (which rows reach the lane, do they author a divergent value?):**

| Face | Method | Result |
|---|---|---|
| Producers of the `telekinetic_thrust` reaction row | content-grep `telekinetic_thrust` across ALL of `public/data/**` | **EXACTLY ONE** — `2024/classes.json:5630-5644` (Telekinetic Adept L7). Authors `options: [{ name: 'Prone + Push 10ft', effect: 'prone_and_push', value: 10 }]` — **`value: 10` authored**. No 2014 row exists. |
| Divergence check vs the hardcoded copy | authored `value: 10` + book text "transport it up to 10 feet horizontally" (`classes.json:5619` description) vs the copy's "10 feet"/"10ft" | **NO DIVERGENCE.** The sole authored value equals the hardcoded copy. The chain's own test fixtures replicate the disk row verbatim (`psionicStrikeHandler.test.js:193`, `thrustRestGate.test.js:116` — `value: 10`). |
| Other row sources | `public/campaigns/**` grep for `telekinetic_thrust` | **ZERO hits** (no custom-feature lane authors the type). |

**Verdict (a): NO divergence → close-as-record report.** The hardcode-vs-data divergence is **latent, not live**: the only row that can reach the lane authors `value: 10`, which equals the hardcoded copy, so the display does not currently lie. Per the task's decision rule ("no → close-as-record report [latent flagged debt — the test header's source-unification flag stands]"), **NO edit was made**. The `telekineticThrustHandler.test.js:11-16` header flag ("No test removals until the source is unified") stands as the resolution path: when the twin sources are unified, the chain should read `option.value` (the #1224 face-(b2) guard shape on `telekineticThrustHandler.applyThrustEffect` is the landed precedent for reading the authored value honestly). #1224's follow-on (f1) is RESOLVED by this census as close-as-record.

---

## (b) The sibling `|| 5` shove tails — B5-13 census per face

### Face (b1) — `telekineticShoveHandler.js:62` (`auto.pushDistance || 5`) → **CORRUPT-ONLY → GUARD (full-shove refusal)**

**What the tail laundered:** a missing/null/zero/non-numeric `auto.pushDistance` → a fabricated `5` that rode into FOUR surfaces: the `ability_use` log ("or be pushed 5 feet", :98), the `save_result` log ("Pushed 5 feet.", :47), the **persisted `telekinetic_movement` te mirror write** (`value`/`movedDistanceFt`, :110-111 — the CLA-357 model: the te row is the push's durable record), and the popup (:119).

**Row census (which rows reach the lane, do they author the distance?):**
- **Lane trace (verified end-to-end at current bytes):** the click row's `action.automation` is the **RAW disk automation** — `feats.json` Telekinesis `benefits[2].automation` → `featBuffService` 2024-lane flattening carries it **by identity** (`featBuffService.ritualMaster.test.js:126` pins `toBe` identity) → `rules.js:246-251` `featBuffs.features` → `rules-actions.js:60` `categorizeFeatures` → `buildItemSummary` preserves `automation` verbatim → `playerStats.bonusActions` row → `CharBonusActions.jsx:595` `onAutomationAction(bonusAction)` → `executeHandler` (`action.automation`) → `HANDLER_MAP['telekinetic_shove']`. The builder envelope (`playerStats.automation.bonusActions`) is a DIFFERENT bucket and never feeds this handler.
- **Sole producer:** `2024/feats.json:3153` Telekinesis `benefits[2].automation` — **authors `pushDistance: 5`** (:3158). The book text (same row, :3133/:3150): "or be **moved 5 feet** toward or away from you". No other `telekinetic_shove` row in `public/data/**`; zero in `public/campaigns/**`.
- **Is 5 a rules fact?** For THIS feature, 5 ft IS the book distance — but it is **authored in the data row**. The rules fact belongs in the data, never in a code fallback (#1224 face-(b2) precedent, verbatim). Absence is reachable only by a corrupt row → **corrupt-only**.

**Game-value reach:** log narrative × 2 + the persisted te mirror write + popup. No position write (the app has no grid token-move lane for push — `elementalStrikesHandler.js:27` comment; the push is GM-adjudicated).

**Effect-shape determination (the divergence rule does NOT apply):** the shove's ENTIRE effect is the movement — there is **no independent condition effect** (contrast #1224 face-(b2), where Prone was distance-independent and the guard dropped only the log tail). This is the **#1222 face-(c) "push WAS the effect → refusal = zero writes"** case: a corrupt distance cannot honestly produce a save prompt ("or be pushed ? feet"), cannot spend the bonus-action latch, and cannot write a te mirror with a fabricated distance.

**Verdict:** corrupt-only → **GUARD**: validate-first (#1222's predicate `Number.isFinite(x) && x > 0`) + loud `console.error` + honest refusal popup + **ZERO writes** (no latch stamp, no save prompt, no log rows, no te mirror, no refusal row — developer guard: a corrupt row is not a feature face, the file-family idiom at `psionicStrikeHandler`'s FENCE-S gates).

### Face (b2) — `class-feature-handlers.js:46` (`pushDistance: auto.pushDistance || 5`, the info builder) → **CORRUPT-ONLY → GUARD (builder honest-null idiom)**

**Same laundering, same census:** the builder reads the same raw disk automation; the sole producer authors `pushDistance: 5`; absence is corrupt-only; 5 is not a code-fallback rules fact (#1224 face-(b2) precedent).

**Game-value reach (censused):** the envelope lands in `playerStats.automation.bonusActions` (via `routeAutomation` pushing `info`). **The envelope's `pushDistance` field has ZERO production readers** — repo-wide `pushDistance` grep: all hits accounted for (the runtime handler reads the RAW auto, not the envelope; the builder's own write + its test pins; unrelated lanes' locals — `combatSuperiorityUtils.js:201`, `wrathOfTheSeaHandler`, `attackRiderHandler.js:664`, the `conditionEffects.js` push-fold's separate `pushDistance` effects field). Display/metadata only — the honest null lands nowhere but the record.

**Verdict:** corrupt-only → **GUARD per #1224's landed collector shape** (face-(b1) mapper precedent — a pure sync collector cannot pop a refusal popup): validate-first + loud `console.error` + honest `null`, the apply-side refusal being face (b1)'s handler guard. This is also the file-family's OWN established builder idiom — `starry.js:19-21` (resourceKey), `reaction.js:57-69/:168/:251/:293/:458/:473` (range/allyRange/uses/usesMax/damageType/damageExpression), `bardic.js:25` (die) all "pass the honest absence through, refusing to fabricate" with a loud `console.error`; the facade delegation probe (`automationInfoBuilder.test.js:91`) already fires those guards on its bare fixtures today (verbose-reporter verified: the new `telekinetic_shove` guard joins them, 2 calls = direct + viaFacade, same as every sibling) — accepted family behavior, green.

**Complexity ratchet (law: baseline never raised):** the inline guard pushed the `telekinetic_shove` method to complexity 16 (> 15 cap). Resolved by **behavior-preserving file-local helper extraction** (`resolveValidatedShovePushDistance`) — the `resolveValidatedPsionicDie` / #842 / `gateThrustChainUses` precedent, and the file already hosts one helper (`resolveDeclaredSaveDc`).

---

## Fixes (landed)

1. **`src/services/automation/handlers/feats/telekineticShoveHandler.js` — `handle`'s read site (was :62).** `auto.pushDistance || 5` replaced with the validate-first guard (#1222's predicate): invalid → loud `console.error` naming the row + the offending value + honest refusal popup (`"${action.name} could not be used — its push distance is missing or invalid. Nothing was spent."`, the file-family's spent-nothing idiom); valid → the authored distance rides verbatim. The guard sits ABOVE the latch check (corrupt data refuses unconditionally — the `psionicStrikeHandler` FENCE-S "above both gate legs" placement). Census + rationale in the guard comment.
2. **`src/services/combat/automation/automationInfoBuilder/class-feature-handlers.js` — `telekinetic_shove` builder.** New file-local helper `resolveValidatedShovePushDistance(auto, featureName)` (complexity-ratchet extraction; census + family-idiom rationale at the helper): valid authored distance rides verbatim; else honest `null` + loud `console.error`. The envelope's `pushDistance` now reads `resolveValidatedShovePushDistance(auto, feature.name)` with a pointer comment at the site.
3. **`psionicStrikeHandler.js` — NOT edited** (face (a) close-as-record: no divergence; the unification flag stands).

**Fence honored:** edited ONLY `telekineticShoveHandler.js` + `class-feature-handlers.js` + their two test files (4 files, `git diff --stat` verified: +151/−14). In-flight lanes untouched (#1223 massHealSpellFactory.js + prayerOfHealingService.js; #1225 automationCollector.js + buildResultMessage.js). `public/data/**` read-only census. Git strictly read-only. Campaign data: none (code-only lane).

---

## Pins handled (strongest form — flips/additions, no deletions)

1. **`telekineticShoveHandler.test.js:171` — FLIPPED (face b1, fabrication-blessing).** "defaults pushDistance and saveType when falsy" (pinned `pushDistance: null` → "5 feet" — the laundered value blessed as expected behavior) → replaced by TWO tests:
   - **ADDED-flip:** "refuses a row authoring %s push distance — loud, honest popup, zero writes (B5-13 / fixpass#1226 face (b1))" — `it.each` over the FOUR corrupt faces the old tail laundered (`null`/`undefined`/`0`/`'abc'`), pinning the exact `console.error` message + echoed corrupt value, the full refusal popup envelope, and ALL FOUR zero-write assertions (`createSaveListener` / `setRuntimeValue` / `addEntry` / `registerTargetEffect` not called). *Falsifier:* restoring `|| 5` (or any fabrication) fails every row.
   - **Coverage-preserved sibling:** "defaults saveType to STR when the row authors none (valid distance)" — the old pin's saveType half (the `|| 'STR'` tail at :115 — a SEPARATE B5-13 face, out of this pass's fence, reported as follow-on (f1)) re-pinned with a VALID distance so the #1226 guard stays untouched.
2. **`class-feature-handlers.test.js` — ADDED (face b2).** "corrupt row — pushDistance %s → honest null + loud console.error, never a fabricated 5 (B5-13 / fixpass#1226 face (b2))" — `it.each` over three corrupt faces (`missing`/`zero`/`'5 ft'` non-numeric — the old tail passed truthy strings through!), pinning `result.pushDistance === null` + the exact `console.error` message + echoed value. `vi` added to the vitest import. *Falsifier:* restoring `|| 5` fails both assertions.
3. **`class-feature-handlers.test.js` — fixture honesty (3 machinery probes).** The saveDc-ternary, ASI-override, and action-derivation probes authored rows WITHOUT `pushDistance` — under the new guard they would console.error on every run (noise misattributed as a defect). Each base now mirrors the disk row (`pushDistance: 5`) with a one-line comment (the file's verbatim-disk discipline; these are saveDc/action/ASI probes, not distance probes). The verbatim-envelope test (:51-78 — authors `pushDistance: 5`, the healthy case) stays byte-exact.
4. **Controls (unchanged, all green):** #1222's landed pins (`attack.test.js:53/:130/:142`, `attackRiderHandler.test.js:350`, `shieldBash.test.js:535`) + #1224's landed pins (`conditionEffectsCompute.test.js:229` inert-key, `telekineticThrustHandler.test.js:406` honest-log, `attack.test.js` corrupt-row pin, the :305 healthy-copy pin) + the psionicStrike Thrust-chain pins (`psionicStrikeHandler.test.js:740` "Prone + pushed 10ft" — untouched, face (a) close-as-record) + the shove/thrust/telekineticMovement/collector/builder-family lanes (11 files — RAW numbers below). No test deleted.

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-extraction (final state).

**Affected files (2 — the flipped/added pins):**
```
npx vitest run src/services/automation/handlers/feats/telekineticShoveHandler.test.js \
               src/services/combat/automation/automationInfoBuilder/class-feature-handlers.test.js

 Test Files  2 passed (2)
      Tests  44 passed (44)
   Start at  03:02:41
   Duration  405ms
```
(Pre-extraction run of the same two files was also green: 44 passed, Start 03:01:54, 592ms.)

**Controls (11 files — #1224 landed pins + shove/thrust lanes + psionicStrike lanes + builder family + collector routing):**
```
npx vitest run attack.test.js telekineticThrustHandler.test.js conditionEffectsCompute.test.js \
               psionicStrikeHandler.test.js psionicStrikeHandler.thrustRestGate.test.js psionic.test.js \
               automationInfoBuilder.test.js misc.test.js automationCollector.types.test.js \
               attackRiderHandler.test.js telekineticMovementHandler.test.js

 Test Files  11 passed (11)
      Tests  422 passed (422)
   Start at  03:02:52
   Duration  867ms
```

**ESLint (all 4 edited files, `--max-warnings 0`):**
```
npx eslint telekineticShoveHandler.js telekineticShoveHandler.test.js \
           class-feature-handlers.js class-feature-handlers.test.js --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```
First-run record (transparency): the inline builder guard tripped `complexity 16 > 15` on the `telekinetic_shove` method → resolved by the `resolveValidatedShovePushDistance` helper extraction (behavior-preserving; the baseline is never raised — the ratchet law). The pre-extraction 9-file control run was also green (381 passed, Start 03:02:01).

**Delegation-probe note:** `automationInfoBuilder.test.js`'s generic probe calls every registered builder with a bare `{ type }` fixture — the new `telekinetic_shove` guard console.errors there (2 calls/run), byte-identical family behavior to the `bardic.js`/`reaction.js`/`starry.js` guards the probe already fires today (verbose-reporter verified). Green; display-level only; the default reporter hides console output for passing tests.

---

## Follow-ons (report, don't touch — outside the #1226 fence)

- **(f1) `telekineticShoveHandler.js:115` — `auto.saveType || 'STR'` tail.** The SAME lane's sibling B5-13 face (found while census-flipping the old :171 pin, whose saveType half it launders). Census preview: the sole producer authors `saveType: "STR"` (`feats.json:3154` — the book's "Strength saving throw"), so the tail is likely corrupt-only like both #1226 faces — but it is NOT one of S203's named faces; census at its turn. The old pin's saveType coverage is preserved by the sibling test added this pass.
- **(f2) `psionicStrikeHandler.js:265/269` — the hardcoded Thrust-chain copy.** CENSUSED THIS PASS → close-as-record (no divergence: the sole producer authors `value: 10` = the copy). The `telekineticThrustHandler.test.js:11-16` source-unification flag stands as the resolution path; when the twins unify, the chain reads `option.value` per the #1224 face-(b2) landed shape. #1224's (f1) is RESOLVED by this record.
- **(f3) `class-feature-handlers.js` sibling `|| default` tails in the same map — :69 `saveType || 'STR'`, :72 `range || '30'`, :75/:122/:147 `casting_time || '1 bonus action'`, :143 `distance || '30 ft'`, :144 `range || '30_ft'`, :146 `recharge || 'long_rest'`** (clouds_jaunt + arcane_ward_bonus_action entries). Same B5-13 family as this pass's face (b2); outside S203's named faces — census at their turn.
- **(f4) `combatSuperiorityUtils.js:201` — `maneuver.value || 15`.** A sibling `|| N` push-distance tail found during the census (Combat Superiority maneuver lane — a DIFFERENT feature family with its own book distances). Same charter Class A shape; outside the fence — census at its turn.
- **(f5) Census-adjacent observation (not a face):** `conditionEffects.js:420` — the surviving `push` fold's `te.value || 10` tail. #1224 explicitly scoped the push fold out ("producer-present, out of this pass's scope"); whether its folded fields have consumers + whether the `|| 10` tail is corrupt-only is a separate fold-consumer census — queued for its own turn, not filed by this pass.

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read/git-history-verified this pass (both faces' target bytes; the sole `telekinetic_shove` + `telekinetic_thrust` data rows + their authored fields; the raw-disk-automation click-lane trace through featBuffService/categorizeFeatures/CharBonusActions/executeHandler with the identity pin; the zero-reader census of the envelope's `pushDistance`; the #1222/#1224 landed guard shapes; the builder-family loud-absence idiom + the delegation probe's existing noise pattern).
- Fence honored: edited ONLY the two face files + their two test files. In-flight lanes (#1223, #1225) untouched. `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): both #1226 faces were auto-dispatchable under Class A (silent value-fabricating fallback, corrupt-only proven) — no owner short-list items arose. Face (a) closed-as-record per the task's own decision rule (no divergence → latent flagged debt, the standing unification flag stands).
