# Fixpass #1153 — S26 + S27: the duration-family residual faces

LEAF EXECUTOR record, 2026-12-22. Queue source: `.opencode/plans/test-maintain-bugs.md`
line 51 (S26+S27), discovered by #1089 (`.opencode/plans/fixpass-1082-duration-fabrication-census.md`).
Class A/C verify-first. Fences honored: stoneSkinHandler.js + protectionFromPoisonHandler.js
+ co-located tests + this plan file ONLY. useCustomHandlers.js READ-ONLY (S13 landed);
S68's other family files untouched; #1151/#1152/#1149/#1145/#1144/#1140 sets untouched;
G2 `CONCENTRATION_BACKSTOP_AUTHORED_DURATION` constants — **verified NOT PRESENT in either
of my two files** (they live in fearHandler/holdMonsterHandler/resilientSphereHandler/
stinkingCloudHandler/etc., all out-of-fence) — zero touched, report-only exclusion honored.

## 1. Current-bytes re-derivation (the cites are OLD — every one re-derived)

### [S26] stoneSkinHandler damageTypes fallback — cite reconciliation (:17 vs :59)

- **ONE face, two eras' line numbers.** The queue line (:51) cites `stoneSkinHandler:17`;
  #1089's census (face 9) also said ":17". That was the #1082/#1089-ERA line — inside the
  ORIGINAL `applyStoneSkin` where the duration face (:16) and the damageTypes face (:17)
  sat adjacent. #1089 then HOISTED `resolveStoneSkinDuration` + `refuseMissingStoneSkinDuration`
  above `applyStoneSkin` (~+33 lines), pushing the fallback down to **:59** — the cite #1143
  later used, and the cite S68 (test-maintain-bugs.md line 78) lists. **Current-bytes
  verdict: the face WAS at :59 pre-#1153; it is now consumed by the guard at :116-117**
  (resolver :38-42, refusal :74-84, prose formatter :93-97).
