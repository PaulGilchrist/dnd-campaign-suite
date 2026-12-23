# fixpass #1257 — S223 Class B data candidate census [#1248 §8.2]

**Queue line:** S223 — Class B data candidate census (test-maintain-bugs.md:89, filed 2026-12-23).
**Faces:** (a) Crown of Madness / Ray of Enfeeblement 2024 `attack_type` vs save descriptions ·
(b) the six 2024 upcast tables vs singular descriptions · (c) the 5e Sleep automation-vs-description contradiction.

**VERDICT: ALL THREE GROUPS BOOK-VERIFIED. 6 markers-only data corrections LANDED
(5 hunks in `public/data/2024/spells.json`, 1 in `public/data/spells.json`) + 2 test-pin
migrations + 1 new negative pin. The census's group-(b) hypothesis was FALSIFIED by the
book: all six upcast tables are book-true — the THREE descriptions missing the book's
upcast sentence were the contradicting face (corrected); the other three rows were
already both-faces-correct (kept-with-evidence). The §8.1 sibling exposure does NOT
narrow (F6).**

Method: verify-first at current bytes (every named row dumped pre-edit — no memory
adjudications). Book-verify-first via web, multi-source per face (5e.tools with PHB
page cites · D&D Beyond · DungeonLib · SRD 5.2/5.2.1 mirrors · yorkbot/dnd-2024-player-
references · rollfortwo edition-diff). Data-consuming census scan (#1129/#1135 discipline)
mapped EVERY reader of `attack_type` / `upcast_at_slot_level` / `dc` / `automation` for
the named rows BEFORE editing. Markers-only exact-string edits (unique anchors
count-verified = 1 pre-edit). JSON-validity re-proved post-edit. Git read-only.

## 0. Cold-disk discipline

| probe | when | result |
|---|---|---|
| `curl --max-time 2 :80` | session start | **000 (DOWN)** |
| `curl --max-time 2 :80` | immediately pre-edit | **000 (DOWN)** |
| `curl --max-time 2 :80` | post-edit | **000 (DOWN)** |

All data edits executed on cold disk. Server never came up during the pass.

## 1. Group (a) — CoM / RoE 2024 `attack_type` bytes

### Face adjudication (which face contradicts the book)

**Crown of Madness (2024)** — BOOK: PHB'24 p.259 (5e.tools) + DungeonLib + 5e-spellbook.app
+ yorkbot GitHub (4 sources, verbatim identical): "One creature that you can see within
range must succeed on a **Wisdom saving throw** or have the Charmed condition for the
duration. The creature succeeds automatically if it isn't Humanoid. …" — NO caster attack
roll anywhere in the text; the melee attack is the CHARMED TARGET's compelled action (an
effect on the target, not a caster spell attack). The app row's description IS the book
text. **Verdict: description face CORRECT; `attack_type: "melee"` = data error.**

**Ray of Enfeeblement (2024)** — BOOK: PHB'24 p.311 (5e.tools) + DungeonLib + Chronicle +
OmnisGM SRD 5.2.1 + rollfortwo (edition-diff note, verbatim: "It no longer uses a ranged
spell attack. Now the target makes a Constitution save…"): "The target must make a
**Constitution saving throw**." The 2014 spell WAS a ranged spell attack; 2024 changed it
to a save. The app row's description IS the book text (house-style capitalization only:
"d20 tests" vs print "D20 Tests" — same words, non-substantive, kept). **Verdict:
description face CORRECT; `attack_type: "ranged"` = data error.**

