# fixpass #1246 — S220: Necrotic Shroud visibility book-verify census (CLOSE-AS-RECORD)

**Executor:** LOCAL subagent (leaf), fixpass #1246. **Date:** 2026-12-23.
**Queue line:** `.opencode/plans/test-maintain-bugs.md` S220 (#1243 follow-on 1 — self-adjudicated from owner-routing: the book answers).
**Predecessor record read at current bytes:** `.opencode/plans/fixpass-1243-charbonusactions-dc-badge.md` (the full census: the 2024 Aasimar traits[7] row, the featuresToIgnore filter at featureCategories.js:176, the picker lane's synthesized DC via celestialRevelationHandler.applyNecroticShroud + CLA-239; follow-on 1 = this line).
**LEAF EXECUTOR:** no subagents, git read-only, scoped vitest only. Fence: featureCategories.js + Aasimar race-lane display files + their test files — ONLY on a standalone-defect verdict; races.json + celestialRevelationHandler.js read-only. In-flight lanes untouched: savePrompt.js + savePrompt.test.js + radianceOfDawnHandler.test.js (#1244), ConditionEffectBadges.jsx + conditionEffects.js (#1245). **Outcome: verdict = INSIDE → ZERO code edits; the only file written is this record.**

---

## VERDICT (headline)

**BOOK SAYS INSIDE → THE CURRENT MODEL IS BOOK-TRUE → CLOSE-AS-RECORD.** In the 2024 PHB — the edition the app's row follows verbatim — "Necrotic Shroud" is NOT a standalone Aasimar trait: it is one of three transformation options under the single level-3 trait **Celestial Revelation**. The 2021 MPMM structure is identical (same umbrella, different option names). The `featuresToIgnore` entries for all three options (Heavenly Wings :165, Inner Radiance :168, Necrotic Shroud :176 — each commented "Included in Celestial Revelation") faithfully mirror the book structure: the picker lane owns the display, the direct rows are engine-side automation carriers (their `attack_rider` entries feed the combat rider lane), and the DC is synthesized + rolled at transform time (CLA-239) with the book face 8+CHA+prof pinned. **No display defect. No fix. No owner material — the book answers, unambiguously, in every source consulted.**

---

## 1. THE BOOK VERIFICATION (every cite, per edition)

### 2024 PHB (the edition the app's row follows)

The 2024 Aasimar's trait list — "As an Aasimar, you have these special traits" — contains exactly FIVE traits: **Celestial Resistance, Darkvision, Healing Hands, Light Bearer, Celestial Revelation (level 3)**. "Necrotic Shroud" is NOT among them. It appears only as a bold sub-entry INSIDE the Celestial Revelation block, introduced by "Here are the transformation options:".

Cites (all consulted 2026-12-23, all in agreement — zero conflicts):

1. **Roll20 Compendium, full text** (`roll20.net/compendium/dnd5e/Races:Aasimar?expansion=32231`) — the complete 2024 trait list verbatim: "Celestial Revelation. When you reach character level 3, you can transform as a Bonus Action using one of the options below (choose the option each time you transform)… Here are the transformation options: **Heavenly Wings.** … **Inner Radiance.** … **Necrotic Shroud.** Your eyes briefly become pools of darkness, and flightless wings sprout from your back temporarily. Creatures other than your allies within 10 feet of you must succeed on a Charisma saving throw (DC 8 plus your Charisma modifier and Proficiency Bonus) or have the Frightened condition until the end of your next turn."
2. **dnd2024.wikidot.com, full text** (`dnd2024.wikidot.com/species:aasimar`) — identical structure and identical option text under Celestial Revelation.
3. **Mana Standard** (`ems.glyphforged.com/catalog/phb-2024-ability-aasimar`, citing "Player's Handbook (2024) · page 186") — "Celestial Revelation. From character level 3… Choose one of these forms each time you transform: Heavenly Wings / Inner Radiance / Necrotic Shroud" — Necrotic Shroud with the DC formula "DC 8 + your Charisma modifier + Proficiency Bonus" as an option INSIDE the trait.
4. **Rlyehwiki 5e24:Aasimar** (`wiki.rlyehable.com`) — cites "Player's Handbook (5e24), ISBN 9780786969821, p. 186" for the Celestial Revelation block containing the three options.
5. **TheGamer** (`thegamer.com/dungeons-dragons-dnd-aasimar-species-guide/`) — explicitly on the 2024 structure: the transformation options "will be explained" under Celestial Revelation; "In the Player's Handbook 2024, this is included instead under the description of Celestial Revelation."
6. **dungeonsanddragonsfan.com** (`dungeonsanddragonsfan.com/new-2024-aasimar-dnd-5e-species/`) — full text: "The transformation options are as follows: Heavenly Wings… Inner Radiance… Necrotic Shroud…" — all three under Celestial Revelation.
7. **D&D Beyond, "The 10 Species in the 2024 Player's Handbook"** (Riley Silverman, `dndbeyond.com/posts/1783`) — "Aasimar getting their Celestial Revelation trait at level 3… An updated boost… is that an Aasimar no longer has to pick which option of this trait you want to take when you unlock it. Instead you choose which option you want to take whenever you activate it."

**Conclusion (2024):** STANDALONE-vs-INSIDE is not ambiguous — every full-text source lists exactly five traits, with Necrotic Shroud as a named OPTION inside Celestial Revelation. The app's races.json traits[4] description ("When you reach character level 3, you can transform as a Bonus Action using one of the options below (choose the option each time you transform)… Here are the transformation options:") reproduces the book's lead-in VERBATIM, and traits[7]'s description reproduces the book's option text verbatim ("Creatures other than your allies within 10 feet of you must succeed on a Charisma saving throw (DC 8 plus your Charisma modifier and Proficiency Bonus)…").

### 2021 MPMM — Monsters of the Multiverse (the immediately-prior edition; same structure)

MPMM dropped the VGtM subraces and put the three subrace abilities under one umbrella trait — identical INSIDE structure:

8. **MPMM full PDF text, Chapter 1 p.7** (mirrored at `endchan.org/.media/.../MONSTERS OF THE MULTIVERSE.pdf`) — "**Celestial Revelation.** When you reach 3rd level, choose one of the revelation options below. Thereafter, you can use a bonus action…: **Necrotic Shroud.** Your eyes briefly become pools of darkness… (DC 8 + your proficiency bonus + your Charisma modifier)… **Radiant Consumption.** … **Radiant Soul.** …" — bold sub-entries under Celestial Revelation.
9. **Mana Standard, MPMM page** (`ems.glyphforged.com/catalog/multiverse-ability-aasimar`, citing "Mordenkainen Presents Monsters of the Multiverse · page 7") — same structure.
10. **Tribality MPMM breakdown** (`tribality.com/2022-02-04/...`) — "Celestial Revelation contains the three special features that had previously belonged to the aasimar subraces."
11. **ScreenRant** (`screenrant.com/dungeons-dragons-multiverse-monsters-playable-race-differences-dnd/`) — "they pick a Celestial Revelation at level 3… The player chooses from Necrotic Shroud (the former Fallen Aasimar ability), Radiant Consumption (the former Scourge Aasimar ability); or Radiant Soul (the former Protector Aasimar ability)."
12. **Altoholism race-reprint review** (`altoholism.blogspot.com/2022/02/...`) — "Necrotic Shroud, Radiant Consumption, and Radiant Soul are now all under the umbrella of 'Celestial Revelation.'"
13. **The Suburban Ranger MPMM comparison** (`thesuburbanranger.com/2022-07-16/...`) — "MPMM recategorizes the subraces as 'revelations'."

### VGtM 2016 (the only edition where Necrotic Shroud was standalone — and the app does NOT model it)

In Volo's Guide to Monsters (2016), the Aasimar had subraces (Protector / Fallen / Scourge) and the Fallen Aasimar carried "Necrotic Shroud" as a subrace trait. This is the ONLY book structure in which Necrotic Shroud is standalone. **The app has no VGtM-era Aasimar data at all** — see the census §5: `public/data/races.json` (the 5e/2014 lane) contains NO Aasimar row; Aasimar exists only in `public/data/2024/races.json`, whose text is 2024-PHB-verbatim (the 2024 wording "Creatures other than your allies…" vs MPMM's "…that can see you… become frightened of you" — the app row carries the 2024 wording). **Edition note: the app's row follows the 2024 edition exactly; no older-structure mismatch exists.**

---

## 2. THE APP-MODEL CENSUS (current bytes, content-verified)

### 2.1 The disk row — `public/data/2024/races.json` Aasimar (READ-ONLY here)

Eight trait rows: [0] Celestial Resistance · [1] Darkvision · [2] Healing Hands · [3] Light Bearer · **[4] Celestial Revelation** (automation type `celestial_revelation`, `options: ["Heavenly Wings", "Inner Radiance", "Necrotic Shroud"]`, `chooseOne: true`, `minLevel: 3`, `recharge: "long_rest"`, `casting_time: "1 bonus action"`) · [5] Heavenly Wings · [6] Inner Radiance · **[7] Necrotic Shroud** — array automation: `[0]` `save_attack` (saveType CHA, saveDc 'ability', **saveAbility CHA**, conditionInflicted frightened, shape emanation_10_ft, range 10_ft, duration until_end_of_next_turn, recharge long_rest, ct '1 bonus action'); `[1]` `attack_rider` (proficiency_bonus, Necrotic, trigger 'hit', oncePerTurn, ct 'passive'). Description verbatim 2024-PHB (incl. "DC 8 plus your Charisma modifier and Proficiency Bonus").

Working-tree note: `2024/races.json` carries a FOREIGN in-flight modification (4-line diff: the #1238 saveAbility authoring — `+ "saveAbility": "CHA"` on the Shroud row, `+ "saveAbility": "CON"` on Dragonborn Breath Weapon). The Aasimar STRUCTURE (traits[4] options + traits[5-7] rows) is untouched by that diff; this census read the CURRENT working-tree bytes. Zero edits by this pass.

### 2.2 The filter — `src/services/character/featureCategories.js` (CLEAN at pass start, git-status-verified)

`categories2024.featuresToIgnore` carries ALL THREE options, each with the same comment:
- :165 `"Heavenly Wings", // Included in Celestial Revelation`
- :168 `"Inner Radiance", // Included in Celestial Revelation`
- :176 `"Necrotic Shroud", // Included in Celestial Revelation`

The 5e list (:5-23) contains NO Aasimar names (correct — no 5e Aasimar exists). The filter is a RENDER-TIME name filter consumed by exactly five display components: `CharActions.jsx:163`, `CharBonusActions.jsx:613`, `CharReactions.jsx:1609`, `CharSpecialActions.jsx:162`, `CharCharacterAdvancement.jsx:9`. The categorizer itself never consults it (FLAG-B, pinned in classRules2024.test.js:296-322 + featureCategorizationUtils.test.js:66-67).

### 2.3 The picker lane (the book-true display face)

- **Picker row:** "Celestial Revelation" (traits[4]) is NOT in featuresToIgnore; its ct '1 bonus action' routes it into `playerStats.bonusActions` via CLA-218 (featureCategorizationUtils.js:38-50 — first ACTIONABLE casting time on the multi-automation row) → renders in BonusFeatureList (CharBonusActions.jsx:611-635). The row carries NO save face (`celestial_revelation` automation has no saveDc/saveType) → the landed #1243 badge gate (`save_attack || warping_implosion`) renders nothing — CORRECT: the row is a three-option chooser, only one option has a save, and there is no single DC to show (the choice is made per transformation).
- **Click → modal:** `handle()` (celestialRevelationHandler.js:106-122) gates (level 3 + once-per-Long-Rest uses; W13=A refusal rows; #842 NaN-gate) → `CelestialRevelationModal.jsx` — a choose-one chooser listing all three options (TRANSFORMATION_OPTIONS :7-11) with the extra-damage hint.
- **Confirm → DC:** `confirmCelestialRevelation` (:148-233) stores the option, arms the 10-rounds/until:'combat' expiration (CLA-048 owner-law reversion), toggles the buff, and for Necrotic Shroud calls `applyNecroticShroud` (:124-146) — synthesizing `set_condition {saveType CHA, saveAbility CHA, saveDc 'ability', condition frightened, range 10 ft, duration until_end_of_next_turn}` (CLA-239) → conditionHandler → the save prompt rolls the DC through the SAME `buildSaveDc` lane = **8 + CHA + prof**, the book face. Pinned: `savePrompt.test.js:216-230` ("2024 Aasimar Necrotic Shroud rolls 8 + CHA + prof — the book face, never the CON fallback" — in-flight #1244 lane, read-only cite) + `conditionHandler-necroticShroud.test.js` (CLA-239 regression) + `celestialRevelationHandler.test.js:343` (CLA-239 dispatch pin).
- **The rolled DC surfaces at roll time** through the setCondition save-prompt modal (the modal relays `res.payload` — CelestialRevelationModal.jsx:47-50), and the transformation result popup carries the option copy. The picker row itself honestly carries no DC badge (no save face on a chooser row).

### 2.4 The direct rows are NOT dead data (engine-side carriers)

The traits[5-7] rows' `attack_rider` entries (ct 'passive', trigger 'hit', oncePerTurn) route into `playerStats.automation.passives` via `automationRouter.js:72-78` (`routeAttackRider` — `info.trigger` ⇒ passives), consumed by `buildCelestialRevelationStep` (`attackRollBonuses.js:746-793`) which matches `rider.name === active.name` against the active transformation buff (pinned: attackRollBonuses-cla048-celestial-rider.test.js:204-266 — "pairs the active Necrotic Shroud buff to its rider across a Heavenly Wings decoy"). The direct rows are the engine mirror of the picker options; hiding them from DISPLAY channels is a display-only decision that leaves the combat lane intact.

### 2.5 The 2014 lane has no Aasimar

`public/data/races.json` (5e) contains exactly ten races — Dragonborn, Dwarf, Elf, Genasi, Gnome, Half-Elf, Half-Orc, Halfling, Human, Tiefling (content-grep of every `"name":` row, :4-1139). NO Aasimar row exists in the 2014 data; the 5e featuresToIgnore list has no Aasimar names. Aasimar is a 2024-only race in this app. **No older-structure modeling exists to reconcile.**

---

## 3. VERDICT

**BOOK SAYS INSIDE → CLOSE-AS-RECORD.** The 2024 PHB (and the 2021 MPMM before it) presents Necrotic Shroud as an option INSIDE Celestial Revelation — five-trait list, three transformation options under the level-3 trait. Zero sources conflict; the "standalone" reading exists only in VGtM 2016 subrace data the app does not model. Therefore:

- The `featuresToIgnore` entries (:165/:168/:176) are **book-true display semantics**: the book's own structure says these are options of Celestial Revelation, not standalone traits, and the picker lane owns their display exactly as the book presents them.
- The picker row carrying no DC badge is **book-true**: a three-option chooser has no single DC; the save's DC (8+CHA+prof) is synthesized at transform time (CLA-239) and rolled/displayed by the save-prompt lane, pinned book-face (savePrompt.test.js:216).
- **No display defect → NO FIX.** The fence permitted edits ONLY on a standalone-defect verdict; the verdict is INSIDE, so ZERO code/data files were edited. This pass changed exactly one file: this record.

---

## 4. FIX

**None.** (Verdict = book-true; the fence's edit permission does not attach.)

## 5. PINS

**None added.** No behavior changed, so no new falsifier is owed. The existing strongest-form pins covering this census all ran green unedited (controls below): the CLA-239 dispatch pin (celestialRevelationHandler.test.js:343), the CLA-239 condition regression (conditionHandler-necroticShroud.test.js), the book-face DC pin (savePrompt.test.js:216 — in-flight #1244, untouched), the disk-fidelity featureCategories2024 family (every featuresToIgnore name must resolve to a real 2024 disk row — which anchors "Necrotic Shroud" to traits[7] and would redden on any drift), and the picker modal component tests.

---

## 6. RAW VITEST NUMBERS (scoped controls only — the full suite was NOT run)

Zero files edited → the batch is the CONTROL baseline proving the close-as-record model is green at current bytes:

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Controls: featureCategories2024 + featureCategories5e + classRules2024 (featuresToIgnore family) + celestialRevelationHandler (CLA-239) + conditionHandler-necroticShroud (CLA-239 regression) + CelestialRevelationModal (picker modal) | 6 | **224** | **0** |

Raw tail: `Test Files 6 passed (6) · Tests 224 passed (224) · Duration 780ms`.

- **Lint:** not run — zero files edited (eslint applies to changed files; none).
- **No-timers guard:** not run — zero code changes.
- **Files changed (exactly 1, out-of-fence-by-design — the record itself):** `.opencode/plans/fixpass-1246-necrotic-shroud-visibility.md` (new).
- **Fence honored:** featureCategories.js CLEAN/untouched; races.json READ-ONLY (read-only census; its foreign #1238 working-tree diff untouched); celestialRevelationHandler.js read-only/untouched; #1244 lane (savePrompt.js, savePrompt.test.js, radianceOfDawnHandler.test.js) and #1245 lane (ConditionEffectBadges.jsx, conditionEffects.js) untouched; `public/campaigns/**` never touched; git read-only (status/diff inspection only).

---

## 7. FOLLOW-ONS (triaged at filing per the Defect Class Charter)

1. **[CLOSED by this pass] S220 / #1243 follow-on 1** — the Necrotic Shroud visibility question: book-verified INSIDE Celestial Revelation in both applicable editions; the featuresToIgnore filter is book-true; close-as-record with the full trace above. No owner material (the book answers; sources unanimous); no display defect.
2. **[Observation — report-only, NOT auto-dispatchable; outside this pass's fence] Modal option copy omits the book's DC formula.** `CelestialRevelationModal.jsx:10` paraphrases the Necrotic Shroud option as "Creatures within 10 feet (other than allies) must make a CHA saving throw or be Frightened until the end of your next turn" — dropping the book's "DC 8 plus your Charisma modifier and Proficiency Bonus". This is modal COPY in a component outside the S220 fence (edits were permitted only on a standalone-defect verdict, which did not land). The rolled DC is nonetheless surfaced honestly at transform time via the setCondition save-prompt lane (the real number, book-face pinned). If the owner ever wants the formula visible pre-roll, the bounded fix is a one-line description-string edit in CelestialRevelationModal.jsx:10 — a copy change, not a lane/semantics change. Recorded, not forced.
3. **[Carried — unchanged from #1243] Follow-on 2 (gate-excluded bonus rows WITH DC faces) and follow-on 4 (savePrompt.js CON fallback / S207 batch)** — note the #1244 in-flight state already retires the CON fallback (savePrompt.test.js:203-205 comment: "The CON fallback itself is RETIRED (#1244 — the B5-13 guard landed)"); that line remains owned by #1244/S207, not this pass.

---

## SUMMARY OF OUTCOMES

- **BOOK:** 2024 PHB Aasimar = five traits (Celestial Resistance, Darkvision, Healing Hands, Light Bearer, Celestial Revelation L3); Necrotic Shroud is one of three transformation OPTIONS under Celestial Revelation — 7 unanimous 2024 cites (Roll20/wikidot/Mana-Standard-p186/Rlyehwiki-ISBN/TheGamer/DDFan/Beyond) + 6 MPMM-p7 cites showing the identical umbrella structure. The standalone reading exists only in VGtM 2016 subrace data, which this app does not model (no 5e Aasimar row).
- **CENSUS:** the app's model mirrors the book exactly — picker lane (Celestial Revelation row → modal → CLA-239 synthesized CHA save → buildSaveDc 8+CHA+prof) owns the display; featuresToIgnore hides the three option-mirror rows by design; the direct rows still feed the combat rider lane (routeAttackRider → buildCelestialRevelationStep); the picker row's badge-less face is correct (chooser, no single DC).
- **VERDICT: INSIDE → book-true → CLOSE-AS-RECORD. ZERO code edits** (fence's edit permission attaches only to a standalone-defect verdict).
- **RAW: 1 scoped control run — 6 files / 224 tests / 0 failed · lint N/A (zero edits) · 1 file written (this record) · zero tests deleted-to-pass · in-flight lanes (#1244/#1245) untouched.**
