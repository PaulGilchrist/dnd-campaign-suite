# fixpass #1237 — S210: spellCalc race-lane residual census — the #1235 follow-on pair

**Date:** 2026-12-23 · **Queue line:** `test-maintain-bugs.md` S210 (#1235 follow-ons 1+2, census-first two faces) · **Fixpass:** #1237
**Executor:** LEAF (no subagents, git read-only, scoped vitest only). **Fence:** `spellCalc.js` + race-lane files + their tests — edit ONLY on proven-live verdicts. **Outcome: ZERO source/data/test edits** — both faces close-as-record (§4). The tree's other modifications belong to the in-flight lanes (#1233 saveDc/resilient-sphere/CON-fallback + spell data rows · #1236 conditionEffects.js) and #1235's landed-uncommitted pair — **zero contact, verified**.
**Method note:** the census ran as READ-ONLY stdin scripts (node `module.registerHooks` shims for the lodash/react CJS deps; zero files created — the first (a)-1 fixture forgot its race override and silently duplicated the Human control; the corrected run is the cited result). Working-tree footprint of this pass: this record file only.

## 1. Archaeology (current bytes, content-grep verified)

- **#1140's record is PRESENT:** `.opencode/plans/resolved/fixpass-1140-spellcalc-5e-grant-stamps.md` (not pruned). The **F3 shape** (:94): "class-copy/race-grant overlap on class casters (accepted residual, twin-consistent) … the flat row list cannot carry two abilities for one name … **Triage: close as informational** (the twin accepted the same merge; **a per-use ability representation is an architecture gap, not a defect class**)." Companion faces: **F1** (:92) — the High Elf `choose: 1` menu stamps NO row; the pick "persists to `playerStats.spells` via the wizard selection lane **with NO provenance linking it to the race menu** … the fallback rows already exist and **cannot be attributed**" → OWNER SHORT-LIST (new mechanism, not the ruled stamp shape). **F4** (:95) — two MI instances one name: last wins, informational.
- **#1235's record** (`.opencode/plans/fixpass-1235-high-elf-int-stamp.md`): landed the S123 choice-menu stamp (container-seed + `cantrips_known` bump + by-name stamp of the persisted pick's row, `spellCalc.js` post-fix bytes). **Follow-on 1** (:66): the merged-row residual, choice-menu variant — "Lane order gives race-last-wins … #1140 closed the identical residual as INFORMATIONAL … mirrored here: **REPORT, no owner gate**. A **provenance-bearing pick** … remains the only clean resolution — **owner lane if ever wanted**." **Follow-on 2** (:67): the cantrips_known double-count — "Pre-existing (#1032 'the disk pick-count, never fabricated'); NOT pinned, NOT touched — **a counter-semantics question for the owner/#1032 lane if it matters**."
- **The lane at current bytes** (`spellCalc.js`, post-#1235): `applyTraitSpellGrants:327-351` — the `choiceCount > 0` branch does `ensureRaceGrantContainer` + `bumpCounterIfTracked('cantrips_known', choiceCount)` (**unconditional on any pick existing**) + the stamp loop `:345-350` — for every `choicePool` name, find the existing row by name and set `row.spellCastingAbility = raceBookAbility` (**unconditional on row source and on pick**). Lane order `getSpellAbilities:605-614`: class lane `:606` → fallback lane `:610-612` → **race lane `:614` LAST** → race-last-wins (the #1235 cite re-derived TRUE at current bytes).

## 2. Face (a) — merged-row residual (choice-menu variant): CENSUS

**Disk census (read-only):** exactly ONE `spell_options` face in both races.json files — `races[2]` Elf > High Elf > "High Elf Cantrip": `trait_specific.spell_options { choose: 1, from: [Light, Mage Hand, Mending, Message, Minor Illusion, Acid Splash, Prestidigitation, Ray of Frost, Shocking Grasp, True Strike, Chill Touch, Dancing Lights, Fire Bolt, Poison Spray] }` (14 names; trait text: "You know one cantrip of your choice form the wizard spell list. Intelligence is your spellcasting ability for it."). 2024 races.json: **ZERO** faces (the 2024 High Elf rides the elfish_lineage lane — out of scope, unchanged since #1235). Catalog (spells.json): all 14 names are level-0; **14/14 are Sorcerer-list cantrips AND 14/14 are Wizard-list cantrips** — the menu-name/class-row overlap is not an edge case, it is the DEFAULT state for every High Elf class caster.

**Empirical reach (executed at current bytes — three concrete legal builds + controls):**

| Build | Result (stamp) | Book-true | Verdict |
|---|---|---|---|
| (a)-1 High Elf Fighter + Magic Initiate (Bard) [Minor Illusion, Mending] — **#1140's own MI (Bard) pin pair** (`spellCalc.test.js:795-800`) | Minor Illusion + Mending rows = **INT** (feat-lane CHA overwritten, race-last-wins); Charm Person (non-menu) stays CHA | CHA (MI book text) | **RESIDUAL LIVE** |
| (a)-2 High Elf Sorcerer, class Fire Bolt in the bag, **NO menu pick** | Fire Bolt row = **INT**; container stays CHA; `cantrips_known` 3 = 2+1 (count correct, stamp wrong). Control: plain Human Sorcerer → row unstamped | CHA (Sorcerer class field) | **RESIDUAL LIVE — fires with NO pick** (the stamp loop never gates on the pick; any menu-name row from any source is stamped) |
| (a)-3 High Elf Light-domain Cleric (subclass 'Light' bonus row, `spellCalc.js:115-119`; Light is a menu name) | Light row = **INT**; container stays WIS. Control: plain Human → unstamped | WIS (Cleric field) | **RESIDUAL LIVE** |
| (b)-pre double-duty: MI (Bard) Light row, no pick | Light row = **INT** (feat CHA overwritten) | CHA | same residual, fallback-host face |
| #1235's Arcane Trickster Mage Hand variant | Mage Hand (menu name) → INT stamp on a Rogue/AT host whose container is INT | INT | **INVISIBLE** (stamp value == container — #1235's cite confirmed) |

**What the merged-row shape DOES in the choice-menu path:** the stamp loop attributes EVERY menu-name row to the race trait — a row sourced from the feat lane (MI), the class lane (class cantrips), or the subclass lane (domain bonus) is indistinguishable from the persisted pick's row, because the bag (`playerStats.spells`) is a flat name list with **no pick provenance** — #1140-F1's finding verbatim. Race-last-wins then overwrites the other source's stamp (MI CHA / class CHA / subclass WIS → INT).

**Fix feasibility — every in-fence candidate falsified or gate-blocked:**
- "Skip rows that already carry a stamp" (feat-beats-race): fixes only the MI variant; (a)-2/(a)-3 class/subclass rows are UNSTAMPED and stay overwritten; introduces an un-adjudicated race-vs-feat precedence (#1140-F4's last-wins documents WITHIN-feat precedence only) → **hard gate 3/4** (semantics / behavior change not derivable from an existing ruling).
- "Stamp only the pick's row": **impossible** — no provenance exists to identify it (F1: "cannot be attributed").
- "Stamp only non-class rows": class rows are bag names — indistinguishable from pick rows (the pick IS a bag row).
- The provenance-bearing pick (the only clean resolution, per #1140-F1 + #1235 follow-on 1) = a **new mechanism, feature-scale → hard gate 2**.
- The current shape is the **landed + pinned #1235 adjudicated shape**: the S123 control pin (`spellCalc.test.js:272-283`) explicitly pins "menu-name rows stamp regardless of source" (Fire Bolt — a class row that is also a menu name — stamps INT; Magic Missile, non-menu, stays unstamped). Flipping it would falsify a landed adjudicated pin without a new ruling.

**VERDICT (a): LIVE-REACH PROVEN — CLOSE-AS-RECORD, mirroring #1140-F3's adjudicated shape (informational: "a per-use ability representation is an architecture gap, not a defect class") + the charter hard gates (2/3/4).** No edit. The empirical builds above are the owner-facing record; the provenance mechanism stays the owner lane "if ever wanted" (#1235's own routing).

## 3. Face (b) — cantrips_known double-count: CENSUS

**The face (#1235 follow-on 2's words, re-derived at current bytes):** "On a no-caster host the fallback lane counts the persisted pick as a catalog-resolved row (cantrips_known +1) AND the choice-menu branch bumps the disk pick-count (+1) → 2 for one known cantrip." Code faces: `buildFallbackSpellAbilities:185-203` (counts catalog-resolved level-0 rows; the fallback container ALWAYS carries `cantrips_known` — `:214`) + `applyTraitSpellGrants:329` (`bumpCounterIfTracked('cantrips_known', choiceCount)` — unconditional on any pick). Both counters fire on the same grant on a no-caster host.

**Empirical reach (executed at current bytes):**

| Build | cantrips_known | Book-true | Verdict |
|---|---|---|---|
| High Elf Monk + persisted pick Fire Bolt (the S123 falsifier's own fixture shape, `spellCalc.test.js:254-258`) | **2** | 1 | **DOUBLE-COUNT LIVE** |
| High Elf Fighter + MI (Bard) [Light, Vicious Mockery] + persisted pick Prestidigitation | **4** | 3 | **DOUBLE-COUNT LIVE** |
| Same build PRE-pick (MI only, no pick) | 3 | 3 | **CORRECT** — the bump is the #1032 disk-pick-count design (grant exists from creation, identity pending; the empty-bag shape `spellCalc.test.js:215-221` pins the pre-pick count) — the defect appears the MOMENT the pick row lands in the bag |
| Caster hosts (Sorcerer (a)-2: 3 = 2+1; Light-cleric (a)-3: 5 = 3+1+1; wizard pin `:183` "3 class + Thaumaturgy" = 4) | correct | — | **NO double-count** — the class-table count and the menu bump are disjoint sources; the defect is **no-caster-host-only** |

**Consumer census (impact surface of the inflated count):** `CharSpells.jsx:85` (sheet display "Cantrips Known"); `spellLimits.js:215` → `:331-332` (violation check `counts.cantrip > limits.cantrip` — inflated denominator = permissive by one); `WizardStepSpells.jsx:342-366` (wizard-step `cantrip` counter + 'exceeded' class — player-visible); `quickBuildService.js:270,300` (cantrip selection count). No crash-level face — a visibly wrong counter + a permissive limit.

**Fix feasibility — heuristic falsifier table (every minimal candidate dies on a legal build):**
- "Skip the bump when a menu-name row exists": falsified by (a)-2 (High Elf Sorcerer — the class Fire Bolt row exists but the bump is REQUIRED: 3 correct, skip → 2) AND by the pre-pick MI-Light build (the Light row exists but is the MI row; the pending grant still counts: 3 correct, skip → 2).
- "Never bump on fallback hosts": falsified by the pre-pick MI build (2 vs correct 3 — the #1032 pending-grant count would be lost).
- "Count only picks not present as rows": requires per-row provenance — the absent mechanism (same root cause as face (a)).
- Counter ownership (which lane owns the menu-grant count on a no-caster host) is a **semantics ruling → hard gate 3**; #1235 explicitly routed it: "a counter-semantics question for the owner/#1032 lane if it matters."

**VERDICT (b): LIVE-REACH PROVEN (no-caster host + persisted pick) — CLOSE-AS-RECORD.** No edit; the empirical trace + falsifier table is the owner-facing record for the #1032 counter-semantics lane.

**Shared root cause (the record's headline for the owner):** both faces are ONE mechanism gap — the persisted pick carries no provenance in the flat bag, so the race lane cannot attribute a menu-name row (face (a): stamp ownership) nor the counter (face (b): count ownership). A single provenance-bearing pick would resolve both faces cleanly; until then both are owner-lane per their precedent adjudications.

## 4. Fixes

**NONE — both faces close-as-record (§2/§3 verdicts).** Zero source, zero data, zero test edits. The task's "proven live → fix" branch is unavailable here by law, not by reach: the charter's hard gates (2 feature-scale / 3 semantics / 4 behavior-change-not-derivable) + the double informational precedent (#1140-F3 closed the identical residual; #1235 follow-on 1 "REPORT, no owner gate"; follow-on 2 routed to the owner/#1032 lane) govern. #1140-F3's "adjudicated shape" IS the informational close — mirrored exactly.

## 5. Pins

**None flipped/added** (no fix → no pin change; the strongest-form rule binds fixes, and the current pins are the adjudicated shape — the S123 control pin `spellCalc.test.js:272-283` and the #1140 MI pins `:770-811` stay TRUE as the census confirms them). Controls run green (§6) — #1235's landed pins, #1140's family, B1's landed stamps, the race-lane family, the spellCalc siblings, the cast-lane canaries.

## 6. RAW vitest numbers (every run; no edits this pass — the runs prove the lane green at current bytes)

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | FENCE PAIR — spellCalc.test.js + spellCalc.tieflingInfernalLegacy.test.js (#1235's landed pins) | **2 passed** | **43 passed** | 0 |
| 2 | CONTROL — B1 landed pins: fiendishLegacyHandler.test.js + spellCalc2024-lineage.test.js | **2 passed** | **55 passed** | 0 |
| 3 | CONTROL — High Elf / cantrip-choice lanes: getPreSelectedSpells + spellValidation + 5e-traits + 5e-race | **4 passed** | **132 passed** | 0 |
| 4 | CONTROL — spellCalc siblings + rules consumer: spellCalc-advanced + rules.test.js | **2 passed** | **19 passed** | 0 |
| 5 | CONTROL — cast-lane stamp-first precedence pins: helpers-dispelMagic + spellStats + earlyReturns-generic | **3 passed** | **22 passed** | 0 |

All five match #1235's recorded baselines exactly (43/55/132/19/22 — zero drift).
**eslint:** `npx eslint src/services/rules/core/spellCalc.js src/services/rules/core/spellCalc.test.js --max-warnings 0` — **CLEAN (exit 0)**.
**no-timers guard:** OK (53 timer sites, all benign — zero added; no code touched).
**Full suite: NOT run** (per the leaf clause — scoped verification only).
**Fence verification:** this pass created/modified ZERO repo files except this record; the empirical census ran via stdin (no file creation — the temp-folder write was permission-denied and the stdin path was used instead). `git status` footprint unchanged from the pass-start baseline plus this file. In-flight #1233/#1236 lanes: untouched. `public/data/**`, `public/campaigns/**`, `spellCalc2024.js`, the cast lane: untouched.

## 7. Follow-ons (report, don't touch)

1. **OWNER LANE — the provenance-bearing pick (one mechanism, both faces).** Encoding pick provenance (the #1140-F1 short-listed new mechanism) would let the race lane stamp ONLY the pick's row (fixing face (a)'s three live overwrites) and let the counter lane own the menu grant exactly once (fixing face (b)'s no-caster double-count). Feature-scale → owner scope call; both faces' empirical builds (§2/§3 tables) are the adjudication packet.
2. **Face (a) reach width (for the owner packet):** the widest live edge is (a)-2 — **all 14 menu names are Sorcerer-list cantrips on disk**, so EVERY High Elf Sorcerer's class cantrip rows carry the race INT stamp (book CHA), and the stamp fires even with NO menu pick. (a)-1 (MI overwrite — #1140's own pin pair) and (a)-3 (Light-domain Cleric, book WIS) round out the three demonstrated builds; the Arcane Trickster Mage Hand variant is invisible (INT == INT).
3. **Face (b) impact (for the owner packet):** display inflation (sheet + wizard-step counter) + a permissive-by-one limit in the violation check and quick-build cantrip count; pre-pick counts are CORRECT (#1032 design) — the defect is post-pick, no-caster-host-only.
4. **Data-lane observation (OUT OF FENCE — #1233 owns spell data rows; do not action here):** the disk `spells.json` classes lists carry Light on the Sorcerer and general Cleric lists (census byproduct: "Light classes: Bard,Cleric,Sorcerer,Wizard"). Whether the 2014-PHB Light list is Bard + Light-domain-scoped is a book-verify candidate for the data lane — recorded, not adjudicated (unverified from memory; the census only needed the menu-name overlap).
5. **Citation drift (informational):** #1235's follow-on 1 cites "spellCalc.test.js:690-692" for the grant-lane overlap pin; at current bytes that range is the slot-caster pin — the #1348 overlap pin is now `:737-748`. No action (line drift only; the cited shape is intact).
6. **In-flight lanes honored:** #1233 (saveDc/resilient-sphere/CON-fallback + spell data rows) · #1236 (conditionEffects.js) — zero contact, zero knowledge used.

## 8. Laws compliance

JavaScript only · ES modules · no backward-compat branches (none introduced — no code touched) · no silent fallbacks [B5-13] (the census ADDED no `||` faces; the faces it records are pre-existing and ruled above) · no game timers (zero code touched; guard OK) · no state writes (pure read-only census; campaign data untouched — test-campaign lockdown never engaged; code-only lane) · Data Authority: zero data edits (`public/data/**` read-only census only; the Light-classes observation is recorded for the data lane, never actioned here) · git READ-ONLY (log/show/grep only; no commit/checkout/stash) · no subagents spawned (leaf executor).