**Ray of Enfeeblement (5e)** — KEPT-WITH-EVIDENCE: `attack_type: "ranged"` is
book-correct for 2014 (2014 SRD 5.1 / PHB'14: "Make a ranged spell attack against the
target. On a hit, the target deals only half damage with weapon attacks that use Strength
until the spell ends." + the optional end-of-target-turn CON save to END the spell — the
app's 5e description carries both faces; the row is internally consistent and book-true).
#1248 §8.2b's note that the app's `rayOfEnfeeblementHandler` models a CON-save stamp in
BOTH rulesets is a CODE-face disagreement (the handler models the 2024 face for 5e) —
data follows the book, code follows data → follow-on F4, NOT a data fix.

### Correction (canonical shape: `null`)

The 2024 file's canonical save-spell shape is explicit `attack_type: null` (347 of 394
rows — e.g. Hold Person; the file's own 2024-shape signature per spells5eSrdAudit.test.js:37-40).
Both bytes corrected `"melee"`/`"ranged"` → `null`.

Consumer alignment (verified pre-edit; zero code edits needed — routing is name-keyed via
the trigger registry, so cast routing is unchanged):
- `CharActions.jsx:66-68` / `CharBonusActions.jsx:367` / `CharReactions.jsx:505` —
  `hasAttackType` attack-chip rendering: the fabricated attack chips disappear (correct —
  these are save spells; the save chip rides `spell.dc`, which stays).
- `MonsterCardHelpers.js:645 isSpellAttackSpell` — no monster row references CoM or RoE
  (verified across all 636 monsters.json rows) → monster lane unaffected.
- `noSavePath.js:110` gate + `damageCalculation.js:32` range-bonus gate — both rows have
  `damage: null`; no behavioral delta.

### New discovery (REPORTED, not fixed — outside the census's named face)

CoM 2024 description: "On your later turns, you must take **the Action** to maintain
control of the target" — the book (5e.tools PHB'24 p.259 + DungeonLib + 5e-spellbook +
yorkbot, all verbatim) says "you must take the **Magic action** to maintain control". A
wording drift inside an otherwise-verbatim description; 2024 rules name "Magic action" as
a distinct action type. Class B auto-dispatch candidate → F2.

## 2. Group (b) — the six 2024 upcast tables vs singular descriptions

