# fixpass #1243 — S217: CharBonusActions DC-badge completeness (display-honesty family, bonus channel)

**Executor:** LOCAL subagent (leaf), fixpass #1243. **Date:** 2026-12-23.
**Queue line:** `.opencode/plans/test-maintain-bugs.md` S217 (#1238 follow-on 2).
**Predecessor record read at current bytes:** `.opencode/plans/fixpass-1238-races-saveability-migration.md` (step (2)'s landed badge alignment — CharActions.jsx:189 'ability' branch → the SAME buildSaveDc the handler rolls; the :93 badge surface; the strongest-form three-way-decisive pin shape; follow-on 2 — the CharBonusActions :602-603 pool+damage-only observation).
**LEAF EXECUTOR:** no subagents, git read-only, scoped vitest only, campaign data untouched, full suite NOT run. Fence: CharBonusActions.jsx + its test file(s) ONLY; CharActions.jsx read-only pattern SOURCE; in-flight lanes (#1241 conditionEffects.js/charSummaryCalc/openHandTechniqueHandler.js + ma1569/ma1012 tests; #1242 classes.json/savePrompt.js/savePrompt.test.js) untouched — savePrompt.js imported, ZERO edits.

---

## BOUNDEDNESS VERDICT (headline)

**BOUNDED → WIRED IT.** The census found the bonus channel's automation-row badge gap is exactly the queue line's shape: ONE renderer (BonusFeatureList), ONE live disk row gains a badge (2024 Barbarian 14 "Intimidating Presence"), the wiring is the landed CharActions:189/:93 surface mirrored verbatim (same buildSaveDc call, same type gate, same badge text/class) — no new machinery, no cross-lane semantics, no un-adjudicated shapes. The named case (Necrotic Shroud direct row) turned out to be a DIFFERENT gap than the queue line assumed — it is display-FILTERED by design (featuresToIgnore), not a badge-lane miss; that finding is recorded as owner material (follow-on 1), NOT forced inside this fence.

---

## THE BONUS-CHANNEL CENSUS

### Which automation rows render through CharBonusActions?

`BonusFeatureList` (CharBonusActions.jsx, pre-fix :589-607) is the ONLY automation-row renderer: it maps `playerStats.bonusActions` (feature-row summaries — name/description/details/automation — built by `featureCategorizationUtils.categorizeFeatures`, casting-time lane first, CLA-218 first-actionable-CT for multi-automation rows) minus `featuresToIgnore` (render-time name filter, :591). Pre-fix badges: **pool + damage only** (:602-603) — the queue line's exact observation, verified at current bytes.

Other CharBonusActions DC surfaces are DIFFERENT lanes, already display-honest, out of this queue line's scope:
- spell-attack hit cell (:257-260, `save-dc-display`) — spell lane, shows the spell DC + sorcery bonus;
- BonusSpellHitCell (:339) — spell DC lane;
- Apply Poison (:475-478 description text, :948-963 popup) — the Poisoner feat's own inline DEX/INT+prof expression, already shows its DC.

Repo-wide DC-badge-lane census (`automation-badge` grep across components): **CharActions.jsx:93 is the ONLY ` DC {n} {type}` badge lane in the repo** — CharClassFeatures/CharFeatFeatures use the class for status chips (no DC lane). The bonus channel was the last automation-row lane without one.

### Which bonus-channel rows carry a DC face? (full disk scan — public/data/**, ALL 38 files)

Scan: automation blocks with `casting_time` matching /bonus/i AND any of saveDc/saveType/saveAbility. 13 blocks across 10 feature rows — complete list:

| # | Row (disk source) | type | saveDc | saveType | saveAbility | Renders in BonusFeatureList? | Badge after fix? |
|---|---|---|---|---|---|---|---|
| 1 | **2024 Aasimar "Necrotic Shroud"** (2024/races.json traits[7].automation[0] — ARRAY automation [save_attack, attack_rider]) | save_attack | ability | CHA | CHA | **NO — filtered by featuresToIgnore (2024, "Included in Celestial Revelation")** | N/A — row hidden by design; picker lane owns the DC (below) |
| 2 | **2024 Barbarian 14 Path of the Berserker "Intimidating Presence"** (2024/classes.json $[0].majors[0].features[3]) | save_attack | ability | WIS | STR | **YES** (name not in any ignore list) | **YES — ` DC {8+STR+prof} WIS`** — THE live gain |
| 3 | 2024 Bard Glamour "Unbreakable Majesty" | reaction_bonus | spell_save_dc | CHA | — | yes | no — type outside gate |
| 4 | 2024 Druid Circle of the Sea "Wrath of the Sea" | wrath_of_the_sea | ability | CON | WIS | yes | no — type outside gate |
| 5 | 2024 Druid Circle of the Sea "Oceanic Gift" (automation[0]+[1], ARRAY) | oceanic_gift | ability | CON | WIS | yes | no — type outside gate (+ array) |
| 6 | 2024 Paladin Oath of Vengeance "Avenging Angel" | avenging_angel | ability | WIS | — (handler hardcodes CHA — avengingAngelHandler:189) | yes | no — type outside gate |
| 7 | 2024 Warlock Archfey "Steps of the Fey" | steps_of_the_fey | ability | — | CHA | yes | no — type outside gate |
| 8 | 5e Paladin Vengeance lv20 "Avenging Angel" (classes.json $[6].subclasses[2].class_levels[4].features[0]) | avenging_angel | ability | WIS | — | yes (casting-time lane beats the name-based actions list) | no — type outside gate |
| 9 | 2024 Poisoner feat "Apply Poison" | apply_poison | — | CON | — | dedicated poison lane (not BonusFeatureList) | no — no saveDc + type outside gate |
| 10 | 2024 Telekinesis feat "Telekinetic Shove" | telekinetic_shove | ability | STR | INT | feat lane | no — type outside gate |

Supplementary census facts (each verified at current bytes):
- **warping_implosion:** the ONLY disk row (2024/classes.json $[9].majors[0].features[5]) is `casting_time: '1 action'` → ACTIONS channel — zero bonus-channel reach. The mirrored gate branch keeps surface identity with CharActions:93; zero live reach recorded.
- **Name-based bonusActions categories:** 5e list is empty (all commented); 2024 list = ["Nature's Veil"] (natures_veil — NO save face). Nothing added by the name lane.
- **Remaining 24 data files** (ability-scores, actions, alignments, conditions, fighting-styles, magic-items, monsters, maneuvers, backgrounds, etc.): ZERO bonus-CT + save-face rows.
- **No numeric-saveDc bonus rows exist on disk** (the numeric badge path is exercised by the test control only).
- **Array-automation semantics:** a faithful mirror gives array rows NO badge (`auto?.saveDc` is undefined on arrays) — IDENTICAL to CharActions' behavior on array rows. The only array save_attack row in the bonus channel (Necrotic Shroud, #1) is display-filtered anyway → zero live gap; no array resolver added (that would be new machinery — the dispatch forbids inventing badge machinery).

### The named case — Necrotic Shroud, traced end-to-end

- **Direct row** (2024/races.json traits[7], automation ARRAY [save_attack BA /attack_rider passive]): enters `playerStats.bonusActions` via CLA-218 (first actionable CT = '1 bonus action' on automation[0]) — but is **filtered at render** by `featuresToIgnore` (featureCategories.js:176, comment "Included in Celestial Revelation"). It never renders in the bonus channel, pre- or post-fix. Its rolled DC is book-true via #1238's migration (saveAbility CHA → 8+CHA+prof through saveAttackHandler.js:551) — verified at current bytes.
- **Picker lane** (the live face): "Celestial Revelation" feature (type `celestial_revelation`, NO save face) → CelestialRevelationModal → `confirmCelestialRevelation` → `applyNecroticShroud` (celestialRevelationHandler.js:124-146) synthesizes `set_condition {saveType CHA, saveAbility CHA, saveDc ability}` (CLA-239) → conditionHandler rolls it. The picker row itself correctly carries no badge (no save face on the row; the DC belongs to the synthesized save at roll time).
- **Conclusion:** the queue line's "direct row shows no DC" is true — but for a different reason than assumed: the row is hidden by design, not badge-less. The badge-lane fix cannot and does not change that (row visibility is a featuresToIgnore semantics question — follow-on 1, owner material). The family completion lands for every bonus row that DOES render.

---

## THE FIX (landed — mirror of the landed CharActions surface, verbatim alignment)

**CharBonusActions.jsx** (3 hunks, +28 lines, pure additions — existing pool/damage badge lines BYTE-IDENTICAL):
1. **:17** — `import { buildSaveDc } from '../../services/automation/common/savePrompt.js'` — the SAME module CharActions.jsx:34 imports (no new package edge; savePrompt.js imports services only → no cycle; proven safe by the CharActions test family). No-semicolon style matches the immediate neighbors (:14-17 all semicolon-less; the file's style is mixed — matched the surrounding block). NOTE: the first edit attempt failed on an assumed trailing `;` that does not exist on :16-17 — grep/od/node byte-verified the exact shape before landing.
2. **:590-608** — two module-scope helpers, the two decisions CharActions makes per row, mirrored:
   - `bonusRowBadgeSaveDc(auto, playerStats)` — the landed CharActions:189 alignment VERBATIM: `auto?.saveDc === 'ability' ? buildSaveDc(auto, playerStats) : auto?.saveDc` (single source of truth — the badge shows what saveAttackHandler.js:551 rolls; verified at current bytes).
   - `renderBonusSaveDcBadge(auto, badgeSaveDc)` — the landed CharActions:93 gate + text: `(save_attack || warping_implosion) && badgeSaveDc` → `<span className="automation-badge"> DC {badgeSaveDc} {auto.saveType}</span>`.
   Module-scope because the inlined version pushed the BonusFeatureList map callback to ESLint complexity 17 (> 15); the split mirrors CharActions' own renderFeatureActionRow (resolve) + renderAutomationBadges (gate+render) structure — reuse, not invention.
3. **:624-629** — the callback: `const auto = bonusAction.automation` + `const badgeSaveDc = bonusRowBadgeSaveDc(auto, playerStats)` + `{renderBonusSaveDcBadge(auto, badgeSaveDc)}` inserted BEFORE the pool/damage badges (CharActions badge order: save-dc → pool → damage).

**Behavior:** badge == rolled DC for every rendered save_attack/warping_implosion bonus row with a DC face. Numeric saveDc passes through byte-identical; 'spell_save_dc'/other tokens unchanged; pool/damage badges untouched; non-DC rows untouched (diff: +77/-0 across the two files).

**Live effect:** 2024 Barbarian 14 "Intimidating Presence" (the book-true row — description: "Wisdom saving throw (DC 8 plus your Strength modifier and Proficiency Bonus)") now displays ` DC {8+STR+prof} WIS` — the number saveAttackHandler rolls. Plus the generic shape for any future save_attack/warping_implosion bonus row.

---

## PINS ADDED (strongest form — none deleted, none flipped: new lane)

**CharBonusActions.rendering.test.jsx** — new describe `bonus action automation DC badges` (3-case it.each, inside the existing "bonus feature rows rendering" neighborhood, reusing the file's harness: `vi.mocked(hasAutomation).mockReturnValue(true)`, `createStats`, plain render):
1. **Numeric control** — `{ type: 'save_attack', saveDc: 15, saveType: 'CHA', damage: '2d6', damageType: 'Fire' }` → `/DC 15 CHA/` + `/2d6 Fire/` (numeric passthrough byte-identical AND the DC badge coexists with the damage badge).
2. **'ability' alignment — three-way decisive (#1238's banked shape):** `{ type: 'save_attack', saveDc: 'ability', saveAbility: 'CON', saveType: 'CON' }`; stats: CON +4, prof 3, **spell DC parked at 18** → `/DC 15 CON/` (8+4+3). A badge reading spellAbilities.saveDc renders 18 → fails; a 0-modifier fallback renders 11 → fails. Only the single-source-of-truth alignment renders 15.
3. **No-DC control** — `{ type: 'save_attack', saveType: 'CON' }` (type gate PASSES, saveDc absent) → `queryByText(/DC \d/)` null — pins the badgeSaveDc gate leg precisely.

**Mutants (pin strength proven on the REFACTORED shape, reverted, md5-verified byte-identical):**
- **M2** — `bonusRowBadgeSaveDc` reverted to the divergence shape (`playerStats.spellAbilities?.saveDc` instead of `buildSaveDc`) → **1 failed / 23 passed** — the ability pin reddens (badge rendered DC 18, not 15); numeric + no-DC controls stay green (passthrough unchanged).
- **M1** — `renderBonusSaveDcBadge` stubbed to `return null` (badge lane absent) → **2 failed / 22 passed** — both DC pins redden.
- Pre-refactor mutants (inline shape) proved the same before the complexity refactor: M2 1 failed/23, M1 2 failed/22 — both reverted byte-identical.

**Controls (unedited, green):** CharActions.spellDisplay.test.jsx (#1238's badge pins — the pattern SOURCE, read-only) + the full CharBonusActions family (15 files — spell/poison/interactive/edge lanes incl. the existing 'DC 15 CON'/'DC 14 CON' sorcery-bonus pins and the 'DC 0 CON' collapse pin).

---

## VERIFICATION — RAW NUMBERS PER RUN (scoped only; the full suite was NOT run)

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Affected + #1238 control (inline shape): CharBonusActions.rendering + CharActions.spellDisplay | 2 | 32 | **0** |
| M2a | MUTANT (inline) — badge reads spell DC | 1 | 24 | **1** (REDDENS as designed; reverted) |
| M1a | MUTANT (inline) — badge lane removed | 1 | 24 | **2** (REDDENS as designed; reverted) |
| 2 | Full CharBonusActions family (15) + CharActions.spellDisplay control | 16 | 132 | **0** |
| 3 | Post-refactor (helpers): CharBonusActions.rendering + CharActions.spellDisplay | 2 | 32 | **0** |
| M2b | MUTANT (refactored) — bonusRowBadgeSaveDc → spell-DC reader | 1 | 24 | **1** (REDDENS as designed; reverted) |
| M1b | MUTANT (refactored) — renderBonusSaveDcBadge → null | 1 | 24 | **2** (REDDENS as designed; reverted) |
| 4 | FINAL consolidated (post-refactor): full CharBonusActions family (15) + CharActions.spellDisplay control | 16 | 132 | **0** |

- **Lint:** `npx eslint src/components/char-sheet/CharBonusActions.jsx src/components/char-sheet/CharBonusActions.rendering.test.jsx --max-warnings 0` → **CLEAN** (post-refactor). Pre-refactor the inline shape drew ONE complexity warning (map callback 17 > 15) — the helper extraction resolved it; no eslint-disable, no rule touch.
- **No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 sites, all benign — unchanged; the fix adds no timers).
- **Files changed (exactly 2 — all in-fence):**
  - `src/components/char-sheet/CharBonusActions.jsx` (+28: import + 2 helpers + 3 callback lines)
  - `src/components/char-sheet/CharBonusActions.rendering.test.jsx` (+49: the new pin describe)
- **Fence honored:** CharActions.jsx READ-ONLY (it carries a FOREIGN working-tree modification from the #1238/in-flight state — pre-existing at pass start, git-status-verified, untouched); savePrompt.js ZERO edits (imported only); #1241/#1242 in-flight lanes untouched; `public/campaigns/**` never touched; `public/data/**` untouched (code-only lane); git read-only (no commit/checkout/stash); temp mutant/insert scripts removed (ls-verified gone).
- **Working-tree note:** both fence files were CLEAN at pass start (git-status-verified); the other modified files under char-sheet (CharActions.jsx, CharActions.spellDisplay.test.jsx, OpenHandTechniqueModal*, useAttackDamageResolution.feats.test.js) are foreign in-flight changes — untouched.

---

## FOLLOW-ONS (triaged at filing per the Defect Class Charter — REPORT, don't touch)

1. **[Observation → owner material, hard gate 4 — NOT auto-dispatchable] The Necrotic Shroud direct row is display-FILTERED, not badge-less.** 2024 Aasimar traits[7] ("Necrotic Shroud", save_attack, array automation, book-true DC via #1238) is excluded from the bonus channel by `featuresToIgnore` (featureCategories.js:176, "Included in Celestial Revelation") — the picker row (Celestial Revelation) owns the feature's display, and the Necrotic Shroud option's DC is synthesized + rolled inside the modal lane (celestialRevelationHandler.applyNecroticShroud, CLA-239). Surfacing the direct row (or the picker's rolled DC on the Celestial Revelation row) is a featuresToIgnore/display-semantics decision — owner short-list. This pass does NOT change it (the badge lane now honestly shows DC for every save_attack/warping_implosion bonus row that renders; the hidden row stays hidden by design).
2. **[Observation → owner material if the family is extended] Gate-excluded bonus rows WITH DC faces.** wrath_of_the_sea (2024 Druid Circle of the Sea — CON save, handler rolls 8+WIS+prof), oceanic_gift ×2 (array), avenging_angel ×2 (5e lv20 + 2024 — handler hardcodes CHA at avengingAngelHandler:189), steps_of_the_fey (ability/CHA, no saveType), telekinetic_shove (ability/STR/INT), reaction_bonus 'spell_save_dc' — all carry DC faces but render no badge under the landed type gate (save_attack/warping_implosion only). Widening the gate is a display-semantics change beyond this queue line's "mirror the landed pattern" scope — and the ACTIONS channel (CharActions:93) has the identical gate, so parity holds today. Owner short-list if S217's family is to be completed further.
3. **[Observation] warping_implosion zero bonus-channel reach.** The only disk row is '1 action' (actions channel). The mirrored gate branch keeps the two lanes' surfaces byte-identical; recorded so a future census does not read it as a missed row.
4. **[Carried — unchanged from #1238] savePrompt.js:42 CON fallback + :65 saveType default** — the blocked guard (5e Radiance dependency) + the S207 batch. Note the interaction this pass creates: the bonus-channel badge now rides the SAME buildSaveDc, so if a future bonus row lacks saveAbility, the badge shows the SAME number the roll produces (fallback included) — display honesty by construction, and S207's guard/retire would move badge and roll together (no new divergence lane).

---

## SUMMARY OF OUTCOMES

- **CENSUS:** the bonus channel's automation-row badge gap is exactly one renderer (BonusFeatureList) with pool+damage-only badges; 10 disk rows carry bonus-CT save faces; ONE renders AND falls inside the landed gate (Intimidating Presence); the named Necrotic Shroud case is display-filtered by design (picker lane owns its DC) — recorded, not forced.
- **BOUNDEDNESS: BOUNDED → WIRED.** The landed CharActions:189/:93 surface mirrored verbatim (same buildSaveDc, same gate, same text), extracted to two module-scope helpers for the complexity ceiling — reuse, no invented machinery, no array resolver (CharActions parity).
- **LANDED:** badge == rolled DC on the bonus channel (29=A extended); strongest-form three-way-decisive pins added (M1/M2 mutant-proven on both shapes, reverts byte-identical); controls (#1238 badge pins + full CharBonusActions family) green unedited.
- **RAW: 4 scoped runs — final 16 files / 132 tests / 0 failed · 4 mutants red as designed (2 shapes × M1/M2) · lint clean (2 files, --max-warnings 0) · no-timers OK · 2 in-fence files changed (+77/-0) · zero tests deleted-to-pass.**