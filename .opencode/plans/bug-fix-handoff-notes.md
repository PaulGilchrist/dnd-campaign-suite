# Bug-Fix Dispatch Handoff Notes (2026-12-13)

Written by the outgoing fix-pass orchestrator at the owner's request, before session handoff.
Read this alongside the owner dispatch-protocol prompt — this file records the owner decisions
and the queue-shape judgments the protocol prompt does not carry.

## Owner decisions (2026-12-13, answered live)

1. **File split: KEEP.** `test-maintain-bugs.md` = lean open-🔴 dispatch queue + protocol +
   carried-forward residuals (200 lines ≈ 14K tokens). `test-maintain-backlog.md` = ⚠/🗑/📌
   tiers + batch-flush context (read section-by-section only when those gates come up — never
   wholesale).
2. **Owner-gated 🔴 items: SKIP and report at end.** Dispatch all non-gated 🔴 fixes first;
   present the gated items as a consolidated evidence list in the final tally for owner ruling.
   Never stop the loop for them.
3. **🗑 tier: BLANKET-APPROVED (2026-12-13).** Dead-export / dead-code deletions proceed
   automatically once the 🔴 queue is empty — still re-verify zero-consumer at current bytes
   before every deletion and retire pins in the same change. ⚠ and 📌 remain approval-gated:
   ask ⚠ once per item (fix / skip / investigate); 📌 as one batched question at section start.
4. **Plans-only commit: MADE** by the outgoing orchestrator (prune + split + these notes).
   Any further git commits need fresh owner permission.

## Queue shape (pruned 2026-12-13)

- bugs.md 🔴 section: **107 raw item lines ≈ 85 unique defects** (duplicate re-cites of the same
  defect across batches exist — dedup per the grouping decisions below).
- Every item cites its discovery lane `(run2#NNNN)`; the evidence ledger is
  `test-maintain-ledger.md`. The subagent prompt already requires re-verifying liveness at
  current bytes before fixing — test passes may be weeks stale.
