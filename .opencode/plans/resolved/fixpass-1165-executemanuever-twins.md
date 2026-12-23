# fixpass #1165 — S101: executeManeuver.js Sweeping-read twins (MN-012 :420 + MN-018 :709) — LANDED (corrupt-only → #1150[a]/#1164 shape)

**Queue item:** S101 (surfaced by #1164's follow-on 1, 2026-12-22 — Class C auto-dispatch: the IDENTICAL
retired top-level `maneuver.damageType` read #1164 fixed on the Sweeping leg's third chain leg).
**Verdict: BOTH TWINS CORRUPT-ONLY → FIX APPLIED (both faces complete — no STOP/REPORT face).**
The undefined reads degrade honestly on current disk (inert-guard-skip on healthy lanes; loud-refusal
failure mode on corrupt rows — no fabrication, no crash, no silent skip); #1150[a]/#1164's proven shape
applied with healthy-lane byte-identity (zero disk rows carry the nested shape either), plus the
#1164 authored-fixture lesson: an AUTHORED-face fixture + read-shape pin per twin, closing the
silent-revert hole (every other fixture in both files is typeless).

**Files touched (fence honored — MAY TOUCH set only):**
- `src/services/automation/handlers/class-fighter-rogue/executeManeuver.js` — the two reads
  (:420→:427, :709→:722 post-edit) + the two comment blocks recording the read shape/census.
- `src/services/automation/handlers/class-fighter-rogue/executeManeuver.mn018.test.js` — the header
  enumeration, the additive `'Sweeping Authored'` fixture, the additive read-shape pin.
- `src/services/automation/handlers/class-fighter-rogue/executeManeuver.pendingPromptDamage.test.js` —
  the header enumeration, the additive `'Menacing Attack Authored'` fixture, the additive read-shape pin.
- This plan file.

**Read-only, never edited (fence):** `public/data/maneuvers.json` (does not exist) +
`public/data/2024/maneuvers.json` (census reads), `executeAttackRider.js` (#1150/#1164 landed-
uncommitted — READ-ONLY reference for the fix shape), `combatSuperiorityAttackRider.test.js` (#1164's
file — read for the fixture idiom only), all #1162/#1163 in-flight sets, all other MUST-NOT files,
`public/campaigns/**` (never). `git diff --stat` on the lane's three files shows ONLY this pass's edits
(executeManeuver.js was clean vs HEAD pre-pass — verified: the diff is exactly the 2 reads + 2 comment
blocks).

---

## 1. Census FIRST (verify-first at current bytes, 2026-12-22 — #1164's census governs verbatim)

### The disk state (re-verified — #1150/#1164's census HOLDS)
- `public/data/maneuvers.json` — **DOES NOT EXIST** (the 5e ruleset has no maneuver file).
- `public/data/2024/maneuvers.json` — **20 rows; ZERO carry top-level `damageType`; ZERO carry
  `automation`; ZERO carry `automation.damageType`** (node census at current bytes, this pass). The
  `Sweeping Attack` row keys: `name/description/actionType/trigger/effect/damageBonus/dieExpression/
  range` — no damageType anywhere. The `Menacing Attack` row keys: `name/description/actionType/
  trigger/saveType/saveAbility/effect/conditionInflicted/damageBonus/dieExpression/duration` — no
  damageType anywhere. The 9 `attack_rider` rows (Disarming/Distracting/Goading/Maneuvering/Menacing/
  Precision/Pushing/Sweeping/Trip) — none carries either shape.

### The fixture census (the regression-hole driver)
- Repo-wide grep for live reads of the retired shape: **exactly TWO** in all of `src/` —
  `executeManeuver.js:420` + `:709` (the third grep hit, `executeAttackRider.js:54`, is a historical
  comment). #1164 already retired the third instance (:214). **The family is now COMPLETE.**
- Fixture census: NO test anywhere pins the top-level read — every `damageType` in the
  class-fighter-rogue fixtures sits on attack rows / lastAttack / weapon rows; the only maneuver-row
  fixture carrying a damageType is #1164's `'Sweeping Authored'`
  (`combatSuperiorityAttackRider.test.js:51`, already nested shape). Both co-located executeManeuver
  fixture sets (`Sweeping Attack` + `Custom Sweep`; `Menacing Attack` + `Precision Attack` +
  `Lunging Attack`) are TYPELESS → a revert to the top-level read (or a leg deletion) would pass all
  existing pins silently. **No fixture migration needed** (no-legacy law: nothing legacy to migrate).

## 2. Per-twin LIVE-leg behavior traces (the decision drivers)

### Twin 1 — MN-012 :420 (`applyDamageBonusRider`, the damage-bonus rider)
1. **Reach:** `executeManeuver` → `maneuver.damageBonus` truthy (Menacing Attack: `damageBonus: true`)
   → `applyDamageBonusRider`; gate `actionType === 'attack_rider' && targetName`.
2. **Undefined-read behavior:** `maneuver.damageType` is `undefined` for all 20 disk rows → the `.find`
   predicate (`typeof t === 'string'`) skips it — inert: no fabrication, no crash, no silent skip.
3. **Healthy lanes never consult leg 2:** `lastAttack.damageType` (leg 1, the attack-pipeline-stamped
   source — the #1106 census) resolves → the die lands as the real type.
4. **Corrupt face (all legs fail):** loud `console.error('[MN-012] …never fabricate…')` + `return ''` —
   zero writes, zero false claims, the maneuver's other clauses (save, condition) unaffected.
   **Console-only BY DESIGN** (landed contract): this lane spends the die at handle time
   ('frightened' ∉ PICKER_EFFECTS), so a W13=A row's hardcoded "Nothing spent." would be a FALSE claim;
   refusalLog.js routes fabricate-ban guards console-only (the runDamageReduction NaN-guard precedent).
   Pinned at `executeManeuver.pendingPromptDamage.test.js` "refuses loudly … no damage, no 'force'
   claim, other clauses survive" (S42/#1119).
5. **VERDICT: CORRUPT-ONLY → FIX.** Not pinned (fixture census typeless), not ambiguous (the read
   matched NO disk shape — the #1150[a] premise), healthy lanes byte-identical (zero rows carry
   `automation` either → identical `.find` result for every reachable input).

### Twin 2 — MN-018 :709 (`runSweepingAttack`, the Sweeping twin)
1. **Reach:** `executeManeuver` → RUNNER_STEPS `effect === 'secondary_damage'` → `runSweepingAttack`.
2. **Undefined-read behavior:** identical inert skip on all 20 disk rows.
3. **Healthy lanes:** `lastAttack.damageType` (leg 1) resolves → stash + chooser + confirm-leg damage
   carry the pipeline's real type.
4. **Corrupt face (all legs fail):** the landed loud refusal — `console.error('[MN-018] …')` +
   `logFeatureRefusal` (reason `damage_type_missing`) + popup "…could not be resolved — no secondary
   damage. **Nothing spent.**" — ZERO fabricated writes (no stash, no chooser, no damage), and the die
   is UNSPENT ('secondary_damage' ∈ PICKER_EFFECTS → the spend defers to the picker confirm, which
   never opens → the "Nothing spent." claim is TRUE at the site). Pinned at
   `executeManeuver.mn018.test.js` "no stash, no chooser, no spend". Same honest face as #1164's
   `resolveSweepingAttack` guard and #1150's executor discipline.
5. **VERDICT: CORRUPT-ONLY → FIX.** Same evidence as twin 1.

**No pinned intentional contract, no load-bearing face, no semantics ambiguity on either twin → no
STOP/REPORT face; both faces completed.**

## 3. The fix (#1150[a]/#1164's proven shape — no parallel systems)

- **MN-012 (:427 post-edit):** `[lastAttack.damageType, maneuver.automation?.damageType].find(...)` —
  the validate-first discipline UNCHANGED (the `.find` string guard + the loud console-only refusal
  stay exactly as landed — this pass moves the read, never the guard).
- **MN-018 (:722 post-edit):** `[lastAttack.damageType, maneuver.automation?.damageType].find(...)` —
  the loud W13=A refusal unchanged.
- **Comment blocks (both):** record the read shape + the census + the belt philosophy, mirroring
  #1164's `executeAttackRider.js:195-207` idiom.
- **Refusal messages UNCHANGED (both):** "neither lastAttack nor the maneuver row carries a damageType"
  remains accurate under the nested read (a row carrying the type under `automation` now resolves; a row
  carrying it nowhere still refuses) — #1164 §3's exact precedent for `executeAttackRider.js:234`.
- **Token semantics NOT added:** the `same_as_weapon` token question (#1164 follow-on 2, owner
  short-list item 24) applies verbatim to both twins — unreachable on current disk (zero rows carry
  `automation`); semantics hard-gate 3 → owner ruling required before any token handling.

## 4. Pin handling (the #1164 authored-fixture lesson, applied per twin)

- **Fixture migration: NONE NEEDED** — both co-located fixture sets are typeless and already match the
  new read shape.
- **Added (2 pins + 2 fixtures):**
  - `executeManeuver.pendingPromptDamage.test.js`: `'Menacing Attack Authored'` fixture
    (`automation: { damageType: 'necrotic' }`, no saveType so the save lane stays out) + the test
    "resolves the maneuver automation.damageType leg when lastAttack is typeless (read-shape pin)":
    typeless lastAttack hit row → the nested read is the resolver → `applyDamageToTarget` called with
    `['necrotic']`, popup + log carry "Goblin takes 4 necrotic damage", zero console.error.
  - `executeManeuver.mn018.test.js`: `'Sweeping Authored'` fixture (`automation: { damageType:
    'piercing' }`) + the read-shape pin: typeless lastAttack → modal opens, payload + stash carry
    `'piercing'`, chooser description carries "12 piercing damage", zero console.error.
  - **The regression hole each closes:** every other fixture in its file is typeless, so a revert to
    the retired top-level read (or a deletion of the leg) would pass all other pins silently — each pin
    is the only proof the nested read exists at the site.
- **Zero pins deleted-to-pass.** The byte-identity controls all stayed green unmodified: the healthy
  typed-lastAttack pins, both corrupt-face refusal pins, the stash/chooser pins, the #1119/S42 + #1106
  landed pins, #1164's `combatSuperiorityAttackRider.test.js` pins (inside the dir run).

## 5. RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | The two touched files (`executeManeuver.mn018.test.js` + `executeManeuver.pendingPromptDamage.test.js` — 7+9 = 16, was 14 = the 2 new pins) | 2 | 16 | 0 |
| 2 | `class-fighter-rogue/` dir (executeManeuver family + maneuver lanes + #1119/#1106 landed pins + #1150/#1164 executor family + Sweeping twin controls; #1164 baseline 43/599 → 43/601 = the 2 new pins) | 43 | 601 | 0 |
| 3 | `earlyReturns-generic.test.js` canary | 1 | 5 | 0 |

- **`npm run lint`: CLEAN — 0 errors, 0 warnings** (zero foreign transients observed at run time from
  #1162/#1163's in-flight lanes).
- **`node .opencode/plans/no-timers-guard.mjs`: OK** — 53 timer sites, all benign UI categories (no
  timers added by this pass).
- Full suite NOT run (orchestrator owns the checkpoint sweep — stacking on sweep #154 GREEN baseline
  4083/40,518/0; expected delta from this pass: +0 files / +2 tests → 4083/40,520/0).

## 6. Follow-ons triaged per the charter

1. **NO Class A/B/C/D/E dispatch items surfaced.** The family is COMPLETE: the repo-wide grep found
   exactly two live reads of the retired top-level shape (the two twins fixed here) + #1164's
   already-retired third instance; nothing remains. No new fallback faces (the guards/refusals are the
   landed no-fallback shape), no data errors (the disk rows are honest — the rules put the type on the
   attack, not the maneuver row), no dead-code conversion (both legs are the faithful belts the #1150
   ruling #5 KEEP-honest philosophy preserves), no log-row honesty changes (both refusal faces are the
   landed honest shapes — console-only-by-design on MN-012 with the TRUE-claim rationale, full W13=A
   with true "Nothing spent." on MN-018).
2. **[Owner short-list item 24 — CARRY-VERBATIM from #1164, unchanged] `same_as_weapon` token
   semantics:** if a FUTURE maneuvers.json row authors `automation.damageType: 'same_as_weapon'` and
   the attack legs are typeless, these chains would take the literal token (no resolution machinery on
   the executeManeuver chains). Unreachable on current disk (zero rows carry `automation`). Charter
   hard-gate 3 (semantics) → owner ruling required before any token handling. No new adjudication.
3. **[Informational — no action] Refusal-message wording under the nested read:** both messages
   ("neither lastAttack nor the maneuver row carries a damageType") remain accurate — #1164 §3's exact
   precedent; not changed.
4. **[Informational — #1150 §8.1 carry-over, unchanged] The picker TRIGGER_MATCHERS gap** for
   `strength_attack_hit_after_reckless` remains a pinned intentional contract (MN-014 default-false) —
   no interaction with this pass.

## 7. What a future authored row gets (the belts' promise)

- A maneuvers.json row with `automation: { damageType: 'slashing', … }` (MN-012 face: `damageBonus`
  attack_rider; MN-018 face: `secondary_damage`): the nested leg resolves the authored type when the
  lastAttack leg is typeless (pinned, §4); healthy lanes keep resolving from the pipeline-stamped
  lastAttack — byte-identical to today; all legs typeless → the landed loud refusals (zero fabricated
  writes; MN-018's "Nothing spent." TRUE, die unspent).