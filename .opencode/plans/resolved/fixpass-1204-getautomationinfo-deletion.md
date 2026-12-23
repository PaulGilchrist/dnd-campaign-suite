# fixpass #1204 — S137: getAutomationInfo split + dead-chain comment residuals

**Dispatch:** S137 program-queue line (.opencode/plans/test-maintain-bugs.md:32) — the SPLIT of #1181's face-[d] bundle, SELF-ADJUDICATED per the owner's standing rule (trace complete, split mechanical, approved). Executes #1181's record (.opencode/plans/resolved/fixpass-1181-dead-chains.md, face-[d] + F-1/F-2/F-3) for immediate execution.
**Authority:** LEAF EXECUTOR (no subagents, git read-only, scoped vitest only, never touch campaign data). Charter: Class E (dead-code delete, honest pin handling) + Class D comment residuals.
**Date:** 2026-12-23.
**Verdicts:** [a] getAutomationInfo DEAD → DELETED + facade lane slimmed (identity pin kept) + orphaned import deleted · [b] all comment residuals aligned · buildAttackInfo re-export chain re-verified LIVE → KEPT.

---

## Re-verified dead-bar evidence (current bytes, at execution — not at trace time)

Repo-wide content-grep `getAutomationInfo` (ripgrep, .gitignore-respecting — covers src/, server/, public/, all tests): **24 matches across 6 files**, every consumer classified:

| File | References | Classification |
|---|---|---|
| `.opencode/plans/test-maintain-bugs.md:32` | queue line | plan file — not code |
| `.opencode/plans/resolved/fixpass-1181-dead-chains.md` | trace record | plan file — not code |
| `src/services/combat/automation/automationService.js:171` | the definition | **DELETED** |
| `automationService.core.test.js:11-15/:23` (prose) + `:68` (EXPECTED_SURFACE pin) | pin + family-split prose | **PIN MIGRATED + prose aligned** |
| `automationService.buildAttackInfo.test.js` (8 refs) | facade-test lane | **SLIMMED** (dead describes deleted, live identity pin kept) |
| `automationInfoBuilder/class-feature-handlers.js:64/:71` | prose cites | **ALIGNED** |

- **ZERO production consumers.** No consumer appeared since #1181's trace — the reference list is IDENTICAL to face-[d]'s record.
- **No dynamic access:** core.test.js's identity loop iterates `Object.entries(service)` but only checks re-export identity against sub-module namespaces (getAutomationInfo was a LOCAL function, in no submodule); no string-literal dispatch anywhere in the grep.
- **Post-deletion grep:** only deletion-record comments remain; zero code references in src/ + server/.
- Bar HELD → deletion proceeded.

## Deletions (each with its why)