**Census hypothesis falsified by the book.** #1248 §8.2c hypothesized the tables "claim
multi-target scaling the row descriptions never mention" and might be "fabricated". At
current bytes + book check: **all six `upcast_at_slot_level` tables are book-true.** The
census read only each description's opening clause — THREE of the six descriptions
already carry the book's "Using a Higher-Level Spell Slot" sentence inline (AF, Tasha's,
Banishment). The remaining THREE (Hold Monster, Charm Person, Charm Monster) are missing
the book's sentence → **the DESCRIPTION is the contradicting (incomplete) face** → the
book-verbatim sentence was appended, matching the in-file house style of the one other
`<p>`-formatted row carrying the sentence (Tasha's):
`<p><strong>Using a Higher-Level Spell Slot.</strong> …</p>`.

### Per-row verdicts + book cites

| Row | Book upcast sentence (sources) | Table (current bytes) | Desc pre-fix | Verdict |
|---|---|---|---|---|
| Animal Friendship | "You can target one additional **Beast** for each spell slot level above 1." — PHB'24 p.239 (D&D Beyond BR-2024 + DungeonLib + rollfortwo + PocketDM) | 1→1 … 9→9 ✓ | sentence PRESENT ✓ | **keep both** |
| Tasha's Hideous Laughter | "…one additional creature … above 1." — PHB'24 p.331 (5e.tools + D&D Beyond + DungeonLib + wikidot) | 1→1 … 9→9 ✓ | sentence PRESENT ✓ | **keep both** — note: first printings carry the known "about 1" typo (D&D Beyond forum erratum); the app has "above 1" = the 5e.tools PHB'24 print + corrected text ✓ |
| Banishment | "…one additional creature … above 4." — PHB'24 p.245 (5e.tools + DungeonLib + yorkbot + Roll20) | 4→1 … 9→6 ✓ | sentence PRESENT ✓ | **keep both** |
| Hold Monster | "…one additional creature … above 5." — PHB'24 p.285 (5e.tools + D&D Beyond + DungeonLib + wikidot + Chronicle + PostRoll) | 5→1 … 9→5 ✓ | sentence MISSING | **append sentence** (table kept) |
| Charm Person | "…one additional creature … above 1." — PHB'24 p.249 (5e.tools + D&D Beyond + wikidot + Chronicle + Roll20) | 1→1 … 9→9 ✓ | sentence MISSING | **append sentence** (table kept) |
| Charm Monster | "…one additional creature … above 4." — PHB'24 p.249 (5e.tools + D&D Beyond + DungeonLib + Roll20 + yorkbot) | 4→1 … 9→6 ✓ | sentence MISSING | **append sentence** (table kept) |

Consumer notes (verified): `spellDamagelessSaveCondition` (MonsterCardHelpers.js:550-560)
regex-scans description text for "must succeed on an? (ability) saving throw or be
([a-z]+)" — the appended sentences add no such clause and no `dc`/`area_of_effect`
changed → monster routing results identical (legendary-uses / ancient-silver / ma1850
suites green post-edit). The upcast selector (`computeIsUpcastable` /
`spellGateHelpers.js:51` / `useSpellUpcastFlow.js`) reads the TABLES only — untouched.

**§8.1 consequence:** the exposure does NOT narrow — the tables stay (book-true), the
in-app upcast selector stays justified for all six. The owner scope call on #1248 §8.1
stands as filed (F6).

## 3. Group (c) — the 5e Sleep row automation-vs-description contradiction

### Book verification

- **2014 PHB p.276** (5e.tools PHB'14 + OmnisGM SRD 5.1 + D&D Beyond + play5e, the last
  explicit: "There's no saving throw."): "This spell sends creatures into a magical
  slumber. Roll 5d8; the total is how many hit points of creatures this spell can
  affect. … Undead and creatures immune to being charmed aren't affected by this spell."
  — HP-pool model, **NO saving throw**, no concentration, 90 feet, 1 minute, +2d8 per
  slot above 1st. The app's 5e description AND `higher_level` are verbatim book.
  **Description face CORRECT.**
- **2024 Sleep** (verified vs SRD 5.2 comparison sources — dnddiceroller edition table +
  the app's own 2024 row): WIS save → Incapacitated → repeat save → Unconscious;
  5-foot-radius sphere within 60 feet; concentration up to 1 minute; non-sleepers
  (elves) + Exhaustion-immune auto-succeed. The app's 2024 row matches on every face and
  was NOT touched (sleepService.test.js:449-454 pins its faces as disk canon).

### Verdict — `automation` + `dc` = 2024 contamination; REMOVED (markers-only)

The 5e row's `automation` block was a **verbatim copy of the 2024 row's block** — the
smoking guns: `range: "60 feet"` (the 5e row's own range field says **90 feet**) and
`duration: "Concentration, up to 1 minute"` (the row's own fields: `1 minute`,
`concentration: false`). It contradicted (i) the 2014 book (no save exists) and (ii) the
row's own fields. The `dc: {dc_type: "WIS"}` field asserted the same phantom save.
Canonical no-save 5e shape: **omit both keys** (Magic Missile precedent; Chromatic Orb
precedent pinned at spells5eSrdAudit.test.js:125 `expect(orb.dc).toBeUndefined()`).
No honest replacement shape exists: the 2014 HP-pool effect is inexpressible in the
save-based automation vocabulary, and inventing one would fabricate data (sleepService
.test.js:20-22 already records "HP-pool RAW … NOT implemented in this service —
grep-clean"). Removed: `dc` + `automation`; every other field untouched (row now:
…classes, subclasses — end).

### Consumer map (verified pre-edit — every reader of the two faces)

1. **`handleSleep` arm gate (modalSpells.js:167):** gates on `fullSpell.dc` — the
   fabricated `dc` was arming the 2024-model WIS-save modal for 5e casts. Post-removal:
   5e Sleep declines the arm; 2024 Sleep (book-true dc) still arms. The gate's
   dc-as-save-proxy becomes honest.
2. **Generic dispatch (index.js:1190 → handleGenericAutomation):** the row's
   `automation.type: 'sleep'` was the hijack bait; post-removal there is no dispatch.
   5e Sleep = bare cast, GM-adjudicated — the only honest state while the HP-pool model
   is unimplemented (F1).
3. **`CharActions.jsx:66-68`:** `isSpellAtk = !spell.dc` + the save chip reads
   `spell.dc` — the fabricated "DC … WIS" chip disappears from the 5e Sleep player card.
4. **Monster advisory log (MonsterCardModal.jsx:2003 `buildMonsterSpellCastLog`):**
   `spell?.dc?.dc_type || action?.save_type` — monsters casting 5e Sleep (Couatl,
   Beholder, Pixie, Jackalwere, Oni, Bard, Death Tyrant, Ladon, Thri-Kreen — verified
   list) now fall back to the monster's OWN save_type per the MA-0012 designed fallback
   ("even when the spell's own spells.json entry carries no structured dc"). ma0524 pin
   migrated (see §3 tests).
5. **`spellDamagelessSaveCondition`:** already null for Sleep via its `area_of_effect`
   gate — unchanged.
6. **`sleepHandler.js`:** the 2024-only handler (docstring :79; WIS hardcoded :53/:130 —
   it never reads saveType from the row) — data removal does NOT change its behavior;
   its ruleset-blindness is the code-face follow-on F1.
7. **No disk-pin test reads the 5e Sleep `dc`/`automation` except the two migrated pins**
   (exhaustive grep: sleepService.test.js reads the 5e DESCRIPTION + 2024 row faces only;
   sleepHandler.test.js + useSpellCastExecutor.modalRouting.test.js are synthetic;
   spells5eSrdAudit tests five other rows; ma0611 pins monster prose + names only;
   legendary-uses/ancient-silver pin Hold Monster `dc`/`status_effects` — untouched).

### Test migrations (in-fence: "any test pinning them")

- **earlyReturns-modal.test.js** — the Sleep producer pin read the **5e** row
  (`diskRow` default) and pinned the modal arm carrying the fabricated face. Migrated to
  `diskRow('Sleep', '2024')` + `makeOpts({ playerStats: playerStats2024 })` (the file's
  own 2024 idiom, :431) — full producer coverage (payload bytes, arm order, fullSpell
  identity) preserved against the book-true row. **ADDED negative pin:** the 5e row (no
  dc, no automation) declines the sleep modal arm — no modal, no `executeHandler`, no
  `handleSavePath` (ran + passed, verbose-confirmed).
- **ma0524-couatl** — Sleep advisory-log pin: `WIS` → `Wisdom` (the monster's own
  save_type fallback), #1257 cite comment added; the test's SLEEP.damage /
  SLEEP.area_of_effect pins (untouched faces) unchanged.

## 4. Exact diffs (markers-only — this pass's hunks ONLY)

### `public/data/2024/spells.json` (5 hunks)

```diff
@@ crown-of-madness row (@@ -3255,7 +3255,7 @@)
-        "attack_type": "melee",
+        "attack_type": null,
@@ ray-of-enfeeblement row (@@ -10795,7 +10794,7 @@)
-        "attack_type": "ranged",
+        "attack_type": null,
@@ hold-monster row description (@@ -7226,7 +7225,7 @@)
-            "<p>Choose a creature … ending the spell on itself on a success.</p>"
+            "<p>Choose a creature … ending the spell on itself on a success.</p><p><strong>Using a Higher-Level Spell Slot.</strong> You can target one additional creature for each spell slot level above 5.</p>"
@@ charm-person row description (@@ -1800,7 +1801,7 @@)
-            "<p>One Humanoid … the target knows it was Charmed by you.</p>"
+            "<p>One Humanoid … the target knows it was Charmed by you.</p><p><strong>Using a Higher-Level Spell Slot.</strong> You can target one additional creature for each spell slot level above 1.</p>"
@@ charm-monster row description (@@ -1755,7 +1756,7 @@)
-            "<p>One creature … the target knows it was Charmed by you.</p>"
+            "<p>One creature … the target knows it was Charmed by you.</p><p><strong>Using a Higher-Level Spell Slot.</strong> You can target one additional creature for each spell slot level above 4.</p>"
```

### `public/data/spells.json` (1 hunk — the 5e Sleep row tail)

```diff
@@ -9484,26 +9482,7 @@ (sleep row)
         "subclasses": [
             "Lore"
-        ],
-        "dc": {
-            "dc_type": "WIS",
-            "dc_success": "none"
-        },
-        "automation": {
-            "type": "sleep",
-            "saveType": "WIS",
-            "saveDc": "spell_save_dc",
-            "range": "60 feet",
-            "duration": "Concentration, up to 1 minute",
-            "effects": {
-                "fail": [
-                    {
-                        "type": "incapacitated",
-                        "condition": "incapacitated"
-                    }
-                ]
-            }
-        }
+        ]
     },
```

### Test files (2 migrations + 1 added pin — full diff in git working tree)

- `src/services/rules/spells/spellCastService/execution/earlyReturns-modal.test.js` —
  Sleep pin 5e→2024 (+ playerStats2024), comment block records the #1257 data fix + book
  cite, negative pin added (5e row declines the arm).
- `src/components/encounter/MonsterCardModal.ma0524-couatl-spellcasting.test.jsx` —
  Sleep log pin `WIS`→`Wisdom` + #1257 cite comment.

### PRE-EXISTING working-tree hunks — NOT this pass (attribution record)

`git diff` also shows data hunks that are NOT #1257's (the program's prior fixpass lanes
landed uncommitted edits; git is read-only here). Attributed, not touched:
- `public/data/2024/spells.json` @@ -837 `+casting_time` on **aura-of-vitality** =
  fixpass **#1187** (its record: "exactly 1 row missing casting_time (aura-of-vitality)").
- forcecage / flesh_to_stone `saveDc:'ability'+saveAbility` → `saveDc:'spell_save_dc'`
  (+ forcecage `saveType:'CHA'`) hunks in BOTH spells.json files = fixpass **#1233**
  (its record's diff table cites spells.json:4551/:4706 + 2024:5895 verbatim) +
  **#1240** face (b) (2024 forcecage saveType addition).
- The remaining saveAbility-removal / protection_from_energy hunks + the
  `classes.json` / `races.json` changes: prior-lane work — the four non-spells files
  carry mtimes **04:19-04:38**, hours BEFORE this session's first edit (~06:05).
This pass's pre-edit baseline test run (190 green) already included those pre-existing
changes — no interference. Orchestrator: attribute per the records above; do not charge
them to #1257.

## 5. JSON-validity proofs (post-edit)

```
JSON VALID: public/data/2024/spells.json
JSON VALID: public/data/spells.json
```
(node `JSON.parse` on both files post-edit; row-level re-dump confirmed: CoM
attack_type null + dc WIS intact · RoE attack_type null + dc CON intact · all six rows'
descriptions carry the upcast sentence + tables intact · 5e Sleep keys end at
`subclasses` with range 90 feet / duration 1 minute / concentration false · 2024 Sleep
UNTOUCHED (dc WIS + automation.type sleep intact).)

## 6. RAW vitest numbers (scoped — never the full suite)

**Pre-edit baseline (12-file scope):**
```
Test Files  12 passed (12)
     Tests  190 passed (190)
  Duration  1.33s
```
**Post-edit scoped batch (17 files — baseline 12 + earlyReturns-noDamage +
noformula-services + noformula-utility + useSpellUpcastFlow.cla050 + MonsterCardModal.spell-attack):**
```
Test Files  17 passed (17)
     Tests  298 passed (298)
  Duration  1.28s
```
**Confirmation batch (4 files — monster consumers of the appended rows + Sleep
ruleset-switch):**
```
Test Files  4 passed (4)
     Tests  58 passed (58)
  Duration  1.94s
```
**Verbose proof the migrated + new pins ran (earlyReturns-modal alone):**
```
Test Files  1 passed (1)
     Tests  8 passed (8)
```
(both Sleep pins visible by name: the migrated 2024 producer pin + "#1257 (S223c): the
5e Sleep row … declines the sleep modal arm" negative pin.)

**ESLint:** `npx eslint` on both edited test files → **clean** (zero warnings).
No timers added (no-timers guard untouched — data + test-only pass). No campaign data
touched (test-campaign not needed; public/data only). Git read-only.

## 7. Follow-ons (report — orchestrator triages at filing per the charter)

- **F1 — `sleepHandler.js` ruleset-blindness (CODE; the 5e Sleep lane's honest end-state
  needs an owner/code decision):** the handler is the 2024 model, WIS-hardcoded (:53/:130;
  docstring :79 "for 2024 ruleset"). Post-#1257 the 5e Sleep cast is a bare
  GM-adjudicated cast (no modal, no dispatch) — honest, but the 2014 HP-pool mechanic
  (5d8 ascending-HP pool, sleepService.test.js:20-22 "NOT implemented … grep-clean") is
  unimplemented in BOTH lanes. Implementing it = feature-scale (owner short-list); an
  explicit loud refusal lane = bounded code dispatch. The 2024 lane is unaffected and
  book-true. Also note owner ruling W12(a) (5e charm clause = service-law) already makes
  `isSleepImmune` rules-aware — the save model is the remaining gap.
- **F2 — CoM 2024 description wording (DATA, Class B auto-dispatch candidate):** "take
  the Action" → book "take the **Magic action**" (PHB'24 p.259; 4 sources, §1). One-word
  markers-only fix; not in the census's named face, so not fixed here.
- **F3 — adjacent fabricated-`dc` rows (REPORT-ONLY census, book-verify needed before
  any fix; Class C family-extension candidates if identical 2024→5e contamination):**
  5e rows carrying `dc` with NO save in their description: **Color Spray (CON)**,
  **Phantasmal Force (INT)**, **Jallarsi's Storm of Radiance (CHA)** — Color Spray is the
  same HP-pool family as Sleep (2014: 6d10 pool, no save — verify before dispatch). 2024
  rows with the same shape: Find the Path (WIS), Giant Insect (WIS), Locate Creature
  (WIS), Locate Object (WIS), Magic Weapon (INT), Message (INT), Rary's Telepathic Bond
  (INT) — some may be legitimate non-save uses of `dc` (unadjudicated semantics — owner
  lane). NOT fixed (outside the census's named rows).
- **F4 — `rayOfEnfeeblementHandler` models a CON-save stamp in BOTH rulesets (CODE):**
  the 2024 face is correct (CON save, PHB'24 p.311); the 5e face is wrong (2014 = ranged
  spell attack → on hit: half damage from Strength weapon attacks + optional end-of-turn
  CON save to END the spell — no resistance save). #1248 §8.2b filed this as a
  "data-lane question"; this census's data-lane answer: **the 5e DATA is book-true**
  (`ranged` kept), so the disagreement is code-side — ruleset-aware handler needed
  (code follows data).
- **F5 — monster-row generic prose DC on no-save spells (monster lane, report-only):**
  monster Sleep casts still log "(spell save DC 15, Wisdom)" — sourced from the MONSTER
  row's own `save_dc`/`save_type` (the stat block's generic spellcasting prose), no
  longer from the spell row. Whether a no-save spell should print a DC at all is a
  monster-row-lane question (outside this pass's fence).
- **F6 — §8.1 sibling exposure does NOT narrow:** the six tables are book-true (§2), the
  upcast selector stays justified, and the #1248 §8.1 owner scope call (upcast-payment
  seam first, then per-lane threading) stands as filed. The census's "if these tables
  are fabricated … the exposure narrows" branch is closed by the book check.
- **F7 — AF/Banishment description format observation (report-only):** both rows embed
  the SRD header text ("Level 1 Enchantment (Bard, Druid, Ranger) Casting Time: …")
  inside `description`, duplicating the row's structured fields — a formatting
  inconsistency vs the `<p>`-style siblings. Redundant, not contradictory; no book
  conflict. Not fixed (markers-only scope).

## 8. Fence audit (files touched — ALL in-fence)

| file | what |
|---|---|
| `public/data/2024/spells.json` | 5 markers-only hunks (a: 2× attack_type→null; b: 3× description append) |
| `public/data/spells.json` | 1 markers-only hunk (c: 5e Sleep dc+automation removal) |
| `src/services/rules/spells/spellCastService/execution/earlyReturns-modal.test.js` | pin migration + negative pin (pins the 5e Sleep row) |
| `src/components/encounter/MonsterCardModal.ma0524-couatl-spellcasting.test.jsx` | pin migration (pins the 5e Sleep row's dc consumption) |
| `.opencode/plans/fixpass-1257-classb-data-candidates.md` | this record |

**IN-FLIGHT LANES UNTOUCHED (verified):** #1254 (d20RollComputation.js,
giantAncestryTraits.js, counterSpellHandler.js, MassSuggestionModal.jsx) and #1256
(damageRollback.js, animalFriendship/dominate lanes) — no edits, no reads past the
consumer-map greps. `public/data/2024/classes.json` — in the fence but needed NO edit
(the census named no classes.json row; the pre-existing working-tree hunk there is
prior-lane work, §4). No other file edited. No commit/checkout/stash (git read-only —
`git diff`/`git log` inspection only).