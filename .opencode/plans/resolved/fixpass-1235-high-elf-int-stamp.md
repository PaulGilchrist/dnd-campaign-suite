# fixpass #1235 — S123: High Elf chosen-cantrip INT stamp — the choice-menu face of the #1140 stamp mechanism

**Date:** 2026-12-23 · **Queue line:** `test-maintain-bugs.md:16` (S123 — item 13 self-adjudicated) · **Fixpass:** #1235
**Executor:** LEAF (no subagents, git read-only, scoped vitest only). **Fence:** `src/services/rules/core/spellCalc.js` + `src/services/rules/core/spellCalc.test.js` ONLY (git-status-verified: the tree's other modifications belong to the in-flight #1232/#1233/#1234 lanes — saveProcessing/spellGates/conditionEffects/2024-spells.json — UNTOUCHED).
**In-flight lanes honored:** #1233 (saveDc/resilient-sphere/CON-fallback + spell data rows) · #1234 (conditionEffects.js) — zero contact.

## 1. The B1 pattern cite (archaeology, current bytes)

The queue line names B1's landed pattern with three faces: **[runtime vocabulary; handler-export source; choice-path persistence]**. The archaeology:

- **The label.** `fixpass-1175-low-quad.md:11` cites the handler-exported `LEGACY_SPELLCASTING_ABILITIES` as **"(fiendishLegacyHandler.js:17, #1124/B1)"** — B1 is the Fiendish Legacy wizard ability-choice lane. The B1 marker is live in the code at four faces: `fiendishLegacyHandler.js:19` ("B1 wizard/validation gate"), `:77` ("B1 wizard seam"), `spellCalc2024.js:200` ("B1 — 2024 PHB Fiendish Legacy"), `useCharacterWizard.js:25` ("B1 — 2024 PHB Fiendish Legacy"). The per-line fixpass record for #1124 was pruned per the owner LEAN directive (test-maintain-bugs.md:86 — "the authoritative per-dispatch records: git + the resolved/ fixpass records"); the code comments + fixpass-1175 are the surviving cites.
- **Face 1 — runtime vocabulary.** B1 carries the ability through runtime state: the chosen ability persists as the `_fiendishLegacyAbility` runtime key, read at calc time (`spellCalc2024.js:217-219`). The 5e race lane's vocabulary carrier is `RACE_SPELLCASTING_ABILITIES` (`spellCalc.js:242-248` — the #1032/#1121 sole-carrier precedent: the authored book-ability table, prose never parsed), resolved by `resolveRaceSpellcastingAbility` (`:257`). **'High Elf': 'Intelligence' was ALREADY authored** — the choice face already resolved it (`:298-300`, `choiceCount > 0`) but never stamped a row with it.
- **Face 2 — handler-export source.** B1's vocabulary is an EXPORTED single source (the handler exports it; the wizard step + modal import it — fixpass-1175/S56 retired the modal's hand-copied duplicate). The 5e choice-menu counterpart is equally single-source today: `readSubraceSpellGrants` (`subraceSpellGrants.js:92` — the exported canonical reader the extraction/validation/calc lanes ALL consume; it already returns `choicePool` — the menu's `from` names). The extension introduces NO new source and NO hand-copied menu.
- **Face 3 — choice-path persistence.** B1 persists the choice at the choice seam and the engine reads + stamps it: the wizard's ability-choice step → `stampFiendishLegacyAbilityRuntime` (validate-first, LOUD refusal, zero writes on a non-book value) → runtime key → `spellCalc2024`'s `stampLegacyAbility` (`:220-224` — find-by-name, stamp, never push) → the CLA-212 remap carry → the cast lane's stamp-first read (`execution/index.js:1143` + `helpers.js:158`). **"No choice yet → no stamp anywhere (honestly absent — never fabricate)"** (`spellCalc2024.js:215-216`). **"NEVER a container-level overwrite"** (`:212-214`).

## 2. Census — the choice-menu path TODAY vs the pattern it should mirror

| Face | Current bytes (verify-first, 2026-12-23) |
|---|---|
| The race row | `public/data/races.json` — Elf > High Elf > `racial_traits[0]` "High Elf Cantrip": `trait_specific.spell_options { choose: 1, from: [14 wizard cantrips] }`; description: *"You know one cantrip of your choice form the wizard spell list. Intelligence is your spellcasting ability for it."* Disk census (both races.json): **exactly ONE `spell_options` face exists** — the 5e High Elf; the 2024 races.json carries ZERO (the 2024 High Elf rides the elfish_lineage lane — a fixed Prestidigitation + the ELVEN_LINEAGES INT face, `spellCalc2024` — out of scope, untouched). |
| The choice-menu flow | `spellValidation.js:135-143` (`collectTraitSpellGrants` — the whole menu enters the allowed set; the player picks at the wizard spell step) → **the pick persists to the character's `spells` via the wizard selection lane** (#1140 F1's own words) → `spellCalc` builds rows from the bag: class host `applyClassSpellListAndSubclassBonus:105`, no-caster host `buildFallbackSpellAbilities:185`. |
| Where the INT stamp SHOULD land | the cantrip row's `spellCastingAbility` face — runtime vocabulary per B1 = `RACE_SPELLCASTING_ABILITIES['High Elf'] = 'Intelligence'` via `resolveRaceSpellcastingAbility`. The consumption machinery is FULLY landed (#1140): the cast lane reads stamp-first (`execution/index.js:1143` + `helpers.js:158` — re-verified at current bytes) and `finalizeSpellList:542-544` carries the stamp across the catalog remap. **The ONLY missing producer: the choice-menu branch stamps NO row** (`applyTraitSpellGrants:326-329` — container-seed + `cantrips_known` bump only). |
| TODAY vs the B1-landed path | TODAY: the persisted pick's row lands UNSTAMPED → cast resolution falls through to the container's class-field ability → a High Elf Monk's chosen cantrip resolves the Monk's WIS (`classes.json` Monk row: `spell_casting_ability: 'Wisdom'`, NO spellcasting table → fallback container) where the book says INT — the #1140-F1 live edge, verbatim. B1-landed: the pick persists → the engine reads the persisted channel → stamps the row by name below the container → no pick yet = no stamp (honest absence) → never a container overwrite. The extension mirrors that shape face-for-face. |

