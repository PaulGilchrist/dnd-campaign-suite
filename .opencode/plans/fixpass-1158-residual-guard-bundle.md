# fixpass #1158 — S92 + S84 + S89: the residual-guard bundle (four faces)

**Queue lines:** `.opencode/plans/test-maintain-bugs.md:102` (S92), `:94` (S84 [a]+[b]), `:99` (S89).
Governance: the standing no-fallback law (charter Class A) + the Class D log-honesty law + the
#1152[a]/#1142 typeWord honest-absence lineage (#1154's array adaptation) + the #1152[b]
validate-first refuse-leg idiom + the #1147-F5 / steps/index.js deletion-record precedents.
LEAF EXECUTOR: no subagents, no re-adjudication, git read-only, scoped vitest only, campaign
data untouched. Per-face hard-gate discipline applied (S84b STOPPED → owner short-list).

---

## 1. Verify-first re-derivation of every cite (current bytes)

| Cite (dispatch) | Current bytes | Status |
|---|---|---|
| beguilingDefensesHandler.js:317 fabricated 'unknown' | :317 `const damageTypesLabel = (attackEvent.damageTypes \|\| []).length > 0 ? attackEvent.damageTypes.join(', ') : 'unknown';` in `activateBeguilingDefenses2024` | CONFIRMED verbatim — consumed at :345 (ability_use log row) + :359 (popup description); the ONLY 'unknown' in the file (grep) |
| prismaticSprayHandler `\|\| '12d6'` | :105 `const damageFormula = auto.damage \|\| '12d6';` in `queueRaySave` | CONFIRMED verbatim (line drift from #1145's :100 cite; same function) |
| imprisonmentHandler `\|\| 'Slumber'` | :89 `const prisonType = auto.options?.[0] \|\| 'Slumber';` in `applyImprisonmentEffect` | CONFIRMED verbatim |
| MonsterCardHelpers.js:1848 reflexiveAntennaeSpec | :1844-1849 `reflexiveAntennaeSpec` — `saveType: auto.saveType \|\| 'DEX'`, `dcSuccess: auto.dcSuccess \|\| 'none'`, `corrosion: auto.saveEffect \|\| null`; the dc leg (:1846) is the file's own validate-first precedent | CONFIRMED verbatim (the file carries #1138/#1142's landed-uncommitted edits — read at current bytes; serialization satisfied) |

## 2. Face [S92] — beguilingDefensesHandler:317 fabricated 'unknown' → LANDED (Class C family extension)

