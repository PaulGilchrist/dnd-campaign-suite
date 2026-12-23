# fixpass #1242 — S216: 5e Radiance of the Dawn WIS authoring + B5-13 guard completion attempt (SEQUENCE: author first, guard second)

**Executor:** LOCAL subagent (leaf), fixpass #1242. **Date:** 2026-12-23.
**Queue line:** `.opencode/plans/test-maintain-bugs.md` S216 (#1238's follow-on 1 — the guard-blocker + the S211 sequence completion).
**Predecessor records read at current bytes:** `.opencode/plans/fixpass-1238-races-saveability-migration.md` (the blocker trace — radianceOfDawnHandler.js:20-25 `saveDc ?? 'ability'` synth → `|| 'CON'` fallback → 8+CON+prof book-wrong; the 2024 twin authors WIS; the M1-proven falsifier shape; the blocked-guard precedent) + `.opencode/plans/fixpass-1233-savedc-family.md` (face (a)'s general caster-DC adjudication — PHB'14 p.205).
**LEAF EXECUTOR:** no subagents, git read-only, scoped vitest only, campaign data untouched, full suite NOT run. Class B authoring under the standing authorization; the guard attempt under B5-13.

---

## COLD-DISK GATE (pre-edit, binding)

`curl -s --max-time 2 http://localhost:80/` → **HTTP 000, curl exit 7 (connection refused — no listener)** — cold-disk verified BEFORE the data edit. The authoring proceeded.

---

## SEQUENCE STATUS

| Step | Verdict |
|---|---|
| **(1) AUTHOR — `saveAbility: "WIS"` on the 5e Radiance row** | **LANDED** — book-verified (the 2014 PHB Channel Divinity DC rule + PHB'14 p.205 + the in-app 2024 twin), markers-only (+1 line), JSON-valid, cold-disk. The live roll flips 8+CON+prof (book-wrong) → **8+WIS+prof (the book face)**; falsifier pin added + mutant-proven (M1). |
| **(2) GUARD — savePrompt.js:42 B5-13 guard + :102 pin flip** | **BLOCKED — NOT GUARDED, per the dispatch's own binding conditional** ("If ANY dependency survives the re-census → do NOT guard; report the dependency"). The re-census: ZERO disk-row dependencies + ZERO code-synth dependencies survive (all verified at current bytes) — but **ONE contract-pin dependency survives: the out-of-fence seam-parity pin at radianceOfDawnHandler.test.js:692-720**, which pins the PRE-authoring 5e row shape (no saveAbility → CON 9) through the fallback. The guard was applied as an EMPIRICAL PROBE and reddened exactly that pin (:708 `toBe(9)` → sentinel 10) plus the in-fence :102 pin — then **savePrompt.js was reverted to ZERO edits** (git-diff-verified empty; the #1238 precedent). The :102 pin STAYS UNEDITED (flipping it without the guard would assert a refusal that does not exist). |

The sequence held: authoring landed first (the guard probe confirmed the authored row is guard-independent — the falsifier passes WITH the guard active), then the census fired the conditional and the guard was withheld. Guard-before-authoring would have regressed the live lane to the error sentinel; the authoring makes the guard zero-regression for EVERY production path and every in-fence test — the sole survivor is one out-of-fence fixture that must migrate with this authoring (AGENTS.md no-backward-compat law: "test fixtures that pin a legacy shape are updated with the migration") but sits outside this dispatch's fence.

---

## (1) AUTHOR — book cites + exact diff

### Book verification (re-cited this pass)

| # | Cite | Text | Source |
|---|---|---|---|
| 1 | **2014 PHB Cleric — Channel Divinity class feature rule** (the feature's OWN DC rule) | "Some Channel Divinity effects require saving throws. When you use such an effect from this class, **the DC equals your cleric spell save DC**." | jsigvard.com 2014 PHB Cleric full transcription (FETCHED this pass) |
| 2 | **The app's own 5e Cleric entry** — `public/data/classes.json:1637` (Cleric Spellcasting) | "**Wisdom is your spellcasting ability for your cleric spells** … You use your Wisdom modifier when setting the saving throw DC for a cleric spell you cast … **Spell save DC = 8 + your proficiency bonus + your Wisdom modifier**" | disk data at current bytes (in-app base cite) |
| 3 | **General caster-DC rule — PHB'14 p.205** (per #1233 face (a)'s adjudication, re-cited) | "The DC to resist one of your spells equals **8 + your spellcasting ability modifier + your proficiency bonus** + any special modifiers" + "The spell specifies the ability that the **target** uses for the save" — the book grants the CASTER's spellcasting ability to the DC, never a fixed ability score | #1233's 8-source verification (DDB Basic Rules 2014 FETCHED + archive.org full-PHB djvu + rpg.stackexchange ×3 byte-identical) |
| 4 | **2014 PHB Radiance of the Dawn feature text** | "…each hostile creature within 30 feet of you must make a **Constitution** saving throw. A creature takes radiant damage equal to 2d10 + your cleric level on a failed saving throw, and half as much damage on a successful one." — the TARGET's save is CON; the feature names NO DC ability of its own → the Channel Divinity DC rule (cite 1) governs | pocketdm + jsigvard + dndroll.wikidot + thegamer transcriptions (all byte-agreeing, FETCHED this pass) + the app's disk description at classes.json:2780 (verbatim match) |
| 5 | **The app's own 2024 twin** — `public/data/2024/classes.json` Light Domain "Radiance of the Dawn" automation (verified at current bytes this pass; #1240's in-flight file — READ-ONLY cite) | `saveType:'CON'` + `saveDc:'ability'` + **`saveAbility:'WIS'`** — the app's own book-true authoring of the same feature in the other ruleset | disk data at current bytes |

**Conclusion:** the Radiance DC face = the cleric's spell save DC = 8 + prof + **WIS** (cites 1+2+3 converge; the feature names only the target's save — CON, which `saveType` keeps unchanged). The 5e lane rolled **8+CON+prof** — a live book-wrong DC, the SAME family as #1238's Aasimar face.

