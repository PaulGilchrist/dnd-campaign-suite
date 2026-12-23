# fixpass #1148 — S70: attackRollBonuses brutal-strike label, BOTH halves (owner items 6a+6b)

**Date:** 2026-12-22 · **Lane:** LOCAL · **Fence honored:** `attackRollBonuses.js` + co-located
tests + this plan file ONLY. Zero foreign files touched. No subagents. Git read-only.

---

## 1. Verify-first re-derivation at CURRENT bytes

The dispatch's `~:391` cite is adjudication-era. At current bytes (pre-edit) the face is
**`attackRollBonuses.js:399`**:

```js
acc.formula += ` + ${rider.damageExpression} [${(rider.damageType || 'same_as_weapon').toLowerCase()}]`;
```

inside `applyBrutalStrikeBonuses` (:390-412). The `|| 'same_as_weapon'` tail is the ONLY
`same_as_weapon` fabrication tail in the file (grep census: 12 matches, all others are
resolved/refusal faces — `resolveRiderDamageType` :45, `heavyWeaponRiderLabel` :124,
`frenzyDamageLabel` :200, `natural20DamageLabel` :604, all landed-and-guarded).

**The face had TWO defects, exactly matching the two rulings:**
- **6a (fabrication):** `rider.damageType` ABSENT (undefined, or the builder's `''` absence
  idiom — `automationInfoBuilder/attack.js:111` stamps `damageType: auto.damageType || ''`)
  → the token `'same_as_weapon'` is FABRICATED as the formula label.
- **6b (token leak):** `rider.damageType` DECLARED as `'same_as_weapon'` (the disk-canonical
  authorship — see census §3) → the raw token leaks into the label verbatim
  (`[same_as_weapon]`), never resolved to the real type.

The label face is display/audit only (Class D claim face): no mechanical byte rides on the
`[label]` string — no parser reads it back; resistance application uses the attack row's own
type. The committed fabrication-blessing pin: `attackRollBonuses-brutalStrike.test.js:129`
(`formula: '1d8+5 + 2d10 [same_as_weapon]'`).

## 2. The fix — 6a guard + 6b resolver legs, composed

**One resolution system, two call sites (the no-parallel-systems law):**

1. **#1123's resolver reused verbatim:** `heavyWeaponRiderLabel` (:124) renamed to
   **`sameAsWeaponRiderLabel`** (file-private; zero external references — grep-verified).
   Behavior byte-identical; comment block extended to record the S70 extension + the
   brutal-strike name-leg census. The heavy-weapon call site (:156→:162) updated to the new
   name; its `dt === 'same_as_weapon'` gate unchanged.
   - Leg 1: the rider's OWN `name` as authored (the disk-canonical runtime rows ride their
     benefit names through the builder's `name: feature.name` leg).
   - Leg 2: else the attack row's OWN authored `damageType`, lowercased (the borrowed
     weapon type).
   - `null` (NEITHER leg authored) = the caller's loud zero-contribution refusal.

2. **New lane gate `brutalStrikeDamageLabel(rider, ctx)` (:409):**
   ```js
   const authored = rider.damageType;
   if (typeof authored !== 'string' || authored.trim() === '') return null;   // 6a: absent → refuse
   if (authored === 'same_as_weapon') return sameAsWeaponRiderLabel(rider, ctx); // 6b: declared → resolve
   return authored.toLowerCase();                                              // explicit → as authored
   ```

