# fixpass #1154 — S88 + S86: the bundled Class C guard-completion (reactionDamageHandler refusal-copy twins + handleSuperiorityBonuses 6a face)

**Date:** 2026-12-22 · **Lane:** REMOTE (bundled: same class, clean disjoint files) · **LEAF EXECUTOR:**
no subagents, no re-adjudication, git read-only, scoped vitest only, campaign data untouched.

**Queue lines:** `.opencode/plans/test-maintain-bugs.md:96` (S86) + `:98` (S88). Reference packages:
#1152 (`.opencode/plans/fixpass-1152-s83-class-a-batch.md` — face [a]'s typeWord honest-absence shape,
S88's reference) + #1148 (`.opencode/plans/fixpass-1148-brutal-strike-label.md` — the sameAsWeaponRiderLabel
resolver + brutalStrikeDamageLabel gate, S86's reference family).

---

## 1. Verify-first re-derivation of every cite (current bytes)

| Cite (dispatch) | Current bytes | Status |
|---|---|---|
| reactionDamageHandler.js ~:1310 Thought Shield twin | :1309-1311 `gateThoughtShieldPsychicIdentity` — `lastAttack.damageTypes?.join(', ') \|\| 'unknown'` inside the psychic-identity refusal | CONFIRMED verbatim |
| reactionDamageHandler.js ~:1524 resistance-chooser twin | :1512-1527 (Energy Redirection, `damage_taken_of_chosen_resistance_type`) — `damageTypes.join(', ') \|\| 'unknown'` in the `damage_type_not_chosen` popup; `damageTypes = lastAttack.damageTypes \|\| []` at :1512 | CONFIRMED verbatim |
| handleSuperiorityBonuses.js ~:20 | `src/hooks/combat/handlers/handleSuperiorityBonuses.js:20` — `const dmgType = context?.damageType \|\| 'same_as_weapon';` (the 6a fabrication face) | CONFIRMED verbatim |
| #1148 §8.1 blessing pin | `handleSuperiorityBonuses.test.js:84-88` — 'labels folded dice [same_as_weapon] when context is missing' (`apply({ context: undefined }).formula` = `'1d8+5 + 2 [same_as_weapon]'`) | CONFIRMED verbatim |
| #1152[a] reference idiom | `attackRiderHandler.js:65` — `const typeWord = lastAttack.damageType ? \` ${lastAttack.damageType}\` : ''` + `dealt${typeWord} damage.` | CONFIRMED (landed, untouched) |
| #1148 gate reference | `attackRollBonuses.js:409-414` brutalStrikeDamageLabel + :429-433 validate-first composition (READ-ONLY; `M` in working tree = #1148 landed-uncommitted, as the fence states) | CONFIRMED |
| Working-tree state of the five fix files | `git status --porcelain`: reactionDamageHandler.js/.test.js, applyDamage.thoughtShield.test.js, handleSuperiorityBonuses.js/.test.js — ALL CLEAN pre-edit (no in-flight owner). attackRollBonuses.js + brutalStrike.test.js = `M` (#1148, read-only reference) | CONFIRMED |

## 2. Face S88 — the `join(', ') || 'unknown'` refusal-copy twins → LANDED (Class C, LIVE confirmed)

### 2.1 Census — LIVE verdict RE-VERIFIED (not corrupt-only)

The typeless-record shapes that reach both gates, traced at current bytes:

| Producer | Typeless emission | Evidence |
|---|---|---|
| `handlePlainDamage.js:737` storeDamageLastAttack (the main plain-damage stamper) | `damageTypes: [damageType].filter(Boolean)` → **`[]` on an untyped hit** — the #668 stamp law's canonical shape | :728-737 comment + code |
| AOE lane stamp | `damageTypes: []` — pinned at `useLoggedDiceRollDamage.aoe-overlay.test.js:373` (`lastAttackWrite[2].damageTypes).toEqual([])`) | LIVE production shape |
| #1142 flips' restorations | `damageTypes: []` restored on typeless records — reactionBonusHandler.js:158 · autoRerollHandler.js:26 · portentHandler.js:249 | landed #1142/#1147 |
| Engine buildLastAttackUpdate | can persist `[null]`/`[undefined]` — reactionBonusHandler.test.js:466 pins `damageTypes: [undefined]` as the engine stamp; #658 forbids the shape, the restoration lanes fix it | recorded #1142 hazard |

Both gates trivially fail their type-match on `[]` (`.some` → false; `filter` → empty) → the refusal copy
is reached on every typeless record → the #1138-deferred prose-only monster rows (~80) produce untyped
hits → `[]` stamps → **"dealt unknown damage." fabrication is LIVE in production** (#1152's verdict
re-verified; not corrupt-only). The degenerate `[null]`/`[undefined]` arrays join to `''` too — the
joined-string truthiness in the landed fix reads them as honest absence at the COPY face. (The gate
callbacks' `d.toLowerCase()` TypeError on `[null]` is the pre-existing recorded #1142 hazard — the
restoration lanes own the mitigation; out of this face's scope, noted in §8.)

**Pins census:** NO fabrication-blessing pin existed on either twin — the only pins are the TYPED faces
(reactionDamageHandler.test.js:311 'dealt Psychic damage…'; applyDamage.thoughtShield.test.js:218
'damageTypes: [Bludgeoning]' + fragment 'not psychic damage'). Zero flips owed; additions only (the
dispatch's expectation — verified before assuming).

### 2.2 Landed guards (the #1152[a] typeWord honest-absence idiom, array-adapted)

**Twin 1 — Thought Shield (:1309-1325 post-edit):** `const typeWord = lastAttack.damageTypes?.join(', ') || '';`
→ `` `The last attack dealt${typeWord ? ` ${typeWord}` : ''} damage, not psychic damage. …` ``.
Typed faces byte-identical ("dealt Psychic damage" / "dealt Fire, Cold damage" — the old join semantics);
typeless (undefined OR []) → "dealt damage" — NO type word, never "dealt unknown damage".

**Twin 2 — Energy Redirection (:1530-1548 post-edit):** same idiom on the normalized `damageTypes`
(:1526 `|| []` — so [] is the reachable typeless face): typed byte-identical; typeless → "dealt damage".
The `damage_type_not_chosen` refusal row + W13=A log-before-popup ordering untouched (Class D: same row
class → same stamps/claims; the row's `why` copy carries no type word and needed none).

### 2.3 Pins ADDED (strongest-form; zero flips existed)

- **reactionDamageHandler.test.js** — it.each row `the last attack is typeless (no fabricated type word)`
  (`damageTypes: []` → exact-match description `'The last attack dealt damage, not one of your chosen
  resistance types (Fire).'`). MUTANT: revert the tail → the exact-match `toEqual` reddens. The 7 existing
  rows byte-identical (the typed :311 row is the byte-identity control).
- **applyDamage.thoughtShield.test.js** — TWO REFUSALS rows: `damageTypes: []` + `damageTypes: undefined`
  (both `?.` branches) → fragment `'dealt damage, not psychic damage'`. MUTANT: revert → copy becomes
  "dealt unknown damage, …" → the fragment no longer matches → RED. The 9 existing rows byte-identical
  (the :218 typed row is the byte-identity control).

## 3. Face S86 — handleSuperiorityBonuses.js:20 the 6a token face → LANDED (shape MATCH — not divergent)

### 3.1 Census at current bytes

- **Token:** `'same_as_weapon'` — the SAME token as #1148. **Lane:** the superiority-die fold in the
  damage-log wrapper (`useLoggedDiceRollDamage.js:118` — the SOLE importer of the file, grep-verified).
- **The face:** `context?.damageType || 'same_as_weapon'` — fabricates the DECLARATION token as the folded-die
  label whenever context.damageType is absent/empty/non-string (the builder's `''` absence idiom included —
  automationInfoBuilder/attack.js:111 class). Same 6a class as #1148.
- **Declared-token (6b) class on this lane:** the ONLY context.damageType producers that can carry the
  literal token are the two CLEAVE lanes' own fabrication tails — `useCharActionsCleave.js:69/83`
  (`lastAttack.damageType || 'same_as_weapon'`) and the pipeline cleave stamp `attackRollPostDamage.js:1035`
  → contexts at :917/:933 — both are **S87's family faces** (out of fence, queued). #1148 §8.1's "no
  declaration source on the lane" holds for the S86 face ITSELF: the token at this face is purely
  fabricated by the `||` tail; the declared path arrives only via other lanes' tails (which S87 retires).
- **Resolution legs:** #1148's 6b resolver (sameAsWeaponRiderLabel) resolves a rider's OWN name, else the
  attack row's authored damageType. This lane carries NEITHER leg — context is the damage-roll context
  (targetName/attackerName/damageType/…), the die sources carry no name stamp (the labelKey sources carry
  a MANEUVER-NAME label system, not a type). → a declared token here is UNRESOLVABLE → the honest outcome
  is the loud refusal (identical to #1148's 6b corrupt face: "same_as_weapon with no rider name and no
  attack-row damageType — zero contribution").
- **The labelKey asymmetry (the file's own architecture, MN-003):** the commanderStrikeBonus source labels
  from its OWN label system (`commanderStrikeSource` stamp → `fallbackLabel` "Commander's Strike") and
  NEVER consults the context type — it folds honestly under a typeless context and MUST stay that way
  (whole-lane refusal would break a healthy face). The guard is therefore PER-SOURCE: a corrupt face
  refuses its own fold only; the sibling's honest fold is untouched; the refused sticky stays ARMED
  (re-armable — #1148's latch/uses-untouched doctrine: a spent superiority die is never consumed on a
  corrupt face).
- **Verdict: shape MATCH — the same 6a-class fabrication face, guarded per #1148's proven shape. NOT
  divergent → no owner short-list.**

### 3.2 Landed guard (validate-first + loud + honest refusal + zero fabricated writes)

- New file-private resolver `superiorityDieLabel(authored)` (#1148 gate shape): non-string/empty → null
  (6a: absent → refuse — a token is a DECLARATION, never a default); declared `'same_as_weapon'` → null
  (no authored legs on this lane → refuse; the token-leak retires); explicit → **verbatim** (byte-identical
  to the old interpolation — NO case normalization added: the healthy face must not change, and the live
  main-attack lane feeds equipment.json Title-case types ('Slashing') through `attack.damageType`).
- Composition in the fold loop: labelKey sources keep their own label system; context-type sources consult
  the resolver; `null` → loud `console.error` naming the sticky key ("…cannot fold — context carries no
  resolvable damage-type label … zero contribution, sticky untouched") + `continue` — zero formula bytes,
  zero total/rolls mutation, ZERO setRuntimeValue writes (the sticky stays armed).
- The retired `|| 'same_as_weapon'` tail is GONE; `dmgType` is gone (single source: `authoredDamageType`).

### 3.3 Pin FLIP (strongest-form) + ADDED

**FLIP — the fabrication-blessing pin (old→new evidence):** handleSuperiorityBonuses.test.js:
- OLD (:84-88): `'labels folded dice [same_as_weapon] when context is missing'` —
  `apply({ context: undefined }).formula` = `'1d8+5 + 2 [same_as_weapon]'` (the token blessed as a label).
- NEW: `'refuses to fold a typeless context — no fabricated [same_as_weapon], zero writes, sticky untouched'`
  — formula/total/rolls byte-identical pass-through (`1d8+5`/9/`[4,5]`), `setRuntimeValue` NOT called,
  `store.lungingAttackDieValue` still 2 (armed), errSpy ×1 containing 'same_as_weapon'.
- MUTANT: revert the resolver to `|| 'same_as_weapon'` → the formula reddens AND the sticky is consumed
  on a face that must refuse.

**ADDED (4 strongest-form):** (1) declared `'same_as_weapon'` token → refusal, zero writes, sticky armed
(the 6b leak retired); (2) builder `''` absence idiom → refusal, an unrelated context field
(`attackName: 'Longsword'`) is never scavenged as a type; (3) non-string damageType (corrupt) → refusal;
(4) the per-source granularity pin — commanderStrike (labelKey source) folds `+ 7 [Commander's Strike
(Bandit)]` under a typeless context (3 writes: bonus + the two MN-003 reset keys) WHILE the lunging
sibling refuses (sticky stays 2, errSpy ×1).

**Byte-identity controls (healthy faces run UNCHANGED — all green):** the 4 pre-existing pins
(registry-order fold-all with `[slashing]` labels · commander's-die label + fallback · numeric-string
coercion + zero/non-numeric no-clear · nothing-armed byte-identical pass-through) ran untouched; the
#1142 landed families (8/173) + the #1148 attackRollBonuses family (6/41) ran as adjacent controls —
both at their EXACT prior-pass counts.

## 4. RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| # | Run | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | DIRECT: reactionDamageHandler.test + applyDamage.thoughtShield.test + handleSuperiorityBonuses.test | 3 | 124 | 0 |
| 2 | S88 family — all 4 reactionDamageHandler importers (+ handOfHarm + reactiveStrike) | 4 | 152 | 0 |
| 3 | S86 consumer lane — useLoggedDiceRollDamage family (15 files, all flow through applySuperiorityDamageBonuses) | 15 | 85 | 0 |
| 4 | #1142 CONTROLS: reactionBonusHandler ×3 + superiorHunterDefenseHandler + roarService ×2 + MCH grapple-ongoing-damage + ma1354-mind-corrosion | 8 | 173 | 0 |
| 5 | #1148 CONTROLS: attackRollBonuses family (brutalStrike + silentZero + frenzy-cla147 + cla048-celestial + lunarForm + spellDiscriminator) | 6 | 41 | 0 |
| 6 | earlyReturns-generic.test.js canary | 1 | 5 | 0 |
| 7 | Adjacent drift: useLoggedDiceRoll.test.jsx + combatSuperiorityGrantAttack.mn003 + attackRollDamageSteps-bonuses-basic | 3 | 43 | 0 |
| | **TOTAL** | **40** | **623** | **0** |

**Lint:** `npm run lint` (full, --max-warnings 0) — **CLEAN (zero warnings, zero errors)**. No foreign
transients observed from the #1151/#1153 in-flight lanes.
**No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` — OK (53 timer sites, all benign UI
categories; this pass added zero timers).

## 5. Files changed

- `src/services/automation/handlers/reactions/reactionDamageHandler.js` — twin 1 (:1309-1325) + twin 2
  (:1530-1548 post-edit): both `|| 'unknown'` tails retired to the #1152[a] typeWord honest-absence idiom.
- `src/services/automation/handlers/reactions/reactionDamageHandler.test.js` — +1 it.each row (typeless
  Energy Redirection refusal, exact-match).
- `src/services/rules/combat/applyDamage.thoughtShield.test.js` — +2 REFUSALS rows ([] + undefined typeless
  Thought Shield refusals).
- `src/hooks/combat/handlers/handleSuperiorityBonuses.js` — `superiorDieLabel` resolver + per-source
  validate-first composition; the `|| 'same_as_weapon'` tail RETIRED.
- `src/hooks/combat/handlers/handleSuperiorityBonuses.test.js` — the blessing pin FLIPPED + 4 pins added.
- `.opencode/plans/fixpass-1154-class-c-guard-completion.md` — this record.

Zero fences crossed: #1151's set, #1153's set, attackRollBonuses.js (read-only reference),
executeAttackRider.js, the combat/steps/ deletions, the #1145/#1144/#1140 sets, saveProcessing.js,
monsters.json/feats.json/spellGates.js/races.json, public/campaigns/** — ALL UNTOUCHED. Zero data edits.

## 6. Pins — the full accounting

**FLIPS: 1** — the S86 fabrication-blessing pin (handleSuperiorityBonuses.test.js:84-88; old `[same_as_weapon]`
label blessing → new loudest-refusal face with zero-writes + sticky-armed evidence). The dispatch expected
S86's pin flip — confirmed present and flipped strongest-form.
**ADDED: 7 strongest-form** — S88: 3 typeless-copy rows (1 Energy Redirection + 2 Thought Shield, both
`?.` branches); S86: 4 (declared-token · empty-string-idiom · non-string · per-source granularity).
**Deleted-to-pass: ZERO.**
**Byte-identity controls:** the typed/healthy faces of both lanes ran UNCHANGED green — S88: the typed
Energy Redirection row (:311) + the typed Thought Shield row (:218) + all 7+9 sibling refusal rows;
S86: the 4 pre-existing pins; adjacent controls #1142 (8/173) + #1148 (6/41) at exact prior-pass counts;
canary 1/5 green.

## 7. Rulings NOT re-adjudicated

- #1152[a]'s typeWord honest-absence semantics (typed byte-identical; typeless carries NO type word) —
  reused verbatim (array-adapted: joined-string truthiness, which additionally reads degenerate
  [null]/[undefined] arrays honestly).
- #1148's 6a ruling (absent → refuse — no fabrication AND no borrow-on-absent) + the 6b principle
  (a declared token RESOLVES through authored legs or refuses loudly) — composed as ruled; the no-legs
  outcome for this lane is the resolver's honest null, not a new ruling.
- #668's stamp law (damageTypes: [damageType].filter(Boolean) — honest [], never [null]) — the census
  basis for the LIVE verdict.
- MN-003's commander's-die label system (maneuver name, read-before-clear) — untouched architecture.

## 8. Follow-ons triaged per the Defect Class Charter (at filing time)

| Discovery | Triage |
|---|---|
| **beguilingDefensesHandler.js:317** — `(attackEvent.damageTypes \|\| []).length > 0 ? attackEvent.damageTypes.join(', ') : 'unknown'` — the IDENTICAL fabricated-'unknown'-type-word shape in the Beguiling Defenses activation LOG ROW + popup claims (:347 description / :359 popup). attackEvent rides findLastAttack's `damageTypes \|\| []` normalization (damageRollback.js:37) → typeless records reach it LIVE (same producer family as S88). NOT adjudicated anywhere in the plans folder (grep-verified; #1118 handled this file's uses-tail, a different face). | **Class C auto-dispatch** (family extension — the #1152[a] typeWord honest-absence shape is proven; Class D log-row honesty applies to the row copy; census the row class first) |
| **attackRollDamageCalc.js:272** — `const defaultDmg = (ctx.attack?.damageType \|\| 'same_as_weapon').toLowerCase()` feeding the PIPELINE fold lane's superiority-die consume (:288-306 — the SAME four stickies S86's face consumes). The same 6a-class token-fabrication face, sibling lane; on NO queue line (S87 lists other files). Census-first owed: the dual-consumer sticky architecture (char-sheet lane arms the sticky AND appends the die directly at useAttackDamageResolution.js:960-962; attackRollDamageCalc consumes the stickies; the log wrapper folds them too) needs a map before any behavior change on this live lane. | **Class C census-first** (family extension of #1148's 6a gate; the census verdict governs) |
| **useAttackDamageResolution.js:962** — `` ` + ${dieValue} [${attack.damageType \|\| 'same_as_weapon'}]` `` in applyRiderDieBonusToFormula — the same 6a-class token face. S87's list covers useAttackDamageResolution.js:145 but NOT :962. | **Class C census-first — fold into the S87 family dispatch** (identical instance; extend S87's file list + pins with :962; the dual-lane fold observation rides the same census) |
| **Observation (no dispatch):** reactionDamageHandler:1309/:1528 gate callbacks `d.toLowerCase()` TypeError on a degenerate `[null]` damageTypes entry — the pre-existing recorded #1142 hazard ("crashes the Thought Shield reader"); mitigated by the #1142 flips' [] restorations on the three restoring lanes + the #668 stamp law keeping [null] off producers. S88's copy fix reads such arrays honestly at the COPY face (join → ''), but the gate crash is a different shape (loud crash, not silent fabrication) — recorded, not forced. | **Record — no dispatch** |
| **Observation (no dispatch):** useLoggedDiceRollEventHandlers.js:296 — the 'dealt unknown damage' mention is historical #658 commentary on the honest `damageTypes: [pending.damageType].filter(Boolean)` stamp — NOT a live fabrication face. | **Record — no dispatch** |
| **Observation (no dispatch):** the dual-consumer superiority-sticky architecture (useAttackDamageResolution.js:960-962 arm+append vs attackRollDamageCalc.js:288-306 consume vs handleSuperiorityBonuses fold) — pre-existing; #1148 §8.5 logged the analogous brutal-strike dual-consumer. The interaction map belongs to the S87-family census (row above), not to a standalone dispatch. | **Record — no dispatch** |

## 9. Bottom line

- **Faces landed: 2/2 (S88 both twins + S86).** S88's LIVE verdict RE-VERIFIED (#668 canonical [] stamp
  at handlePlainDamage.js:737 + the AOE-lane pin + the #1142 restorations; the #1138-deferred prose-only
  rows produce it) → both `|| 'unknown'` tails retired to the #1152[a] typeWord honest-absence idiom:
  typed faces byte-identical, typeless faces carry NO fabricated type word. S86's census: SAME 6a-class
  token face (MATCH — not divergent) → #1148's proven shape composed per-source (labelKey sources keep
  their own honest label system; context-type sources refuse loudly, zero writes, sticky re-armable);
  the declared-token class (reachable only via the cleave lanes' S87 tails) has no authored legs here →
  loud refusal, the token leak retired; explicit types ride VERBATIM (healthy faces unchanged).
- **Tails retired: 3 fabrication sites** (reactionDamageHandler 'unknown' copy ×2 · handleSuperiorityBonuses
  'same_as_weapon' token ×1) — zero fabricated type words/tokens remain in claims on these lanes.
- **Pins: 1 flipped (S86's blessing pin, strongest-form) + 7 added — zero deleted-to-pass.** Byte-identity
  controls green: #1142 (8/173) + #1148 (6/41) at exact prior-pass counts · canary 1/5.
- **RAW: 7 scoped runs — 40 files / 623 tests / 0 failed · lint clean (zero warnings, no foreign
  transients) · no-timers OK · no fences crossed · campaign data untouched · zero data edits.**