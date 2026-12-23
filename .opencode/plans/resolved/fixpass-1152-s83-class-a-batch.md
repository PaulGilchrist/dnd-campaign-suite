# fixpass #1152 — S83: the #1142-residual Class A batch (four faces)

**Queue line:** `.opencode/plans/test-maintain-bugs.md:93` (S83). Governance: the standing no-fallback
law (charter Class A) + the Class D log-honesty law + the #1142 evidence package
(`.opencode/plans/fixpass-1142-typeless-record-tails.md` — the outcome-faithful #661 shape + the
HARD CONSTRAINT: never pass `[]` INTO applyDamage — the engine throws at applyDamage.js:82
'damageTypes is required', re-verified at current bytes this pass). LEAF EXECUTOR: no subagents, no
re-adjudication, git read-only, scoped vitest only, campaign data untouched.

---

## 1. Verify-first re-derivation of every cite (current bytes)

| Cite (dispatch) | Current bytes | Status |
|---|---|---|
| attackRiderHandler.js ~:63 refusal-copy `lastAttack.damageType \|\| 'unknown'` | :63 in `validateSlashingHit` (Hamstring slashing-damage-hit validation) | CONFIRMED verbatim |
| hellishRebukeSpec saveType/dcSuccess sibling tails | :1724 (pre-edit) `saveType: auto.saveType \|\| 'DEX'` + `dcSuccess: auto.dcSuccess \|\| 'half'` in `hellishRebukeSpec` | CONFIRMED verbatim |
| hellishRebukeSpec `rangeFt ?? 60` | :1724 (pre-edit) `rangeFt: rangeToFeet(auto.range ?? action?.range) ?? 60` | CONFIRMED verbatim |
| saveProcessing.js ~:1751/:1760 claim-then-crash | :1751-1764 (pre-edit) `applySecondarySaveDamageLeg` — :1755 console.error "applying typeless" + :1764 `[secondaryDamageType].filter(Boolean)` → `[]` → `applyDamageToTarget` | CONFIRMED verbatim (line drift from the cite; same function) |
| applyDamage.js:82 engine throw | `computeDamageAfterResistancesWithDetails` :82 `if (!damageTypes \|\| damageTypes.length === 0) throw` — re-verified; :66 `if (!dt) continue` (bare `[null]` tolerated → full damage) | CONFIRMED |
| HR disk rows | monsters.json :7659-7675 (Azer Pyromancer "Hellish Rebuke (2/Day)") + :24171-24192 (Fiend Cultist "Hellish Rebuke") — BOTH committed in HEAD (the working-tree monsters.json diff is #1138's +6/−3 only) | CONFIRMED — see §5 for the census that falsifies the dispatch premise |
| races.json HR faces | :1127-1140 Tiefling infernal-legacy — name-only spell grant (`{"name": "Hellish Rebuke", "min_character_level": 3}`) — NO automation, NO range | CONFIRMED — never consumed by hellishRebukeSpec |
| spells.json HR rows (read-only census) | `public/data/spells.json` + `public/data/2024/spells.json` — both author `range: '60 feet'` (fenced #1145; no edit needed — book-true) | CONFIRMED |

## 2. Face [a] — attackRiderHandler:63 refusal-copy 'unknown' → LANDED (Class D copy face)

**Census:** the typed pin (attackRiderHandler.test.js:843 — "dealt Piercing damage.") is the ONLY
existing pin on the copy; there was NO typeless pin — the `|| 'unknown'` tail carried NO
fabrication-blessing pin (nothing to flip). The refusal is a popup (no log row, zero writes —
the it.each already asserts `checkOncePerTurn`/`addEntry`/teWrites silence).

**Landed:** the `|| 'unknown'` tail retired for the #1142 S80[b] honest-absence idiom
(superiorHunterDefenseHandler.js:104 `damageTypeWord`): `const typeWord = lastAttack.damageType
? ` ${lastAttack.damageType}` : ''` → typed face byte-identical ("dealt Piercing damage."),
typeless face "dealt damage." — NO type word, never "dealt unknown damage." Same row class → same
claims (Class D).

**Pin ADDED (strongest-form):** it.each row `[{ hit: true, attackerName: 'TestHero', targetName:
'Goblin' }, 'Hamstring requires Slashing damage. Your last attack dealt damage.']` with mutant
note (revert → reddens). The 4 existing rows byte-identical.

## 3. Face [b] — hellishRebukeSpec saveType/dcSuccess sibling tails → LANDED (corrupt-only → guard)

**Census (committed bytes):** BOTH HR rows author `saveType: "DEX"` + `dcSuccess: "half"` in
automation (monsters.json :7669/:7671 + :24185/:24187; the HR test's HR_AUTOMATION byte-lock at
:37 pins the identical shape on both rows). → CORRUPT-ONLY → guard per the validate-first
spec-leg idiom (the function's own dc/formula/damageType legs + #1142's landed damageType leg).

**Landed:** two refuse legs joining the spec legs —
`{ reason: 'saveType', message: 'Hellish Rebuke: no authored saving throw on the row — nothing
rolled, nothing spent.' }` + `{ reason: 'dcSuccess', ... }` — placed AFTER the existing legs
(existing leg order + pins byte-stable). The spec return now rides the authored values verbatim
(`saveType: auto.saveType`, `dcSuccess: auto.dcSuccess` — no tails). The caller's refuse lane
(MonsterCardHelpers.js :2939-2943 — console.error + `hellish_rebuke_refused` log row + zero
spend) is unchanged — the new legs join it automatically.

**Pins ADDED (strongest-form):** `saveType: undefined` → `{ reason: 'saveType' }` +
`dcSuccess: undefined` → `{ reason: 'dcSuccess' }` with mutant notes (revert any leg → the spec
would fabricate DEX / half). The healthy read (:110 — saveType 'DEX', dcSuccess 'half', rangeFt
60) byte-identical; the test title updated to name the six refusal faces.

## 4. Face [c] — saveProcessing claim-then-crash → LANDED (reachability verdict: DEAD/corrupt-only → guard per idiom)

### 4.1 The face (current bytes pre-edit)

`applySecondarySaveDamageLeg` (:1751) — the MA-0427 secondary save-damage leg (Brazen Gorgon
Smelting Charge "plus 3d8 Fire"): a corrupt typeless context (formula present,
`autoDamageSecondaryDamageType` absent) hit console.error "…applying typeless." at :1755 and then
passed `[null].filter(Boolean)` → `[]` into `applyDamageToTarget` at :1764 — the engine THROWS at
applyDamage.js:82. The throw propagates uncaught through `applySaveDamage` (:2005 await — no
try/catch) → `applySaveOutcome` → `processSaveRoll`: an unhandled rejection AFTER the primary leg
had already applied + logged — no popup (:2015 never reached), no fail-conditions (:2022 never
reached). The claim was followed by a crash, not a typeless apply.

### 4.2 Reachability trace at dispatch (the URGENT valve) — **DEAD / corrupt-only**

Every producer of `context.autoDamageSecondaryFormula` / `autoDamageSecondaryDamageType`, traced
end-to-end:

| Producer | Type emission | Verdict |
|---|---|---|
| MonsterCardModal.jsx:1546 `buildSecondaryDamageTransport` — the SOLE disk-derived producer (reads `damage_dice_secondary` / `flat_damage_secondary` + `damage_type_secondary`) | formula only when a dice/flat secondary exists; type only when `damage_type_secondary` truthy | **Disk census (scripted over all 636 monsters): zero rows carry a secondary formula without its type** — the four rows with null `damage_type_secondary` (Aberrant Spirit Eye Ray / Celestial Spirit Radiant Bow / Fiendish Spirit Fiery Strike / Undead Spirit Crave Bolt) all carry null `damage_dice_secondary` too; the lone flat row (Ritual Sickle, MA-0530) authors `damage_type_secondary: "Necrotic"` → never emits typeless |
| MonsterCardModal.jsx:2723-2726 (combo attack+save seam) | copies `autoDamage.secondaryFormula` / `autoDamage.secondaryDamageType` — normalizeAutoDamage re-threads the SAME transport keys (useAttackDamageResolution.js:590) | same disk origin → same verdict |
| attackRollPostDamage.js:487-489 (Poisoned-Weapons rider) | hardcoded `'2d8'` + `'Poison'` TOGETHER | never typeless |
| handlePlayerSaveDamage.js:223-225 / handleNpcSaveDamage.js:222-225 | pass-through / read-only | not producers |

#1142's flips (reactionBonusHandler/SHD/MCH/roar) stamp `lastAttack` RECORD `damageTypes` — the
secondary context is built at CLICK time from disk rows, never from a lastAttack record → the
#1142-era record shapes do not feed this path. **Zero live producers → the face is corrupt-only
(a future data hole or hand-built fixture). NOT live-reachable → the URGENT valve does NOT fire;
guard per the idiom + record the trace (the dispatch's dead-branch).**

### 4.3 Landed guard (the file's own idiom)

The applySaveOutcome primary type gate (:987-988 — "Refusing save damage legs — … (never
fabricate)", console-only per refusalLog.js:7-8 fabricate-bans, zero writes) is the twin shape —
the gate's own comment even names "the MA-0427 secondary-leg twin below", which did not exist
until this pass. Landed: the false "applying typeless" claim REPLACED by a pre-roll refusal —
loud console.error (`Refusing MA-0427 secondary save-damage leg — formula "…" has no authored
damage_type_secondary (never fabricate): no roll, no damage, no log row.`) + `return null` BEFORE
the roll (nothing rolled, nothing spent). The apply line's `[secondaryDamageType].filter(Boolean)`
→ bare `[secondaryDamageType]` (guard-guaranteed typed; the primary leg's :2018 shape — the
filter existed only to launder the crash face). The primary leg is untouched (a typed primary +
corrupt secondary still applies the REAL primary — the refusal is secondary-scoped, honest).

### 4.4 Pin ADDED (strongest-form)

saveProcessing.secondary-save-damage.test.js — "typeless secondary (corrupt context): refuses
BEFORE the roll": console.error containing 'never fabricate' + the secondary formula NEVER rolls
(`rollExpression` calls = `['2d8 + 4']` only) + one log entry (primary only) + one damage call
(`['Piercing']`) + popup HP after-primary + zero secondary* popup keys + no crash. MUTANT note:
revert the guard → '3d8' rolls + the leg applies with `damageTypes: []` (the real engine throws;
the mock records the empty call) — the roll + damageCalls assertions redden. The file's header
ownership list updated. The file had NO typeless pin before (no fabrication-blessing pin to
flip); the unparseable-formula + single-row + dual-row pins byte-identical.

## 5. Face [d] — `rangeFt ?? 60` → premise FALSIFIED at current bytes; guard LANDED; NO data authoring owed

### 5.1 The census that corrects #1142's report

#1142 reported the tail LOAD-BEARING ("neither healthy disk row authors auto.range — census: both
`range=undefined` — guarding it would break the healthy Hellish Rebuke lane"). Re-derived at
COMMITTED bytes (HEAD — the working-tree monsters.json diff is #1138's +6/−3 data pass only, so
the rows are unchanged since #1142 ran): **BOTH HR rows author the top-level `"range": "60 ft."`**
(:7664 Azer + :24183 Fiend Cultist) — and `hellishRebukeSpec` reads
`rangeToFeet(auto.range ?? action?.range)`: the fallback leg resolves `"60 ft."` → 60
(rangeValidation.js:66 regex). #1142's census read `auto.range` only and missed the top-level
fallback the spec read already consumes — **the `?? 60` tail NEVER fires on a healthy row; it is
CORRUPT-ONLY** (no auto.range AND no parseable top-level range). The file's own HR data-lock pins
already pin `range: '60 ft.'` on both rows (hellish-rebuke.test.js:93/:102) — the field was known
and pinned. #1142's "guarding would break the healthy lane" verdict is FALSIFIED: guarding cannot
break a lane whose healthy read resolves 60 through the fallback.

### 5.2 Book verification (multi-source web — record cites)

**Hellish Rebuke range = 60 FEET — both editions, 8 sources agree:**
1. dnd5e.info (5e SRD) — "Range: 60 feet"
2. 5thsrd.org — "Casting Time: 1 reaction … within 60 feet of you that you can see / Range: 60 feet"
3. 5esrd.com — "Range: 60 feet"
4. squire5.com (2024) — "within 60 feet of yourself; Range 60 feet"
5. the-old-realm.fandom.com (2024) — "Range: 60 feet"
6. thedmscreen.com (2024) — "Range: 60 feet"
7. deeperdungeons.co.uk — "Range: 60 feet (sight)"
8. play5e.net (2014 & 2024) — "Range: 60 feet"

App-side corroboration: both spell-DB rows (`public/data/spells.json` + `2024/spells.json` —
fenced #1145, read-only census) author `range: '60 feet'` — book-true.

### 5.3 Authoring verdict — NOTHING OWED (and the fence agrees)

- The rows already carry the book-true value **on the consumed field** (top-level `range:
  '60 ft.'` → the spec read resolves 60). Authoring `auto.range` additionally would be a
  zero-behavior-change duplicate of an existing book-true field — no data edit is owed.
- monsters.json is FENCED this dispatch (MUST NOT TOUCH) — and would not have been edited anyway
  per the census above.
- races.json: the Tiefling infernal-legacy face is a NAME-ONLY spell grant (no automation, no
  range) and `hellishRebukeSpec` is never consumed by the spell-cast lane (sole consumer:
  `resolveMonsterHellishRebuke` :2939 — the monster reaction lane; monsterSpellReflection.js:122
  is a comment mention). → races.json UNTOUCHED, nothing to author there either.
- No data edits this pass → the cold-disk/lsof valve was not exercised; no data-consuming census
  scan owed (the data-consuming pins that DO exist — the HR test's monsters.json import + the
  monsterJinx gated-arm census — ran green in this pass's scoped sets).

### 5.4 Landed guard (corrupt-only tail → validate-first leg)

`const rangeFt = rangeToFeet(auto.range ?? action?.range); if (rangeFt == null) return { reason:
'range', message: 'Hellish Rebuke: no authored range on the row — nothing rolled, nothing spent.'
};` — joins the spec legs; the healthy read resolves 60 via the fallback (byte-identical — the
range gate :2949, the refusal copy :2951, and the spend-log copy :2909 all keep 60). The stale
"LOAD-BEARING" comment block was rewritten with the falsification evidence (per the no-legacy
law — the comment must not mislead the next maintainer into re-fabricating the tail).

**Pin ADDED (strongest-form):** `{ ...HR_ACTION, range: undefined }` → `{ reason: 'range' }` with
mutant note (revert → the spec would fabricate 60). The healthy `rangeFt: 60` read byte-identical.

## 6. Pins — the full accounting (flip / add / byte-identity)

**FLIPS: ZERO** — census found NO fabrication-blessing pin on any of the four shapes:
- attackRiderHandler: the typed row :843 was the only pin; no typeless/'unknown' pin existed.
- hellishRebukeSpec: the healthy read + the #1142 damageType leg were the only pins; no
  saveType/dcSuccess/rangeFt fabrication pin existed (the tails were unpinned).
- saveProcessing secondary: no typeless pin existed (the file pinned dual/single/unparseable).
- (The fleet's 'unknown' blessing pins lived elsewhere and already flipped: reactionBonusHandler
  — #1142; autoRerollHandler.damagePaths — #1147.)

**ADDED: 5 strongest-form corrupt-face pins** — face [a] typeless copy row · HR saveType +
dcSuccess + range refuse legs (3) · face [c] typeless-secondary pre-roll refusal. Zero
deleted-to-pass.

**Byte-identity controls (healthy lanes run UNCHANGED — all green):**
- The rider refusal family: the 4 existing it.each rows + the full 26-file attackRiderHandler
  family (typed copy byte-identical).
- The HR save lane: the healthy spec read + the resolve-level end-to-end (2d10 vs DEX DC 15,
  half-floored 7) + the gate truth table + the CULTIST data-lock — MCH full family 70/386
  (the SAME file count as #1142's run 4).
- The saveProcessing typeless consumers: handleNpcSaveDamage family (11) + reactionDamageHandler
  family (3) + damageRollback + vrock lanes + the earlyReturns-generic canary.
- #1142's landed pins as controls: reactionBonusHandler ×3 + SHD + roarService ×2 + MCH
  grapple-ongoing-damage + ma1354-mind-corrosion — 8/173 green.

## 7. RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| # | Run | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | DIRECT: attackRiderHandler.test + MonsterCardHelpers.hellish-rebuke.test + saveProcessing.secondary-save-damage.test | 3 | 43 | 0 |
| 2 | #1142 CONTROLS: reactionBonusHandler ×3 + superiorHunterDefenseHandler + roarService ×2 + MCH grapple-ongoing-damage + ma1354-mind-corrosion | 8 | 173 | 0 |
| 3 | saveProcessing family (all `saveProcessing.*` — incl. typeless-save-damage-refusal + hp-threshold-kill + ma1639 + ma1673-vrock) | 52 | 208 | 0 |
| 4 | Typeless-record consumers + canary + HR-adjacent: handleNpcSaveDamage ×11 + reactionDamageHandler ×3 + damageRollback + earlyReturns-generic + monsterJinx + vrock-spores-dc-success + SaveAttackAoeModal.ma1673 | 19 | 314 | 0 |
| 5 | MonsterCardHelpers FULL co-located family (the MCH file control) | 70 | 386 | 0 |
| 5b | Secondary-transport consumers: MonsterCardModal.secondary-save-transport + ma0962-half-dragon-claw + cultist-flat-secondary | 3 | 29 | 0 |
| 6 | attackRiderHandler family (all 26 importers — modal ×4 + chooser footer + feats + VT/celestial + the 10 co-located handler tests + cunningStrikeUtils + massFear ×2 + steps ×3 + expiration + repeatSaveService) | 26 | 315 | 0 |
| | **TOTAL** | **181** | **1,468** | **0** |

**Lint:** `npm run lint` (full, --max-warnings 0) — **CLEAN (zero warnings)**. No foreign
transients observed (the #1148 in-flight lane's files were not in the warning set).

## 8. Follow-ons triaged per the Defect Class Charter

| Discovery | Triage |
|---|---|
| reactionDamageHandler.js:1310 + :1524 — `damageTypes?.join(', ') \|\| 'unknown'` / `damageTypes.join(', ') \|\| 'unknown'` refusal-copy twins (Thought Shield + resistance-chooser lanes) — the IDENTICAL fabricated-type-word-in-refusal-copy shape as face [a], OUT of this fence. **LIVE on typeless records** (the #1138 valve-deferred 80 prose-only monster rows still produce typeless lastAttack records in production — not corrupt-only). #1152's face-[a] `typeWord` idiom is the proven copy-face shape. | **Class C auto-dispatch** (family extension; census-first only to confirm the two call sites' record shapes — the fix shape is proven) |
| MonsterCardHelpers.js:1848 `reflexiveAntennaeSpec` — `saveType: auto.saveType \|\| 'DEX'` + `dcSuccess: auto.dcSuccess \|\| 'none'` — the face-[b] tail shape on the Reflexive Antennae (MA-1341) spec, a DIFFERENT reaction lane. The function's design-note comment ("Antennae numerics carried from the Antennae action row are saveDc 11 / Dexterity") suggests the defaults may be authored-intentional — census the disk rows' authorship first; divergent/ambiguous instances return to the owner. NOT an S83 named face; NOT touched this pass. | **Class C census-first** (proven shape, but the design-note ambiguity → census verdict before any guard) |
| saveProcessing.js:128/:130 — `saveType: saveType \|\| 'CON'` + `dcSuccess: context?.dcSuccess \|\| 'half'` on the processPlayerSave PROMPT-transport config — the Class A tail shape on a display/transport lane (not a state write). Census pinned-intentional vs corrupt-only first (the S50 display-metadata discipline applies — do NOT force guards on a pinned transport contract). NOT an S83 named face; NOT touched this pass. | **Class A census-first** (pinned-intentional check before any guard) |
| Face [d]'s data-authorship question — CLOSED: no authoring owed (both HR rows carry the book-true '60 ft.' on the consumed field; #1142's LOAD-BEARING premise falsified at committed bytes). Informational only: if a future pass ever wants `auto.range` authored on the HR rows for uniformity, it is a zero-behavior-change data duplicate — not required, and monsters.json was fenced this pass. | **Informational — no dispatch** |
| #1142's S83 dispatch premise corrections (for the orchestrator's record): (1) "neither HR row authors auto.range" — TRUE but incomplete: both rows author the top-level `range: '60 ft.'` that the spec read's fallback consumes; (2) "LOAD-BEARING — guarding would break the healthy lane" — FALSIFIED (the healthy read resolves 60 through the fallback; the tail is corrupt-only). The face-[d] guard landed safely as a result. | **Record — no dispatch** |

## 9. Bottom line

- **Faces landed: 4/4.** [a] honest-absence refusal copy (typed byte-identical, typeless carries
  no type word). [b] saveType/dcSuccess corrupt-only tails → validate-first refuse legs (both
  rows author both). [c] the CLAIM-THEN-CRASH face — reachability verdict **DEAD/corrupt-only**
  (zero live producers; the URGENT valve does not fire) → guarded per the file's own primary-gate
  idiom: pre-roll refusal, zero writes, the false "applying typeless" claim gone, the `[]` throw
  path gone. [d] the `?? 60` tail — premise FALSIFIED at committed bytes (both rows author
  book-true top-level '60 ft.' on the consumed field; 8 web sources confirm 60 feet) → corrupt-only
  → guarded; **NO data authoring owed** (monsters.json fenced and unneeded; races.json carries no
  consumable face).
- **Tails retired: 4 fabrication sites** (attackRiderHandler 'unknown' copy ×1, hellishRebukeSpec
  'DEX'/'half'/60 ×3) — zero fabricated type words or ranges remain in claims on these lanes;
  every typed/healthy face byte-identical end-to-end.
- **Pins: 0 flipped (none existed on these shapes) + 5 added strongest-form — zero
  deleted-to-pass.** The #1142 landed pins ran as byte-identity controls: 8/173 green.
- **RAW: 7 scoped runs (+1 sub-run), 181 files / 1,468 tests / 0 failed · lint clean · canary
  green · no fences crossed · campaign data untouched · zero data edits.**