**Census (LIVE producer family — #1154's triage stands, not re-adjudicated):** the 2024
activation reads `attackEvent.damageTypes` off the campaign lastAttack record
(`findLastAttack` → damageRollback.js:26-30 spreads the record). The #668 canonical typeless
stamp is `[]` (handlePlainDamage.js:737 `[damageType].filter(Boolean)`), degenerate `[null]`
arrays exist, and the #1138-deferred prose-only rows keep typeless records LIVE in production
(#1154's re-verified census). The fabricated `(unknown)` appears in BOTH the activation log
row (:345) and the popup (:359) — same row class → same claims (Class D).

**Landed (the #1154 array-adapted idiom, byte-shape reuse — no parallel shapes):**
`damageTypesLabel` = `(attackEvent.damageTypes || []).join(', ')` (joined-string truthiness —
`[]`/`[null]`/missing all degenerate to `''` honestly); `damageTypeClaim` = the parenthetical
ONLY when the label is non-empty. Log row + popup interpolate `damage${damageTypeClaim}`.
Typed faces byte-identical (`Attack dealt 20 damage (Piercing).` /
`Attack dealt <b>20</b> damage (Piercing).<br/>`); typeless faces `Attack dealt 20 damage.` —
NO type word, NO empty parens, never `(unknown)`.

**Pins ADDED (strongest-form; no fabrication-blessing pin existed — grep-verified zero 'unknown'
in both beguiling test files → additions only):**
- `.test.js` 'log entries': it.each over the two typeless faces (`[]` canonical + `[null]`
  degenerate) → `toContain('Attack dealt 20 damage.')` + `not.toContain('unknown')` +
  `not.toContain('()')`, with mutant note (restore the tail → `(unknown)` reddens).
- `.test.js` 'popup result': the `[]` face → `toContain('Attack dealt <b>20</b> damage.')` +
  the two not.toContain assertions.
- Byte-identity controls: the typed pins :497 (`toContain('Attack dealt <b>20</b> damage')`) +
  :552-553 (`'Attack dealt 20 damage'` + `'Piercing'`) pass UNCHANGED (typed face identical).

**Out-of-face observations in the same file (NOT landed — triaged §8):** the `auto.saveType ||
'WIS'` tails (:339/:419 — corrupt-only per census, but the test fixture `makeAction` rides the
tail → S49-style fixture migration owed) and the :155 hardcoded `saveType: 'WIS'` log stamp.

## 3. Face [S84a] — prismaticSprayHandler `|| '12d6'` → LANDED (Class E 100%-bar trace → guard)

### 3.1 The 100%-sure-bar verify-trace (production-dead CONFIRMED)

| Producer leg | Trace | Verdict |
|---|---|---|
| Disk rows | `public/data/spells.json` Prismatic Spray: `automation.damage: '10d6'` (5e, joined the lane per #1145) + `public/data/2024/spells.json`: `'12d6'` — BOTH author the formula at current bytes | author damage |
| 'prismatic_spray' token anywhere in public/data | `grep -rln` → the TWO spells.json files ONLY (zero monsters/races/feats rows) | sole rows |
| Dispatch chain | spellGates.js:342 `cfSetPending('prismatic_spray', makePending(..., spell, ...))` → useSimpleSpellHandlers.js:527 `d.onExecute(pending.spell, ...)` → executeSpellCast → automation/index.js:582 HANDLER_MAP → `handle`. The action IS the disk row | row-sourced only |
| Handler importers | automation/index.js:156/:582 ONLY (the saveProcessing:979 + spellCastHandler:436 hits are #1145's comment cites) | sole importer |
| Test fixtures | hand-built; every family fixture authors `damage: '12d6'` EXCEPT the fix-site ② pin (:220) | the pin is the tail's only rider |
| Git history | born 2dec3eff3 (SP-092 — the 2024 canonical-formula fallback, pre-automation.damage authoring); production-dead since #1145 made BOTH rows author the formula | stale fallback |

**Zero producers reach the typeless path → the tail is corrupt-only** (a future data hole or a
hand-built fixture). #1145's "would fabricate the 2024 formula for a hypothetical 5e row"
stands: the tail's value is edition-wrong by construction.

### 3.2 Landing — retire the tail + validate-first entry guard (the honest completion of the deletion)

Bare deletion was REJECTED as the landing: `const damageFormula = auto.damage;` on a corrupt row
would flow `undefined` into `createSaveListener` + the log copy ("take undefined fire damage" —
a Class D violation) + `rollExpression(undefined)` → a silent corrupt face on a GAME-VALUE path
(the formula is rolled and applied). The law-true completion (the #1098 spellCastHandler:451 +
#1095 searingVengeance + #1088 falseLife "tail retired → validate-first" idiom):

1. **handle() ENTRY guard** (the beguilingDefenses S49 placement canon — BEFORE the combat read
   and every write; `storeSpellLastAttack` is the first write and stays unreached):
   `if (!auto.damage)` → console.error "…never fabricate…" + `logFeatureRefusal`
   (reason `damage_missing` — the press-facing corrupt-row shape: spellCastHandler:568 +
   beguiling's entry guard both route press-facing corrupt-row refusals through the refusal row;
   the guard fires on a PRESS, before any spend, per refusalLog W13=A) + popup refusal
   "…refused: the automation row carries no damage formula. Nothing rolled, nothing spent."
   Truthiness guard = the exact inverse of the retired tail's trigger (the tail fired on any
   falsy). Zero writes on refusal.
2. **queueRaySave :105** → `const damageFormula = auto.damage;` (the tail retired; the entry
   guard guarantees the truthy face for the whole cast — single validate, single refusal).
3. New import: `logFeatureRefusal` from '../../common/refusalLog.js' (the beguiling sibling's
   exact path/depth).

### 3.3 Pin FLIP (strongest-form; the deletion-record discipline)

damage-regression.test.js "falls back to 12d6 when automation omits damage" (:220) — the ONLY
fabrication-blessing pin (summaries' dupe was already trimmed per its header) — FLIPPED to
"corrupt row without automation.damage refuses loudly — never fabricates 12d6": console.error
'never fabricate' + `createSaveListener` NOT called + `rollExpression` NOT called +
`storeSpellLastAttack` NOT called (zero-write census; new damageRollback namespace import) +
popup 'Nothing rolled, nothing spent.' + the `prismatic_spray_refused`/`damage_missing` refusal
row. Mutant note: restore the tail → 12d6 rolls + the prompt arms → every not-call assertion
reddens. The file header's sextet seam-map updated (fix-site ② retired by #1158; the lane now
locks ① + ③ + the refusal guard). #1145's landed pins (the 5e-twin `damage:'10d6'` migration
pin :150-152 + the 12d6 prose pins) run as controls — byte-untouched, green.

## 4. Face [S84b] — imprisonmentHandler `|| 'Slumber'` → STOPPED → OWNER SHORT-LIST (pinned-intentional)

**Census — the pinned-intentional verdict (report, don't flip):**

1. **A dedicated fabrication-adjacent pin EXISTS with an explicit design note:**
   imprisonmentHandler.test.js:394-408 — it.each `['no options', undefined, 'Slumber']` titled
   "prisonType = auto.options?.[0] || 'Slumber' **(display-only; no per-type behavior)**". The
   test author documented WHY the fallback is acceptable: prisonType drives no behavior.
2. **Inertness verified at current bytes:** the sole consumer of the te row is
   `isImprisonmentBlocked` (imprisonmentHandler.js:26-42), which matches ONLY
   effect/target/source — prisonType is never read mechanically (the helpers test :118 pins
   "prisonType is not part of the match"). The read-side faces are the badge tooltip
   (ConditionEffectBadges.jsx:619) + log/popup copy — display.
3. **The read-side twin carries its OWN 'Slumber' fabrication:** ConditionEffectBadges.jsx:619
   `te.prisonType || 'Slumber'` (+ `te.source || 'unknown'` + `te.duration || 'Until dispelled'`)
   — OUT of this fence. A write-side-only guard would leave the read-side tail fabricating: the
   coherent fix spans BOTH ends of a pinned display lane → a family/semantics question, not a
   bounded guard.
4. **Precedent chain:** #1145 examined this face with full data context and REPORTED-not-flipped
   ("pinned Class A tension"); the dispatch titles it "PINNED" and instructs "pinned-intentional
   → REPORT, do not flip"; the S50 display-metadata discipline (the cited authority for this
   check) rules "inert display metadata + pinned family → log/exclude … Do NOT force guards on a
   display-metadata contract."
5. **Data census (secondary, recorded for the owner):** the 2024 row authors
   `options: ['Burial','Chaining','Hedged Prison','Minimus Containment','Slumber']`
   (options[0]='Burial' — the tail's 'Slumber' is NOT even the first option); the 5e row carries
   NO automation block at all (verified: no 'automation' key) → the handler is 2024-reachable
   only, and the tail never fires on healthy data. Corrupt-only on data BUT pinned-intentional
   on contract — the charter excludes pinned contracts from auto-dispatch.

**Landed: NOTHING.** No code change, no pin change. REPORTED for the owner short-list (§8) with
the full-lane picture (write-side pin + read-side twin + the 5e-row automation gap).

## 5. Face [S89] — MonsterCardHelpers reflexiveAntennaeSpec tails → LANDED (corrupt-only → guard)

**Census-first (the dispatch's valve):** the design-note comment ("Antennae numerics carried
from the Antennae action row are saveDc 11 / Dexterity") is DATA PROVENANCE, not a code-default
contract — the sole disk row (Rust Monster reactions[0], MA-1407) AUTHORS every face itself:
`saveType: 'DEX'`, `saveDc: 11`, `dcSuccess: 'none'`, `saveEffect: <advisory text>` (verified at
current bytes; the ma1407 disk-lock pin :80 locks the identical shape). The function's own
header states the design: "Numeric spec read from the authored row — **never a baked default**
before the row exists" — the `|| 'DEX'` / `|| 'none'` tails contradict the stated design. NO
pin blesses either tail (ma1407 reads the disk row; its only corrupt-face pin is the 'dc'
refusal at :96). → **CORRUPT-ONLY → guard per #1152[b]'s refuse legs** (the identical
saveType/dcSuccess tail shape on hellishRebukeSpec, both HR rows authored both → guarded).

**Landed (the #1152[b] idiom — same messages, same caller lane):** two refuse legs join the
spec's own dc leg — `{ reason: 'saveType', message: 'Reflexive Antennae: no authored saving
throw on the row — nothing rolled, nothing spent.' }` + `{ reason: 'dcSuccess', … 'no authored
save-success treatment on the row — nothing rolled, nothing spent.' }` — and the spec return
rides the authored values verbatim (`saveType: auto.saveType`, `dcSuccess: auto.dcSuccess` — no
tails). The caller's refuse lane (MCH :3113-3117 — console.error `[MA-1407] … refused (reason)`
+ `reflexive_antennae_refused` log row + zero spend; the latch/spend sit AFTER the spec read) is
unchanged — the new legs join it automatically, exactly as #1152[b]'s HR legs did.
`corrosion: auto.saveEffect || null` UNTOUCHED (honest absence — null, never a fabricated
value; see §8 for the dead-field observation).

**Pins ADDED (strongest-form):** ma1407 disk-lock it — `saveType: undefined` →
`{ reason: 'saveType' }` + `dcSuccess: undefined` → `{ reason: 'dcSuccess' }` (spread copies of
RA_ACTION's authored automation), mutant note (restore either tail → the spec fabricates
DEX/none → the reason assertions redden). The healthy read (:90-94 — saveDc 11 / 'DEX' /
'none') byte-identical; the disk-lock (:80) + gate table + resolve-e2e legs untouched.

## 6. Pins — the full accounting (flip / add / byte-identity)

**FLIPS: 1** — damage-regression "falls back to 12d6 when automation omits damage" → the
corrupt-row refusal pin (§3.3; the tail it blessed is retired; mutant note records the revert
signature). Zero deleted-to-pass: the flip's assertions are strictly stronger (zero-write census
+ refusal row + loud console.error vs. the old two happy-path calls).

**ADDED: 5 strongest-form pins** — S92 log it.each ×2 faces ([] + [null]) + S92 popup ×1 +
S89 saveType refusal + S89 dcSuccess refusal. Plus the S84a flip counts as its face's pin.

**Byte-identity controls (healthy lanes run UNCHANGED — all green):**
- S92: the typed popup pin (:497) + the typed log pins (:552-553 'Piercing') — the typed claim
  is byte-identical, so both pass unedited; the full beguiling family (both test files).
- S84a: #1145's landed pins — the 5e-twin migration pin (`damage:'10d6'` + `damage toBeNull`)
  + the 2024 12d6 prose/payload/roll pins + the whole prismaticSpray SEXTET family (all seven
  test files; every other fixture authors `damage: '12d6'`).
- S84b: the imprisonment family (three test files) — UNTOUCHED, run as controls (no code edit).
- S89: the ma1407 disk-lock + gate + resolve-e2e legs + #1152[b]'s hellish-rebuke pins + the
  MCH full co-located family (the MCH file control #1152 ran).

## 7. RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| # | Run | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Changed-face families + #1152[b] control: beguilingDefensesHandler.test + .save-results.test + prismaticSprayHandler ×7 (damage-regression/handle/helpers/rays/save-results/summaries/cast-immunity) + ma1407-reflexive-antennae + hellish-rebuke | 11 | 159 | 0 |
| 2 | S84b controls (UNTOUCHED) + canary: imprisonmentHandler ×3 + earlyReturns-generic | 4 | 39 | 0 |
| 3 | MCH full co-located family (the MCH file control — includes ma1407 + hellish-rebuke + the #1142 grapple/mind-corrosion pins) | 70 | 386 | 0 |
| 4 | Beguiling builder/collector consumers: automationInfoBuilder/reaction + automationCollector.types + friendsService | 3 | 102 | 0 |
| | **TOTAL** | **88** | **686** | **0** |

Note: the MCH family's 386 matches #1152's run-5 count EXACTLY — the +2 S89 pins are
expectations inside the EXISTING disk-lock `it` (the file's trim discipline: 6 tests, no new
blocks), and the S92 +3 tests / S84a flip-neutral live in runs 1's families.

**Lint:** `npm run lint` (full, --max-warnings 0) — **CLEAN (zero warnings)**. No foreign
transients observed (#1156/#1157's in-flight lanes produced nothing in the warning set).

## 8. Follow-ons triaged per the Defect Class Charter + the owner short-list

| Discovery | Triage |
|---|---|
| **S84b imprisonment `\|\| 'Slumber'`** — pinned-intentional (§4): dedicated pin with the "(display-only; no per-type behavior)" design note + inertness verified + the read-side twin ConditionEffectBadges.jsx:619 `te.prisonType \|\| 'Slumber'` (out of fence) + #1145 reported-not-flipped + the S50 display-metadata discipline. A coherent fix spans the write-side pin, the read-side tooltip lane, and (possibly) the 5e-row automation gap → family/semantics question. | **OWNER SHORT-LIST — STOPPED this pass (report, don't flip)** |
| beguilingDefensesHandler `auto.saveType \|\| 'WIS'` (:339/:419) — census: BOTH disk rows (classes.json + 2024/classes.json Beguiling Defenses) author `saveType: 'WIS'` → corrupt-only; BUT the test fixture `makeAction` does NOT author saveType and rides the tail (:431/:492 expect 'WIS' from it) → the S49-style no-legacy fixture migration is owed with the guard, and the guard placement is entry-level (before the uses-increment write). NOT an S92 named face (S92 = the 'unknown' claim). | **Class A auto-dispatch (queued)** |
| beguilingDefensesHandler:155 — buildBeguilingSaveHandler's failure log row stamps `saveType: 'WIS'` hardcoded while the actual saveType flows from the row (the description interpolates the real value at :158). Healthy rows: identical (both WIS). Corrupt row: the row claims WIS while the prompt used the authored type — a Class D row-stamp divergence. | **Class D census candidate (queued, low)** |
| 5e Imprisonment row carries NO automation block (verified: no 'automation' key; the handler is 2024-reachable only) — the S16 Death Ward shape candidate (a 5e cast could consume a slot with zero effect — cast-lane reachability NOT verified this pass). spells.json FENCED (#1145 uncommitted). | **Class B data-authoring candidate (queued — post-#1145; verify cast-lane reachability first)** |
| reflexiveAntennaeSpec `corrosion: auto.saveEffect \|\| null` — the spec field is constructed but has ZERO consumers (the resolver's corrosion log row is hardcoded advisory text; grep-verified production + tests). `|| null` is honest absence, not fabrication — but the dead field wants its own 100% bar (git history: was it ever consumed?). NOT an S89 named face; untouched. | **Class E candidate (queued — own bar)** |
| beguilingDefensesHandler:315 `attackerName \|\| 'Attacker'` — display-only name fallback, PINNED by test (the :452 title "…or falls back to attackerName or 'Attacker'") → pinned-intentional, excluded. | **Informational — no dispatch** |

## 9. Bottom line

- **Faces landed: 3/4 + 1 STOPPED for the owner.** [S92] the fabricated 'unknown' activation
  claim retired to the #1152[a]/#1142 typeWord honest-absence lineage (#1154's array adaptation)
  — typed faces byte-identical, typeless claims carry no type word and no empty parens, in BOTH
  the log row and the popup (same row class → same claims, Class D). [S84a] the 100%-sure-bar
  trace CONFIRMED the `|| '12d6'` tail production-dead since #1145 (both disk rows author
  auto.damage; the token exists in no other data row; sole importer = HANDLER_MAP) → the tail is
  RETIRED and replaced by a validate-first handle()-ENTRY guard (press-facing corrupt-row shape:
  console.error + refusal row + popup, zero writes) — bare deletion rejected because `undefined`
  would flow into the save prompt + log copy on a GAME-VALUE path. [S89] the census found the
  design-note numerics ARE the row's authored values (sole disk row authors saveType 'DEX' +
  dcSuccess 'none' + saveDc 11 + saveEffect; no pin blesses the tails; the function's own header
  says "never a baked default") → corrupt-only → the #1152[b] refuse legs landed verbatim.
  [S84b] **STOPPED → OWNER SHORT-LIST**: the `|| 'Slumber'` tail is PINNED-INTENTIONAL — a
  dedicated it.each pin carries the "(display-only; no per-type behavior)" design note, inertness
  is verified (no mechanic reads prisonType), the read-side twin (ConditionEffectBadges.jsx:619
  `te.prisonType || 'Slumber'`) is out-of-fence, #1145 reported-not-flipped, and the S50
  display-metadata discipline forbids forcing guards on a display-metadata contract. Report,
  don't flip — per the dispatch's valve.
- **Tails retired: 3 fabrication sites** (beguiling 'unknown' ×2 claim faces · prismaticSpray
  '12d6' · reflexiveAntennaeSpec 'DEX'/'none') — zero fabricated values remain in these claims;
  every typed/healthy face byte-identical end-to-end.
- **Pins: 1 flipped (the S84a fix-site ② blessing pin → the corrupt-row refusal, strongest form,
  mutant-noted) + 5 added (S92 log ×2 typeless faces + S92 popup ×1 + S89 saveType + S89
  dcSuccess) — zero deleted-to-pass.** #1145's landed pins (5e-twin '10d6' migration + 12d6
  prose/payload/roll) + #1152[b]'s hellish-rebuke pins + the #1142 MCH pins ran as byte-identity
  controls — all green.
- **RAW: 4 scoped runs, 88 files / 686 tests / 0 failed · lint clean (zero warnings, zero foreign
  transients) · canary green · no fences crossed · campaign data untouched · zero data edits ·
  git untouched (read-only inspection only).**
- **Follow-ons filed (§8):** the S84b owner short-list entry (with the read-side twin + the 5e
  Imprisonment automation gap) · the beguiling `auto.saveType || 'WIS'` tails (Class A — fixture
  migration owed) · the :155 hardcoded saveType stamp (Class D candidate) · the 5e Imprisonment
  no-automation row (Class B candidate, post-#1145) · the reflexiveAntennaeSpec dead `corrosion`
  field (Class E candidate, own bar) · the 'Attacker' fallback (pinned-intentional, excluded).