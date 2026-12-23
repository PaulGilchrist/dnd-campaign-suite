# fixpass #1238 — S211: races.json saveAbility migration → badge alignment → CON-fallback guard (ZERO-REGRESSION SEQUENCE)

**Executor:** LOCAL subagent (leaf), fixpass #1238. **Date:** 2026-12-23.
**Queue line:** `.opencode/plans/test-maintain-bugs.md` S211 (#1233's follow-ons 1+5).
**Predecessor records read at current bytes:** `.opencode/plans/fixpass-1233-savedc-family.md` (face (c)'s full trace — the 3 live rows, the RAW disk channel CharActions → executeHandler → saveAttackHandler.js:551, the fallback's coincidental correctness for Dragonborn; follow-on 5 — the badge divergence) + `.opencode/plans/fixpass-1216-addle-constant-spellthief-flip.md` (the strongest-form pin-flip precedent + its follow-on 2 reserving the CON-fallback family for S138/S211).
**LEAF EXECUTOR:** no subagents, git read-only, scoped vitest only, campaign data untouched, full suite NOT run. Class B under the standing authorization; self-adjudicated from owner-candidate per the dispatch.

---

## COLD-DISK GATE (pre-edit, binding)

`curl -s --max-time 2 http://localhost:80/` → **HTTP 000, curl exit 7 (connection refused — no listener)** — cold-disk verified BEFORE any data edit. All three data hunks proceeded.

---

## SEQUENCE STATUS

| Step | Verdict |
|---|---|
| **(1) MIGRATION — 3 rows** | **LANDED** — book-verified per face, markers-only, JSON-valid, cold-disk. The URGENT face (2024 Aasimar Necrotic Shroud) now rolls the book face 8+CHA+prof. |
| **(2) BADGE ALIGNMENT — CharActions.jsx:181** | **LANDED** — the 'ability' branch resolves through the SAME `buildSaveDc` the handler rolls (single source of truth — the display shows what the source computes, 29=A). The divergence-blessing pin flipped strongest-form. |
| **(3) GUARD — savePrompt.js:42** | **BLOCKED — NOT GUARDED, per the dispatch's own binding conditional** ("If ANY row still depends on the fallback → do NOT guard; report the dependency"). The post-migration census found ONE surviving dependency, traced end-to-end below: the **5e "Channel Divinity: Radiance of the Dawn"** lane. savePrompt.js: ZERO edits; the :98 pin STAYS. The migration falsifiers + Dragonborn-decoupling pins landed in savePrompt.test.js instead (the guard's refusal pin is N/A — not guarded). |

The sequence held: guard-before-migration would have regressed 2 book-correct casts; the migration landed first, then the badge, then the census that blocked the guard.

---

## (1) MIGRATION — book cites + exact diff

### Book verification (re-cited this pass; #1233's cites are the base — each face re-verified via web this pass)

