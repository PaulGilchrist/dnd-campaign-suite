# fixpass #1140 — S76: container-ability precedence fix, per-spell ability stamps on the 5e race/feat grant lane

**Date:** 2026-12-22 · **Queue item:** S76 (`.opencode/plans/test-maintain-bugs.md:86`) · **Ruling:** FINAL RULINGS #8 (`.opencode/plans/test-maintain-gated.md:42`) — **Shape A + the Magic Initiate-family feat-grant sibling folded in** · **Evidence record:** gated.md:40 (#1136 read-only package; no standalone plan file — the stamp IS the record)
**Executor:** LEAF (fixpass #1140) · **Fence honored:** `spellCalc.js` + co-located tests ONLY. `spellCalc2024.js`, `execution/index.js`, spell `helpers.js`, `public/data/**`, all in-flight fixpass files (#1137/#1138/#1139) — **untouched** (git-status-verified).

## 1. Verify-first re-derivation table (#1136 cite → current-bytes verdict)

Every cite re-derived at current bytes BEFORE trusting it. Verdicts:

| #1136 cite (as filed) | Current-bytes verdict |
|---|---|
| `computeCastingAbilityStats` ~:297-312, override unconditional at :298-300 | ✓ CONFIRMED at :297-312 (pre-edit bytes); override `if (playerStats.class.spell_casting_ability) spellAbilities.spellCastingAbility = ...` UNCONDITIONAL — and the disk census re-run confirms **all 12 5e class rows author `spell_casting_ability`** (Barbarian/Fighter/Rogue/Monk even carry 'Intelligence'/'Wisdom') → the override ALWAYS fires in production. Container override STAYS (load-bearing, Shape C ruled out). |
| `applyTraitSpellGrants` ~:223-255 | ✓ CONFIRMED — data-driven grant loop; stamped name-only rows via `stampAlwaysPrepared`; ZERO ability provenance on rows pre-fix. |
| `RACE_SPELLCASTING_ABILITIES` ~:179-185 (the 5e map) | ✓ CONFIRMED — 5 entries: Dark Elf→Charisma, Earth Genasi→Constitution, Forest Gnome→Intelligence, High Elf→Intelligence, Tiefling→Charisma. **This is the race-book ability source** (authored knowledge carrier per the #1032 sole-carrier precedent; the disk trait prose is human copy, never parsed — Ruling 5.5(2)). |
| `finalizeSpellList` ~:454-473 DROPS stamps during catalog expansion — THE CARRY POINT | ✓ CONFIRMED — `cloneDeep(spellDetail)` remap carried nothing but `prepared`. Fixed with the twin's carry shape. |
| `stampAlwaysPrepared` ~:32-39 name-only | ✓ CONFIRMED — folded the ability stamp into the same grant path (the ruling's instruction), per the twin's `stampLegacyAbility` shape (spellCalc2024.js:220-224). |
| `buildFallbackSpellAbilities` ~:157-159 feat-lane container = class ability | ✓ CONFIRMED at :157-159 (pre-edit) — `spellAbilities.spellCastingAbility = playerStats.class.spell_casting_ability` — the feat-grant lane's same-shape deviation. Fixed by per-row stamps below the container. |
| Cast lane `execution/index.js` ~:1143-1144 + `helpers.js` ~:158 stamp-first | ✓ CONFIRMED at EXACTLY :1143-1144 (`spell.spellCastingAbility \|\| playerStats.spellAbilities?.spellCastingAbility`) and :158 (same read). **The ruling's zero-change claim re-derived TRUE** — no contradiction, no stop. The full mechanics chain re-derived end-to-end: row stamp → `executeSpellCast` :1143 → `computeSpellStats` :292-341 (**:304-310 recomputes `spellSaveDc = 8 + ability.bonus + proficiency` from the stamped ability**) → pending-save `saveDc` → `SavePromptModal:264` (`total >= current.saveDc` — the bug's literal endpoint, confirmed at exact line). |
| 2024 twin precedent: :212-216 "container ability belongs to the class" law | ✓ CONFIRMED at :211-216 ("NEVER a container-level overwrite: the container ability belongs to the class … the book scopes the choice to 'the spells you cast with this trait'"). |
| 2024 twin :781 `remapSpellRow` carry | ✓ CONFIRMED at :780-782 (`if (spell.spellCastingAbility) copy.spellCastingAbility = ...`) — the carry shape mirrored 1:1 in `finalizeSpellList`. |
| 2024 twin :911-918 slotless-container guard | ✓ CONFIRMED at :911-918 (`if (castingAbility && !spellAbilities._slotlessTraitContainer)`) — the 2024 container-guard precedent; the 5e fix does NOT need it (the 5e stamps ride rows; the container override stays per the ruling). |
| 2024 twin honest-absence shape for a no-choice gap | ✓ CONFIRMED at :215-216 ("No choice yet → no stamp anywhere (honestly absent — never fabricate Charisma)") — mirrored by the unstamped+loud path on both 5e lanes. |
| Pin surface: tiefling test :102-110 precedence comment + :136-145 name-only rows | ✓ CONFIRMED — comment extended (container truth STAYS, stamp operates below); row assertions extended with stamps. |
| Pin surface: `spellCalc.test.js` :229-233 / :298-302 / :316 scaffold shapes | ✓ CONFIRMED — all three are `[name, prepared(, level)]` pair/triple maps (stamp-invisible); extended with stamp assertions rather than falsified. |

**No cite drifted materially; no contradiction with #1136; no stop triggered.**

## 2. Ability-source finding (verify-first, per the ruling)

**Race lane:** `RACE_SPELLCASTING_ABILITIES` (spellCalc.js, the #1032/#1121 authored carrier) — keyed by RACE name for race-level traits, SUBRACE name for subrace traits (the #1121 dual-key shape). Disk census re-run: **exactly 4 structured grant faces exist** (races.json) — Elf/Dark Elf "Drow Magic" (CHA), Genasi/Earth Genasi "Merge With Stone" (CON), Gnome/Forest Gnome "Natural Illusionist" (INT), Tiefling "Infernal Legacy" (CHA) — **all 4 map-covered**. No source missing, no ambiguity. High Elf is a `choose: 1` MENU face (no stamped rows — see follow-on F1).

**Feat lane (the folded sibling):** the source is the disk row's OWN prose (public/data/feats.json Magic Initiate): *"Your spellcasting ability for these spells depends on the class you chose: Charisma for bard, sorcerer, or warlock; Wisdom for cleric or druid; or Intelligence for wizard."* The chosen class is persisted per instance (`magicInitiateInstances: [{ class, cantrips, level1Spell }]` — the modal's save shape; the SAME field rules.js:261 consumes for the free-cast synth; `playerStats = cloneDeep(playerSummary)` carries it). **Unambiguous, book-sourced, fully resolvable** — no invention needed. New map `MAGIC_INITIATE_CLASS_ABILITIES` covers exactly the modal's six 5e choices (MagicInitiateModal `FIVE_E_CLASSES`) = the book's complete list.

**Scope check on "the family":** 5e feats.json contains exactly TWO spell feats — Magic Initiate and Ritual Caster (both prose-cite the identical class→ability rule). Fey Touched / Shadow Touched / Telepathic are NOT in the 5e table (2024-only; their free-cast writers in rules.js:550-551 are field-gated and unreachable from the 5e wizard). **Ritual Caster has NO 5e persistence/provenance lane** (no modal, no automation on the row — featBuffService.computeFeatBuffs.5e.test.js:522 pins "no automation on the row", no instance field, its spells never reach `playerStats.spells`) → the deviation shape is UNREACHABLE there (no rows exist to stamp). See follow-on F2.

## 3. What was stamped where (the change, 5 edit points in `spellCalc.js` only)

1. **`stampAlwaysPrepared` (:39)** — gains the `spellCastingAbility` param: stamps the ability on the existing row OR pushes it on the new row (conditional shape — no `spellCastingAbility: undefined` key ever lands; the twin's stamp-by-name shape includes existing rows).
2. **Race lane — `applyTraitSpellGrants` (:294)** — resolves the race-book ability ONCE per trait (`resolveRaceSpellcastingAbility`, gated on face presence so non-granting traits stay silent), passes it to `ensureRaceGrantContainer` (container seeding, unchanged semantics) AND to `stampAlwaysPrepared` (the per-row stamp). The resolver was renamed from `resolveSubraceSpellcastingAbility` (it always resolved by the dual-key name; the old name was inaccurate) — internal-only, zero external references.
3. **Feat lane — `buildFallbackSpellAbilities` (:180)** — new `magicInitiateRowAbilities(playerStats)` builds spell-name→book-ability from the persisted instances (corrupt/unknown class → LOUD + its spells unstamped; two instances granting one name → last wins, documented — the merged row cannot carry two abilities). Each fallback row consults the map; stamped rows ride the same `finalizeSpellList` carry.
4. **The carry point — `finalizeSpellList` (:530)** — `if (spell.spellCastingAbility) copy.spellCastingAbility = ...` across the catalog remap (the twin's `remapSpellRow` carry, spellCalc2024.js:780-782, mirrored). Name-only (catalog-less) rows keep their stamp via the existing `cloneDeep(spell)` branch.
5. **UNTOUCHED (per the ruling):** the container override in `computeCastingAbilityStats` (now :373-375 — load-bearing, Shape C ruled out); the ENTIRE cast lane (`execution/index.js`, spell `helpers.js` — zero-change re-derived TRUE); `spellCalc2024.js` (NO-OP honored — git-verified untouched); all class-source row producers (`addAllClassListSpells`, `addArcanumSpells`, subclass/passive always-prepared — no stamps, class ability is correct for them).

**Mechanics outcome:** a Tiefling Fighter's Hellish Rebuke row now carries `spellCastingAbility: 'Charisma'` across the catalog remap; `executeSpellCast` reads stamp-first → `computeSpellStats` recomputes `8 + CHA + prof` → the target saves against the book-true DC (PHB p.42), while the Fighter's container math (and every class caster's) is byte-identical.

## 4. Pin flips (old→new evidence; strongest-form — flipped, never delete-to-pass)

**`spellCalc.tieflingInfernalLegacy.test.js`:**
- :102-109 precedence comment — EXTENDED, not falsified: the container-level precedence truth (class field beats the race-seeded container) stays pinned true; added the #1140 paragraph (the stamp operates BELOW the container; cast resolution reads stamp-first).
- level 1-2 / 3-4 / 5 tests — ADDED stamp assertions: every granted row carries `'Charisma'` (incl. the level-5 catalog-expanded `[name, spellCastingAbility]` triple pin — the remap carry proven).
- NEW test "the container stays the class ability while the granted rows carry the race-book stamp" — pin [1] strongest form: container `'Intelligence'` + `saveDc 8+4+3` (Fighter math untouched) WHILE the Hellish Rebuke row carries `'Charisma'` (the pre-fix bug: the row resolved INT).
- Warlock-stacking test — ADDED: granted rows carry the CHA stamp (same value as the container there; the stamp still rides the row).

**`spellCalc.test.js`:**
- #1121 Tiefling ladder test — EXTENDED for pin [2] (the class-caster variant): bag now carries a CLASS spell (Magic Missile) beside the race grants → Infernal Legacy rows carry CHA, the class row is `undefined` (unstamped → INT container), container stays `'Intelligence'`.
- Forest Gnome (caster + race-only-container arms) — ADDED: Minor Illusion row carries `'Intelligence'`.
- Tiefling Barbarian race-only container — ADDED: all rows carry `'Charisma'`.
- Dark Elf non-caster — ADDED (pin [6]): all rows carry `'Charisma'` (Drow Magic book text).
- Earth Genasi — ADDED (pin [6]): Pass Without Trace carries `'Constitution'` (disk prose: "Constitution is your spellcasting ability for this spell").
- #1348 multi-source overlap — ADDED: the race-granted overlapping row carries the CHA stamp (grant lane stamps by name — the twin's shape).
- NEW describe "#1140 (S76) — per-spell ability stamps: Magic Initiate feat lane + honest gaps" (6 tests): MI (Cleric) → WIS stamps on a Fighter host whose container stays INT (pin [5]); MI (Wizard)/(Bard) → INT/CHA legs; no-provenance row → UNSTAMPED; corrupt instance class ('Monk' — not an MI choice) → LOUD + unstamped (no-fallback); multi-source union (MI Cleric WIS rows + Tiefling CHA rows side by side); unmapped grant-bearing subrace → ability-less container + unstamped row + LOUD + DC from proficiency alone (pin [7], mirroring the twin's :215-216 honest-absence shape).

**No pin deleted. No pin falsified.** The only test-fixture discovery: `makePlayerStats` is a whitelist builder (does not pass `magicInitiateInstances` through) — the new tests attach instances alongside it rather than mutating the shared scaffold.

## 5. RAW vitest numbers (every run)

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | spellCalc trio (pre-fix-attempt: exposed the whitelist-fixture issue, 5 new-test failures) | 3 | 47 (5 failed) | 5 → fixed in-test, not in impl |
| 2 | spellCalc trio (final) | **3 passed** | **47 passed** | 0 |
| 3 | rules-core + rules + rules.getPlayerStats (rules-level 5e consumers + MI free-cast seam) | **3 passed** | **31 passed** | 0 |
| 4 | helpers-dispelMagic (the stamp-first precedence pin) + spellStats (computeSpellStats) + earlyReturns-generic (the ruling's canary) | **3 passed** | **22 passed** | 0 |
| 5 | FULL execution directory (cast-lane byte-identity control — untouched) | **57 passed** | **483 passed** | 0 |
| 6 | feat/Magic-Initiate family: featBuffService.computeFeatBuffs.5e + spellValidation + MagicInitiateModal core/save/summary | **5 passed** | **126 passed** | 0 |
| 7 | race-grant family: getPreSelectedSpells + 5e-traits + 5e-race | **3 passed** | **50 passed** | 0 |
| 8 | spellCastService master family (excl. execution — byte-identity control) | **9 passed** | **82 passed** | 0 |
| 9 | components/common (incl. SavePromptModal — the bug's mechanics endpoint) | **97 passed** | **751 passed** | 0 |

**`npm run lint`: CLEAN** — zero warnings, zero errors (full run).
**Full suite: NOT run** (per the leaf clause — the orchestrator runs the checkpoint sweep).
**Fence verification:** `git status`/`git diff --numstat` — my changes are EXACTLY `src/services/rules/core/spellCalc.js` (+113/−29), `spellCalc.test.js` (+145/−4), `spellCalc.tieflingInfernalLegacy.test.js` (+36/−0). The tree's other modifications (monsters.json, the buffs handlers, the plan stamps) belong to the in-flight #1138/#1139 passes and prior plan-file edits. `spellCalc2024.js`, `execution/index.js`, spell `helpers.js`, `public/data/**`, campaign data — untouched (git-status-verified).

## 6. Byte-identity controls

- Cast lane: runs 4+5+8+9 — 66 cast-lane/component files, all green UNTOUCHED (the lane reads stamps that previously never existed on 5e rows; additive keys are inert to every hand-built-row test).
- 5e class casters (pin [3]): every class-path assertion in runs 2/3 green byte-identical — the container override, class-list expansion, arcanum/subclass/passive producers, counters, DC math all unchanged (no stamp is ever applied to class-source rows).
- 2024 lane (pin [4]): `spellCalc2024.js` git-verified unmodified; no 2024 test in scope touched.
- Canary (per the #1129/#1135 census lesson — run despite no data edit): `earlyReturns-generic.test.js` green (run 4).

## 7. Follow-ons, triaged at filing time per the charter

- **F1 — High Elf choice-menu cantrips land UNSTAMPED on non-INT-class hosts (residual of the same family, NOT fixable by the proven shape).** The `choose: 1` menu stamps NO row (the player picks; the pick persists to `playerStats.spells` via the wizard selection lane with NO provenance linking it to the race menu). At `applyTraitSpellGrants` time the fallback rows already exist and cannot be attributed. Live edge: a High Elf MONK's chosen cantrip resolves the container's WIS (Monk's class field) where the book says INT (High Elf). **Triage: OWNER SHORT-LIST** — hard gate 3 (semantics/schema: encoding choice-menu provenance is a new mechanism, not the ruled stamp shape; Class C does NOT apply because the proven shape's premise — a resolvable book-ability source at grant time — is absent here). Disk races otherwise fully covered (census: all 4 grant faces map-covered).
- **F2 — Ritual Caster (5e): the deviation shape is UNREACHABLE (no live lane).** Same book class→ability prose as Magic Initiate, but 5e has NO selection modal, NO automation on the row, NO instance persistence — its spells never reach `playerStats.spells`, so no row can inherit the class ability. **Triage: close as informational** (no defect; the sibling ruling scoped "Magic Initiate family" and MI is the only 5e feat with a persistence lane). If the owner ever wants a 5e Ritual Caster selection lane, that is a feature-scale build → owner short-list at that time.
- **F3 — class-copy/race-grant overlap on class casters (accepted residual, twin-consistent).** A Tiefling Wizard whose spellbook ALSO contains Hellish Rebuke (a Warlock-list spell, but e.g. via a future list overlap) gets the merged row race-stamped CHA — the book scopes CHA to "the spells you cast with this trait"; the flat row list cannot carry two abilities for one name. The 2024 twin's `stampLegacyAbility` stamps existing rows by name identically (spellCalc2024.js:220-224) — shape-consistent, mirrored per the ruling. **Triage: close as informational** (the twin accepted the same merge; a per-use ability representation is an architecture gap, not a defect class).
- **F4 — two MI instances granting the same spell name: last wins.** Deterministic, documented in-code; the merged-row constraint is F3's shape. **Triage: close as informational.**
- **No Class A/B/C/D/E auto-dispatch items arose.** No data face is missing (the race map + the feat prose mapping fully cover the disk census); no cast-lane change was needed (the ruling's zero-change claim re-derived TRUE — no contradiction, no stop).

## 8. Laws compliance

JavaScript only · ES modules · no backward-compat branches (single canonical stamp shape; the old name-only `stampAlwaysPrepared` shape is GONE, not dual-read) · no silent fallbacks (both gap faces — unmapped race key, corrupt MI class — are LOUD + honest unstamped; the `|| []` on the instances array is the rules.js:261 idiom for the honest empty, not a value fabrication) · no timers · no state writes (pure computation lane) · reuse: the twin's CLA-212 stamp + remapSpellRow carry + honest-absence shapes are the reuse source, mirrored 1:1 · no shared-helper extraction needed (the stamp logic is file-local to spellCalc.js by design — the ruleset twins deliberately do NOT import across, per the fix#91/#1268 precedent noted at spellCalc.js:61-62).