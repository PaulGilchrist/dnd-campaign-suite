# fixpass #1138 — S79 monster damage-type DATA completeness pass

**Queue line:** `.opencode/plans/test-maintain-bugs.md:89` (S79). Owner ruling verbatim:
"find any monster with a missing damage type, and fix the data to set the damage type that it would
most likely be based on all the possible existing damage types we can pick from"
Operationalized: evidence-grounded inference (row's own prose/save text + SRD entries), per-authored-type
cite, variable-type rows REPORTED not guessed, vocabulary enumerated first, bounded valve.
**S80 fence honored:** the code tails (reactionBonusHandler ~:163, superiorHunterDefenseHandler ~:69) were NOT touched.
**Hard gate honored:** `public/campaigns/**` untouched; only `public/data/monsters.json` edited.

---

## 1. Vocabulary enumeration (Step 1)

**Canonical authored damage-type vocabulary — 13 types** (the types "we can pick from"), from TWO agreeing sources:

| Source | Bytes |
|---|---|
| `src/services/rules/combat/damageUtils.js:5-8` (`DAMAGE_TYPES`) | `Acid, Bludgeoning, Cold, Fire, Force, Lightning, Necrotic, Piercing, Poison, Psychic, Radiant, Slashing, Thunder` |
| `public/data/resistances-immunities.json` | the SAME 13, identical order |

Supporting evidence:
- `damageUtils.js:10-15` `extractDamageTypes` — the app's OWN prose-extraction logic (case-insensitive `\b<type>\b` over the 13) — reused verbatim by this census.
- `applyDamage.js:50-59` `computeDamageAfterResistances` — lowercases BOTH sides (`dt.toLowerCase()` vs `r.toLowerCase()`), so resistance/immunity matching is case-INsensitive.
- `'untyped'` = app-wide DISPLAY token (superiorHunterDefenseHandler family), NOT a pickable authored type — per the dispatch note.
- No 14th type exists anywhere in data or engine (verified by the full-value census of `damage_type_primary`/`damage_type_secondary`/`save_damage_type`/immunities/resistances/vulnerabilities across all 636 monsters).

## 2. Census method (Step 2)

Data surface: `public/data/monsters.json` — 636 monsters, 5 ability lanes (actions/traits/reactions/legendary_actions/lair_actions), ~2,883 object rows (+ 6,723 string-lane characters from 8 malformed string-shaped `lair_actions` lanes — see §6 observations).

**Runtime-relevant faces** (censused through how the engine consumes them, per the dispatch):
1. `damage_dice_primary` ↔ `damage_type_primary` — attack/primary lane (MonsterCardModal handleAttack :842 reads the structured type ONLY — no prose fallback on the attack chip; contextBuilder-sync.js:242/:749 `attack.damageType || attack.damage_type_primary || ''`).
2. `damage_dice_secondary` ↔ `damage_type_secondary` — secondary rider (MonsterCardModal `buildSecondaryDamageTransport` :1546-1561; saveProcessing.js:1751 logs "no authored damage_type_secondary — applying typeless").
3. `save_damage_dice` ↔ `save_damage_type` — save-leg pool (MonsterCardHelpers `parseSaveDamageFields` :973-977, structured-only "never prose").
4. `conditional_damage.damage_type` — charge offers (MonsterCardHelpers :736).
5. `grapple_ongoing_damage.damage_type` — constrict service.
6. `rays[].damage_dice` ↔ `rays[].damage_type` — eye rays (Beholder/Death Tyrant/Spectator/Gazer etc.).
7. `wound_bleed_die` — infernal wound (infernalWoundService).
8. `flat_damage_secondary` — flat riders; type rides `damage_type_secondary` (MonsterCardModal :1558).
9. `automation` blocks with damage keys.
10. Nested `variants[]` / `roar_stages[]` per-entry faces.
11. Prose-only rows (dice/type in description, no structured face) — consumed via the DESIGNED prose lanes: `saveChipPlan` → `extractDamageDiceFromDescription` (MonsterCardModal :1001-1006, :1637) for dice, and `getDamageTypesForAction` (:2786-2798) → `extractDamageTypes(description)` fallback for the TYPE via `savePrimaryDamageType` (:2110-2112) → `resolveSaveLegDamageFields` (:2121-2139).

Census scripts: `/private/var/folders/4x/90vdvm154wv7pk_hw8bjgb_00000gn/T/opencode/fixpass-1138/census.js` + `census2.js` (ephemeral, NOT committed). Raw output: `census-out.txt` in the same folder.

**Raw census result: 100 hits** (84 prose-only + 16 structured-face flags) → triaged below.

## 3. The census table

### CLASS 1 — structured dice face, MISSING type (the owner's core class): 4 rows

| # | Monster / lane / ability | Current | Authored type | Evidence cite |
|---|---|---|---|---|
| 1 | Violet Fungus Necrohulk / actions / **Spore Bomb** | `damage_dice_primary: "8d6"`, no type | **Necrotic** ✅ AUTHORED | Row's own prose: "Failure: 28 (8d6) **Necrotic** damage" (description + save_effect); SRD MM Necrohulk Spore Bomb = necrotic. Owner evidence anchor. |
| 2 | Vrock / actions / **Spores** | `damage_dice_primary: "1d10"`, no type | **Poison** ✅ AUTHORED | Row's own prose: "the target takes 5 (1d10) **Poison** damage at the start of each of its turns"; SRD MM Vrock Spores = poison. Owner evidence anchor. |
| 3 | Vrock / actions / **Stunning Scream** | `damage_dice_primary: "3d6"`, no type | **Thunder** ✅ AUTHORED | Row's own prose: "Failure: 10 (3d6) **Thunder** damage"; SRD MM Vrock Stunning Scream = thunder. |
| 4 | Winged Kobold / actions / **Chromatic Spitfire** | `damage_dice_primary: "1d6 + 3"`, no type | — **REPORT-ONLY** | Prose: "damage of a type chosen by the kobold: Acid, Cold, Fire, Lightning, or Poison" — genuinely VARIABLE (runtime/GM-chosen). Owner's explicit anchor: REPORT, do not guess. Honest treatment options: options face or honest typelessness — owner/orchestrator call. |

All three authored types are in the 13-type vocabulary; each cite is the row's OWN prose (the book text embedded in the row) — zero invention.

### CLASS 2 — prose-only rows (no structured dice face at all): 84 flagged, 80 real → DEFERRED (valve)

Breakdown: **22 prose-only SAVE rows** (save_dc + prose dice; the save chip consumes them via `extractDamageDiceFromDescription`) + **58 non-save rows** (traits/auras/charge extras/reactions; GM-adjudication prose).

**4 false positives removed** (dice belong to a damage-roll PENALTY, not damage dealt): Adult Gold Dragon / Ancient Gold Dragon / Gold Dragon Wyrmling / Young Gold Dragon — **Weakening Breath** ("subtracts 3 (1d6) from its damage rolls" — no damage type exists to author; the 2024 SRD Weakening Breath deals no damage).

**Why deferred (valve decision, §4):** the app's DESIGNED prose lanes already resolve these rows' types honestly from the row's own book text at consumption time — `getDamageTypesForAction` falls back to `extractDamageTypes(description)` (the app's own case-insensitive prose extractor over the canonical 13) when no structured type exists, and `savePrimaryDamageType` feeds that into the save leg's `autoDamageDamageType`. Spot-verified prose-extraction results for the 22 save rows: Djinni Create Whirlwind→Thunder, Solar Radiant Teleport→Radiant, Spectator Confusion/Fear Ray→Psychic, Spectator Wounding Ray→Necrotic, Sphinx of Lore Mind-Rending Roar→Psychic, Sphinx of Secrets Curse of the Riddle→Psychic, Sphinx of Valor Third Roar→Thunder, Tree Blight Grasping Root→Bludgeoning, Ultroloth Hypnotic Gaze→Psychic, White Dragon Wyrmling Cold Breath→Cold, Wight Life Drain→Necrotic, Winter Wolf Cold Breath→Cold, Yeti Chilling Gaze→Cold, Young Black Dragon Acid Breath→Acid, Young Blue Dragon Lightning Breath→Lightning, Young Brass Dragon Fire Breath→Fire, Yuan-ti Malison (Type 3) Constrict→Bludgeoning (the 4 Weakening Breath rows→[] correctly, they deal no damage).

