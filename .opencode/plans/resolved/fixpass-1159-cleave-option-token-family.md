# fixpass #1159 — S87: the cleave/option-modal token family (the #1148 §8.2 six-face family + #1154[3]'s :962 fold-in)

**Date:** 2026-12-22 · **Lane:** REMOTE · **LEAF EXECUTOR:** no subagents, no re-adjudication, git read-only, scoped vitest only, campaign data untouched.

**Queue line:** `.opencode/plans/test-maintain-bugs.md:97` (S87 — Class A/C auto-dispatch, RE-TRIAGED at filing: the #1137 serialization blocker CLEARED; `useAttackDamageResolution.js:962` FOLDED IN by #1154 §8[3]). Reference packages: #1148 (`.opencode/plans/fixpass-1148-brutal-strike-label.md` — the sameAsWeaponRiderLabel resolver + brutalStrikeDamageLabel gate) + #1154 (`.opencode/plans/fixpass-1154-class-c-guard-completion.md` — the per-source composition + the no-legs resolver shape + §3.1's token-source census).

---

## 1. Verify-first re-derivation at CURRENT bytes

Every dispatch cite re-derived pre-edit (the #1137 B3 landed-uncommitted edits read as current bytes; NOT attributed, NOT reverted — the EA faces are byte-identity controls throughout):

| Cite (dispatch/queue) | Current bytes (pre-edit) | Status |
|---|---|---|
| useCharActionsCleave.js:69/:83 | `damageType: lastAttack.damageType \|\| 'same_as_weapon'` ×2 (hit + auto-miss context stamps) | CONFIRMED — file CLEAN (no in-flight owner) |
| attackRollPostDamage.js:179 | `damage.formula = \`...[\${opt.damageType \|\| 'same_as_weapon'}]\`` (resolveUnarmedRiderOption stored-selection lane) | CONFIRMED — file `M` (B3 #1137 +74, additive EA faces) |
| attackRollPostDamage.js:1035 | `damageType: lastAttack.damageType \|\| 'same_as_weapon'` (buildCleaveMasteryStep `_cleaveAttackInfo` stamp → contexts :917/:933) | CONFIRMED |
| useModalHandlers.js:278 | `...[\${chosenOption.damageType \|\| 'same_as_weapon'}]` (handleEnhancedUnarmedChoice) | CONFIRMED — file `M` (B3 +59 EA face) |
| useAttackDamageResolution.js:145 | `...[\${chosenOption.damageType \|\| 'same_as_weapon'}]` (buildDamageTypeChoicePayload onChoose _attackRider) | CONFIRMED — file `M` (B3 +27 EA face) |
| useAttackDamageResolution.js:962 (#1154[3] fold-in) | `updatedFormula += \` + \${dieValue} [\${attack.damageType \|\| 'same_as_weapon'}]\`` (applyRiderDieBonusToFormula) + the :960 attackRiderDieValue sticky stamp | CONFIRMED |
| The 3 pins (#1148 §8.2) | useCharActionsCleave.test.js:224-258 (malformed-lastAttack blessing) · cleaveMastery.test.js:323/:348 (t4 blessing) · useModalHandlers-damage.test.js:437 (it.each blessing row) | CONFIRMED verbatim |

**Sibling-token census across the four fence files** (the dispatch's "any sibling token fabrications the census finds"): ZERO additional `|| 'same_as_weapon'`-class tails beyond the seven sites above. Non-family `||`/`??` faces recorded, not forced: useAttackDamageResolution.js:844 (`maneuver?.effect ?? 'unknown'` — developer-console copy about the maneuver EFFECT name, not a damage-type claim) · :1034 (`saveDc ?? 'ability'` — the builder's pinned saveDc contract, attack.js:121-122). attackRollDamageCalc.js:247/:272 are OUT of fence (S93 + owner item 21 — already queued).

## 2. Per-face census — shape → resolution legs available → verdict (playbook lens (a): FULL collector chain, never the raw disk row)

### Faces A/B — the cleave context stamps (useCharActionsCleave.js:69/:83 + attackRollPostDamage.js:1035)

- **Shape:** `lastAttack.damageType || 'same_as_weapon'` → the cleave rollDamage `context.damageType` → downstream: the #1154 fold resolver (useLoggedDiceRollDamage.js:118), min-damage adjustments (:124), the resistance pipeline (handlePlainDamage → applyDamageToTarget damageTypes).
- **Producer chain (lens a):** the attack-roll lane stamps `lastAttack.damageType` from the attack context (useLoggedDiceRollAttack.js:105); weapon rows derive damage_type from equipment.json (#1123 census — "typeless zero"); storeDamageLastAttack (handlePlainDamage.js:717-742) MERGES without overwriting the singular field (it stamps `primaryDamageType`/`damageTypes` plural only); the monster-reaction partial stamps spread onto the existing record. The cleave lane fires ONLY after a typed weapon hit carrying a Cleave mastery → the absent face is a malformed/overwritten record — **corrupt-only** (the flipped pin itself named it "malformed lastAttack").
- **Declaration source: NONE.** No disk row, no production producer stamps the token into lastAttack.damageType — the token here is purely MANUFACTURED by the `||` tail (pure 6a). #1154 §3.1 confirms: these two cleave tails were the ONLY production producers of the token into the #1154 fold context.
- **Resolution legs: NONE.** No rider exists on this lane; the record's own damageType IS the source field (absent → nothing to borrow — the 6a ruling forbids borrow-on-absent).
- **Verdict:** pure 6a, corrupt-only, legless → **honest absence** — the #1142[a] bare-passthrough shape on the same read + #628's "the honest absent face is null" idiom on this exact lastAttack read (attackRollPostDamage.js poisonSavePromptData :445-448). Guard: `lastAttack.damageType || null` ×3 sites. Class D: the claim simply omits the type; the downstream #1154 resolver refuses the fold LOUDLY when a sticky is armed (the pair composition); mechanically identical to the old token (nothing resists `same_as_weapon` — typeless damage passes through, #1142[a]'s outcome-faithful doctrine). NO console.error at the stamp face — the fleet's adjudicated claim-face shape (#1142[a], #1154 S88: silent honest absence; the loud guard belongs to contribution-refusal faces).

### Faces C/D/E — the unarmed-rider option-label trio (attackRollPostDamage.js:179 + useModalHandlers.js:278 + useAttackDamageResolution.js:145)

- **Shape:** `[${opt.damageType || 'same_as_weapon'}]` — the rider formula's type label (Class D claim face; the bracket is display/audit copy, nothing parses it back).
- **Disk census (lens a):** the ONLY row reaching the lane (filter: `attack_rider` + trigger `unarmed_strike_hit` + chooseOne + options): 2024/feats.json[65] **'Unarmed Fighting'** → benefits[0] 'Enhanced Unarmed Strike' — **BOTH options author an EXPLICIT `damageType: "Bludgeoning"`** (Title case). 5e feats.json: ZERO unarmed_strike_hit riders. Builder chain: `resolveAttackRiderOptions` passes `auto.options` through VERBATIM (automationInfoBuilder/attack.js:92-94) → the production runtime option carries the disk 'Bludgeoning' verbatim; the rider row carries `name: feature.name` (:105).
- **Absent face (6a): corrupt-only** (the disk authors the type; a typeless option is a hand-built/corrupt row). **Declared-token face (6b): hand-built-runtime-only** (the disk never declares the token on options).
- **Resolution legs: BOTH present** — leg 1 the rider's OWN name as authored (the builder's name stamp); leg 2 the attack row's OWN damageType, lowercased (the unarmed-strike row; the test lanes' attacks carry `damageType: 'bludgeoning'`). Reachability note: a truly nameless (undefined) rider crashes the lanes' PRE-EXISTING latch-key construction (`rider.name.replace`) before the gate — the empty-string name is the only reachable nameless shape (the borrow-leg pin uses it; the crash face is recorded, §8).
- **Verdict:** #1148's gate+resolver shape composed per-file (the #1154 per-file precedent — sameAsWeaponRiderLabel is file-private in attackRollBonuses.js; superiorityDieLabel file-private in handleSuperiorityBonuses.js): `unarmedOptionDamageLabel(opt, rider, attack)` — absent/empty/non-string → null [6a: refuse, NO borrow-on-absent — the 6a ruling]; declared → leg 1 rider name as authored, else leg 2 attack type lowercased, else null [6b]; explicit → **VERBATIM** (byte-identical to the old interpolation — the disk 'Bludgeoning'/'force' faces unchanged; NO case normalization, per the dispatch + #1154's ruling). Composition: **validate-first BEFORE the roll** (#1148 ordering). Refusal semantics per lane's own adjudicated idiom:
  - **Face C (stored-selection):** loud err + no damage mutation + the selection token STILL CONSUMED — this key's own #389 corrupt-row contract ("The selection token is still consumed — no re-prompt loop on a corrupt row", featureDamage pin :659-660); an unconsumed corrupt selection would WEDGE every later unarmed hit through the stored branch (the modal never re-opens while `stored` is truthy). Base damage lands through the lane's final return.
  - **Faces D/E (modal/standalone):** loud err + fall through to the lane's own rider-not-applied base landing (the expression-refusal path's idiom) with the once-per-turn latch UNTOUCHED — #1148's latch/uses-untouched doctrine (a spent resource latch is never consumed on a corrupt face — re-armable).

### Face F — the maneuver die fold (useAttackDamageResolution.js:962, the #1154[3] fold-in)

- **Shape:** ` + ${dieValue} [${attack.damageType || 'same_as_weapon'}]` + the :960 `attackRiderDieValue` sticky stamp (the arm+append half of the SAME fold family #1154 guarded in handleSuperiorityBonuses — one of the four stickies).
- **Census:** attack rows derive damage_type from equipment.json (#1123 — typeless zero; the production caller CharActionModals forwards the weapon row; maneuvers trigger on weapon_attack_hit) → absent face **corrupt-only**; declared-token face hand-built-only (equipment rows never carry the token).
- **Resolution legs: NONE — ruled.** #1154 §3.1 adjudicated the attackRiderDieValue sticky family a CONTEXT-TYPE source with NO authored legs ("the die sources carry no name stamp — the labelKey sources carry a MANEUVER-NAME label system, not a type" — the maneuver-name leg belongs to MN-003's commanderStrike labelKey source, NOT to this die). Face F is the same fold family → the same no-legs ruling applies verbatim; composing a maneuver-name leg here would be a NEW resolution path #1154 did not rule (no re-adjudication at leaf).
- **Verdict:** #1154's `superiorityDieLabel` shape composed VERBATIM (`riderDieFoldLabel(authored)` — absent/empty/non-string → null; declared → null; explicit → **verbatim**, no case normalization — production Title-case equipment types must not change). Composition: validate-first BEFORE the :960 stamp; null → loud console.error + return unchanged — **zero formula bytes, zero total/rolls mutation, ZERO setRuntimeValue writes** (the sticky stays untouched/re-armable, #1148 doctrine). The `dieValue > 0` honest-zero gate stays FIRST (#1148's honest-zero idiom). The maneuver popup/log/resume flow after the fold is the lane's existing structure (the executor's log copy on the corrupt face — recorded, §8).

**No load-bearing/pinned face required a STOP:** all seven tails are corrupt-only fabrications on claim/contribution faces; the healthy lanes' pins (typed cleave records, explicit option types, typed maneuver folds, the EA faces) are byte-identity controls and all ran green UNCHANGED.

## 3. The guards applied (the proven shapes, no parallel systems)

1. **Faces A/B:** `damageType: lastAttack.damageType || null` ×3 (useCharActionsCleave.js hit + miss stamps; attackRollPostDamage.js `_cleaveAttackInfo` stamp) — the #628 honest-null idiom + #1142[a] bare-passthrough doctrine; comment blocks record the census + the #1154 §3.1 token-source closure (after S87, the #1154 fold context has ZERO production token producers; its declared-token refusal leg stays as defense in depth).
2. **Faces C/D/E:** file-private `unarmedOptionDamageLabel(opt, rider, attack)` ×3 (one per twin file — the #1154 per-file precedent) + validate-first composition at each call site (#1148 ordering); the retired tails GONE.
3. **Face F:** file-private `riderDieFoldLabel(authored)` (#1154's shape verbatim) + validate-first composition before the sticky write.
4. **Explicit types ride VERBATIM on every face** (byte-identical healthy faces — proven by the unchanged pins below).

## 4. Pin flips/additions — old→new evidence (playbook lens (c): committed-pin diff)

**FLIPS: 3 (all strongest-form, all fabrication-blessing pins):**
1. **useCharActionsCleave.test.js** (committed): OLD `'falls back to the raw formula and same_as_weapon damage type for a malformed lastAttack...'` — context `damageType: 'same_as_weapon'` blessed. NEW: `'carries an honest null damage type ... never a fabricated same_as_weapon — auto-missing on a roll failure'` — `damageType: null` + the S87 census comment + MUTANT note (restore the tail → reddens).
2. **attackRollDamageSteps-cleaveMastery.test.js** (committed) t4: OLD title `'...missing damageType falls back to same_as_weapon'` + `:348 toBe('same_as_weapon')`. NEW: `'...missing damageType carries an honest null — never fabricates same_as_weapon'` + `toBeNull()` + MUTANT note; the file-header test-map line migrated. t3's typed 'slashing' pin (:306-311) = the byte-identity control, UNCHANGED.
3. **useModalHandlers-damage.test.js** (M — B3 lane; the blessing row is COMMITTED, not a B3 edit): OLD it.each row 2 `'falls back to same_as_weapon when option omits damageType'` → `'1d4 [same_as_weapon]'` blessed. NEW: the row RETIRED; replaced by the dedicated refusal test (strongest form: named rider + TYPED attack present → still refuses = no borrow-on-absent proof) + the it.each gained the declared name-leg row (`'same_as_weapon'` + rider 'Unarmed Fighting' → `'1d4 [Unarmed Fighting]'`); row 1 (explicit 'force') = the byte-identity control, byte-identical body.

**ADDED: 11 strongest-form:**
- useCharActionsCleave.test.js ×1 — the hit-face malformed pin (the :69 twin of the flipped miss-face pin; `damageType: null` on a guaranteed hit).
- useModalHandlers-damage.test.js ×4 — absent refusal (no-borrow-on-absent with typed attack; validate-first no-roll; base lands; latch untouched; err names same_as_weapon) · DECLARED borrow leg (empty-string rider name — the only reachable nameless shape — + typed attack 'Slashing' → `'1d4 [slashing]'`, quiet, `'__usedRound'` latch) · DECLARED neither-leg refusal (empty-string rider + typeless attack) · the builder `''` absence-idiom refusal.
- attackRollDamageSteps-featureDamage.test.js ×2 — absent refusal (named rider + typed attack → no borrow; selection consumed per the #389 anti-wedge contract; base lands; no roll) · DECLARED name-leg resolution (`'1d6 [Chosen Rider]'`, quiet, replacement intact).
- useAttackDamageResolution.standalonePauseSubclasses.test.js ×2 — absent refusal (base lands `'1d8 [bludgeoning]'`, record latch untouched) · DECLARED name-leg (`'[Enhanced Unarmed Strike]'`, quiet, replacement intact).
- useAttackDamageResolution.maneuvers.test.js ×2 — TYPELESS attack-row fold refusal (byte-identical pass-through `{formula:'1d8+3',total:8,rolls:[5,3]}`, attackRiderDieValue unwritten, loud err) · DECLARED same_as_weapon attack-row fold refusal (no-legs ruling, zero writes). The typed ATTACK pins above (`'1d8+3 + 6 [slashing]'`) = the byte-identity controls, UNCHANGED.

**Fixture migration: 1** — featureDamage's brokenRider (#389 expression-refusal pin): the option gained `damageType: 'force'` so the row exercises EXACTLY ONE corrupt face (the expression). The missing type was INCIDENTAL to the #389 contract — S87's validate-first label gate now runs BEFORE the roll, so a row missing BOTH faces would refuse at the label gate first (the new pins cover that ordering). The expression-refusal contract itself (loud err + base payload + selection consumed) is UNCHANGED and green. Lens (c) diff: the migration touches NO committed pin's assertions — only the fixture's incidental corruption.

**Deleted-to-pass: ZERO.** **Byte-identity controls all green UNCHANGED:** the typed cleave pins (both files) · the explicit 'force'/'Bludgeoning' option pins (all three twins) · the typed maneuver-fold pin · the B3 EA faces (featureDamage's EA describe + useModalHandlers-damage's EA block + standalonePauseSubclasses' EA pins — B3's landed-uncommitted edits preserved; the source diffs show EA lines ADDITIVE-only, zero EA deletions) · #1148's family 6/41 + #1154's consumer lane 15/85 + the GWM rider family at EXACT prior-pass counts.

## 5. RAW verification numbers (every run — scoped only; the full suite was NOT run per the fence)

| # | Run | Files | Tests | Failed |
|---|-----|-------|-------|--------|
| 0 | DIAGNOSTIC (post-source-edit, pre-pin-edit): the six directly-affected files — the 4 failures are the EXPECTED blessing-pin failures (3 flips) + the brokenRider fixture interaction | 6 | 111 | 4 |
| 1 | The same six files post-pin-edits | 6 | 122 | 0 |
| 2 | attackRollPostDamage family (cleaveOncePerTurn + masteryDoneTerminal + shieldBashRider) + useModalHandlers family (test/simple/features/flurry) + bonuses-basic + automationBonuses + automationDamage + handleSuperiorityBonuses | 11 | 139 | 0 |
| 3 | earlyReturns-generic.test.js canary | 1 | 5 | 0 |
| 4 | FULL useAttackDamageResolution* hook family (lens (b) — 29 .test.js files) | 29 | 192 | 0 |
| 5 | useAttackDamageResolution.test.jsx (the lens-(b) family's .jsx member — #1148's 30-file set) | 1 | 10 | 0 |
| 6 | #1148 CONTROLS: attackRollBonuses family (brutalStrike + silentZero-census + frenzy-cla147) | 3 | 33 | 0 |
| 7 | #1148 CONTROLS: attackRollBonuses family (lunarForm + spellDiscriminator + cla048-celestial-rider) | 3 | 8 | 0 |
| 8 | #1154 CONTROLS: useLoggedDiceRollDamage family (the fold consumer of the cleave contexts — all flow through applySuperiorityDamageBonuses) | 15 | 85 | 0 |
| 9 | maneuvers.test.js re-run after the lint fix | 1 | 18 | 0 |
| 10 | attackRollDamageSteps assembly family (10 files) + useCharActionModals consumers (integration/additional/modalState) | 13 | 201 | 0 |
| | **TOTAL** | — | — | **0** (runs 6+7 = #1148's exact 6/41; run 8 = #1154's exact 15/85; lens-(b) family = 30 files / 202 tests incl. the +4 new pins) |

**Lint:** `npm run lint` (full, --max-warnings 0) — first run: 6 errors, ALL MINE (unused destructures in the two new maneuvers.test.js pins — `resume`/`stashCtx`/`setPopupHtml`), fixed immediately; re-run: **CLEAN (zero warnings, zero errors)**. NO foreign transients from the #1157/#1158 in-flight lanes observed at run time.
**No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` — OK (53 timer sites, all benign UI categories; this pass added ZERO timers).

## 6. Files changed

- `src/components/char-sheet/useCharActionsCleave.js` — 2 stamp sites → honest null (#628 idiom) + census comments.
- `src/services/combat/steps/attackRollPostDamage.js` — `unarmedOptionDamageLabel` resolver + face C validate-first composition + face B honest-null stamp + comments (B3's EA faces untouched).
- `src/components/char-sheet/useModalHandlers.js` — module-level `unarmedOptionDamageLabel` + face D validate-first composition + comments (B3's EA face untouched).
- `src/components/char-sheet/useAttackDamageResolution.js` — `unarmedOptionDamageLabel` (face E) + `riderDieFoldLabel` (face F, #1154's shape verbatim) + both validate-first compositions + comments (B3's EA face untouched).
- `src/components/char-sheet/useCharActionsCleave.test.js` — flip 1 + hit-face add.
- `src/services/combat/steps/attackRollDamageSteps-cleaveMastery.test.js` — flip 2 (title + assertion + header map).
- `src/services/combat/steps/attackRollDamageSteps-featureDamage.test.js` — brokenRider fixture migration + 2 adds.
- `src/components/char-sheet/useModalHandlers-damage.test.js` — flip 3 (it.each restructure) + 4 adds.
- `src/components/char-sheet/useAttackDamageResolution.standalonePauseSubclasses.test.js` — 2 adds.
- `src/components/char-sheet/useAttackDamageResolution.maneuvers.test.js` — 2 adds.
- `.opencode/plans/fixpass-1159-cleave-option-token-family.md` — this record.

Zero fences crossed: #1157's set (heroism/protection handlers) · #1158's set (beguiling/prismatic/imprisonment/MonsterCardHelpers) · attackRollBonuses.js / executeAttackRider.js / attackRiderHandler.js / reactionDamageHandler.js / handleSuperiorityBonuses.js (read-only references) · attackRollDamageCalc.js (S93) · the combat/steps/ deletions (#1149) · the #1144/#1145/#1140/#1156 sets · public/campaigns/** — ALL UNTOUCHED. Zero data edits. B3's landed-uncommitted EA edits preserved (additive-only diffs; EA pins green).

## 7. Rulings NOT re-adjudicated

- #1148's 6a ruling (absent → refuse — no fabrication AND no borrow-on-absent) + 6b principle (a declared token resolves through authored legs or refuses loudly) + the validate-first-before-the-roll ordering — composed as ruled on faces C/D/E/F.
- #1148's two-authored-leg resolver semantics (name leg as-authored FIRST, attack-row leg lowercased, null → loud zero) — reused verbatim as `unarmedOptionDamageLabel` (the #1154 per-file-local precedent — sameAsWeaponRiderLabel is file-private in a read-only file).
- #1154's no-legs ruling on the attackRiderDieValue sticky family (context-type source; the maneuver-name label system belongs to MN-003's labelKey source) — applied verbatim to face F; explicit-verbatim (no case normalization) per #1154's ruling.
- #628's honest-null absent-face idiom + #1142[a]'s outcome-faithful claim-face doctrine (nothing resists the token; typeless passes through) — the faces A/B shape.
- #389's corrupt-row selection-consumption contract on face C's `_selectedOption` key (anti-wedge) — applied to the label refusal on that key (a DIFFERENT key class from #1148's resource latch — no contradiction: the resource latches on faces D/E stay untouched per #1148).
- The heavy lane's borrow-on-absent chain (resolveRiderDamageType) — untouched; not a drift to converge.

## 8. Follow-ons triaged per the Defect Class Charter (at filing time)

| Discovery | Triage |
|---|---|
| **Face C's stored-selection lane has NO production writer** — `_selectedOption` census: the ONLY occurrences in src are the step's own read/clear (attackRollPostDamage.js:145/:185 area) + test seeds (featureDamage.test.js). The production modal flow routes through face D (handleEnhancedUnarmedChoice writes the `_usedRound` latch, never `_selectedOption`). The lane is pinned + guarded but test-seed-only reachable. A Class E dead-code assessment (100%-sure bar: the no-writer census is this record's evidence; the deletion decision needs the bar + the W6(a)/#389/#391 pin handling) is a SEPARATE dispatch — the S87 token guard stands either way. | **Class E census-first — new dispatch candidate** |
| **Pre-existing nameless-rider latch-key crash** — faces C/D/E construct their latch/selection keys from `rider.name.replace(...)` BEFORE any gate; a truly nameless (undefined) rider TypeErrors there (pre-existing; the builder always stamps a name, so corrupt-only; loud crash, not silent fabrication — the #1148 §8.4 record-don't-force precedent). | **Record — no dispatch** |
| **Executor log copy on face F's refusal face** — the maneuver popup flow still flushes the executor's logEntries ("Added 6 to the damage roll") after the fold refuses; the copy is stamped by executeAttackRider.js (READ-ONLY fence, #1148/#1150/#1152/#1154 landed-uncommitted); corrupt-only face with the console guard firing. The Class D copy-honesty question on the executor lane belongs to #1150's lane, not S87. | **Record — no dispatch (out of fence; #1150 lane)** |
| **S93 census input** — attackRollDamageCalc.js:272 (queued S93) is the pipeline twin of face F; face F's landed shape (the #1154 no-legs resolver + validate-first-before-the-sticky composition) is the proven template. The dual-consumer architecture map (#1154 §8.5): face F's arm+append is now validate-first as a UNIT (the sticky write and the formula append refuse together; the sticky stays untouched on refusal). :247 (the te.label ladder) remains owner item 21 (book-silent design call). | **Record — feeds S93 (queued)** |
| **#1154 §3.1 token-source closure** — after S87, the #1154 fold context (handleSuperiorityBonuses) has ZERO production producers of the `same_as_weapon` token (both cleave tails retired; no other lane stamps the token into context.damageType). The fold lane's declared-token refusal leg stays as defense in depth. No action owed. | **Record — closure note** |

## 9. Bottom line

- **Faces landed: 7/7 token tails retired** (useCharActionsCleave.js:69/:83 · attackRollPostDamage.js:179/:1035 · useModalHandlers.js:278 · useAttackDamageResolution.js:145/:962) — zero `same_as_weapon` fabrication tails remain in the four fence files (grep-verified; comment-only references remain by design).
- **Pins: 3 flipped (strongest-form) + 11 added + 1 fixture migration — zero deleted-to-pass.** Healthy lanes byte-identical (all typed/explicit/EA pins green UNCHANGED; #1148 6/41 + #1154 15/85 at exact prior-pass counts).
- **RAW: 11 scoped runs — 0 failed** (the diagnostic run's 4 failures were the expected blessing-pin flips) · lint clean (the only errors were mine, fixed) · no-timers OK · no fences crossed · campaign data untouched · zero data edits · B3's landed-uncommitted EA edits preserved.