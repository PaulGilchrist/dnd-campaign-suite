# fixpass #1181 — S65 dead-chain Class E follow-ons

**Dispatch:** S65 — the dead-chain Class E follow-ons (each face gets its OWN 100%-sure-bar trace before deletion).
**Authority:** LEAF EXECUTOR clause (no subagents, git read-only, scoped vitest only, never touch campaign data); the face-[d] adjudication per the dispatch: the owner's CLOSE-WITH-FIXES directive [2026-12-22] + "if the 100%-sure bar confirms zero production callers, it gets DELETED with the honest pin handling"; bar-fail discipline: "if a face's 100%-sure bar FAILS [anything turns out to be live], do NOT delete — RECORD the false lead and move on."
**Date:** 2026-12-22.
**Verdicts:** [a] DEAD → DELETED · [b] DEAD → DELETED · [c] DEAD → DELETED + honest pin migration · [d] **BAR FAILED → FALSE LEAD RECORDED, NOTHING DELETED** (the buildAttackInfo re-export is LIVE).

---

## Face [a] — automationRouter.js ROUTES['arcane_ward'] → pushTo('passives')

**100%-sure bar trace (current bytes + git history):**
- **Consumer:** ROUTES is module-private — the ONLY reference repo-wide is `automationRouter.js:328` (`const route = ROUTES[info.type] || pushTo('specialActions')` inside `routeAutomation`). `routeAutomation`'s sole production caller: `automationCollector.js:170`, where `info` = the `buildAttackInfo` output (:167).
- **Producers of `info.type === 'arcane_ward'`:** ZERO.
  1. NO builder emits it: `grep "type: 'arcane_ward'"` across `automationInfoBuilder/` = ZERO. The direct-type builder was DELETED by #1130 (S45) — deletion record at `class-feature-handlers.js:53-84` ("keyed on a DIRECT automation.type 'arcane_ward' — no disk row carries that type in either ruleset"). `buildAttackInfo` returns null for non-DISPATCH types (`automationInfoBuilder.js:50-52`).
  2. NO disk row carries the direct type: `grep '"type": "arcane_ward"'` across `public/data/` = ZERO (the Wizard rows are `passive_rule` + effect `arcane_ward` — #1125's 5-step trace, re-verified).
  3. The live ward row bypasses ROUTES entirely: the collector's SPECIAL_AUTOMATIONS entry (`automationCollector.js:7-18`) intercepts `passive_rule`+effect `arcane_ward` BEFORE `buildAttackInfo`, NO fallThrough → `continue`, and pushes `result.passives` DIRECTLY — never consults ROUTES. Collector output never re-enters buildAttackInfo (`class-feature-handlers.js:62`).
  4. The second producer lane (`turnStartEffects.js:123-129`, type:'arcane_ward' rows) rides `playerStats.turnStartEffects` (`rules.js:519`) — a different lane, never through `routeAutomation`.
- **Test callers of routeAutomation:** `giantAncestry-hillsTumble.regression.test.js:116` (hills_tumble), `elemental-handlers.test.js:133` (elemental types), `automationShadowArts.route.test.js:60` (shadow_arts) — none passes 'arcane_ward'.
- **Git history:** the ROUTES entry was born in `d3432071d` (collector split) and NEVER touched since (`git log --all -S "'arcane_ward'" -- automationRouter.js` = that commit alone). Its only potential producer (the direct-type builder, born `3b0e5b741` "Arcane Ward") was production-dead since birth (#1130's record). **BORN-DEAD** in the #1167 sense.
- **Verdict: DEAD → DELETED.** The entry removed from the `pushTo('passives')` list with the inline deletion record (S65[a] block at the site). The living `arcane_ward_bonus_action` entry (:250 pre-edit) is a DIFFERENT type (2024/classes.json row) — untouched.

## Face [b] — automationRouter.js ROUTES['protection']

**100%-sure bar trace:**
- **Consumer:** same — `ROUTES[info.type]` at :328; sole production caller `automationCollector.js:170`.
- **Producers of `info.type === 'protection'`:** ZERO.
  1. NO builder emits it: the `reactionHandlers.protection` entry was DELETED by #1147 (S81-F5) — the inline record at `reaction.js:420-438` explicitly names this residual: "Residual: the ROUTES 'protection' entry (automationRouter.js:225) is now inert metadata for a type no builder emits — out of this fence, filed as a Class E family-extension follow-on." `reaction.test.js:51-55`'s census guard pins the handler-list departure (ENVELOPE_OWNED_ELSEWHERE = ['shield']).
  2. NO disk row ever carried the type: #1141's census + #1147's `git log -S` (re-verified at current bytes: `grep '"type": "protection"'` across `public/data/` = ZERO).
  3. The live Protection lane is `reaction_debuff`: the fighting-style synths (`rules-fightingStyles.js:42/:77`) carry FEATURE-level type 'protection' but `automation.type: 'reaction_debuff'`; the 2024 Protection feat (`2024/feats.json:2364-2365`) likewise. Both route via `ROUTES['reaction_debuff']` → `routeCtPassiveOrReaction` → `reactionDebuffHandler` — untouched.
- **Git history:** the ROUTES entry born `d3432071d`, never touched since; the builder (born `4856a6004`) was production-dead since birth (#1147's record: "only test fixtures ever reached it"). **BORN-DEAD.**
- **Verdict: DEAD → DELETED.** The one-line entry removed from the `pushTo('reactions')` list with the inline deletion record (S65[b] block at the site, citing #1147's seam record).

## Face [c] — getPassiveBuffs [automationPassives.js] + the automationService re-export

**100%-sure bar trace:**
- **Callers (repo-wide census, current bytes):** ZERO production callers. The ONLY references: the definition (`automationPassives.js:27`), the facade re-export (`automationService.js:8`), the coverage-list existence pin (`automationService.core.test.js:55` EXPECTED_SURFACE), and prose cites (`class-feature-handlers.js:63/:71`). NO file imports it — direct (`from './automationPassives.js'` census: 27 importers, none for getPassiveBuffs) nor via the facade (`from '.*automationService'` census: 100+ importers, none for getPassiveBuffs). No test file asserts it (the automationPassives.* test families import other exports only).
- **Dynamic access:** none — ROUTES-style private surface; the EXPECTED_SURFACE identity loop iterates exports but only checks re-export identity (migrates with the list).
- **Git history (`git log --all -S 'getPassiveBuffs' --name-only`):** every revision that ever contained it held it ONLY in `automationPassives.js` (definition, both pre/post-split paths), the facade re-export, the prose cite, and TEST files (`automationPassives.test.js` / `automationService.handlers.test.js` / `automationService.passive.test.js` / `automationService.test.js` — historical lanes since retired). **NO production consumer module (rules/, hooks/, components/, handlers/) EVER referenced it in any revision** — `git log --all -S 'getPassiveBuffs' -- src/services/rules/ src/hooks/ src/services/automation/` = EMPTY. Born a facade-only export (`4e5e8777d` "Special Ability automation step 1"), never had a production caller.
- **Coverage-list pin (honest migration):** `automationService.core.test.js` EXPECTED_SURFACE line 55 — the pin documented the facade's EXISTENCE; it migrates with the evidence record (removed WITH the deletion, comment records why; the remaining 24 passives exports stay pinned; the identity-bytes test loop stays green).
- **Verdict: DEAD → DELETED.** Deleted: the function + its jsdoc (`automationPassives.js`), the orphaned `buildAttackInfo` import (`automationPassives.js:7` — sole consumer was getPassiveBuffs; no-dead-code law: deletion is COMPLETE, no orphaned imports), the re-export entry (`automationService.js:8`), and the EXPECTED_SURFACE pin migrated with the evidence record. Inline deletion records at both code sites.

## Face [d] — getAutomationInfo [automationService.js] + the buildAttackInfo re-export

**THE ADJUDICATION (per dispatch):** the owner's CLOSE-WITH-FIXES directive + "if the 100%-sure bar confirms zero production callers, it gets DELETED with the honest pin handling" — run the bar; confirmed dead → delete export + re-export + honest facade-lane handling; **bar FAILS → RECORD the false lead, delete nothing.**

**100%-sure bar trace:**
- **getAutomationInfo half:** ZERO production callers — confirmed dead. The ONLY references: its definition (`automationService.js:166`), the coverage-list pin (`automationService.core.test.js:64`), the facade test lane (`automationService.buildAttackInfo.test.js` — guard battery + delegation + array scan), and prose cites (`class-feature-handlers.js:64/:71`, `core.test.js:11-15/:23`).
- **buildAttackInfo re-export half (`automationService.js:3`): LIVE — the bar FAILS.**
  - `rules-fightingStyles.js:4` — `import { buildAttackInfo } from '../combat/automation/automationService.js'` — a PRODUCTION consumer of the re-export.
  - Consumed at `rules-fightingStyles.js:258` (`addFightingStyleFeatFeatures` — the 2024 fighting-style-feat benefit filter) and `:289` (`addBackgroundFeatures` — the 2024 background-automation filter).
  - Both are called from `rules.js:507` / `rules.js:510` inside the LIVE `getPlayerStats` path (the `is2024` gate) — every 2024 character-sheet compute runs them.
  - The import dates to the rules.js split (`f12d9c961`) — load-bearing since then.
  - Deleting the re-export would break `rules-fightingStyles.js:4` (a file OUTSIDE this face's fence) → would break a live surface. The dispatch's byte-identity control ("the service's live exports runs UNCHANGED green") independently forbids it.
- **Verdict: BAR FAILED → FALSE LEAD RECORDED. NOTHING DELETED.** The face is the BUNDLE (export + re-export; the dispatch's delete action is "DELETE the export + re-export" — both or neither, per the leaf-executor clause "anything turns out to be live → do NOT delete"). The S65 queue line's claim "[c] getAutomationInfo + buildAttackInfo re-export — zero production callers [facade-test-only]" is FALSIFIED for the re-export at current bytes: `rules-fightingStyles.js:4→:258/:289←rules.js:507/:510` is a live production consumer. getAutomationInfo itself remains dead-but-undeleted under this face's bundle ruling — splitting the face (delete getAutomationInfo + migrate the facade lane, keep the re-export + its identity pin) is a NEW adjudication for the orchestrator, NOT this dispatch's authority (do-not-re-adjudicate clause).
- **Facade test lane:** UNTOUCHED — it pins the LIVE re-export identity (`:59-61`) and the (dead-but-kept) getAutomationInfo surface; both exports remain, the lane stays green as-is (ran green in the automation family).

---

## Verification — RAW numbers per run

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | `src/services/combat/automation/` (the automationService/automationRouter/automationPassives families + collector + builder + the migrated EXPECTED_SURFACE pin + the untouched facade lane) | 63 | 963 | 0 |
| 2 | Consumer lanes + canary: `giantAncestry-hillsTumble.regression.test.js` (routeAutomation consumer) + `rules-fightingStyles.mn020.test.js` + `rules-playerStats-fightingStyles-feats.test.js` (the re-export consumer — control) + `earlyReturns-generic.test.js` (canary) | 4 | 21 | 0 |
| 3 | Passives-module consumer batch (CreatureCard `import * as automationPassives` lanes: badgeRemoval / badges / magicalWeapons / symbol-badge / secondTurnBadges) | 5 | 28 | 0 |
| — | `npm run lint` (full) | — | — | **CLEAN** (zero warnings, zero errors; no foreign transients observed this run) |

- Full suite NOT run (orchestrator owns the checkpoint sweep).
- **Byte-identity controls:** the live automation surface ran UNCHANGED green — every live router type (the collector/route/bucket tests) and every live service export (the EXPECTED_SURFACE identity-bytes test, post-migration) green; the only pin that moved is the honest getPassiveBuffs migration (evidence record inline).
- **#1145 control discrepancy (reported, not fixed):** the dispatch names "#1145's landed pins in automationService" as controls — at current bytes #1145's (B4) markers live in the SPELLS lanes (`prismaticSprayHandler.js:36/:454`, `prismaticSprayHandler.damage-regression.test.js`, `spellCastHandler.js:434/:570`, `triggerSpellsGz.test.js:319`) and `monsterSelfBuff.js` — ZERO `#1145` markers exist anywhere in `src/services/combat/automation/`. This face's diff cannot touch those lanes (no spells data, no spell handlers, no live router types changed), and the automation-family run above is the honored control set. Reported as a dispatch-text discrepancy for the orchestrator's record.

## Follow-ons triaged per the charter

- **F-1 — getAutomationInfo residue (Class E candidate, SPLIT adjudication needed — orchestrator's queue call, NOT auto-dispatchable under this face's ruling):** the trace is complete and on record above (zero production callers; facade-lane-only). The dispatch ruled the face as a BUNDLE and the bundle bar failed on the live re-export → nothing deleted. If the orchestrator rules a SPLIT dispatch ("delete getAutomationInfo + the EXPECTED_SURFACE entry + re-point/re-pin the facade lane's getAutomationInfo describes to the live surface, KEEP the re-export + its identity pin"), the deletion is immediately executable — the full trace is this record's face-[d] section. Charter: Class E (dead-code delete) at the dispatch level; the split itself is a new ruling (hard gate: the dispatch's bundle adjudication).
- **F-2 — stale prose, class-feature-handlers.js:63-64/:71 (informational — fold into the S64 comment inventory):** the #1130-era comments cite `getPassiveBuffs` as a live filter lane ("getPassiveBuffs filters type 'arcane_ward' out (and has zero prod callers)"); after this pass the function no longer exists. OUTSIDE this face's fence (MAY TOUCH = the three face files + co-located tests) AND #1175 owns the S64 comment inventory IN FLIGHT → reported, not touched. Orchestrator folds at its turn.
- **F-3 — stale prose, reaction.js:436-438 (informational — same fold bucket):** the #1147 seam record's "Residual: the ROUTES 'protection' entry (automationRouter.js:225) is now inert metadata ... filed as a Class E family-extension follow-on" now describes an entry that no longer exists (deleted here, with the record inline at the router site). Same fence logic as F-2 → reported, not touched.
- **ZERO** Class A / B / C / D follow-ons from this pass. The two router entries and the getPassiveBuffs chain were clean Class E deletes; the face-[d] false lead is recorded above with its complete trace.

## Files touched (footprint)

1. `src/services/combat/automation/automationRouter.js` — [a] 'arcane_ward' entry + record; [b] 'protection' entry + record.
2. `src/services/combat/automation/automationPassives.js` — [c] getPassiveBuffs + jsdoc + orphaned buildAttackInfo import + inline record.
3. `src/services/combat/automation/automationService.js` — [c] re-export entry removed + note.
4. `src/services/combat/automation/automationService.core.test.js` — [c] EXPECTED_SURFACE pin migrated WITH evidence record.
5. `.opencode/plans/fixpass-1181-dead-chains.md` — this record.

Face [d] touched NOTHING (bar failed → false lead recorded).