**Why authoring here would NOT be the right fix:** (a) for save rows, authoring `save_damage_type` WITHOUT `save_damage_dice` creates a dangling face (`parseSaveDamageFields` requires the dice; type-only reads null → prose lane still governs) — authoring BOTH = dice authoring, beyond the owner's "set the damage type" scope; (b) for trait rows (auras, Death Burst, Charge extras, Incorporeal Movement), no consumer reads `damage_type_primary` without a dice face — the display/resistance-notice lane already derives the type from prose (same evidence, same result); (c) the class exceeds the bounded valve (80 > 40) regardless.

**Full prose-only save-row list (22, for orchestrator staging visibility):** Adult Gold Dragon/Weakening Breath*, Ancient Gold Dragon/Weakening Breath*, Djinni/Create Whirlwind, Gold Dragon Wyrmling/Weakening Breath*, Solar/Radiant Teleport, Spectator/Confusion Ray, Spectator/Fear Ray, Spectator/Wounding Ray, Sphinx of Lore/Mind-Rending Roar, Sphinx of Secrets/Curse of the Riddle, Sphinx of Valor/Third Roar, Tree Blight/Grasping Root, Ultroloth/Hypnotic Gaze, White Dragon Wyrmling/Cold Breath, Wight/Life Drain, Winter Wolf/Cold Breath, Yeti/Chilling Gaze, Young Black Dragon/Acid Breath, Young Blue Dragon/Lightning Breath, Young Brass Dragon/Fire Breath, Young Gold Dragon/Weakening Breath*, Yuan-ti Malison (Type 3)/Constrict (* = false positive, no damage).