3. **Composition in `applyBrutalStrikeBonuses` (:423-433):** the gate runs VALIDATE-FIRST —
   BEFORE `rollExpression` (the frenzy lane's :260-267 ordering). `null` → loud
   `console.error` + `return acc`: **zero contribution, zero writes** — no dice, no formula
   bytes, no `targetEffects` grant, no log claim, and the `_brutalStrikeActive`/
   `_brutalStrikeEffects` stickies stay UNTOUCHED (the player's spent Brutal Strike is not
   consumed on a corrupt face; the arm lane can re-arm — the file's latch/uses-untouched
   idiom: frenzy :265, weapon-hit :549-555).

**Key asymmetry, deliberate and ruled:** unlike the melee/heavy lanes' `resolveRiderDamageType`
chain (`a.damageType || attack?.damageType` — borrow-on-absent), the brutal lane's absent face
does NOT borrow: ruling 6a guards it ("honest absence"), it does not route it. Pinned
explicitly (the 6a pin carries a TYPED attack row to prove no borrow-on-absent).

**Exact-match token gate:** `authored === 'same_as_weapon'` exact (the house precedent —
`frenzyDamageLabel` :201, `executeAttackRider.js:69` — both exact-match; disk authors the exact
lowercase token; no unruled case-tolerance added).

**Refusal message** (one site, both faces, honest): `brutal strike rider "<name>" carries no
resolvable damage-type label (damageType absent, or same_as_weapon with no rider name and no
attack-row damageType) — zero contribution, sticky untouched`.

## 3. Collector-chain census (playbook lens (a) — full chain, never the raw disk row)

**Chain:** disk `features[].automation` (2024/classes.json) → `attackHandlers.attack_rider`
builder (`automationInfoBuilder/attack.js:99-137`) → `playerStats.automation.passives` →
`selectBrutalStrikeRiders` (filter: `type==='attack_rider' && damageExpression && trigger===
'strength_attack_hit_after_reckless'`; sort: dice-count desc, featureLevel desc) →
`applyBrutalStrikeBonuses`.

- **Disk rows (3, all 2024/classes.json; 5e classes.json carries NO such trigger):**
  - :395 `Brutal Strike` (lv9, 1d10, chooseOne) — `damageType: "same_as_weapon"` DECLARED
  - :552 `Improved Brutal Strike` (lv13, 1d10, chooseOne, 4 options) — DECLARED
  - :715 `Brutal Strike (Level 17)` (2d10, maxEffects 2) — DECLARED
- **Builder name leg:** the disk automation block authors NO `name`; the builder stamps
  `name: feature.name` (attack.js:105) → runtime rows carry `'Brutal Strike'` /
  `'Improved Brutal Strike'` / `'Brutal Strike (Level 17)'`. `damageType` passes through
  verbatim (`auto.damageType || ''` — attack.js:111; `''` is the builder's absence idiom).
- **Consequence:** on healthy disk the declared token ALWAYS resolves via LEG 1 (the rider's
  own name) → the healthy label becomes the feature name — the SAME shape as #1123's committed
  named-GWM pin (`+ 3 [Heavy Weapon Mastery]`, automationBonuses.test.js:284). The absent face
  (6a) is corrupt-only; the nameless-token face (6b borrow leg) is hand-built-runtime-only.
- **Consumer map (`_brutalStrikeActive` readers/writers):** arm = `useCharActionsAttackHandlers.js`
  :333/:381 + `useAttackDamageResolution.js:1352-1353` (option-select resume); pipeline
  consumer = THIS lane (attackRollBonuses.js:417); sync consumer = `contextBuilder-sync.js:316/345`
  (separate lane, hardcoded `[Brutal Strike]` label at :323 — untouched, out of fence);
  **executor lane (`executeAttackRider.js`) reads NO `_brutalStrike*` sticky (grep-verified)** —
  see §7 interaction report for #1150.

## 4. Pin flips — old→new evidence + committed-pin diff (playbook lens (c))

**Migration (the fabrication-blessing pin, strongest-form flip):**
`attackRollBonuses-brutalStrike.test.js` t1 (:127-132):
- OLD: `formula: '1d8+5 + 2d10 [same_as_weapon]'` (token leak blessed)
- NEW: `formula: '1d8+5 + 2d10 [Brutal Strike (Level 17)]'` (name leg resolved)
- Fixture: lv17 rider, `damageType: 'same_as_weapon'`, `name: 'Brutal Strike (Level 17)'` —
  the disk-canonical runtime shape.

**4 new strongest-form pins (same file):**
1. **6b borrow leg:** nameless `same_as_weapon` rider + `ctx.attack = { damageType: 'Slashing' }`
   → `+ 1d6 [slashing]`, `errSpy` NOT called (healthy face quiet).
2. **6b corrupt refusal:** nameless `same_as_weapon` rider + NO attack row (NEITHER leg) →
   formula byte-identical (`1d8+5`), `rollExpression` NOT called, err contains
   `same_as_weapon`, `setRuntimeValue`/`addEntry` NOT called (zero writes, sticky untouched).
3. **6a absent refusal:** rider with NO `damageType` + TYPED attack row (proves no
   borrow-on-absent — the old face fabricated `[same_as_weapon]` here) → refusal, zero writes.
4. **6a empty refusal:** `damageType: ''` (the builder's absence idiom, attack.js:111) →
   same gate, refusal, zero writes.

**Committed-pin diff (lens c) — no contradiction on the same shape anywhere:**
- `useAttackDamageResolution.automationDamage.test.js` (committed, unmodified): nameless GWM
  `same_as_weapon` → `[slashing]` borrow — SAME resolver shape, different lane ✓ consistent.
- `attackRollDamageSteps-automationBonuses.test.js:276-286` (committed): NAMED GWM →
  `[Heavy Weapon Mastery]` (name leg, as authored) — the exact precedent my t1 migration
  follows ✓ consistent. Same file :506-544 brutal pins use EXPLICIT `'slashing'` → unchanged
  by this fix (explicit leg preserved) ✓.
- `useAttackDamageResolution.automations.test.jsx:225-243` (committed): brutal rider with
  explicit `'Radiant'` → `[radiant]` ✓ unchanged (explicit leg preserved).
- `combatSuperiorityAttackRider.test.js:778-801` (committed, executor lane): that lane's own
  resolver (`resolveBrutalStrikeDamageType` — attack-row leg only, no name leg) is a DIFFERENT
  row class (maneuvers.json, not class-feature riders) with its own landed ruling — not a
  contradiction; untouched ✓.
- No UNCOMMITTED wave edits any pin on the brutal-label shape (working-tree check: the
  in-flight modifications to `useModalHandlers-damage.test.js` / `useCharActionsCleave.test.js`
  pins are the OPTION/cleave faces — different shapes, different lanes, reported in §8).

## 5. RAW verification numbers (every run)

| # | Set | Files | Tests | Failed |
|---|-----|-------|-------|--------|
| 1 | attackRollBonuses family (brutalStrike + silentZero-census + frenzy-cla147 + cla048-celestial + lunarForm + spellDiscriminator) | 6 | 41 | 0 |
| 2 | GWM rider family + same-step host (attackRollDamageSteps-automationBonuses + useAttackDamageResolution.automationDamage — the regression fingerprint) | 2 | 65 | 0 |
| 3 | FULL useAttackDamageResolution* hook family (lens b) | 30 | 198 | 0 |
| 4 | earlyReturns-generic.test.js canary | 1 | 5 | 0 |
| 5 | Adjacent-consumer drift check (contextBuilder-sync.brutal-strike + combatSuperiorityAttackRider + attackRollDamageSteps-bonuses-basic + useCharActionsAttackHandlers.brutalGate + .improvedBrutalStrike) | 5 | 51 | 0 |
| 6 | Re-run after comment re-wrap (brutalStrike lane) | 1 | 6 | 0 |

**Lint:** `npm run lint` FULL — clean (zero warnings, zero errors; NO foreign transient
errors from the in-flight lanes at run time). Full suite NOT run (orchestrator owns the
checkpoint sweep; sweep #154 green baseline respected).

## 6. Files changed

- `src/services/combat/steps/attackRollBonuses.js` (+52/−9 region: resolver rename + comment
  extension, heavy call-site name update, new `brutalStrikeDamageLabel` gate, validate-first
  label resolution + loud refusal in `applyBrutalStrikeBonuses`, fabricated tail RETIRED)
- `src/services/combat/steps/attackRollBonuses-brutalStrike.test.js` (+117: t1 pin migration
  + 4 new strongest-form pins)

## 7. Interaction report — #1150/S74 executor lane (executeAttackRider.js, READ-ONLY here)

- **No shared sticky consumption:** `executeAttackRider.js` has ZERO reads/writes of
  `_brutalStrikeActive`/`_brutalStrikeEffects` (grep-verified). The executor consumes
  maneuver rows (`maneuver.automation.*`, #1112's trace); this lane consumes sticky-armed
  class-feature riders. Disjoint data sources on current disk.
- **Resolver shapes differ (both landed, both correct for their row class):** this lane now
  resolves via `sameAsWeaponRiderLabel` (name leg FIRST, then attack row); the executor's
  `resolveBrutalStrikeDamageType` (:66-74) resolves attack-row-leg-only (frenzyDamageLabel
  shape) + refuses with popup + `logFeatureRefusal`. If #1150's honest wiring routes the SAME
  class-feature rows through the executor, the two lanes would label differently for the same
  rider (name-leg vs attack-row-leg) — #1150's dispatch explicitly analyzes the
  `brutalStrikeSelection → applyBrutalStrikeBonuses` collision; this record supplies the
  pipeline lane's post-S70 behavior for that analysis.
- **Refusal semantics differ by design:** this lane's refusal leaves the sticky ARMED
  (retryable, zero writes, console-only developer guard — corrupt-only face); the executor's
  refusal is popup + refusal-log (player-facing lane). No double-fire introduced.

## 8. Follow-ons triaged per the charter (at filing time)

1. **`handleSuperiorityBonuses.js:20`** — `context?.damageType || 'same_as_weapon'` fabricates
   the token when context is missing; committed blessing pin
   `handleSuperiorityBonuses.test.js:84-87` ('labels folded dice [same_as_weapon] when context
   is missing'). Same 6a shape, different file/lane (maneuver fold). Token is PURELY fabricated
   there (no declaration source on the lane) → the 6a guard shape applies directly.
   **Class A/C — auto-dispatch candidate** (outside this fence).
2. **Cleave/option modal token family — SERIALIZE (in-flight lanes own the files):**
   `useCharActionsCleave.js:69/83` (`lastAttack.damageType || 'same_as_weapon'` stamp) +
   `attackRollPostDamage.js:179` (`opt.damageType || 'same_as_weapon'` read-back label) +
   `useModalHandlers.js:278` / `useAttackDamageResolution.js:145` (`chosenOption.damageType ||
   'same_as_weapon'`) + blessing pins `useCharActionsCleave.test.js:224-252`,
   `attackRollDamageSteps-cleaveMastery.test.js:348`, `useModalHandlers-damage.test.js:437`.
   **Three of these files carry UNCOMMITTED in-flight edits** (`attackRollPostDamage.js`,
   `useModalHandlers.js`, `useAttackDamageResolution.js` are all `M` in the working tree) →
   **NOT auto-dispatchable now — owner short-list for serialization** after the in-flight
   lanes land. (Charter Class A shape once serialized; the pin migrations need the same
   ruling shape as S70.)
3. **targetEffects label-ladder final rung** — `attackRollDamageSteps-bonuses-basic.test.js:331-342`
   (t6): the GM damage_bonus ladder (`te.label > te.damageType > attack.damageType`) falls to
   a fabricated `[same_as_weapon]` rung when all three are absent. Same fabrication class, but
   the ladder-rung design may be an intentional GM-die contract → **book-silent design call
   territory: owner short-list** (hard gate 1), not auto.
4. **Observation (no dispatch recommended):** `frenzyDamageLabel` :205 (`a.damageType.toLowerCase()`)
   would TypeError on a typeless corrupt rider — a LOUD crash, not a silent fabrication;
   corrupt-only (both disk Frenzy rows declare the token); pre-existing landed shape.
5. **Observation:** `contextBuilder-sync.js:315-345` is a second `_brutalStrikeActive` consumer
   with its own sticky consumption (:345) and hardcoded `[Brutal Strike]` label (:323) —
   pre-existing dual-consumer architecture, both lanes pinned; the double-fire question belongs
   to #1150's collision analysis (§7), not to this pass.

## 9. Rulings NOT re-adjudicated

- #1123's two-authored-leg semantics (name leg as-authored, attack-row leg lowercased,
  null → loud zero) — reused verbatim.
- 6a/6b owner rulings (gated.md SESSION 35 stamp) — executed as ruled.
- The heavy lane's borrow-on-absent chain (`resolveRiderDamageType`) — untouched; the brutal
  lane's no-borrow refusal is the ruled difference, not a drift to converge.
- `executeAttackRider.js` — read-only per fence; zero edits.