**Verify-first verdict: the defect is REAL at current bytes** (the choice branch had no stamp producer; the #1140-F1 short-list item was self-adjudicated by S123 into a bounded extension of the already-landed stamp mechanism — no new mechanism invented).

## 3. The fix (2 files; spellCalc.js +26/−4, spellCalc.test.js +58/−2)

**`src/services/rules/core/spellCalc.js` — `applyTraitSpellGrants` (the choice-menu branch):**
1. Destructure `choicePool` from the EXISTING `readSubraceSpellGrants` call (face 2 — the exported reader; no new source).
2. In the `choiceCount > 0` branch: after the container-seed + counter bump, stamp each menu-name row THAT EXISTS with `raceBookAbility` (face 1 — the existing `RACE_SPELLCASTING_ABILITIES` carrier; face 3 — the persisted pick's row, found by name). The stamp loop is the twin's `stampLegacyAbility` shape verbatim (find-by-name, stamp, **never push** — the menu face remains never-a-stamped-grant: no row is fabricated for an unpicked menu).
3. Comment faces updated: the lane header (:280-283 "never a stamped row" → the S123 shape) + the new branch comment (B1/#1140/S123 cites).

**Honest-absence + no-fallback faces (both pre-existing, unchanged):** no pick yet → no row → nothing stamped (B1's "No choice yet → no stamp anywhere"). Unmapped race key → `raceBookAbility` undefined → the resolver's LOUD refusal already fired (`:260`) and the row stays unstamped — never invented (pin [7] shape, `spellCalc.test.js:788-803`). The `if (raceBookAbility)` guard is the absence gate, not a value fallback.

**UNTOUCHED (the consumption side, all landed):** the container override in `computeCastingAbilityStats` (:374-375); `stampAlwaysPrepared`; `finalizeSpellList` carry; the ENTIRE cast lane (`execution/index.js`, `helpers.js`); `subraceSpellGrants.js` (the reader already returned `choicePool`); `spellValidation.js` / `getPreSelectedSpells.js` (the allowed-set + pre-selection lanes); `spellCalc2024.js` (the 2024 High Elf rides the elfish_lineage lane — no `spell_options` face exists in the 2024 data); `public/data/**`; all campaign data.

## 4. Pins flipped/added (strongest form — flipped/extended, never delete-to-pass)

**`spellCalc.test.js`:**
- **EXTENDED** "grants High Elf cantrip count and Forest Gnome Minor Illusion while casting" (:211): the empty-bag pin `spells: []` STAYS (honest absence — no pick yet → no row, nothing stamped; comment re-stamped for S123). ADDED the pick arm: the same High Elf with `spells: ['Fire Bolt']` → `cantrips_known 4` (3 class + the menu pick-count) AND the Fire Bolt row carries `'Intelligence'` (the stamp rides the persisted row; INT == the container here — the #1140 warlock-stacking shape).
- **NEW (the falsifier)** "S123: the High Elf choice-menu pick stamps the race-book INT below a non-INT container (the #1140-F1 live edge)": High Elf Monk-shape host (disk-true: `spell_casting_ability: 'Wisdom'`, no spellcasting table → fallback container) + bag `['Fire Bolt']` → the Fire Bolt row carries `'Intelligence'` (pre-fix: unstamped → resolved the container's WIS); the container STAYS `'Wisdom'` (never a container-level overwrite — the B1 law); the row is catalog-expanded (level 0) + `'Always'` (the finalize carry rides the stamp).
- **NEW (the control)** "S123 control: the choice stamp touches menu-name rows only — a class row beside the pick stays unstamped": High Elf Wizard + bag `['Fire Bolt', 'Magic Missile']` → Fire Bolt (menu name) stamps INT; Magic Missile (NOT a menu name) stays UNSTAMPED; container untouched.

**No pin deleted. No pin falsified.** The pre-existing empty-bag High Elf pins (:255-262 High Elf Ranger; :419-429 #1268 Ranger host — bag `['Magic Missile']`, a non-menu name) stay TRUE untouched (no pick / non-menu bag → nothing stamped). The #1140 describe block (Magic Initiate lane + honest gaps), the Tiefling/Dark Elf/Earth Genasi/Forest Gnome stamp pins — all controls, green untouched.

## 5. RAW vitest numbers (every run)

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | AFFECTED — spellCalc.test.js + spellCalc.tieflingInfernalLegacy.test.js | **2 passed** | **43 passed** | 0 |
| 2 | CONTROL — B1 landed pins: fiendishLegacyHandler.test.js + spellCalc2024-lineage.test.js (the 2024 B1 stamp lane + High Elf lineage arm) | **2 passed** | **55 passed** | 0 |
| 3 | CONTROL — High Elf / cantrip-choice lanes: getPreSelectedSpells + spellValidation + 5e-traits + 5e-race | **4 passed** | **132 passed** | 0 |
| 4 | CONTROL — spellCalc siblings + rules consumer: spellCalc-advanced + rules.test.js | **2 passed** | **19 passed** | 0 |
| 5 | CONTROL — cast-lane stamp-first precedence pins: helpers-dispelMagic + spellStats + earlyReturns-generic (#1140's canary set) | **3 passed** | **22 passed** | 0 |
| 6 | CONTROL — rules.getPlayerStats (the rules-level 5e consumer seam) | **1 passed** | **15 passed** | 0 |
| 7 | CONTROL — B1 modal consumers (fixpass-1175/S56 set): FiendishLegacyModal + WizardStepSubrace | **2 passed** | **33 passed** | 0 |

**eslint:** `npx eslint src/services/rules/core/spellCalc.js src/services/rules/core/spellCalc.test.js --max-warnings 0` — **CLEAN (exit 0)**.
**no-timers guard:** OK (53 timer sites, all benign — zero added).
**Full suite: NOT run** (per the leaf clause — scoped verification only).
**Fence verification:** `git status`/`git diff --numstat` — my changes are EXACTLY `spellCalc.js` (+26/−4) + `spellCalc.test.js` (+58/−2). The in-flight #1232/#1233/#1234 lanes (saveProcessing, spellGates, conditionEffects, 2024/spells.json, …) — untouched. `public/data/**`, `public/campaigns/**`, `spellCalc2024.js`, the cast lane — untouched.

## 6. Follow-ons (report, don't touch)

1. **Merged-row residual (the #1140-F3/F4 shape, choice-menu variant).** The flat row list cannot carry two abilities for one name: a menu-name row sourced ELSEWHERE carries the race INT stamp when the bag merges sources — e.g. a High Elf with Magic Initiate (Bard) whose Light (CHA per the MI book text) shares a menu name, a subclass-bonus cantrip on a menu name (Arcane Trickster Mage Hand — invisible there: the AT container is INT), or a High Elf Sorcerer's class Fire Bolt (book CHA) beside the race pick. Lane order gives race-last-wins (the race lane runs after the feat/subclass lanes — the landed #1140 ordering; the grant-lane overlap pin at spellCalc.test.js:690-692 proves the same by-name stamp shape). #1140 closed the identical residual as INFORMATIONAL ("a per-use ability representation is an architecture gap, not a defect class") — mirrored here: REPORT, no owner gate. A provenance-bearing pick (the new-mechanism path #1140-F1 short-listed) remains the only clean resolution — owner lane if ever wanted.
2. **cantrips_known double-count observation (pre-existing #1032 behavior, unchanged by this pass).** On a no-caster host the fallback lane counts the persisted pick as a catalog-resolved row (cantrips_known +1) AND the choice-menu branch bumps the disk pick-count (+1) → 2 for one known cantrip. Pre-existing (#1032 "the disk pick-count, never fabricated"); NOT pinned, NOT touched — a counter-semantics question for the owner/#1032 lane if it matters.
3. **2024 High Elf — NO ACTION (census-confirmed out of scope).** The 2024 races.json carries ZERO `spell_options` faces; the 2024 High Elf cantrip rides the elfish_lineage lane (`ELVEN_LINEAGES` High Elf face: fixed Prestidigitation + `spellcastingAbility: 'Intelligence'`, `elfishLineageHandler.js:12` → `spellCalc2024` stamps it). The B1 pattern is already landed on that side.

## 7. Laws compliance

JavaScript only · ES modules · no backward-compat branches (the count-only choice face is REPLACED by the stamped face — one canonical shape, no dual-read) · no silent fallbacks [B5-13] (the unmapped-race gap is the resolver's pre-existing LOUD refusal + honest unstamped row; zero `||` value faces added) · no game timers (pure computation lane — guard OK) · no state writes (the pick persistence is the pre-existing wizard selection lane; this pass reads it, never writes) · reuse: the twin's `stampLegacyAbility` shape + the #1140 `stampAlwaysPrepared` carrier + `readSubraceSpellGrants` choicePool + the landed cast-lane stamp-first read — mirrored 1:1, nothing invented · Data Authority: zero data edits (the disk row + the RACE_SPELLCASTING_ABILITIES carrier were already book-true at current bytes).
