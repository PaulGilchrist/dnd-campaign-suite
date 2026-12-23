# fixpass #1264 — S229 fabricated-dc/automation family census [#1257 F2+F3+F5] + #1266 follow-on

**Queue line:** S229 — the fabricated-dc/automation family (test-maintain-bugs.md:95). Faces:
(a) Crown of Madness 2024 description "the Action" vs the book's "Magic action" [#1257 F2] ·
(b) the adjacent fabricated-dc rows — 5e Color Spray / Phantasmal Force / Jallarsi + the 7 2024
utility rows [#1257 F3] · (c) monster prose-DC on no-save spells [#1257 F5]. Plus the #1266
[S233] follow-on: (1) Compelled Duel 5e missing-dc · (2) Crown of Madness 5e row absent.

**VERDICT: 11 markers-only data corrections LANDED (8 hunks `public/data/2024/spells.json`,
3 hunks `public/data/spells.json`) + 3 test-file migrations. The F3 fabrication hypothesis was
PARTIALLY FALSIFIED by the book: 5e Phantasmal Force's `dc: INT` is BOOK-TRUE (2014 has an INT
save) — kept-with-evidence, not removed. The 5e Jallarsi row is pinned homebrew — kept. The
seven 2024 utility rows + 5e Color Spray are confirmed fabricated — removed. Compelled Duel 5e
was missing a book-true dc — authored. CoM 5e was absent — authored. All nine F5 monster rows
are book-true (2024-edition statblocks by design) — kept, zero monster-data edits.**

Method: verify-first at current bytes (every named row dumped pre-edit — no memory
adjudications). Book-verify-first via web, multi-source per face (5e.tools with PHB/MM page
cites · D&D Beyond BR-2024 + SRD 5.2.1 PDF · DungeonLib · wikidot PHB verbatim ·
5e-spellbook.app · aidedd · Arcana Labs · dnddiceroller edition tables · Roll20 2024
compendium · archive.org MM full text · loreify · pocketdm · kassoon). Data-consuming census
mapped EVERY reader of `dc` / `automation` / `status_effects` / monster `save_dc` for the named
rows BEFORE editing. Markers-only exact-string edits (unique anchors count-verified = 1
pre-edit). JSON-validity re-proved post-edit. Git read-only. COLD-DISK on every data edit.

## 0. Cold-disk discipline

| probe | when | result |
|---|---|---|
| `curl --max-time 2 :80` | session start | **000 (DOWN)** |
| `curl --max-time 2 :80` | immediately pre-edit | **000 (DOWN)** |
| `curl --max-time 2 :80` | post-edit | **000 (DOWN)** |

All data edits executed on cold disk. Server never came up during the pass.

## 1. Per-face verdict table

### (a) Crown of Madness 2024 — description wording [#1257 F2]

| face | book (sources) | app pre-edit | verdict |
|---|---|---|---|
| maintenance action | "On your later turns, you must take the **Magic action** to maintain control of the target, or the spell ends." — 5e-spellbook.app (2024 Rules section) · Thieves Guild spellid=732 (**PHB 2024 p.259**) · aidedd.org · World Anvil 1483742 · 5point5.fandom (5 sources verbatim) | "you must take **the Action** to maintain control" | **FIXED** — "the Action" → "the Magic action" |