### Exact diff (markers-only — ONE added line, nothing else touched)

```diff
--- a/public/data/classes.json (5e — Cleric → "Light" subclass (:2630) → level 2 → "Channel Divinity: Radiance of the Dawn" (:2777))
@@ :2786
                     "saveType": "CON",
+                    "saveAbility": "WIS",
                     "shape": "emanation_30ft",
```

`git diff --stat`: classes.json **+1 insertion, 0 deletions** (blob `b01c74cbb`). The row still authors NO `saveDc` — the handler's `saveDc ?? 'ability'` synth (radianceOfDawnHandler.js:24, out of fence) stays and now rides the authored face: `{ ...auto, saveDc: 'ability' }` carries `saveAbility:'WIS'` → `buildSaveDc` rolls **8+WIS+prof**. JSON validity: re-parsed clean after the edit AND after the mutant revert. Field order mirrors the 2024 twin (saveType → saveAbility; the 5e row has no saveDc between them).

### Behavior change (the point of the pass)

- **5e Channel Divinity: Radiance of the Dawn (Cleric 2 — LIVE, pressable):** rolled DC 8+CON+prof (CON fallback, BOOK-WRONG) → **8+WIS+prof (the book face)**. Falsifier-proven: the disk-canon pin at savePrompt.test.js:243-273 runs the handler's EXACT input shape (`{ ...row, saveDc: row.saveDc ?? 'ability' }`) through the real `buildSaveDc` — WIS→5/prof 3 → 16; `getAbilityModifier` called with 'WIS', never 'CON'.
- **The 2024 twin:** byte-unchanged (already WIS). **Routing census: invisible** — no row added/removed, no type changed; the handler registration (index.js:424) and the `radiance_of_dawn` dispatch are untouched.

---

## (2) GUARD — RE-CENSUS → BLOCKED (the dispatch's conditional fired on a contract-pin dependency)