| Face | Book text | Sources (this pass) | Authored |
|---|---|---|---|
| 2024 Aasimar **Necrotic Shroud** (traits 'Necrotic Shroud'.automation[0], save_attack) | "Creatures other than your allies within 10 feet of you must succeed on a **Charisma** saving throw (**DC 8 plus your Charisma modifier and Proficiency Bonus**) or have the Frightened condition until the end of your next turn." | dnd2024.wikidot.com/species:aasimar (FETCHED) + enworld.org thread (byte-identical quote) + DDB forum ("DC 8 + your proficiency bonus + your Charisma") + worldanvil D&D 2024 Aasimar | `saveAbility: "CHA"` — **the LIVE book-wrong face**: pre-migration the fallback rolled 8+CON+prof (the picker lane was already correct — CLA-239, celestialRevelationHandler.applyNecroticShroud synthesizes explicit `saveAbility:'CHA'` at :130, verified at current bytes) |
| 5e Dragonborn **Breath Weapon** (traits[1].automation) | "The DC for this saving throw equals **8 + your Constitution modifier + your proficiency bonus**." | trpgline.com/rules/dnd5/race (5e compilation, byte-identical) + worldanvil D&D 5e Dragonborn ("DC equal to 8 + your Constitution modifier + your Proficiency Bonus") | `saveAbility: "CON"` — decoupling from the fallback coincidence (the value was book-correct ONLY by the fallback's coincidence per #1233 face (c)) |
| 2024 Dragonborn **Breath Weapon** (traits[1].automation) | "Each creature in that area must make a Dexterity saving throw (**DC 8 plus your Constitution modifier and Proficiency Bonus**)." | arcanalabshop.com (2024) + Project Castrum XPHB ×2 + escapade.gg + tokenmaker.one (2024/2014 comparison) | `saveAbility: "CON"` — same decoupling |

Each face's app disk description already carried the book text verbatim (5e races.json:36 / 2024 races.json:200 / 2024 races.json:103) — the web re-verification confirms the transcription; the automation blocks simply never named the DC ability.

### Exact diff (markers-only — one added line per row, nothing else touched)

```diff
--- a/public/data/races.json (5e — Dragonborn Breath Weapon)
@@ :41
                     "saveType": "DEX",
                     "saveDc": "ability",
+                    "saveAbility": "CON",
                     "shape": "variable",
--- a/public/data/2024/races.json (Aasimar Necrotic Shroud automation[0])
@@ :106
                         "saveType": "CHA",
                         "saveDc": "ability",
+                        "saveAbility": "CHA",
                         "conditionInflicted": "frightened",
--- a/public/data/2024/races.json (Dragonborn Breath Weapon)
@@ :205
                     "saveType": "DEX",
                     "saveDc": "ability",
+                    "saveAbility": "CON",
                     "shape": "variable",
```

JSON validity: both files re-parsed clean after the edit AND after the mutant revert. `git diff --stat`: races.json +1, 2024/races.json +2 — exactly the 3 rows, zero other bytes (the other 44 `saveDc:'ability'` feature-lane rows + every other row in both files byte-identical — the healthy-face control).

### Behavior change (the point of the pass)

- **2024 Aasimar Necrotic Shroud (direct save_attack row — the RAW channel):** rolled DC 8+CON+prof (fallback, BOOK-WRONG) → **8+CHA+prof (book face)**. The picker lane (CLA-239) was already CHA-correct; the direct row was the second live producer #1233 identified.
- **5e + 2024 Dragonborn Breath Weapon:** rolled DC unchanged (8+CON+prof — the value was already book-correct) but now resolved from the **AUTHORED** face, not the fallback's coincidence. Zero value change; the row is now book-explicit.
- **Routing census: invisible** — no row added/removed, no type changed; the 3 rows keep their `save_attack` dispatch (index.js:698 RAW disk automation → saveAttackHandler.js:551 `buildSaveDc(auto)` — verified at current bytes).

---

## (2) BADGE ALIGNMENT — CharActions.jsx:181

### The divergence (#1233 follow-on 5, verified at current bytes)

`renderFeatureActionRow` resolved `saveDc:'ability'` feature rows to `playerStats.spellAbilities?.saveDc` — the caster's **SPELL** save DC — while the handler rolls `buildSaveDc(auto)` = 8 + saveAbility + prof. The badge lane keyed on the 'ability' token regardless of saveAbility. The two numbers differ whenever the caster's spell DC ≠ 8+ability+prof (and for non-casters the badge was HIDDEN — `renderAutomationBadges:93` gates on truthy badgeSaveDc — while the handler rolled a real DC).

### The fix (single source of truth — re-use, no duplication)

- **CharActions.jsx:34** — import extended: `import { createSaveListener, buildSaveDc } from '../../services/automation/common/savePrompt.js';` (the module was ALREADY in CharActions' import graph — no new edge, no cycle).
- **CharActions.jsx:181** — `const badgeSaveDc = auto?.saveDc === 'ability' ? buildSaveDc(auto, playerStats) : auto?.saveDc;` — the badge now calls the SAME function the save lanes call. The RAW disk automation rides through unchanged, so the display can never drift from the roll (29=A). Numeric saveDc rows pass through byte-identical; the 'spell_save_dc'/other token passthrough is byte-identical (out of this face's scope — census below shows zero live render reach).

### Blast-radius verification (every 'ability' row that can reach the badge lane)

`renderAutomationBadges:93` renders the DC badge ONLY for `save_attack` + `warping_implosion` types. Both types roll `buildSaveDc(auto, playerStats)` on the RAW disk automation:
- `save_attack` rows → saveAttackHandler.js:551 ✓ (verified at current bytes)
- `warping_implosion` rows → warpingImplosionHandler.js:148/:246 ✓ (verified — the 2024 row authors `saveAbility:'CHA'`; the pre-alignment badge showed the spell DC there too — same divergence, same fix)
- The other 42 'ability' feature rows carry types that render NO DC badge (combat_superiority, avenging_angel, reaction_damage, radiance_of_dawn, etc.) — unaffected by construction.
- **CharBonusActions.jsx has NO DC badge for automation rows** (:602-603 render pool + damage only — verified) — the Necrotic Shroud direct row (bonus channel, CLA-218 routing) shows no DC badge at all; its ROLLED DC is now book-true via the migration. CharActions.jsx:181 is the ONLY component DC-badge lane in the repo (repo-wide grep `saveDc === 'ability'` — the only component hit).

### The pin flip (strongest form — #1216 precedent)

CharActions.spellDisplay.test.jsx badge it.each case 2:
- **OLD (retired):** `label: "resolves the 'ability' save DC placeholder to the caster's spell save DC"`, fixture `{ type:'save_attack', saveDc:'ability', saveType:'CON' }` (NO saveAbility — the pre-migration shape), expected `/DC 13 CON/` (= the fixture's `spellAbilities.saveDc: 13`). The pin BLESSED the divergence.
- **NEW:** fixture authors `saveAbility:'CON'`; stats override parks the SPELL DC at **18** and gives CON **+4** (prof 3) → expected `/DC 15 CON/` (8+4+3). Decisive decoupling: a badge still reading spellAbilities.saveDc renders 18 and fails; a badge reading a 0-modifier fallback renders 11 and fails. The it.each body gained `...statsOverrides` (cases 1+3 ride `undefined` → byte-identical behavior).
- **Controls byte-identical:** case 1 (numeric 15 → "DC 15 CHA" + damage badge) + case 3 (no DC → no badge) UNEDITED, green.

---

## (3) GUARD — CENSUS → BLOCKED (the dispatch's conditional fired)

### Post-migration disk census (re-run, repo-wide, recursive)

Rows with `saveDc:'ability'` + NO `saveAbility` in public/data/**: **8 → 5**. The 3 races rows are gone. The remaining 5 are all handled by OTHER lanes (each verified at current bytes this pass):

| Row | Lane that keeps it off the fallback |
|---|---|
| avenging_angel ×2 (5e + 2024 classes.json) | avengingAngelHandler.js:189 hardcodes `buildSaveDc({ saveDc:'ability', saveAbility:'Charisma' }, …)` — the disk row never reaches the branch |
| reaction_damage (2024 classes.json — Hand of Harm) | reactionDamageHandler.js:809-810 stamps `saveAbility` (Monk→WIS) BEFORE buildSaveDc; bonusAttacksHandler.js:683/:690 stamp WIS on both RAW branches; the :693 builtReaction branch rides the builder envelope, which stamps `saveAbility: auto.saveAbility || 'WIS'` (automationInfoBuilder/reaction.js:130) |
| resilient_sphere ×2 (5e + 2024 spells.json) | consumer-dead on the saveDc face — resilientSphereService.js:21/:31 synthesizes a NUMERIC saveDc; the handler's :167 buildSaveDc receives the envelope (numeric branch), never the disk block |

### The caller census (~60 buildSaveDc call sites — every one traced)

Clean (stamped/hardcoded/envelope/numeric/authored): saveAttackHandler:551 (post-migration) · warpingImplosionHandler:148/:246 · attackRiderHandler:101 · reactionDamageHandler:810 · bonusAttacksHandler:424 (all three handOfHarmAuto sources) · avengingAngelHandler:189 · tempTeleportHandler:223 · resilientSphereHandler:167 (numeric envelope) · versatileTricksterHandler:92 (explicit DEX synth) · conditionHandler:46 (buildConditionAutoDefaults:22 stamps CHA/WIS) · baneService:112 ('spell_save_dc' synth) · psionicStrikeHandler:205 (builder envelope stamps INT — psionic.js:68) · useModalHandlers:481/:513/:537 (builder envelope stamps WIS — attack.js:186) · telekineticShoveHandler:153 (stamps) · the maneuver lane (executeManeuver:177/:449, executeActionManeuvers:1074/:1248, executeAttackRider:516 — combat_superiority rows author `saveAbility:["STR","DEX"]`, the array-first leg at savePrompt.js:43 stays live + pinned) · all spell handlers ('spell_save_dc' or authored — #1233 face (a) cleaned the spell family) · forcecageHandler:422-427 (service envelope 'ability'+'CHA' + override) · guardianOfFaithHandler:307 / symbolHandler:201 ('spell_save_dc').

### THE BLOCKER — 5e "Channel Divinity: Radiance of the Dawn" (classes.json — OUTSIDE the fence)

- **Disk row (public/data/classes.json:2777-2790, Cleric level 2 — LIVE, pressable):** `{"type":"radiance_of_dawn","damage":"2d10 + cleric level","damageType":"Radiant","saveType":"CON","shape":"emanation_30ft","resourceCost":"channel_divinity","casting_time":"1 action"}` — carries **NO saveDc and NO saveAbility** (so it is absent from BOTH disk censuses — the dependency is code-synthesized).
- **The lane:** radianceOfDawnHandler.js:20-25 `resolveRadianceSaveDc` — `buildSaveDc({ ...auto, saveDc: auto.saveDc ?? 'ability' }, playerStats)` (the ?? synth is deliberate: the 5e row authors no saveDc — the handler comment at :17-19 says so) → the 'ability' branch → **`auto.saveAbility || 'CON'` → 8+CON+prof**. Handler registered (index.js:424).
- **The 2024 twin** (2024/classes.json) authors `saveDc:'ability'` + `saveAbility:'WIS'` explicitly — the app's own book-true authoring (Cleric spellcasting ability = WIS, both editions). The 5e lane therefore rolls a DC the app's own 2024 data says is wrong — the SAME family as the Aasimar face (a live book-wrong DC on a pressable row), on classes.json.
- **Consequence:** guarding savePrompt.js:42 NOW would flip this live lane from 8+CON+prof to the error sentinel (10 + console.error) — a behavior change on a healthy disk row, NOT derivable from the migration. Per the dispatch: **do NOT guard; report.** The :98 pin (savePrompt.test.js) STAYS — #1233's keep-with-evidence extends to this 4th dependency (this one code-synthesized, which #1233's disk-row-scoped census could not see).

### What landed in savePrompt.test.js instead (the guard's refusal pin is N/A — not guarded)

The migration falsifiers + Dragonborn-decoupling pins (dispatch pin list), as a disk-canon describe at the consumer boundary of the RAW lane's DC resolution (CharActions → executeHandler → saveAttackHandler.js:551 — the disk automation rides through unchanged, so the rows' authored faces ARE the rolled faces):

1. **'2024 Aasimar Necrotic Shroud rolls 8 + CHA + prof — the book face, never the CON fallback'** — structural leg (`saveDc 'ability'` + `saveAbility 'CHA'` on the real disk row) + behavioral leg (mocked lookup: CHA→5, anything-else→1; `buildSaveDc(row, stats)` === 16; called with 'CHA', NOT called with 'CON'). Reverting the row reddens BOTH legs.
2. **'5e + 2024 Dragonborn Breath Weapon roll 8 + CON + prof from the AUTHORED face — decoupled from the fallback coincidence'** — structural leg (both editions author 'CON' explicitly) + behavioral leg (CON→2, anything-else→9; both rows resolve 13; called with 'CON'). The structural leg IS the decoupling proof (the behavioral value is identical under the fallback — that was the coincidence; authorship is what changed).

Mutant-proven (M1 below). The :98 "defaults to CON ability" pin: **KEPT UNEDITED** — still load-bearing on the 5e Radiance lane; recorded, not flipped (flipping it now would bless a refusal on a live row).

---

## Pins flipped/added (strongest form — never delete-a-test-to-pass)

| # | File | Action |
|---|---|---|
| 1 | CharActions.spellDisplay.test.jsx (badge it.each case 2) | **FLIPPED** — the divergence-blessing pin → the badge-equals-rolled pin (authored CON +4/prof 3 → DC 15; spell DC parked at 18 — decisive decoupling; 0-mod fallback would render 11). Cases 1+3 (numeric + no-DC) byte-identical controls. Mutant-proven (M2). |
| 2 | savePrompt.test.js | **ADDED** — the migration falsifier (Aasimar 8+CHA+prof, structural + behavioral) + the Dragonborn decoupling (both editions author 'CON', structural + behavioral). Disk-canon at the consumer boundary. Mutant-proven (M1). |
| 3 | savePrompt.test.js:98 ("defaults to CON ability when saveAbility is not set") | **KEPT UNEDITED** — the fallback stays load-bearing on the 5e Radiance lane (step (3) blocked); the pin documents the live contract until that row migrates. |
| — | savePrompt.js | **ZERO edits** (guard blocked). |

**Mutants (pin strength proven, reverted, residue-grep clean):**
- **M1:** 2024 Aasimar Necrotic Shroud reverted to the pre-migration shape (saveAbility removed) → savePrompt.test.js **1 failed / 15 passed** (the falsifier reddens — structural leg first). Reverted; JSON re-validated.
- **M2:** CharActions.jsx:181 reverted to the old spell-DC mapping → CharActions.spellDisplay.test.jsx **1 failed / 7 passed** (the flipped pin reddens — badge rendered DC 18, not 15). Reverted.
- Residue: `git diff` on the data files = exactly the 3 added lines (grep-verified); no mutant residue in either file.

---

## VERIFICATION — RAW NUMBERS PER RUN (scoped only; the full suite was NOT run)

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Directly affected: savePrompt (new falsifier pins) + CharActions.spellDisplay (flipped badge pin) | 2 | 24 | **0** |
| 2 | #1233 landed pins + #1216 flip precedent + save-DC lanes: forcecageService + fleshToStoneService + spellThiefHandler + savePrompt.auto-resolved-save + savePrompt.consumerless-resolution + savePrompt.save-result-attribution | 6 | 109 | **0** |
| 3 | CLA-239 picker pins + RAW-channel handler lanes + CharActions render control: conditionHandler-necroticShroud + celestialRevelationHandler + saveAttackHandler.handle + handle-2 + spend-on-confirm + CharActions.automation | 6 | 110 | **0** |
| 4 | savePrompt siblings + warping_implosion (badge-type twin) + #1233 envelope control: drain-evict + drop-pending + dismiss-detach + log-save-dismissed + retire-echo-detector + savePromptConsequence + warpingImplosionHandler + forcecage-envelope | 8 | 64 | **0** |
| 5 | races.json data consumers (data-edit blast radius): raceBuffService + proficiencyUtils2024 + featureCategories5e + getPreSelectedSpells + featValidation.origin-feat-disk | 5 | 128 | **0** |
| M1 | MUTANT 1 — Aasimar row reverted to pre-migration shape | 1 | 16 | **1** (REDDENS as designed; reverted) |
| M2 | MUTANT 2 — badge lane reverted to spell-DC mapping | 1 | 8 | **1** (REDDENS as designed; reverted) |
| 6 | FINAL consolidated — all 17 affected + control files in one run | 17 | 300 | **0** |

- **Lint:** `npx eslint src/components/char-sheet/CharActions.jsx src/components/char-sheet/CharActions.spellDisplay.test.jsx src/services/automation/common/savePrompt.test.js --max-warnings 0` → CLEAN (exit 0).
- **No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 sites, all benign — unchanged).
- **JSON validity:** both races.json re-parsed clean after the edit AND after the mutant revert.
- **Files changed (exactly 5 — all in-fence):**
  - `public/data/races.json` (step 1 — 1 hunk: 5e Dragonborn Breath Weapon)
  - `public/data/2024/races.json` (step 1 — 2 hunks: Aasimar Necrotic Shroud + Dragonborn Breath Weapon)
  - `src/components/char-sheet/CharActions.jsx` (step 2 — import + badge line)
  - `src/components/char-sheet/CharActions.spellDisplay.test.jsx` (step 2 — pin flip)
  - `src/services/automation/common/savePrompt.test.js` (step 3 — falsifier pins added; savePrompt.js itself ZERO edits)
- **Fence honored:** savePrompt.js ZERO edits (guard blocked); conditionEffects.js (#1236) + spellCalc.js (#1237) in-flight lanes UNTOUCHED; classes.json UNTOUCHED (the Radiance blocker is reported, not fixed — outside the fence); `public/campaigns/**` never touched; git read-only.

## OBSERVATIONS CENSUSED (zero live reach — recorded, not acted)

- **CharActions.jsx:181 non-'ability' passthrough:** 3 feature-lane rows carry `saveDc:'spell_save_dc'` (2024 classes.json — reaction_bonus ×1, reaction_save ×2 types) — none renders a DC badge (`renderAutomationBadges:93` gates on save_attack/warping_implosion), so the string passthrough has zero live render reach. Byte-identical behavior kept (out of this face's scope).
- **savePrompt.js:43 array-first leg stays live** — combat_superiority ×2 author `saveAbility:["STR","DEX"]` (book: "8 + your Strength or Dexterity modifier (your choice)"); pinned at savePrompt.test.js:100. The empty-array edge (`[]` → 8+0+prof) is unchanged by this pass (pre-existing behavior, zero disk rows).
- **savePrompt.js:65 `config.saveType || 'CON'`** — #1216 follow-on 2's OTHER face (prompt-payload saveType default, not the DC resolution). Not in this queue line (the queue names :42). Untouched; S207's batch absorbs it.

## GIT STATE NOTE (for the orchestrator's checkpoint)

Both races.json files were CLEAN in the working tree at pass start (git-status-verified). The working tree carries 181 foreign changed files from other in-flight passes — untouched. My 5 files are git-diff-verified distinct (data: exactly 3 added lines; code: the hunks above).

---

## FOLLOW-ONS (triaged at filing per the Defect Class Charter — REPORT, don't touch)

1. **[BLOCKER→owner/future pass — Class B data + the guard becomes safe] the 5e Radiance of the Dawn fallback dependency + live book-wrong DC:** `public/data/classes.json:2777-2790` "Channel Divinity: Radiance of the Dawn" (Cleric 2) authors NO saveDc/saveAbility → radianceOfDawnHandler.js:20-25's `saveDc ?? 'ability'` synth lands on the CON fallback → rolls **8+CON+prof** (the app's own 2024 twin authors `saveAbility:'WIS'`; the Cleric's spellcasting ability is WIS in both editions — the 5e lane is book-wrong today, the SAME family as the Aasimar face #1238 just fixed). Fix shape: author `saveAbility:'WIS'` on the 5e row (book-verify at that pass — the 2024 twin + the general caster-DC rule are the base cites; classes.json was outside #1238's fence) → then the savePrompt.js:42 guard/retire + the savePrompt.test.js:98 pin flip (#1216 strongest-form precedent, M1-proven falsifier shape already banked in this record) become a zero-regression pass. **Not auto-dispatchable under this dispatch's fence.**
2. **[Observation — display completeness, future pass] CharBonusActions renders NO DC badge for automation rows** (:602-603 — pool + damage only). The Necrotic Shroud direct row (bonus channel) shows no DC badge; its rolled DC is now book-true via the migration. A bonus-channel DC badge (same buildSaveDc alignment) would complete the display-honesty family — owner/future pass.
3. **[Observation — S207 family interaction] the builder envelopes stamp saveAbility via `|| 'WIS'`/`|| 'INT'` tails** (automationInfoBuilder/reaction.js:130, psionic.js:68, attack.js:186; save.js:150's hardcoded WIS getSaveDc) — the lanes #1238's badge alignment consumes (useModalHandlers ohAuto, psionicStrike thrust, builtReaction) ride these tails for rows lacking saveAbility. If S207 guards those tails to honest absence, the consuming DC/badge lanes would see undefined saveAbility — the interaction is recorded here so S207's census sees the downstream readers (buildSaveDc via useModalHandlers:481/:513/:537 + psionicStrikeHandler:205 + bonusAttacksHandler:424).
4. **[Carried — unchanged from #1233/#1216] savePrompt.js:65 `config.saveType || 'CON'`** — S207 batch. Untouched.

---

## SUMMARY OF OUTCOMES

- **(1) LANDED — Class B, 3 rows, book-verified per face.** The URGENT live book-wrong DC (2024 Aasimar Necrotic Shroud direct row: 8+CON+prof → 8+CHA+prof) is fixed; the 2 Dragonborn rows are decoupled from the fallback coincidence (values unchanged, authorship explicit). Markers-only, cold-disk, JSON-valid, exact diff in record.
- **(2) LANDED — badge == rolled DC.** CharActions.jsx:181's 'ability' branch now calls the same buildSaveDc the handler rolls (single source of truth; the display shows what the source computes). The divergence-blessing pin flipped strongest-form (DC 15 vs spell-DC 18 vs fallback 11 — three-way decisive); numeric/no-DC controls byte-identical. CharBonusActions has no DC badge lane (census) — CharActions:181 was the only one.
- **(3) BLOCKED — the dispatch's own conditional fired.** Post-migration census: 8→5 disk rows off the fallback, but the **5e Radiance of the Dawn lane** (classes.json, code-synthesized 'ability') still depends on it — a live row outside the fence. Per the dispatch: NOT guarded, dependency reported with the full trace; the :98 pin stays. The migration falsifiers + decoupling pins landed in savePrompt.test.js (M1-proven).
- **RAW: 8 scoped runs — final 17 files / 300 tests / 0 failed · both mutants red as designed · lint clean (3 files, --max-warnings 0) · no-timers OK · both JSONs valid · 5 in-fence files changed · zero tests deleted-to-pass.**