**Non-save prose-only rows (58):** Aarakocra/Dive Attack · Aberrant Spirit (Mind Flayer)/Whispering Aura · Aboleth/Mucus Cloud · Animal Lord/Lordly Presence · Azer/Heated Body · Azer/Heated Weapons · Azer Pyromancer/Fire Aura · Azer Sentinel/Fire Aura · Balor/Death Throes · Balor/Fire Aura · Banshee/Incorporeal Movement · Barbed Devil/Barbed Hide · Behemoth/Unstoppable Charge · Black Pudding/Corrosive Form · Brazen Gorgon/Flame Aura · Bugbear/Surprise Attack · Bugbear Chief/Surprise Attack · Centaur/Charge · Construct Spirit (Metal)/Heated Body · Cthulhu/Insane Geometry · Dracolich/Soul Gem · Draconic Spirit/Breath Weapon · Elk/Charge · Empyrean Iota/Incorporeal Movement · Fenrir/Iceborn Fangs · Nidhogg/Rot Wing · Fiendish Spirit (Demon)/Death Throes · Fire Elemental/Fire Aura · Fire Elemental/Fire Form · Fire Elemental/Water Susceptibility · Flaming Skeleton/Death Burst · Galib Duhr/Rolling Charge · Gas Spore/Death Burst · Gas Spore Fungus/Death Burst · Gelatinous Cube/Ooze Cube · Ghost/Incorporeal Movement · Giant Sea Horse/Charge · Hobgoblin/Martial Advantage · Ice Mephit/Death Burst · Lizard King/Queen/Skewer · Magma Mephit/Death Burst · Magmin/Death Burst · Minotaur/Charge · Orc Eye of Gruumsh/Gruumsh's Fury · Orc War Chief/Gruumsh's Fury · Poltergeist/Incorporeal Movement · Remorhaz/Heat Aura · Rug of Smothering/Smother · Sahuagin Baron/Fiendish Blood · Salamander/Fire Aura · Salamander Fire Snake/Fire Aura · Salamander Inferno Master/Fire Aura · Shadow Demon/Incorporeal Movement · Specter/Incorporeal Movement · Steam Mephit/Death Burst · Sun Wukong/Pluck a Hair (1/Day) · Thunderbird/Wings of Thunder · Typhon/Earthshaker · Undead Spirit (Ghostly)/Incorporeal Passage · Will-o'-Wisp/Incorporeal Movement · Wisp/Incorporeal Movement · Wraith/Incorporeal Movement.