### Disk-row census (re-run this pass, recursive, public/data/**)

49 `saveDc:'ability'` blocks total → **5 off-fallback** (no `saveAbility`) + 44 authored. The 5 (matches #1238 exactly):

| Row (census path) | Lane that keeps it off the fallback (re-verified at current bytes this pass) |
|---|---|
| avenging_angel (5e classes.json `$[6].subclasses[2].class_levels[4]` + 2024 classes.json `$[6].majors[3].features[3]`) | avengingAngelHandler.js:189 hardcodes `buildSaveDc({ saveDc:'ability', saveAbility:'Charisma' }, …)` — the disk row never reaches the branch |
| reaction_damage (2024 classes.json `$[5].majors[0].features[0]` — Hand of Harm) | reactionDamageHandler.js:809 stamps `saveAbility` (Monk→WIS, else CON) BEFORE buildSaveDc at :810; bonusAttacksHandler.js:683/:690 stamp `|| 'WIS'` on both RAW branches |
| resilient_sphere (5e spells.json `$[262]` + 2024 spells.json `$[256]`) | resilientSphereService.js:21/:31 (path: `rules/features/` — #1238 cited `rules/spells/`, minor drift) synthesizes a NUMERIC saveDc envelope; resilientSphereHandler.js:167's buildSaveDc receives the numeric branch, never the disk block |

The **5e Radiance row is absent from BOTH census lists by design** (it authors no `saveDc` — the dependency was code-synthesized). After this authoring its synthesized input carries `saveAbility:'WIS'` → **the last code-synth dependency is cleared**. The disk-row census is unchanged at 5 (my row was never in it).

### Code-synth census (every `saveDc:'ability'` producer in src/, non-test)

`radianceOfDawnHandler.js:24` is the ONLY `?? 'ability'` producer — now fed an authored face. Every other synth site authors `saveAbility` alongside (verified at current bytes): versatileTricksterHandler.js:91 (DEX) · celestialRevelationHandler.js:130-131 (CHA — the CLA-239 picker lane) · tempTeleportHandler.js:223 (WIS hardcoded) · avengingAngelHandler.js:189 (Charisma hardcoded) · rules-fightingStyles.js:226-227 (`['STR','DEX']`) · postCastRiderService.js:126-127 (CHA).

### THE BLOCKER — the out-of-fence seam-parity pin (radianceOfDawnHandler.test.js:692-720)

- **What it pins:** `makeAction({ saveDc: undefined, saveAbility: undefined })` — the PRE-authoring 5e disk shape (the test's own comment: "The real 5e classes.json Radiance row carries NEITHER saveDc NOR saveAbility") — with asymmetric stats (WIS +2 / CON −2, prof 3) so the DC is discriminating: **expects 9 = 8+CON−2+prof — the CON-fallback face** — on BOTH seams (modal announce :708 + confirm resolution :717-718), and asserts the error-path console line never fires (:719).
- **Why it survives:** after this authoring the shape it pins matches NO disk row (the 5e row now authors WIS) — but the fixture is synthetic and hardcodes the old shape. Under the B5-13 guard the row resolves to the sentinel **10 + console.error**, reddening :708 (`toBe(9)`) and the confirm-leg expectations. The file is **OUTSIDE this dispatch's fence** (fence: classes.json + savePrompt.js + savePrompt.test.js ONLY) — the fixture cannot be migrated here.
- **Empirical proof (the guard probe):** the exact B5-13 guard shape below was applied to savePrompt.js and the two contract-owner files run: **2 failed / 41 passed (43)** — the in-fence :105 pin ("defaults to CON ability", flips WITH the guard) + the out-of-fence seam-parity pin (:708). **The #1242 falsifier PASSED under the guard** (the authored row is guard-independent — the authoring did its job). The probe was then REVERTED: `git diff -- src/services/automation/common/savePrompt.js` → **EMPTY (zero edits, the #1238 precedent)**; both files re-ran green (51/51 in the consolidated batch 1).
- **Charter triage:** the seam-parity pin is a PINNED INTENTIONAL CONTRACT (its comment states the invariant: both seams must feed buildSaveDc the SAME coerced input) — Class A excludes pinned contracts from auto-force ("report them"), and the dispatch's conditional forbids guarding past a surviving dependency. REPORT, do not force.

### The guard shape withheld (banked for the follow-on — exact, ready to land)

```js
// savePrompt.js buildSaveDc, the `auto.saveDc === 'ability'` branch (:41-47):
if (auto.saveDc === 'ability') {
    // No-fallback law (charter Class A — B5-13): the retired `|| 'CON'` tail
    // fabricated a Constitution face for any 'ability' row that named none —
    // silently rolling book-wrong DCs (5e Radiance of the Dawn: 8+CON+prof
    // against the book's 8+WIS+prof; #1233/#1238/#1242 census). Every live
    // producer now AUTHORIZES saveAbility — a typeless row is corrupt-only:
    // refuse LOUDLY with this function's own error-sentinel idiom (:57-58),
    // zero writes (pure computation — nothing to write).
    if (!auto.saveAbility) {
        console.error(`[buildSaveDc] automation "${auto.type || 'unknown'}" declares saveDc 'ability' but authors no saveAbility — refusing to fabricate a CON default.`);
        return 10;
    }
    let ability = auto.saveAbility;
    if (Array.isArray(ability)) ability = ability[0];
    const abilityBonus = getAbilityModifier(playerStats.abilities, ability);
    const prof = playerStats.proficiency || 0;
    return 8 + abilityBonus + prof;
}
```

The array-first leg (:43) stays live (combat_superiority rows author `['STR','DEX']` — pinned at savePrompt.test.js:107). The empty-array edge (`[]` → `ability[0]` undefined) is unchanged (pre-existing, zero disk rows, out of scope — #1238's record).

---

## Pins flipped/added (strongest form — never delete-a-test-to-pass)

| # | File | Action |
|---|---|---|
| 1 | savePrompt.test.js:243-273 | **ADDED** — the #1242 falsifier (disk-canon at radianceOfDawnHandler's consumer seam): structural leg (the disk row authors `saveAbility:'WIS'`; exactly ONE Radiance row in the 5e file) + behavioral leg (the handler's EXACT synth input `{ ...row, saveDc: row.saveDc ?? 'ability' }` through the real buildSaveDc → 16 = 8+5+3; called with 'WIS', never 'CON'). **Mutant-proven (M1).** |
| 2 | savePrompt.test.js:105 ("defaults to CON ability when saveAbility is not set" — the dispatch's ":98 pin", line-drifted by #1238's +4-line import hunk) | **KEPT UNEDITED** — the guard is blocked; flipping it now would assert a refusal that does not exist (the probe proved the flip direction: it reddens under the guard). #1238 precedent: kept with evidence until the guard lands. |
| 3 | savePrompt.test.js:178-184 (the #1238 block's stale comment) | **COMMENT ACCURACY** — "guarding is blocked until that row migrates" → the row IS authored (#1242); the surviving blocker is renamed: the out-of-fence seam-parity pin. |
| 4 | savePrompt.test.js:30-32 | **ADDED** — the `classes5e` import (disk-canon, #1238's races-import idiom). The 2024 twin is cited in comments/record but NOT imported — 2024/classes.json is #1240's in-flight file; no test coupling to their concurrent edits. |
| — | savePrompt.js | **ZERO edits** (guard probe applied + reverted; git-diff-verified empty). |

**Mutant (pin strength proven, reverted, residue-grep clean):**
- **M1:** the 5e Radiance row reverted to the pre-authoring shape (saveAbility removed; `git diff` → EMPTY confirmed the revert) → savePrompt.test.js **1 failed / 16 passed (17)** — the falsifier reddens (structural leg first: `saveAbility` undefined ≠ 'WIS'); everything else green. Reverted (saveAbility re-added at the identical location; JSON re-validated; diff back to exactly +1, blob `b01c74cbb`). No mutant residue.

---

## VERIFICATION — RAW NUMBERS PER RUN (scoped only; the full suite was NOT run)

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Directly affected + #1238's landed pins + the blocker-evidence file: savePrompt (new falsifier; :105 pin kept) + radianceOfDawnHandler (the seam-parity owner — GREEN, unguarded) + CharActions.spellDisplay (badge alignment) | 3 | 51 | **0** |
| 2 | #1233 save-DC lanes + savePrompt siblings: forcecageService + fleshToStoneService + spellThiefHandler + auto-resolved-save + consumerless-resolution + save-result-attribution | 6 | 109 | **0** |
| 3 | CLA-239 picker pins + RAW-channel handler lanes: conditionHandler-necroticShroud + celestialRevelationHandler + saveAttackHandler.handle + handle-2 + spend-on-confirm + CharActions.automation | 6 | 110 | **0** |
| 4 | savePrompt siblings + warping_implosion (badge-type twin) + forcecage envelope: drain-evict + drop-pending + dismiss-detach + log-save-dismissed + retire-echo-detector + savePromptConsequence + warpingImplosionHandler + forcecageHandler | 8 | 89 | **0** |
| M1 | MUTANT 1 — the 5e Radiance row reverted to the pre-authoring shape | 1 | 17 | **1** (REDDENS as designed; reverted; JSON re-validated) |
| P | GUARD PROBE (evidence, reverted) — the B5-13 guard shape applied: the two contract-owner files | 2 | 43 | **2** (the in-fence :105 pin + the OUT-OF-FENCE seam-parity pin :708 — the dependency map; the #1242 falsifier PASSED under the guard; probe reverted, savePrompt.js diff EMPTY) |
| 5 | FINAL consolidated — all 23 affected + control files in one run | 23 | 359 | **0** |

- **Lint:** `npx eslint src/services/automation/common/savePrompt.test.js src/services/automation/common/savePrompt.js --max-warnings 0` → CLEAN (exit 0).
- **No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 sites, all benign — unchanged).
- **JSON validity:** classes.json re-parsed clean after the edit AND after the mutant revert.
- **Files changed (exactly 2 — all in-fence):**
  - `public/data/classes.json` (step 1 — 1 hunk: the 5e Radiance row, +1 line)
  - `src/services/automation/common/savePrompt.test.js` (step 1 falsifier + comment accuracy + import; +115 vs HEAD = #1238's pre-existing +66 + this pass's +49)
- **Fence honored:** savePrompt.js ZERO edits; radianceOfDawnHandler.test.js + radianceOfDawnHandler.js UNTOUCHED (the blocker is reported, not fixed); #1240's lanes (spells.json ×2 + 2024/classes.json) UNTOUCHED (the 2024 twin cited read-only); #1241's lanes (conditionEffects.js + comment-accuracy files) UNTOUCHED; `public/campaigns/**` never touched; git read-only.

## GIT STATE NOTE (for the orchestrator's checkpoint)

HEAD `9c3e252b6`. At pass start: `public/data/classes.json` CLEAN · `savePrompt.js` CLEAN · `savePrompt.test.js` carried **#1238's pre-existing UNCOMMITTED changes (+66 — the races falsifier pins + imports)** — preserved verbatim, my hunks stack on top (+49). `public/data/2024/classes.json` was dirty at pass start (#1240's in-flight lane) — untouched. The working tree carries other in-flight passes' changes — untouched; my 2 files are git-diff-verified distinct.

---

## FOLLOW-ONS (triaged at filing per the Defect Class Charter — REPORT, don't touch)

1. **[Class A auto-dispatch SHAPE — fence-blocked] the guard completion (the S211 sequence's remaining leg):** extend the fence to `radianceOfDawnHandler.test.js` and land ALL THREE in one pass: (a) migrate the seam-parity fixture (:692-720) to the POST-authoring disk shape — `makeAction({ saveDc: undefined })` (the base fixture's `saveAbility:'WIS'` rides through; mirrors the current 5e row: no saveDc + WIS) → modal-announce DC **13** (8+WIS 2+prof 3; the asymmetric WIS+2/CON−2 stats now discriminate: CON-fallback 9 AND sentinel 10 both fail) + the confirm-leg expectations (raw 9 vs DC 13 → FAILED → full damage 20; or re-roll to raw 20 → success → half 10 — the seam-parity INVARIANT holds either way); (b) land the guard — the EXACT shape is banked above (validated by the probe: zero regression on every other path; the falsifier passes under it); (c) flip the savePrompt.test.js:105 pin strongest-form — sentinel 10 + console.error + ZERO ability lookups (decisive against the old CON face 13 AND a silent-0 fabrication 8); #1216/#1238 precedent, M1-proven falsifier shape banked. NOT auto-dispatchable under THIS dispatch's fence (the seam-parity pin is the out-of-fence surviving dependency the conditional named).
2. **[S207 family — observation] reactionDamageHandler.js:809's stamp tail** `auto.saveAbility || (playerStats.class?.name === 'Monk' ? 'WIS' : 'CON')` — a sibling silent-fabrication tail (CLA-158): it stamps BEFORE buildSaveDc so it never reaches the :42 fallback, but it is the same Class A family for the S207 census. Untouched (the queue names :42 only).
3. **[Carried — unchanged from #1233/#1238] savePrompt.js:65 `config.saveType || 'CON'`** — S207 batch. Untouched.
4. **[Carried — #1238 follow-on 3, unchanged] the builder envelopes stamp saveAbility via `|| 'WIS'`/`|| 'INT'` tails** (automationInfoBuilder/reaction.js:130, psionic.js:68, attack.js:186; save.js:150's hardcoded WIS) — S207's census must see the downstream readers (buildSaveDc via useModalHandlers:481/:513/:537 + psionicStrikeHandler:205 + bonusAttacksHandler:424).
5. **[Observation — #1238 follow-on 2, unchanged] CharBonusActions renders NO DC badge for automation rows** — display-completeness family; owner/future pass.

---

## SUMMARY OF OUTCOMES

- **(1) LANDED — Class B, 1 row, book-verified.** The 5e "Channel Divinity: Radiance of the Dawn" live book-wrong DC (8+CON+prof) is fixed to the book face **8+WIS+prof** — the 2014 PHB Channel Divinity rule ("the DC equals your cleric spell save DC") + PHB'14 p.205 (#1233 face (a)) + the app's own Cleric entry + the app's own 2024 twin all converge on WIS. Markers-only (+1 line), cold-disk, JSON-valid, falsifier-pinned at the handler's consumer seam, mutant-proven. The post-migration fallback census: the Radiance code-synth dependency — the LAST one #1238 named — is cleared.
- **(2) BLOCKED — the dispatch's own conditional fired on a contract-pin dependency.** Re-census at current bytes: ZERO disk-row dependencies (the 5 rows lane-verified) + ZERO code-synth dependencies — but the **out-of-fence seam-parity pin (radianceOfDawnHandler.test.js:692)** survives: it pins the PRE-authoring 5e shape through the CON fallback (DC 9, discriminating stats). The guard probe proved the dependency empirically (2 failed / 41 passed — the :105 pin + the seam-parity pin; the falsifier PASSED under the guard), then savePrompt.js was reverted to ZERO edits. The :105 pin stays unedited. The complete guard shape + the fixture-migration fix shape are banked in this record for the fence-extended follow-on (Class A auto-dispatch shape).
- **RAW: 6 scoped runs + 1 mutant + 1 guard probe — final 23 files / 359 tests / 0 failed · mutant red as designed · lint clean (2 files, --max-warnings 0) · no-timers OK · JSON valid · 2 in-fence files changed · zero tests deleted-to-pass · savePrompt.js zero edits.**