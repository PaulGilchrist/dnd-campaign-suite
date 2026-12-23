# fixpass #1277 — S244: the provenance-bearing spell pick — ONE mechanism, both faces

**Date:** 2026-12-23 · **Queue line:** `test-maintain-bugs.md:106` (S244 — #1237 RE-ADJUDICATED) · **Fixpass:** #1277
**Executor:** LEAF (no subagents, git read-only, scoped vitest only). **Ruling:** owner 2026-12-23 — "all book written rules must be honestly implemented and accurate — build work is fine." #1140-F3's "architecture gap, not a defect class" framing PREDATES the #1237 empirical packet's LIVE book mis-resolution on legal builds; the BOOK answers the behavior → build the mechanism.
**Fence (edit ONLY):** `src/services/rules/core/spellCalc.js` + `src/services/rules/core/spellCalc.test.js`. The race-grant lane (`applyTraitSpellGrants` / `applySubraceSpellGrants` / `applyRaceSpellTraits`) and the cantrips_known counter lane (`buildFallbackSpellAbilities` / `bumpCounterIfTracked`) are all file-local to spellCalc.js — no other file needed editing. In-flight #1276 (rayOfEnfeeblementHandler.js) / #1278 (dominateHandler.js + triggerSpells.js + service-trigger files): ZERO contact. #1274's `addSignatureSpellSelections` (spellCalc.js:666): read as the current baseline, NOT regressed (spellCalc-advanced green).

## 1. Book verification (cites — multiple authoritative mirrors)

**The High Elf race-cantrip grant — which ability governs it:**
- 2014 PHB / SRD 5.1, Elf > High Elf > **Cantrip**: *"You know one cantrip of your choice from the wizard spell list. **Intelligence is your spellcasting ability for it.**"*
  - Mirrors fetched/confirmed this pass: `dndcampaignplanner.com/srd/5e/races/elf` (full SRD text, fetched); `5esrd.com/races/elf/subrace-options/high-elf/`; `worldanvil.com/block/481601` + `/667307` + `/879484` + `/15672`; disk `public/data/races.json` Elf > High Elf > `racial_traits[0]` "High Elf Cantrip" (the disk human-copy carries the "form" typo — never parsed, Ruling 5.5(2)).
  - **The ability is scoped to "it" — the cantrip known from THIS trait.** It does NOT extend to the character's class cantrips, feat cantrips, or subclass-bonus cantrips.
- The grant is **additive** — a racial cantrip does not count against the class's cantrips-known (r/DMAcademy "Race vs. Class Cantrip Slots": "It does not count against anything"; the PHB structure keeps racial traits independent of the class table). This is the #1032 disk-pick-count design the engine already implements (the bump).

**Magic Initiate (the falsifier builds' feat lane) — ability by chosen class:**
- 2014 PHB Magic Initiate: *"Choose a class: bard, cleric, druid, sorcerer, warlock, or wizard. You learn two cantrips of your choice from that class's spell list… Your spellcasting ability for these spells depends on the class you chose: **Charisma for bard, sorcerer, or warlock; Wisdom for cleric or druid; or Intelligence for wizard.**"*
  - Mirrors: disk `public/data/feats.json` Magic Initiate description (exact); `arcanalabshop.com/en/wiki/feats/magic-initiate/2014/`; multiple guide mirrors. Matches the landed `MAGIC_INITIATE_CLASS_ABILITIES` carrier (spellCalc.js:133-140).

**Per-face book truth:**
- **Face (a):** the race ability (High Elf = INT) applies to the RACE-GRANTED cantrip only. A class cantrip resolves the CLASS ability (Sorcerer CHA, Cleric WIS); a Magic Initiate cantrip resolves the MI chosen-class ability; the Light-domain Cleric's subclass Light row resolves the Cleric WIS field. Stamping a class-list cantrip with the race ability is a book mis-resolution.
- **Face (b):** `cantrips_known` counts known cantrips EXACTLY ONCE. High Elf Monk (race cantrip only) = **1**. High Elf Fighter + MI (Bard) [Light, Vicious Mockery] + race pick Prestidigitation = **3** (2 MI + 1 race). A PENDING (pre-pick) grant still counts (#1032 — the grant exists from creation, identity pending; #1237 §3 pinned the pre-pick count CORRECT).

## 2. Census — the flat-bag shape + why there is no provenance (verified at current bytes)

- **The flat bag:** `playerStats.spells` is a bare array of spell NAMES (the wizard picker's persistence shape; `applyClassSpellListAndSubclassBonus:105` maps it to `{ name, prepared: '' }` rows; `buildFallbackSpellAbilities` maps it to catalog-expanded rows). A class-list cantrip, a feat-granted cantrip, a subclass-bonus cantrip and the race menu's pick are ALL indistinguishable bag names. **No pick provenance exists** — #1140-F1's finding verbatim ("the pick persists … with NO provenance linking it to the race menu … cannot be attributed").
- **The race-grant lane (spellCalc.js, pre-fix):** `applyTraitSpellGrants` choice branch — `ensureRaceGrantContainer` + UNCONDITIONAL `bumpCounterIfTracked('cantrips_known', choiceCount)` + a stamp loop that, for EVERY `choicePool` name, found the existing row by name and set `row.spellCastingAbility = raceBookAbility` — **unconditional on row source AND on pick**. Lane order `getSpellAbilities`: class lane → fallback lane → race lane LAST (race-last-wins).
- **The counter lane (spellCalc.js, pre-fix):** `buildFallbackSpellAbilities` counted every catalog-resolved level-0 row into `cantripsKnown`. On a no-caster host the fallback count AND the choice-branch bump BOTH fire on the same grant → double-count.
- **The #1237 falsifier tables STILL HOLD at current bytes** (re-derived): all 14 menu names are level-0 AND **14/14 are Sorcerer-list AND 14/14 Wizard-list cantrips** (disk spells.json census this pass) — so on a Sorcerer/Wizard host a menu-name row is NEVER provably the race pick from the bag alone. The High Elf is the ONLY `spell_options` face in either races.json (2024 races.json: ZERO — the 2024 High Elf rides the elfish_lineage lane, fixed Prestidigitation, out of scope).
- **#1274 baseline:** `addSignatureSpellSelections` (spellCalc.js:666) reads the runtime `SignatureSpells_selection` key and stamps — the sibling-reader pattern. Read, not regressed.

## 3. The mechanism built — `resolveRaceCantripPicks` (spellCalc.js, ONE resolver, both consumers)

The pick is given its provenance in ONE resolver, computed ONCE per `getSpellAbilities` (before the fallback lane) and consumed by BOTH lanes — single source, no divergence:
- **Face (a) consumer:** the race lane's choice-branch stamp loop now gates on `attributedPicks.has(spellName)` — it stamps the race-book ability ONLY on the attributed pick's row.
- **Face (b) consumer:** `buildFallbackSpellAbilities` now SKIPS an attributed pick row in its count — the race lane's choice-branch bump OWNS the menu grant's count (the #1032 disk pick-count, counted from creation). The row still lands; only the COUNT yields.

**Provenance — two evidence sources, record-first (helpers: `collectRaceCantripMenus` / `attributeRaceCantripRecord` / `attributeRaceCantripByElimination`):**
1. **The persisted pick record — `playerStats.raceCantripPicks`** (an array of names): the explicit provenance record for the player's race-cantrip pick — the same character-record shape class as `magicInitiateInstances` (#1140's feat provenance — a record alongside the bag, NEVER a parallel store; the bag still holds the spells). Validated against the menu universe (the `signatureSpellsHandler.js:127-139` validate-first idiom): a name outside the disk `from` pool is refused LOUD and never attributed (B5-13 — a record never launders a foreign name back into state). A valid non-empty record IS the provenance; the derived arm does not run over it. An absent / non-array / empty record → the derived arm runs (a non-array is loud).
2. **Derived attribution (when no valid record exists)** — elimination: a bag row is the race pick only when it is provably the race's and no other lane's — the name is in the menu pool AND the row is NOT feat-attributed (the Magic Initiate lane owns those rows — `magicInitiateRowAbilities`) AND the spell is NOT class-list-attributable (the host class's own list could have granted it — honest absence, never a guess). Capped at the disk `choose` count, bag order (the book: "You know ONE cantrip").

**Why BOTH arms:** the derived arm fixes the LIVE bug NOW with no writer (over-stamp: class-list cantrips excluded by class-list attribution; no-caster hosts: the pick attributed by elimination). The record COMPLETES the class-caster case — a Sorcerer's race pick is a menu name that is ALSO class-list attributable, so the derived arm correctly abstains (it cannot prove the row is the race's rather than a class cantrip); only explicit provenance attributes it. The record's WRITER is a follow-on (§7.1) — until it lands, that narrow case is an honest absence (the engine refuses to guess), while the primary live defect (every class cantrip stamped) is fixed.

**UNTOUCHED (all controls):** the container override in `computeCastingAbilityStats`; `stampAlwaysPrepared`; the `finalizeSpellList` carry; the ENTIRE cast lane; `spellCalc2024.js` (byte-identical — the 2024 High Elf rides the elfish_lineage lane, no `spell_options` face); `subraceSpellGrants.js` (the reader already returned `choicePool`/`choiceCount`); `spellValidation.js` / `getPreSelectedSpells.js`; `public/data/**`; all campaign data; `addSignatureSpellSelections` (#1274).

## 4. Per-face resolution

**Face (a) — stamp ownership:** the race lane stamps ONLY the attributed pick's row.
- High Elf Sorcerer, class Fire Bolt (class-list attributable, no record) → UNSTAMPED → resolves the CHA container (book CHA). Pre-fix: INT stamp (the live bug — "every High Elf Sorcerer's class cantrip rows carry the race stamp").
- High Elf Sorcerer, race pick RECORDED (`raceCantripPicks: ['Prestidigitation']`) → Prestidigitation stamps INT; the class cantrips beside it stay unstamped.
- High Elf Fighter + MI (Bard) [Minor Illusion, Mending] → the MI rows keep the feat CHA (feat-attributed → the derived arm never claims them; pre-fix the race lane overwrote them to INT — #1237 (a)-1).
- High Elf Light-domain Cleric, subclass Light row → UNSTAMPED → resolves the Cleric WIS (Light is class-list attributable for a Cleric AND not the bag's pick; pre-fix the race lane stamped it INT — #1237 (a)-3).

**Face (b) — count ownership:** the fallback lane yields the attributed pick row's count to the race lane's bump.
- High Elf Monk, bag ['Fire Bolt'] → the pick is attributed (derived — a non-caster host's class list grants it nothing) → fallback skips it → 0 + bump 1 = **1** (book 1; pre-fix 2).
- High Elf Fighter + MI (Bard) [Light, Vicious Mockery] + pick Prestidigitation → the pick attributed → fallback counts the 2 MI cantrips + bump 1 = **3** (book 3; pre-fix 4). The MI rows keep CHA; the pick carries INT.
- PRE-pick (MI only, no pick) → Light is feat-attributed (never the pick) → fallback counts both MI cantrips + bump counts the pending grant = **3** (the #1032 design survives — #1237 §3 pinned this CORRECT).

## 5. Pins (strongest form — flipped/extended, never delete-to-pass) + mutant evidence

**`spellCalc.test.js`:**
- **EXTENDED** "grants High Elf cantrip count and Forest Gnome Minor Illusion while casting" (:214): the post-pick arm's fixture now carries `raceCantripPicks: ['Fire Bolt']` — the bag alone cannot attribute a class-list name (Fire Bolt) on a Wizard host (#1277 face a). The assertion (the row carries INT) is UNCHANGED; the fixture gained the provenance the mechanism requires. The empty-bag honest-absence arm is untouched.
- **EXTENDED** "S123 control: the choice stamp touches …" (:281) → retitled "S123/#1277 control: the choice stamp touches the RECORDED pick row only — a class row beside the pick stays unstamped": fixture carries `raceCantripPicks: ['Fire Bolt']`; the Fire-Bolt-stamps / Magic-Missile-stays-unstamped assertions are UNCHANGED. #1237 explicitly gated flipping the S123 control pin on "a new ruling" — the owner's 2026-12-23 ruling IS that ruling.
- **NEW describe `#1277 (S244) — the race-cantrip pick provenance resolves both faces`** (6 tests):
  1. **face (a) falsifier** — High Elf Sorcerer: arm 1 (NO pick recorded) the class cantrips stay unstamped (CHA container); arm 2 (recorded pick) the pick alone stamps INT, the class cantrips beside it stay unstamped.
  2. **face (b) falsifier** — High Elf Monk `cantrips_known === 1`; High Elf Fighter + MI + pick `=== 3` (MI rows CHA, pick INT).
  3. **#1237 control (a)-1** — MI rows keep their feat-list stamp (the race lane no longer overwrites).
  4. **#1237 control (a)-3** — the Light-domain Cleric subclass Light row keeps the Cleric WIS ability.
  5. **#1237 control (b) pre-pick** — the pending race grant still counts (MI-only build reads 3).
  6. **record validation** — a `raceCantripPicks` entry outside the menu universe is refused LOUD; a valid entry still attributes (B5-13).
- **No pin deleted. No pin falsified without a ruling.** The #1140 describe (Magic Initiate lane + honest gaps), the Tiefling/Dark Elf/Earth Genasi/Forest Gnome stamp pins, the #1268 counter family, the #1348 fallback pins — all controls, green untouched.

**Mutant-verify (each face, at current bytes):**
- **Face (a) mutant** (the `attributedPicks.has` gate removed from the stamp loop — the pre-fix "stamp every menu-name row" shape): **4 tests FAILED** — the face-(a) falsifier, the face-(b) falsifier (its Light→CHA stamp arm), control (a)-1, control (a)-3. The mutant is caught.
- **Face (b) mutant** (the fallback-lane count-skip removed — the pre-fix double-count shape): **1 test FAILED** — the face-(b) falsifier (Monk 2 / Fighter 4). The mutant is caught.
- Both mutants restored; the suite re-run green.

## 6. RAW vitest numbers (every run; scoped — full suite NOT run per the leaf clause)

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | FENCE — spellCalc.test.js + spellCalc.tieflingInfernalLegacy.test.js + spellCalc-advanced.test.js | **3 passed** | **59 passed** | 0 |
| 2 | CONTROL — B1 landed pins: fiendishLegacyHandler + spellCalc2024-lineage (the 2024 B1 stamp lane + High Elf lineage arm) | **2 passed** | **55 passed** | 0 |
| 3 | CONTROL — dual-lane rules-core (5e + 2024 getSpellAbilities) | **1 passed** | **3 passed** | 0 |
| 4 | CONTROL — High Elf / cantrip-choice lanes: getPreSelectedSpells + spellValidation + 5e-traits + 5e-race | **4 passed** | **132 passed** | 0 |
| 5 | CONTROL — rules consumers: rules.test.js + rules.getPlayerStats.test.js | **2 passed** | **28 passed** | 0 |
| 6 | CONTROL — cast-lane stamp-first precedence: helpers-dispelMagic + spellStats + earlyReturns-generic | **3 passed** | **22 passed** | 0 |
| 7 | CONTROL — cantrips_known consumers (#1237 §3 impact surface): spellLimits + quickBuildService + WizardStepSpells | **3 passed** | **82 passed** | 0 |

Consolidated post-refactor re-runs: fence+B1+rules-core **6 files / 117 passed**; High-Elf+rules+cast lanes **9 files / 182 passed**; cantrips_known consumers **3 files / 82 passed**. All zero-failed. (Batches 1-3 above sum to the same totals.)
**eslint:** `npx eslint src/services/rules/core/spellCalc.js src/services/rules/core/spellCalc.test.js --max-warnings 0` — **CLEAN (exit 0)**. (The resolver was split into `collectRaceCantripMenus` / `attributeRaceCantripRecord` / `attributeRaceCantripByElimination` to clear the `complexity` + `max-params` caps — behavior-identical, suite green before/after.)
**no-timers guard:** OK (53 timer sites, all benign — zero added; pure computation lane).
**Fence verification:** edited EXACTLY `spellCalc.js` + `spellCalc.test.js`. The race-grant lane + counter lane are file-local to spellCalc.js. #1276/#1278 in-flight files untouched. `public/data/**`, `public/campaigns/**`, `spellCalc2024.js`, the cast lane, `subraceSpellGrants.js`, `spellValidation.js`, `getPreSelectedSpells.js`: untouched. Git strictly read-only (log/show/diff/grep only). Campaign data: none (code-only lane; test-campaign lockdown never engaged).

## 7. Follow-ons (report, don't touch)

1. **WRITER for `raceCantripPicks` (the mechanism's remaining scope — feature-scale, OUTSIDE the fence).** The reader (`resolveRaceCantripPicks`) is fully built; the record's writer is not. The race-cantrip pick is made in the wizard's flat spell step, which does NOT distinguish "the race pick" from "a class cantrip" — so recording provenance needs a dedicated race-cantrip selection surface (a wizard slot/chooser that persists `raceCantripPicks` alongside the bag, the `magicInitiateInstances` pattern). Until it lands: no-caster hosts + the over-stamp fix are LIVE (derived arm, no writer needed); the narrow residual is a CLASS-CASTER race pick on a host whose class list covers the pick (Sorcerer/Wizard + any menu name; Cleric + Light/Mending) — it stays UNSTAMPED (honest absence; the derived arm correctly abstains rather than guess). The owner's "book-accurate" bar is met for the common builds now; this writer closes the last case.
2. **Normalizer coverage (OUTSIDE the fence).** `spellNameNormalization.js` normalizes `spells` + the feat-granted fields on ingest; it should also normalize `raceCantripPicks` (the nested-array shape class, like `magicInitiateInstances`) so a hand-uploaded drifted name ("fire bolt") canonicalizes before the case-sensitive universe check. Pre-existing boundary law (PP23) — the universe check stays strict by design.
3. **Data-lane observation (carry-over from #1237 follow-on 4 — OUT OF FENCE, do not action here):** disk `spells.json` carries Light on the Sorcerer AND general Cleric lists ("Light classes: Bard,Cleric,Sorcerer,Wizard"). Whether the 2014-PHB Light list is Bard + Light-domain-scoped is a book-verify candidate for the data lane. Recorded, not adjudicated.
4. **2024 lane — NO ACTION (census-confirmed out of scope).** The 2024 races.json carries ZERO `spell_options` faces; the 2024 High Elf rides the elfish_lineage lane (fixed Prestidigitation + the ELVEN_LINEAGES INT face, `spellCalc2024.js` — byte-identical this pass). The B1 pattern is already landed on that side.

## 8. Laws compliance

JavaScript only · ES modules · no backward-compat branches (the record is an ADDITIVE optional provenance field — absence is the honest default that runs the derived arm; no dual-read of one concept in two shapes) · no silent fallbacks [B5-13] (the out-of-universe record entry + the non-array record are LOUD refusals; the derived arm's class-list/catalog abstentions are honest absence, never an invented ability) · no game timers (pure computation lane — guard OK) · no state writes (the pick persistence is the pre-existing wizard lane; this pass READS it, never writes) · reuse: the `magicInitiateInstances` character-record provenance shape + the `signatureSpellsHandler` validate-first universe guard + the `readSubraceSpellGrants` reader + the `stampAlwaysPrepared`/B1 stamp shape — mirrored, nothing invented · Data Authority: zero data edits (`public/data/**` read-only census; the Light-classes observation is recorded for the data lane, never actioned here) · git READ-ONLY · no subagents spawned (leaf executor).