The 2014 text is a different wording ("you must use your action to maintain control over the
target" — 5e-spellbook 2014 section), confirming the 2024 row's "the Action" was neither the
2024 book ("Magic action") nor a faithful 2014 carry. `attack_type` was already corrected to
`null` by #1257 — NOT revisited (per dispatch).

### (b) The adjacent fabricated-dc family [#1257 F3]

| row | file | book faces (sources) | app pre-edit | verdict |
|---|---|---|---|---|
| **Color Spray** | 5e | 2014: **NO save**, 6d10 HP-pool, 1 round, cone 15 — dumbestdnd (RAW PHB p.222) · D&D Beyond ("doesn't allow for a saving throw") · Chance's Spellbook ("Attack/Save: None") · Loreify ("no save") · wikidot/roll20 | desc = 2014 verbatim ✓; **`dc: CON` + `automation: save_only/CON/blinded` = verbatim copy of the 2024 block** | **FIXED** — dc + automation REMOVED (Sleep shape); `status_effects: ["Blinded"]` KEPT (book-true label, inert w/o save lane) |
| **Color Spray** | 2024 | 2024: **CON save**, Instantaneous, blinded until end of next turn — dungeonmister ("simplified to cause all creatures... constitution saving throw or be blinded") · DoctorYurius ("con save... blinded until the end of your next turn") | desc + `dc: CON` + `automation: save_only/CON/blinded` all match | **KEEP** (book-true) |
| **Phantasmal Force** | 5e | 2014: **INT save EXISTS** — wikidot PHB verbatim ("The target must make an Intelligence saving throw. On a failed save... no effect on undead or constructs... 1d6 psychic"); dnddiceroller edition table (Save = Intelligence BOTH editions; 1d6→2d8) | `dc: INT` (no automation) | **KEEP-WITH-EVIDENCE** — dc is BOOK-TRUE; fabrication hypothesis FALSIFIED. (EN World's "no save" claim is an outlier, contradicted by wikidot + dnddiceroller + Chance's + Thieves Guild.) The row's *description* is NOT the 2014 text (omits the save; opening "You create an illusion of an object..." matches neither edition) → description-copy issue, REPORTED as follow-on F-a (NOT a fabricated-dc fix) |
| **Phantasmal Force** | 2024 | 2024: INT save, 2d8, Study action — virtualtabletoptools SRD 2024 · dnddiceroller | desc + `dc: INT` match | **KEEP** (book-true) |
| **Jallarsi's Storm of Radiance** | 5e | HOMEWORK by own admission ("Homebrew spell attested only on the Cultist Hierophant statblock... Charisma... spell save DC 17"); no official book spell exists | `dc: CHA` matches its own description + the Cultist Hierophant statblock (row `cultist-hierophant` exists) | **KEEP-WITH-EVIDENCE** — pinned by ma0536 as "honest homebrew... CHA DC-by-caster, nothing invented"; monster lane casts it as advisory, "never a save leg" (`rollSavingThrow` not called) |
| **Find the Path** | 2024 | **NO save** — 5e.tools PHB'24 p.273 · 5e-spellbook · kassoon (save col "no") | `dc: WIS`, no save in desc | **FIXED** — dc REMOVED |
| **Giant Insect** | 2024 | **NO save** — D&D Beyond ("Attack/Save: None") · DungeonLib · 5e-spellbook · OmnisGM · Arcana Labs · dnd-wiki | `dc: WIS` + `automation: summon_spirit` + upcast table | **FIXED** — dc REMOVED; automation (summon_spirit) + upcast KEPT (book-true) |
| **Locate Creature** | 2024 | **NO save** — DungeonLib · 5e.tools PHB'24 p.292 · 5e-spellbook | `dc: WIS`, no save in desc | **FIXED** — dc REMOVED |
| **Locate Object** | 2024 | **NO save** — 5e.tools PHB'24 p.293 · 5e-spellbook · extradimension | `dc: WIS`, no save in desc | **FIXED** — dc REMOVED |
| **Magic Weapon** | 2024 | **NO save** — D&D Beyond BR-2024 · SRD 5.2.1 p.147 · DungeonLib · 5e-spellbook | `dc: INT` + upcast table | **FIXED** — dc REMOVED; upcast KEPT |
| **Message** | 2024 | **NO save** — D&D Beyond BR-2024 · 5e-spellbook | `dc: INT`, no save in desc | **FIXED** — dc REMOVED |
| **Rary's Telepathic Bond** | 2024 | **NO save** — D&D Beyond BR-2024 · 5e-spellbook · D&D Beyond 2014 ("Attack/Save: None") | `dc: INT`, no save in desc | **FIXED** — dc REMOVED |

**Family closure:** a disk-wide shape scan (rows with `dc` whose description carries no "saving
throw") returned EXACTLY the named set — 5e: {Color Spray, Jallarsi, Phantasmal Force}; 2024:
{Find the Path, Giant Insect, Locate Creature, Locate Object, Magic Weapon, Message, Rary's}.
**No Class-C extension candidates exist beyond the named rows** — the family is closed.

### (c) Monster prose-DC on no-save spells [#1257 F5]

**Precise census:** of the nine rows #1257 F5 names, only **four actually cast the Sleep spell**
(Couatl, Pixie, Oni, Bard); the other five carry their OWN sleep-adjacent mechanics. The
monster data is **2024-edition statblocks by design** (shared monsters.json) — the prose-DC is
book-true statblock boilerplate. **All nine KEEP-WITH-EVIDENCE; zero monster-data edits.**

| row | what its "sleep" is | book DC/ability (sources) | verdict |
|---|---|---|---|
| **Couatl** | Sleep spell (2024: 1/Day Each) | 2024: Wisdom, **DC 15**, "...Scrying, Sleep" — Loreify 2024 · Arcana Labs 2024 · Roll20 D&D 2024 · ChatDnD SRD 5.2.1 pp.277-278. (2014 Couatl = Charisma DC 14, NO Sleep — app row cites MM p.43 = 2024 MM page.) | KEEP (book-true 2024) |
| **Pixie** | Sleep spell (2024: 1/Day Each) | 2024: Charisma, **DC 12**, "...Fly, Sleep" — Roll20 D&D 2024. (2014 Pixie list differs.) | KEEP (book-true 2024) |
| **Oni** | Sleep spell (2024: 1/Day Each) | 2024: Charisma, **DC 13**, "Charm Person (level 2 version), Darkness, Gaseous Form, Sleep" — Loreify 2024 · TableMancer MM2025 p.232. (2014 Oni = Innate Spellcasting w/ Cone of Cold.) | KEEP (book-true 2024) |
| **Bard** (Volo's) | Sleep spell (1st-level slot) | NPC Bard: Charisma, **DC 12**, "charm person, healing word, heroism, sleep, thunderwave" — anyflip Volo's p.211 · dnd-wiki vgtm.211 · DndBot XML · barryserver PDF (app preserves the PDF's OCR hyphenation "at- tacks"/"at wil1" — faithful scrape) | KEEP (book-true) |
| **Beholder** | **Sleep Ray** (own action, NOT the Sleep spell) | MM 2014: **DC 16** WIS — archive.org MM full text · kassoon · dungeonmister; 2024 Roll20 "DC 16" | KEEP; F5 n/a (save is real) |
| **Death Tyrant** | **Sleep Ray** (own action) | MM 2014: **DC 17** WIS — archive.org · blackcitadel · creaturecollege; 2024 5e.tools MM'25 p.95 · Roll20 · aidedd "DC 17" | KEEP; F5 n/a |
| **Jackalwere** | **Sleep Gaze** (own action, both editions) | 5e.tools MM'14 p.193 + MM'25 p.182 · aidedd · kassoon · Roll20: **DC 10** WIS. (5esrd.com "DC 13" is an OUTLIER — contradicted by 4 mirrors; app agrees with the majority.) | KEEP; F5 n/a |
| **Ladon** | Never Sleeps trait + **Sleeping Mist** (CON save) — NOT a Sleep caster | cited source "Legends & Lore" is AD&D 2e; NO 5e Ladon found in any mirror (Greek-myth dragon / 3.5e-PF statblock only) | KEEP; F5 n/a; **provenance UNVERIFIABLE** — recorded (no book anchor → no markers-only correction possible) |
| **Thri-Kreen** | **Sleepless** flavor trait — no DC, no save | MM p.288 flavor; athas.org Dark Sun text verbatim ("don't require sleep... life expectancy being only thirty years") | KEEP; F5 n/a |

**F5 end-state (CODE lane — REPORTED, not edited):** `buildMonsterSpellCastLog`
(MonsterCardModal.jsx:2002-2011) prints `(spell save DC ${action.save_dc}, ${saveAbility})`
UNCONDITIONALLY from the monster's own generic statblock DC, even when the resolved spell has no
save in the active ruleset (5e Sleep). The monster rows are book-true; the print behavior is a
code-lane decision (the log builder could skip `saveNote` when the spell row carries no `dc`).
The monster data cannot encode per-ruleset spell saves — that is the spell row's job (now correct:
5e Sleep no dc post-#1257; 2024 Sleep dc WIS).

### #1266 follow-on (1) — Compelled Duel 5e missing-dc

| face | book (sources) | app pre-edit | verdict |
|---|---|---|---|
| save | 2014: **WIS save** (cast + movement) — wikidot PHB verbatim ("must make a Wisdom saving throw... must make a Wisdom saving throw each time it attempts to move..."); level 1 enchantment, 1 bonus action, 30 ft, V, conc. up to 1 min, Paladin | desc = 2014 verbatim ✓; all other faces book-true ✓; **`dc` ABSENT** | **FIXED** — `dc: {WIS, none}` AUTHORED (matches the 2024 sibling + the file's save-row shape) |

### #1266 follow-on (2) — Crown of Madness 5e row absent

| face | book (sources) | app pre-edit | verdict |
|---|---|---|---|
| row existence | 2014: **EXISTS** — wikidot PHB verbatim (2nd-level enchantment, 1 action, 120 ft, V/S, conc. up to 1 min, Bard/Sorcerer/Warlock/Wizard, WIS save → charmed, target melee attack, repeat save, "use your action" to maintain) | **ABSENT** (5e dataset 343 rows; no 5e class list references it — classes.json grep = 0) | **FIXED** — row AUTHORED (2014 book-true faces), inserted alphabetically between Creation and Crusader's Mantle |

## 2. Exact diffs (markers-only — this pass's hunks ONLY)

### `public/data/2024/spells.json` (8 hunks)

```diff
@@ -3242 CoM description (@)
- "...you must take the Action to maintain control of the target, or the spell ends.</p>"
+ "...you must take the Magic action to maintain control of the target, or the spell ends.</p>"
@@ -5747 Find the Path (dc is last key)
-        "status_effects": [],
-        "dc": { "dc_type": "WIS", "dc_success": "none" }
+        "status_effects": []
@@ -6285 Giant Insect (dc precedes upcast+automation)
-        "dc": { "dc_type": "WIS", "dc_success": "none" },
         "upcast_at_slot_level": { "5": "Uses stat block for level 5", ... },
         "automation": { "type": "summon_spirit", "typeLabel": "Giant Insect", ...
@@ -8339 Locate Creature (dc last; next row locate-object)
-        "status_effects": [],
-        "dc": { "dc_type": "WIS", "dc_success": "none" }
+        "status_effects": []
@@ -8376 Locate Object (dc last; next row longstrider)
-        "status_effects": [],
-        "dc": { "dc_type": "WIS", "dc_success": "none" }
+        "status_effects": []
@@ -9453 Magic Weapon (dc precedes upcast)
-        "dc": { "dc_type": "INT", "dc_success": "none" },
         "upcast_at_slot_level": { "3": "+2 attack/damage bonus", ...
@@ -9530 Message (dc last; next row mordenskains-sword)
-        "status_effects": [],
-        "dc": { "dc_type": "INT", "dc_success": "none" }
+        "status_effects": []
@@ -10873 Rary's Telepathic Bond (dc last; next row ray-of-sickness)
-        "status_effects": [],
-        "dc": { "dc_type": "INT", "dc_success": "none" }
+        "status_effects": []
```

### `public/data/spells.json` (3 hunks)

```diff
@@ -1696 Color Spray (dc + automation REMOVED; status_effects KEPT)
-        "dc": { "dc_type": "CON", "dc_success": "none" },
         "status_effects": [ "Blinded" ],
-        "automation": { "type": "save_only", "saveType": "CON", "saveDc": "spell_save_dc",
-            "effects": { "fail": [ { "type": "blinded", "condition": "blinded" } ] } }
@@ -1815 Compelled Duel (dc AUTHORED after level)
         "level": 1,
+        "dc": { "dc_type": "WIS", "dc_success": "none" },
         "school": "Enchantment",
@@ -2478 Crown of Madness row AUTHORED (between Creation and Crusader's Mantle)
+    {
+        "index": "crown-of-madness",
+        "name": "Crown of Madness",
+        "description": [ "One humanoid of your choice ... use your action to maintain control over the target, or the spell ends. Also, the target can make a Wisdom saving throw at the end of each of its turns. On a success, the spell ends." ],
+        "range": "120 feet", "components": ["V","S"], "ritual": false,
+        "duration": "Concentration, up to 1 minute", "concentration": true,
+        "casting_time": "1 action", "level": 2,
+        "dc": { "dc_type": "WIS", "dc_success": "none" },
+        "status_effects": [ "Charmed" ],
+        "school": "Enchantment",
+        "classes": ["Bard","Sorcerer","Warlock","Wizard"], "subclasses": []
+    },
```

New 5e CoM row format notes: duration "Concentration, up to 1 minute" is book-verbatim and fits
the 5e file's mixed range (21 "Concentration, up to" + 142 "Up to" rows) and the 2024 sibling;
`status_effects: ["Charmed"]` matches the 2024 sibling + is book-true + inert (the cast is
SERVICE-shielded); description = wikidot PHB verbatim, `<br/><br/>`-joined (file convention);
no higher_level/material/area_of_effect/attack_type/damage (book-true omissions, Hold Person
precedent).

### Test files (3 migrations — in-fence "tests pinning them")

- `triggerSpells.test.js` — the 5e `colorSpray5e` effects.fail disk pin (census :44-55 + decline
  loop) migrated to **Entangle 5e** (the 5e row whose book-true effects.fail shape survives);
  #1264 cite comment added. The 2024 `colorSpray2024` pin unchanged.
- `earlyReturns-generic.test.js` — `DECLINED_5E` drops `'Color Spray'` (the row left the
  declined bucket — no automation.type ⇒ counted in neither, the #1143 Stoneskin / #1263 Sleep
  precedent); the `:455 gate decline → save-lane fall-through` pin migrated Color Spray 5e →
  **Entangle 5e**; header list + comments updated.
- `clearExpirationEffects.producer-types.test.js` — provenance comments updated ("Color Spray
  (5e+2024)" → "2024 — the 5e row's fabricated dc+automation removed by #1264"); the synthetic
  drain-side tuple logic unchanged (the 'blinded' registry entry is still needed for 2024).

### PRE-EXISTING working-tree hunks — NOT this pass (attribution record)

`git diff` also shows data hunks that are NOT #1264's (prior fixpass lanes landed uncommitted;
git is read-only here). Attributed per #1257 §4, not touched: `public/data/2024/spells.json`
@@ -837 aura-of-vitality `casting_time` (#1187) · @@ -1755/-1800/-7226 charm-monster /
charm-person / hold-monster description upcast sentences (#1257) · @@ -3255/-10795 CoM / RoE
`attack_type`→null (#1257) · @@ -5715/-5893 flesh_to_stone / forcecage `saveDc`/`saveType`
(#1233/#1240) · @@ -3103/-12601 saveAbility-removal / protection_from_energy (prior lanes).
`public/data/spells.json` @@ -2343 saveAbility removal · @@ -4551/-4705 flesh_to_stone /
forcecage (#1233/#1240) · @@ -9484 5e Sleep dc+automation removal (#1257). This pass's pre-edit
baseline already included those — no interference. Orchestrator: attribute per the records above;
do not charge them to #1264.

## 3. JSON-validity proofs (post-edit)

```
JSON VALID: public/data/2024/spells.json
JSON VALID: public/data/spells.json
```
(node `JSON.parse` on both files post-edit; row-level re-dump confirmed: CoM 2024 desc carries
"Magic action" + dc WIS intact · all seven 2024 utility rows `dc` REMOVED with automation/upcast
intact (Giant Insect summon_spirit + 5 upcast entries; Magic Weapon 2 upcast entries) · 5e Color
Spray keys end `...subclasses, status_effects` (dc + automation gone, Blinded kept) · Compelled
Duel 5e `dc: {WIS, none}` · 5e CoM row present (level 2, Enchantment, dc WIS, classes
Bard/Sorcerer/Warlock/Wizard, duration "Concentration, up to 1 minute", status_effects Charmed,
book-verbatim description). Row counts: 5e 343→**344** (+CoM), 2024 **394** (unchanged — dc keys
only, no rows added/removed).)

## 4. Consumer-lane census (verified — every reader of the corrected faces)

**5e Color Spray (dc + automation removed):**
- `CharActions.jsx:66-79` — `isSpellAtk = !spell.dc` → true; `hasAttackType` false (no
  attack_type) → renders an empty div. The fabricated "DC … CON" save chip DISAPPEARS ✓ honest.
- Save lane `index.js:1025/:1279` (`if (spell.dc || fullSpell.dc)`) → now false →
  `handleNoSavePath` (bare cast) ✓ honest — the 2014 HP-pool is GM-adjudicated (#1257 F1
  end-state, identical to 5e Sleep).
- Generic dispatch `triggerSpells.js:515` — no automation → structural decline ✓ (census: counted
  in neither bucket).
- `saveOnlyHandler` — never armed for 5e Color Spray ✓. `clearExpirationEffects` 'blinded'
  registry entry — still required by the 2024 Color Spray ✓.
- **REPORT (code-face, not edited):** `warMagicSpellHandler.js:513` gates `spell.dc?.dc_type` —
  a dc-less row takes the spell-attack path. Exotic mixed-ruleset combo (2024 War Magic + 5e
  Color Spray); the gate is safe (optional chaining, no crash). Data follows the book; the
  handler's modeling of a no-save HP-pool spell is a code question.

**2024 utility seven (dc removed):** `CharActions` fabricated "DC WIS/INT" chips disappear ✓;
Giant Insect `summon_spirit` automation untouched (dispatch unchanged — useSpellUpcastFlow green);
no modal gates on these rows' dc (modalSpells gates: calm emotions / hypnotic pattern / sleep /
confusion — none of the seven); 6 of 7 have no automation (generic gate structural decline),
Giant Insect dispatches on automation (unaffected by dc); save lane → `handleNoSavePath` (bare
cast — utility spells, nothing to roll) ✓.

**Compelled Duel 5e (dc authored):** `CharActions` save chip "DC … WIS" now renders ✓ correct.
The cast routes to the SERVICE lane (`triggerCompelledDuel` — noformula-utility:282
route:'service'), which ALREADY arms the book WIS save (compelledDuelHandler.test.js pins
"succeeded on WIS save against Compelled Duel") — so the dc authoring aligns the row's data face
+ the chip; it does NOT change cast behavior and does NOT double-arm (the service consumes the
cast). Generic gate: no automation → structural decline (unchanged) ✓.

**CoM 5e (row authored):** routes via the name-keyed SERVICE arm `triggerSpells.js:279-289`
(`handleCrownOfMadness` → `triggerCrownOfMadness`, NO ruleset gate) → the SAME service lane as
the 2024 row ✓. `CharActions` save chip renders (dc WIS) ✓. Full-file censuses consume the new
row (earlyReturns-generic / earlyReturns-noDamage / triggerSpells SERVICE_HANDLED disk-alignment
/ spells5eSrdAudit — all green). **REPORT (code-face, not edited):** `crownOfMadnessHandler`
models the 2024 face; the 2014 "One humanoid of your choice" targeting restriction (vs 2024 "One
creature … succeeds automatically if it isn't Humanoid") is mechanically near-identical
(non-humanoids unaffected either way) — the handler's ruleset-awareness for the 2014 targeting
word is a code observation. The DATA is book-true (the 5e description carries the 2014 text).

**CoM 2024 (description edited):** no test pins the description text (grep: zero "take the
Action" in tests); the phrase is display-only — no functional lane reads it ✓.

## 5. RAW vitest numbers (scoped — never the full suite)

**Scoped batch (11 files — every disk-census/row pin touched by the change set):**
```
Test Files  11 passed (11)
     Tests  178 passed (178)
  Duration  886ms
```
Files: triggerSpells · earlyReturns-generic · earlyReturns-noDamage ·
clearExpirationEffects.producer-types · concentrationBackstopDrainMatrix · compelledDuelHandler ·
compelledDuelService · spellCastService.noformula-utility · spells5eSrdAudit ·
useSpellUpcastFlow · saveOnlyHandler.

**Verification greps (no missed pins):** zero "take the Action" in tests (CoM desc unpinned);
the only `name === 'Color Spray'` disk pin is the valid 2024 one; the 'Telepathic Bond' hits are
the 5e spell (not 2024 Rary's); no test disk-reads the seven utility rows' dc or the 5e
Compelled Duel/Color Spray shapes beyond the migrated pins.

**ESLint:** `npx eslint` on all three edited test files → **clean (exit 0, zero warnings)**.

**No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → **OK (exit 0)** — 53 timer
sites, all benign UI categories (unchanged; this pass adds no timer surface).

No campaign data touched (test-campaign not needed; public/data only). Git read-only
(`git diff`/`git show` inspection only).

## 6. Concurrent-lane observation (orchestrator awareness)

`earlyReturns-generic.test.js` was **concurrently modified by the in-flight #1263 (S228 Sleep
census)** during this pass — #1263 added a census comment block (lines 393-403) and removed
`'Sleep'` from `DECLINED_5E` (#1257's Sleep follow-on). That change is LANDED and DISJOINT from
this pass's Color Spray edit (different list entries, different rows). #1264's edits stacked on
the landed #1263 state at current bytes (verify-first). The dispatch's "disjoint from your data
fence" assertion did not anticipate #1263 touching this shared census file; flagged here so the
orchestrator can confirm lane sequencing. No conflict materialized (178 tests green post-edit).

## 7. Follow-ons (report — orchestrator triages at filing per the charter)

- **F-a — 5e Phantasmal Force description is not the 2014 book text (DATA, Class B candidate):**
  the row's `dc: INT` is book-true (2014 has an INT save — wikidot + dnddiceroller), but its
  description omits the save and opens "You create an illusion of an object, a creature, or some
  other visible phenomenon within range that appears real to the senses..." — matching NEITHER
  edition (2014 opens "You craft an illusion that takes root in the mind of a creature..."). The
  dc-vs-description relationship is INVERTED from the Sleep template (the dc is right; the
  description is the wrong face). NOT fixed here — a wholesale description replacement exceeds
  this pass's markers-only wording discipline and is outside the fabricated-DC named face. Book
  text on file (wikidot PHB verbatim) for a future description-correction dispatch.
- **F-b — Creation row is `level: 5` (DATA, Class B candidate — OUTSIDE the named census):** the
  5e `creation` row carries `"level": 5`; the 2014 book's Creation is a 3rd-level spell (and its
  class list differs). Discovered during the CoM insertion-point scan. NOT fixed (not a named
  row; deserves its own book-verify + dispatch). Recorded per the verify-first discipline.
- **F-c — 2024 Jallarzi vs 5e Jallarsi name/shape divergence (DATA observation):** the two files
  carry homebrew "Storm of Radiance" rows under DIFFERENT spellings and shapes — 5e "Jallarsi's"
  (level 7, CHA, minimal homebrew row, ma0536-pinned) vs 2024 "Jallarzi's" (level 5, CON save,
  2d10+2d10 damage, internally consistent, `dc_success: "half"`). Not in the named census; the
  2024 row is internally consistent (description carries the CON save). Reported, not fixed.
- **F-d — Magic Weapon / Message 2024 class lists omit Artificer (DATA observation, mirror
  conflict):** D&D Beyond BR-2024 + DungeonLib + 5e-spellbook list Artificer for Magic Weapon /
  Message; the app rows omit it. A classes-face question (does the app model Artificer?), not the
  dc census — reported, not fixed.
- **F-e — F5 monster-log DC print (CODE):** `buildMonsterSpellCastLog` prints the monster's
  generic statblock DC for no-save spells in the active ruleset (5e Sleep). See §1(c). Code-lane
  decision; monster data is book-true.
- **F-g — War Magic handler dc-less-row path (CODE):** see §4. Exotic mixed-ruleset combo; gate
  is safe.
- **F-h — crownOfMadnessHandler 2014-targeting ruleset-awareness (CODE):** see §4. Data is
  book-true; handler models the 2024 face.

## 8. Fence audit (files touched — ALL in-fence)

| file | what |
|---|---|
| `public/data/2024/spells.json` | 8 markers-only hunks (a: CoM desc; b: 7× utility dc removal) |
| `public/data/spells.json` | 3 markers-only hunks (b: Color Spray dc+automation removal; #1266-1: Compelled Duel dc author; #1266-2: CoM row author) |
| `src/services/rules/spells/spellCastService/execution/triggerSpells.test.js` | pin migration (Color Spray 5e → Entangle 5e) |
| `src/services/rules/spells/spellCastService/execution/earlyReturns-generic.test.js` | DECLINED_5E + :455 pin migration |
| `src/services/rules/effects/clearExpirationEffects.producer-types.test.js` | provenance comment update |
| `.opencode/plans/fixpass-1264-fabricated-dc-family.md` | this record |

**NO monster-data file edited** (all nine F5 rows book-true — keep-with-evidence). **NO code
file edited** (all code-face findings are REPORTS: F-e, F-g, F-h, the War Magic observation).
**IN-FLIGHT LANES UNTOUCHED:** #1261 (combatSuperiorityUtils + maneuvers.json) and #1263
(sleepHandler/sleepService/rayOfEnfeeblementHandler) — no edits; the only overlap (#1263's
concurrent edit to the shared earlyReturns-generic.test.js census) is observed-and-reported in
§6, not modified by this pass. No commit/checkout/stash (git read-only). Campaign data:
test-campaign only (none needed — public/data only).