1. **`getAutomationInfo` function** (`automationService.js`, was :171-179). WHY: zero production callers repo-wide (table above); facade-test-only surface — the original S65 claim, TRUE for this half (#1181's bundle bar failed only on the re-export half, which the orchestrator's SPLIT ruling separates). Inline deletion record left at the site (S137 block).
2. **Orphaned `import { buildAttackInfo } from './automationInfoBuilder.js'`** (`automationService.js:1`). WHY: its SOLE consumer was getAutomationInfo (:175 called it); the surviving re-export is a standalone `export ... from` that does not use the local binding. No-dead-code law: deletion is COMPLETE, no orphaned imports. Precedent: #1181 S65[c] deleted the identical orphaned import from automationPassives.js.
3. **Facade-lane describes (3)** — `automationService.buildAttackInfo.test.js`:
   - `'getAutomationInfo – guard battery'` (honest-null battery over 10 unbuildable input shapes)
   - `'getAutomationInfo – builder delegation'` → the transparency test (envelope passthrough + wiring bytes via the facade)
   - `'getAutomationInfo – array automation scan'` (first-truthy-half-wins + unbuildable-half skipping)
   WHY: each blessed the DELETED function exclusively — the Class E outcome, recorded (each listed with its reason in the rewritten file header), not silently dropped. The lane did NOT exist solely to bless the dead facade — it also held the live re-export identity pin → the file is KEPT, slimmed to that pin (per #1181 F-1: "KEEP the re-export + its identity pin").
4. **EXPECTED_SURFACE `'getAutomationInfo'` entry** (`automationService.core.test.js:68`). WHY: the exact-surface test (`Object.keys(service)` toEqual) pinned the dead facade's EXISTENCE — honest migration WITH evidence record inline (same handling as the S65[c] getPassiveBuffs pin; the remaining local entries stay pinned).

## Kept buildAttackInfo chain — verification at current bytes

| Link | Current bytes | Status |
|---|---|---|
| Re-export | `automationService.js:1` — `export { buildAttackInfo } from './automationInfoBuilder.js'` | LIVE — kept |
| Production consumer | `rules-fightingStyles.js:4` — `import { buildAttackInfo } from '../combat/automation/automationService.js';` | LIVE — kept |
| Consumer site 1 | `rules-fightingStyles.js:258` — inside `addFightingStyleFeatFeatures` (2024 fighting-style-feat benefit filter, `passive_buff`/`passive_rule` gate) | LIVE |
| Consumer site 2 | `rules-fightingStyles.js:289` — inside `addBackgroundFeatures` (2024 background-automation filter) | LIVE |
|getPlayerStats 2024 lane | `rules.js:506` `is2024` gate → `:507 addBackgroundFeatures` + `:510 addFightingStyleFeatFeatures` | LIVE |
| Identity pin | `automationService.buildAttackInfo.test.js` — `buildAttackInfoViaService` toBe `buildAttackInfo` (kept, re-described as `'buildAttackInfo re-export'`) | GREEN (1/1) |
| EXPECTED_SURFACE entry | `'buildAttackInfo'` stays (comment aligned: identity owned by the sibling lane, consumer cited) | GREEN (8/8) |

Chain did NOT drift — #1181's face-[d] bar-trace holds at current bytes. The re-export chain files (rules-fightingStyles.js, rules.js, automationInfoBuilder.js) needed NO edit — the deletion did not force one.

## Comment alignments [Class D]

1. **`class-feature-handlers.js:63-65`** (was "getPassiveBuffs filters type 'arcane_ward' out (and has zero prod callers); getAutomationInfo has zero prod callers") → aligned: both lanes "were since DELETED as dead code (#1181 S65[c] / #1204 S137, Class E; records at their sites), so this deadness argument holds a fortiori". The S45/#1130 dead-builder evidence record keeps its structure; only the stale live-lane claims are corrected.
2. **`class-feature-handlers.js:71-72`** ("getPassiveBuffs/getAutomationInfo/rules-fightingStyles as above") → aligned: "rules-fightingStyles as above (the getPassiveBuffs/getAutomationInfo lanes cited above were since DELETED — #1181/#1204)".
3. **`automationInfoBuilder/reaction.js:436-438`** (the #1147 seam record's "Residual: the ROUTES 'protection' entry ... filed as a Class E family-extension follow-on") → EXECUTED + updated: "Residual EXECUTED ... the ROUTES 'protection' entry was DELETED by #1181 S65[b] (Class E — inline deletion record at automationRouter.js:226-241, the filed family-extension follow-on, now closed)". Cite verified: the router record exists at :226-241 at current bytes.
4. **In-fence prose that flipped WITH the pins** (same files, honest-record discipline): `core.test.js` header :11-15 sibling cite (the #971 line-cites of the now-deleted guard-battery/delegation pins) + `:44` EXPECTED_SURFACE `buildAttackInfo` comment ("#971 pins its envelope/transparency bytes" → the identity pin's actual owner + consumer). `core.test.js:23`'s "Old → new ... getAutomationInfo 3→0 (rec #971)" line is a historical record of THAT file's own #971 migration — still true, left as-is.

## Pins/tests handled (honest pin handling record)

- **Deleted pins (each blessed dead code — deletion IS the Class E outcome, recorded):** the 3 facade-lane describes + the EXPECTED_SURFACE `getAutomationInfo` entry. Records: the rewritten `automationService.buildAttackInfo.test.js` header (lists each deleted test + why) and the `core.test.js` EXPECTED_SURFACE note (migration evidence, same handling as S65[c]).
- **Kept pins (live surface):** the re-export identity test (kept, re-described), EXPECTED_SURFACE `buildAttackInfo` entry, the core.test.js re-export identity loop (iterates live exports — unaffected).
- **No test was deleted to pass an unrelated change** — every deletion traces to the dead function itself.

## RAW verification numbers

**vitest (scoped — NEVER the full suite; orchestrator owns the checkpoint sweep):**

```
npx vitest run <7 files>
 Test Files  7 passed (7)
      Tests  64 passed (64)
   Duration  826ms   (first run: 865ms — both runs 0 failed)
```

Per-file test counts (verbose reporter, all ✓):

| File | Tests | Role |
|---|---|---|
| `automationService.buildAttackInfo.test.js` | 1 | AFFECTED (slimmed lane — identity pin) |
| `automationService.core.test.js` | 8 | AFFECTED (EXPECTED_SURFACE migration) |
| `automationInfoBuilder/class-feature-handlers.test.js` | 15 | comment-only source edit sanity |
| `automationInfoBuilder/reaction.test.js` | 16 | comment-only source edit sanity |
| `rules/rules-fightingStyles.mn020.test.js` | 4 | CONTROL (re-export consumer — #1181 run-2 control) |
| `rules/core/rules-playerStats-fightingStyles-feats.test.js` | 5 | CONTROL (re-export consumer — #1181 run-2 control) |
| `rules/rules.getPlayerStats.test.js` | 15 | CONTROL (getPlayerStats lane) |

**eslint:** `npx eslint <the 5 edited files> --max-warnings 0` → exit 0, zero output (clean).

**Footprint (git diff verified — exactly the fence):**
1. `src/services/combat/automation/automationService.js` — function + orphaned import deleted, inline record.
2. `src/services/combat/automation/automationService.buildAttackInfo.test.js` — slimmed to the identity pin, header records every deletion.
3. `src/services/combat/automation/automationService.core.test.js` — EXPECTED_SURFACE pin migrated + flipped prose aligned.
4. `src/services/combat/automation/automationInfoBuilder/class-feature-handlers.js` — 2 comment cites aligned.
5. `src/services/combat/automation/automationInfoBuilder/reaction.js` — residual note marked EXECUTED.
(+ this record.) In-flight lanes (#1201 signatureSpellsHandler/SavantHandler, #1203 MonsterCardModal) UNTOUCHED — the tree carries their concurrent work; none of it is in this diff.

## Follow-ons (report, don't touch)

- **F-1204-a (informational, stale prose outside the fence):** `automationService.test-utils.test.js:10-12`'s header consumer lists cite `buildAttackInfo` (the test file) as a consumer of `makePlayerStats`/`makeFeature` — after the slim-down, `automationService.buildAttackInfo.test.js` imports NEITHER (its identity pin needs no fixtures). The utility file + its contract tests are unchanged (12+ other consumers keep both builders live) — NO pin flips, only the prose list is stale. Outside this dispatch's fence → reported, not touched.
- **S137 queue status:** the orchestrator should mark the S137 line complete in `.opencode/plans/test-maintain-bugs.md` (queue file outside this leaf's fence — not edited here).
- **ZERO** Class A / B / C follow-ons from this pass. The deletion was a clean Class E split; the comment pass was Class D.