- **Disk census (both rulesets, read at current bytes):**
  - 2024 `spells.json` 'Stone Skin': automation AUTHORS `damageTypes:
    ['Bludgeoning','Piercing','Slashing']` + `target: 'willing_creature'` + `duration:
    'Concentration, up to 1 hour'` + `type: 'protection_from_energy'`.
  - 5e `spells.json` 'Stoneskin': automation is **DURATION-ONLY** (`{duration: 'Up to 1
    hour'}` — the #1143 authored block; no damageTypes, no type).
  - The ONLY production dispatch (gate key `'stoneskin'` — #1143-normalized, both editions
    route) is the gate+confirm lane: `useCustomHandlers.js:374` synthesizes
    `automation: { type: 'protection_from_energy', damageTypes: ['Bludgeoning', 'Piercing',
    'Slashing'], duration: pending.spell.automation?.duration, target: 'willing_creature' }`
    — **damageTypes is a LANE CONSTANT stamped on every cast, both editions** (#1089 kept
    it a lane constant because the 5e row authors none).
- **Verdict: CORRUPT-ONLY.** Production always supplies damageTypes (lane stamp); the
  `|| ['Bludgeoning', 'Piercing', 'Slashing']` tail never fires. NOT pinned-intentional —
  the only pin (stoneSkinHandler.test.js:190 "falls back to the default damage types…")
  was a fabrication-blessing pin with NO contract note (the S18/S23 flip class).
  Extra defect found while censusing: the retired `||` never caught an EMPTY ARRAY
  (`[]` is truthy) — a corrupt `damageTypes: []` row would have written
  `resistanceTypes: []` (resistance to nothing). The new validator refuses it.

### [S27] protectionFromPoisonHandler hardcoded clock + prose — current bytes

- **Clock face (pre-#1153 :214-217):** `addExpiration({ …, rounds: 600, until:
  sweepClassForRounds(600) })` — NOT duration-parsed; the PROVEN duration (#1089's
  `resolveProtectionFromPoisonDuration` guard) was validated but the clock ignored it.
- **Prose face (pre-#1153 :224):** the cast log hardcoded "Duration 1 hour (600 rounds
  at 1 round = 6 seconds), no concentration. Expires at a short rest or a long rest — or
  when the 600-round count matures, whichever seam hits first."
- **Pinned-contract check: NOT pinned.** Disk rows (BOTH rulesets) author `'1 hour'` on
  the protection_from_poison automation (top-level + automation, concentration:false —
  verified at current bytes), so the hardcode AGREES with disk in production. The test
  pins were behavior pins, not contract notes: the test header explicitly scopes the file
  to "the handler's exact armed-row args" (the drain matrix is canonically owned by
  expirationQueue.test.js / concentrationBackstopDrainMatrix.test.js), and #1089's record
  DEFERRED the face ("SEPARATE hardcodes … untouched") rather than ruling it intentional.
  → The dispatch's thread-direction applies; no hard gate hit.
- **Threading idiom verified at current bytes:** the SP-074 clock family (mageArmorHandler
  `parseMageArmorDurationExpiry`, deathWardHandler `parseDeathWardDurationExpiry` — the
  S34/#1105 twin) = `clauseDurationRounds` (sub-minute plain finite) → `clauseDurationClock`
  (≥1-min law conversion + `sweepClassForRounds` ladder class) → null ⇒ NO clock entry
  (designed-immortal dead-hold ruling, backlog :367 / fixpass#30). The grease #1082
  precedent named by the dispatch (zoneDurationRounds honest read, no clock when absent)
  is the same MA-1215 discipline. The class-true early-end copy single source is
  `sweepClassEarlyEndCopy` (durationLadder.js, lane C dedupe 2026-11-29 — shared by
  saveProcessing/postCastRiderHandler/dragonWingsService/dominateHandler; the Q9 display
  law: each class reads its own seams).

## 2. Per-face verdicts + the landed work

### [S26] GUARDED — Class A (+ the Class D prose face fixed in the same change)

1. **`resolveStoneSkinDamageTypes(auto)`** — the #1131 gate-lane validator shape VERBATIM
   (spellGates `resolveGateProtectionFromEnergyDamageTypes`): non-empty array of non-blank
   strings, else null. Catches absent / `[]` / blank element / non-string element /
   non-array.
2. **`refuseMissingStoneSkinDamageTypes(action)`** — POST-SPEND SITE refusal shape.
   `applyStoneSkin` runs AFTER the confirm lane pays the lv4 slot + Diamond Dust
   (`consumeStoneSkinSlot`/`consumeMaterial` at useCustomHandlers.js:347/:364, before the
   :366 apply call). Per refusalLog.js:13-14 ("every call site here sits BEFORE its
   resource spend") + :7-8 (W13=A header: developer-only data-hole guards stay
   console-only) + the #1119/S66 doctrine (executeAttackRider.js:105: "refusalLog.js:44
   hardcodes 'Nothing spent.' — a claim that is TRUE only BEFORE any spend"), the guard is
   **loud console.error + honest popup carrying NO spend claim + ZERO writes** — NO
   logFeatureRefusal row (it would mint a false "Nothing spent." post-spend; the new face
   deliberately does NOT join the S66 defect family the #1089 duration guards belong to).
3. **`formatResistanceTypes(types)`** — Class D prose face (standing law: same row class →
   same stamps/claims; the dispatch's S27 prose ruling applied by parity — the hardcoded
   'Bludgeoning, Piercing, and Slashing' log/popup string would claim types the ward does
   not grant on a variant row, and the handler's own :170 end-to-end contract already
   honours row damageTypes). Oxford join keeps the production trio BYTE-IDENTICAL
   ("Bludgeoning, Piercing, and Slashing damage." — 1→`A`, 2→`A and B`, 3+→`A, B, and C`).
   Both the cast log row and the confirmation popup interpolate the PROVEN types.
4. Guard placement: validate-first inside `applyStoneSkin`, directly after the #1089
   duration guard, before ANY store write. Healthy casts byte-identical (the fleet
   #1082/#1089 control).

### [S27] THREADED — Class C/D (the hardcode + the prose both ride the proven duration)

1. **`parseProtectionFromPoisonDurationExpiry(duration)`** — the SP-074 family twin
   VERBATIM (deathWard/mageArmor shape): `clauseDurationRounds` (sub-minute ⇒
   `{rounds, until: null}` plain finite) → `clauseDurationClock` (≥1-min ⇒ law conversion
   + ladder class) → null ⇒ NO clock entry at all (designed-immortal dead-hold ruling).
   Production '1 hour' ⇒ `clauseDurationClock('1 hour')` = `{rounds: 600, until: 'rest'}`
   — **byte-identical to the retired hardcode** (sweepClassForRounds(600) = 'rest', the
   1-hour boundary).
2. **Clock arm is now CONDITIONAL on the parsed expiry**; the stale-clock retire leg
   (re-cast hygiene, target-scoped PfP:208-213 twin) stays UNCONDITIONAL — an unparseable
   re-cast must not leave a stale count able to strip the new ward early, and arms no
   fabricated clock. Import swap: `sweepClassForRounds` (now unused directly) →
   `sweepClassEarlyEndCopy` + `clauseDurationRounds`/`clauseDurationClock`.
3. **`protectionFromPoisonDurationClaim(duration, expiry)`** — Class D prose builder, the
   fleet Q9 recipe (NO parallel system): ladder-class clocks name their own seams via
   `sweepClassEarlyEndCopy` (single source; saveMarginRiderClauseText/postCastRiderHandler
   fork shape); sub-minute ⇒ plain count passthrough; unparseable ⇒ honest absence
   ("No expiry clock armed — … the ward stands until manual removal."). 'no concentration'
   stays constant — the SP-095 book contract (concentration:false, BOTH rulesets, verified
   on disk). Production row ⇒ "Duration 1 hour (600 rounds at 1 round = 6 seconds), no
   concentration. A rest ends it earlier." — the class-true fleet voice replaces the
   file's richer-but-hardcoded template (both class-true; the single source wins per the
   no-parallel-systems law; the test pin was migrated in the same change).
4. G2 exclusion honored (see header). No wall-clock anywhere — the clock rides the
   round-seam machinery exactly as before; only the COUNT/CLASS source moved from the
   hardcode to the row.

### Pin handling (no-legacy: fabrication pins flipped, never kept as regression-protectors)

- **stoneSkinHandler.test.js:190 FLIPPED** (strongest form): the "falls back to the default
  damage types" fabrication-blessing pin → a refusal pin over FIVE corrupt faces
  (undefined / `[]` / `['']` / `['Bludgeoning', 42]` / `'Bludgeoning'`), asserting per
  face: refusal popup + exact console.error + ZERO writes (no setRuntimeValue, no
  addExpiration, no addConcentration, no addEntry — cast log AND refusal log both absent,
  per the post-spend console-only shape).
- **stoneSkinHandler.test.js NEW Class D pin**: `damageTypes: ['Cold']` → log + popup
  claim "Resistance to Cold damage." (byte-identity controls: the fresh-target + log pins
  at :128/:307 pass UNMODIFIED — the Oxford join reproduces the production trio exactly).
- **protectionFromPoisonHandler.test.js**: happy-path clock pin (`{rounds: 600, until:
  'rest'}`) KEPT byte-identical (comment re-stamped as the threaded shape); the cast-log
  prose pin migrated to the threaded claim; NEW variant-threading pin (three-variant
  table): 'Concentration, up to 10 minutes' ⇒ `{100, 'combat'}` + "A new combat or a rest
  ends it earlier." · '2 rounds' ⇒ `{2, null}` + "Lasts 2 rounds." · 'soon' ⇒ NO
  addExpiration + honest-absence claim. The re-cast stale-retire pin + the #1089
  duration-refusal pin pass unmodified.

## 3. RAW verification numbers (scoped ONLY — the orchestrator owns the checkpoint sweep;
## baseline sweep #154 GREEN — 4083/40,518/0)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | stoneSkinHandler.test.js + protectionFromPoisonHandler.test.js (the two changed families) | 2 | 31 | 0 |
| 2 | #1089 census pins / confirm-lane consumers: useCustomHandlers.stoneSkin + useCustomHandlers.protectionFromPoison + complex-handlers (stoneSkin lane pin, reads the real 2024 row) | 3 | 29 | 0 |
| 3 | threading controls: greaseAreaSaveHandler.handle + .areaSave (zoneDurationRounds family) + zoneDurationClock (parser) + spellGates.stoneskin-routing (#1143 routing) | 4 | 53 | 0 |
| 4 | remaining #1089 census faces + canary: stinkingCloudHandler + resilientSphereHandler + protectionFromEnergyHandler + earlyReturns-generic.test.js | 4 | 46 | 0 |

- **`npm run lint` (full): CLEAN — exit 0, zero warnings. Zero foreign transients** this
  pass (#1151/#1152 in-flight lanes contributed nothing to the lint output).
- **no-timers guard: OK** — 53 timer sites, all benign UI categories (no timers added).
- git diff reviewed: the four touched files carry exactly this pass's changes (the shared
  tree carries the other in-flight fixpasses' uncommitted work — untouched).

## 4. Follow-ons triaged per the charter (A/B/C/D/E or owner short-list)

1. **S68 INPUT (the overlap note's deliverable):** `stoneSkinHandler.js:59` — verdict
   **CORRUPT-ONLY, GUARDED BY #1153** (resolver + post-spend console-only refusal +
   Oxford-join prose). **S68 MUST SKIP this face — do not double-fix.** The remaining S68
   family (fiendishResilienceHandler.js:58/71/79 · elementalAffinityHandler.js:9/60 ·
   useCharActionsAutomation.js:416/421 · SingleResistanceSelectionModal.jsx:88 ·
   ElementalAffinityModal.jsx:42 · MonsterCardHelpers.js:2052/2161) is UNTOUCHED by this
   pass. Shape reference for S68: this face is the POST-SPEND handler-lane variant
   (#1119/S66 console-only refusal); the gate-lane faces are PRE-SPEND (#1131's full W13=A
   shape with "Nothing spent." — true there). Per-face spend-state determines the shape.
2. **S66 ADDITION (Class D — landed-work honesty family):** `refuseMissingStoneSkinDuration`
   (#1089) AND `refuseMissingProtectionFromPoisonDuration` (#1089) BOTH mint the W13=A
   "Nothing spent." refusal row at POST-SPEND sites (both confirm lanes pay slot BEFORE
   the apply call — useCustomHandlers.js:285→:287 PfP, :347/:364→:366 stoneSkin). S66's
   queue line names only refuseMissingHeroismDuration + refuseMissingProtectionFromEnergy
   Duration — **add these two to S66's re-shape list** (same #1119 doctrine; the #1153
   damageTypes guard deliberately does NOT join the family).
3. **S64 ADDITION (comment-only stale cite):** `useCustomHandlers.js:371-373` — "the
   stoneSkinHandler damageTypes fallback is a SEPARATE unfiled face — out of this pass's
   scope" is now STALE (filed + fixed by #1153). useCustomHandlers.js is READ-ONLY for this
   pass (S13's fence) — record for the S64 sweep. (The stoneSkinHandler.js header's stale
   twin was updated in-place; it is in-fence.)
4. **No owner short-list items.** No book-silent design calls, no semantics questions, no
   feature-sized work hit. The 5e Stoneskin gate-key/routing concern is RESOLVED (#1143
   landed — the 'stoneskin' canonical key routes both editions). Data rows for both faces
   are complete and book-true (no Class B candidates).

## 5. Observations (logged, no action)

- The S27 production log prose changes voice (richer hardcoded template → fleet Q9 recipe
  "A rest ends it earlier."). Both are class-true for 'rest'; the single-source copy
  (sweepClassEarlyEndCopy, lane C dedupe) wins per the no-parallel-systems law — a PfP-
  local seam map would have recreated the exact duplication lane C eliminated.
- stoneSkinHandler's G2 backstop clock (clauseDurationClock spread over the AUTHORED
  duration, :150-152) is already the row-sourced shape — no face here; #1089's record
  listed CONCENTRATION_BACKSTOP_AUTHORED_DURATION under "stoneSkinHandler" but the current
  file carries no such constant (cite drift noted for the record only).
- The PfP duration guard (#1089) passes any non-empty string; an unparseable-but-present
  duration ('soon') now arms NO clock and logs honest absence instead of fabricating
  600/'rest' — the designed-immortal dead-hold ruling, not a refusal (the buff/te writes
  are legitimate; only the clock is honestly absent).