- Settled history (fixes #1–#77 program record, 99 stamped items, 19 emptied batch sections)
  is in git history: `git log --oneline -- .opencode/plans/test-maintain-bugs.md`.
- The two 📌 top-section entries about CharCharacterAdvancement / ShortRestModal renames are
  STALE (completed by fix#73) — noted in the backlog file itself.

## Dispatch-grouping decisions (outgoing orchestrator's judgment)

One bug per subagent is the law; these are the judged groupings/exceptions:

1. **ASI double-pass family = ONE dispatch**: `quickBuildService.js:80-83` AND
   `config/utils.js:90-94` (run2#3255) — same root cause (computeRacialIncreases double-call
   summed), same fix.
2. **`useWizardAbilities.js:13-16` slim-race = SEPARATE dispatch** (run2#3255) — different root
   cause (slim {name,subrace} fed to a full-row consumer); lands independently of #1.
3. **Polymorph recast-clobber family = ONE dispatch**: `truePolymorphService.js:98/:221` +
   `applyCreatureForm:101` + `polymorphService.js:78-82` (run2#1810-era, run2#2528, run2#2573) —
   one defect pattern (unconditional polymorphOriginal clobber), one consistent
   isFirstTransform-guard fix (`animalShapesService.js:66-73` is the canonical guard).
4. **radianceOfDawnHandler = TWO sequential dispatches**: saveDc coercion mismatch (run2#3402,
   cites :253 vs :58), then `dcSuccess='none'` hardcode (run2#3402, :254) — same file, distinct
   defects. The dcSuccess fix is RULESET-DEPENDENT (5e disk says half-on-success; 2024 omits it)
   — Data Authority: read both disk rows.
5. **warMagicSpellHandler = TWO sequential dispatches**: heal-pays-slot (run2#3335, :431), then
   hardcoded chooser copy (run2#3335, :57) — same file.
6. **rulesetSwitchPreview = TWO sequential dispatches**: ability-group OR-evaluation (run2#3267,
   :153-157), then feat-cap double-count (run2#3267, :323-329) — same file.
7. **handlePlainDamage `.bonus`→`saveBonus` = ONE dispatch** covering every re-cite: run2#1655
   (:269/:285 old lines), run2#1726, run2#2406 (:303/:319), run2#3343 — lines shifted across
   eras; verify at current bytes. The success path reads `saveBonus ?? bonus` correctly — mirror
   that shape on the failure path; flip the honestly-pinned failure tests.
8. **ElementalAttunementModal = TWO dispatches**: double-commit (run2#3400) and Thunder-push
   dispatch (run2#3412-15; also run2#2577, run2#1977). The run2#1977 residual facets (re-rolled
   log rolls, `rawDamage ?? 0`, null-summary silent drop) need a liveness CHECK at dispatch —
   fold the check into the Thunder lane's report; fix only what the two filed items name.
9. **chronicleService.js:166 hex {q,r}→{col,row} (run2#2590): dispatch WITHOUT further approval**
   — judged: the app-wide canonical travel-hex shape is {col,row} (every producer + the renderer);
   the test fixture pin masks the defect; source+fixture migrate in one change.
10. **saveAttackHandler = TWO dispatches**: campaignName-drop family (run2#1814/:176 +
    run2#1827/:35) and phantom-decrement missing-uses guard (run2#3404/:192-199) — distinct
    defects, same file, sequential.
11. Other duplicate re-cites (verify once, skip the second entry): CharSummary.jsx:305-306 stray
    ')' (run2#1677 + run2#1690-94 re-cites + run2#3341) = ONE dispatch; giantAncestryEntryPoints
    arg-order (run2#1730 + run2#3358) = ONE. CharSummary.jsx:606 innerRadiance tuple is separate.

## Owner-gated 🔴 items — SKIP, collect evidence, report at end

Gate markers in item text: "OWNER RULING REQUIRED" / "DATA AUTHORITY" / "owner-only lanes" /
"OWNER-ARBITRATION REQUIRED". The nine:

1. CLA-023 nonmagical-resistance gating architecture (#1182; fix#356 census quoted options
   A/B/C inside the item's QUEUED-refresh stamp) — owner architecture decision.
2. races.json(2024) Deep Gnome / Magic Stone data gap (#1268) — public/data authoring is
   owner-only.
3. draconicFlightService chokepoint fiction (#1357/#1358) — owner refactor (delegate + delete dupes).
4. BI-offense hit ownership arbitration (fix#338b) — modal-owns-hit vs popup-owns-hit.
5. CharClassFeatures.jsx:184-187 'hour'→'1_hour' badge token (run2#3346) — item self-gates.
6. Cosmic Omen uses_expression min-1 (run2#3360) — public/data edit.
7. healer_kit token, feats.json:268 + 2024 twin (run2#3417) — public/data edit.
8. Crusher 2024 push-rider data (run2#3474) — public/data edit.
9. ancient-blue Sonic Boom area token (run2#2697; MA-0174 carries a re-pin obligation) —
   public/data edit.

NOT gated despite its tag: **classRules.js:204-211 getMonkFeatures (run2#3498)** carries a
"(DATA AUTHORITY)" tag but the fix is code-side (read the existing disk Monk rows; NO public/data
write) — dispatch it as a normal 🔴.

## Cadence + standing rules (unchanged from the protocol prompt)

- One fresh subagent per bug; scoped `npx vitest run --bail=1 <files>` + `npx eslint <files>`
  per lane; `npm run lint && npm run test:run` ONCE in the background after every ~5 fixes
  (dispatch a fix lane only on unexplained failure).
- Campaign lockdown: `test-campaign` only. Never touch Frostfall / Testing G1/G2/G3 / any other
  campaign. `public/data/**` is read-only for fix lanes (Data Authority: edits need owner sanction).
- No game-state timers; server-first runtime state; registry-first effect keys; turn-seam
  duration ladder (1 round = 6s; <1min no marker; ≥1min<1h 'combat'; ≥1h<24h 'rest'; ≥24h
  'longRest'; indeterminate = manual GM only).
- Git: read-only inspection; the plans-only commit for this prune is already made and authorized —
  any further commit needs fresh owner permission.
- Record every outcome (fixed / already-fixed / skipped + reason) in test-maintain-bugs.md next
  to the item.

## Tier gates after the 🔴 queue is empty

1. 🗑 — PRE-APPROVED (owner 2026-12-13): proceed per item; zero-consumer re-verification at
   current bytes first; retire pins in the same change.
2. ⚠ — ask the owner once per item (fix / skip / investigate) before dispatching.
3. 📌 — one batched approval question at section start ("all" / "skip N,M").
4. Carried-forward residual tickets (bugs.md section) — treat as 🗑/📌-class: verify liveness;
   several may already be consumed (noted per entry); fold into the tier approval questions.
5. Final tally: fixed / skipped-by-choice / already-fixed + the gated-item evidence list +
   reminder that code changes are uncommitted.

---

## SESSION 3 HANDOFF (fix-pass orchestrator, 2026-12-14 — PAUSED by owner directive)

### Where the loop stands
- **🔴 queue: fixpass#1–#66 dispatched.** Outcomes: **53 FIXED** (incl. family/group dispatches), 1 NOT-REPRODUCING (#29 CharSpecialActions — renderPopup dual-face contract predates the report), 4 in-triage no-dispatch (innerRadiance + truePolymorph:88 ALREADY-FIXED; useLoggedDiceRollAttack:607 + saveOnlyHandler:96/:188 SUPERSEDED-BY-CAT4 — getRuntimeValue is 2-param fleet-wide), 1 RETIRED (undyingSentinel — module deleted pre-session), 2 census-STOPPED-and-refiled (#42 oncePerTurn → #43 writer migration → #44 branch deletion; #47 saveSuccess deletion → #48 atomic producer-first migration). Every item carries its stamp in test-maintain-bugs.md (authoritative record).
- **Sweeps: #1–#8 all GREEN.** #8 is the FINAL BASELINE at pause: `npm run lint` zero warnings + 3906 files / 36,432 tests / 0 failures (2026-12-14). The working tree at handoff is verified green.
- **Working tree: ALL fix-pass work is UNCOMMITTED** (source + test + plan files). No commit authority — git read-only per standing rules; fresh owner permission required for any commit (same law as the 2026-12-13 plans-only commit).

### Owner decisions in effect (recorded in bugs.md banner + backlog header stamps)
Gated 🔴 = skip + collect for the final ruling package (the nine: CLA-023, Deep Gnome, draconicFlight, BI fix#338b, Sonic Boom, CharClassFeatures 'hour', Cosmic Omen, healer_kit, Crusher). 🗑 tier = BLANKET-APPROVED. ⚠ categories (2026-12-14 live answers): **Cat1 FIX ALL · Cat2 FIX per no-fallback doctrine · Cat3 SKIP+COLLECT · Cat4 DEFER · Cat5 FIX ALL except the two coverage-gap items**. 📌 = FIX ALL. Residuals = FIX live code-side ones (verify liveness; several noted as possibly consumed).

### Resume point — remaining 🔴 dispatches (~23, top-down)
Next after #66: **savePath.js:156 + SaveAttackAoeModal.jsx:627,638,644 EE clamp vs signed-fold law** (evidence prepped: `resolveAoeEmpoweredEvocationMod` :154-157 clamps `empEvocIntMod > 0` against the fix#1468(a) signed-fold law — damageCalculation.js:44-50 "clamp is gone" + damageCalculation-cla120.test.js T4; modal twin :627 stamp gate + foldEmpoweredEvocationOnce :637; honest pins: savePath-aoe-empowered-evocation T2-r4 + the modal's lanes) → **savePath.js:170 unguarded throw** (computeEmpoweredEvocation → damageCalculation.js:52 getEmpoweredEvocationFeatures on absent automation.passives kills the whole cast vs the fix#126 boundary law at damageCalculation.js:149-168; sibling overchannel lane has the graceful-degrade guard to mirror; T3 pins the crash) → starryFormDamage.js:20 (`2d8+-1` unrollables; normalizeSigns precedent summonSpiritHandler.js:60) → spellValidation.js:134-144 (hardcoded cantrip list; 2024 Deep Gnome em-grant missed) → trackedResources.js:556 (warPriest NaN guard; wisGatedPool sibling precedent) → spellPreparationService.js:341-346/:770-774 (Savant level-gate + Signature stamp burn) → spellPreparationService.js:797-825 (Signature free-cast silent stamp; sibling logging lanes) → EncounterModal/useEncounterManagement/encountersService triple-log → Quests.jsx:486 double-log → AiRefineButton/aiClient network-rejection stuck-modal → **ASI double-pass family = ONE dispatch** (quickBuildService.js:80-83 + config/utils.js:90-94, handoff group #1) → useWizardAbilities slim-race (group #2) → **rulesetSwitchPreview = TWO sequential** (OR-eval :153-157, feat-cap :323-329; group #6) → **warMagicSpellHandler = TWO sequential** (heal-pays-slot :431, chooser copy :57; group #5) → travelService.js:108 inadmissible heuristic → saveAttackHandler phantom-decrement :192-199 (group #10 B; NOTE: the NaN-guard sibling at :199-207 is queued in the Cat-2 NaN family AFTER this one — sequence accordingly) → reactionSaveHealHandler.js:97-113 dead dcScaling (⚠ data-declared dcScaling:5 vs maxUses 1 — verify fix direction; if it needs a public/data edit, STOP → ruling package) → summonSpiritHandler.js:94-99 resolveMonsterActions (SCOPED with the primalCompanionHandler.js:136-141 twin — both copies or a shared helper in ONE pass; fixpass#9 report) → Map.jsx:634 handleItemPointerLeave no-event TypeError → TWF guard regex spacing (attackRollDamageCalc.js:189 compact-vs-spaced) → classRules.js:204-211 getMonkFeatures hardcoded die (NOT gated per the 2026-12-13 handoff — code-side, reads existing disk rows) → MagicInitiateModal.jsx:194 ordinals ("1rd" family; fixpass#38 follow-up item).
Then: the nine gated items → consolidated ruling package (evidence quotes are in their stamps).
Then tiers in protocol order: 🗑 (blanket-approved; list in the backlog 🗑 section + the healingName 🗑 candidate + getHighestMajorLevel dead export; zero-consumer re-verify per deletion) → ⚠ Cat1 (families: unlogged-refusals ×10+, injection-audit ×3 (Clairvoyant twin + TacticalMaster sanitizeHtml + ~40-sink audit wave), abilities-ARRAY ×3, ||-chain ×4 files, EA residual ×3 legs, regenerateHandler lane-verification, ArcaneWard dead UI, tempHpBuffHandler wiring, seededCampaign PUT, maps.js:1614 + map-lane fallback sweep, adjacent case-strict triage list) → ⚠ Cat2 (NaN-GATE family ×4 verified + ~20 census, useCustomHandlers StoneSkin/WardingBond twins, postCastHeal null-max NaN + massHeal healer-frame, checklistProgress, travel-hook {q,r} fixtures) → ⚠ Cat5 (minus the two coverage-gap items → ruling package) → 📌 (fix all — owner 2026-12-14) → residuals (fix live code-side ones).

### Session lessons (carry forward)
1. **Census-before-delete stop conditions work** — they fired twice and prevented regressions (#42: oncePerTurn :90 was LIVE for stalkersFlurry's bare-number writer; #47: the saveSuccess branch had a live shorthand writer `saveProcessing.js:1570`). Keep the "if live, STOP and report" law in every deletion dispatch.
2. **Truncated subagent deliveries**: recover by re-calling the subagent tool with its sessionID asking for the final report (fixpass#64) — never stamp from a fragment.
3. **Owner-awareness flag (fixpass#66)**: the retired golden applyHexEffects throw-leg carried "do NOT silence without the owner" language from a ⚠ item, while the 🔴 item's deletion caveat directed pin retirement in the same change — resolved in favor of the 🔴 directive, FLAGGED for owner review in the backlog stamp (git-reversible; uncommitted tree).
4. **Plan-file hygiene**: the backlog file's tier sections interleaved during mid-pass inserts — the in-text tier tags (⚠/📌/🗑 + "Cat-N class") are AUTHORITATIVE for phase routing (structural note added at the 📌 header); grep fixpass stamps for complete inventories. The bugs.md banner is compact-by-design; per-item stamps are the record.
5. **Honesty precedents to preserve**: #15 (latent-capability fix reported as disk-behavior-unchanged), #29 (NOT-REPRODUCING verdict with mechanism proof), #57 (bug-list claim corrected by empirical flow test), #64 (severity overstated in the original item — deep valuesEqual already suppressed the wire POSTs). Future lanes should match this register.

### Standing rules recap (unchanged)
One fresh subagent per bug (never batched; family exceptions only per the groupings above); scoped `npx vitest run --bail=1 <files>` + `npx eslint <files>` per lane, NEVER the full suite; `npm run lint && npm run test:run` ONCE per ~5 fixes in the background, gating the next dispatch; record every outcome next to its item; campaign lockdown (test-campaign only — never Frostfall / Testing G1/G2/G3 via UI/routes; the ONLY sanctioned campaign-file operation is cold-disk no-legacy migration when a dispatch's census demands it); public/data/** read-only (Data Authority); git read-only (no commits without fresh owner permission); no game-state timers; server-first runtime state; registry-first effect keys; turn-seam duration ladder (1 round = 6s; <1min no marker; ≥1min<1h 'combat'; ≥1h<24h 'rest'; ≥24h 'longRest'; indeterminate = manual GM only).

---

## SESSION 4 HANDOFF (fix-pass orchestrator, 2026-12-14 — 🔴 PHASE COMPLETE; owner starting a new session)

### Where the loop stands
- **🔴 fix-pass queue COMPLETE + verified:** #67–#103 = 37 dispatches — **34 FIXED + #72 PARTIAL (facet-b landed; facet-a → owner residual, now RULED — see item 10 below) + #98 REPORTED-CORRECT (verify-first census: guaranteed upstream) + #103 CENSUS-STOPPED (premise refuted at chain level; now RULED — item 11)**. Cumulative with the SESSION-3 baseline (53 FIXED, #1–#66): **87 FIXED**. Per-item stamps in test-maintain-bugs.md are the authoritative record.
- **Sweep #16 = verified green baseline** (lint 0 warnings; 3919 files / 36,531 tests / 0 failures; 156.7s). Sweeps #11–#16 all GREEN. Cadence: the next full sweep is due after ~5 more fixes (background, gating the next dispatch).
- **ALL work is UNCOMMITTED** (source + tests + plan files) — git read-only, no commit authority; fresh owner permission required for any commit.

### Owner rulings — ALL 13 RECORDED 2026-12-14
Canonical ledger: **`.opencode/plans/gated-ruling-package.md`** (verbatim rulings + interpretations + flags + per-item dispatch directives + the remaining-work queue — READ IT FIRST next session). Summary:
- **Authorized code-side dispatches:** item 1→**C** (GM-advisory magic-weapon toggle; census the wrathOfTheSeaActive idiom first; default-off = byte-identical) · item 3→**B** (delete draconicFlightService's dead expired/incapacitated entries + dragonWings twin if same shape; re-document; inline seam legs stay) · item 4→**B** (BI popup-owns-hit: shape-fix attackRollRiders.js:167 + dead-code pipeline step attackRollDamageSteps:13; zero player-facing change; the BI freeze is DISCHARGED; census other reader consumers first) · item 5→**A** ('hour'→'1_hour' badge token; flip CharClassFeatures.bard.test.jsx:208) · item 10→**A** (remove the Savant FREE-CAST lane — PRECISE BOUNDARY: keep the rules-backed copy producer SavantHandler.js:13; do NOT regress #72 facet-b or #73 Signature rows; re-run the spellPreparationService family).
- **Owner-approved DATA edits** (the rulings ARE the Data-Authority sanction — quote each verbatim in its dispatch prompt; everything else in public/data stays read-only): item 2→**B** (strike the Deep Gnome option, 2024 races.json; cold-disk dangling-ref census first) · item 6→**A** (Cosmic Omen `uses_expression` → `"WIS modifier_min_1"`, 2024 classes.json:4421) · item 8→**A** (author an effects array on the Crusher push row, 2024 feats.json; census the working push-feat shape; synthesizer stays narrow) · item 9→**A** (restore the ancient-blue Sonic Boom area clause — recover the original from the c8e8ee73c diff, fallback Shatter 20-ft-sphere draft + report; **re-pin MA-0174's leg to the picker face in the same change**; adult-blue UNCHANGED — owner ruled A, not C).
- **RULED 2026-12-14 (follow-up answer):** item 7 → **A** — the Healer tend heal computes `1d6 + 4 + the TARGET creature's maximum number of Hit Dice` per the disk benefit-2 text (a NEW target-derived token — **CENSUS FIRST** whether creature data tracks Hit Dice counts; if not, STOP-REPORT: data-authority problem, do not invent a source). **Benefit 1 (kit-stabilize also regains 1 HP when the character has the feat) is IN SCOPE**; the owner sanctioned splitting into separate subagent fixes ("fine to make it a separate fix (subagent), but it is in scope either way"); **5e-side ONLY** (the 2024 Healer feat's expression is already resolvable — 'ally_hit_die + proficiency_bonus'; the original filing's "2024 twin" claim was wrong about the expression); benefit 2's per-creature rest latch ("can't regain hit points from this feat again until a short or long rest") is implemented within an existing idiom or REPORTED — don't invent machinery. Full directives: the package file's item-7 section.
- **No-action rulings:** item 11→A status quo — owner CONFIRMED (verbatim: "Item 11: A"; the earlier "AA" flag is RESOLVED; #103's verdict stands) · item 13→A (restore-side silence + shared-pool pins stand; DISCHARGED; owner re-confirmed verbatim: "Item 13: A"). **Item 12 is now a DISPATCH:** the owner's follow-up (verbatim: "Item 12: Add the three silent delete banners") supersedes the earlier truncated quote — add delete-failure banners to Factions/Settlements/NPCs following the three banner panels' idiom; copy normalization remains SKIPPED (service copy + verbatim pins untouched); NO console additions (#95/#100 convergence intact); owner-approved user-facing change; census + flip the three panels' no-banner pins. Full directives: the package file's item-12 section.

### Remaining queue (recommended order)
1. **Ruling-authorized dispatches** (the package file carries per-item directives; one subagent at a time; scoped vitest+eslint per lane; full sweep in background every ~5 fixes gating the next dispatch). Suggested order: **5 → 3 → 10 → 4 → 1 → item 7 (census-first; may split into two dispatches per the owner's sanction) → data-side 2/6/8/9**; item 12 (add the three delete banners — small, independent) may slot anywhere.
2. **Tier phases** (go-ahead RECORDED 2026-12-14: "Proceed per recorded rulings"): 🗑 (blanket-approved; zero-consumer re-verification per deletion; list = backlog 🗑 section + healingName candidate + getHighestMajorLevel dead export + #87's usePlayerDragging handlePointerLeave dead export (asymmetry context: the player-drag lane has no leave leg wired at all — benign) + #89's 3 dead druid exports + warMagic 🗑 dead-auto-hit-branch + #85's 🗑 :213 unreachable string fallback) → ⚠ Cat1 FIX ALL (unlogged-refusals ×10+, injection-audit ×3, abilities-ARRAY ×3, ||-chain ×4, EA residual ×3, regenerateHandler lane-verification, ArcaneWard dead UI, tempHpBuffHandler wiring, seededCampaign PUT, maps.js:1614 + map-lane fallback sweep, case-strict triage list, + #84's ⚠ logFeatureRefusal facet) → ⚠ Cat2 FIX per no-fallback (NaN-GATE family ×4 + ~20 census, useCustomHandlers StoneSkin/WardingBond twins, postCastHeal/massHeal healer-frame, checklistProgress, travel-hook {q,r} fixtures, + #71's bare-.bonus siblings: rules-armorClass ~15 sites, attackCalc ×2, execution/index.js:249-267) → ⚠ Cat5 FIX ALL minus the two coverage-gap items → 📌 fix-all (backlog + session stamps: stale comments/cites, #84's 📌 dead trailing fallbacks, #92's display-only faces + attackRollPostDamage.js:232 double-count smell, #95's stale-header items, …) → residuals (fix live code-side ones). **Read test-maintain-backlog.md SECTION-BY-SECTION — never wholesale.**
3. **Final-tally obligations:** fixed / skipped-by-choice / already-fixed + the gated-ruling outcomes + the reminder that ALL work is uncommitted (the item-12 UX question is RESOLVED — ruled: add the three delete banners; now in the dispatch queue).

### Session-4 lessons (carry forward)
1. **Banner/stamp anchors drift** — grep the exact line before editing (two near-misses this session: one stamp anchored to the wrong item — caught and repaired; one stale banner oldString).
2. **VERIFY-FIRST dispatches earn their keep** — #98 → REPORTED-CORRECT (guarantee proven upstream); #103 → CENSUS-STOPPED (premise refuted at chain level). Always keep the stop-and-report escape hatch in verify-first/census-first items.
3. **Containment rules work** — #96's ~6-file cap correctly stopped the audit sweep mid-census → re-fileed as the family item #97 (which then degraded all 6 exports with zero consumer edits).
4. **Owner data rulings = explicit sanction** — quote them verbatim in data-dispatch prompts; the read-only rule yields to OWNER rulings, never to orchestrator judgment.
5. **Family/multi-item dispatches** — stamp EVERY consumed item (CONSUMED line for duplicates); one-bug-per-subagent is the law, family exceptions only per the handoff groupings + the re-filed item's directive.

---

## SESSION 5 HANDOFF (bug-fix dispatch orchestrator, 2026-12-14 — ruling-authorized queue COMPLETE; 🗑 tier MID-PROGRESS; owner-directed stop)

### Where the loop stands
- **RULING-AUTHORIZED QUEUE COMPLETE (13/13):** items 1/2/3/5/6/8/9/10/12 FIXED (fixpass#104–#114); item 4 ALREADY-FIXED (triage, no dispatch spent — ruling-B popup-owns-hit shape landed via the 2026-11-18 owner decision 1a308c928: rider step deleted, biPrompt modal lane deleted, popup lane CharSheet.handlers.js:212 sole spend+damage owner); item 7 = benefit-2 FIXED (#108) + benefit-1 STOP-REPORTED (#109, zero edits — owner adjudication pending); items 11/13 no-action (owner-confirmed). Item 9 landed with TWO corrections recorded (stripping commit = 904314a00 not c8e8ee73c; radius = 10-ft per book + repo-canonical spells.json + owner's prior authoring — the package's "20-ft (2024 PHB)" gloss disproven; owner-veto flag: a 20-ft house-rule buff is a one-token follow-up).
- **🗑 TIER PHASE MID-PROGRESS:** fixpass#115–#143 (29 dispatches) — **24 deletions/demotions landed** (incl. family sweeps: handle*Confirm 15 members, restoreUses 5, arcaneWardHandler 4, overchannel 4, portent 3, planner-services 3-of-4, truePolymorph 4-queries, featBuff writer pair, confusion pair, buffApplier cascade) **+ 5 stale STOP-REPORTs** (illusoryReality, multiTarget, boonOfRecovery, animalFriendship, processGreaseAreaSave — the census-first law caught every one; ZERO wrong deletions) **+ orchestrator-triage consumptions** (5 already-deleted headline entries — loadBackgrounds/rayOfEnfeeblementActive/tashas_laughter_damageTrigger/useActionGate/BASE_FEATURE, refs=0 evidence in the backlog PHASE TRIAGE stamp; trapped-predicates ×4 = the isCreatureTrappedIn{Maze/Forcecage/Banishment/Imprisonment} family, ALREADY deleted by fix#59/G7 on 2026-11-30 — git-archaeology evidence in PHASE PROGRESS 19).
- **Sweeps #17–#21 ALL GREEN.** Last verified baseline: **SWEEP #21** (3921 files / 36,480 tests / 0 failures; lint 0 warnings; 162.51s). **9 fixes (#134–#143) landed after sweep #21 → SWEEP #22 IS OVERDUE: the next session's FIRST action is `npm run lint && npm run test:run` in the background (gating the next dispatch).**
- **Working tree: ALL work UNCOMMITTED** (source + tests + plan files; no commit authority — git read-only; fresh owner permission required for any commit).

### Owner adjudications pending (collected — do NOT dispatch without the owner)
1. **Item 7 benefit-1** (Healer kit-stabilize +1 HP): STOP-REPORTED (#109) — NO kit-stabilize lane exists (census: every stabilize write is self-attributed death saves / Spare the Dying (different feature) / feature-GM resets; no Medicine lane; zero stabilize automation rows on disk; a fix = lane construction beyond handler-side authority). Options: (i) build a kit-stabilize automation lane (NEW disk row = data-authority ruling on shape), (ii) GM-advisory toggle mirroring the item-1 magicalWeaponAttacks idiom, (iii) status quo (benefit 1 documented as unmodeled). Full census: test-maintain-bugs.md item-7 stamp.
2. **#139 summonCreatureFromObject demotion:** zero production consumers outside the module, BUT the #1985 lane directly imports + calls the export in 8 behavior pins (one pin — "short-circuits no_monster BEFORE any combat read" — unrepresentable through the live entry) → kept LIVE; demotion requires #1985 lane surgery. Owner ruling needed to pursue.
3. **Item 9 radius veto flag:** the restored clause is 10-foot-radius (book-verified: 2024 PHB p.316/SRD 5.2.1, 5 web sources; repo-canonical 2024/spells.json:11564 "size": "10-foot-radius"; owner's own prior authoring + the stripped token were both 10-ft). If the owner wants a 20-ft house-rule buff: one-token follow-up.
4. **Report-only observations queued in session stamps** (owner triage when convenient): CLA-023 "counts as magical" prose family (zero producers — the GM toggle is now the manual path); 5e Fiendish Resilience data provenance (classes.json Warlock/Fiend carries the 2024 row's name/level); Moonlight Step row-vs-code 1-floor divergence; trackedResources.js:643 stale comment cite; client-unreachable server legs after #140 (GET factions/:id + GET notes/:id single-item + POST settlements whole-array — DELETE legs remain in use; jsonEntityCrud symmetry = owner call); the six-compute-lane-headers stale-comment cluster (#141/#143 follow-ons); deduplicateAndSort.test.js:7-8 line-cite drift.

### Resume point — 🗑 tier remaining queue (top-down; per-item law + tier law unchanged)
**Heading entries not yet reached (backlog 🗑 section, in list order):**
1. `matchesExtraReachCondition` (src/services/character/featRangeService.js:15; ~2-file footprint).
2. `druid getters ×3` (getDruidWildShapeUses / getDruidBeastFlySpeed / getDruidBeastKnownForms + rulesFactory delegators — == the #89 follow-on's three dead druid exports, DEDUPED, one dispatch; still pinned-as-candidates in classRules.test.js per the ledger).
3. `applyExhaustionSpeedPenalty / getTotalTravelTime` (travelService.js — the real export is `applyExhaustionSpeedPenaltyToBudget` :51 (name drift); `getTotalTravelTime` matches NO export pattern (refs=2, exportfiles=0) — investigate the actual symbol first).
4. `moveLinkBetweenSessions` (sessionPlannerUtils.js:199; refs=1 = definition-only; the "+ Sessions.jsx inline-reimpl refactor rec" is ADVISORY — the Sessions.jsx refactor itself is a separate rec, not this deletion; the backlog carry-note lists "Sessions.jsx handleMoveLink→util refactor" as its own tidy-up).
5. `computeSkilledToolUsage` (the #2064 entry says it's a dupe of skilled-pool.js math — investigate WHICH symbol: skilled-pool.js:134 exports `computeSkilledToolUsageOnly` (~8 refs, 2 export-files) — census the actual dead member).
6. `applyRaceBuffsToPlayerData` (raceBuffService.js:173) + the Trance re-push dead branch (#2048 — two parts, one entry).
7. Test-utils duo: `createMockAutomationExpressions` (:22) / `normalizeAbilityName` (:12) in automationInfoBuilder.test-utils.js (BASE_FEATURE already consumed; the #2092 entry — census whether remaining test lanes still import them).
8. `infoBuilder elemental dead builders ×3` (batch-flush era; recover specifics by grepping the ledger/backlog for "elemental" + dead-builder context).
9. `useLoggedDiceRollEventHandlers:45-47 fake-registry rec` (#2078).
10. `getHighestMajorLevel` (FULLY SPECCED in the backlog 🗑 section: classRules2024.js:190-205 producer + classRules2024.test.js:381-411 describe + stale header note :26-31 retires in the same change; fixpass#27's zero-consumer census stands — pre-deletion re-verification still required per tier law; 17 refs are mostly the 13 inert sibling mocks + test pins).
**Named additions (gated-ruling-package "Then the tier phases" list):**
11. `healingName` fallback branch (LogHpHealingEntry `|| entry.healingName` — fixpass#45 🗑 candidate; re-verify: healingName rides healing-popup EVENTS (live) — only the LOG-ROW fallback branch is the candidate; renderer cleanup, owner-visible copy unchanged).
12. `usePlayerDragging` handlePointerLeave (#87 census — zero production consumers; Map.jsx destructures 4 members only; its own test is the only caller; asymmetry context: the player-drag lane has no leave leg wired at all — benign).
13. warMagic dead auto-hit branch (#81 follow-on — "the 🗑 filing remains untouched (tier phase)").
14. reactionSaveHealHandler unreachable string fallback (#85 follow-on — the `dsResult.result === 'nat20' || 'stable'` legacy OR-chain, now ~:205; the sibling service fixed this shape at #1400).
15. `deathStrikeSaveBonus` (fixpass#2 report — set-never-read popup payload; zero-consumer re-verify then delete per tier law, or report/keep if a consumer is found; the #101-era handlePlainDamage hoist still SETS it).
**The :614 siblings (backlog batch-flush 🗑 entry, run2#2527-era):** `loadQuest` (questsService.js:93 — its test's "flagged for source removal" retirement path is pre-noted in #140's follow-ons), `getEnergy`, `displayValue`.
**PLUS the standing method:** grep the backlog file for in-text 🗑 tags to build the complete remaining inventory (the STRUCTURAL NOTE at the 📌 header: in-text tier tags are AUTHORITATIVE; batch-flush entries interleaved — known live examples: bastionOfLaw handleClearWard :776 + its 📌 mock-key companion :777; useConfirmableFlow export-keyword removals :1552/run2#3340; the polymorphService twins getActivePolymorphs/getPolymorphCaster per the #139 follow-on; every PHASE PROGRESS stamp's reported follow-ons).

**After 🗑 exhausts:** tier order per the recorded go-ahead — ⚠ Cat1 FIX ALL (unlogged-refusals families ×10+, injection-audit ×3, abilities-ARRAY ×3, ||-chain ×4, EA residual ×3, regenerateHandler lane-verification, ArcaneWard dead UI, tempHpBuffHandler wiring, seededCampaign PUT, maps.js:1614 + map-lane fallback sweep, case-strict triage list, #84's logFeatureRefusal facet, + the session-5 ⚠-tagged discoveries) → ⚠ Cat2 FIX per no-fallback (NaN-GATE family ×4 + ~20 census, useCustomHandlers twins, postCastHeal/massHeal healer-frame, checklistProgress, travel-hook {q,r} fixtures, #71's bare-.bonus siblings) → ⚠ Cat5 FIX ALL minus the two coverage-gap items → 📌 fix-all (backlog + every session stamp's 📌 follow-ons — the stale-comment clusters accumulated this session are numerous) → residuals (fix live code-side ones) → FINAL TALLY (fixed / skipped-by-choice / already-fixed + gated-ruling outcomes + the uncommitted-work reminder). Read test-maintain-backlog.md SECTION-BY-SECTION — never wholesale. Category membership is adjudicated per item AT DISPATCH; anything data-gated routes to the ruling package.

### Session-5 lessons (carry forward)
1. **Owner-authorized rulings can carry factual errors — verify-and-flag, don't propagate.** Item 9's "20-ft (2024 PHB)" gloss was disproven by the dispatch's own verification (5 book/SRD sources + the repo's canonical spells.json + git authoring) and corrected WITH a veto flag; item 7's "(+ 2024 twin)" claim was likewise corrected in-package. The pattern: census-first + primary-evidence citation + prominent flag beats silent compliance.
2. **The pruned-era 🗑 headline list is heavily eroded — 5 of 30 adjudicated entries were stale/consumed** (illusoryReality, multiTarget, boonOfRecovery, animalFriendship, processGreaseAreaSave — the last compiled against a SUPERSEDED archived-playbook claim the ledger had already adjudicated the opposite of). The census-first law + STOP-REPORT branch caught every one with zero wrong deletions. Keep verify-first for every remaining entry; expect more stales.
3. **Tier-law shape refinement (the #139 lesson):** a member with zero PRODUCTION consumers whose TEST lanes directly call it to verify live behavior is NOT safely deletable/demotable (summonCreatureFromObject: 8 direct-call pins + one unrepresentable pin → kept LIVE + owner follow-on). Orphan pins of the member's OWN behavior are the clean-delete case (#141/#142/#143). Adjudicate the shape per member; report the reasoning.
4. **Same-name collisions are a recurring trap** — isLargeFormActive (flag key), magicalCunningUsed (runtime key), regenerateActive (runtime key), _FastHands_usedRound (latch key): the dead-export FUNCTION beside a live KEY/flag symbol. The function-vs-key guard is now standard in every 🗑 prompt.
5. **Family dispatches scale well** (handle*Confirm 15 members, restoreUses 5, arcaneWard 4, overchannel 4, portent 3, planner-services 4, truePolymorph 5): one heading entry = one item = one dispatch, stamp EVERY consumed backlog line; the per-item law held because families were single headline entries.
6. **Orphan cascades are real but bounded** — deleting an export can orphan a header-claim-documented sole caller in ANOTHER module (#141→#143 buffApplier). When a deletion's report names a cascade, dispatch it as its own item (never batch mid-dispatch); the cascade dispatch re-verifies independently.
7. **Stale-heading pattern for the NEXT sessions:** several heading entries name symbols that no longer match current bytes (applyExhaustionSpeedPenalty→…ToBudget; computeSkilledToolUsage→…Only?) — anchor on the FAMILY/MODULE, census the actual surface, report the name drift.

### Standing rules recap (unchanged)
One fresh subagent per bug (family exceptions per the handoff groupings + single-heading-entry families); scoped `npx vitest run --bail=1` + `npx eslint` per lane, NEVER the full suite; `npm run lint && npm run test:run` ONCE per ~5 fixes in the background, gating the next dispatch (**sweep #22 overdue at session end — run it FIRST**); record every outcome next to its item (backlog PHASE PROGRESS stamps are the 🗑-phase record); campaign lockdown (test-campaign only — never Frostfall / Testing G1/G2/G3 via UI/routes; the ONLY sanctioned campaign-file operation is cold-disk no-legacy migration when a dispatch's census demands it); public/data/** read-only (Data Authority) EXCEPT owner-sanctioned ruling edits (the items 2/6/8/9 pattern — quote the ruling verbatim in the dispatch prompt); git read-only (no commits without fresh owner permission); no game-state timers; server-first runtime state; registry-first effect keys; turn-seam duration ladder (1 round = 6s; <1min no marker; ≥1min<1h 'combat'; ≥1h<24h 'rest'; ≥24h 'longRest'; indeterminate = manual GM only).

---

## SESSION 6 HANDOFF (bug-fix dispatch orchestrator, 2026-12-14 — 🗑 tier MID-PROGRESS; owner-directed stop after fixpass#186)

### Where the loop stands
- **This session dispatched fixpass#144–#186 (43 dispatches).** #144–#159 consumed the 15-item heading list + the :614 siblings; #160–#186 worked the in-text 🗑 inventory (:399 INFLUENCE_TIERS → reactionDebuffHandler :94-96 + the :471 follow-on). Outcomes: **~31 landed deletions/demotions/conversions** + **~12 zero-edit verdicts** (STOP / consumed / ALREADY-DELETED / reclassified / re-filed). **ZERO wrong deletions across the whole phase** (census-first discipline held). Per-item stamps: backlog PHASE PROGRESS 31–73 (authoritative record).
- **Sweeps #22–#28 ALL GREEN** (7 sweeps). Last verified baseline: **SWEEP #28** (3919 files / 36,400 tests / 0 failures; lint 0 warnings; 217.97s). **Fixes #178–#186 (7 edits: #178/#179/#180/#181/#184/#185/#186) landed after it → SWEEP #29 IS DUE: the next session's FIRST action is `npm run lint && npm run test:run` in the background (gating the next dispatch).**
- **Working tree: ALL fix-pass work UNCOMMITTED** (source + tests + plan files). No commit authority — git read-only per standing rules; fresh owner permission required for any commit.

### Owner adjudications pending (collected — do NOT dispatch without the owner)
1. **Item 7 benefit-1** (Healer kit-stabilize +1 HP): STOP-REPORTED (#109) — options (i) build a kit-stabilize automation lane (NEW disk row = data-authority ruling), (ii) GM-advisory toggle mirroring the item-1 magicalWeaponAttacks idiom, (iii) status quo (benefit 1 documented as unmodeled). [CARRIED from SESSION-5]
2. **#139 summonCreatureFromObject demotion:** zero production consumers outside the module, BUT the #1985 lane directly imports+calls it (8 behavior pins; one — "short-circuits no_monster BEFORE any combat read" — unrepresentable through the live entry) → kept LIVE; demotion needs #1985 lane surgery. [CARRIED]
3. **Item 9 radius veto flag:** the restored Sonic Boom clause is 10-foot-radius (book-verified); if the owner wants a 20-ft house-rule buff: one-token follow-up. [CARRIED]
4. **#140 server-leg symmetry** (jsonEntityCrud): client-unreachable server legs after #140 (GET factions/:id + GET notes/:id single-item + POST settlements whole-array — DELETE legs remain in use); owner call whether to retire. [CARRIED]
5. **#144 matchesExtraReachCondition demotion option (NEW):** export surface dead (zero external importers) BUT the function is LIVE in-file (resolveMeleeReachBonus → contextBuilder-map → CharActions Battering Roots lane); un-export demotion = #139-shape lane surgery → owner ruling; status-quo is the recommended default.
6. **#156 warMagic three (NEW; STOP-REPORTED, premise falsified — 2024 Vampiric Touch L3 is a heal+damage spell, making the auto-hit fallback REACHABLE):** (a) `half_damage` engine gap (Data-Authority — the 2024 VT heal token has ZERO src/ matches; resolveHealExpression returns it verbatim); (b) rules-fidelity observation (through War Magic, VT resolves as AUTO-HIT damage — no melee spell-attack roll despite attack_type:'melee' — and the heal half is silently dropped; 2024 War Magic text is level 1-2 only so L3 eligibility is config-dependent); (c) fleet isAutoHitSpell consumers (CharBonusActions.jsx:331, CharReactions.jsx:343, CharActions.jsx:61) — each lane's heal+damage handling a separate adjudication.
7. **#177(a) resistancesValidation data-authority ruling (NEW):** Forest Gnome "Natural Illusionist" is the ONLY array-description in the 5e race data; the :53 array-join is its LIVE crash-guard (deletion throws TypeError in the wizard resistance lane). Owner decision: (i) migrate the row to string on disk (then both joins + the Tiefling fixture become a clean no-legacy removal), or (ii) rule array-shape a supported input (keep the joins). Until ruled, candidate (a) must NOT be re-dispatched as 🗑 without a fresh census. [#177(b) Dragonborn branch → no-legacy sweep, fixpass#57 family — already routed, not owner-gated.]
8. **Wire-vs-delete options (NEW; blanket-approved deletions PROCEED, wiring alternatives FLAGGED):** coronaOfLight removeCoronaEnemies (backlog :973), CONDITIONS_THAT_SPEED_ZERO (:1132), combatLoggingService exports (:1147), buildEmpoweredSpellState (:1359) — each a dead export whose DELETION is approved; if the owner wants any WIRED instead, that is a feature request.
9. **#183 coronaAuraUtils mapData param → RE-FILED to ⚠:653 (NEW):** production-dead (3 callers all omit it) but TEST-LIVE (the grid-lane test intentionally pins it as exported API); removal ripples ~16 test cases + pre-shapes the campaignName/map-channel design ⚠:653 owns (same run2#1852 filing). Stays until the ⚠ adjudication.

### ⚠-tier reclassifications + new family members (from this session's STOPs — for the ⚠ phase)
- **#171 bonusAttacksHandler.js:233-236 + :484-486 → ⚠ Cat-1 unlogged-refusal family** (reclassified from 🗑 run2#1760): a feature-holder ("Flurry of Healing and Harm") whose Hand of Harm automation is unresolvable takes full flurry damage, arms NO CON save, emits ZERO hand_of_harm_refused campaign-log rows (only an unpinned console-only :485 error) — violating the file's own zero-silent-refusals comment (:238-240). Fix shape = logFeatureRefusal idiom (refusalLog.js); fleet precedent armorOfAgathys MA-1215 :76-95 "refusal row per W13=A" for the identical unresolvable-automation class. Cat-1 shape / Cat-2 latent caveat (data-gated reachability); the console-error-sufficiency counter-argument (no-fallback doctrine + :485 already errors) noted for at-dispatch adjudication. The dead branch is left BYTE-IDENTICAL as the in-file fix template. **NEW family members noted (queue at the ⚠ Cat-1 phase):** guardianOfFaithHandler.js:112-123 + faithfulHoundHandler.js:105-116 "could not be resolved" refusals = console+popup only, NO campaign-log row (same unlogged-refusal family).
- **#177(b) resistancesValidation Dragonborn branch (:84-91) → no-legacy sweep** (fixpass#57 family, already routed; the claimed masking mechanism was falsified — it is eliminated upstream by data shape, Dragonborn subraces lack racial_traits).

### Resume point — remaining 🗑 queue
**The heading list (15 items) + the :614 siblings are EXHAUSTED. The in-text 🗑 inventory is MID-PROGRESS (~100 open lines remain of the 175 raw).** Method (unchanged): re-grep `^- 🗑` in test-maintain-backlog.md; cross-reference PHASE PROGRESS stamps 31–73 for consumption; census-first PER ITEM at current bytes (zero wrong deletions is the law; the pruned-era list is heavily eroded — expect more ALREADY-DELETED / stale / premise-falsified / partly-live STOPs). **Next filed resume point: SavePromptModal.jsx:121 dead branch (run2#1937)**, then SavePromptModal.jsx:314 forceRollTo20Ref (run2#1941), CharSheet.test-utils.jsx:9 mockPlayerSummary de-export (run2#1973), PrimalCompanionSummonModal.jsx:66-67 ct.description (pass #1987), SaveAttackAoeModal.jsx:575-592 TRAP_BLOCKING clone (pass #1992), WizardStepMagicItems.jsx:236-247 array-description (pass #2032), EncounterModal.jsx rename arm (pass #2055), TargetWithCheckboxes/WithTypePopup (run2#2130/2131), sessionService readActiveSessionName (run2#2196), … (the re-grep is authoritative — never wholesale-read the backlog).
**Session-only follow-ons still QUEUED (🗑-class):** skillValidation/index.js:15 dead barrel re-export (PP35) · deathStrike 4 fields deathStrikeDoubled/SaveRoll/SaveDc/FinalDamage (PP45 — deleting all five leaves the whole setPopupHtml updater call in the failed-save branch as the next question) · endCompelledDuel barrel member (#133f2 — may be dead plumbing; applyDamage imports it directly) · HealingEntry dead-leg cluster popupText/amount-absent/isResurrection (run2#2217 :782 — the healingName leg was removed by #154; these siblings remain) · rulesFactory dormant delegators getRulesType/getDruidMaxWildShapeChallengeRating/getRogueSneakAttack/getSenses (PP32 — CRITICAL: the 5e getDruidMaxWildShapeChallengeRating + getRogueSneakAttack are LIVE IN-FILE HELPERS; only the delegators are dead) · polymorphService twins getActivePolymorphs/getPolymorphCaster (:1047, #139f2).
**📌/cosmetic follow-ons collected this session (for the 📌 phase):** auraOfProtection leg-1 dead `drop.sourceName ||` (#182) · wildMagicSurge conditional-ellipsis (#175c — fix model: the SessionListItem/Settlements `length > 120 ? substring+'…' : full` idiom) · reactionDebuffHandler.defaultPath.test.js:17-21 stale header (#185) · LogHpHealing.test.jsx:9-22 + :103-106 stale (#154) · automationInfoBuilder.test.js:27 stale (#150) · veer-homing-graze.test.js:7-8 stale (#172) · buffApplier.js:2-3 caller-list (#149) · the six-compute-lane-headers cluster (#141/#143) · lionAuraUtils.test.js:49 wording (#181) · utils.test.js:14-15 (#162) · CharActionModals.test-utils.test.jsx:11-12 + mock-param fn (#163) · resistancesValidation stale test headers (#177) · coronaAuraUtils filing correction (3 callers not 2 — #183).

### Session lessons (carry forward)
1. **Census-first + STOP-REPORT escape hatches are LOAD-BEARING — ~12 zero-edit verdicts this session, ZERO wrong deletions.** Stale/consumed/premise-falsified entries are common in the pruned-era inventory (#146/#148/#151/#166/#167/#169 ALREADY-DELETED or stale; #156/#177 premise falsified at disk census; #144/#182/#183 partly-live or test-LIVE STOPs). Always re-verify at current bytes; always keep the STOP branch.
2. **The in-file-caller check splits families (#144/#145/#178):** a zero-cross-file-importer member may still be called IN-FILE by a live export (#144 matchesExtraReachCondition; #178 hasBardicInspiration → DEMOTION not deletion; #145's 2024 druid getters). Now standard in every 🗑 prompt.
3. **Dead guards/refusals need a 🗑/⚠ adjudication (#171 vs #185):** a dead refusal-logging guard may be a ⚠ silent-refusal symptom (reclassify + KEEP the template — #171 bonusAttacksHandler) OR truly redundant dead code handled upstream (delete — #185 reactionDebuffHandler). Ask per guard: is the case handled upstream (🗑) or silently dropped (⚠)?
4. **Test-LIVE ≠ production-dead (#183):** a parameter with zero production callers may still be a test-pinned exported API (#183 coronaAuraUtils mapData — the grid-lane test intentionally pins it). The #139-shape applies to TEST callers, not just production.
5. **Partly-live guards are STOP cases (#182):** a filing's "dead guard" may be half-live (#182 auraOfProtection leg-2 `bonus <= drop.bonus` is load-bearing — keeps the strongest dropped bearer). Retire the entry as MIS-SCOPED; fold the valid dead-leg observation into 📌; do not force the deletion.
6. **The 2026-11-27 test-maintenance-era commits (796f74271, e164d40ea) consumed multiple pruned-era test-deletion entries that were never stamped** (#166/#167/#169) — expect more ALREADY-DELETED on test-deletion entries; git-archaeology (git log -S / git show <commit>^) recovers the proof.
7. **Line-cite drift is universal** — every run2/pruned-era cite has drifted (and the orchestrator's own PHASE PROGRESS stamps shift the backlog lines too). Anchor on symbol/file + re-census at current bytes; NEVER trust cite line numbers.

### Standing rules recap (unchanged)
One fresh subagent per bug (family exceptions per the handoff groupings + single-heading-entry families); scoped `npx vitest run --bail=1` + `npx eslint` per lane, NEVER the full suite; `npm run lint && npm run test:run` ONCE per ~5 fixes in the background, gating the next dispatch (**sweep #29 due at session end — run it FIRST**); record every outcome next to its item (backlog PHASE PROGRESS stamps are the 🗑-phase record); campaign lockdown (test-campaign only — never Frostfall / Testing G1/G2/G3 via UI/routes; the ONLY sanctioned campaign-file operation is cold-disk no-legacy migration when a dispatch's census demands it); public/data/** read-only (Data Authority) EXCEPT owner-sanctioned ruling edits (quote the ruling verbatim in the dispatch prompt); git read-only (no commits without fresh owner permission); no game-state timers; server-first runtime state; registry-first effect keys; turn-seam duration ladder (1 round = 6s; <1min no marker; ≥1min<1h 'combat'; ≥1h<24h 'rest'; ≥24h 'longRest'; indeterminate = manual GM only).
