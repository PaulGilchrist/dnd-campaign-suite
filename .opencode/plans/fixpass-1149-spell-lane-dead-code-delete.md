# fixpass #1149 — S72: spell-lane dead-code DELETE (owner-ruled #3→DELETE per Class E)

**Status: LANDED** — 2026-12-22. The direct-spell pipeline lane is deleted at the 100%-sure bar, re-verified at CURRENT bytes at removal time. #1104's trace re-derived independently; ZERO contradictions — deletion proceeded.

## 1. The 100%-sure bar — #1104's trace claims → current-bytes verdicts

### Claim A — NEVER ASSEMBLED (all four sheet damage seams are normalize consumers; `weaponType` always stamped → the attack lane is always selected) — **VERDICT: DEAD, confirmed**

- Sole production importer of `directSpellDamageSteps.js`: `steps/index.js:3` (import), consumed only by the removed `selectStepBuilders` spell arm. Re-derived by full-repo census.
- The spell arm's predicate (`isDirectSpellAction`: `type==='spell' || spellType || autoDamageSchool`) was reachable only when `¬isAttackRollAction`. `isAttackRollAction` returns true for ANY action with truthy `weaponType` (index.js:34, pre-deletion).
- `buildNormalizedAttack` (`useAttackDamageResolution.js:524-536`) stamps weaponType UNCONDITIONALLY at :529: `weaponType: isUnarmed ? 'unarmed' : (weaponAttack?.weaponType || 'weapon')` — both ternary arms always produce a non-empty string. Verified at current bytes.
- All four sheet damage seams are normalize consumers (verified at current bytes; the :552-553 comment's line cites have drifted, seams re-located):
  - `CharActions.jsx:298→299` — `normalizeAutoDamage` → `resolveAttackDamage`
  - `CharReactions.jsx:743→744` — `normalizeAutoDamage` → `resolveAttackDamageStandalone`
  - `CharSpecialActions.jsx:735→736` — same
  - `char-spells/CharSpells.jsx:162→163` — same
- Production callers of `buildPipelineForAction`: EXACTLY two — `useAttackDamageResolution.js:504` (standalone) + `:1186` (hook). No other production module calls the router (full-repo grep).
- **The pin**: `useAttackDamageResolution.test.jsx:198-210` fix#344(b) — EXISTS and still says exactly that: "buildNormalizedAttack stamps weaponType UNCONDITIONALLY, so steps/index.js forces the attack lane even for spell-flavoured autoDamage". Ran GREEN unchanged post-deletion (10/10).

### Claim B — NEVER RUN (no step emits 'spell:do'; zero steps execute) — **VERDICT: DEAD, confirmed (double bar)**

- Full-repo grep `'spell:do'`: 3 hits — the sole subscriber (`directSpellDamageSteps.js:144` spellHousekeeping, now deleted), the structure-test fixture (`directSpellDamageSteps-structure.test.js:44`, deleted), and a comment (`useAttackDamageResolution.test.jsx:190`). **ZERO emitters anywhere.**
- `actionPipeline.js:23-28`: `run(initialEvent)` finds the step whose `subscribe === initialEvent`; no match → `break` → zero steps executed.
- Both production `run()` call sites start the chain at `'housekeeping:do'` ONLY — `useAttackDamageResolution.js:508` + `:1188`. The attack lane's housekeeping step subscribes `'housekeeping:do'` (`attackRollHousekeeping.js:77`, registered by `attackRollDamageSteps.js:1`).
- Therefore even a HYPOTHETICALLY assembled spell pipeline would match no subscriber at `'housekeeping:do'` and execute zero steps. `resume()` (`actionPipeline.js:80-86`) resumes from a paused step's emit — reachable only if a spell step had run and paused; impossible per the two bars above.

### Claim C — the caution-flagged twins' LIVE implementations untouched — **VERDICT: UNTOUCHED (read-only verification at current bytes)**

The spell-lane-side CLA-279/fix#1468 twins were dead-lane MIRRORS. Live implementations, each verified present at current bytes and byte-identical (zero diff in my change set):

- **Empowered Evocation**: `execution/damageCalculation.js:100` `computeEmpoweredEvocation` (exported :271; consumed `execution/index.js:39/:1259`, `execution/savePath.js:5/:176`) + `hooks/combat/attackPostProcessing.js:497-498` + `useAttackDamageResolution.js:563-569` (normalize-lane mirror).
- **Blessed Strikes**: `execution/damageCalculation.js:118` `computeBlessedStrikes` (exported :272; `execution/index.js:39`).
- **Elemental Affinity**: `steps/attackRollDamageCalc.js:24-30` (live attack-lane fold).
- **Radiant Soul**: `execution/damageCalculation.js:147` `computeRadiantSoul` (exported :273; `execution/index.js:1261`) + `steps/attackRollDamageCalc.js:37-45` `applyRadiantSoul` + `:58-66` `markRadiantSoulUsed` (called :110).
- `attackRollBonuses.js`: weapon-only rider gate `isSpellAttackContext` :520/:578 intact.
- Byte-identity: `git status`/`git diff` — ZERO modifications to `attackRollDamageCalc.js`, `execution/index.js`, `damageCalculation.js`, `attackRollBonuses.js` from this pass; all control runs green (below).

**#1148-foreignness note**: the dispatch states `attackRollBonuses.js` carries concurrent #1148 edits. At my verification window (19:0x–19:2x EST) the file had **ZERO uncommitted diff** — #1148's edits had not landed on disk at read time (or live in another worktree). Foreign to this pass either way: not attributed, not reverted, read-only verification only. A concurrent-lane write WAS observed live mid-pass: `class-fighter-rogue/executeAttackRider.js` (#1150) acquired an `M` during the pass and carries the pass's only lint warning (see §4).

### Claim D — zero production importers of the five dead modules — **VERDICT: re-derived**

- `directSpellDamageSteps.js` importers: `steps/index.js:3` ONLY (production) + `steps/index.test.js:94` vi.mock (migrated with the pass). Everything else repo-wide is COMMENT-ONLY (census in §5 F1).
- No orphaned shared imports after deletion:
  - `steps/features/index.js` (`featureModules`) — second consumer `attackRollPostDamage.js:10` (attack lane, live) → survives.
  - `choiceStorage.js` — 8+ live consumers (elementalAffinityHandler, fiendishResilienceHandler, rulesFactory, applyDamage, automationPassives, attackRollDamageCalc, …).
  - `postCastRiderService.js` `getEmpoweredEvocation*` — live in `attackPostProcessing.js:497-498` + `useAttackDamageResolution.js:564-565`.
  - `diceRoller` / `logService` / `useRuntimeState` — ubiquitous.
  - `observers.js` — lane-agnostic (`damage:rolled`/`sneak:applied`/`damage:applied` are all attack-lane events); no spell-specific observer orphaned.

## 2. Deletion manifest

**Deleted (8 files, 1,613 lines):**

| File | Lines |
|---|---|
| `src/services/combat/steps/directSpellDamageSteps.js` | 309 — `buildDirectSpellDamageSteps` + the 6 steps (spellHousekeeping / spellContext / spellRollDamage / spellFeatureRiders / spellOverchannel / spellProceedToDamage) + the 4 dead-lane twin mirrors |
| `directSpellDamageSteps-cla120-empowered-evocation.test.js` | 117 |
| `directSpellDamageSteps-context.test.js` | 265 |
| `directSpellDamageSteps-overchannel.test.js` | 302 |
| `directSpellDamageSteps-radiantSoul.test.js` | 227 |
| `directSpellDamageSteps-riders.test.js` | 157 |
| `directSpellDamageSteps-rolling.test.js` | 170 |
| `directSpellDamageSteps-structure.test.js` | 66 |

**Edited (2 files):**

| File | Diff | What |
|---|---|---|
| `src/services/combat/steps/index.js` | +29/−11 | import removed; dead `isDirectSpellAction` helper removed; spell arm removed; **S72 deletion record added in the buildGenericSteps precedent shape** (index.js:37-57); the generic-lane history record annotated (its `isDirectSpellAction` + `directSpellDamageSteps.js:126/:142` cites now point at deleted code — addendum marks the attack-lane absorption as the SURVIVING one) |
| `src/services/combat/steps/index.test.js` | +41/−26 | honest pin migration (see §3) |

No other files touched. Pre-existing foreign `M`s in `steps/` (`attackRollPostDamage.js`, `attackRollDamageSteps-featureDamage.test.js`) were already modified before this pass — not mine, not reverted.

## 3. Pin handling (with evidence — never delete-to-pass silently)

- **fix#344(b) pin** (`useAttackDamageResolution.test.jsx:198-210`): UNCHANGED — it is not a dead-lane blessing; it PROVES the attack-lane forcing (the removal's first bar). Ran green unchanged (10/10). Its :190-191 comment cites `directSpellDamageSteps.js:109` (a cite that was ALREADY drifted — the real subscribe was :144) and now references a deleted file → logged as follow-on F1 (out-of-fence file).
- **index.test.js — the 4 spell routing rows**: FLIPPED `'spell'` → `'none'` with the EXACT same action bytes (`{type:'spell'}`, `{spellType}`, `{autoDamageSchool}`, `{damage + autoDamageSchool}`). These are the deletion's FALSIFIERS, not silent deletions: each former spell shape now provably assembles ZERO steps. The header's 2026-12-22 pass record states this explicitly.
- **index.test.js — spellBuilder spy + `vi.mock('./directSpellDamageSteps.js')`**: removed WITH the module (a mock of a deleted module is itself dead code; the no-dead-code law).
- **The 7 dead-lane test files**: deleted WITH their module — each imported only `buildDirectSpellDamageSteps` (import census verified per file); no live-lane pin lived in any of them (the live twins own their own lanes: `attackRollDamageCalc-radiantSoul.test.js`, `attackRollDamageCalc-cla120-empowered-evocation.test.js`, `damageCalculation*.test.js` — all green unchanged).
- **index.test.js header census + old→new map**: updated — routing-table census now records the spell arm as REMOVED with the two-bar reason; the #1048 history entry's structure-test cite annotated as deleted-with-the-lane.

## 4. RAW numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| Baseline (pre-deletion) | `src/services/combat/steps/` | 53 | 628 | 0 |
| Post-deletion family | `src/services/combat/steps/` | 46 | 566 | 0 |
| Live control | `spellCastService/execution/` | 57 | 488 | 0 |
| Live control | `steps/attackRollDamageCalc*` | 3 | 12 | 0 |
| Canary | `execution/earlyReturns-generic.test.js` | 1 | 5 | 0 |
| Pin control | `useAttackDamageResolution.test.jsx` (fix#344(b)) | 1 | 10 | 0 |
| Hook family | `useAttackDamageResolution*` (owns both router call sites) | 30 | 198 | 0 |

Delta accounting: −7 files / −62 tests = exactly the 7 deleted test files (index.test.js keeps its 2 tests, rows migrated). Every control ran UNCHANGED green.

**Lint** (`npm run lint`, full): 1 warning — `class-fighter-rogue/executeAttackRider.js:355` complexity 18/15. **FOREIGN TRANSIENT**: that file is #1150's in-flight lane (S74, MUST NOT TOUCH); it acquired an uncommitted `M` DURING this pass (observed live). Not attributed, not fixed. My touched files: `npx eslint index.js index.test.js --max-warnings 0` → **CLEAN**.

**no-timers guard**: OK — 53 timer sites, all benign UI categories (deletion-only diff adds none).

## 5. Follow-ons triaged per the charter

- **F1 — Class D (log/comment honesty), S64 family**: comment-only stale cites to the deleted `directSpellDamageSteps.js` in OUT-OF-FENCE files: `useAttackDamageResolution.test.jsx:190-191` · `attackRollDamageCalc.js:75` · `execution/damageCalculation.js:137` · `damageCalculation.test.js:8` · `damageCalculation-cla120.test.js:18` · `attackRollDamageCalc-radiantSoul.test.js:18` · `attackRollDamageCalc-cla120-empowered-evocation.test.js:14/:20` · `spellSectionUtils.js:141` · `spellSectionUtils.potent-spellcasting.test.js:8` · `turnStartEffects_additional.test.js:22/:132`. All comments — zero behavioral impact. Rides the S64 stale-prose sweep (or a dedicated Class D mop-up); NOT auto-dispatchable from this pass (fence).
- **F2 — Class D (prose), docs family**: `docs/test-setup-playbook.md:242` ("Spell lane deliberately NOT source-marked") + `:431` ("Blessed Strikes cantrip +WIS fold at directSpellDamageSteps") still describe the deleted lane as live. The 2026-12 archive playbook copies are historical — leave. Rides playbook maintenance.
- **F3 — informational (orchestrator)**: the #1148-foreignness note (§1 Claim C) + the live-observed #1150 mid-pass write to `executeAttackRider.js` (the pass's only lint warning). No action from this pass.
- **ZERO** Class A / B / C / E follow-ons from this pass. **ZERO** owner short-list items (the adjudication was landed: #3→DELETE; nothing new required owner input).

## 6. Law compliance

- JavaScript/ES modules; no new code beyond comments + test-fixture migration; no backward-compat branches (no tombstone shim — the index.js inline record IS the precedent shape, per the buildGenericSteps removal); no silent fallbacks; no timers; deletion COMPLETE — no orphaned imports, no half-removed registration (the router, its helper, its mock, and its routing rows all moved together).
- Fences honored: `attackRollBonuses.js` read-only (verified, zero diff at read time); `executeAttackRider.js` untouched; `execution/index.js` + `attackRollDamageCalc.js` + `damageCalculation.js` untouched (byte-identity proven); #1144/#1145 uncommitted sets untouched; `spellCalc.js`, data files, `public/campaigns/**` untouched. No subagents spawned. Git read-only. Scoped vitest only — full suite left to the orchestrator's checkpoint sweep (stacking on sweep #154's green baseline).