### CLASS 3 — present-but-non-canonical / variable values: REPORT-ONLY (6 rows + 1)

| Monster / ability | Value | Why REPORT |
|---|---|---|
| Winged Kobold / Chromatic Spitfire | (missing — Class 1 #4) | variable, 5-type chooser |
| Half-Dragon / Claw (secondary) | `Acid/Cold/Fire/Lightning/Poison (GM-chosen)` | variable — Draconic Origin trait, GM-chosen; already honestly labeled |
| Half-Dragon / Dragon's Breath (primary) | `Acid/Cold/Fire/Lightning/Poison (GM-chosen)` | variable — same |
| Empyrean / Divine Ray | `Necrotic or Radiant` | variable — "empyrean's choice" |
| Empyrean Iota / Otherworldly Strike | `Necrotic or Radiant` | variable — "empyrean's choice" |
| Bestial Spirit (Land) / Beast's Strike | `bludgeoning/piercing/slashing` | composite multi-type value (not a single canonical type) |
| Bestial Spirit (Water) / Beast's Strike | `bludgeoning/piercing` | composite multi-type value |
| Celestial Spirit (Defender) / Healing Touch | `healing` | NOT a damage type — a heal (automation `effect: "heal"`); "healing" is outside the 13-type vocabulary |

Per the owner's ruling, variable-type rows are reported for honest treatment (options face or honest typelessness), NOT guessed. The composite/healing rows are present-typed anomalies, not missing types — reported, not edited.

### False-positive flags resolved during triage (no edit needed)

- 8 `automation` flags: 5 already author `damageType`/`damageType`+`self_damage_type` (Azer Pyromancer Hellish Rebuke=Fire, Fiend Cultist Hellish Rebuke=Fire, Psychic Gray Ooze Mind Corrosion=Psychic, Spectator Spell Reflection=Force, Drow Priestess Summon Demon `self_damage_type: "psychic"`); 3 are TRIGGER lists not damage-dealt faces (Black Pudding/Ochre Jelly Split `damageTypes: ["Lightning","Slashing"]` = the split trigger; Elemental Cultist Elemental Absorption `damageTypes: [5 elemental]` = the absorption trigger).
- Bearded Devil/Infernal Glaive `wound_bleed_die: "1d10"` — the infernal wound's typelessness is a **PINNED INTENTIONAL CONTRACT**: `infernalWoundService.js:27-28` "Damage is untyped: computeDamageAfterResistances throws on empty damageTypes, so the tick lands through the direct HP-write shape grapple_damage uses"; the book text says "loses 5 (1d10) Hit Points" with NO type. Class A EXCLUSION (pinned intentional) — reported, NOT authored (authoring a type would be pure invention + would contradict the pinned untyped-HP-write lane).
- Cultist/Ritual Sickle `flat_damage_secondary: 1` — already authors `damage_type_secondary: "Necrotic"` (prose: "plus 1 Necrotic damage"). Typed, no edit.
- Satyr Revelmaster/Fey Melody `variants:frightening` + Sphinx of Valor/Roar `roar_stages:3` — nested entries ALREADY carry their own `damage_type`/`damage_type_primary` ("Psychic"/"Thunder"). Typed, no edit.
- Nidhogg/Grave Gale (delegates_to Corpse Wind) — carries its OWN `damage_dice_primary: "4d8"` + `damage_type_primary: "Necrotic"`. Typed, no edit.
- All 34 `zone` rows: 0 untyped-dice. All `conditional_damage` / `grapple_ongoing_damage` / `rays[]` / `save_damage_dice` faces: fully typed. `damage_dice_two_handed`/`damage_dice_ranged` variants: all rows carry the primary type (variant dice share it — book-consistent).

## 4. Valve decision (Step 3)

- **Class 1 = 4 rows (3 authored + 1 REPORT) ≤ 40 → BOUNDED → authored** (Step 4 executed).
- **Class 2 = 80 real rows > 40 → UNBOUNDED → REPORT + defer, zero edits.** Rationale above (§3 Class 2): the engine's designed prose lanes already deliver the honest type from the row's own book text; authoring structured types there is redundant (trait rows) or a half-fix/dice-authoring scope-expansion (save rows). Orchestrator may still rule to stage the 22-row save subset (would require authoring `save_damage_dice` + `save_damage_type` pairs — dice authoring beyond this dispatch's mandate).
- **Class 3 = REPORT-only** per the owner's variable-type ruling.

## 5. Authoring record (Step 4) — COLD-DISK verified, marker-only

**Cold-disk check BEFORE edits:** `lsof -nP -iTCP:80 -sTCP:LISTEN` → exit 1 (no listener); `lsof -nP -iTCP:5173 -sTCP:LISTEN` → exit 1. No server running against the repo. ✓

**JSON validity after edits:** `node -e "JSON.parse(...)"` → **JSON VALID**. ✓

**Exact diff** (`git diff public/data/monsters.json` — 6 insertions, 3 deletions, 3 hunks):

```diff
@@ -69276,7 +69276,8 @@  (Violet Fungus Necrohulk / Spore Bomb)
         "save_effect": "28 (8d6) Necrotic damage, ...",
-        "damage_dice_primary": "8d6"
+        "damage_dice_primary": "8d6",
+        "damage_type_primary": "Necrotic"

@@ -69383,7 +69384,8 @@  (Vrock / Spores)
         "save_effect": "The target has the Poisoned condition ...",
-        "damage_dice_primary": "1d10"
+        "damage_dice_primary": "1d10",
+        "damage_type_primary": "Poison"

@@ -69396,7 +69398,8 @@  (Vrock / Stunning Scream)
         "save_effect": "10 (3d6) Thunder damage, ...",
-        "damage_dice_primary": "3d6"
+        "damage_dice_primary": "3d6",
+        "damage_type_primary": "Thunder"
```

Placement: `damage_type_primary` immediately after `damage_dice_primary` — the dominant file shape (e.g. Zmey breath `"damage_dice_primary": "11d8", "damage_type_primary": "Fire"`). Byte-order pins unaffected (the vrock dc_success/save_type adjacency pins hold — verified by the scoped run).

**Census re-run after authoring:** 100 → 97 hits (exactly the 3 authored rows resolved; remaining structured flags are the REPORT-only Chromatic Spitfire + the documented false positives).

## 6. Data-consuming pin scan (Step 5) + RAW numbers

**Scan:** `grep -rln "monsters.json" src --include="*.test.*"` → ~470 files reference monsters.json, but the pins that consume the THREE edited rows are exactly the live-disk Vrock/Necrohulk consumers:

| Test file | Pin status | Action |
|---|---|---|
| `src/services/rules/combat/vrock-spores-dc-success.test.js` | **ABSENCE PIN** :44/:61 `expect(...damage_type_primary).toBeUndefined()` + :23-25 "#1083 disk truth: type is prose-only here" comment | **MIGRATED strongest-form**: flipped to `toBe('Poison')` / `toBe('Thunder')` with S79/#1138 provenance comments; header comment updated (the #1083 byte-check documented the disk truth AT THE TIME; the owner's S79 ruling supersedes it for these rows — not a re-adjudication, the ruling explicitly names the Vrock spores as authoring targets) |
| `src/hooks/combat/saveProcessing.ma1673-vrock-spores.test.js` | stale comment :93-95 "the row ships no damage_type_primary byte" (test itself hardcodes `autoDamageDamageType: 'Poison'` — no pin shift) | comment updated to the new disk truth |
| `src/services/encounters/monsterAbilityUses.vrock-stunning-scream.test.js` | uses-fields pins only — no damage_type pin | none needed |
| `src/components/char-sheet/modals/shared/SaveAttackAoeModal.ma1673-vrock-spores.test.jsx` | live-disk rows; no damage_type_primary absence pin | none needed |
| Necrohulk / Spore Bomb | **zero test files reference them** | none needed |
| `earlyReturns-generic.test.js` | classes.json consumer (S51 lineage) — NO monsters.json consumption (grep-verified) | not affected |
| `MonsterCardModal.spell-attack-missing-damage-type.test.jsx` | spells.json spell-attack lane (#1094 S18) — different lane | not affected |

**RAW vitest numbers (scoped runs only — full suite NOT run per fence):**
- Scoped run 1 (4 files: vrock-spores-dc-success + saveProcessing.ma1673 + monsterAbilityUses.vrock-stunning-scream + SaveAttackAoeModal.ma1673): **4 passed (4) / Tests 10 passed (10)** · clean.
- Scoped run 2 (dc-success-half-leak-family.test.js — family sanity): **1 passed (1) / Tests 9 passed (9)** · clean.
- `npm run lint` (full, --max-warnings 0): **clean** (zero warnings).
- JSON validity: **VALID**.
- `git diff --stat`: `public/data/monsters.json | 9 ++++++---` (1 file changed, 6 insertions, 3 deletions) + the 2 test-file comment/pin migrations.

## 7. Observations (cross-file / out-of-scope, reported not fixed)

1. **Case drift (~118 rows):** lowercase type values in `damage_type_primary`/`damage_type_secondary` (e.g. 'slashing', 'piercing', 'bludgeoning', 'fire', 'poison', 'force', 'radiant', 'lightning', 'necrotic') across Aarakocra→Yuan-Ti Pureblood. **Mechanically inert:** `computeDamageAfterResistances`/`getResistanceNotice`/`extractDamageTypes` all lowercase both sides — resistance/immunity matching is case-insensitive. Display-only inconsistency (a log chip could show 'slashing' vs 'Slashing'). Class B candidate (book-text normalization) IF the owner wants canonical capitalization — NOT authored here (out of S79 scope: these are PRESENT types, not missing; a 118-row normalization would itself need a valve ruling).
2. **8 string-shaped `lair_actions` lanes:** Arch-hag, Dracolich, Shadow Dragon, Sphinx of Lore, Sphinx of Valor, Unicorn, Vampire, Vampire Umbral Lord author `lair_actions` as a bare STRING (descriptive prose) instead of an array of rows. Data-shape defect (any consumer doing `m.lair_actions || []` + for..of would iterate characters — the census's own first pass hit this). NOT a damage-type-missing issue (the strings are lair DESCRIPTIONS). Feature-sized restructure (prose → structured rows) → **owner short-list** if the owner wants it fixed.
3. **Prose-shaped immunity/resistance/vulnerability values:** `damage_immunities`/`damage_resistances` carry prose entries ("bludgeoning, piercing, and slashing from nonmagical weapons", "Bludgeoning, Piercing, and Slashing from Nonmagical Attacks", "See Living Shadow" [Shadow Dragon], "slashing from nonmagical attacks") and `damage_vulnerabilities` carries "Piercing damage from weapons wielded by creatures under the effect of a Bless spell". Out of S79 scope (ability damage types, not creature-level fields) — reported.
4. **Code tails observed on monster-damage lanes (NOT touched — S80 fence / charter triage):**
   - `MonsterCardHelpers.js:814` `String(rider.damage_type || 'Bludgeoning').trim() || 'Bludgeoning'` — value-fabricating fallback → **Class A candidate** (auto-dispatch under the no-fallback law; census the rider rows' authorship first — corrupt-only vs load-bearing).
   - `MonsterCardHelpers.js:1701` `auto.damageType || 'Fire'` and `:1754` `auto.damageType || 'Psychic'` — same shape → **Class A candidates**.
   - `roarService.js:91/:107/:164` `damage_type_primary ?? 'Thunder'` — all disk roar rows (Sphinx of Valor Roar + all 3 stages) DO author Thunder → corrupt-only guard candidate → **Class A candidate**.
   - `MonsterCardHelpers.js:373` `String(action.wound_bleed_die || '1d10')` — NOTE: the infernalWoundService grant/tick legs already carry #1057 validate-first guards; :373 is the offer-label seam — verify before guarding.
   These are CODE files — outside this DATA pass's fence; reported for triage, NOT fixed.
5. **`'healing'` as a damage-type value** (Celestial Spirit Defender / Healing Touch): a heal row using the damage-type field. Outside the 13-type vocabulary; the row's automation is `effect: "heal"`. Reported — honest treatment is an orchestrator/owner call (it is not "damage", so no damage type to author).

## 8. Follow-ons triaged per the Defect Class Charter

| Discovery | Triage |
|---|---|
| Winged Kobold Chromatic Spitfire (variable 5-type) | **Owner short-list** — honest-treatment call (options face vs typelessness), per the owner's own variable-type ruling |
| Half-Dragon ×2, Empyrean ×2 (variable/composite values) | **Owner short-list** — same class |
| Bestial Spirit ×2 composite + Celestial Spirit 'healing' | **Owner short-list** — non-canonical value treatment |
| Class 2 prose-only save-row subset (22 rows) staged authoring | **Owner short-list** — would require dice authoring beyond this dispatch's mandate; the prose lane already delivers the honest type |
| Case-drift normalization (~118 rows) | **Owner short-list** (book-text Class B candidate, but 118-row scale needs a valve ruling) |
| 8 string-shaped lair_actions lanes | **Owner short-list** (feature-sized restructure) |
| MonsterCardHelpers :814/:1701/:1754 + roarService :91/:107/:164 fabrication tails | **Class A auto-dispatch** (no-fallback law; census-first per face) — CODE lane, separate dispatch (NOT S80's two named tails; sibling family) |
| Bearded Devil infernal wound typelessness | **CLOSED — pinned intentional contract** (infernalWoundService.js:27-28 + book-silent) — Class A EXCLUSION, reported |
| #1083 absence-pin migration | **DONE in this change** (Step 5, strongest-form flip with evidence) |

## 9. Bottom line

- Census: 636 monsters, ~2,883 ability rows, 11 damage-face shapes censused through the engine's consumers.
- **Authored: 3 rows** (Necrohulk Spore Bomb → Necrotic; Vrock Spores → Poison; Vrock Stunning Scream → Thunder) — each prose-anchored, in-vocabulary, marker-only, JSON-valid, cold-disk verified.
- **REPORT-only: 1 variable structured row** (Winged Kobold) + 6 present-but-non-canonical/variable rows + 80 prose-only rows (engine prose lane already honest) — with the full tables above.
- Pins: 1 absence-pin flipped strongest-form + 1 stale comment; RAW scoped vitest 4 files/10 tests + 1 file/9 tests · clean; lint clean.
- Zero code files touched. Zero campaign data touched. S80 fence honored.
