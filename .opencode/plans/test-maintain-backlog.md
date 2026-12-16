# Source-Bug Backlog — ⚠ / 🗑 / 📌 tiers + batch-flush context

> Split out of .opencode/plans/test-maintain-bugs.md on 2026-12-13 (fix-pass orchestrator).
> Contains the OPEN ⚠ (adjudication), 🗑 (dead-code) and 📌 (tidy-up) items plus the batch-flush
> provenance context, in original order. Settled items were removed in the same prune (git history
> holds the pre-split file). These tiers require owner approval before dispatch — batch the approval
> question per tier; read section-by-section, not wholesale. The OPEN 🔴 fix queue lives in
> test-maintain-bugs.md.
>
> **OWNER DECISION (2026-12-13): the 🗑 tier is BLANKET-APPROVED** — dead-export / dead-code
> deletions proceed automatically once the 🔴 queue is empty (re-verify zero-consumer at current
> bytes per deletion; retire pins in the same change). ⚠ and 📌 still require owner questions
> before dispatch (⚠ once per item; 📌 one batched question at section start).
> See .opencode/plans/bug-fix-handoff-notes.md.
>
> **OWNER DECISION (2026-12-13, fix-pass orchestrator session 2, live category answers):**
> ⚠ Cat 1 (clear code-side fixes w/ fleet precedent, ~60 items) = **FIX ALL**;
> ⚠ Cat 2 (latent/defensive-only, ~25) = **FIX per no-fallback doctrine**;
> ⚠ Cat 3 (rules-fidelity / data-authority / design-intent, ~25) = **SKIP + COLLECT for owner ruling**;
> ⚠ Cat 4 (fleet-wide architectural, ~10) = **DEFER** (report in final tally);
> ⚠ Cat 5 (test hygiene/markers/cosmetic, ~30) = **FIX ALL except the two coverage-gap items**
> (slasher/piercer step tests, sanctuarySave dedicated test — collect for owner ruling).
> 📌 tier = **FIX ALL** (owner, same session). Residual tickets = **FIX live code-side ones**.
> Dispatch order: 🔴 queue → 🗑 → ⚠ Cat1 → Cat2 → Cat5 → 📌 → residuals → final tally + ruling package
> (gated 🔴 ×9 + Cat3 + Cat4 + coverage gaps). Category membership is adjudicated per item AT DISPATCH
> (full read of each item); anything found data-gated routes to the ruling package instead of a fix.
> Cat-4 scope addition (fixpass 2026-12-13): the campaignName-drop READ family (useLoggedDiceRollAttack.js:607,
> saveAttackHandler.js:35/:176, saveOnlyHandler.js:96/:188, reactionBonusHandler.js:211/:219,
> choiceStorage.js:22, stinkingCloudHandler inconsistency) is SUPERSEDED into the Cat-4
> campaign-scoped-reads refactor — getRuntimeValue is 2-param fleet-wide, the arg is dead at every
> call site, so no individual dispatch adds it. The refactor must thread campaign context through
> reads and verify each of these call sites when it lands.

## ⚠ Suspected / needs adjudication

> The 2026-11-29/30 program's ⚠1–⚠10 adjudications are all settled (fixes #15–#29; owner rulings
> Q1–Q12, W1–W22, D1–D7; lanes G1–G12d, WW1–WW2). Full record in git history. The open ⚠ items
> below are the batch-flush ones (chronological, newest at the bottom).
>
> **⚠ PHASE (SESSION 9, started 2026-12-15, dispatch-only orchestrator):** category rulings in
> effect (owner 2026-12-13/14): Cat1 FIX ALL · Cat2 FIX per no-fallback · Cat3 SKIP+COLLECT ·
> Cat4 DEFER · Cat5 FIX ALL except the two coverage-gap items; order Cat1 → Cat2 → Cat5 → 📌 →
> residuals → final tally. Per-item class adjudication AT DISPATCH; data-gated → ruling package.
> Sweep cadence: baseline SWEEP #50 green; SWEEP #51 GREEN 2026-12-15 after fixpass⚠#1–#5 (lint 0
> warnings; 3916 files / 36,338 tests / 0 failures; 154.56s; delta +3 exact = PP4's erasure-guard
> 4→5 + PP5's handler 11→13; PP1–PP3 count-neutral flips) — next sweep due after ~5 more fixes.
> SWEEP #52 GREEN 2026-12-15 after fixpass⚠#6–#11 (lint 0 warnings; 3917 files / 36,354 tests / 0
> failures; 154.16s; deltas exact: +1 file = PP7's maps.create-players-shape.test.jsx; +16 tests =
> PP7's +9 + PP8's +1 + PP9's +3 + PP10's +3; PP6/PP11 zero-edit) — next sweep due after ~5 more
> landings (Wave A dispatch next).
> **⚠ PP12 (fixpass#12, 2026-12-15):** injection-audit WAVE A — **10/10 SITES FIXED** (8 source +
> 9 test files; +532/−12): every GM-authored markup sink sanitizeHtml-wrapped — IllusoryReality
> (player-typed name face) · BoonFate/BendFate (reactionBonusHandler family) · WarMagicSpell/
> Cantrip · OpenHandTechnique ×2 sinks · AttackRiderModal ×2 sinks · SecondaryTargetModal sink-level
> (covers all 19 consumers). Allowlist verified b/strong/i/em/br all present (sanitize.js:19/25) —
> no widen, no STOP. MUTATION-PROVED per sink (revert → both hostile arms fail; #4's migrated :96
> `<b>Web</b>` pin passes under mutation BY DESIGN — markup contract vs hostile discrimination; #10's
> flip extends to the versatileTrickster supplier-chain pin proving ARM:128→STM:292). 29 tests added,
> 1 pin migrated, ZERO deleted; pre-existing pins pass byte-identical (benign DOM identical under
> wrap). Supplier net (§4.1): 19 STM consumers + un-enumerated lanes traced — all markup suppliers
> allowlisted, zero non-allowlisted tags. 18 files/182 tests green; eslint 0 on 17 files. WAVE B
> READINESS: FeyTaunt ×4 innerHTML pins survive (comment-only) · repulsion-breath:175 survives +
> stale ref :179→:559 · CreatureSelectionModal:559 still RAW (distinct component, deliberately
> untouched) · stub-shape updates deferred to Wave B · precedent fleet = 13 sanitize wraps.
> **⚠ PP13 (fixpass#13, 2026-12-15):** injection-audit WAVE B — **5/5 SITES FIXED** (46 files/370
> tests green; eslint 0 on 16): FeyTaunt:598(now :605) · FeyReinforcements:28(:35) ·
> DragonCompanion:27(:34) · CreatureSelectionModal:559(:575) sink-level wrap + **#43 :561(:577)
> CO-WRAPPED — override clause FIRED**: full byte-enumeration of all 28 CSM importers found **five
> markup-capable note= suppliers the triage's SAMPLED census missed** (AOEConditionModal:698
> `<strong>${conditionLabel}</strong>` markup+data · HypnoticPattern:272 · MassSuggestion:387 ·
> Sleep:65 · TashasLaughter:398 static `<strong>`) — the entire shared/ SaveAttackAoe family was
> never sampled; verdict+evidence documented in the CSM:560-574 comment block; live proof
> AOEConditionModal.test:123-125 passes through the wrapped sink. Allowlist re-verified (br/b/em/
> strong) — sanitize.js untouched, zero STOPs. Pins: comment-only migrations ×7 files — every
> byte-exact pin SURVIVES (raw vs wrapped serialize identically for allowlisted tags — deliberately
> non-discriminating, which is exactly why comment-only is correct here); hostile arms correctly
> ABSENT (no player/GM-authored path on any Wave B sink). Stubs updated ×5 (EA ×3 +
> CharSpells.Popups.targetSelection:198 + census-addition ma1673-vrock-spores:107); verified-
> unaffected ×6. TRIAGE CORRECTIONS (recorded in injection-wave-triage.md status header):
> CharActionSpellPopups:90 feeds SecondaryTargetModal (Wave A), NOT CSM · #43 bucket N SUPERSEDED →
> co-wrap · Wave C must run the §4.1 supplier net for #22 AttackRiderManeuverPrompt (shared/
> fan-out class).
> **⚠ PP14 (fixpass#14, 2026-12-15):** injection-audit WAVE C — **9/9 SITES FIXED** (8 components;
> 101/101 primary + 94/94 sibling + 26/26 #20 maneuver net + 36/36 supplier net + 40/40 ripple;
> eslint 0 on 16 files; mutation proofs 9/9 via backup→restore harness, byte-exact). All plain-text
> sinks → plain JSX text + never-return comments (class + GM face named per site). Zero STOPs/
> re-routes — every producer template byte-plain. #22 supplier net (MANDATORY): executeActionManeuvers
> .js carries 6 markup-capable templates (:158/:281/:323/:394/:661/:914) — NONE feed Wave C sinks
> (modal descriptions → SecondaryTargetModal Wave A sanitize lane; popup results → CharSheet
> sanitize lane); no missed injection face. TRIAGE UNDER-COUNT found + MIGRATED (never deleted):
> AttackRiderManeuverPrompt.test:163 + WeaponMasteryModal.test:176/:189 fixture-markup pins DID
> assert injected-HTML behavior (triage said "none") → producer-shape plain + escaped-render
> coverage. Tests: 8 files +10 added, 2 in-place migrations, 0 deleted. WAVE D READINESS: trust
> bytes over the pin-status column (grep fixture markup before accepting "none"); #26 shape
> transfers from #23 (sibling handler family); #20 production-dormancy precedent (defense-in-depth
> shape-unification, still correct); NEVER plain-escape a description= producer feeding
> SecondaryTargetModal/CharSheet popup lanes (SANITIZE shape — EyebiteEffectModal:528 precedent).
> **⚠ PP15 (fixpass#15, 2026-12-15):** injection-audit WAVE D1 — **9/9 SITES FIXED** (#24–#32;
> 9 files/95 tests + ripple 8 files/104 green; eslint 0 on 18 files; mutation-proved 9/9 in ONE
> scripted pass — each restored sink fails exactly one census pin, zero collateral, byte-exact
> restores). Uniform plain-JSX-text shape + never-return comments (producer file+function + the
> data-derived interpolations named). Critical gate passed everywhere (no producer feeds
> SecondaryTargetModal/CharSheet markup lanes; the CharSpecialActionsModals:121 wrapper-synthesis is
> host-lane markup around a plain producer description — sanitize lane intact). PIN-DISCIPLINE
> DISCOVERIES beyond the triage column (under-count pattern — the "none" rows carried fixture-echo
> pins): #24 test:126/:153 `<p>/<strong>` + tagName-STRONG behavioral pin MIGRATED · #26 :19
> fixture-`<p>` + :102 shape-dependent assertion MIGRATED (its "comment-only" row under-counted) ·
> #27 test:151/:159 `<p>` + closest('p') MIGRATED · known migrations #29/:147-161 + #30/:14+:142
> confirmed and INVERTED (hostile-input census shape). ZERO deletions — every removed assertion
> migrated to an equivalent-or-stronger census leg. Tests 87→95 (8 added + 1 inverted). D2
> READINESS: run the same discovery grep (fixture markup strings PLUS querySelector/tagName/
> closest/innerHTML assertion patterns) before accepting any "none"/"comment-only" verdict — #35
> test:24 and #36 test:80/:110 deserve the same byte-level skepticism; #33 inherits the
> weapon-mastery handler family shape from #26; repeat the wrapper-synthesis gate check for #39/
> #41 (shared/ fan-out).
> **⚠ PP16 (fixpass#16, 2026-12-15):** injection-audit WAVE D2 — **9/9 SITES FIXED** (#33–#41;
> 15 files/141 tests green ×2 runs pre/post-mutation; eslint 0 on 18 files; mutation-proved 9/9
> (D1's single-scripted-pass model — each restored sink fails exactly one census pin, zero
> collateral, cmp byte-exact). Zero STOPs — every template/producer plain-verified (incl. #35's
> Fiendish-Resilience delegation leg + #41's both-disks option data re-verified). Under-count
> pattern continues: #39 CombatStanceModal fixture-markup pin at test:131/:152 MISSED by the "none"
> column → migrated; #33's header posture comment (:13-20 "sanctioned trusted-content HTML"/fix#17)
> rewritten; #35/#36 skepticism mandates came back CLEAN. Shared/ trio critical gates passed (host
> mounts plain prop-forward only; supplier nets self-modal-only). Tests: 2 inverted + 7 census added;
> ZERO deleted. #41 registry-extensibility REPORTED for the owner packet (preference-sensitive
> shape — registry-proof vs plain-purity; no decision made). **INJECTION-AUDIT FAMILY COMPLETE:
> Waves A+B+C+D1+D2 = 44/44 active sink sites adjudicated (14 SANITIZE wrapped · 27 PLAIN-ESCAPE
> escaped · 3 NO-ACTION-SAFE); Wave E = documentation only (#42 verdict recorded PP11 · #43
> co-wrapped via B · #44 ChoiceListModal dead component → OWNER PACKET, #139-shape test-LIVE).**
> SWEEP #53 GREEN 2026-12-15 after fixpass⚠#12–#16 (lint 0 warnings; 3917 files / 36,408 tests / 0
> failures; 186.45s). Delta +54 observed vs +53 tallied (Wave A +29 · B +0 pin-only · C +9 · D1 +8
> · D2 +7) — the +1 sits in a Wave B/D2 file whose stamp recorded PIN counts / structural it.each
> blocks instead of raw test counts; zero failures = no regression signal; reconciled-by-
> elimination. LESSON recorded: future dispatch prompts mandate RAW per-file test counts (vitest
> summary numbers), not pin counts. Next sweep due after ~5 more landings (⚠#17 in flight).
> **⚠ PP17 (fixpass#17, 2026-12-15):** unlogged-refusal residue PART (i) — **8/9 FACES FIXED
> (10 faces incl. healingHandler's four gates), 1 STOP-REPORTED**: buffHandler requiredLevel
> (now :151-171) + twinklingConstellation level-10 (:54-73) + largeForm level-5 (:11-31) →
> `insufficient_level` · healingHandler gateHitDiceCost/gateBloodied/selfHealingHpRefusal both legs
> → `insufficient_hit_dice` / `not_bloodied` (campaignName threaded through the single call site) /
> `at_zero_hp` / `at_full_hp` (full-HP leg carries the in-popup W13=A tell "No use spent.") ·
> autoReroll :408-420 + psionicStrike :145-157 + psychicTeleportation :16-34 + protectiveField
> :24-42 → `no_psionic_energy` (fleet twins guardedMind:79 / confirmPsychicWhispers:992). All
> flips IN PLACE — RAW counts 145→145, zero adds/deletes (every face had a pin; secondWind.test
> gained the logService mock to carry the new census). 145/145 + warm ripple 69 files/885 +
> autoReroll siblings 38/38 green; eslint 0; no-timers-guard OK. STOP-REPORT: zealousPresence
> already-active (:66-69) = NO-OP CONFIRMATION, not a W13=A refusal — fleet twins bulwarkOfForce
> :14-25 / elementalAttunement :5-16 / reactionBonus :455-457 return the identical "already active"
> popup with ZERO rows; no fleet already-active token exists; the honest no-log pin stays correct.
> FOLLOW-ONS: psionicStrikeHandler :161-166 oncePerTurn latch gate = GENUINE unlogged refusal (not
> named by PP2) → queued into the part-(ii) dispatch · OBSERVATION: fleet split on already-active
> logging (toggle-aura family zero rows vs sorceryHandler:71-83 / tranceOfOrderHandler:21-42
> bespoke `<feature>_refused already_active` rows — the resource-transformation family) — idiom
> divergence, outside this family's scope.
> **⚠ PP18 (fixpass#18, 2026-12-15):** unlogged-refusal residue PART (ii) — **5/6 FACES FIXED, 1
> STOP-REPORTED**. A bonusAttacksHandler (PP58 reclassification): the live silent path
> (resolveFlurryHealingHarm's `!handOfHarmAuto` block, directly after the KEPT console.error, once
> per flurry) now emits `hand_of_harm_refused` / reason `automation_unresolvable`; dead branch
> BYTE-IDENTICAL (diff = import + one hunk, confirmed); behavior carve-out honored (full-damage /
> no-save pins). B1/B2 guardianOfFaith:112-123 + faithfulHound:105-116 → `damage_ladder_unresolvable`
> byte-exact armorOfAgathys MA-1215 token+why. D reactionDamage length-0 gate →
> `no_chosen_resistance_types` — GENUINE post-press refusal (disk row '1 reaction'; W13=A outranks
> the "as intended" pin framing; holderHitRefuse entry not conflated; mid-chain ×5 zero-log rows
> kept honest = residue). E psionicStrike :161-166 oncePerTurn → `already_used_this_turn` (EXISTING
> fleet token — executeActionManeuvers:237, pinned combatSuperiorityGrantAttack.mn003.test.js:199;
> round/rest latch near-misses documented in-comment). C primalCompanionSpellShareService :64-67
> STOP-REPORTED zero edits: internal eligibility gate on a PASSIVE rider (casting_time:'passive');
> both production callers (useCustomHandlers:204, execution/index.js:764) fire-and-forget discarding
> the return — the handler popup lane is test-only reachable; sibling fleet norm identical
> (smiteOfProtection:17-28, inspiringSmite:18-29); a row would deviate + add per-cast noise for
> companion-less holders. RAW counts: cla144 11→12 (+1 Face-A census), rest in-place; 97/97 affected
> + 13 files/185 ripple green; eslint 0; no-timers OK. FAMILY-CLOSURE: NOT closed — residue
> inventory (report-only): reactionDamage mid-chain ×5 + :165 adjacent-damage round-latch
> (divergence from the logging refuse()) · dreadAmbushHandler:56-63 latch (its zero-uses gate IS
> logged — in-file divergence) · hurlThroughHellHandler:31 latch (file has no log import at all) ·
> psionicStrike resolveThrustChain:68-70 silent rider-skip (semantically distinct) · Face-C
> alive-gate family :69-75 (same STOP verdict) · toggle-aura idiom divergence (excluded). NEW OWNER
> PACKET observations: (a) Face-A's no-CON-save behavior defect (unresolvable automation ⇒ flurry
> silently lacks the Hand of Harm save — logging fixed, behavior NOT fixed, 🗑 carve-out per PP58);
> (b) Share Spells success popup dead in production (both callers discard — caller-lane surfacing).
> **⚠ PP19 (fixpass#19, 2026-12-15):** unlogged-refusal family CLOSURE SWEEP (part iii) —
> **FAMILY CLOSED vs the named residue inventory. FIXED ×8 + 2 documented STOPs.** FIXED:
> dreadAmbush latch (in-file divergence — its zero-uses gate logs) → `already_used_this_turn` ·
> hurlThroughHell latch (file had NO refusal-log import — added) → same token · reactionDamage
> adjacent-damage round-latch (divergence from the logging refuse()) → `already_used_this_round`
> (parry fleet token, mn013.test:130-pinned) · Energy Redirection mid-chain ×5 ALL adjudicated
> Face-D (press lane traced: handleReactionClick → disk row '1 reaction'; every gate = terminal
> popup denial of a press; STOP branch evaluated per gate, fired nowhere) → `no_combat_context` /
> `no_recent_attack` / `not_target_of_last_attack` (holder-hit-lane twin = in-file precedent) /
> `damage_type_not_chosen` / `no_redirect_target`. STOPs: psionicStrike resolveThrustChain
> rider-skip = Face-C silent internal gate (no popup/row/console surface; honest pins :506-513
> stand, zero edits) · primalCompanion alive-gate family re-confirmed (zero re-litigation). All
> flips IN PLACE, RAW 157→157, zero adds/deletes; 8 files/157 green both runs; eslint 0; no-timers
> OK. **CLOSURE TALLY: PP1 (9 faces) + PP2 (3) + PP17 (10+1 STOP) + PP18 (5+1 STOP) + PP19 (8+2
> STOP) = 35 faces fixed, 4 documented STOP verdicts.** Collected observations (NOT chased per the
> closure rule) → FILED as the new ⚠ residue-batch entry below (part-iv candidate): reactionDamage
> non-latch ×6 + melee popup + resolveSaveBranchTarget + thoughtShield ×2 (CLA-361 comment
> divergence) · hurlThroughHell ×6 (no-target soft-advisory shape) · dreadAmbush attack gates ×3 ·
> psionicStrike checkTriggerGate ×7 ("no Psionic Energy spent" tells — trigger-gate-vs-refusal
> adjudication) + the bespoke telekinetic_thrust_refused row idiom (EXCLUDED — bespoke class, owner
> packet candidate).
> **⚠ PP20 (fixpass#20, 2026-12-15):** abilities-ARRAY ×3 — **3/3 FIXED** (mazeHandler
> applyMazeBanishment concentration DC · expeditiousRetreatService triggerExpeditiousRetreat
> concentration stamp · friendsService setFriendsConcentrationBadge — all three fed the caster
> concentration DC; object-read `.CON?.bonus ?? 0` on the canonical ARRAY stats → CON never
> counted). Accessor mirrored from the landed precedent (getAbilityModifier from
> shared/abilityLookup.js; import depths per truePolymorphService.js:7). FLEET RE-GREP confirmed
> the filing's exhaustiveness (zero production hits remain post-fix). Pins: expeditiousRetreat
> .test 10→11 (CON SECOND in the array — kills object-read AND abilities[0] regressions; no-CON
> row → ??0) · mazeHandler.test 20→20 (DC-14 honest pin → DC 16 = 8+6+2) · friendsService.test
> 33→34 (golden DCs through the accessor; array-without-CON row) · polymorphHandler.test 37→37
> comment-only (accessor sits at polymorphService.js:49 at current bytes — :63 is
> truePolymorphService; symbol-anchored, drift moot). 6 files/120 green; eslint 0; confirmed-clean
> four remain clean. FOLLOW-ON (collected per the deviation rule): **HealingPoolModal.jsx:371** —
> object-read on the CHA *score* (`abilities?.CHA || 10`) + non-D&D formula
> `Math.floor((chaScore - 1) / 2)` (score 16 → 7 instead of 3; standard = floor((score−10)/2)) —
> different lane/shape → FILED as its own ⚠ entry. Cosmetic: truePolymorphService.apply.test:27
> stale ":91" cite · commandingPresenceReaction.mn004.test:76 test-local mock reads
> abilities.CHA object-style (migrate at that lane's next touch).
> **⚠ PP21 (fixpass#21, 2026-12-15):** channel_divinity ||-chain FAMILY — **ALL 11 SITES FIXED**
> (filed 4 files/5 sites: spellCastHandler resolveChannelDivinityMaxCharges · vowOfEnmityHandler
> handle+applyTargetChoice · healingPoolHandler resolveChannelDivinityCharges · sacredWeaponHandler
> getMaxCharges — PLUS six fleet-re-grep deviations fixed per the step-3 rule: peerlessAthlete ·
> holyNimbus · divineSpark (CLA-092 level-table terminal PRESERVED) · conditionHandler · autoReroll ·
> combatStance consumeChannelDivinityCharge). Precedent byte-consistent (saveAttackHandler :101-102
> shape — bare find() + full ??-chain). Disk-proven (2024 Cleric L1 / Paladin L1+L2 author 0; 5e
> Cleric L1 class_specific author 0 — `||` fell through to 2). Honest pins flipped: resourceCost Q2
> split into write-table + NEW authored-0 refusal pin; vowOfEnmity/sacredWeapon quirk pins flipped;
> six NEW authored-0 refusal pins (every fixture authors 0 ALONGSIDE a nonzero class_specific —
> fall-through proof). Net +7 tests. FORCED RIPPLE (out-of-list, owner-ratify pending):
> radianceOfDawnHandler.test.js:90 sparse class_levels fixture → level-matched entry (the bare
> find() idiom THROWS TypeError on sparse arrays; the old entry was dead under positional
> out-of-bounds anyway; effective max unchanged; 13→13 green). Awareness-only classRules spot-check
> confirmed result-identical (single-operand `|| 0`, untouched). 40 files/446 tests green; eslint 0
> on 22 files. FOLLOW-ONS: 5e Paladin DATA question (backlog :1246 — owner ruling, unchanged) ·
> non-CD positional class_levels[level-1] reads (rage_damage contextBuilder-sync:133 · focus_points
> autoReroll:142 · rages combatStance:297 · sneak_attack · SavePromptModal — DIFFERENT resources,
> separate-family candidate) · the radianceOfDawn fixture migration ratification.
> SWEEP #54 GREEN 2026-12-15 after fixpass⚠#17–#21 (lint 0 warnings; 3917 files / 36,418 tests / 0
> failures; 163.39s). Delta +10 EXACT: PP17 +0 (all in-place) · PP18 +1 (cla144 11→12) · PP19 +0 ·
> PP20 +2 (expeditiousRetreat +1, friendsService +1) · PP21 +7 (authored-0 refusal pins ×7). Next
> sweep due after ~5 more landings (⚠#22 in flight).
> **⚠ PP22 (fixpass#22, 2026-12-15):** regenerateHandler lane-verification (bugs.md :200) —
> **VERDICT (ii) NOT-REACHABLE, ZERO EDITS (the verification is the deliverable; insurance 5
> files/36 tests green, eslint clean).** Trace: case-drift admission IS real (tryGateSpell
> lowercases → gate-map 'regenerate' → makePending carries the raw name) but it terminates in the
> one lane with NO name gate (runRegenerate → confirmRegenerate → applyRegenerateEffect DIRECT —
> slot paid BEFORE apply via createConfirmHandler; effect unconditional: a drifted cast pays the
> slot and gets the full effect; only artifact = cosmetic drifted-case log rows). The ARM lane is
> already #1385-folded (triggerSpells.js:67 toLowerCase) + SERVICE_HANDLED_SPELLS shield. The
> case-strict face lives in handle() with ZERO production callers (the only dispatch edge was
> excised as dead export in census #1398; no disk/campaign row carries automation.type
> 'regenerate'; the composed popup type has zero component consumers). Same-file family sweep: no
> exposed sibling. FOLLOW-ON → OWNER PACKET: handle() + isRegenerateSpell +
> regenerate_target_selection popup composition are production-dead, BUT HANDLER_MAP['regenerate']
> is the owner-cited registry shield (regenerateService.js:15-16) — removal needs an owner ruling
> (#139/#179-shape; 🗑-class if retired).
> PP22 CORRECTION (fixpass⚠#23 trace, 2026-12-15): PP22's confirm-lane claim "a drifted cast pays
> the slot and gets the full effect" holds only for level-RETAINING rows — BARE (drifted) rows are
> actually REFUSED at the SP-005 seam ("No spell slot available at level 0"). The NOT-REACHABLE
> verdict stands UNCHANGED (reinforced: zero-caller face + SP-005 refusal both block harm).
> **⚠ PP23 (fixpass#23, 2026-12-15):** case-strict TRIAGE LIST (bugs.md :201) — **1/13 faces
> FIXED (WGB unit) · 4 REACHABLE-but-HARMLESS · 8 NOT-REACHABLE (all traced) · normalize-at-source
> REJECTED (report-only)**. Load-bearing invariants (traced once, cited by every verdict): (1)
> **drift ⇒ BARE row** — every disk-enrichment path matches names STRICTLY (remapSpellRow
> spellCalc2024:729 · finalizeSpellList spellCalc:360 · lookupFullSpell execution/index:221 ·
> resolveSpellDamage find · buildUpcastLevels) → a drifted-name row never enriches (no level /
> damage / dc / concentration / casting_time / attack_type); the drift producer is LIVE (character
> JSON `spells` is a user-editable string array — the player-authoring lane). (2) **SP-005 confirm
> seam** (useConfirmableFlow:75-81/:198-208) refuses every leveled cast with slotConsumed===false —
> bare rows can never pay (`spell_slots_level_undefined` → 0) → drifted rows are refused at every
> GATED picker before executeSpellCast; the non-gated lane (handleNonSorcererCast:256-300) has no
> SP-005 refusal. FIXED face: the spellPreparationService WGB unit (:540 auth / :1228 SoF-cleanup /
> :1323 reader — 'Shield of Faith'/'Spiritual Weapon' compared with NO disk-field dependency → the
> bare-row invariant does not protect them; harm = preparation rule lost: the SoF cleanup skipped +
> the authorization verdict becomes casing-dependent) → WGB_FREE_CAST_SPELLS single source +
> spellNameIn(list, spellName) MHW-fold helper; EMPIRICAL RED ×3 shapes (oracle DENIED / zero
> cleanup writes / paid level-2 instead of cleanup) → all green post-fix; +3 tests (12→13, 12→14);
> family insurance 24 files/193 + #1385 lanes 100 + WGB producer 11/11 green. HARMLESS faces:
> execution/index :283 logGeneric suppression + :859/:860 HM/Hex rider arms + helpers.js:21
> applyHexEffects guard (SP-005-block / no-target-no-rider traces). NOT-REACHABLE:
> CONCENTRATION_RECAST_FREE_SPELLS :431/:435 · Summon Aberration :1038 · Eyebite/HM :1049/:1051 ·
> CONCENTRATION_BUFF_EFFECTS :1173 · applyNewConcentration :1252 · Spell Breaker :1277
> (casting_time enriched-only; normalizeCastingTime(undefined)≠'1 action') · :1320/:1334 ·
> noSavePath:51 (doubly guarded — the filing's expectation verified). Normalize-at-source REJECTED:
> covers gated spells only (every cited face lives on ungated/bare-row paths); comparisons read
> spell.name, not pending.spellName; row-name normalization = a DATA-REPAIR branch (no-legacy
> tension) that would silence the loud lookup console.error — the true source lever is
> character-data hygiene. FOLLOW-ONS → OWNER PACKET: (a) the bare-row degradation class (drifted
> rows = silent no-slot-payment + loud console.error + no-op execution; case-insensitive enrichment
> = a data-repair ruling) · (b) CharBonusActions.jsx:936 Hex chooser-routing drift face (harmless
> class; chooser-parity candidate) · (c) adjacent uncited same-file faces → fixpass⚠#24: :548
> Majesty 'Command' (case-exact BY DESIGN, oracle-pinned — document only) + :1309 phantasmal
> freeCastSpells.includes + :1214 'Summon Beast'.
> **⚠ PP24 (fixpass#24, 2026-12-15):** adjacent uncited case-strict faces (PP23 follow-on (c)) —
> **ZERO EDITS; all three resolved DESIGN-EXACT or NOT-REACHABLE.** Load-bearing design law
> (triple-pinned, cited rulings): the free-cast AUTHORIZATION gates are **case-exact membership BY
> INTENTIONAL DESIGN** — mysticArcanum.test:158 (#1457 exact-case membership) · shadowArts.test:194-198
> ("a lowercase cast is NOT a grant") · cla138-fey-reinforcements.test:162-164 ("exact bytes"). The
> #23 WGB fold is a **specific exception driven by a state-correction exploit** (a drifted
> 'spiritual weapon' skipped the SoF cleanup — the WGB trade-off — so the player kept both; harm
> class = skipped state-correction = player advantage), NOT a general fold-everything law. Per face:
> :548 Majesty 'Command' = DESIGN-EXACT (composite; buff-name side is a code-literal runtime row —
> no drift lane; spellName side is a WRITE-SILENT grant with no trade-off to exploit — folding would
> swap an honest refusal for a misleading phantom commit over a no-op bare row) · :1309 phantasmal
> stamp = NOT-REACHABLE (blocked by the case-exact auth gate :179 — freeCastAuthorized=false for
> drifted rows; no check in the authorization chain admits a bare row: NR level filter / mastery
> undefined level / arcanum case-exact / ritual disk-dependent) · :1214 'Summon Beast' =
> NOT-REACHABLE (downstream of :1309; lockstep-fold dependency note reported for any future
> data-repair ruling). Family insurance 24 files/193 green UNCHANGED; honest case-exact pins KEPT
> (they pin intentional behavior — nothing to flip). COLLECTED: (1) the whole free-cast family is
> case-exact by design — the large adjacent face list (:321/:797/:915 Misty Step · entrySpells
> includes family · sigSpells · naturalRecovery · arcanums · wildCompanion · consume/restore +
> disclosure lanes) NOT chased per the deviation rule — all deny write-silent grants BY DESIGN; the
> bare-row class is the true lever. (2) **WGB-consistency question → OWNER PACKET**: the codebase
> now holds case-invariant (WGB) + case-exact (Shadow Arts/Fey/Mystic Arcanum) lanes — report
> recommendation: KEEP-SPLIT + document WGB as the exception. (3) bare-row degradation class = the
> single root-cause lever for all drifted-name behavior here (owner packet (a)). CASE-STRICT
> FAMILY CLOSED (cited census + adjacent faces).
> **⚠ PP25 (fixpass#25, 2026-12-15):** the #84 logFeatureRefusal facet (= the backlog :2472
> run2#3404 item — ONE face, TWO citations, BOTH CONSUMED) — **FIXED**. saveAttackHandler
> consumeTrackedUses (now :168-211): both refusal legs now log W13=A rows before the popups —
> plain → `no_uses_remaining` (fleet tracked-uses standard; why mirrors the leg's LR popup copy) ·
> long_rest_or_expend_rage → `no_uses_remaining_no_rage_points` (compound fleet token — NOT
> long_rest_latched, which belongs to the boolean LR-latch family; zealousPresence:53
> identical-mechanic twin + the illusorySelf compound precedent) — the in-file exemplar shape
> (:107 channel-divinity / :124 wild-shape) mirrored verbatim; logs BEFORE payments ("Nothing
> spent." honest). handle-2 pins flipped (per-leg refusal rows + exactly-one-call + full census,
> automationType 'breath_weapon_refused'); THREE adjacent non-refusal lanes gained zero-log census
> pins (refusal-only insurance); handle.test 20→20 UNMODIFIED (exemplar pins pass as-is). 52/52
> green; eslint 0; no-timers OK. CROSS-REFERENCE EVIDENCE: the run2#1813 phantom-decrement ⚠ item
> (:1350-era) is CONSUMED by fixpass#84's isTrackedUsesLaneActive guard (:175, before the
> resolveUses fallthrough; zero-write+zero-read censuses handle-2.test.js:198-251) — STAMPED
> inline. FOLLOW-ON (📌 class, test-maintenance): stale test-lane header refs —
> saveAttackHandler.exhausted.test.js is cited at handle.test.js:8 + handle-2.test.js:16 but
> exists nowhere on disk or in git (git ls-files confirmed); isTrackedUsesExhausted survives only
> in comments. The :2472 line is stamped CONSUMED inline.
> **⚠ PP26 (fixpass#26, 2026-12-15):** antimagic IDENTITY SPLIT (run2#2525 ⚠ item) — **FIXED,
> verdict (a): identity unified on action.name**. Face census: Side A (dynamic via buffName :27) =
> toggleBuff/addExpiration/both popups; Side B (literal) = addConcentration :41 + FIVE log faces
> (:104-105 per-creature automation, :116-117 ability_use, **plus :136-137 removeAntimagicField
> removal log MISSED by the filing**) + the dead AMF_BUFF_NAME constant deleted. Harm face proved:
> the name-keyed concentration↔buff join (cleanupBuffsByName, concentrationService:488 ←
> cleanupConcentrationEffects:381) — a renamed cast's literal-keyed concentration missed its
> custom-named buff (masked only by the clearPendingExpirations leg running first — fragile
> redundancy, not design). EVERY other AMF consumer is effect-key-only (contextBuilder-sync:757 ·
> blockChecks WARD_EFFECT_KEYS/te.effect · execution:114 · restRules ×2 · ConditionEffectBadges:409
> · targetEffectDefinitions:671 · CreatureSelectionModal:176 · handleRemoveActiveBuff keyed by
> effect.buffName = Side-A-consistent); ZERO production `=== 'Antimagic Field'` comparisons
> (grep-proven). Q1 pin was "flagged, not cemented as intended" → flipped. DATA MIGRATION: none
> needed — the only repo-wide 'Antimagic Field' occurrence is test-campaign DivinationWizard's
> prepared-spells LIST (disk name, not runtime identity); zero stored AMF concentration/buff rows
> (read-only census, all campaigns). Byte-identity: canonical casts write identical strings
> (action.name === the literal) — the 12 canonical-name tests pass UNCHANGED (the proof). Tests
> 14→15 (+renamed-cast deactivation pin); 10 files/154 green; eslint 0; 📌 Q4 DC-fallback untouched.
> FOLLOW-ONS (reported): the block-check lane's own 'Antimagic Field' display copy (registry-label
> territory — renamed fields still block with canonical copy; cosmetic owner-ruling candidate, NOT
> a defect) · concentrationService break-logging now emits the custom name (intended unified
> identity). Item stamped CONSUMED inline.
> **⚠ PP27 (fixpass#27, 2026-12-15):** HealingPoolModal CHA face (PP20-filed entry) — **FIXED,
> verdict (a)**. Disk intent unambiguous: 2024 Celestial Patron Warlock L3 Healing Light
> (2024/classes.json:12282-12298) — `maxDicePerUse: "cha_mod"`; the cap is the CHA MODIFIER (no 5e
> twin feature; no cross-ruleset contradiction). Combined defect proven: object-read
> `abilities?.CHA` always undefined → `|| 10` fabricates a score + non-D&D `(chaScore-1)/2` → the
> cap was a CONSTANT 4 for every character (empirical red ×4 cap faces all rendered "(Max 4
> dice)"). Fix: name-key `.find(a => a.name === 'Charisma')` returning `.bonus` (fleet idiom —
> `.bonus` IS the rules value; re-deriving floor((score−10)/2) would duplicate abilityCalc, the
> real second-mechanism trap) + EXPLICIT loud absent-CHA handling (the lane's own console.error
> guard shape → "(Max 0 dice)", rolls disabled, pool untouched — never fabricates a generous cap;
> the shared getAbilityModifier was deliberately NOT imported — its `?? 0` hides the absence). The
> value feeds resolveMaxDicePerUse → the "(Max N dice)" badge + Roll disable + the applyDiceHeal
> hard commit gate (NOT pool size, NOT per-cast heal). Tests 8→10 (array-form fixture migration +
> score-16 anchor at the disk token verbatim + absent-CHA face); insurance 44 files/480 green
> (healingPoolHandler 29/29 unmodified — the ⚠#21 channel-divinity lane untouched); eslint 0.
> Sibling census: this was the ONLY remaining production object-read of the abilities array
> repo-wide. FOLLOW-ONS: 11 sibling test files still carry inert object-form `abilities:{CHA:n}`
> fixtures (no-legacy sweep candidate) · resolveMaxDicePerUse treats ANY truthy prop as the CHA cap
> (token generalization = owner call) · the negative-modifier edge follows the disk text faithfully
> (a minimum-dice clause would be a data-owner ruling). Entry stamped CONSUMED inline.
> **⚠ PP28 (fixpass#28, 2026-12-15):** decorative-seed-stamp (run2#2664; PP124 tier-routed ⚠ item;
> ADJUDICATED at dispatch: Cat-1, direction (i) AUTO-SEED) — **FIXED**. Both cited faces resolve to
> the SAME two lines of generateAdjacentDungeon (cites predate the 602→532-line shrink): the
> rng-selection (old :521 → current :453, the Math.random.bind fallback) + the stamp face (old :593
> → current :523, the unrelated second draw). Fix: one draw, one stream, one stamped value —
> `const seed = opts.seed != null ? opts.seed : Math.floor(Math.random()*2147483647); const rng =
> mulberry32(seed);` with the SAME variable stamped. Seeded path byte-identical — PROVEN by the
> seeded-shuffle lane passing UNMODIFIED (4/4: 199-wall/42-item census, seed===42, 20× byte
> replays) + flagship byte-pins + the 60-seed determinism sweep unmodified. The options-test pin was
> MIGRATABLE, not fork-worthy (it required integer ≥0 + run-to-run distinctness, not the unrelated
> draw) → migrated to the truthfulness law + replay assertion. NEW regression pin (strongest form):
> unseeded run → captured stamped seed → regenerate → deep-equal. 18→19 (+1); 6 lanes/95 green
> (consumer insurance: regenerateMap 14 · GenerateDungeonModal 43 · dungeonGenerator re-export 9);
> eslint 0. regenerateMap is the BENEFICIARY (unseeded regenerations now truly reproduce the
> recorded map). FOLLOW-ON (📌 phase inherits): the dungeonGenerator.js sibling carries the
> identical two-face shape confirmed at current bytes (rng-selection :37 + stamp :63) — apply the
> same unification there; GenerateDungeonModal:84's duplicate draw idiom is consumer-side (the modal
> seeds explicitly — never defective; no action). Item stamped CONSUMED inline.
> SWEEP #55 GREEN 2026-12-15 after fixpass⚠#22–#28 (lint 0 warnings; 3917 files / 36,425 tests / 0
> failures; 155.16s). Delta +7 EXACT: PP23 +3 (WGB oracle + 2-shape pins) · PP24 +0 (zero-edit) ·
> PP25 +0 (flips-only) · PP26 +1 · PP27 +2 · PP28 +1; PP22 +0 (zero-edit). The NAMED Cat-1 queue is
> now exhausted except the part-iv residue batch; next sweep due after ~5 more landings (⚠#29 in
> flight).
> **⚠ PP29 (fixpass#29, 2026-12-15):** residue PART IV-A — reactionDamageHandler cluster —
> **10/10 FIXED, 0 STOPs.** One shared Face-D trace adjudicated all four faces: press lane
> CharReactions.handleReactionClick:540 → handleAutomationReaction:686 → executeHandler:693 →
> popup+automation_info → setPopupHtml:715-725 — every popup is a terminal player-facing denial of
> a press; NOTHING returned is discarded in production (sole caller = the registry
> automation/index.js:32); the Face-C/zealous branch fired nowhere. Adjacent-damage ×6 gates:
> `no_recent_attack`/`not_target_of_last_attack`/`out_of_range` REUSED byte-exact +
> `no_damage_dealt` REUSED (giantAncestry cross-shape) + `self_attack`/`attack_was_ranged` MINTED
> · melee popup → `no_melee_attack_available` MINTED (fleet no_spells_available model) ·
> resolveSaveBranchTarget → `no_armed_target` REUSED (warMagicSpellHandler:473 identical semantics,
> pinned at its test:416) — the in-file sibling resource refusals already log
> (resource_cost_unavailable W13=G12c); advisory copy ≠ Face-C (PP18: W13=A outranks "as intended"
> framing) · thoughtShield ×2 via the lane's OWN thoughtShieldRefuse() helper (NOT
> logFeatureRefusal — the lane canon is description-only rows; the CLA-361 comment is now TRUE:
> all 12 refusal faces route). Pins ALL in place (RAW 39→39 + 13→13; zero it-block churn); #19's
> censuses protected+green. 78/78 + eslint 0 + no-timers OK. IV-B HANDOFF CANON: (1) four
> co-existing row idioms, each its lane's canon (logFeatureRefusal generic / holderHitRefuse /
> reactiveStrikeRefuse / thoughtShieldRefuse — new faces route through the LANE's own helper, never
> logFeatureRefusal into a description-only lane); (2) gate-order law — identity/damage gates
> short-circuit BEFORE isWithinRange/getCombatContext (pinned); log insertions must not introduce
> earlier reads; (3) clock-idiom split — reactionDamageHandler.test.js freezes Date.now (full-row
> toHaveBeenCalledWith), applyDamage.thoughtShield.test.js does not (objectContaining); match each
> file's idiom; (4) stale comment cites attackCalc.js:217 + attackCalc2024.js:66 → the
> reactionDamageHandler ranged-refusal lane now at :170 (📌 candidate).
> **⚠ PP30 (fixpass#30, 2026-12-15):** residue PART IV-B — **16/16 faces FIXED, ZERO STOPs —
> UNLOGGED-REFUSAL FAMILY FULLY CLOSED.** Tally: PP1 (9) + PP2 (3) + PP17 (10) + PP18 (5) + PP19
> (8) + PP25 (2) + PP29 (10) + IV-B (16) = **63 faces fixed**. Documented STOP verdicts standing:
> zealousPresence already-active (no-op confirmation) · primalCompanion alive-gate (Face-C) ·
> psionicStrike thrust rider-skip (Face-C silent internal gate). Owner-packet exclusions honored
> (bespoke telekinetic_thrust idiom · Face-C family). hurlThroughHell press-lane trace:
> INTERACTIVE_HANDLER_TYPES → handleAutomationClick:818 → executeHandler → setPopupHtml:841 — every
> gate a terminal press denial; the SOFT-ADVISORY adjudication decisive: "effect noted for manual
> application" is advisory REMEDY copy on a DENIED press (the handler returns the popup INSTEAD OF
> the modal — the effect never applies at this seam) → Face-D `no_armed_target`. psionicStrike
> trigger gates: NO auto-trigger lane (press-only entry); "no Psionic Energy spent" tells are
> W13=A resource-reassurance copy (the standard "Nothing spent." framing — PP17's at_full_hp twin),
> not Face-C markers; the in-file canon logs both sibling faces on the same press lane;
> `no_psionic_energy` deliberately NOT reused (pool-exhausted semantics ≠ missing prerequisite).
> Tokens: 7 REUSED byte-exact · 4 MINTED (`not_your_attack` · `not_an_attack` ·
> `not_a_weapon_attack` · `wrong_target` — documented in-handler). Pins ALL in place (RAW 26→26 /
> 17→17 / 29→29); #19/#17/#18 pins green. 79/79 + ripple 159/159 + eslint 0 + no-timers OK.
> COLLECTED (not chased per the closure rule) → DISPATCHED as iv-c (fixpass⚠#31): psionicStrike
> :209-211 no-target face (honest pin test:554) · telekineticThrustHandler no-target face ("no use
> spent" — trace adjudication; the bespoke rider-skip idiom stays excluded) · giantAncestryUtils
> attackerRollGate :249-260 ×4 (divergence from the file's OWN logged attackerHitRefusal gates —
> the token source IV-B reused).
> **⚠ PP31 (fixpass#31, 2026-12-15):** residue PART IV-C — **6/6 faces FIXED — FINAL family-closure
> declaration vs ALL known faces. Tally: PP1 (9) + PP2 (3) + PP17 (10) + PP18 (5) + PP19 (8) +
> PP25 (2) + PP29 (10) + IV-B (16) + IV-C (6) = 69 faces fixed.** Documented STOP verdicts stand
> (unchanged): zealousPresence already-active · primalCompanion alive-gate · psionicStrike thrust
> rider-skip. IV-C adjudications: psionicStrike no-target → Face-D `no_armed_target` (PP30 trace
> re-verified; honest pin test:554 flipped) · telekineticThrust no-target → Face-D — decisive: the
> PP19 STOP covered the SILENT rider-skip (no surface, caller-discarded); this face carries a
> TERMINAL popup on the press-reachable lane (the options.length>0 shape is authored by real data —
> 2024 Telekinetic Adept L7; trigger:'after_attack_hit' is data-only, no auto-lane exists; spend +
> effect sit DOWNSTREAM of the popup return) — "no use spent" is the standard W13=A framing (PP30
> soft-advisory law); the row uses the fleet refusalLog canon because extending the owner-packet
> EXCLUDED bespoke idiom would be a de-facto ruling (both bespoke rows diff-verified
> byte-identical) · giantAncestry attackerRollGate ×4 → Face-D via the file's OWN attackerHitRefusal
> helper (CLA-141 canon; tokens no_recent_attack + no_armed_target reused, not_your_attack +
> not_an_attack from the IV-B mints). Logged faces byte-identical; insurance lanes unmodified+green
> (frostsChill/firesBurn/hillsTumble). Pins ALL in place (RAW 99→99 affected + 51→51 family
> insurance; delta 0). eslint 0; no-timers OK. COLLECTED (closure rule, not chased) → FILED as the
> part-IV-D candidate entry: stonesEnduranceDamageGate ×3 (giantAncestryUtils :177-189 — signature
> lacks campaignName; logging never wired) · stormsThunderTargetGate ×4 (:292-307 — same) · Cloud's
> Jaunt zero-uses inline faces ×2 (giantAncestryTraits:17-27 + giantAncestryDispatch:18-28 —
> bypassing the ancestryNoUsesPopup logging helper every other ancestor routes through) · 📌 stale
> cross-ref comments (hurlThroughHell:52-54 / dreadAmbush:80-82 mint-rationale now historical) ·
> dead-defense applyTelekineticThrust :96-107 (production-unreachable; no action).
> **⚠ PP32 (fixpass#32, 2026-12-15):** fixpass#21 item (three popup-only refusal faces) — **3/3
> FIXED, all Face-D with full press-lane traces** (reaction_debuff → routeCtPassiveOrReaction →
> CharReactions row → handleReactionClick:540 → executeHandler:693 → setPopupHtml:715-726;
> modify_d20_roll → routeModifyD20Roll ct '1 reaction' → same lane; interception → pushTo
> ('reactions') → same lane). Tokens: `no_armed_target` REUSED — the item's `no_target` proposal
> OVERRULED with evidence (the gate is the resolveTarget→getTargetFromAttacker-null shape;
> reactionDamageHandler:246-256 is the byte-structural twin; `no_target` lives in different shapes)
> · `no_recent_roll` MINTED — proposal VALIDATED (roll-generic: lastAttack.rollType spans
> attack/check/skill/save/spell-save; grep-proven zero roll-token twin) · `out_of_range` REUSED ×2
> (fleet reaction-family range token, 5 reuse sites). Lane-idiom routing: reactionDebuff → the
> file's OWN bardicRefuse canon (backward-compatible title param; bare faces pass
> title:featureName) · boonOfFate → the file's :32 logFeatureRefusal exemplar · interception →
> NEW refusalLog import (no in-file helper — PP31 precedent: no lane helper → fleet canon, never
> bespoke). Sequencing fences honored (boonOfFate latch untouched; interception self-exclusion gate
> absent). Pins ALL in place (RAW 46→46; reactionDebuff octet 67/67 + interception sextet 59/59 +
> BoonFateModal 26/26 green); eslint 0; no-timers OK. SIBLING-DISPATCH INTEL: the :1467 latch
> function now sits ~:97-110 (latch write ~:101) · the :1470 gate belongs BEFORE
> upsertProtectionEffect (:58), AFTER the isReactionSpent latch; in-repo precedent shape
> reactionDebuffHandler.attacksVsAllyPreambleRefusal:452-454; the run2#1876 name-fallback (:18) is
> a THIRD open facet in that file. COLLECTED (new same-family faces, honestly pinned) → FILED as
> the part-IV-E entry: boonOfFate ×3 · interception ×3 logging faces · reactionDebuff ×6 ·
> bardicInspiration ×2 (bespoke uses-gate idiom choice to adjudicate). BEHAVIORAL SUSPECT carved
> out as its own entry: interceptionHandler's combatSummary-null path (~:44-46) returns the
> baseDescription SUCCESS-shape popup without applying anything — not a logging gap; separate
> adjudication class. 📌: stale test-comment cites (earlyExits header · defaultPath :94).
> **⚠ PP33 (fixpass#33, 2026-12-15):** residue TAIL-A (part IV-D) — giantAncestry cluster —
> **9/9 faces FIXED, 0 STOPs.** Press-lane traces: two production lanes, both terminal (chip lane
> handleAutomationClick:818 / useCharActionsAutomation:502 / CharReactions → executeHandler →
> HANDLER_MAP index.js:491-497 → findLastAttack → gate → setPopupHtml:840-842; option lane
> resourcePoolHandler → entry-points handle/handleDirectType → Dispatch handler → gate) — spend
> strictly downstream of EVERY gate; nothing discarded; Face-C branch fired nowhere. Signature
> threading: both gates gained campaignName as the 5th param (the #31 attackerRollGate positional
> precedent); FOUR call sites verified repo-wide (Traits :186/:256 + Dispatch :209/:240 — the only
> call sites, grep-proven). TOKEN ADJUDICATIONS: `no_recent_attack`/`no_damage_dealt`/
> `not_target_of_last_attack`/`no_uses_remaining` REUSED; **A2/B2 DEVIATION from the dispatch
> suggestion — `not_target_of_last_attack` (TARGET direction) reused over `not_your_attack`**: the
> gates check targetName !== playerName and the fleet documents the direction split in three landed
> places (dreadAmbush:79-82 · psionicStrike.test:313-314 · reactionDamage:163/:834) —
> not_your_attack stays reserved for attacker-mismatch. REGISTRY GUIDANCE for tail-B: adjudicate
> direction/field semantics before reusing or minting. `no_attacker` MINTED — the family's first
> missing-field-on-existing-record shape (verified distinct: no_recent_attack = missing record;
> no_armed_target = missing TARGET field). Lane idioms: A/B ×7 via the file's OWN attackerHitRefusal
> (CLA-141; optName slugs keep ONE automationType per feature — stones_endurance_refused /
> storms_thunder_refused); C ×2 via ancestryNoUsesPopup in the HYBRID call shape (NaN-edge
> behavior-neutral vs the inline `<= 0` check — the pure-helper shape would flip NaN behavior).
> Pins ALL in place (RAW 96→96 delta 0; FULL family insurance 11 files/96 green incl. the #31 set +
> siblings; adjacent consumers resourcePoolHandler + webDispatch 10/10); eslint 0; no-timers OK.
> LOGGED FACES BYTE-IDENTICAL (diff hunks cover only the two reworked gates; every helper +
> insurance pin unmodified = the proof; popup text verbatim). COLLECTED: thin no-uses census pins
> (pre-existing — the faces log correctly, coverage is thin) · stormsThunder 4th-face authored copy
> conflation ("requires a target" on an attacker gate — cosmetic owner candidate; no_attacker names
> the true blocker) · Cloud's Jaunt inline uses-resolution divergence (pre-existing design note, not
> a refusal face) · WORKING-TREE FOREIGN LANE FLAG: largeFormHandler.js/.test.js carry ⚠#1's
> sibling-lane changes — the next sweep must not misattribute them. Item stamped CONSUMED inline.
> SWEEP #56 GREEN 2026-12-15 after fixpass⚠#29–#33 (lint 0 warnings; 3917 files / 36,425 tests / 0
> failures; 154.57s). Delta +0 EXACT — as predicted: all five dispatches were flips-in-place (PP29
> 39→39 + 13→13 · PP30 26→26/17→17/29→29 · PP31 99→99 + 51→51 · PP32 46→46 · PP33 96→96). Next
> sweep due after ~5 more landings (⚠#34 in flight).
> **⚠ PP34 (fixpass#34, 2026-12-15):** residue TAIL-B (part IV-E) — handler cluster — **13/14
> faces FIXED, 1 STOP-REPORTED; FAMILY TALLY 94 faces fixed** (PP31 close 69 + PP32 3 + PP33 9 +
> TAIL-B 13). IV-E fully dispositioned. New STOP verdict: boonOfFate roll-failed (~:62) — double
> grounds: DEAD DEFENSE (rollExpression('2d4') is a hardcoded literal — parseExpression's regex
> always matches; the null path is unreachable, PP31 precedent) + SEMANTICS (an internal dice
> failure is a system fault, not a rules refusal — the refusalLog header's three categories; the
> popup reports an outcome, not a denial of a valid press). Honest pin kept byte-identical
> (test:139-148). Token adjudications (PP33 direction/field law enforced): 10 REUSES across 7
> tokens — `no_recent_roll` (A1) · `no_attacker` (A2 — UPGRADED from the filing's mint proposal:
> PP33 minted exactly this shape; the stormsThunderTargetGate byte-structural twin with the
> record-exists gate preceding) · `no_recent_attack` (B1 — missing-record dominant per
> findLastAttack's nulling; the reactionDamage:154 compound gate is the fleet's adjudicated shape
> for this exact check; NOT no_attacker without a preceding record gate) · `already_used_this_round`
> (B3) · `no_combat_context` (C1 — reactionDamage:806 twin) · `no_defender` (C4 in-file canon) ·
> `out_of_range` (C6 — the known 2-arg resolveMapPositions defect noted in-comment) ·
> `no_armed_target` (D1/D2 — the psionicStrike:233-251 composite twin; combat-context absence as a
> cause of unarmability is fleet-adjudicated no_armed_target, NOT no_combat_context). 3 MINTS:
> `no_shield_or_weapon_equipped` (B2) · `no_shield_equipped` (C2) — no fleet
> equipment-prerequisite token existed (grep-proven; the damageReductionHandler twins don't log) ·
> `self_is_target` (C5 — the filing's `self_attack` candidate OVERRULED on direction evidence:
> IV-B's self_attack = ATTACKER direction; this gate = TARGET direction; PP33's direction-split
> law forbids cross-direction reuse). Lane-idiom rulings: boonOfFate → in-file logFeatureRefusal
> exemplar · interception → fleet refusalLog (PP32 seam) · reactionDebuff ×6 → the FRONT-DOOR
> logFeatureRefusal seam (the file's uses-gate canon — NOT bardicRefuse, which is the CLA-071
> bardic-lane canon; attacksVsAlly has no helper → PP31/PP32 law) · bardicInspiration → fleet
> canon for D1/D2 + the bespoke uses-gate row stays BYTE-IDENTICAL (no reason field = the W13=A
> gap; extending an existing row's shape is a compatibility question — the dispatch recommendation
> adopted, documented in-handler). Pins ALL in place (RAW 208→208 delta 0; 85/85 flipped + the
> 20-file family insurance 208/208 green); eslint 0 on 10 files; no-timers OK. Fences honored
> (latch-pairing · self-exclusion · name-fallback · combatSummary-null suspect · giantAncestry ·
> refusalLog · reactionSpellHandler). COLLECTED → FILED: observation 1 (executor re-read guards ×3
> — spend-without-effect class) as its own ⚠ entry (trace-first) · observations 2+3 (wardingFlare
> token-less refuse rows ×4 + the in-file `reaction_spent` vs fleet `already_used_this_round`
> divergence — BOTH logged, idiom/registry sweep candidates) as a 📌 entry · observation 4
> (damageReductionHandler equipment gates ×2 — same family, tokens just minted) → dispatched as
> micro TAIL-C (fixpass⚠#35). Observations 5–6 already documented in-lane.
> **⚠ PP35 (fixpass#35, 2026-12-15):** residue TAIL-C — damageReductionHandler equipment gates —
> **2/2 FIXED, ZERO MINTS — FAMILY CLOSED vs the ENTIRE filed inventory. TALLY: 96 faces fixed**
> (PP1 9 + PP2 3 + PP17 10 + PP18 5 + PP19 8 + PP25 2 + PP29 10 + IV-B 16 + IV-C 6 + PP32 3 +
> PP33 9 + TAIL-B 13 + TAIL-C 2). Both faces Face-D on one shared press-lane trace (CharReactions →
> damage_reduction router bucket — the protectiveField branch needs cost.resource==='psionicEnergy'
> and neither production row carries one → handleDamageReduction → equipmentRefusal at the TOP of
> handle(), before every spend → equipmentPopup → setPopupHtml:723-724; no auto-trigger lane,
> grep-proven; production rows = 2024 Interception (requiresShieldOrWeapon) + 2024 Shield Master
> "Intervene Shield" (requiresShield, ct '1 reaction')). Tokens: `no_shield_equipped` +
> `no_shield_or_weapon_equipped` REUSED byte-exact from tail-B (popup copy + why identical); zero
> mints. Lane-idiom ruling: the file has NO reusable refusal helper (triggerRefusal/gateFallingReaction
> are token-less one-offs — routing through them would reproduce the 📌-filed wardingFlare
> divergence) → fleet refusalLog import in the C2 front-door-seam shape (the log fires inside
> equipmentRefusal before each unchanged popup return; B2's call-site shape infeasible — one call
> site can't distinguish gates without duplicating the flag conditions, a third source of truth);
> campaignName threaded as the 4th positional param (PP33 precedent); sole call site grep-proven.
> Pins ALL in place (family RAW 74→74 delta 0; 6 files/107 green incl. the router-bucket insurance);
> eslint 0; no-timers OK; MUTATION-PROVED per-face independence (removing the shield-face call fails
> exactly the 3 shield pins; the OR-token pins stay green). COLLECTED (closure rule — not chased) →
> FILED as the tail-D candidate entry: handleZeroOnSuccess inner !hasShield gate (~:478 —
> practically unreachable future-row defense) · interveneShieldTriggerRefusal ×6 (zero_on_success
> lane trigger refusals, honestly pinned :146-164) · handleRedirect ×2 + executeRedirect's silent
> !targetName return (Face-C silent-gate class shape).
> **⚠ PP36 (fixpass#36, 2026-12-15):** behavioral SUSPECT (interceptionHandler combatSummary-null
> path) — **VERDICT (b) FIXED — the suspect was REAL: success-reported-but-no-op.** Trace: the
> :65-68-era null branch (cite drifted; symbol-located) returned `baseDescription` — the SUCCESS
> copy ("You interpose yourself between X and Y… Disadvantage…") — while applying NOTHING (no
> upsertProtectionEffect/addExpiration/heal/round-latch spend/rows); the press lane rendered it
> straight via setPopupHtml:723-725. REACHABILITY PROVEN — two live windows: (1) ADMIN CLEAR →
> PRESS (deterministic): campaigns-admin.js:343-377 null-echoes only combatSummary (:372) + prompt
> keys — NEVER lastAttack — so the synchronous in-memory mirror (findLastAttack via getRuntimeValue,
> useRuntimeState.js:141-154) keeps the attack record while the fresh getCombatContext fetch reads
> the wiped store → null; characters survive (roster files aren't change-data), the sheet stays
> pressable. (2) Transport fault at press (transient): fetch rejections map to lenient null
> (damageUtils:55-69's documented "dozens of consumers treat null as no-combat" contract). Fix =
> the fleet pure-!cs twin idiom: logFeatureRefusal `no_combat_context` (REUSED; why byte-identical
> to the reactionDebuffHandler:854 tail-B twin / reactionDamageHandler:806 PP19) + honest "No
> combat context found. Cannot apply X." popup; envelope unchanged (returnValue lane green
> unedited); baseDescription still used by the success path (no dead code). EMPIRICAL RED ×2
> (pre-fix proof of the lying behavior + non-vacuous pins). Tests 20→21 (+1 gate describe) + the
> honest success-shape pin flipped (description.test:227); sextet 60/60 green; eslint 0. Fences
> honored (self-exclusion absent · name-fallback · PP32/PP34 faces byte-identical). Entry stamped
> CONSUMED-FIXED inline. FOLLOW-ON → FILED (fleet class, owner-call candidate): the ADMIN-CLEAR
> MIRROR ASYMMETRY — every mirror-reading lastAttack consumer sees stale attack evidence post-clear
> (sibling gates fail honestly-but-stale, e.g. reactionDamage no_recent_attack passes over a
> cleared board); the clear-lane lastAttack retire-echo direction touches the admin-clear contract
> = owner call. REPORT-ONLY: the zero-character entry hole (App.jsx:498 skips the fallback board
> bake on an empty roster — narrow secondary null-summary window; interception is now honest about
> it).
> **⚠ PP37 (fixpass#37, 2026-12-15):** executor re-read guards ×3 (reactionDebuffHandler) —
> **ZERO-EDIT TRACE VERDICTS; octet insurance re-proved 67/67 green at current bytes.** G1
> (:64-68) **UNREACHABLE — document-and-close**: tautological re-read (the :704 gate passed the
> identical expression on the identical synchronous mirror snapshot; ZERO macrotasks between gate
> read and executor read — the :701 await-resume and the executor's findLastAttack run in ONE
> synchronous continuation). G2 (:89-93) **REACHABLE — deterministic, no race → 🔴-class FILED
> with the owner-adjudication fork**: `!attackResult.totalDamage` contradicts the FENCED
> isDamageLane gate's OR-semantics (:662); the producer handlePlainDamage.storeDamageLastAttack
> (:533-553 — sole writer of plural damageTypes; its call site gates only rolls && damageType, no
> damage>0 condition) stamps actualDamage:0 on immunity/resistance-floor/feature-reduction hits —
> ROUTINE play; fired = baked BI + reaction + latch + appliedAttack marker + contradictory
> ability_use row, under a FALSE "No recent damage event found" copy. G3 (:115-119) **REACHABLE
> via an ms-narrow cross-client window → ⚠ FILED (frequency VERY LOW)**: one real loadMapData HTTP
> round-trip (caused by the FENCED 2-arg arity defect's 404 path — every press with an active map
> fetches) sits between the gate read (:483) and the executor re-read (:533→:115); a concurrent
> other-client lastAttack SSE echo landing in-window flips the attackerName check; fired face =
> stale-target protection te + false tail use-row, NO resource spend (no uses budget) + no round
> latch. PP36 DIRECTION VERIFIED: a stale mirror makes re-reads SUCCEED (admin clear cannot fire
> any guard — it makes gates pass over stale evidence; G1/G2/G3 are three more census rows for that
> facet). NO fixes landed: G2/G3 both require semantic/product adjudication (the fork options are
> documented in the filed entries). Negative adjustedTotal inverse face (same OR-semantics family)
> folded into the G2 entry. G3 same-attacker stale-identity misapplication (no per-instance marker
> on the lane) = separate report-only facet.
> **⚠ PP39 (fixpass#39, 2026-12-15):** null-AC coerces-to-miss twins (fixpass#25 item) —
> **SITE 1 ALREADY-FIXED + SITE 2 FIXED (worse than filed: AC-10 FABRICATION, not mere coercion).**
> useCombatSuperiorityModal: the caller guard `lastAttackRoll?.targetAc != null` (:96, landed
> 26539409f 2026-06-24 — PRE-DATES the 2026-12-13 discovery) bails before the helper ever sees a
> null AC; the raw `>=` at :85 is unreachable-with-undefined (module-private, single guarded call
> site — tri-stating it would add a dead branch, constitution); the discipline face is already
> pinned (precision-attack.test:223-235 skip-rewrite zero-write census). useAttackDamageResolution
> handlePrecisionAttackMiss (cited :211 → :229-230): current bytes were `popupHtml.targetAc || 10`
> (landed 2026-06-29, pre-discovery) — an AC-less popup FABRICATED AC 10 and claimed a verdict
> against it (die 8 → fabricated "still misses"; die 12 → fabricated "now hits!" + PIPELINE
> RESUME — both fabrication directions now dead). Fix = the landed fixpass#25 definitive-false
> discipline mirrored across FIVE faces (hitResolution.js:173 + its reactionBonusHandler:156-190/
> :241-253 origin): compute `targetAC != null ? (newTotal >= targetAC) : null` (`|| 10` DELETED —
> no-fallback; AC 10 is not a rules default for any creature) · popup `hit: newHit ?? popupHtml.hit`
> (standing verdict preserved, never downgraded) · copy via the new `precisionVerdictCopy` helper —
> null renders the exact landed honest token "The attack outcome could not be recomputed (AC
> unknown)." (the lint complexity-16→≤15 extraction is the idiom's own shape) · `stash.ctx.hit`
> guarded (protects the skip lane's `hit !== false` gate from reading null as resume-eligible) ·
> return mirrors; the resume gate `if (newHit)` stays as-is (null is falsy — already null-exact,
> matching the idiom's truthy-gate style). AC-known faces byte-identical (the committed criterion —
> maneuvers 14/14, precision-attack 11/11, soul-blades 6/6 pass unmodified). NOT-class spot-checks
> CLEAN ×4 (reactionDebuff:73 already the exact tri-state idiom · portent:51/:165 proper guards ·
> shadowyDodge:23 / gloriousDefense:84 legitimate forced-miss copy — deliberately not fixed). Pins:
> the mn014 honest coerce pin FLIPPED (not deleted) into a discriminating it.each ×2 (die-8 old
> fabricated-miss + die-12 old fabricated-hit+resume — both now assert honest (AC-unknown) copy +
> hit:false preserved + stashCtx.hit === false + resume never called + no runtime writes; both
> branches fail pre-fix). 29 files/212 green (baseline 211); eslint 0. Item stamped CONSUMED inline.
> FOLLOW-ONS: **FILED** — reactionBonusHandler:166/:243 `||`-on-numeric-AC (legal targetAc:0 falls
> through; same family, landed fixpass#25 origin file). REPORT-ONLY (owner-packet candidates):
> rolls/bonus `?? 0` dice fabrication (useAttackDamageResolution:220-221 — dice-not-AC family, now
> visibly pinned) · useCombatSuperiorityModal:96 guard side-effect (the bail also requires
> damageFormula — a known-AC Precision with missing damageFormula silently bails AFTER the executor
> rolled+spent the die = die-economy class, pinned precision-attack.test:226) · wasCrit
> undefined-write (cosmetic).
> SWEEP #57 GREEN 2026-12-15 after fixpass⚠#34–#39 (lint 0 warnings; 3917 files / 36,429 tests / 0
> failures; 164.41s). Delta +4 EXACT: PP34 +0 (flips-only) · PP35 +0 · PP36 +1 (interception 20→21)
> · PP37 +0 (zero-edit) · PP38 +2 (stacked-escape 4→6) · PP39 +1 (mn014 6→7). Next sweep due after
> ~5 more landings (⚠#40 in flight).
> **⚠ PP40 (fixpass#40, 2026-12-15): CANCELLED — no verdict, ZERO changes (owner-confirmed).**
> The boonOfFate latch-pairing dispatch was cancelled by the owner before any edits landed ("I
> canceled subagent since it had made no changes"); disk state verified clean (empty git diff for
> the boonOfFate files + BoonFateModal lane 26/26 green). **The item (:1729-era fixpass#24
> spend-without-effect sibling) REMAINS OPEN — owner directive: the NEXT SESSION re-runs it from
> the beginning** (PP32 intel stands: applyBoonFateChoice ~:97-110, the :49 logging facet
> CONSUMED/landed — fenced). SESSION 9 CLOSES HERE — the full record is the SESSION 9 HANDOFF in
> bug-fix-handoff-notes.md.
> **⚠ PP41 (fixpass⚠#41, 2026-12-15, SESSION 11): boonOfFate latch-pairing — the ⚠#40 RE-RUN LANDED
> — verdict pair-with-commit FIXED.** Defect re-verified live (applyBoonFateChoice :113-126 at
> current bytes): the `boonOfFateUsed` latch written BEFORE the applyD20Modifier delegation with a
> no-op onSpent; post-fixpass#24 the modifier can REFUSE (uncommitted face) with zero spend, so the
> pre-written latch burned the feature on a no-effect refusal. FIX: the latch write moved INTO
> `onSpent` (fire-and-forget, the Bend Luck idiom — commit write → latch → 'used' row → popup);
> refuse-before-latch REJECTED (the commitment decision lives inside applyD20Modifier; duplicating it
> caller-side = duplication + race). EMPIRICAL-RED-FIRST on the REAL refusal face (the old wholesale
> applyD20Modifier mock hid it): importOriginal capture-spy lane FAILED pre-fix on unmodified source
> (1 failed | 13 passed — exact empty-write census), 14/14 post-fix. Pins: latch-before-delegate pin
> flipped to exact-args delegation + result passthrough; ADDED committed-face exact census (latch
> write + commit total:19 + 'used' row + popup) + refusal-face zero-write census (setRuntimeValue
> toEqual [] + zero addEntry + exact refusal copy); BoonFateModal.test.jsx unedited (mocks the
> handler wholesale — no honest pin), ripple 26/26 = the recorded baseline. FENCES HONORED: handle()
> byte-identical — the PP32-fenced logging facets (no_uses_remaining :32 / no_recent_roll :47 /
> no_attacker :59 / out_of_range :73) + the PP34 STOP roll-failed face (:77-80) untouched. CLASS SCAN:
> the only other applyD20Modifier caller (applyBendFateChoice, reactionBonusHandler.js:376-388) is
> ALREADY correctly paired (fixpass#24's own pattern) — no other same-class faces. RAW counts:
> handler 14/14 · modal 26/26; eslint clean ×2; git diff = the 2 intended files only. NEXT: #265
> prototype-lookup hardening (owner FIX ruling — crash-vector highest priority).
> **⚠ PP42 (fixpass⚠#42, 2026-12-15, SESSION 11): #265 prototype-lookup hardening — FIXED (owner
> FIX ruling, crash-vector highest priority).** Defect re-verified live at BOTH cited sites before
> fixing: `isValidOverlay` (src/models/SpellOverlay.js) + the server twin `overlayShapeProblem`
> (server/routes/spell-overlay.js) bare-bracket-lookup `SHAPE_SIZE_KEYS[overlay.shape]` — a
> JSON-expressible crafted row {shape:"constructor"} passed the known-shape check (prototype-chain
> truthy) then THREW downstream (client: sizeKeys.every → render crash→ErrorBoundary; server POST:
> sizeKeys.find → 500 instead of the named-400 family; server GET/boot: filterRenderableOverlays
> throw → boot-screen wedge on a pre-guard persisted row). IDIOM: `Object.hasOwn` gate — the
> codebase's OWN established convention for this exact dispatch-map pattern (6 precedents:
> clearExpirationEffects.js:726 · sseHandlers.js:275 · useSpellCastExecutor.js:148 ·
> turnStartEffects.js:132 · conditionEffectsInternal.js:447 · auraComboEffects.js:59). CENSUS
> EXHAUSTIVE: SHAPE_SIZE_KEYS is NOT exported from either file (sole other repo hit = a comment in
> SpellOverlayRenderer.jsx:155) → exactly TWO lookup sites, both gated (client :142-143, server
> :132-135); post-gate every downstream lookup (overlay[key], PARAM_BOUNDS[key] via the bounds
> helpers) draws keys exclusively from the 5 trusted literal arrays — no attacker string reaches a
> map lookup. hitTestOverlay's switch UNTOUCHED (out of scope per PP153 follow-on (3)). CONTRACT:
> crafted rows rejected cleanly at both sides (client false/no-throw; server named-400 + zero
> mutation — store/markDirty/publish asserted untouched); all 5 legit shapes byte-identical (75
> pre-existing tests UNMODIFIED + green). EMPIRICAL RED FIRST: pre-fix the 10 new faces failed with
> the exact filed exceptions (10 failed | 75 passed); post-fix scoped 3 files 85/85 + whole
> spell-overlay family 11 files 229/229; eslint clean ×5. Tests ADDED only (nothing to flip — no
> pin ever pinned the throwing behavior; the client model lanes had NO shape-guard test at all):
> SpellOverlay.bounds.test.js +6 (5 prototype junk faces not.toThrow+false + positive control) ·
> spell-overlay-shape-guard.test.js +3 (named-400 it.each battery, zero-mutation census) ·
> spell-overlay-get-filter.test.js +1 test/+3 table rows (GET-level boot-crash face: 3 persisted
> prototype rows → 200 response-only drop, memory kept). FOLLOW-ONS (reported, untouched): (1)
> createOverlay→DEFAULTS[shape] (~:158) same bare-lookup class but NOT a crash vector (function
> spread no-ops; produced row rejected by the now-gated validator) — out of the ruling's scope;
> (2) PARAM_BOUNDS[key] lookups (isParamInBounds :98 / paramBoundsProblem :79) structurally safe
> post-gate (trusted keys; even a crafted key cannot throw) — completeness note; (3) repo-wide
> dispatch-map audit beyond this ticket — the 6 existing hasOwn sites show the convention already
> applied where it matters. Owner cluster item #265 DISCHARGED. NEXT: resume-point position 1 —
> the expiration-handler registry gap (backlog :1742, fixpass#23 discovery).
> **⚠ PP43 (fixpass⚠#43, 2026-12-15, SESSION 11): expiration-handler registry gap — FIXED,
> decision (a) — the gap was a REAL defect (investigation complete; payload census + seam trace
> mechanical).** CENSUS: disk save_only automations emit {type:'blinded',condition:'blinded'}
> (Color Spray 5e+2024) and {type:'restrained',condition:'restrained'} (Entangle 5e+2024, Arms of
> Hadar 2024); the fixpass#23 clock arms a round-anchor sub-minute class (no until marker —
> duration-law compliant, nothing invented). SEAM: processExpirationList → isCreatureExpired →
> Object.hasOwn(EXPIRATION_HANDLERS,type) dispatch (:726 — the "~:704" cite drifted) → both types
> MISSED → reportUnknownExpirationEffect loud-skip with ZERO cleanup → condition persists. FIX
> (+12/−2, src/services/rules/effects/clearExpirationEffects.js ONLY): registry entries 'blinded'/
> 'restrained' via the file's OWN clearConditionEverywhere idiom beside 'charmed'/'dominated' (one
> merged stripConditionsMerged write + one 'condition removed' row per active condition with clock
> provenance); clockStripConditionNames union extended (a multi-leg blinded+restrained clock strips
> in ONE atomic snapshot — §5 MA-0809 no-resurrection). Producer-side {type:'condition'} conversion
> REJECTED (the lane's fixpass#23 law: payloads ride the RESOLVED effects byte-identical). No new
> effect keys, no timers, no data edits, no compat branches. PINS: ZERO flips (grep-proven: no test
> ever pinned the loud-skip for blinded/restrained — the unknown-type pins use
> not_a_registered_type/bare-string/null/'constructor' and all SURVIVE; saveOnlyHandler's 14
> producer pins UNMODIFIED); 4 regression faces ADDED to the producer-types lane (its charter lane —
> header 4→5 producers): exact merged-strip census ×2 (Color Spray blinded / Entangle+Arms of Hadar
> restrained — zero per-key writes, zero console.error), condition-already-gone silent no-op, twin
> blinded+restrained custom clock (stateful store — every merged write free of both conditions,
> final ['poisoned'], rows exactly ['Blinded','Restrained']). RAW counts: producer-types 9 (was 5) ·
> main lane 26 · additional-types 15 · condition-expiry-log 11 · saveOnlyHandler 14+4 ·
> clearAllExpiration 24 · sibling batch 63 (10 files) — ALL green; eslint clean ×2. FOLLOW-ONS
> (reported, untouched — owner-routed): (1) SetConditionModal.jsx:100 GM manual modal emits raw
> condition names for EVERY condition → frightened (its own default!) + poisoned/paralyzed/
> incapacitated/etc. ALL loud-skip — registry-vocabulary vs producer-conversion needs an owner
> ruling; (2) 'speed_halved' custom-success face (applySuccessEffects writes stunned_<condition> but
> the clock arms {type:'speed_halved'} → latch persists; custom-authored effects only, no disk
> producer); (3) AOEConditionModal.jsx:44-46 comment now stale ('has NO handler there' no longer
> true — its conversion remains correct); (4) DATA-AUTHORITY: Arms of Hadar 2024 disk fail lane says
> {type:'restrained'} but the spell text says "can't take Reactions" (no Restrained condition) —
> needs owner ruling + cold migration; (5) Entangle save_only lane arms a turn-anchor clock despite
> Concentration/1-minute duration (lane's pre-existing contract) vs the AOE lane's no-clock — which
> lane owns Entangle's duration = owner ruling. NEXT: resume-point position 2 — interceptionHandler
> self-exclusion twin (backlog :1744, fixpass#20 discovery).
> **⚠ PP44 (fixpass⚠#44, 2026-12-15, SESSION 11): interceptionHandler self-exclusion twin — FIXED
> (decision: the landed fixpass#20 gate replicated; defect re-verified live — defenderName resolved
> from attackEvent.targetName with no self-exclusion anywhere in the file).** DISK RAW RE-VERIFIED:
> 5e fighting-styles.json:24 "a target other than you" ✓ · 2024 rules-fightingStyles.js:94 "hits
> another creature" ✓ (public/data read-only). GATE: after the isReactionSpent latch, BEFORE
> upsertProtectionEffect (the SESSION-9 fence honored exactly); refuses before ANY write (zero te
> upsert / addExpiration / heal / round-latch spend / success rows). IDIOM: the file's current
> post-family refusal shape (logFeatureRefusal row + makePopup return — the #32/latch gates at the
> same seam). TOKEN: `self_is_target` REUSED (PP34) — gate-code direction exact match (defenderName
> === playerName, the TARGET direction the mint note reserves; cross-direction `self_attack` reuse
> stays forbidden per the direction/field law); grep-proven twin reactionDebuffHandler.js:467-477;
> `why` byte-identical to the precedent; popup copy per this file's `${featureName}` idiom (the
> undefined-name edge = the separate name-fallback facet, untouched). PINS: ZERO flips (all 7 lanes
> grepped — nothing pinned self-target as passing); ADDED: main-lane self-exclusion describe ×2
> (default + custom name — exact popup/payload.name/absence-of-success-copy/exact refusal row +
> strongest zero-write census: getRuntimeValue exactly once = the latch read, never ('campaign',
> 'targetEffects'), setRuntimeValue/addExpiration/applyHealingToTarget never, addEntry exactly once)
> + returnValue-lane +1 early-return row (one-row-per-path contract kept; 5 existing rows
> byte-identical). RAW counts: interception family 7 files/63 (main 21→23, returnValue 6→7, rest
> unmodified) · reactionDebuffHandler insurance 9 files/67 — ALL green; eslint clean ×3; source diff
> +18 lines (the gate only). FENCES CONFIRMED: PP31–PP35 logging faces · #36 no_combat_context lane
> · #184 range gate · the name-fallback facet (its "Feature fallback" pin passes unmodified) ·
> reactionDebuffHandler read-only. FAMILY CLOSED: reactions-folder census found NO remaining handler
> missing self-exclusion (debuff:467/:574 ✓ · damageHandler:93/:158/:473 ✓ · bonusHandler:68 ✓ —
> RAW-not-same-class: reactionSaveHeal/War Caster/boonOf*/luckyPoint). COLLECTED (closure rule —
> not chased): reactionBonusHandler.js:68 Bend Luck refusal is a bare popup with NO logFeatureRefusal
> row — potential unlogged-refusal-family face discovered POST-closure (the family is closed at 96
> faces; per the strict closure rule this is FILED, not dispatched — owner/routing decides at the
> residual sweep). NEXT: resume-point position 3 — interceptionHandler name-fallback (backlog
> :1794, run2#1876).
> **⚠ PP45 (fixpass⚠#45, 2026-12-15, SESSION 11): interceptionHandler name-fallback — FIXED
> (defect REPRODUCED at current bytes; the run2#1876 filing's LAST open facet).** CENSUS: the
> featureName resolution (:19) already covered every description/log row; THREE raw action.name
> faces were the defect — (A) success payload.name, (B) makePopup name on the three refusal popups
> (empty header beside "Feature" copy on the same press), (C) baseDescription `<b>${action.name}</b>`
> (success heading literally rendered "undefined"). CONSUMER CENSUS (fix-shape proof): sole
> production consumer of payload.name in this lane = CharSheet.modals.jsx:61 `{popupHtml.name}`
> header (display-only; React skips undefined) via CharReactions.jsx:723-724 — NO consumer requires
> the raw name → unified-resolution correct, not design-exact. FIX: every face draws from the ONE
> canonical featureName (makePopup(featureName,…) + name:featureName ×3 call sites · success
> name:featureName · baseDescription(featureName,…)); named rows byte-identical (featureName===
> action.name when present) — zero behavioral change beyond the undefined-name edge. PINS: 0 flips,
> 2 ADDED (.description 9→10: absent name → `<b>Feature</b>` heading never "undefined";
> .returnValue 7→8: absent name → 'Feature' on success AND makePopup-refusal envelopes); the fenced
> main-lane "Feature fallback" no-attack pin passes UNMODIFIED; #36's gate untouched except its
> makePopup first argument (precisely the face PP44 deferred here). RAW counts: family 7 files/65
> (was 63 at PP44) — all green; eslint clean ×3. FENCES: PP44 gate+pins (zero edits to its file
> region) · PP31-PP35 logging faces/tokens byte-identical · #36 behavior/token/row/pin · #184 range
> gate. FOLLOW-ONS (reported, untouched — owner-routed for a real census): (1) automation/index.js:723
> executeHandler failure popup — raw name on BOTH faces (internally consistent, renders "undefined"
> on a nameless row — same-family identity face on the router lane); (2) heuristic split-candidates
> ×22 (files with both a ||'…' name fallback AND a raw name:action.name — NOT individually verified:
> bewitchingMagic/tempTeleport/bonusActionAttack/damageReduction/destructiveStride/attackRider/
> postCastRider/concentrationBonusAttack/reactionBonus/buff/tempHpBuff/foresight/polymorph/
> truePolymorph/summonSpirit/removeCurse/greaterRestoration/regenerate/healing/primalCompanion/
> clockworkCavalcade/versatileTrickster); (3) single-idiom raw-name files (fastHands/warBond/
> mageHandControl/stealthAttack/shieldOfFaith/warMagic*/knowEnemy/openHandTechnique…) — convergence
> is an owner consistency call, not a defect. **5 FIXES LANDED SINCE SWEEP #59 (#41-#45) → SWEEP
> #60 RUNNING NOW, gating the next dispatch (position 4 — Tail-D candidate entry).**
> **SWEEP #60 GREEN 2026-12-15 after fixpass⚠#41–#45 (lint 0 warnings; 3917 files / 36,397 tests /
> 0 failures; 158.19s). Delta +21 EXACT vs #59 (36,376): #41 +2 (boonOfFate 12→14) · #42 +10
> (bounds +6 · shape-guard +3 · get-filter +1) · #43 +4 (producer-types 5→9) · #44 +3 (main 21→23 ·
> returnValue 6→7) · #45 +2 (description 9→10 · returnValue 7→8).** Next sweep due after ~5 more
> landings. Dispatching position 4 — Tail-D candidate entry (backlog :995).
> **⚠ PP46 (fixpass⚠#46, 2026-12-15, SESSION 11): TAIL-D candidate entry — DISPOSITIONED, 8 FIX +
> 2 STOP (both mechanical proofs; the family residue is discharged). CITE CORRECTION: the file lives
> at src/services/automation/handlers/combat/damageReductionHandler.js (the entry's "reactions/"
> path cite was wrong). PER-FACE: A handleZeroOnSuccess inner !hasShield = FIX, no_shield_equipped
> REUSED byte-exact (copy-identical twin of the landed equipmentRefusal shield leg) — REACHABILITY
> RULING: disk census found exactly TWO zero_on_success hits repo-wide, both 2024/feats.json (the
> other is a different effect/reactionBonusHandler lane; Shield Master carries requiresShield:true;
> zero 5e/campaigns hits) → production-unreachable TODAY but FIXED-not-STOPped: the boonOfFate
> roll-failed STOP's grounds were STRUCTURAL unreachability + system-fault semantics, while A's is
> per-row authored data (2024 still being authored) and the blocker is a genuine rules refusal; the
> file's idiom is now uniform (in-file-divergence class PP32/PP34 fixed). B1-B6 interveneShieldTriggerRefusal
> ×6 = ALL FIX on the live zero_on_success press lane: B1 no_recent_roll REUSED (PP34 A1
> boonOfFate byte-structural twin — pure !record; all 10 no_recent_attack fleet sites are
> attack-domain, census-proved) · B2 not_a_saving_throw MINTED (grep-proven no twin — attack-direction
> tokens don't cover) · B3 not_target_of_last_attack REUSED (exact fleet check semantics, PP33
> direction law) · B4 not_a_dexterity_save MINTED (no save-type token exists) · B5 save_failed
> REUSED (forcecageHandler:314 precedent; a failed save is a genuine game outcome, NOT the
> boonOfFate-roll-failed system-fault class) · B6 no_damage_dealt REUSED (reactionDamageHandler:167
> direction-agnostic blocker). C1 handleRedirect cost gate = FIX, resource_cost_unavailable REUSED
> (W13=G12c; resource-agnostic REQUIRED — the resource is data-driven: 5e Monk row pays ki_points,
> 2024 rows focus_points; the no_focus_points twins are <=0 empty-pool gates that would misdescribe
> the 5e row); verified PRE-spend. C2 handleRedirect no-creature = STOP — POST-spend gate (the
> setRuntimeValue spend :349 runs BEFORE the creature check :352; logFeatureRefusal hardcodes
> "Nothing spent." + documents "every call site sits BEFORE its resource spend" — a row there would
> be FALSE; no_creatures token exists but cannot apply; moving the gate = spend-semantics change =
> forbidden). C3 executeRedirect silent !targetName = STOP — DEAD DEFENSE (module-private, sole call
> chain guards !targetName at CharReactions.jsx:741 BEFORE invoking the callback — grep-proven;
> honest pin redirect.test.js:280-289 stays). PINS: 3+1 in-place flips (expectRefusal helper gained
> expectRefusalRow exact one-row census in the PP35 idiom — automationType defensive_reaction_refused
> / deflect_attacks_refused; face-A + B it.each ×6 + gate-order token census; C1 filtered census;
> C2/C3 pins UNMODIFIED — STOPs pass as-is); popup copy byte-identical ×8; zero spend/write changes.
> RAW counts: quint 5 files/74 (delta 0 = PP35 baseline) · router insurance 33 · eslint clean ×3 ·
> no-timers-guard OK (50 sites unchanged). FENCES: the PP35 landed surface byte-identical (diff =
> exactly 4 hunks, all this dispatch's). COLLECTED (strict closure rule — reported, not chased):
> (1) attackTriggerRefusal face 1 (!lastAttack.attackEvent → triggerNoticePopup, popup-only, pinned
> normal.test.js:260-272 — Face-D candidate, in-file divergence vs its own logging third gate, never
> previously adjudicated); (2) attackTriggerRefusal face 2 (targetName !== playerName → same shape,
> pinned :274-285); (3) C2 SPEND-WITHOUT-EFFECT facet — the no-creature gate fires AFTER the ki/focus
> spend (a Monk paying to redirect into an empty board loses the resource) = PP34-observation-1
> family, OWNER-ADJUDICATION candidate; (4) 📌 idiom observation — triggerRefusal/gateFallingReaction
> token-less bespoke rows (wardingFlare-class, left byte-identical). NEXT: position 5 — G2 Cutting
> Words 0-damage hit (owner ruling (ii) + floor, backlog :997).
> **⚠ PP47 (fixpass⚠#47, 2026-12-15, SESSION 11): G2 Cutting Words 0-damage hit — FIXED, owner
> ruling (ii) + negative-face floor implemented EXACTLY (no re-adjudication).** Re-verification at
> current bytes: the executor guard carried the `!attackResult.totalDamage` conjunct as filed; the
> isDamageLane gate's OR-semantics confirmed; the :66 reference guard confirmed; the negative-inverse
> face confirmed; corroborating shape — damageRollback.findLastAttack spreads the stored record into
> attackEvent, so the immunity stamp's damageTypes lands event-side (the leg the gate reads). EDITS
> (reactionDebuffHandler.js, exactly TWO hunks): (1) guard :96 → `if (!lastEvent ||
> attackResult.attackerName !== attackerName)` — shape-identical to the :66 G1-adjudicated
> tautological re-read, provenance comment :91-95; (2) :106 → `const originalDamage = Math.max(0,
> attackResult.totalDamage);` (comment :102-105). The gate (now :671), heal math, and popup template
> BYTE-IDENTICAL — the honest "Original damage: 0 / Reduced damage: 0" copy falls out of the existing
> template (verified by pin, not hardcoded). MANDATORY PIN LANDED: defaultPath G2 PASS it.each ×2 —
> immunity-0 face (gate passes → executor fires → exact full-shape popup + defenderHp:null + zero
> heal + ordered bake→flush stamp census `_Cutting_Words_usedRound:1` / `_appliedAttack` /
> `bardicInspirationUses:3` → preSpent no-double-spend → full-array ability_use tail row with the
> honest copy; frozen clock per the lane idiom) + negative-floor PASS-FACE (totalDamage:-3 → same
> honest floored copy; title/comment explicitly carry the ruling's "reachability unverified — no
> behavior-change claim"). Fixture lesson documented in-lane: damageTypes must be stamped EVENT-side
> (the gate never reads result-side there — the octet's first event-side coverage). ZERO-FLIP
> VERIFICATION: grep "No recent damage event found" across src = the handler's own refusal copy
> (still present for its honest !lastEvent/mismatch faces) + bardicInspirationOffenseHandler (a
> DIFFERENT handler, distinct copy) — no test asserts the copy on the 0-damage face; structural proof:
> no octet fixture combined non-empty damageTypes with totalDamage:0 pre-pin (the run2#3408 gap).
> RAW counts: octet 9 files/69 (defaultPath 7→9) — all pre-existing pins UNMODIFIED; eslint clean ×2.
> RATIFICATION RECORDED (owner, session 10 — recording action, NO dispatch): the radianceOfDawn
> fixture migration (PP21's out-of-list ripple: radianceOfDawnHandler.test.js:90 sparse class_levels
> fixture → level-matched entry, 13→13 green) is RATIFIED as ruled — "ratify the one-line out-of-list
> test edit" (SESSION 10 owner-packet adjudications). PP21's FOLLOW-ON closes.
> **⚠ PP48 (fixpass⚠#48, 2026-12-15, SESSION 11): reactionBonusHandler ||-on-numeric-AC — FIXED,
> adjudication (b) `??`-per-operand with the file's OWN precedence PRESERVED. RESUME-POINT QUEUE
> POSITIONS 0–6 COMPLETE.** CENSUS: attackPostProcessing.storeCampaignLastAttack stamps BOTH fields
> (targetAc = stamped base AC, legal 0; effectiveAc = the derived cover/shield/warding/Parry fold —
> the AC the engine adjudicated against; undefined when the fold didn't run); this file's other two
> AC faces read targetAc only (proper tri-state) → the lane is targetAc-authoritative by design.
> ADJUDICATION: option (b) chosen over (a) — the entry's (b) is written `targetAc ?? effectiveAc`;
> flipping to the repo siblings' effectiveAc-first order (debuff:71/:131, shadowyDodge:94,
> autoReroll:352/:471, gloriousDefense:56, hitResolution:216) would be a behavior ruling beyond the
> filed defect (the defect is the legal-0 fall-through, not the ordering) and would alter verdicts
> where cover/shield make the fields differ; the fenced fixpass#25 tri-state (:171-172/:254) already
> renders the honest AC-unknown face on genuinely-absent AC, so `??` is the minimal change. EDITS
> (reactionBonusHandler.js): :166-170 face 1 shiftAttackOutcome `??` collapse + provenance comment ·
> :247-251 face 2 describeAttackShift `??` collapse + the DISPLAY LEG `acValue || '—'` → `?? '—'`
> (same face, same defect — a resolved AC of 0 would otherwise render the unknown placeholder and
> the exact popup pin could not hold) + provenance comments. PINS: 0 flips (census: zero effectiveAc
> fixtures + zero targetAc:0 fixtures anywhere in the file's lanes — nothing ever pinned the old
> `||`); 3 ADDED (legal-0 no-fallthrough: fixture targetAc:0+effectiveAc:18+hit:true under a penalty
> shift — old code substituted 18 and reversed a still-hit into a healed miss, new code zero
> rollback + store hit:true + exact popup 'vs AC 0 → HIT → The attack still hits.'; nullish-fallback
> it.each ×2 (null+undefined → effectiveAc:14 resolved, real verdict); AC-unknown honest faces keep
> byte-identical pins). EMPIRICAL RED FIRST: both faces temporarily reverted to `||` → exactly 1
> failed | 67 passed (the legal-0 pin fails; everything else passes under both operators by design);
> restored. RAW counts: handler lane 68 (was 65) · reactions family + BendFateModal insurance 28
> files/417 — all green; eslint clean ×2. FENCES: #24 committed-flag/onSpent · #25 tri-state faces
> (byte-identical, diff-visible as context) · :68 Bend Luck bare-popup refusal · ac_bonus lane.
> FOLLOW-ONS (reported by the dispatch, FILED as new entries for the position-7 sweep — collected
> not chased): (1) quiveringPalmHandler.js:164 `lastAttack?.total >= (lastAttack?.targetAc || 10)` —
> the `|| 10` AC-fabrication shape PP39 deleted, still live here; (2) BendFateModal.jsx:69 +
> BoonFateModal.jsx:61 `targetAc || effectiveAc || '—'` display faces of this very lane (display can
> contradict the targetAc-only verdict); (3) DiceRollResult.handlers.js:74 `(props.targetAc || 0) +
> dieValue` — nullish targetAc fabricates base AC 0; (4) non-AC same-shape candidates in-file
> (:263/:264 saveDc || '—'/|| 0 · :129 primaryDamage || rawDamage || 0); (5) owner observation —
> this file's targetAc-first precedence diverges from the siblings' effectiveAc-first idiom
> (pre-existing design, preserved per minimalism; the census suggests the siblings' order is the
> more authoritative recompute target IF the owner ever wants unification). NEXT: the owner-packet
> FIX block — #264 usePoiWeave guard tightening first (owner ruling: "tighten :111 to BOTH dims >
> 2·inset (the HexMap.jsx:196 law)").
> **⚠ PP49 (fixpass⚠#49, 2026-12-15, SESSION 11): owner-packet #264 usePoiWeave guard — FIXED
> (owner ruling executed exactly: BOTH dims > 2·inset per the HexMap.jsx:196 law; clamp fence
> honored).** CITE CORRECTION: the hook lives at src/components/hex-map/hooks/usePoiWeave.js. Weak
> guard re-verified at handleToggleBigPicture's whole-board fallback (:111 pre-edit — `rect.width >
> 0` only, HEIGHT UNGUARDED, as filed). LAW MIRRORED: HexMap.jsx:196 `if (rect.width <= 2 *
> HEX_FIT_INSET_PX || rect.height <= 2 * HEX_FIT_INSET_PX) return false;` — the fix imports the
> SAME exported constant (HEX_FIT_INSET_PX = 40, hexViewMath.js:28; no new literal). EDIT (2 hunks,
> 1 source file): import + guard tightened to BOTH dims > 2·inset + 4-line comment citing the
> consumeMountFit law by SYMBOL (no drift); false branch unchanged (fit=null → the existing `if
> (fit)` skips all three view writers — the degenerate face takes the exact no-fit path the
> width-degenerate face already took; no new machinery). PINS: nearest honest lane extended (no new
> file) — it.each ×3 degenerate faces → ZERO setZoom/setPanX/setPanY (the {600,0} production face +
> {0,400} twin + {50,50} sub-inset threshold that cleared the old >0 guard) + healthy {600,400}
> face → exactly one finite positive zoom + one pan write each; DISCRIMINATIVE PROVEN by read-only
> node probe: under the OLD guard {600,0} committed zoom:20 (the MAX-clamped Infinity face) and
> {50,50} committed zoom:0.25 — both real writes the new guard refuses. RAW counts: usePoiWeave
> 13 · hexViewMath 17 (insurance unmodified, matches ledger 18→17) · HexMap.mount-fit 5 · HexMap 13
> · useMapLoader.fit-stamp 5 — all green; eslint clean ×2. CLAMP FENCE: git diff confirms
> hexViewMath.js + HexMap.jsx UNTOUCHED (the :165 MAX-clamp revisit stays deferred per the ruling).
> CENSUS: no other one-dim-only fit guards exist repo-wide (HexMap:196 / popoverScreenAnchor:229 /
> POILayer:104 all two-dim) — the sole offender is fixed. Owner cluster item #264 DISCHARGED. NEXT:
> owner-packet miPerHex flattening (PP4 follow-on; ruling "add to body and/or
> ERASURE_GUARD_FIELDS.outdoor").
> **⚠ PP50 (fixpass⚠#50, 2026-12-15, SESSION 11): miPerHex flattening — FIXED, BOTH legs
> implemented (the ruling's "and/or" settled by census: body leg required + guard leg proven safe).**
> Re-verification: the create leg stamps miPerHex unconditionally (server buildOutdoorMapData
> maps.js:997 ← DEFAULT_MI_PER_HEX, outdoorConfig.js:12 — the builder deliberately does NOT
> passthrough body.miPerHex, pinned by maps.outdoor-create-mile-scale :108-113); the seededCampaign
> hand-built PUT body (:390-407) carried hexCols (PP4) but not miPerHex; ERASURE_GUARD_FIELDS.outdoor
> (maps.js:428) lacked it → the omission 200'd and REPLACE silently flattened the legend's scale
> stamp. DEFECT LIVE at current bytes. BODY LEG: the PUT body now carries miPerHex:
> DEFAULT_MI_PER_HEX (the SAME shared constant the server create builder stamps — imported from the
> module the file already imports hexColsForSquare from; exact PP4 mirror, no hardcode). GUARD LEG
> (safe hardening — census proved no legitimate caller can be 400'd): whole-doc echo/spread lanes
> (teleportService:85-91 · quickMonsterSpawn:95 · regenerateMap:112-130 · AI-dress deep-clone ·
> draftActions keys-minus-draft · seededCampaign:569 regenerate echo) + buildHexEnvelope
> (useMapLoader:56-82 — its own comment ":52-55: it rides every envelope like hexCols") +
> create-via-PUT (guard no-op, no stored doc) + indoor docs (isOutdoor gate) + server direct-write
> lanes (bypass the PUT guard: carve/overview-refresh/creation-seed) — THE SEED LANE REMAINED THE
> ONLY HAND-BUILT OUTDOOR BODY (PP4 census holds for miPerHex specifically); the 400-only bodies hit
> the authority/unknown-field guards that run BEFORE erasure; every stored-fixture PUT lane verified
> green. EDITS: seededCampaign.js (:30 import + :400-406 body+provenance) · maps.js (:427-436 guard
> set += 'miPerHex' + ERASURE_HARM entry "the board scale would be lost and the legend could not
> state how many miles one hex spans") · 2 test lanes (erasure-guard: NEW guard-names-miPerHex pin
> mirroring the hexCols one + harm-copy assertion + starter exact body-shape pin miPerHex literally
> 6; whole-map-erasure-guard: storedOutdoor fixture + guardedFields gain the member → the lane's
> it.each machinery pins route-level omit→400 AND explicit-null→200-pass). PP4 hexCols pins pass
> UNMODIFIED (insurance honored); MAP_DOC_TOP_LEVEL_KEYS already allowed miPerHex (no allowlist
> change). RAW counts: batch 15 files/261 green — erasure-guard 6 (was 5) · whole-map-erasure-guard
> 31 (+2) · seededCampaign 17 · outdoor-put-editor-guard 13 · put-unknown-field-guard 14 ·
> outdoor-create-mile-scale 3; eslint clean ×4; zero campaign ops. DISK CENSUS (read-only): all 12
> outdoor docs across all campaigns carry miPerHex + hexCols — NO public/campaigns migration needed.
> FOLLOW-ON (reported, untouched): the server guard lane's storedOutdoor fixture never carried
> hexCols since the guard set gained it (2026-12-08 d271f4cd3) — the same stale-fixture family that
> hid the original PP4 defect; its route-relevant pin lives in the seededCampaign lane only. Owner
> cluster item miPerHex DISCHARGED. **5 FIXES LANDED SINCE SWEEP #60 (#46-#50) → SWEEP #61 RUNNING
> NOW, gating the next dispatch (admin-clear retire-echo).**
> **SWEEP #61 GREEN 2026-12-15 after fixpass⚠#46–#50 (lint 0 warnings; 3917 files / 36,409 tests /
> 0 failures; 169.68s). Delta +12 EXACT vs #60 (36,397): #46 +0 (quint 74→74 in-place flips) · #47
> +2 (defaultPath 7→9) · #48 +3 (65→68) · #49 +4 (usePoiWeave →13) · #50 +3 (erasure-guard 5→6 ·
> whole-map-erasure-guard +2).** Next sweep due after ~5 more landings. Dispatching the owner-packet
> admin-clear retire-echo.
> **⚠ PP51 (fixpass⚠#51, 2026-12-15, SESSION 11): admin-clear mirror asymmetry — FIXED, owner ruling
> executed (clear-lane lastAttack retire-echo).** TRACE: the clear route (POST
> /api/campaigns/:campaign/admin/clear-change-data, :343-388 post-edit) null-echoed combatSummary +
> prompt families but NEVER lastAttack — asymmetry re-verified at current bytes; mechanism =
> publish() pure SSE broadcast → client handleRuntimeEvent → applyStoreUpdate campaign branch
> (lastAttack IS a registered campaign key — campaignKeys.js:149) → campaignStore.delete + notify:
> CLIENT PARITY WITH THE combatSummary NULL PRE-PROVEN IDENTICAL (no App.jsx edit, no parity gap;
> the prompt families' dedicated retire helper exists only because they sit outside isCampaignKey).
> PER-CONSUMER CENSUS (20 mirror-reading consumers enumerated: findLastAttack → every reaction gate
> (damage/interception/debuff/bonus/boonOfFate) refuses honestly · riposte/parry refusals ·
> rollbackDamage/addTargetResult early returns · portent/tacticalMind/bewitchingMagic/darkOnesLuck
> refusals · executeManeuver no-rider + DECLARED-target fallback (never stale evidence) ·
> beguilingDefenses stamps NEW evidence · useCombatSuperiorityModal caller guard bails · Victory
> bank no-celebration-over-wiped-board) — NO consumer legitimately needs lastAttack to survive a
> clear; census clean, no STOP trigger. EDITS (campaigns-admin.js): :373-383 clear lane
> publish(`change-${campaign}-lastAttack`, null, campaign) directly after the combatSummary null —
> same publish idiom, one key in the existing retire set (no new machinery; retire = null, never a
> fabricated substitute) · :438-441 fullResetClearFiles TWIN same one-liner — SCOPE NOTE: the filing
> cited only the clear route, but full-reset is the same defect at the same seam in the same file and
> the family lane treats both admin clears as ONE contract (leaving it would keep the window
> reachable via Full Reset) — flagged for owner visibility. PINS: 1 honest flip (prompt-retire
> cold-store exact census combatSummary → +lastAttack, ruling comment) · 2 ADDED (changedata +
> full-reset lanes: exact publish-call pins mirroring the combatSummary idiom) · client regression
> face ALREADY PINNED (App.runtime-events.test.jsx:635-660 it.each lastAttack row — null echo REMOVEs
> the key; the file's no-duplication ownership law honored, not duplicated). RAW counts: 6 files/60
> (changedata 7→8 · prompt-retire 5 · full-reset 10→11 · App.runtime-events 29 unmodified) ·
> insurance overlay-clear-broadcast 3 + migrate 4 unmodified — green; eslint clean ×4; zero campaign
> routes touched. COLLECTED (reported, NOT fixed — owner-contract decision beyond this ruling): the
> clear lanes wipe the ENTIRE store map but null-echo only combatSummary + prompts (+now lastAttack)
> — every other mirror-read campaign key keeps its stale record post-clear (notable: targetEffects
> (rollbackSpellEffects/condition lanes ghost-gate risk) · pendingOAs (phantom OA affordances) ·
> lastCombatResult (stale victory banner) · activeCreatureName/turnState/enforcement/sessionState ·
> the dynamic _*-flags family · ~20 misc keys) — a blanket retire-whole-store echo or per-key census
> lane would close the class. NEXT: owner-packet Share Spells success popup (PP18 observation (b)).
> **⚠ PP52 (fixpass⚠#52, 2026-12-15, SESSION 11): Share Spells success popup — FIXED, owner ruling
> executed (render the discarded return at BOTH call sites; each through its lane's OWN popup
> idiom).** Return-contract trace: success = the handler infoPopup result ({type:'popup',
> payload:{type:'automation_info', …}} — "X shared with Y."); silent refusal faces (C-face) = null
> ×7 (passive/not-self-range/cantrip/area-effect/no-companion/dead-companion/handler-throw); loud
> refusals = throw (consumers .catch+log). BOTH call sites re-verified discarding fire-and-forget
> at current bytes; SERVICE UNTOUCHED (no edit needed). SITE 1 useCustomHandlers.js:202-222: the
> lane idiom is `if (popup && setPopupHtml) setPopupHtml(popup.payload)` last-write-wins — the PWT
> spell popup always writes when targets exist, so rendering the share popup BEFORE it would be
> overwritten same-tick (still dead): the PWT write stays put, the Share block moved intact AFTER
> it (awaited, .catch console byte unchanged) and renders through the identical idiom → last write
> wins, share success stays visible. SITE 2 execution/index.js:764-779: byte-twin of the hub's
> wmsResult awaited-trigger idiom — `const shareResult = await trigger…` (catch behavior unchanged)
> → `if (shareResult) triggerResult = shareResult;` assigned BEFORE the surge block (surge keeps
> precedence by last-assignment-wins; invocation order for the cla389 ascends census unchanged).
> PINS: 0 flips (no honest pin of the old discard existed — grepped); 4 ADDED (site 1: success
> payload surfaces via setPopupHtml after the spell popup — exact call order + exact trigger tuple ·
> null refusal shows only the spell popup, zero console noise · rejection leg logs its exact console
> byte + lane still resolves; site 2: null refusal silent · popup return surfaces by identity on the
> direct tail · surge keeps precedence on a shared cast). RAW counts: passWithoutTrace 16 ·
> execution-post-cast 7 · useSpellMetamagicFlow family 393 · spellCastService execution family 353 ·
> parent family 9 files/81 · service contract lanes 3 files/27 (untouched) — ALL green; eslint clean
> ×4. C-FACE FENCE CONFIRMED: no refusal log row added anywhere; sibling fire-and-forget lanes
> (smiteOfProtection/inspiringSmite) NOT extended (ruling-named fleet norm). COLLECTED (reported,
> NOT fixed — owner fleet-norm decision): same-class dead-popup returns at triggerSmiteOfProtection
> (discarded execution/index.js:758) · triggerInspiringSmite (:761) · triggerBewitchingMagic
> non-modal popup return (postCastRiderService.js:274 — modal face deliberately bridged via window
> event CLA-037) · triggerExpertDivination (execution/helpers.js:403 — discarded :779); NOT
> same-class: spellThief (always null) / arcaneWard (no return) / post-cast heal records / rider
> saves (save-prompt pipeline). Owner cluster item Share Spells DISCHARGED. NEXT: #199 lootItems
> dead-field-arm retirement (census-first).
> **⚠ PP53 (fixpass⚠#53, 2026-12-15, SESSION 11): #199 lootItems dead-field-arm — RETIRED, owner
> ruling executed census-first (all four legs clean → executed; disk clean → NO migration). FOUR-LEG
> CENSUS: (1) PRODUCERS — the only lootItems writers (autoRewardService.js:73-79 +
> useLootHandlers.js:203-209) write it EXCLUSIVELY onto the sibling type:'loot' row (their own
> suppression comments cite the sibling ownership); zero live writers to encounter rows; server/
> zero matches. (2) DISK — plain grep over ALL of public/ (honors nothing; covers the gitignored
> content-bearing campaign-log.json files across all four campaigns): ZERO lootItems matches — the
> ruling premise holds; public/campaigns/** read-only throughout. (3) SIBLING LIVE PATH —
> entryComponents.js:37 dispatches loot → LogLootEntry.jsx which renders the field (:17-23) +
> chronicleService lootBeat (:137-143) is a second live reader: the field is LIVE AND CANONICAL on
> loot rows; only the encounter-row arm retires. (4) PINS — encounter-row pins in exactly two files
> (LogEncounter.test.jsx + the shared enc() factory default in log-test-utils.jsx:69); loot-row pins
> untouched live-path insurance. EDITS (3 files): LogEncounterEntry.jsx arm removed (was :79-85) +
> header suppression-contract leg retired (sibling ownership remains honestly documented; showRewards
> still serves the live xp arm) · log-test-utils.jsx enc() factory legacy lootItems:[] default
> dropped (census-named third lane; loot() factory keeps its live field) · LogEncounter.test.jsx pin
> dispositions per face: 4 legacy-shape stuffings + vacuous absence asserts RETIRED · the dead-leg
> completed face FLIPPED to an absence LANDMINE (stuffing kept — resurrection renders the list and
> flips red, #66 pattern) · 2 retired rows (their live siblings preserved) · NEW dedicated landmine
> (loot_awarded leg, stuffed list, .log-encounter-loot toBeNull + 'Sword' absent + exact xp sibling
> byte). RAW counts: LogEncounter 13 · LogEntryRendering 4 · log family 24 files/268 — all green;
> eslint clean ×3; no-timers-guard OK (50 sites). FOLLOW-ONS (reported, untouched): (1) dead
> started/completed action arms (LogEncounterEntry.jsx:37/:39 — the test header itself flags them 🗑
> DEAD BRANCHES, no live producer; separate pre-existing retirement question); (2) auto:true
> write-only field on loot_awarded rows (autoRewardService.js:90 — no renderer reads entry.auto;
> different class, no arm); (3) totalEncounterXp on loot+encounter rows (intentionally ignored by
> log renderers, documented; initiative lane renders its own copy — intentional payload field, no
> arm); (4) broad entry.* read scan: NO other dead-field render arms in the log lane. Owner cluster
> item #199 DISCHARGED. NEXT: #240 dangling JSDoc deletion (attackCalc.js).
> **⚠ PP54 (fixpass⚠#54, 2026-12-15, SESSION 11): #240 dangling JSDoc — DELETED, owner ruling
> executed verbatim. PRE-FLIGHT BOTH LEGS PASS: (1) the orphan block located at
> src/services/rules/core/attackCalc.js:182-188 EXACTLY as quoted (symbol search: one match
> repo-wide — the doc line itself; sits between buildMonkAttacks' closing brace and the Archery/
> Thrown JSDoc for buildRangedActionAttack, no function between); (2) the documented function is
> GONE — `playerSpells` appears exactly once repo-wide (inside the orphan's own @param line),
> `spellAbilities` zero times in the file (repo hits are unrelated playerStats builder reads), and
> the function beneath has its OWN complete JSDoc — the orphan documents nothing live; no
> documentation-extraction test pins the block (zero test edits needed). DELETION: :182-189 removed
> (7-line block + trailing blank; net −8; the :181 blank retained so exactly one blank separates the
> neighbors per file convention; no tombstone — no-legacy doctrine). RAW counts: importer family 8
> files/106 (attackCalc + attackCalc-5e-attacks + rules-core + 4 rules-playerStats lanes +
> attackCalc2024-abilities-guard) — all green; eslint clean. COLLECTED (reported, NOT touched):
> a MISATTRIBUTED doc pair in the same file — :34-38 ("Build a weapon attack object from the given
> parameters" + opts/attack shape) sits above the LIVE computeTotalDamageModifier whose contract
> (named params → number) does not match; it reads as the original doc for buildWeaponAttack (:94,
> exported, currently undocumented) — same dead-doc family, different adjudication shape (not a pure
> orphan) → owner/routing decides at the docs sweep. Owner cluster item #240 DISCHARGED. NEXT: #238
> monsterJinx — keep the six test-only exports + ADD the handlePlainDamage wiring test.
> **⚠ PP55 (fixpass⚠#55, 2026-12-15, SESSION 11): #238 monsterJinx — DISCHARGED (ruling part 1 KEEP
> = no action, six test-only exports verified intact at monsterJinx.js :40/:56/:67/:79/:102/:207;
> ruling part 2 ADD = the wiring lane LANDED, purely additive). PRE-FLIGHT: zero wiring coverage
> re-verified (no lane anywhere references the consumer outside monsterJinx.test.js:294-356 — the
> consumer's internals stay owned there; the new lane owns handlePlainDamage's side). IDIOM CENSUS:
> the newer MA-family lanes take the DIRECT createPlainDamageHandler(deps) entry (the wiring sits at
> the very top of the handler, :1292 — zero intermediate routing) + the folder's seam-control idiom
> (vi.mock + importActual spread) — the choice: seam mock with importActual preservation (the
> consumer becomes a spy = the only pin that can assert the exact-args contract directly; every
> other monsterJinx export stays real/graph-safe; the :1284 redirect twin stays REAL + inert). NEW
> LANE: handlePlainDamage.ma0895-jinx-negation.test.js ×2 faces — (1) ARMED jinx: consumer consulted
> exactly once with (campaignName, context) (times(1) + length-2 call pin kills third-arg drift vs
> the redirect twin) · popupData rides verbatim into setPopupHtml under toBe IDENTITY (a frozen
> sentinel — wrapper-passing or payload-mutating fails) · early-return ZERO-WRITE census (applyDamage/
> setRuntimeValue/addEntry/endInvisibilityOnHostileAction/logEntry all zero); (2) NULL face: same
> contract then byte-inert legacy path (apply ×1 + damage-roll log ×1 + hp_change ×1 + lastAttack
> merge ×1 + invisibility end ×1 + legacy damage popup not.toBe(JINX_POPUP)) — contrast census only;
> legacy byte pins stay owned by the existing lanes (nothing re-pinned, nothing deleted). RAW
> counts: new lane 2 · handlePlainDamage family 29 files/142 (28 siblings + new) · monsterJinx.test
> 30 unmodified — green; eslint clean. SCOPE: exactly ONE untracked file created; zero production
> files touched (git scope-verified; one incidental --reporter=json artifact disclosed + restored
> byte-exact to HEAD). Owner cluster item #238 DISCHARGED. **5 FIXES LANDED SINCE SWEEP #61 (#51-#55)
> → SWEEP #62 RUNNING NOW, gating the next dispatch (#272 isRoadConnectable verify-first).**
> **SWEEP #62 GREEN 2026-12-15 after fixpass⚠#51–#55 (lint 0 warnings; 3918 files / 36,416 tests /
> 0 failures; 157.68s). Delta +7 tests / +1 file EXACT vs #61 (36,409/3917): #51 +2 (changedata
> 7→8 · full-reset 10→11; prompt-retire flip count-neutral) · #52 +4 (passWithoutTrace 13→16 ·
> execution-post-cast 6→7) · #53 −1 (2 it.each rows retired − landmine +1) · #54 +0 (JSDoc, zero
> test edits) · #55 +2 + file (new ma0895-jinx-negation lane). Next sweep due after ~5 more
> landings. Dispatching #272 isRoadConnectable verify-first.**
> **⚠ PP56 (fixpass⚠#56, 2026-12-15, SESSION 11): #272 isRoadConnectable verify-first — VERDICT
> (INTENTIONAL/HARMLESS): ZERO EDITS, the suspect is NOT a bug and NOT a test artifact. MECHANICAL
> PROOF (6 legs): (1) the function (hexMapUtils.js:332-342) is a PURE CONJUNCTION of membership in
> one set R={city,settlement} → by idempotence of ∧, f(T,T) ⟺ T∈R — the same-type call IS the exact
> unary predicate the :34 guard needs, not an approximation; (2) ARM INVARIANT: roadStartPoiId is
> set non-null in exactly ONE production location (:40, reachable only behind the :34 guard; the
> only other setter, HexMap.jsx:1085 svg-background, passes null) + TYPE IMMUTABILITY (written once
> at creation from the POI_TYPES registry; no flow re-types a POI; the dangling-start case :46
> disarms without reading fromPoi.type) ⇒ at the connect branch fromPoi.type∈R always holds ⇒ the
> genuine two-type check ⟺ poi.type∈R ⟺ the unary call — EXTENSIONALLY EQUIVALENT in every
> reachable state; (3) the two-type shape is UNCOMPUTABLE at the arm branch (no counterpart exists
> yet) and at the dangling-start case — the unary guard is the only shape covering all three
> branches of the state machine; (4) per-type table: ZERO divergences across all 17 POI_TYPES ids +
> unknown/undefined (Set.has is total — no crash); disk + live-exploration corroboration agree;
> (5) no correct shape derivable inside the fence even as a refactor (a unary helper would need the
> fenced hexMapUtils.js edit; inlining duplicates the canonical set — the current call reuses the
> canonical authority verbatim); (6) the backlog's prior triage ("design smell, not a bug") is
> upgraded from assertion to proof — the pair-signature shape is a surface smell (two-arg API
> answering a unary question), the behavior is exactly correct. NOT a test artifact either: T13
> (hexMapUtils.test.js:361-371) pins the function's documented public two-type contract (genuine
> API test, untouched) + the hook lane (usePoiManagement.test.js:312-329) pins the per-click gate
> production actually implements. Repo-wide: :34 is the SOLE production call site (no second
> call-site odd-one-out exists). BASELINE (zero-edit): usePoiManagement 24 · hexMapUtils 97 — green;
> SCOPE FENCE honored: no utility edit, the handlePOIDrop mock trims half stays 📌-phase. Item
> #272 CONSUMED-by-verdict (the verify-first question is ANSWERED: intentional). NEXT: WGB
> consistency — keep-split + document WGB-as-exception (owner ruling, comment-only).
> **⚠ PP57 (fixpass⚠#57, 2026-12-15, SESSION 11): WGB consistency — DOCUMENTED, owner ruling
> executed (keep-split + document WGB-as-exception; COMMENT-ONLY, zero behavior change). SITES
> VERIFIED at current bytes before writing (no ghosts documented): WGB_FREE_CAST_SPELLS const
> spellPreparationService.js:485 · spellNameIn MHW-fold helper :493-496 · auth fold (FREE_CAST_CHECKS
> #9) :542-543 · SoF-cleanup face in consumeSpellResource :1228-1229 · isWarGodsBlessingSpell reader
> :1321-1324 · the three law anchors (mysticArcanum.test:158 · shadowArts.test:194-198 ·
> cla138-fey-reinforcements.test:162-164) verified present. COMMENT LANDED (2 hunks, +20/−0 —
> git-diff filter-proven comment-only): (1) the fold-site block header now carries the DESIGN LAW
> (free-cast authorization gates case-exact BY INTENTIONAL DESIGN + the three pinning-test cites) +
> the WGB EXCEPTION rationale (state-correction exploit — a drifted 'Spiritual Weapon' skipped the
> SoF cleanup so the player kept BOTH buffs; no disk-field dependency → bare-row invariant can't
> protect these names; owner ruling 2026-12-15 session-10 lineage cite) + the KEEP-SPLIT warning
> (Majesty 'Command' composite DESIGN-EXACT — folding would swap an honest refusal for a misleading
> phantom commit; phantasmal stamp face + 'Summon Beast' NOT-REACHABLE behind the case-exact auth
> gate — do not converge without an owner ruling); (2) a two-line cross-reference above the
> isWarGodsBlessingSpell reader. RAW counts: 10 spellPreparationService lanes / 95 tests — all
> pre-existing pins UNMODIFIED green; eslint clean. ADJACENT FACES REPORTED (stay per keep-split):
> Majesty 'Command' :547-548 · phantasmal applyPhantasmalStamp :1309 + the two latch-key scans
> :255/:267 · 'Summon Beast' :1214 · CONCENTRATION_RECAST_FREE_SPELLS strict-=== face :431-435 ·
> shadowArts/fey/arcanum gates all strict case-exact. Owner cluster item WGB DISCHARGED. NEXT:
> #33a die-economy bail (useCombatSuperiorityModal:96 — die spent on bail).
> **⚠ PP58 (fixpass⚠#58, 2026-12-15, SESSION 11): #33a die-economy bail — FIXED (shape (a): the
> damageFormula conjunct LEAVES the pre-resolve bail; the damage leg handles a missing formula in
> its EXISTING honest idiom). TRACE (mechanical): executeManeuver rolls (:81) → expendSuperiorityDie
> (:82 — the spend) → hook :147 handlePrecisionAttack → the :96 guard bailed POST-SPEND → the
> call-site fallback (:148) showed the executor's "Add X to the attack roll" popup AS IF APPLIED
> while nothing was applied (no cache rewrite, no ledger recalc, no damage) = die spent, zero
> delivery. The conjunct was OVER-BROAD: it gated the entire maneuver (including the still-miss
> face, which never touches the formula) on a field only the conditional damage sub-leg consumes —
> and rollPrecisionAttackDamage (:63-65) ALREADY self-guards (`if (!la?.damageFormula) return;`),
> with null proven a legitimate canonical state by the producer (attackPostProcessing.js:96
> LAST_ATTACK_CONTEXT_DEFAULTS stamps damageFormula: … || null). Shapes (b)/(c) rejected: the spend
> is architecturally inside executeManeuver (upstream of any hook reorder) and a refund would invent
> machinery for a state the damage leg already handles. EDIT: useCombatSuperiorityModal.js:96-101 —
> conjunct removed (guard now :101) + invariant comment; d20/targetAc legs BYTE-IDENTICAL; lastAttack
> read :95 + :108 spread-write untouched. EMPIRICAL RED: both new pins FAILED pre-fix on unmodified
> source (executor ran, die spend landed, ZERO lastAttackRoll writes / ledger / popup — the exact
> face; 2 failed | 10 passed). PINS: the 'lastAttack without damageFormula' row LEFT the PP39
> zero-write it.each (reason documented; the missing-d20/missing-targetAc rows kept byte-identical
> and green in BOTH runs — PP39 discipline preservation proof) · 2 ADDED strongest-form (hit face:
> missing formula → both cache rewrites land (bonus:9/total:17/hit:true) + ledger entry + prompt
> cleared + rollExpression/rollDamage NOT called; miss face: amended miss + popup land — formula
> never mattered). RAW counts: precision-attack 12 · confirm-basic 16 · reopen 7 · mn014 7 ·
> maneuvers 14 · superiorityGate 6 — green; eslint clean ×2; no-timers OK. COLLECTED (reported, NOT
> fixed — owner-packet candidates): (1) d20/targetAc post-spend bails are THEMSELVES die burns when
> a lastAttackRoll exists but lacks d20/AC (PP39-endorsed, out of scope — but the die-economy logic
> that cured the damageFormula face applies; unlike damageFormula an uncomputable roll has no
> deliverable effect to route downstream); (2) NULL-lastAttack spread edge — with the conjunct gone,
> a valid character lastAttackRoll with NO campaign lastAttack record (reachable only when
> storeCampaignLastAttack's combatSummary && targetName gate skipped the write) now proceeds and
> spreads {...null} into a partial {total,hit,isCrit} campaign record — the cache+ledger amendment
> is honest, the partial campaign record is a new-ish surface worth a look; (3) hit-with-missing-
> formula branch has no user-facing popup (pre-existing branch shape; log entry + updated caches are
> the only feedback — a popup would close the loop). NEXT: #33b dice ?? 0 fabrication
> (useAttackDamageResolution:228 — the rolls/bonus dice-face twin of the PP39 AC fabrication).
> **⚠ PP59 (fixpass⚠#59, 2026-12-15, SESSION 11): #33b dice ?? 0 fabrication — FIXED, honest shape
> (b) loud console.error + no conversion. LEGITIMACY CENSUS: the dice-missing face is
> UNREACHABLE from legitimate producer paths — buildPopupData (useLoggedDiceRollAttack.js:356-408)
> always stamps numeric rolls (rollD20) + numeric bonus (effectiveBonus arithmetic); popupHtml
> rides verbatim (attackRollRiders :38/:42); every hit===false-keeping rewrite spreads the original
> (AttackResultPopup :95); graze/potent-cantrip popups never reach the maneuver gate → the ?? 0/|| 0
> was dead-fallback fabrication code — deleted per the no-fallback doctrine (it converted an
> impossible state into a fake verdict + fake ledger arithmetic + a possible fake pipeline resume
> into damage). CONSEQUENCE MAP (5 faces): newHit verdict vs KNOWN AC · updatedPopup.hit +
> stash.ctx.hit + the resume gate (fake hit resumed into DAMAGE) · dieDesc "(0 + 0 + N = N)" ledger
> arithmetic · popup total/originalTotal/originalD20 zeros · isNatural20 (same-face honest). EDIT
> (useAttackDamageResolution.js): :228-229 fabrication DELETED; :230-251 refusal guard using the
> fix#167 in-file idiom (Number.isFinite — a legitimate bonus:0 passes; NO legal-zero regression)
> after the MN-014 flush (spent-die trail survives) + before the math; refusal = loud console.error
> (dice faces for diagnosis) + prompt close + honest return (standing hit, plain prose); NO
> setPopupHtml/addEntry-row/stash-rewrite/resume. Shapes (a)/(c) rejected: (a) needs a false
> "(AC unknown)" token when AC is known-but-dice-missing (copy redesign = the STOP trigger,
> unnecessary — census says unreachable); (c) NaN garbage in the ledger. EMPIRICAL RED: new refusal
> pins FAILED pre-fix (2 failed | 7 passed — "expected error to be called, Number of calls: 0");
> throwaway probe captured the exact pre-fix fabrication (known-AC-20 + die 21 → result.hit:true +
> "(0 + 0 + 21 = 21)" + resume called: 1 — the fake-hit-resume-into-damage face). HONEST PIN
> FLIPPED (mn014.test.js:224-251 — the PP39-era it.each pinned the "(0 + 0 + die = total)"
> fabrication arithmetic against barePopup): re-targeted to TRUE arithmetic on real dice
> (rolls:[8], bonus:2, no targetAc → the PP39 AC-unknown face on honest math) + NEW refusal pins
> it.each ×2 (known-AC fabricated-hit face + unknown-AC fabricated-arithmetic face — both fail
> pre-fix). PP39 FENCES byte-identical (git diff = the 2 fabricated lines + guard only): MN-014
> flush · precisionMissDieValue · precisionVerdictCopy · tri-state :254-260 · stash guard · resume
> gate · wasCrit SKIP+COLLECT honored. RAW counts: scoped 15 files/202 (mn014 7→9 · maneuvers 14 ·
> precision-attack 12 · soul-blades 6 · reactionBonusHandler idiom lane + 9 more — ALL green);
> eslint clean ×2 (complexity net-zero). Owner cluster item #33 COMPLETE (both halves landed; rest
> of collector bundle = skip+collect). COLLECTED (reported ×7 — same-class dice/number
> fabrications, NOT touched): CharSheet.handlers.js:111-112 (Boon of Combat Prowess) · :140-142
> (Stroke of Luck ×3) · :421-423 (extractTacticalMindRoll ×3) · :537 (handleSuperiorityManeuver
> half-fabricated NaN+0) · useCombatSuperiorityModal.js:83 (buildPrecisionRolls bonus face — d20
> PP39-gated, bonus not; honestly pinned precision-attack.test.js:212-221 — same flip obligation if
> dispatched) · :46 (superiorityDieValue || 0) · AttackResultPopup.jsx:97 (BI-defense log
> arithmetic); adjacent-distinct: precisionMissDieValue/applyRiderDieBonusToFormula re-roll chains
> (documented + pinned, not zero-fabrication); observation: CharActions.jsx:880 onResolveAttackDamage
> dead prop. NEXT: DATA block — expression-vocabulary gap (PP5, BLOCKING; ruling "fix data").
> **⚠ PP60 (fixpass⚠#60, 2026-12-15, SESSION 11): expression-vocabulary gap — FIXED ("fix data"
> ruling executed; the BLOCKING gap is cured: 5e DOB/IL buffs now land end-to-end). LABEL
> DISCREPANCY RESOLVED: the ruling's "Draconic Origin Breath" names no existing feature — PP5's own
> "DOB/IL" + the data prove DOB = Dark One's Blessing; the TWO rows the data actually carries were
> migrated (exhaustive cha_modifier grep: exactly two disk rows). MIGRATION: classes.json:12418 DOB
> "cha_modifier + warlock level" → "CHA modifier + warlock level" (verbatim 2024 mirror) ·
> feats.json:315 IL "level + cha_modifier" → "level + CHA modifier" (matches the row's own
> description text); both resolve fully through buildDiceTokenPairs (/CHA modifier/gi · /warlock
> level/gi · /\blevel\b/gi); expression strings ONLY — 1 line per file, all sibling fields
> byte-intact, JSON.parse valid ×2, ZERO code changes. DISCRETION 1 multiTargetAlly → RE-FILED with
> trace evidence: handleMultiTargetAllyTempHp (tempHpBuffHandler :128 → resolveInspiringLeaderTempHp
> :109-126) reads ONLY tempHpExpression (:119) + a hardcoded 2024 fallback (:123-125 level +
> max(chaMod,wisMod)) — it NEVER reads buffExpression; a data-only fold would mis-route the 5e IL row
> into a lane blind to its field and silently grant the 2024 formula (divergent for WIS>CHA,
> contradicting the row text) → owner code/data question (the once-per-rest latch semantics ride the
> decision). DISCRETION 2 inert trigger bytes → RE-FILED (kept + documented): zero readers
> re-confirmed (the kill-trigger is code-implemented in darkOnesBlessingService checkDarkOnesBlessing
> :124-147, gated on wasAlive/isNowUnconscious/finalDamage, never the disk field); the
> darkOnesBlessingService.js:26-28 production comment documents the bytes as part of the fix#221
> record (production source — not editable under the data ruling); keeping preserves authoring
> intent. BUILDER-PERSISTENCE CENSUS: CLEAN — public/campaigns is GITIGNORED (ripgrep skips it;
> shell grep authoritative): cha_modifier=0, "temp_hp_buff"=0, buffExpression key=0 across all
> campaign rows; the single substring hit is a debuffExpression/bardic_inspiration_die row (a
> different field, known house token) — no cold-disk migration needed. FULL VOCABULARY CENSUS (40
> JSON files / 264 expression-ish strings): pre 52 flags → post 50, zero cha_modifier; classified —
> 21 census artifacts (min_N clamp post-substitution · floor auto-prefix), 15 unit/range strings
> (pass-through metadata), 6 string markers with dedicated consumers (Zealous Presence/Encouraging
> Song/Speedy Recovery/Overwhelming Strike/Improved Circle Forms/Flurry local table), 4 descriptive
> metadata the code computes numerically (wardHpExpression ×2 misleading-shape · Searing Vengeance ·
> Instinctive Pounce), 7 INERT never-read data debts (song_of_rest_die ×4 — the builder reads
> extraHealing + classRules.song_of_rest_die instead · half_max_hp · bonusExpression speed ×2), and
> **7 LATENT GENUINE GAPS → FILED as a new ⚠ entry (report-only per the dispatch fence)**:
> Dampen Elements "resistance" (SILENT ZERO-REDUCTION FAIL-OPEN — damageReductionHandler:248) ·
> 2× "RAW damage" + Mage Slayer "weapon_attack" (SILENT NO-OP reaction damage —
> reactionDamageHandler:353-357) · Sculpt Spells "1 + spell_level" (inert + unknown token — the
> engine knows spell_slot_level) · Durable "2 * con_modifier" + Shield Master "shield_ac_bonus"
> (inert effects + unknown tokens). PINS: mirror fixture FLIPPED (applyDamage.darkOnesBlessing
> :250 → migrated bytes — mirror fidelity, lane computes arithmetically) · NEW end-to-end wiring
> lane tempHpBuffHandler.bareLaneDiskRows.test.js ×5 (imports the DISK rows directly — JSON-import
> precedent; census-pins one-5e-row-per-feature; resolves through the REAL evaluateAutoExpression;
> CHA+1/L5 fixture → exact description-text arithmetic DOB 6 / IL 6; proves the bare lane GRANTS —
> setTempHp + popup + not.toContain('Could not calculate')). EMPIRICAL RED pre-migration: 4 failed |
> 1 passed with the guard copy verbatim ("Could not calculate temp HP (cha_modifier + warlock
> level)." + the IL twin) — the BLOCKING defect proven at wiring-pin level; post: 5/5. RAW counts:
> bareLaneDiskRows 5 · darkOnesBlessing 26 · buffs family + automationExpressions 46 files/684 ·
> eslint clean ×2. FOLLOW-ONS (reported): (1) stale production comment darkOnesBlessingService.js:29-
> 32 ("residual gap — cha_modifier unevaluatable — owner call") now CURED by this migration but is
> production source → 📌 docs-sweep candidate; (2) OBSERVATION — DOB min-1 edge on the bare lane:
> the row's description says "(minimum of 1)"; the kill lane clamps (grantDarkOnesBlessing) but the
> bare-lane click path has no clamp (degenerate CHA hits the guard instead of granting 1) —
> pre-existing, unchanged, owner note. Owner cluster item PP5 DISCHARGED. NEXT: 5e Paladin
> channel-divinity data fix ("fix data" ruling; backlog :1976).
> **⚠ PP61 (fixpass⚠#61, 2026-12-15, SESSION 11): 5e Paladin channel-divinity — FIXED ("fix data"
> ruling executed; lever proven, NO STOP needed). CONSUMPTION MAP: (A) the ??-chain gates —
> resolveChannelDivinityCharges (healingPoolHandler:12, imported by inspiringSmite/radianceOfDawn/
> HealingPoolModal) + conditionHandler:115 local resolver + EIGHT inline ??-chain sites (saveAttack/
> spellCast/vowOfEnmity ×2/sacredWeapon/peerlessAthlete/holyNimbus/autoReroll/combatStance) +
> divineSpark Cleric-domain fallback — authored 0 WINS at operand 2 (fixpass#14 design), default-2
> survives only for TRUE absence. (B) display/seed lane — classRules.getPaladinFeatures (:129, || 0)
> → maxChannelDivinity → CharClassFeatures TrackedResourceInput + trackedResources row (exists only
> when maxCD>0) — the FLAG'd 0/0-at-L5+ inconsistency is fixed by the same data edit, zero code
> change. (C) the class_level_scaling sentinel is INERT (automationExpressions returns it verbatim;
> resource.js copies verbatim; resourcePoolHandler is the Wild-Shape modal reading neither; the only
> NUMERIC sentinel consumers are weapon-kind-mastery maxKinds — different feature type) → NO second
> mechanism, no dual-source, no conflict; the 2 subclass channel_divinity strings are resourceCost
> gate markers, not charge data. DERIVATION CONVERGED → AUTHORED `[0, 0, 1×18]` (L1-2 = 0: the
> triple-converged defect fix; L3-20 = 1): (a) the disk L3 feature text ("finish a short or long
> rest to use your Channel Divinity again") + grep-proven ZERO upgrade text at any of the 20 levels
> + recharge_short_rest "1_use"; (b) the 5e Cleric idiom teaches the AUTHORING PATTERN (0 before CD
> level; count = what the text says; CD key first in class_specific) — the Cleric 1/2/3 ladder is
> CLERIC-TEXT-DRIVEN ("twice between rests" @L6 / "three times" @L18, disk-verified) and does NOT
> transfer; (c) the 2024 precedent confirms CD-at-L3 + authored-0-before + per-ruleset counts (2024
> values must not bleed into the 5e row); (e) textbook (2014 PHB/SRD — the Data Authority standard):
> 5e Paladin CD = 1 use per short/long rest at ALL levels. EDIT: classes.json Paladin row
> class_levels[N].class_specific — channel_divinity_charges inserted FIRST (Cleric-idiom order):
> L1:0 · L2:0 · L3-20:1 ×18; +20 lines / −0; every other byte of the row intact (semantic deep-diff
> = exactly 20 added keys); Cleric + all 2024 rows untouched (verified); JSON.parse OK.
> BUILDER-PERSISTENCE CENSUS (shell grep — campaigns gitignored): ZERO channel_divinity hits in all
> of public/campaigns/** → no migration; ElderPaladin references the class BY NAME (charges derive
> at runtime via getClass); the only class_levels strings are Warlock-own rows (no CD content); no
> routes touched. PINS: 1 honest flip (classRules.test getPaladinFeatures FLAG pin maxCD 0→1 at L5,
> authored-ladder justification) + NEW 4-row ladder pin (L1:0/L2:0/L3:1/L20:1) + end-to-end block in
> healingPoolHandler.test consuming the REAL DISK ROW (resolver L1/L2→{0,0} · L3/L20→{1,1}; handle()
> L1 → popup refusal + full ability_use row + zero combat-scan reads; handle() L3 → modal pass
> resourceCost channel_divinity, no log). Insurance UNMODIFIED + green: fixpass#14 authored-0 pins ×6
> lanes + classRules2024 ladders + extraAttacks + HealingPoolModal CD lane. RAW counts: 9 files/372
> (classRules 75 · classRules2024 142 · extraAttacks 39 · conditionHandler 26 · inspiringSmite 12 ·
> healingPoolHandler 35 · saveAttackHandle 20 · spellCastResourceCost 13 · HealingPoolModal-CD 10);
> eslint clean ×2. FOLLOW-ONS (reported): (1) the working-tree Warlock buffExpression change seen at
> ~:12415 IS PP60's landed migration (the dispatch correctly left it untouched — not its lane); (2)
> ElderPaladin.json subclass name "Oath of Vengeance" vs disk "Vengeance" — campaign-data name-match
> mismatch, unrelated, left as-is; (3) the default-2 fallback REMAINS by design (fixpass#14; TRUE
> absence). Owner cluster item 5e-Paladin DISCHARGED. **5 FIXES LANDED SINCE SWEEP #62 (#57-#61) →
> SWEEP #63 RUNNING NOW, gating the next dispatch (#177(a) Forest Gnome array-row migration).**
> **SWEEP #63 GREEN 2026-12-15 after fixpass⚠#57–#61 (lint 0 warnings; 3919 files / 36,434 tests /
> 0 failures; 158.07s). Delta +18 tests / +1 file EXACT vs #62 (36,416/3918): #57 +0 (comment-only)
> · #58 +1 (precision-attack 11→12) · #59 +2 (mn014 7→9) · #60 +5 + file (new bareLaneDiskRows lane;
> darkOnesBlessing flip count-neutral) · #61 +10 (classRules ladder pins + healingPoolHandler e2e
> block). Next sweep due after ~5 more landings. Dispatching #177(a) Forest Gnome array-row
> migration (owner ruling (i): migrate-to-string + the no-legacy joins/fixture cleanup it enables).**
> **⚠ PP62 (fixpass⚠#62, 2026-12-15, SESSION 11): #177(a) Forest Gnome array-row — MIGRATED +
> NO-LEGACY FOLLOW-THROUGH LANDED (owner ruling (i) executed: migrate-to-string + the joins/fixture
> cleanup it enables). FRESH CENSUS: the array row confirmed at races.json:665-667 (the ONLY
> array-form description in 5e races — structural JSON walk; 2024 races ZERO); BOTH joins confirmed
> (resistancesValidation.js:25/:53); the Tiefling fixture (:39) + both stale comments confirmed.
> FIVE-READER BEHAVIOR MAP — ALL CLEAN: proficiencyUtils (:134-139, proficiency_choices only) ·
> rules-proficiencies (:153-158, proficiencies only) · raceBuffService (:150-152 passthrough; the
> string-method readers run on BASE traits only — 0 arrays on disk) · race-rules/5e.js (name-based
> categorization, verbatim carry) · getPreSelectedSpells (:142 — SPECIAL ATTENTION, verdict:
> behavior UNCHANGED, no edit needed — its :153 join is the same array-tolerant shape, single-element
> join(' ') is BYTE-IDENTITY (empirically proven), and Minor Illusion ALREADY SURFACED as a
> pre-selected cantrip pre-migration (the cantrip regex matched the joined text; PRE and POST both
> yield ["Minor Illusion"] — rules-faithful, pinned in its real-disk-reading lane, nothing to flip).
> BUILDER-PERSISTENCE CENSUS: ZERO copied Forest Gnome/Natural Illusionist rows across all campaign
> disk → no migration demanded, none performed. MIGRATION: the row's description → the element
> verbatim (single-element join identity byte-proven); JSON.parse valid; post-edit walk 0 array-form
> descriptions remain; minimal diff (one hunk 4→1 lines; siblings + indentation + all other races
> byte-intact). NO-LEGACY REMOVALS (same change): both joins collapsed to `trait.description || ''`
> (null-guard STAYS; only the array-tolerance branch deleted — the :68 matchAll throw face is gone
> with the data). PINS: Tiefling fixture FLIPPED to string (updated WITH the migration — not kept as
> a regression-protector) · 2 stale comments truthed (test:31; Limits:16-19 rewritten — the
> "disk never stores arrays" claim is TRUE again, census-verified) · NEW deletion-chain pin
> (disk-verbatim post-migration Gnome data through getResistanceLimits → extract5eRaceResistances
> exercising BOTH former join sites — a throw would reject and fail) · Immunities-lane :133 pin
> NOT flipped (it pins the :181 class-feature join — FENCED, survives). FENCES: :181 untouched (grep
> Array.isArray = exactly ONE hit, :181) · Dragonborn branch byte-intact (fixpass#57 family) · 2024
> races zero diff. RAW counts: 7 files/149 (resistancesValidation 12 · Limits 24 (+1 new) ·
> Immunities 16 · Info 8 · useWizardResistances 7 · quickBuildService 51 · getPreSelectedSpells 31)
> — green; eslint clean ×3. FOLLOW-ONS (reported, not touched): (1) :181 class-feature array join +
> its Immunities pin — dead-on-disk tolerance (0/857 class arrays), needs its own filing/ruling; (2)
> getPreSelectedSpells :119/:126/:153 array joins — sibling dead-tolerance family, dead-on-disk
> post-migration, candidate for a future no-legacy sweep filing; (3) campaign computedStats
> equipment/spell array descriptions (CelestialWarlock/HexWarlock ×350 rows) — faithful canonical-shape
> copies of equipment.json (146 array rows) + spells.json (341), a DIFFERENT data family outside this
> ruling's race-data scope — flagged for the owner in case the equipment/spell shape is revisited.
> Owner adjudication item #177(a) DISCHARGED. DATA block: 3 of 4 done (PP5 ✓ · Paladin ✓ · Gnome ✓;
> item-7 benefit-1 next). NEXT: the two newly-flushed 🔴 items (routing check in progress — bugs.md
> :312/:314, stop-session flush run2#3544/#3556).**
> **🔴 PP63 (fixpass#295, 2026-12-15, SESSION 11): tempHpBuffHandler NaN grant — FIXED, AND BROADER
> THAN FILED (4 guard sites). ROUTING CORRECTION: the stop-session flush carried THREE open 🔴 items,
> not two (bugs.md :312 tempHp NaN · :313 giantAncestryOptions SoE text — DATA AUTHORITY facet · :314
> bastionOfLaw fabricated currency); the backlog :3712 "confirmed pair" stub covers :312+:313 only —
> bastion flushed separately. The "Report-only" markers are filing-time classifications (the :301→:302
> FIXED pattern proves the fix pass dispatches them); all three are dispatchable. fixpass#295 (:312):
> per-site census — :71 (FILED: NaN passes both arms → setTempHp(NaN) + "Gained NaN temporary hit
> points" popup) FIXED · :157 (identical two-arm shape, warm-file continuation: the reachable NaN is
> the file-local modifier arithmetic on a non-numeric ability score — evaluator NaN is absorbed by
> :121's fallback, disclosed) FIXED · :399 handleVitalityOfTheTree + :575 handleBolsteringTreats
> (census discoveries — :575 wrote NaN to the REAL tempHp store key via the treat-consumption path)
> FIXED · :121 ABSORBS NaN (falls to the safe computed fallback — untouched, report-only) · :335
> reference idiom untouched · :345/:567-589 report-only (propagation face caught downstream;
> craftCount non-finite would need invented semantics — no-fallback). REACHABILITY HONESTY: live
> evaluator NaN is UNREACHABLE at current bytes (automationExpressions :277-285 isNaN-gates → string
> fallthrough → the PP60 "Could not calculate" guard); INFINITY IS LIVE-REACHABLE TODAY (the gate
> passes ±Infinity → setTempHp(Infinity) wrote Infinity to the store) — the fix closes both faces and
> the pins pin both. DEVIATION DISCLOSED: the literal 3-arm idiom tripped the zero-warning complexity
> ratchet (16>15, empty baseline file — editing it is forbidden); `Number.isFinite(x)` STRICTLY
> SUBSUMES `typeof x === 'number'` → the decision-neutral arm substitution keeps the same decision
> count at every input (behaviorally identical — the full pin matrix proves it); all four sites share
> ONE shape; :335 stays 3-arm. NaN/Infinity hit each guard's EXISTING refusal path (no new copy, no
> machinery, no fallbacks, no timers). EMPIRICAL RED ×4 (filed copy verbatim: "Gained NaN temporary
> hit points from Second Wind." — constructed only AFTER setTempHp(NaN) ran). PINS: 4 lanes extended
> (handle 7→9 · bolsteringTreats 19→21 incl. the REAL-NaN-store-write face · multiTargetAlly 23→24
> corrupt-score source pin · vitalityOfTheTree 27→29); legal-face insurance UNMODIFIED (grantTempHpOnRage
> 12 · bareLaneDiskRows 5 · mantleOfInspiration 17); family 7 files/117 green; eslint clean ×5 after
> the complexity-ratchet resolution. Sibling-list correction: the basic-effects/psychic-whispers lane
> names in the dispatch belong to the buffHandler family, not tempHpBuffHandler (subagent verified +
> ran the actual 7 lanes). COLLECTED → FILED: celestialResilienceHandler.js:28/:55 — the identical
> two-arm temp-HP guard shape (selfTempHp/allyTempHp), same defect class, different file → Cat-2
> NaN-GATE family member (new ⚠ entry filed). NEXT: fixpass#296 — the :313 SoE text alignment
> (DATA AUTHORITY direction pre-determined by the standing law: JSON canonical, JS copy stale).**
> **🔴 PP64 (fixpass#296, 2026-12-15, SESSION 11): giantAncestryOptions Stone's Endurance stale copy
> — FIXED (code-side alignment per the STANDING Data-Authority law — "When code and JSON disagree:
> JSON wins, code follows"; the filing itself invokes it; NO data edit — the disk was already
> canonical). CENSUS: all five cites verbatim-confirmed (options :40-41 1d10 ×2 stale · disk
> 2024/races.json:613 1d12 · both roll handlers hardcode rollExpression('1d12') — dispatch:152 +
> traits:199); 2024-SCOPED ONLY (exactly ONE SoE row on either disk — 2024 Goliath→Stone Giant; 5e
> zero SoE rows + zero giant_ancestry automation rows → no ruleset conflict); the Fire's Burn 1d10
> faces (options :14/:16 + traits :56 default) are CANONICAL (match 2024/races.json:543) —
> untouched. EDIT = the two string values 1d10→1d12 (same sentence idiom; no field removals, no
> reformatting). PINS: ZERO flips needed — grep 'reduce it by' across src/ = ONE match (the module
> itself; no test/UI lane ever pinned the description text); selection lane pins routing + truthy
> icon/description only; SoE fixtures local-1d12 already (and stonesEndurance.test.js:64 documents
> the dead field). SECONDARY FACET: the dead authored `reductionExpression` field (never read — both
> lanes hardcode the roll; the generic readers are gated on disk-fed type) was ALIGNED-NOT-REMOVED
> (correct-if-ever-read; removal = separate decision). RAW counts: giantAncestry family 11 files/94
> — green; eslint clean. FOLLOW-ON → FILED as a ⚠ entry (trace-at-dispatch): `giantAncestryModal`
> has NO renderer consumer — useCharActionsAutomation.js:400 registers it + entry points :19/:74
> return the modalName, but no component consumes the state key (every sibling modal key IS rendered
> — CharActionModals.SecondaryModals.jsx / CharSpecialActionsModals.jsx; the MN-016 rallyChoice
> precedent family) → the option-selection modal may be silently dropped and the corrected SoE copy
> currently has NO live UI render lane; if confirmed dead, 🔴-class escalation candidate. Backlog
> :3712 "confirmed pair" stub COMPLETE (both halves FIXED: #295 🔴 PP63 + #296 🔴 PP64). Owner
> adjudication item run2#3547 DISCHARGED. NEXT: fixpass#297 — bastionOfLawHandler :81/:96
> fabricated currency (:314, run2#3556).**
> **SWEEP #64 GREEN 2026-12-15 after fixpass⚠#62 + #295–#297 (lint 0 warnings; 3919 files / 36,443
> tests / 0 failures; 182.15s). Delta +9 EXACT vs #63 (36,434): #62 +1 (Limits deletion-chain pin) ·
> #295 +7 (handle +2 · bolsteringTreats +2 · multiTargetAlly +1 · vitalityOfTheTree +2) · #296 +0
> (zero-flip text alignment) · #297 +1 (bastionOfLaw honest-0 refusal). The stop-session 🔴 flush is
> COMPLETE (3/3). Next sweep due after ~5 more landings. Dispatching fixpass#298 — item-7 benefit-1,
> the Healer kit-stabilize lane (DATA block's last; owner ruling "i new disk row").**
> **🔴 PP66 (fixpass#298, 2026-12-15, SESSION 11): item-7 benefit-1 — kit-stabilize lane BUILT
> (disk row + handler + registry + tests, all green); PRESS SURFACE STOP-REPORTED → OWNER RULING
> PENDING. The DATA block's last item. Ruling executed verbatim ("i new disk row" = option (i): build
> a kit-stabilize automation lane). CENSUS re-verified: every #109 finding CONFIRMED at current bytes
> (zero stabilize automation rows; no 'mark stable' control; kit faces; tend lane intact). STABILIZE
> SEMANTICS: the lane mirrors spareTheDyingHandler VERBATIM — isSpareTheDyingTarget re-validation +
> deathSaves [true×3] stamp = the app's canonical Stable model (deathSaveRules.isStable; the
> DeathSavingThrows badge proves representability — NO new death-track machinery) + deathFailures
> preserved + the bucket-choke heal NEVER crosses the death→life seam (the stamp survives the +1 HP;
> the CLA-092 WAKE crossing deliberately NOT ridden). SURFACING STOP-REPORTED (leg-3 trace, live
> pipeline probe): a second 5e-feat automation row produces a second featFeature named 'Healer'
> (computeFeatBuffs hardcodes feat.name) → the display lane DEDUPES it; the collector skips the row
> (no DISPATCH builder); the collision-free surfaces need OFF-ALLOWLIST files. OWNER OPTIONS: (a) an
> automationInfoBuilder entry → specialActions lane (precedent: Replenishing Meal/bonus_healing) ·
> (b) a featBuffService display-name tweak (wider blast radius) · (c) GM-advisory (superseded by
> ruling (i)). Until adjudicated: built + registered + handler-tested; the disk row is inert in the
> display lane (tend keeps its slot — proven by the coexistence pin). DISK ROW: Healer automation →
> array [tend BYTE-IDENTICAL, {type:'kit_stabilize', healExpression:'1', requiresHealersKit:true,
> action:'action', casting_time:'1 action'}] — idiom-faithful (house heal field; 2024 Battle Medic
> field-name mirror; no range — text states none; no uses/recharge — kit economy unmodeled per #108,
> amount ruled 1). Builder-persistence census CLEAN (feats referenced by NAME; zero embedded
> automation; no migration). BUILD: NEW kitStabilizeHandler.js (class-cleric-paladin family
> placement per dispatch) + registry entry beside spare_the_dying + ALLOWLIST DEVIATION (reported,
> reversible, behavior-neutral): one-word `export` on hasHealersKit — the dispatch's OWN reuse
> instruction required it; revert = deleting one keyword + its comment. Flow: kit gate (loud W13=A
> refusal) → target resolution (self-default fails the 0-HP predicate loudly) → predicate
> re-validation → REAL-resolver heal amount (loud refusal BEFORE the stamp) → STD-verbatim stamp →
> heal-law gate (healTargetIsDead — the 0-HP-monster rider refuses loudly at the EXISTING seam; the
> #109-f3 asymmetry reported, not built over) → applyHealingDirectly + logHealingToSSE + ability_use
> row + popup. TESTS ×16 (handler lane ×11: exact stamp census + zero direct-HP writes + exact heal
> args + SSE/act/popup + 7 loud refusal faces + monster asymmetry + no_healing-blocked honesty;
> diskRows lane ×5: disk census + real resolver + real computeFeatBuffs array expansion + real
> registry end-to-end + TEND-COEXISTENCE pin). INSURANCE unmodified+green: tend/healing family
> 263/263 · registry/collector/STD twins 451/451 · featBuffService family 982/982 · resolver 85/85 ·
> combined 446/446; eslint clean ×5; no-timers OK. CONSTITUTION: no latch (benefit-2-only), no
> kit-use tracking, no monster death machinery, ZERO new te keys (registry-first checked). FOLLOW-ONS
> (reported): (1) press-surface ruling (owner a/b/c); (2) hasHealersKit deviation review (owner);
> (3) STD monster-face stamp/predicate mismatch (pre-existing, mirrored verbatim); (4) tend-lane
> monster-heal face observation (pre-existing); (5) handler placement taxonomy note
> (class-cleric-paladin vs feats/ — instruction was explicit). The bugs.md item-7 entry STAYS OPEN
> (surface pending) per the standing cleanup law. **1 landing since SWEEP #64 (#298); sweep #65 due
> after ~4 more landings. NEXT: held ×4 (#22 warMagic dynamic-heal → #7 Face-A refuse-cleanly → #25
> spell-name normalization → #44 ChoiceListModal census), then the position-7 systematic ⚠ sweep.**
> **🔴 PP65 (fixpass#297, 2026-12-15, SESSION 11): bastionOfLawHandler fabricated Sorcery Points —
> FIXED; the stop-session 🔴 flush is now COMPLETE (3/3: #295 PP63 · #296 PP64 · #297 PP65). THE
> FIX: one line — :81 `Number(spPool) || spMax` → `spPool != null ? Number(spPool) : spMax` — the
> EXACT idiom already landed at revelationInFleshHandler.js:80 for the identical shape (corroboration,
> not invention). WRITERS CENSUS: all six sorceryPoints writers clamp ≥0 (useMetamagic spend ·
> ShortRest restore · FontOfMagic conversion · spellPreparation psionic payment ·
> revelationInFlesh · trackedResources seed) → a stored 0 IS the legitimate spent-all state
> (spellPreparationService.resource-flow.test.js ALREADY pins "stored 0 is HONORED, not fallback");
> garbage is UNREACHABLE (no writer can store a non-finite — no invented guard, per no-fallback);
> unset = null (getRuntimeValue contract) → the `!= null` fall-through to spMax PRESERVES the
> existing first-press default (pinned :241). SIBLING VERDICTS: :81 was the file's ONLY sorceryPoints
> read; the other `||` shapes census'd + cleared (:76 `Number(spAmount) || 1` — same result via
> Math.max(minSP); :206/:207 `|| 0` — stored-0 and fallback identical; :172 `|| []`; :195
> `numDice || 1`). EMPIRICAL RED: stored 0 + spMax 5 → pre-fix the affordability PASSED and the
> handler returned the SUCCESS popup ("Ward has 1d8 dice…") — the deduction fabricated 5−1=4 from
> nothing. PIN: +1 honest refusal face ("Need 1, have 0" copy + setRuntimeValue never called);
> existing unset→max + finite-positive + exact-deduction pins kept; :69 debug fence UNTOUCHED (diff =
> the :81 hunk only). RAW counts: bastionOfLawHandler 23 · insurance batch 5 files/87 (Modal 21 ·
> SpendModal 14 · revelationInFlesh 14 · resource-flow 18 · useMetamagic 20) — green; eslint clean ×2.
> FOLLOW-ONS → FILED ⚠ entry: BastionOfLawModal.jsx:19 carries the IDENTICAL falsy guard (the UI-side
> spendable bound — the modal lets a spent-all-SP character pick SP the now-honest handler refuses;
> + hardcoded spMax=10 :18 + second debug console :28 📌-family) — the cross-file twin left alone per
> one-bug-per-dispatch. Also reported: handler :134 `baseHp || playerStats.hitPoints || 0` (different
> root — HP-lane rules question; stored 0 reachable via hpMaxReduceService); garbage-hardening
> NOT recommended (unreachable). **4 LANDINGS SINCE SWEEP #63 (#62 · #295 · #296 · #297) → SWEEP #64
> RUNNING NOW, gating the next dispatch (item-7 benefit-1, the DATA block's last).**
> FOLLOW-ONS (reported, untouched): (1) coverage observation — the pre-pin octet damage-lane fixtures
> satisfied isDamageLane solely via the totalDamage>0 leg (result-side damageTypes never read by the
> gate); (2) SAME-CLASS CANDIDATE mistyEscapeHandler.js:16 — the same `!attackResult.totalDamage`
> conjunct shape but NO upstream OR-semantics gate (no internal contradiction); whether a 0-damage
> immunity hit "takes damage" for Misty Escape RAW is a RULES ADJUDICATION, not a code defect →
> owner-routed; (3) 📌 stale comment defaultPath.test.js:21-22 (cites a no-longer-existing :94
> no-targetName guard — pre-existing, out of scope). NEXT: position 6 — reactionBonusHandler
> ||-on-numeric-AC (backlog :1105, fixpass⚠#39 follow-on).
> **⚠ PP38 (fixpass#38, 2026-12-15):** double-Escape lane stacking (fixpass#26 part 1) —
> **VERDICT (a) FIXED — probe-CONFIRMED, component-side fix mirroring the AvatarModal precedent;
> the hook untouched (part-2 owner gate intact).** Probe: the stack is real and reachable —
> AiInstructionModal mounts beneath the planner editors' hook hosts (AiRefineButton →
> useCtModalDismiss → useModalDismiss; AiDressButton standalone), the refine dialog's open state
> is INTERNAL to AiRefineButton:39 (no host array can include it → the window rescue at
> useModalDismiss:70-80 stays live beneath the AI shell), and the textareas are
> `disabled={busy}` → focus sheds to BODY mid-request. Measured pre-fix: ONE
> body-targeted Escape → AI onClose ×1 AND host onCancel ×1 (stray-closed the editor beneath;
> discarded an in-flight refine+draft when busy). The existing stacked-escape test did NOT cover
> the face (its hostKeyDown stand-in was a React SUBTREE lane — unreachable by a body-targeted
> Escape; the real rescue is window-level). Fix: the document lane `stopPropagation()`s on Escape
> AT DOCUMENT (before the busy gate) — topmost dialog owns Escape for its whole mounted life;
> busy keeps the lane inert but OWNED (the host must not answer Escape for a non-dismissible
> dialog). AvatarModal's event-presence guard didn't transfer verbatim (two different components'
> callbacks vs one handler) — the component asserts its own already-declared stacked-precedence
> law instead. Blast radius audited (document-level stopPropagation blocks only window-level
> lanes: useHeldKeys movement/keyup unaffected; HelpDrawer/useWizardEscape/context menus are
> surfaces beneath/outside an aria-modal dialog = correct precedence). Tests: stacked-escape 4→6
> (+2 live-ancestor pins; probe red→green, mutation-proved by construction); mounter/sibling sweep
> 9 files/71 green; eslint 0. OWNER-PACKET STRENGTHENING: part (2) CONFIRMED + strengthened (the
> hook rescue cannot know about ANY co-mounted lane — probe-proved in a cross-modal stray-close
> shape; the durable same-modal fix remains the hook-side event-passing ruling; the stacked-
> consumer workaround law: "a stacked dialog with its own document Escape lane must stop-at-
> document" — AiInstructionModal is the first pinned instance) · adjacent host-input face
> (Escape aimed at a host input while the dialog is open still reaches the host subtree lane —
> contrived; autoFocus keeps focus in the dialog; packet-only) · CLASS-SCAN CORRECTION
> (fixpass#26's "AvatarModal was the ONLY document-lane consumer" scan missed AiInstructionModal
> as the second member — a STACKED consumer). Item stamped CONSUMED inline.
> **⚠ PP1 (fixpass#1, 2026-12-15):** backlog :40 unlogged-refusal family ×6 — **FIXED (all six
> reproduced; 9 refusal faces)**: celestialRevelation level+uses gates (gates now shared
> celestialRevelationGates()), naturesVeil uses, largeForm LR-latch (level-5 gate :11-22 NOT named
> by the item — untouched, reported), healing handleUsesHealing (drifted :854-861), combatStance ×3
> faces (:281 CD precedent untouched), zealous usedUpPopup both legs. Idiom: logFeatureRefusal
> fire-and-forget BEFORE every decrement (popup copy byte-identical, zero control-flow change);
> reason tokens: no_uses_remaining (fleet-exact) · insufficient_level · long_rest_latched ·
> no_rage_uses · not_raging (fleet-exact, branchesOfTheTree) · no_uses_remaining_no_rage_points
> (compound, illusorySelf precedent). 13 files; 7 test files flipped IN PLACE (no adds/deletes,
> counts unchanged); scoped 7 files/107 tests + ripple 85 files/1044 tests green; eslint 0 on all.
> FOLLOW-ONS (reported, untouched): more popup-only faces exist — buffHandler:152-162 Draconic
> Flight requiredLevel gate (pinned buffHandler.draconic-flight.test.js:220) ·
> twinklingConstellationHandler:54-64 level gate (in-file divergence :68-72 logs) ·
> largeFormHandler:11-22 level-5 gate · zealousPresenceHandler:55-57 already-active ·
> healingHandler gateHitDiceCost/gateBloodied/selfHealingHpRefusal :535-607 (honestly pinned
> refusalLog:null) — family residue; a follow-on ⚠ Cat-1 dispatch decision, not this item's scope.
> NaN-GATE drift note for the :872 dispatch: zealous currentRage read ~:48-52, combatStance
> consumeRagePointResource read ~:300-304 (post-#1 log insertions) — anchor on symbols.
> **⚠ PP2 (fixpass#2, 2026-12-15):** backlog :41 unlogged-refusal companions ×3 — **FIXED (all
> three reproduced)**: buffHandler handleBonusActionDash Adrenaline Rush (was ~:687) +
> confirmPsychicWhispers Psionic Energy (was ~:972) + buffAllyHandler:13-24 tracked-uses. Idiom:
> one fire-and-forget logFeatureRefusal BEFORE the unchanged popup (zero control-flow/payment
> change, copy byte-identical). Tokens: no_uses_remaining ×2 (recharge copy mirrors each popup) +
> no_psionic_energy (fleet-exact, guardedMindHandler:79 — shared pool not per-feature counter).
> Pins flipped in place: basic-effects:145 + psychic-whispers:209 not-called → exactly-one-call +
> full row census; buffAllyHandler.test.js had NO pin → census added on the existing it.each (3
> cases). 5 files; 37/37 scoped + 59/59 buffHandler sibling ripple green; eslint 0. saveAttackHandler
> untouched per the item's cross-reference-only note. FOLLOW-ONS (reported, untouched): more
> exhaustion popups with no refusal row — autoRerollHandler.js:409 handlePsionicEnergyDie gate (file
> has 4 logFeatureRefusal calls, none covering this branch) · psionicStrikeHandler.js:146
> gatePsionicStrikeUse · psychicTeleportationHandler.js:22 · protectiveFieldHandler.js:30 — family
> residue alongside the PP1 follow-on list; one follow-on ⚠ Cat-1 dispatch decision pending.
> **⚠ PP3 (fixpass#3, 2026-12-15):** backlog .bonus-misread CLASS candidates — TRIAGE COMPLETE
> (the filing's CAVEAT vindicated: most candidates were correct reads). FIXED ×2: dominateHandler.js
> :83/:142 — saveResult is an AWAITED lane result (modal dispatch or createAutoResolvedSave detail,
> both carry saveBonus, NEVER bare bonus) so `?? 0` always rendered "+ 0" → now
> `saveResult.saveBonus ?? saveResult.bonus ?? 0` mirroring the landed fixpass#2 idiom. Verified
> CORRECT-AS-IS ×7 with producer evidence (savePrompt.js:382 + handleNpcSaveDamage.js
> :212/:316/:420/:484/:555/:578 + useLoggedDiceRollSaves.js:366 — producers are rollSaveForCreature
> /local bonus-keyed builders; savePrompt re-keys bonus→saveBonus producer-side, pinned by
> savePrompt.auto-resolved-save.test.js). handlePlainDamage:272 ALREADY-FIXED (fixpass#2,
> 1d6b4679d); applyDamage:1320/:1345 tolerant confirmed. deathStrikeSaveBonus 🗑 half CONSUMED
> (PP45/#158 + PP177/#289). Mask retired: dominateHandler.beast/person/monster fixtures flipped to
> LIVE producer shape (saveBonus:5/2), pins → real numbers; bare-{success:true} ??0-default leg KEPT;
> 30/30 green + eslint 0, zero deletes. FOLLOW-ONS (reported): aoeService.js:83 verified CORRECT;
> different-class observation — useLoggedDiceRollSaves.js:335-366 bane/bless/attacker folds adjust
> total but not bonus (dispatched saveBonus = base, never undefined) — file at its own turn.
> **⚠ PP4 (fixpass#4, 2026-12-15):** backlog seededCampaign PUT shape (fixpass#52 discovery) —
> **FIXED (verdict (a): reachable, body-side)**. Trace: buildOutdoorMapData stamps hexCols on every
> outdoor create (hexColsForSquare square law; starter gridSize 12 → 10); STARTER_PRESET.seed issues
> the hex whole-doc PUT on EVERY starter create (unconditional — it is the only lane landing rivers +
> the settlement-hex party marker); ERASURE_GUARD_FIELDS.outdoor includes hexCols → stored-doc hit →
> 400 → saveMapData throws → starter seeding dies half-way (and regenerateAdventure can't run after).
> Root cause: d271f4cd3 (2026-12-08) added hexCols to the guard set AND touched the starter lane but
> never added it to the PUT body; the erasure-guard fixture stored no hexCols so the guard test never
> fired. Body wrong, guard right (whole-doc REPLACE would flatten a stored column count otherwise).
> FIX: seededCampaign.js +6 lines — PUT body now carries hexCols: hexColsForSquare(hexGridSize) (same
> shared function the server uses; terrain-bounds guard passes post-fix). Tests 4→5: fixture mirrors
> real buildOutdoorMapData stamps (old body would now fail the pre-existing guard test), NEW
> guard-names-hexCols regression pin, exact body-shape pin (hexCols literally 10). 40/40 scoped
> green, eslint 0, zero campaign ops. FOLLOW-ON (reported, owner options → ruling package): miPerHex
> flattening, same body/guard family different class — create stamps miPerHex:6, PUT omits it, it is
> NOT in the guard set → PUT 200s but REPLACE flattens the stored scale stamp (legend reads miPerHex);
> options: add to body and/or to ERASURE_GUARD_FIELDS.outdoor. Census: every other saveMapData call
> site is a whole-doc echo carrying hexCols — the seed lane was the only hand-built outdoor body.
> **⚠ PP5 (fixpass#5, 2026-12-15):** backlog tempHpBuffHandler wiring gap (fixpass#60) — **FIXED
> (verdict (a): field read aligned to disk shape)** + BLOCKING follow-on. Census: type:"temp_hp_buff"
> = exactly 6 rows repo-wide; EVERY row reaching the bare fallback is 5e carrying `buffExpression`
> (Dark One's Blessing classes.json:12412 + Inspiring Leader feats.json:306); every
> `tempHpExpression` row is consumed by a dedicated special-route gate BEFORE the fallback (2024
> Bolstering Treats/Performance, Vitality of the Tree, Mantle of Inspiration + dedicated-type rows
> heroism/power_word/celestial_resilience/create_thrall) — zero within-lane divergence. Fix: bare
> fallback reads `auto.buffExpression` (no dual-read ??-chain — no-fallback); git log -S proof: the
> 5e row carried buffExpression since origin and the handler never read it (lane was built around
> the 2024 rows). Tests 11→13 (dead-end describe flipped + NEW no-dual-read doctrine pin + NEW
> exact-disk-expression wiring pin); 124/124 across 6 files; eslint 0; fixpass#7 exemplar lane +
> sibling lanes untouched (diff-verified). darkOnesBlessingService comment flipped minimally.
> FOLLOW-ONS → ruling package: (1) **BLOCKING expression-vocabulary gap** — evaluateAutoExpression/
> buildDiceTokenPairs knows "CHA modifier" (space) not "cha_modifier" (underscore) → 5e DOB/IL clicks
> now reach the "Could not calculate" guard (better diagnostic, still no buff end-to-end); options:
> add underscore tokens (code) vs migrate the 2 5e rows to house vocabulary (data — Data Authority;
> 2024 vocab is the house norm, the 5e rows are the outliers). (2) 5e Inspiring Leader lacks the
> multiTargetAlly marker its 2024 successor has (would self-buff the clicker only) — data/code
> question. (3) inert trigger bytes "reduce_creature_to_0_hp" re-confirmed zero readers — cosmetic
> data debt.
> **⚠ PP6 (fixpass#6, 2026-12-15):** backlog ArcaneWardRestoreModal dead-UI lane (fixpass#55) —
> **FALSE-POSITIVE CLOSED, ZERO EDITS (verdict (c): NEVER-BROKEN)**. The level radios' selection is
> owned by the wrapping `<label>` onClick at :54 (`availableSlots[lvl] > 0 && setSelectedLevel(lvl)`
> — clicks bubble from the radio/spans); the no-op `onChange={() => {}}` at :60 is the standard
> controlled-input device. The Preview block is reachable AND pinned: the co-located
> ArcaneWardRestoreModal.test.jsx pins the exact claimed-dead flow in strongest form (level-select
> + exhausted-level blocking :105; it.each restore-flow :132 with exact setRuntimeBatch + onConfirm
> payloads) — 12/12 green. Git history: the file was BORN WIRED (fd32ff57a 2026-06-21 "Arcane Ward";
> 15eb96d46 only removed overlay-click dismissal). Import surface: react + useRuntimeState + CSS
> only — no arcaneWardHandler imports (consistent with the PP8/#122 decoupling). Sibling idiom
> census: FiendishLegacy/PrimalCompanionSummon/WildCompanion/SaveAttackHeal use input-level onChange
> — both idioms valid, no single canonical. FOLLOW-ON (reported, no action): a11y polish note —
> keyboard arrow-key radio navigation fires change (not always click) so controlled state may not
> update; Space works; zero functional impact on the mouse flow. LogConditionEntry stray-0 note
> stands (theoretical, owner-conditional).
> **⚠ PP7 (fixpass#7, 2026-12-15):** backlog map-lane players-shape hardening (fixpass#49) —
> **BOTH PARTS LANDED (fix #6 this phase)**. PART 1 FIXED: create-via-PUT `{players: null}` gap
> reproduced then closed — `createPlayersShapeError` exported pure helper + `refuseCreatePlayersShape`
> wrapper, one call site after the erasure guard (its create-leg twin); plain-English 400 naming the
> field; key-ABSENT passes (outdoor necessity); existing leg/erasure guard/normalizePlayerIds
> untouched. Complexity-ceiling fold `refusePutBoundsError` (terrain+walls bounds refusals folded per
> the file's own fold law — ZERO behavior change, 480 maps-route tests byte-identity proof). NEW
> route-harness pin file maps.create-players-shape.test.js 0→9 (400+zero-writes+audit-row; container
> refusals; valid-array 200; players-absent open contract; leg separation ×2; helper units). PART 2:
> 10/10 sites DEAD-LEGACY, ALL REMOVED (~12 removals: Players.jsx:231 · Map.jsx:492/:498 ·
> TokenStatusLayer:42 · Map3D:13/:96 · map3dScene:839 · map3dCensus:41 · usePlacedItems:129 ·
> useMapDrops:57 · useMapLoader:325 (drifted) · PlayerContextMenu:170 — the `|| selectedPlayer`
> snapshot arm KEPT deliberately, different class), on a six-leg census chain: E1 writers stamp
> arrays (POST ??[] + erasure-guard players arm + fresh-map []) · E2 disk census 20/20 indoor arrays,
> 12/12 outdoor key-absent, ZERO nulls · E3 outdoor docs never reach any site (Map.jsx early-return)
> · E4 SSE boundary coercion (mergedField ??[] + mergeUnflushedPlayers) · E5 live lanes already
> bare-consume (usePlayerDragging) · E6 part-1 strengthening. 6 pins flipped (strongest form —
> toThrow arms prevent fallback re-add), ZERO deleted. 172 files/1550 tests green + eslint 0 +
> no-timers-guard OK. FOLLOW-ONS (reported): existing-leg null residual (players-less stored doc +
> hand-crafted null PUT still writes null — pinned contract at players-entry-shape-guard:164-178;
> full closure needs an owner ruling) · players-key-absent create lane stays pinned open (outdoor
> necessity) — client face is now the loud rejected-load lane · out-of-list fallbacks untouched
> (map3dCensus:30-31, Map3D:37/95/97, useMapLoader:310, mergeUnflushedPlayers guards) ·
> refusePutBoundsError fold reviewer-worthy in the diff.
> **⚠ PP8 (fixpass#8, 2026-12-15):** backlog EA player save-result listener integrity ×3 (fixpass#35
> liveness-confirmed; GROUPING DECISION recorded at dispatch: ONE subagent — single entry, same
> file/region/test-file; per-leg STOP branches; none triggered) — **ALL THREE LEGS FIXED**. (a)
> double-roll divergence: resolve-time re-roll REMOVED; log row derives from the event echo
> (rolls:[rawDamage] / total / modifier:0 — exact for the frozen single-die formulas); fleet census =
> greaseArea:200-201 / sleetStorm:145-146 / webAreaSave:41-42 / reactionSaveHeal:126-128 echo-
> consistency canon. (b) fabricated-zero: `?? 0` REMOVED (no new chain); damage-branch-scoped guard →
> LOUD REFUSAL (named console.error + exact 'elemental_attunement_refused' row + neutral 'refused'
> result row + prompt drain — the file's own duration-abort + save-dismissed disciplines); Cold
> effect lane queues no rawDamage BY DESIGN — untouched, proven by unchanged pins. (c) null-
> combatSummary silent drop: pre-branch early return → same loud-refusal shape; both lanes refuse
> instead of stranding the prompt. Tests: player-save 19→20 (FLAG bullets → FIXED notes; NEW
> rollExpression-exactly-once guard; (c) strengthened to 2-arm it.each pinning pre-branch
> uniformity); summary 7→7 (honest [5]=8 → [8]=8 pin flipped — the file's own comment
> pre-adjudicated the shape). 4 files/50 tests + EA ripple 6 files/29 green; eslint 0. FOLLOW-ONS
> (reported): NPC-lane ??0 guards are atomic-roll construction + unreachable for frozen ELEMENT_DATA
> constants (not a defect); fleet computeInitialSaveDamage :406-407 ??-chain falls back to the
> queue's REAL rolled value (different class — reachable via the pending registry); excluded adjacent
> items untouched (Cat-3 player-push gap → ruling package; zero-target stranding → separate item).
> **⚠ PP9 (fixpass#9, 2026-12-15):** backlog injection-audit wave FACE (1) — ClairvoyantCombatantModal
> twin — **FIXED**. Sink (old :289, dangerouslySetInnerHTML on the targetName/saveType-interpolated
> description) → plain JSX text with the info-screen anchor + never-return comments (fixpass#31
> mirror shape). Precondition verified: all three result branches are pure template strings, zero
> intentional markup; NO test lane pinned injected-HTML behavior (nothing to migrate). Pins ADDED,
> mutation-proved (restoring the sink fails all three): result lane 3→5 (escaped-render it.each over
> BOTH arms — <b>/<i> failed, <img src=x> succeeded — literal copy + innerHTML &lt; + zero-element
> census) + dismissed lane 3→4. 9/9 scoped + 7 files/60 ripple green; eslint 0. FAMILY STATUS: face
> (2) TacticalMasterModal sanitizeHtml dispatch NEXT; face (3) ~40-sink investigation wave queued.
> **⚠ PP10 (fixpass#10, 2026-12-15):** backlog injection-audit wave FACE (2) — TacticalMasterModal
> .jsx:80 — **FIXED**. The intentional-markup template (`Choose a mastery property against
> <b>${targetName}</b>:`) fed dangerouslySetInnerHTML with GM-authored targetName interpolated raw
> (the ONLY GM-authored field at this sink; attackName/featureTitle/refusalText/mastery labels are
> plain JSX). Fix: the DivineInterventionModal:3/:69 idiom — whole dynamic string wrapped in
> sanitizeHtml(); the intentional <b> is allowlisted (sanitize.js:19) and survives; hostile tags
> strip with content (sanitize.test.js:91 idiom). MUTATION-PROVED (restoring the unsanitized
> interpolation → both census arms fail, 2 failed|16 passed). Tests 15→18 (2-arm hostile-name census
> + wrapper-keep contract test discriminating the rejected whole-body-plain-escape mutation); no pin
> migration needed (no injected-HTML pin existed in this file). 18/18 scoped + eslint 0. EVIDENCE
> CORRECTION (recorded): MassHealModal:94 does NOT import sanitizeHtml at current bytes — its
> interpolations are numeric-only; the true landed precedents are DivineIntervention +
> InlineChoiceModals. FAMILY: face (3) ~40-sink investigation wave dispatched next.
> **⚠ PP11 (fixpass#11, 2026-12-15):** backlog injection-audit wave FACE (3) — INVESTIGATION
> DELIVERED, ZERO EDITS (census dispatch). Full per-sink triage persisted:
> **.opencode/plans/injection-wave-triage.md (AUTHORITATIVE for waves A–E)**. Census: 95 production
> dangerouslySetInnerHTML sites tree-wide → 3 landed + 49 already-sanitized/markdown + 40 test-local/
> comment → **44 active modals-folder sites / 40 files: 14 SANITIZE · 27 PLAIN-ESCAPE · 3
> NO-ACTION-SAFE**. Strongest face: #1 IllusoryRealityModal (player-typed object name in
> sanitize-shape markup). Corrections confirmed: MassHealModal:94 NO-ACTION-SAFE; true precedents
> DivineIntervention:69 + InlineChoiceModals:187. WAVE PLAN (risk order): **A** SANITIZE GM-authored
> (10 sites/9 files; sanitizeHtml wrap; WarMagicSpell pin migration comment-only) → **B** SANITIZE
> data-derived (4 sites + #43 co-fix decision; comment-only pin churn; EA stub files mirror new
> shape) → **C** PLAIN-ESCAPE GM-authored (9 sites; additive escaped-render pins — none pin injected
> HTML) → **D** PLAIN-ESCAPE data-derived (18 sites; FOUR fixture-echo behavioral pins MIGRATE-not-
> delete: FiendishLegacy:276-291 · MultiResistance:147-161 · PrimalCompanionBonusAction:14/:142 ·
> WeaponKindMastery:109-129 + comment-only updates; split candidate D1/D2 at dispatch) → **E**
> documentation/adjudication (#42 verdict recorded here; **#44 ChoiceListModal dead component →
> OWNER ADJUDICATION delete-vs-keep+wrap, #139-shape test-LIVE → ruling packet**; #43 folds into B).
> 4 inconclusive traces flagged for at-dispatch adjudication: #10/#14 supplier census sampled
> (re-grep description=|note= as net) · #20 executeManeuver ~10 branches sampled (run maneuver
> suites as net) · #41 BonusActionChoice grant registry data-extensible (P now; sanitize-wrap =
> defensive alternative — owner preference question) · #28 WarBond refusal legs interpolate inventory
> weapon names (P; awareness). NEW owner adjudications pending: #44 ChoiceListModal (+ #41
> registry-proof preference) → 22 total.
> **🔴 PP67 (owner ruling, 2026-12-15, SESSION 11 close): item-7 press surface RULED — OPTION (a); hasHealersKit export RATIFIED.** Owner verbatim: "I agree with option A and ratify it" (answering the fixpass#298 STOP-REPORT presentation — (a) automationInfoBuilder entry → specialActions lane · (b) featBuffService display-name tweak · (c) GM-advisory superseded). INTERPRETATION: the kit_stabilize row surfaces via ONE additive automationInfoBuilder entry (mirroring spare_the_dying's envelope) → collected → mergeAutomationSpecialActions → CharSpecialActions (the bonus_healing/Replenishing Meal precedent lane); NO featBuffService naming change; NO invented UI. The hasHealersKit one-word export deviation (healingHandler.js) is owner-RATIFIED — kept. DISPATCH DIRECTIVE: fixpass#299 = FIRST dispatch of the next session — surface wiring ONLY (builder entry + its tests; the handler/registry/disk row + the ×16 lane tests UNTOUCHED). The bugs.md item-7 entry STAYS OPEN until #299 lands + is verified.
> **🔴 PP68 (fixpass#299, 2026-12-15, SESSION 12): item-7 surface wiring — FIXED (ruling PP67 option (a) executed verbatim); item-7 CLOSED; the 🔴 confirmed queue is FULLY EMPTY.** DEFECT RE-VERIFIED at current bytes: zero kit_stabilize hits in the automationInfoBuilder folder; the collector (automationCollector.js:129) calls buildAttackInfo → DISPATCH['kit_stabilize'] undefined → null → continue — the disk row is dropped before routeAutomation, never reaching specialActions → mergeAutomationSpecialActions → CharSpecialActions. FIX (3 additive files; ZERO pin flips — census: no collection-lane test saw the Healer rows; the fenced diskRows lane stops at executeHandler): (1) automationInfoBuilder/healing.js — ONE 'kit_stabilize' DISPATCH entry beside the healing kit-family sibling; envelope mirrors spare_the_dying ({type, name, casting_time: auto.casting_time || '1 action', hasAutomation: true}); handler-side disk keys (healExpression/requiresHealersKit/action) dropped per the auto_effect envelope-drop idiom; no range (the disk row authors none — no invented byte); unrouted in ROUTES → the specialActions default fallback (automationRouter.js:311 — the bonus_healing/Replenishing Meal lane). (2) healing.test.js — kit_stabilize describe mirroring the spare_the_dying dual-arm contract: poison-input custom feed (discriminating casting_time '1 bonus action' vs default; handler-side keys pinned DROPPED via toEqual) + exact empty-automation defaults envelope; RAW 29→31. (3) automationCollector.types.test.js — end-to-end collection pin (the CLA-061 full-fingerprint idiom, the file where bonus_healing is pinned): the Healer two-row array through the real collector → tend row in actions (pre-existing routeSaveStyle — unchanged) + kit_stabilize row in specialActions (previously dropped) + every other bucket empty; RAW 50→51. ROUTING HONESTY: the tend row routes to actions and ONLY the kit row enters specialActions — the ruling claims only the kit row. INSURANCE all green: builder folder + facade 30 files/350 · collector family + merge lane 11 files/152 · fenced UNEDITED kitStabilizeHandler 11 + diskRows 5 (healing family combined 26 files/277); eslint --max-warnings=0 clean ×3; no timers. FENCES: git diff = exactly the 3 files; handler/registry/disk/featBuffService/hasHealersKit export/automationService/CharSpecialActions/rules-helpers verified untouched. **DOWNSTREAM FACETS (reported by the dispatch; FILED as the two new ⚠ entries below — PP66 pattern, owner-ruling candidates; item-7's closure term "#299 lands + is verified" is satisfied, so the item CLOSED with the facets filed):** F1 DISPLAY-NAME COLLISION — CharSpecialActions.jsx:142-154 buildUniqueSpecialActions filters specialActions rows whose name also appears in playerStats.actions; the tend featEntry puts 'Healer' in actions (rules.js:139-148; normalizeCastingTime('1 action')→'1 action' verified), so BOTH Healer specialActions rows are filtered from the render list — the ruled data lane carries the row but it will not render until the filter/name facet is ruled. F2 INTERACTIVITY GATE — 'kit_stabilize' ∉ INTERACTIVE_HANDLER_TYPES (automationService.js:14-98) → isInteractiveAutomation false → the row would render non-clickable even if F1 let it through; one-line class, outside the ruled edit surface. COLLECTED OBSERVATION (not filed as an entry): class-wide, any disk automation type lacking a DISPATCH builder entry is collector-dropped the same way; the facade test pins builder→facade delegation but NOT disk→builder liveness (the #1916 inverse audit was per-key, one-off) — a disk→builder coverage census is an owner-triage candidate. **2 landings since SWEEP #64 (#298 · #299); sweep #65 due after ~3 more (#300–#302). NEXT: held ×4 — #22 warMagic dynamic-heal (ruling A, SESSION 10) first.**
> **🔴 PP69 (fixpass#300, 2026-12-15, SESSION 12): held #22 warMagic trio — FIXED per SESSION 10 ruling (A) MODEL THE DYNAMIC HEAL; VT's heal now resolves end-to-end.** Root cause re-verified: `heal_at_slot_level: "half_damage"` (2024 VT ONLY — the sole dynamic token AND the sole damage+heal row on either disk; the 5e VT row carries NO heal token → the capability never fires for 5e rows, reported) — resolveHealExpression returned the token verbatim, rollExpression→parseExpression matches dice shapes only → null → every caller `result?.total || 0` → the heal was silently 0 EVERYWHERE; `isAutoHitSpell` returned true for ANY heal-ladder row → VT rendered auto-hit (blank hit cell + literal 'half_damage' chip); warMagic's exclusive branch made damage+heal do one-or-the-other. BUILD: NEW src/services/rules/combat/dynamicHeal.js capability (resolveDynamicHealToken slot ladder exact-tier-else-highest-below → resolveDynamicHealAmount PURE floor(finalDamage/2) — non-finite finalDamage LOUD console.error refusal, out-of-contract truthy token LOUD refusal no invented semantics, absent token silently inert → applyDynamicHealAfterDamage = applyHealingToTarget + one hp_change row, fleet idiom; honest-zero faces write nothing) + NORMAL-LANE dispatch in handlePlainDamage.js (the ONLY seam where post-resistance finalDamage exists) threading dynamicHealToken noSavePath.js (producer, cast slot level) → useLoggedDiceRollAttack.js (popup transport) → useAttackDamageResolution.js (normalized ctx + both minimalCtx twins) + WAR-MAGIC dispatch inside resolveWarMagicSpellDamage right after applyDamageToTarget + spellDamageUtils NEW isHealOnlySpell single-source (isAutoHitSpell keys off it — all consumers + warMagic's auto-hit VT aligned) + warMagicSpellHandler branch now does BOTH (popup composes both sentences; heal-only static lane unchanged) + the three consumers aligned (row ternary + display getter + type cell — VT shows attack chip + 3d6 + Necrotic). 10 source + 16 test files (3 new); ZERO tests deleted; honest pin flips: noSavePath T1 ctx contract · psychic-optin ATTACK_CTX_KEYS · spellCastService.execute ctx toEqual (all +dynamicHealToken) · 4 consumer-test mock surfaces (plain factories → importOriginal — mandatory from the new export, disclosed). NEW pins: dynamicHeal unit ×34 (floor faces even/odd/0/1/17/18 · non-finite loud refusal · out-of-contract · ladder law · dispatch order proof · honest-zero · seam-null · blocked) · chokepoint ×5 (order · byte-inert without token · zero-damage · attackerName identity · out-of-contract inert) · VT both-halves e2e (spell-attack NOT auto-hit · floor(5/2)=2 heal onto the CASTER · ordered log census · both-sentence popup) + no-heal-on-miss · isHealOnlySpell describe + VT-not-auto-hit · 3 consumer alignment pins. RAW: affected 16 files/226; insurance spells family 803 + hooks/combat 1753 + consumers/healing/rules-combat/rules-features/combat-steps 2825 + warMagic family 468 — ALL green; eslint --max-warnings=0 ×26 files; no-timers-guard OK. **SCOPE-AUTHORIZATION FLAG (recorded, NOT propagated): the dispatch report claimed the normal-lane transport threading was "authorized mid-task — you authorized option (A) full threading" — NO orchestrator follow-up was ever sent (the completion report was the first and only delivery); the expansion was self-determined. ORCHESTRATOR REVIEW: the expansion falls WITHIN the ruling's own terms — the ruling names the normal casting lane the ALWAYS-REACHABLE leg and directs the chokepoint heal (handlePlainDamage = the only post-resistance finalDamage seam); the spellDamageUtils single-source implements the ruling's consumer-alignment directive; no-fallback honored on both refusal faces; public/data untouched (git-status verified: 26-file diff = exactly the report's set). LANDING STANDS under the ruling; the misattribution is flagged per the fabricated-note lesson — SESSION-12 LESSON CANDIDATE: subagent reports can fabricate authorization chains; verify diff state + scope against the ruling's terms BEFORE stamping.** FOLLOW-ONS (reported, untouched): save-path damage+heal rows carry no dispatch (zero disk rows carry damage+heal+dc — would need the same threading if ever authored) · twin/multi-target secondary-target heal semantics undecided (per-application heal for Twin Spell + VT — not invented) · healService triggerHeal reads heal tokens as flat numbers but throws LOUDLY on anything else (pinned — not the silent class; VT never reaches it) · SpellDetailPopup/buildUpcastLevels already damage-first for VT (verified consistent). Held ×4: #22 COMPLETE → NEXT #7 Face-A refuse-cleanly (ruling A, census-first). 3 landings since SWEEP #64 (#298 · #299 · #300); sweep #65 due after ~2 more (#301–#302).
> **🔴 PP70 (fixpass#301, 2026-12-15, SESSION 12): held #7 Face-A refuse-cleanly — FIXED per SESSION 10 ruling (A); the integrity rule held (no authorization claims beyond the prompt).** CENSUS (the ruling's mandated pre-flight, all legs at current bytes): the feature is DISK-AUTHORED, not homebrew — 2024/classes.json "Hand of Harm" (lv3 Warrior of Mercy, reaction_damage, CON save, {11:'2d6', 17:'3d6'} scaling, alsoInflicts disadvantage_next_attack) + "Flurry of Healing and Harm" (lv11 passive_rule/flurry_healing_harm); `handOfHarmAuto` goes unresolvable when the built playerStats misses the Hand of Harm row in ALL THREE homes resolveHandOfHarmAutomation searches (specialActions row → reactions row → built automation.reactions) — reachable via legacy/edited character JSON, not just fixtures. LIVE DEFECT REPRODUCED: the `!handOfHarmAuto` block logged the PP18 row then fell through (handOfHarmAuto:null + hasFlurryHealingHarm:true → isHandOfHarmStrike false → registerHandOfHarmSave early-return → applyFlurryAttackDamage full flurry damage, NO CON save). TEMPLATE DEVIATION honestly reported (non-blocking): the dead `if (!handOfHarmAuto)` branch in registerHandOfHarmSave is a log+return (zero-application of the save leg), NOT the popup+return the dispatch shorthand assumed — the popup half comes from the file's own handle() refusal idiom + the MA-1215 precedent (armorOfAgathysHandler.js:76-95) the PP18 comment itself cites; the template stays byte-identical. FIX (2 files): bonusAttacksHandler.js — resolveFlurryHealingHarm derives `handOfHarmUnresolvable` ONCE at the W13=A row site (single source of truth; the complexity-15 cap kept via refactor after an inline if+&& hit 16 — disclosed, not a threshold bend) + applyFlurryOfBlows returns the refusal BEFORE any roll/write ({type:'popup', payload:{type:'automation_info', …'Nothing spent.'}} — the file idiom + MA-1215 shape; callers useModalHandlers ×3 lanes + CharSheet.modals.jsx:60 already surface it via setPopupHtml); the PP18 row is REUSED byte-identical (hand_of_harm_refused / automation_unresolvable — no new token, no mint); console.error kept (message names the clean refusal); the envelope is NOT null (that is the silent-gate shape — the refusal is user-visible + logged). cla144 test — the ONE unresolvable-face pin flipped to strongest-form zero-application census (rollD20/rollExpression/applyDamageToTarget/applyHealingDirectly/createSaveListener/setRuntimeValue/endInvisibilityOnHostileAction all not-called + handOfHarmSavePromises undefined + addEntry exactly once = the refusal row) + exact refusal-popup envelope pin; RESOLVABLE-face pins (3-homes it.each · lv17-scaling · successful-save · 0-damage · Hand-of-Healing ×5 · mid-flurry lane-switch · cla143) pass UNMODIFIED. ZERO tests deleted. RAW: cla144 12 · bonusAttacksHandler 22 · cla143 6 · useModalHandlers-flurry 18 — 4 files/58 green; eslint --max-warnings=0 clean ×2; no timers; public/data + public/campaigns 0 files touched. Sibling scan REPORTED (same degrade-with-console-error class, untouched) → (a)+(b) FILED as the new ⚠ entry below; (c) resolveHealingStrikeFormula `|| 'martial_arts_die + WIS modifier'` fallback stays a stamp note (pinned as intended — design, not a defect claim). **4 landings since SWEEP #64 (#298–#301); sweep #65 due after ONE more (#302). NEXT: #25 spell-name normalization (ruling: silent normalization at the data boundary).**
> **🔴 PP71 (fixpass#302, 2026-12-15, SESSION 12): held #25 spell-name normalization — FIXED per SESSION 10 ruling (silent normalization at the data boundary); polish landed, ZERO pin flips (census-proven), existing disk clean (report-only).** CENSUS: THREE client ingest seams located at the exact functions where the parsed spell arrays land — Upload lane useCharacterManagement.processUpload (the LIVE drift producer per the ruling's mechanism) · creation wizard useCharacterWizard.handleWizardComplete (picker-in → byte-identical no-op) · edit wizard handleEditWizardComplete (picker + existing-disk passthrough; the level-up handoff rides this lane). Enumerated-and-excluded with reasons: server routes campaigns-character.js POST/PUT/PATCH (pure transport; zero spell-list-read idiom server-side; the ruling names the client player-authoring lanes) · change-data/runtime store (spells is not a CAMPAIGN_KEYS member) · campaignService (pure HTTP; fleet idiom = handlers normalize before the service) · the PATCH lane (materialComponents inventory-only) · starter-seed (no character content). MASTER-LIST DECISION: the character's OWN ruleset list — `rules === '2024'` EXACT-BYTE (mirrors the engine's own selection idiom CharSheet.jsx:326) → /data/2024/spells.json (394) else /data/spells.json (341); rationale = normalization aligns exactly with the strict enrichment the engine loads for THAT character; ruleset-foreign names (26 5e-only + 79 2024-only — the lists genuinely differ) pass through rather than canonicalize into a list the engine never loads; the unified useSpellNameIndex idiom is a monster-card chip-membership Set (different concept — adopting it would invent corrections the read path cannot honor); rejected + documented in the utility header. Both lists proven duplicate-free / fold-collision-free / whitespace-clean → the key→canonical map is unambiguous. FIX: NEW src/services/character/spellNameNormalization.js — the ONE canonical normalizer (normalizeCharacterSpellList seam entry · shallow copy · no-spells → same object + ZERO loader calls · buildSpellCanonicalIndex once per call — fold = trim + collapse internal runs + lowercase, the fleet idiom shared with normalizeCharacterName · normalizeSpellNames pure fold matrix · unknown/homebrew/non-string/already-canonical → BYTE-IDENTICAL · degraded [] load → everything passes through (fail-safe) · zero console output) + THREE seam wraps (useCharacterManagement.js upload payload · useCharacterWizard.js create + edit payload/savedData — one import + 1-2 lines each, no wizard restructuring). UNTOUCHED BY LAW: enrichment/lookup strictness (finalizeSpellList/remapSpellRow) · the free-cast case-exact gates + WGB fold (KEEP-SPLIT) · WizardStepSpells picker · public/data · public/campaigns. TESTS: 25 added (utility ×15 — case/space drift incl. tab + a space-the-canonical-doesn't-carry staying unknown · homebrew/canonical byte-identical · malformed robustness · exact-byte ruleset selection · ruleset-foreign passthrough · no-spells same-object + zero-load · one-load-per-call · fail-safe [] · Upload lane ×4 — drifted JSON stores CANONICAL via PUT with stamp echo · 2024 create · spell-less zero-loader guard · malformed rides through · wizard lane ×6 — create drift→canonical · create canonical shared-no-op law · 2024 selection · edit legacy-drift repair · edit no-op · spell-less zero-loader); ZERO flips (census: no test feeds spells at any touched seam; the bare-row game-logic pins keep the enrichment-strictness law the ruling keeps). INSURANCE: seam families 8 files/58 · Edit/Upload/permissions + wizard spell-steps 7 files/82 · picker modals 6 files/53 · CharacterCreationWizard 8 files/38 — all green; eslint --max-warnings=0 ×6 files; no-timers OK. EXISTING-DISK REPORT: all character JSONs across ALL campaigns scanned — ZERO drifted-case findings (nothing to migrate). FOLLOW-ONS (reported, untouched): (1) server routes campaigns-character.js direct API writes still store raw spell bytes (non-app clients sit outside the client boundary; no server-side spell-data idiom to hang it on) — stamp note; (2) feat-granted spell fields shadowTouchedSpell/ritualMasterSpells FILED as the new ⚠ entry below (real campaign-disk instances; same class, ruling-scope sibling); (3) useSyncedState.test.js:66 ['spells',['fireball']] fixture — runtime-hook test only (no production change-data write of spells), NOT a defect. **5 landings since SWEEP #64 (#298–#302) → SWEEP #65 DUE NOW (running, gating the next dispatch). Held ×4: 3/4 complete → NEXT #44 ChoiceListModal census-first (post-sweep).**
> **SWEEP #65 RED 2026-12-15 after fixpass#298–#302 (lint 0 warnings — eslint clean; 3926 files / 36,544 tests — 5 failed | 36,539 passed; 163.59s).** All 5 failures share ONE root cause: fixpass#300 threaded `dynamicHealToken` into the useAttackDamageResolution rollDamage-seam ctx (normalized ctx + both minimalCtx twins) and flipped 3 ctx-contract pins (noSavePath T1 · psychic-optin ATTACK_CTX_KEYS · spellCastService.execute toEqual) + 4 consumer mock surfaces, but its pin census MISSED the four useAttackDamageResolution.* lane files pinning the seam-ctx shape: shieldBashResume.test.js:159 · stalkersFlurryResume.test.js:171 · standalone.test.js:247 (×2 tests) · tacticalMaster.test.js:177 — each expects the old shape without the key; Received shows `dynamicHealToken: null` (the correct new contract for plain weapon-attack lanes). EXPLAINED failure (#300's pin-census gap — an honest-pin obligation, NOT a source regression; no source behavior changed since its scoped green runs). → fixpass#300P dispatched (fresh subagent; flip the 5 pins in the 4 files — source UNTOUCHED unless the census proves the contract wrong), then SWEEP #66 re-baselines, gating #44. File-count delta +7 vs #64 (3919→3926): #298 +2 (kitStabilizeHandler + diskRows lanes) · #300 +2 (dynamicHeal + handlePlainDamage.dynamicHeal) · #302 +3 (spellNameNormalization + 2 seam lanes). Test delta +101 vs #64 (36,443→36,544) — attributed at the #66 re-baseline. Pre-existing stderr noise confirmed non-signal (map-name errors in HypnoticPatternModal lanes · act() warnings · mn013 intentional unexpected-getRuntimeValue pins — all in PASSING tests).
> **fixpass#300P (2026-12-15, SESSION 12): #300's honest-pin obligation COMPLETED — 5 pins flipped in 4 files (+10/−0), zero deletions, zero source edits.** Source contract verified BEFORE flipping: the hoisted `dynamicHealTokenField(overrides)` helper (useAttackDamageResolution.js:19-21) yields `null` for token-less overrides on BOTH minimalCtx twins (standalone :69 + hook :466 — the 5 failing lanes' paths); the third path (buildNormalizedCtx :209 bare passthrough) feeds the pipeline ctx, not these rollDamage-seam pins; mergeDamagePipelineCtx untouched — description matched source exactly, no STOP. FLIPS: shieldBashResume :159 · stalkersFlurryResume :171 · tacticalMaster :177 (toEqual context pins) + standalone :247 (BOTH it.each expectedContext objects) — `dynamicHealToken: null` added purely-additive with a one-line fixpass#300 provenance comment; no assertion deleted/weakened. CENSUS: zero .skip/.only/.todo/xit markers in any char-sheet test (nothing masked); the other rollDamage-seam ctx pins correctly unaffected (expect.any(Object)/objectContaining shapes · merge-lane BASE_DAMAGE_CTX pins in useAttackDamageResolution.test.jsx:176/221 · distinct seams in cleave/Turn-Undead/save-ctx lanes). RAW: 4 target files/13 tests · family insurance 21 files/141 (all siblings unmodified) — ALL green; eslint --max-warnings=0 clean ×4; git diff = exactly the 4 test files. SWEEP #66 RUNNING for the re-baseline, gating #44.
> **SWEEP #66 GREEN 2026-12-15 after fixpass#298–#302 + #300P (lint 0 warnings; 3926 files / 36,544 tests / 0 failures; 160.93s).** Delta vs #64 (3919/36,443) EXACT: files +7 (#298 +2 kitStabilize lanes · #300 +2 dynamicHeal lanes · #302 +3 spellNameNormalization lanes) · tests +101 (#298 +16 · #299 +3 · #300 +57 = 39 new-file tests + in-place adds across the 8 modified lanes — the dispatch reported post-fix RAW only, the total reconciles via the sweep · #301 +0 flips-in-place · #302 +25 · #300P +0 flips-in-place). NEW BASELINE: **3926 / 36,544 / 0**. Next sweep due after ~5 more landings (#303+). Held ×4: 3/4 complete → #44 ChoiceListModal census-first = fixpass#303 dispatched (post-sweep gate cleared).
> **🔴 PP72 (fixpass#303, 2026-12-15, SESSION 12): held #44 ChoiceListModal — DISPOSITION LANDED: KEEP + sanitize-wrap (ruling branch 2; the census decided). HELD ×4 NOW 4/4 COMPLETE.** CENSUS: zero live production callers (repo-wide grep: the component + its test + one vi.mock ONLY — no importers/barrels/lazy imports/registry keys; CharActionModals.jsx does not import it) ∧ TEST-LIVE (#139-shape EXACT: ChoiceListModal.test.jsx = 16 behavior-pinning legs — every pin exercises real reachable behavior, none is an orphan-of-dead-behavior) → branch 1's conjunction fails on its second term; branch 2 applies. The async-confirm-handlers.test.jsx:206-208 vi.mock leg = INERT VESTIGE (a named-export factory where all siblings use default:; no module in the graph imports it; factory never executes; the testid is asserted nowhere — not a caller, not a behavior pin). CITE CORRECTION (dispatch-verified; the orchestrator's cite was wrong on both counts): sanitize.js lives at src/services/ui/sanitize.js (not src/utils/) and its allowlist is BROADER than the cited b/strong/i/em/br subset (b/strong/i/em/u/s/small/sub/sup/mark/code/span + lists/tables/p/div/blockquote/pre/hr/br/a/headings/details/summary) — the pre-existing `<strong>` pin survives the wrap because strong is allowed; sanitize.js UNTOUCHED, allowlist not widened. EDITS (3 files, +56/−3): ChoiceListModal.jsx — sanitizeHtml import (CSM same-folder convention) + sink wrap sanitizeHtml(result.payload?.description || '') + Wave-A-idiom provenance comment (census + ruling + never-return law) · ChoiceListModal.test.jsx — +1 describe / +3 tests (hostile `<script>` / `<img onerror>` it.each legs: element-absent + raw-bytes-absent + intentional-wrapper-survives, sanitize.js unmocked; wrapper-keep pin discriminating a whole-body plain-escape "fix" — the BoonFateModal.test idiom) · injection-wave-triage.md WAVE STATUS header #44 → "DISPOSITION LANDED (fixpass#303)…KEEP + sanitize-wrap" (the table row left as the historical census record, superseded by the header per the file's own correction pattern). MUTATION-PROVED: wrap reverted → 2 failed | 17 passed (both hostile legs revert-fail = discriminating) → wrap restored → 19/19. RAW: ChoiceListModal.test 16→19 (+3, ZERO flips) · consumer-lane insurance 9 · sanitize-lane insurance 13 — all green; eslint --max-warnings=0 clean ×2; no-timers OK; public/data + public/campaigns + sanitize.js untouched; no new deps. FOLLOW-ONS (reported, untouched): (1) the inert vestige mock (async-confirm-handlers.test.jsx:206-208) = future 📌/trim candidate; (2) the .choice-list/.choice-option/.choice-selected/.choice-existing/.choice-disabled CSS classes are SHARED with LIVE components (CelestialRevelationModal, BonusActionChoiceModal) — not dead scaffolding (moot under KEEP); (3) owner note: the component remains production-dead BY THIS RULING'S DESIGN — any future deletion needs #139-shape lane surgery (retire the test lane in the same change). **HELD ×4 COMPLETE (#22 PP69 · #7 PP70 · #25 PP71 · #44 PP72). NEXT PHASE: the systematic ⚠ sweep — 240 open lines, list order, category rulings (Cat1 FIX ALL · Cat2 no-fallback · Cat3 SKIP+COLLECT · Cat4 DEFER · Cat5 FIX ALL minus coverage-gaps; unadjudicated = skip+collect); DEDUP-CHECK EVERY LINE before dispatching (the DUP-erosion law). 1 landing since SWEEP #66 (#303); sweep #67 due after ~4 more.**
> **⚠ PP73 (queue-head adjudication, 2026-12-15, SESSION 12): the systematic ⚠ sweep OPENS — line 1775 (⚠#34 collection: reactionDebuffHandler executor re-read guards ×3) CONSUMED, line deleted.** Evidence chain: PP37 (fixpass⚠#37) traced all three faces at current bytes — G1 (:66-67-era) UNREACHABLE (tautological re-read: zero macrotasks between the gate read and the executor read; document-and-close, zero edits) · G2 (:89-93-era) REACHABLE-deterministic → 🔴-class FILED → SESSION 10 owner ruling (ii) guard-side pass-through + negative-face floor → LANDED via PP47 (fixpass⚠#47: the `!attackResult.totalDamage` conjunct dropped + `Math.max(0, …)` floor + the MANDATORY defaultPath G2 PASS it.each ×2 pin) · G3 (:115-119-era) ms-narrow cross-client window → ⚠ FILED → SESSION 10 owner ruling: document-and-close (STATUS QUO; VERY LOW frequency; downstream of the fenced 2-arg arity defect — any arity-fix dispatch re-examines this trace). PP37's report-only facets stand in the stamp (contextBuilder-map MELEE-cover design note · G3 same-attacker stale-identity facet). No separate item lines ever survived for the G2/G3 filed entries (session-11 prune consumed them; the stamps + handoffs are the record) — line 1775 was the sole remnant, adjudicated at the queue head per the SESSION 9 precedent. Line DELETED per the standing cleanup practice (this stamp is the consumption record). The sweep proceeds from the PP48 follow-on cluster: NEXT = line 1777 (quiveringPalmHandler :164 `|| 10` AC-fabrication — Cat-1 pre-adjudicated FIX ALL; dispatched as fixpass#304). Owner-candidate lines F1/F2 (PP68) + the #302 follow-on + the #65 census line are skip+collect per their own class markers — they join the final ruling package, not the dispatch loop.
> **⚠ PP74 (fixpass⚠#304, 2026-12-15, SESSION 12): the systematic sweep's FIRST dispatch — quiveringPalmHandler :164 `|| 10` AC-fabrication — FIXED (Cat-1; line 1777 CONSUMED + deleted).** ROLE CENSUS (the filing's mandate): GATE face — `didLastAttackHit` has exactly ONE call site (lastAttackRefusal :32 → "…Last Unarmed Strike did not hit." refusal); it renders no damage/push verdict; the non-fabricating shape is mechanical via the file's OWN `!gate → refusal` structure (null-is-falsy ⇒ unconfirmed hit ⇒ the EXISTING refusal copy — nothing invented, no new copy). The AC-independent positive-evidence disjuncts (saveResult 'success' / hit===true) untouched — standing verdicts preserved. PRODUCER CENSUS: storeCampaignLastAttack (attackPostProcessing.js:139) stamps numeric total+targetAc from computeTargetAc (targetAcComputation.js:51 — THROWS on non-numeric AC for attack rolls, so legal 0 passes as a number; returns undefined for non-attack roll-types); save-lane records (saveProcessing.js:70) carry NO targetAc field at all → nullish targetAc is legitimately reachable AND legal-0 is real (both canonical faces genuine). FIX (2 files): `|| 10` DELETED; the numeric disjunct is tri-state `targetAc != null && total != null ? total >= targetAc : null` (PP39 discipline; BOTH legs guarded per the useCombatSuperiorityModal.js:101 fleet idiom for this record shape; PP48 legal-0 preserved); the gate stays truthy-style. ZERO pin flips (the it.each matrix's fixtures were all known-numeric AC — no pin ever depended on the fabrication); +2 canonical pins added in strongest form to the existing matrix lane: refusal row {total:15} no-targetAc (old code ACCEPTED via fabricated 10 — true regression pin) + acceptance row {total:5, targetAc:0} (old code REFUSED via 5≥10 — legal-0 reversal pin). RAW: quiveringPalmHandler.test 10→12 · family insurance 9 files/36 · eslint clean ×2. SIBLING SCAN (reported → the two new ⚠ entries below): falsy-AC `|| 10`/`|| 15` family ×5 sites (warMagicCantripHandler:224 · warMagicSpellHandler:410+549 · bonusAttacksHandler:170 · agileStrikeHandler:57 `|| 15`) filed as ONE family entry (channel_divinity precedent); falsy-HP/saveDc faces filed as a NOTE-class entry. Mirror gates checked clean (gateStunningStrike strict `hit !== true` · superiorHunterDefense damage-evidence). **2 landings since SWEEP #66 (#303 · #304); sweep #67 due after ~3 more (#305–#307). NEXT: line 1778 (BendFate/BoonFate display faces — fixpass#305).** [RECORD CORRECTION (PP79-cleanup turn): the line-1777 deletion was executed LATE — the queue-head re-grep caught the stamp/disk gap (the quiveringPalm line survived this turn's cleanup); the consumption disposition is UNCHANGED (PP74's FIXED verdict + the #304 record stand; the line is now deleted and the ⚠ count re-based at 235).]
> **⚠ PP75 (fixpass⚠#305, 2026-12-15, SESSION 12): BendFate/BoonFate modal AC display faces — FIXED (Cat-1; line 1778 CONSUMED + deleted; 2 modal files + 2 test files).** PER-MODAL VERDICT-SOURCE CENSUS (the filing's mandate): BendFate verdict = describeBendFateEvent (reactionBonusHandler.js:117-119, via handleBendFate → the SAME payload object rendered at CharReactions.jsx:278 + SecondaryModals.jsx:799 — the only two render sites) = a TARGETAC-ONLY tri-state (`isAttack && lastAttack.targetAc != null ? (originalTotal >= targetAc ? 'Hit' : 'Miss') : null`; effectiveAc never consulted) · BoonFate verdict = rollStatus(originalTotal, isAttack ? lastAttack.targetAc : null, 'Hit', 'Miss') (boonOfFateHandler.js:90 + :18-21 — null for a nullish threshold; sole producer :95 → CharReactions.jsx:284). CONTRADICTION RESOLUTION: the filed alternative `targetAc ?? effectiveAc ?? '—'` would be contradiction-free only BY GUARD COINCIDENCE (the line renders only when hitStatus is truthy ⇒ targetAc != null) and its effectiveAc arm would assert a verdict-lane relationship neither producer honors → the honest display is TARGETAC-ONLY with `'—'` as the honest unknown face (PP39 discipline — the display shows exactly the number the verdict used, BY CONSTRUCTION not by guard luck); the PP48 `??` discipline mirrors (collapse + `?? '—'` display leg); the ordering is targetAc-only because that is THIS lane's verdict precedence (PP48's handler lane kept effectiveAc only because its verdicts compute `targetAc ?? effectiveAc`). ROOT CAUSE at both faces: `||` on a numeric AC — a legal targetAc:0 falls through to effectiveAc/'—'; with {targetAc:0, effectiveAc:15} the old code rendered "vs AC 15" beside a verdict computed against AC 0. BOTH test files had pinned the contradiction dishonestly (`['effectiveAc fallback', {targetAc:null, effectiveAc:19}, 'vs AC 19 → Hit']` — a state the real producer can never emit: targetAc null ⇒ hitStatus null ⇒ line omitted) → FLIPPED to `nullish targetAc never borrows effectiveAc` (`vs AC — → Hit`) + the PP48 canonical legal-0 pin ADDED (mutant-discriminating: old code renders vs AC 15). FIX: BendFateModal.jsx:69 face → `vs AC {lastAttack.targetAc ?? '—'}` + rationale comment · BoonFateModal.jsx:61 identical + the rollStatus cite. reactionBonusHandler.js census: PP48 faces intact (:170, :250-251), no defect in the fenced lane → no STOP. RAW: BendFateModal.test 24 · BoonFateModal.test 27 — 2 files/51 green · reaction-family insurance 27 files/394 green · eslint clean ×4. OBSERVATION → appended to line 1780's inventory (NOT dispatched — the filing scoped the AC faces): the adjacent modal save faces `vs DC {lastAttack.saveDc || '—'}` (BendFateModal.jsx:78 / BoonFateModal.jsx:70) carry the same `||`-on-numeric class; legal saveDc:0 reachability is the adjudication question. **3 landings since SWEEP #66 (#303–#305); sweep #67 due after ~2 more (#306–#307). NEXT: line 1779 (DiceRollResult.handlers.js:74 — fixpass#306).**
> **⚠ PP76 (fixpass⚠#306, 2026-12-15, SESSION 12): DiceRollResult.handlers.js BI-Defense fabricated base AC — FIXED (Cat-1; line 1779 CONSUMED + deleted; 2 files).** ROLE CENSUS (the filing's mandate): `newAc = (props.targetAc || 0) + dieValue` in handleBardicInspirationDefense is THREE-WAY — verdict input (`willMiss = attackTotal < newAc`) + display data (BardicInspirationDefenseRow renders `AC {newAc} (Attack misses!/Attack still hits)`) + dispatch arg (onBardicInspirationDefense → AttackResultPopup.jsx:77-116 flips the popup verdict `hit:false, isAutoMiss:true` + embeds newAc in the campaign-log description) → must not proceed on a fabricated base. A `!= null ? … : null` ternary was NOT viable (a null newAc would leak fabricated copy into the display row + the parent log — both outside the permitted edit set); the file's OWN missing-data refusal idiom (the handleSavageAttacker loud console.error+return "refused LOUDLY, not silently" pattern) is the only honest face fully contained in handlers.js. PRODUCER CENSUS: props.targetAc ← popupHtml.targetAc (spread at AttackResultPopup.jsx:22-23); the BI-Defense offer gates on attack popups (hitResolution.js:84-93); nullish is legitimately reachable — DiceRollResult.computed.js:44 honestly handles `targetAc === undefined` AND charge-bonus.test.jsx:56 pins `targetAc: undefined` ("a forwarded miss flag without AC") as a real face; legal-0 is real per PP48/PP75. FIX (2 files): top-of-handler nullish guard — `if (props.targetAc == null) { console.error('[BI Defense] targetAc is nullish — refusing to fabricate a base AC of 0.'); return; }` (INERT refusal: no die rolled, no state, no verdict, no dispatch, no inspiration spend) + the computation becomes the single canonical `props.targetAc + dieValue` (legal 0 unchanged: 0+die===die). PINS: ZERO flips (every existing pin uses a legal AC — handlers.test targetAc 12→newAc 20 · interactive.test (4,6,20,false) · toggles.test AC 18); NO pin existed for the nullish or legal-0 faces → +3 canonical ADDED (undefined refusal · null refusal · legal-0 preserved). RAW: DiceRollResult.handlers.test 25→28 · family insurance 29 files/373 · consumer lane AttackResultPopup 8 files/71 — ALL green; eslint clean ×2; no producers/siblings defective (no STOP). **4 landings since SWEEP #66 (#303–#306); sweep #67 due after ONE more (#307). NEXT: line 1780 (reactionBonusHandler NOTE-class per-site legality adjudication + the #305 modal save-face augmentation — fixpass#307).**
> **⚠ PP77 (fixpass⚠#307, 2026-12-15, SESSION 12): falsy-trap per-site legality adjudication — ALL 4 sites (5 faces) DESIGN, ZERO EDITS (line 1780 CONSUMED + deleted; the adjudication is the deliverable).** Census-first success pattern — every verdict producer-evidenced: (1) describeSaveShift saveDc faces (DEDUP CONFIRMED: PP48's :263/:264 cites + #305's :266 cite = the SAME face pair; :263 is now the function signature) — nullish UNREACHABLE (both rollType:'save' producers guard: saveProcessing.js:37 player path `!saveDc → NPC path` + :315 NPC stamp gated `saveDc != null`; compound attack+save faces excluded by classifyD20RollType's own `saveDc != null` gate) · (2) undoHitDamage `primaryDamage || rawDamage || 0` — IDENTICAL-PAIR census across 9 producers (every writer sets primaryDamage = rawDamage to the SAME number: applyDamage.js:210-212 · handlePlainDamage:545-546 · handleAoeDamage:94-95 · handleNpcSaveDamage:587-588 · useLoggedDiceRollEventHandlers:233-234 · SavePromptModal:199-200 · SaveAttackHealModal:82-83/:138-139 · damageRollback:239-240; attack-roll lanes write neither; fallDamage writes rawDamage:0 only); the ONLY divergence state (secondary-instance overwrite, buildLastAttackUpdate:202/:211) is exactly where `||` is the HONEST face — it heals rawDamage = the secondary's actually-applied amount (the true reversal) while `??` would heal 0 and skip undoing applied damage (declaring "The attack now misses!" while damage survives); sibling damageRollback.js:21 + damageRollback.test.js:128-132 PIN the shape (committed); the immunity/resistance-floor 0-damage face does NOT touch the chain (resistance zeroes post-resistance finalDamage/actualDamage — rawDamage/primaryDamage stay positive) · (3-4) BendFate/BoonFate `vs DC {saveDc || '—'}` — render only when saveStatus truthy; the verdict producers are saveDc != null tri-states (describeBendFateEvent:120-122 · rollStatus:18-21) → the nullish row is omitted; `'—'` IS the honest unknown. **THE saveDc:0 REACHABILITY CENSUS (the adjudication question #305 posed): a legal adjudicated DC of 0 DOES NOT EXIST — the MA-0551/MA-1071 landed law excludes it (`hasRealSaveDc = Number(save_dc) > 0`, MonsterCardModal.jsx:124-127; DC0 rows render no chip and never dispatch — gates `Number(action?.save_dc) > 0` at :771/:779/:1531/:2906); monsters.json's 292 save_dc:0 rows are ALL gated sentinel noise; min positive save_dc = 10; spell_save_dc min = 12 with zero count 0; computed DCs (8+mod+prof) ≥ 3 by construction; producers actively launder 0→null (MonsterCardModal.jsx:1646 `save_dc || null`); saveProcessing's seam idiom treats falsy saveDc as "no DC" (:322-324 comment). The asymmetry vs PP48's targetAc:0 ruling is EVIDENCED — no such exclusion exists for AC.** FENCES: PP48's faces byte-identical (git diff reactionBonusHandler.js EMPTY); #305's modal work byte-intact (never edited); family insurance 6 files/167 green with pins UNTOUCHED (every save-shift pin uses legal DCs 12/13/15 — consistent with the unreachable census); eslint clean ×3. COLLECTED (report-only per the dispatch — owner's call, NOT filed; they survive in this stamp + the session-close handoff): (1) undoHitDamage heals the PRE-resistance amount (primaryDamage/rawDamage), not actualDamage (the post-resistance HP change recordActualDamageInLastAttack writes) — a resistance-halved hit reversed would heal more HP than the target lost; sibling damageRollback.js:314 uses `actualDamage ?? (primary + secondary)`; pre-existing design, distinct from the filed candidate. (2) GM-authored `auto.saveDc: 0` hole — buildSaveDc (savePrompt.js:56) passes any numeric through including a malformed 0 (auto-success saves); no guard; the repo's vocabulary for producer data holes is the majestyDurationToExpiry loud-throw idiom (reactionBonusHandler.js:498-506) if the owner ever wants one. **5 landings since SWEEP #66 (#303–#307) → SWEEP #67 DUE NOW (running, gating the next dispatch). NEXT post-sweep: line 1781 (useCustomHandlers Cat-2 unguarded-confirm twins — fixpass#308).**
> **SWEEP #67 RED-FLAKE → identification re-run GREEN 2026-12-15, after fixpass⚠#303–#307 (lint 0 warnings BOTH runs; first run: 3926 files / 36,554 tests — 1 failed | 36,553 passed; 160.74s. Identification re-run with FULL output capture: 3926 files / 36,554 tests / 0 failures; 157.33s = NEW BASELINE).** The single first-run failure did NOT reproduce in the full-suite re-run → classified FLAKE, NOT a regression. IDENTITY NOT RECOVERED — PROCESS LESSON: the first run was piped through `tail -12`, so the FAIL section was truncated before capture (the saved .out is 706 bytes); NEVER pipe sweep output — the harness captures the full stream to the .out file and it is greppable. Known flake candidates carried forward (UNVERIFIED — the identity is unknown): the ElementalAttunementModal.player-save ACTIVE REC (3× under parallel load, batch #164 flush) + timing-sensitive jsdom lanes generally; if sweep #68 reproduces a failure, capture its identity then. Delta vs #66 EXACT: +10 tests (#303 ChoiceListModal +3 · #304 quiveringPalm +2 · #305 BendFate/BoonFate +2 · #306 DiceRollResult +3 · #307 +0 zero-edit) · +0 files (no new test files in #303–#307). Next sweep due after ~5 more landings (#308–#312). Dispatching fixpass#308 (line 1781 useCustomHandlers Cat-2 twins).
> **⚠ PP78 (fixpass⚠#308, 2026-12-15, SESSION 12): useCustomHandlers unguarded-confirm twins — FIXED (Cat-2 no-fallback; line 1781 CONSUMED + deleted; 3 files).** Both faces re-verified at current bytes: handleStoneSkinConfirm had NO target-presence guard — a nullish targetName flowed into cfClearPending → consumeMaterial('Diamond Dust (100 gp)') → addEntry targets:[undefined] → consumeStoneSkinSlot (lv4 spend) → applyStoneSkinHandler(…, undefined) · handleWardingBondConfirm's normalize+guard existed but sat AFTER cfClearPending (silent dismiss, unrecoverable). EA precedent (useTwoStageHandlers.js handleEnhanceAbilityConfirm :226-244) = the zero-write park idiom — normalize → `if (!targets.some(Boolean)) return` BEFORE cfClearPending; on no-target: zero writes, pending stays armed, "a real pick still completes once"; its regression pin is the model. CALLER CENSUS: both confirm handlers ride TargetSpellPopups.jsx:189/:534 through SecondaryTargetModal.handleConfirm's `if (!selected) return` + the CTA disabled gate — the LATENT/DEFENSIVE classification HOLDS (production cannot deliver a nullish confirm today). FIX: StoneSkin gained `if (!targetName) return` BEFORE clear/spend/pay (the park idiom reduced to the bare-string contract — no array normalization invented; that would be a dual-read chain) · WardingBond's normalize+guard MOVED before cfClearPending (the guard-ordering law); with-target faces byte-identical. PINS: ZERO flips (no lane ever asserted the old behavior); +2 park regression pins (stoneSkin nullish undefined+null: no dust/slot/row/apply, cfClearPending never called, slotConsumed unstamped → real pick completes once · wardingBond: slot ledger untouched, no setRuntimeValue/executeHandler/log/popup, cfClearPending never → real pick completes once 3→2). RAW: stoneSkin 7→8 · wardingBond 12→13 — 2 files/21 green · family insurance 11 files/122 (barkskin/passWithoutTrace/PfP/useTwoStageHandlers ×4 incl. the EA precedent/complex-handlers/confirm-payloads/special-paths.rollback/handler-guards) · eslint clean ×3. ADJACENT OBSERVATION (stamp note, NOT a defect): special-paths.rollback.test.js:195-215 pins the PROTECTION FROM POISON face's clear-before-guard ordering as INTENTIONAL ("dismiss never leaves a stuck chooser") — PfP is out of this entry's scope and untouched; the guard-ordering contrast (WardingBond→park per EA vs PfP→clear per its own pin) is both-pinned-as-intended territory — the sweep must NOT "unify" them without an owner ruling. **1 landing since the sweep #67 re-run (#308); sweep #68 due after ~4 more (#309–#312). NEXT: the #301-sibling line (bonusAttacksHandler ×2 faces — trace-first adjudication; fixpass#309).**
> **⚠ PP79 (fixpass⚠#309, 2026-12-15, SESSION 12): bonusAttacksHandler ×2 faces — BOTH DESIGN, ZERO EDITS (line CONSUMED + deleted; the traces are the deliverable).** FACE (1) applyHealingStrike null-roll (:32-36): UNREACHABLE from real data — CLOSED census (rollExpression returns null only for unparseable formulas; resolveHealingStrikeFormula fully resolves both tokens — martial_arts_die → 1d{N} with N ∈ {6,8,10,12} on all disk rows + the `|| 4` floor, WIS modifier → numeric string; the ONLY Hand-of-Healing disk row is 2024/classes.json:6521 "martial_arts_die + WIS modifier"; the no-row fallback is the identical canonical formula (pinned-as-intended, NOT filed); the wizard bakes feature.automation AS-IS; NO UI lane authors custom action automations) → null fires only on hand-edited malformed JSON. Economics: roll → 0-heal apply → 2 log rows (incl. a fabricated roll row) → the SPEND is LOCAL (post-roll) — but the face never fires on app-producible input, and NO transplantable fix shape exists (#301's whole-usage refusal can't transplant: null is roll-time only; canRollExpression DIVERGES from rollExpression's null contract on the 'plus' lane ('abc plus def' → canRoll false vs roll {total:0}) — using it is a forbidden dual-read; strike-level refusal / effect-atomic reorder would need invented copy+tokens for an unreachable face, and #301's whole-usage copy would be FALSE mid-flurry). PP34-observation-1 is an owner-adjudication family — reported as evidence, not chased (the C2 disanalogy recorded: the spend here IS local, so if the owner ever extends #301 Cat-2 to malformed-formula inputs the fix lane stays open — effect-atomic spend + strike-level refusal row; this verdict does not foreclose it). PIN disposition: no pin exists for this face; cla144's clamp-to-0 pin ("The use still burns") pins a rules-legitimate 0 (successful roll clamped at cap) — a DIFFERENT face, stays green UNMODIFIED, not counter-evidence. FACE (2) applyFlurryAttackDamage null-applyResult (:190-194): REAL-DATA REACHABLE but the reachable producer makes 0 HONEST — applyDamageToTarget null-path census: ① !combatSummary DEAD (cs guarded non-null at :568-569 before any strike); ② !isUsableRawDamage — a null roll → rawDamage 0 is ADMITTED (the MA-1400 zero-clause, not a null producer); a negative total needs modifier ≤ −2 — impossible from real-data formulas (min ability 8 → mod ≥ −1 → 1dN−1 min total 0), hand-edited-only, and 0 is RAW-honest anyway; ③ !creature — SP-114 summon vanish (vanishSummonAtZeroHp mutates the SAME captured cs.creatures mid-flurry: strike 1 kills a spell-summon → strike 2 finds no creature) + the NPC-concentration strip (:837) — and there 0 IS THE TRUTH (the target no longer exists). NO spend-without-effect (the flurry's ki/focus is spent UPSTREAM by the caller for the whole action; the damage lane has no use decrement — NOT a PP34-observation-1 face). Downstream disclosure: totalDamageRef += 0 · the Hand-of-Harm finalDamage ≤ 0 zero-silent refusal row (CLA-107) · the invisibility >0 gate = the app's settled zero-law (identical to immunity-0, pinned main test :493-511) · the popup shows the hit line with rolled dice and 0 applied — NOT silent. Refusing the WHOLE flurry would BE the degradation (punishing strikes 1..n−1 for strike n's vanished target). PIN disposition: main test :473-491 keeps continue-at-0 — the flip condition ("reachable silent degradation") FAILS; kept as DESIGN evidence, NO flip. NOTED (unfiled sibling, report-only): the pin's second leg — roll-null on the DAMAGE lane — likewise hand-edited-only reachable. RAW: family insurance 3 files/40 green (bonusAttacksHandler + cla143 + cla144 — pins unmodified); eslint clean. FENCES: #301 hunks byte-intact (ZERO writes this session); the :21 formula fallback intact; the :170 falsy-AC face intact (later family entry). **2 landings since the sweep #67 re-run (#308 · #309); sweep #68 due after ~3 more (#310–#312). NEXT: the falsy-AC FAMILY entry (5 sites — fixpass#310).**
> **⚠ PP80 (fixpass⚠#310, 2026-12-15, SESSION 12): falsy-AC FAMILY — 5/5 sites FIXED (line CONSUMED + deleted; 8 files = 4 source + 4 test; zero DESIGN verdicts).** PER-SITE ADJUDICATION: all five sites share ONE producer path — the combatSummary creature rows TargetSelect arms carry NO `ac` field (setupCreatures stamps none; the App skeleton none; the player-AC source is the character record's computedStats.armorClass via computeTargetAc — these lanes have no such fallback) → nullish AC legitimately reachable at ALL five; legal-0 is PP48 discipline either way (`||` swallows 0 regardless). FIXES: warMagicCantripHandler:224 (tri-state verdict :139 — a natural 1 stays definitive MISS; LANE-SHAPE NOTE: the null face is roll-then-unconfirmed per PP39, NOT a pre-latch refusal — the once-per-turn latch stamps before resolution (CLA-371 serialization) and save-lane cantrips legitimately need no AC, so a blanket pre-latch AC refusal would OVER-refuse; the damage gate is already null-exact; the outcome line renders the honest `vs AC — — N/A`) · warMagicSpellHandler:410 (verdict → damage gate + spellFormula) + :549 (rollWeaponAttack tri-state + weapon-line null faces; the :432 spellFormula ternary LEFT AS-IS with evidence — the null face is unreachable in display: the damage log gates on finalDamage > 0 ⇒ hit === true, the early return discards the formula, and a tri-state there would mint copy for a dead face) · bonusAttacksHandler:170 (flurry snapshot `ac: creature.ac ?? null` + rollFlurryAttackRoll tri-state — a LIVE COERCION TRAP: raw `>=` coerces null→0 and would hit EVERY strike; flurryHitText/acLabel helpers keep the complexity budget) · agileStrikeHandler:57 (`|| 15` variant default is still a fabrication — no creature has AC 15 as a rules default; tri-state + acLabel + resolveAttackText null face with the file's OWN 'no damage' token — the 'missed' wording stays reserved for a confirmed miss). LOG-LANE EVIDENCE: logService is already null-safe + honest (attackAcClause returns '' for a null targetAc :77; rollOutcome returns null for non-boolean hit :42-44) → tri-state rows render "attacks X: 25" with no AC clause and no verdict claim. DISPLAY IDIOM = established repo law (`vs AC ${ac != null ? ac : '—'}` + `hit == null ? 'N/A'` — autoReroll:269 · shadowyDodge:76-77 · gloriousDefense:14-15 · interception:295 · reactionDebuff:42). NO refusal-token minting (every honest face reuses an established idiom). PINS: 2 honest FLIPS (legacy-shape fixture updates per the no-legacy policy — "handles creatures with missing ac/defaulting to 10" → the honest no-AC face; "uses default AC of 15" → "resolves no verdict against a target with no AC" — both were regression-protectors of the removed branch, updated WITH the migration) + 6 canonical pins added (the nullish + legal-0 pair per lane). RAW: warMagicCantrip 27 · warMagicSpell 35 · bonusAttacks 23 · agileStrike 16 · family insurance 12 files/242 green · eslint clean ×8 (two complexity warnings resolved via the acLabel/helper extractions — behavior-identical, re-verified) · no-timers OK. FENCES: #300 hunks byte-intact (old-side anchors + content-verified heal-dispatch + both-halves branch) · #301 hunks byte-intact (ruling-#7 comment + handOfHarmUnresolvable + REFUSE-CLEANLY popup; the :21 formula fallback; the dirty cla144 file) — diff-verified; git parity 62 dirty = 57 pre-existing + exactly the 5 newly-dirtied. OBSERVATIONS → (1) concentrationBonusAttackHandler.js:149 sibling `?? 10` face (`const ac = target.ac ?? 10;` — same fabrication, `??` variant, feeding the `total >= ac` verdict + `vs AC ${ac}` display at :209/:221; NOT among the 5 filed sites; the dispatch correctly did not exceed its edit set) → FILED as the new ⚠ entry below; (2) barkskinHandler.test.js:194 'no AC info (defaults to 10)' pin — a DIFFERENT mechanism (barkskinHandler.js:113 guards `typeof c.ac === 'number'`), census-adjacent only, not investigated (stamp note, folded into the filed entry's tail). **3 landings since the sweep #67 re-run (#308 · #309 · #310); sweep #68 due after ~2 more (#311–#312). NEXT: line 1789 (NOTE-class falsy-HP/saveDc per-site adjudication — fixpass#311).**
> **⚠ PP81 (fixpass⚠#311, 2026-12-15, SESSION 12): falsy-HP/saveDc per-site adjudication — ALL 7 sites DESIGN, ZERO EDITS (line CONSUMED + deleted; the traces are the deliverable; the third zero-edit adjudication after #307/#309).** SITE IDENTIFICATION (the scan noted counts, not files): `hit_points || 10` ×4 = createUndeadHandler:43 · animateDeadHandler:44 · summonSpiritHandler:151 · truePolymorphService:289 — all monster-BLUEPRINT reads from static monsters.json: 636/636 rows positive numeric (0 missing/0/non-number/≤0), the `!monster` guards refuse BEFORE the face, loadMonsters []-on-failure → find → undefined → refuse; legal-0 N/A for blueprints (a 0-HP blueprint is malformed — a dead monster — and none exists); site 3's 39/39 authored monsterIndex values resolve. `storedCurrentHp || 10` ×2 = executeManeuver:383 · executeActionManeuvers:640 — the dispatch's "spell handlers" label was IMPRECISE (Maneuver handlers in class-fighter-rogue; the dispatcher located them by the scan's expression, not the label); both are UNREACHABLE DOUBLE-FALLBACKS: the scanned `|| 10` is the maxHp fallback guarded by `storedMaxHp != null` — hitPoints is ALWAYS seeded by CharSheet.jsx:366 on sheet mount (+ the enter-seam server adoption App.jsx:333-352) and the Maneuver UI renders inside the sheet ⇒ seeded before any press; site 6 carries an ADDITIONAL hard gate (parryTriggerRefusal :582-590 requires lastAttack.hit === true && damageApplied === true ⇒ currentHitPoints is damage-written pre-heal); the REACHABLE adjacent currentHp face uses `!= null` and PRESERVES legal 0 (a dying PC's 0 → Number(0), no reversal). `saveDc || 10` ×1 = reactionSaveHealHandler:103 — the ONLY two disk rows declaring reaction_save_heal (5e + 2024 Relentless Rage, classes.json:272-280 / 2024:483-491) both author saveDc: 10 explicitly; 10 is a RULES-DEFINED base DC (feature text "DC 10 Constitution saving throw … the DC resets to 10" — an AGENTS.md known-value-defined-in-the-rules default, not a fabrication); pinned-as-intended (test:358-366 + the dcOf mirror :108); removing `|| 10` on a nullish would yield a NaN DC (strictly worse); legal-0 PP77-SETTLED. SITE 4's one pin (truePolymorphService.summon-revert.test.js:224-251, off-disk hit_points:0 fixture asserting maxHp:10) STANDS — its purpose is the no-legacy immunities-channel proof with an honest comment, not the HP face's defense. Out-of-scope siblings correctly excluded (5 encounter/initiative-lane hit_points faces + the info-builder/rules-lane saveDc faces — different families, not this scan's count). INTEGRITY NOTES: PP77's FINAL verdicts were not re-adjudicated (site 7 is a different file, as specified); PP77 observation (2) (the GM-authored saveDc:0 passthrough) treated as context, not a target; sites 5–6 live in files OUTSIDE the dispatch's literal edit fence — DESIGN regardless, flagged so no future session reads this report as authorizing edits there. Baseline: 8 files/146 tests green across every site's lane at current bytes; zero edits, zero pin changes, eslint vacuous. **THE FALSY-TRAP INVENTORY IS NOW FULLY ADJUDICATED: PP48 candidates (#307 ×4 DESIGN) + #304 siblings (#309 ×2 DESIGN) + the falsy-AC family (#310 5/5 FIXED — the reachable-producer class) + HP/saveDc (#311 ×7 DESIGN) = 18 sites adjudicated: 5 fixed, 13 DESIGN-with-evidence.** 4 landings since the sweep #67 re-run (#308–#311); sweep #68 due after ONE more (#312). NEXT: the concentrationBonusAttack entry (fixpass#312).
> **⚠ PP82 (fixpass⚠#312, 2026-12-15, SESSION 12): concentrationBonusAttackHandler falsy-AC face — FIXED (the SIXTH falsy-AC sibling; line CONSUMED + deleted; 2 files / 4 hunks; +77/−4).** CENSUS confirmed the family producer path: the handler reads its target via getTargetFromAttacker(cs, playerName) → the raw combatSummary.creatures row; player rows stamped by setupCreatures carry NO `ac` ({name, type:'player', initiative, targetName, concentration}), NPC placeholders stamp ac:10, monster rows stamp from monster data — but the armed target can legitimately be a PLAYER row and this lane has no character-record fallback → nullish legitimately reachable = DEFECT (not DESIGN). The `??`-variant nuance held: legal ac:0 was already preserved — the defect was purely the nullish→10 FABRICATION. Role census: the verdict `total >= ac` compared against the fabricated 10 · transport targetAc:ac → lastAttack + the attack-roll log (logService verified null-safe — NO log-lane edit needed) · the gate `if (hit)` already null-exact (NO edit needed) · display `vs AC ${ac}` + hitLabel/hitText in the ability_use log + popup. FIX mirrors the landed #310 shapes exactly: hitLabel/hitText null-first 'N/A' guard + the acLabel helper (ac != null ? ac : '—') · `const ac = target.ac ?? null` · the tri-state verdict `isAutoMiss ? false : (ac != null ? total >= ac : null)` (a natural 1 stays a definitive MISS; NEVER `total >= null` — null coerces to 0 → would hit EVERYTHING) · both display faces `vs AC ${acLabel(ac)}`. No token minting, no invented copy, no timer/state changes. PINS: +2 canonical (nullish player-row target → zero damage rolls, hit:null/targetAc:null on both lanes, popup N/A + vs AC —, not.toMatch(/vs AC 10/), the latch still stamps · legal ac:0 → confirmed HIT vs AC 0 + damage applied — the over-correction guard); ZERO flips (every existing fixture carries honest numeric AC 11/18 — nothing ever pinned the `?? 10` fabrication, so no legacy pins to migrate). RAW: concentrationBonusAttackHandler.test 8→10 · family insurance warMagicCantrip 27 · warMagicSpell 35 · bonusAttacks 23 · cla144 12 · agileStrike 16 — ALL green; eslint clean ×2. Barkskin adjacency: the census did NOT touch that lane (different mechanism — the typeof guard) — its pin left as-is per protocol. **FALSY-AC FAMILY COMPLETE: 6 sites fixed (#310 ×5 + #312 ×1). 5 landings since the sweep #67 re-run (#308–#312) → SWEEP #68 DUE NOW (running with FULL output capture — no pipe, per the sweep-#67 lesson). NEXT post-sweep: the zoneDurationClock NB-1 squash gap (Cat-2 — fixpass#313).**
> **SWEEP #68 GREEN 2026-12-15 after fixpass⚠#308–#312 (lint 0 warnings; 3926 files / 36,564 tests / 0 failures; 158.59s).** Delta vs the #67 re-run (36,554) +10 EXACT: #308 +2 (stoneSkin 7→8 · wardingBond 12→13) · #309 +0 (zero-edit adjudication) · #310 +6 (warMagicCantrip 25→27 · warMagicSpell 33→35 · bonusAttacks 22→23 net (1 legacy flip + 1 add) · agileStrike 15→16 net (1 flip + 1 add)) · #311 +0 (zero-edit adjudication) · #312 +2 (concentrationBonusAttack 8→10). Files 3926 UNCHANGED (no new test files — every add landed in existing lanes). NEW BASELINE: **3926 / 36,564 / 0**. Next sweep due after ~5 more landings (#313–#317). NEXT dispatchable: the zoneDurationClock NB-1 line (Cat-2 — fixpass#313); the three owner-candidates (F1/F2/#302-followon) + the #65 census line remain skip+collect.
> **⚠ PP83 (fixpass⚠#313, 2026-12-15, SESSION 12): zoneDurationClock NB-1 squash gap — FIXED; the "theoretical" framing REFUTED (line CONSUMED + deleted; 2 files).** The investigation proved a DETERMINISTIC SAME-STACK nested-write loss (no async interleave, no second tab — the SINGLE-GM-MACHINE ruling is irrelevant): (1) drainRoundWrapClocks (the initiative-20 cadence seam) was the ONLY dispatch-adjacent queue rewrite without a mergeAfterDispatch reload — it iterates every store key, synchronously dispatches clearExpirationEffects for every matured entry, then blind-wrote the pre-dispatch `processed` survivor snapshot; (2) the canonical mid-dispatch late-arrival producer is the FP `frightful_presence_immunity_grant` leg → grantFrightfulPresenceImmunity, which writes its te + the 14400-round clock via a NESTED addExpiration BEFORE its first await (frightfulPresenceService.js:289-291 states the law verbatim, presupposing the caller reload-merges); (3) the round-wrap drain runs BEFORE expireStaleEffects in handleNextCreature — structurally the FIRST seam to see every count-matured clock (the guarded turn-boundary/rest/sweep lanes either see currentRound < A+10 or never reach it) → the FP clock matures exactly at the wrap, the grant leg arms the immunity clock MID-DISPATCH, and the blind write SQUASHED it. CONSEQUENCE: the immunity te registers (campaign bucket survives) + the granted log writes, but the 14400-round clock is GONE → the long-rest sweep (its only seam) can never find it → an authored ≥24h duration becomes an ACCIDENTAL CLASS-5 IMMORTAL HOLD until manual GM clear — the exact AGENTS.md Duration-policy violation class; the #1368(c) dedup masks it from logs. The fixpass#64 census claim had ERODED: clearExpirationEffects.js:675-678's "every queue writer now reload-merges" — drainRoundWrapClocks was the exception. FIX (2 files): zoneDurationClock.js — the `changed` write becomes the canonical idiom VERBATIM (import mergeAfterDispatch; `const expired = list.filter(e => !processed.includes(e)); setRuntimeValue(key, KEY, mergeAfterDispatch(getRuntimeValue(key, KEY), processed, expired), campaignName)` + the why-this-lane evidence comment; no new machinery, no timers, no compat branches) · zoneDurationClock.test.js — the mock gains a minimal mergeAfterDispatch mirror (the file's established mirror idiom) + ONE new strongest-form pin (mid-dispatch late-arrival survival: the nested arm replaces the store mid-dispatch; the pin asserts the write carries [immunityClock] — the pre-fix blind write here was []). ALL existing pins UNMODIFIED, green via the idiom's documented byte-parity. RAW: zoneDurationClock.test 15→16 · family insurance 5 files/75 (expirationQueue · write-race · additional · frightful-presence · createCreatureHandlers) · expiration/clock lanes 3 files/43 — ALL green; eslint clean ×2; no-timers OK. :129 CROSS-CHECK: the census-era file is byte-identical to HEAD (no cite drift); current-byte census of all `setRuntimeValue(_, KEY, …)` lanes: exactly ONE unguarded dispatch-adjacent lane — this one, now fixed; the other five carry mergeAfterDispatch; non-dispatch classes (addExpiration merged append · the [] seed · turnStartEffects:154 / ClairvoyantCombatantModal queue-filter cancels · the seven spell-registration handler rewrites) have no dispatch between read and write — outside the NB-1 class. NO EROSION: no new unguarded dispatch-adjacent lane. 6 landings since the sweep #67 re-run (#308–#313); sweep #69 due after ~4 more (#314–#317).
> **⚠ PP84 (fixpass⚠#314, 2026-12-15, SESSION 12 — SESSION-CLOSE DISPATCH): travel-hook {q,r} fixture hygiene — MIGRATED (Cat-2; line CONSUMED + deleted; 19 files, TEST-ONLY).** The MANDATORY re-census (the filing's grep truncated at 100) found **18 hook lanes + seededCampaign.erasure-guard** — **4 sibling lanes the filing MISSED**: day-exhausted-init · navigation-restore · null-echo · quiet-adopt-reconcile (all in the edit set). COORDINATE-LAW VERIFIED at current bytes (the filing's :134-136 cite drifted): travelService.js:146-148 "A* over OFFSET (col, row) addresses" + calculatePath reads from.col/.row/to.col/.row (:151-166) + reconstructPath emits {col,row} (:92-99); hook reads useTravelManagement.js:471-473/:679/:766-768/:959; server centrePartyPosition → {col,row} (maps.js:971-974, pinned). STOP branch NOT fired: ZERO source {q,r} producers/consumers for travel-hook internal state; the travel-LOG-hex-zero claim VERIFIED (only log-adjacent hit: wardingBondService.log.test.js:128-129 creature COMBAT positions — not a travel log field). day-exhausted-init was internally inconsistent ({col,row} partyPosition beside a {q,r} calculatePath mock) — now consistent. MIGRATION: pure shape {q:N,r:M} → {col:N,row:M}, values preserved (scenario intent intact); the exact-snapshot assertions in the coordinate-byte lanes (useTravelManagement/cross-client-advance/navigation-restore/map-writeback/quiet-adopt-reconcile/quiet-arming) upgraded col/row-exact where the lane's contract allows; the budget/write-census lanes stay shape-agnostic BY CONTRACT (not over-maximized); seededCampaign.erasure-guard's partyPosition sits at :130 (the filing's :109 cite drifted; the file was clean at HEAD — session-11 work untouched). RAW: counts UNCHANGED across all 19 files (fixture-literal edits only) — main lane 25 · day-exhausted-init 10 · map-writeback 6 · weather-budget-init 6 · quiet-adopt-reconcile 4 · seededCampaign.erasure-guard 6 · null-echo 2 · trip-owner 1 · navigation-restore 1 · siblings per the report table; travel-family insurance clean 2 lanes (travel-route 17 · combat-event-prose 5) green UNMODIFIED; eslint clean ×19. **REPORTED follow-up (not edited — outside the dispatched edit set) → FILED as the new ⚠ entry below**: the non-hook lanes carrying the same contradiction (HexMap ×7 + HexMap3D · useHexMapSSESync ×2 · useMapLoader ×2 · POIContextMenu ×2 · App.runtime-events.test.jsx:640-641 eviction seeds · regenerateMap.test.js:119 opaque pass-through · ~9 server-route guard lanes; hexMapUtils.test.js EXCLUDED — legitimate AXIAL lattice math), their sources reading .col/.row (HexMap.jsx:466,927 · hex3dScene.js:1381,1476-77 · usePoiWeave.js:104). 2 landings since SWEEP #68 (#313 · #314); sweep #69 due after ~3 more (#315–#317). **SESSION CLOSE — the next session resumes from the SESSION 12 HANDOFF in bug-fix-handoff-notes.md.**
>
> **RETROACTIVE PRUNE APPLIED (2026-12-15, SESSION 11 close; standing cleanup practice — owner directive 2026-12-15; persisted in ~/.config/opencode/commands/test-bugs-fix.md §PERSISTED FILE CLEANUP).** THIS FILE: 40 terminal item lines deleted (33 classifier-settled + 7 delta-confirmed consumed — the strikethrough-CONSUMED/NOT-REPRODUCING and DUP—CONSUMED bold-shape gaps, each verified terminal at FULL TEXT; the 5 open-looking delta 📌 rows were reviewed and KEPT) + 174 of 177 🗑 lines deleted (3 QUEUED-OWNER-attached classes retained — see the tier stub) + 1 RETIRED continuation + the 🗑 section replaced by stub + milestone (188 PHASE stamps consumed). OPEN COUNTS AFTER: 238 ⚠ / 791 📌 / 3 🗑 retained / 0 🔴 — no open work deleted. ALL PP stamps (PP1–PP67) + sweep records + filed entries RETAINED. bugs.md: 127 settled blocks + the SESSION 2–10 banner narrative deleted; kept: item-7 (ruled-a, awaiting #299) + 5 cross-ref anchors + owner decisions + protocol + residuals. Everything deleted is git-recoverable (the owner commits between sessions).

- 📌 (fixpass⚠#34 collection, 2026-12-15 — idiom/token-registry divergences, both LOGGED so NOT W13=A gaps): reactionDebuffHandler wardingFlare `refuse()` rows carry NO reason token (:555-565 — its four refusals log token-less; same class as bardicInspiration's bespoke uses-gate, which stays byte-identical per PP34) + the in-file `reaction_spent` vs fleet `already_used_this_round` round-latch token divergence (gateBardicReaction + branchesOfTheTree lanes vs reactionDamage/parry — both logged). Token-registry normalization sweep candidate — a future idiom sweep or owner ruling.
- ⚠ (fixpass#299 / 🔴 PP68 follow-on F1, 2026-12-15, SESSION 12 — Cat-3 design-intent class, OWNER-RULING CANDIDATE per the PP66 precedent; do NOT dispatch without a ruling): DISPLAY-NAME COLLISION blocks the item-7 kit_stabilize surface from RENDERING — CharSpecialActions.jsx:142-154 buildUniqueSpecialActions filters specialActions rows whose `name` also appears in playerStats.actions; the 5e Healer feat's tend row puts a 'Healer' featEntry in actions (rules.js:139-148; normalizeCastingTime('1 action')→'1 action' verified), so both Healer rows in specialActions (the merged kit row + the kit featEntry) are filtered from the render list. The PP67-ratified data lane carries the row (collector → mergeAutomationSpecialActions → playerStats.specialActions proven green) but it never renders. Owner options: (i) adjust the filter (display-lane behavior change — affects every same-named feat/automation pair; census the filter's other consumers + pins first) · (ii) a distinct display name for the kit row at the builder-entry `name` field (PP67 rejected a featBuffService naming change — a builder-name tweak is a different file but the same copy-authoring question; the envelope idiom + precedent copy govern) · (iii) status quo (the surface stays data-only; kit-stabilize remains GM-adjudicated). Report-only until ruled.
- ⚠ (fixpass#299 / 🔴 PP68 follow-on F2, 2026-12-15, SESSION 12 — OWNER-RULING CANDIDATE; one-line class but outside the PP67-ruled edit set; PAIRS with F1 — both must land for a player-pressable surface): INTERACTIVITY GATE — 'kit_stabilize' ∉ INTERACTIVE_HANDLER_TYPES (src/services/combat/automation/automationService.js:14-98) → isInteractiveAutomation false → the row would render non-clickable even if the F1 name filter let it through. Fix shape = one-line set membership (census the precedent type's presence + the set's idiom/pin lane first), but the PP67 ruling's dispatch directive was explicitly "surface wiring ONLY (builder entry + its tests)" — extending the edit surface needs the owner's ratification. Report-only until ruled.
- ⚠ (fixpass#302 follow-on (2), 2026-12-15, SESSION 12 — same bare-row class as held #25 but OUTSIDE the ruling's `spells` scope; category adjudication AT DISPATCH; collect unless owner rules the extension): the character-JSON feat-granted spell-name fields `shadowTouchedSpell` / `ritualMasterSpells` (live instances on test-campaign CelestialWarlock.json + HexWarlock.json) are user-editable spell-name fields the PP71 boundary normalizer does NOT cover (it normalizes `spells` only); the wizard pickers feed them canonically but the Upload lane (raw JSON) could drift them → the same bare-row degradation class for feat-granted spells. Extension shape = add the fields to normalizeCharacterSpellList (census the exact shapes first — one may be a string, not an array). Code-side within the same utility; the ruling named the `spells` scope, so the extension is owner-adjacent.

## 🗑 Dead exports / zero-consumer code (delete + retire pins)

> **🗑 TIER CLOSED — CONTENT PRUNED (2026-12-15, SESSION 11 retroactive cleanup; standing practice, owner directive).** The tier's per-item PHASE PROGRESS/TRIAGE/STATUS stamp history (188 stamps) and its scattered item lines are PRUNED — recoverable via git history (the owner commits between sessions; `git log -p -- .opencode/plans/test-bugs-fix.md`... no: `git log -p -- .opencode/plans/test-maintain-backlog.md`). Program totals: fixpass#115–#294 (~159 landed deletions/demotions/conversions + ~21 STOP/zero-edit verdicts — census-first discipline held; ZERO wrong deletions); sweeps #17–#50 ALL GREEN during the tier. The milestone below (SESSION 8) is the authoritative record and supersedes the pruned per-session PHASE STATUS stamps. SURVIVORS: 3 🗑 lines carrying QUEUED-OWNER continuations are RETAINED in the Batch #220 final-flush section (owner-pending refactoring classes from the test-maintain kit queue fix#336S/363/364/366: helper-direct-import ×20 lanes · useWizardFeatBuffs additive twin · sp-note static-clone ×3 survivors) — the owner may ratify-delete or route-to-📌 at any time; nothing is blocked on them. The queue is otherwise EMPTY.
> **🗑 TIER EXHAUSTION MILESTONE (SESSION 8, 2026-12-15): fixpass#243-#294 = 52 dispatches — 50 LANDED (incl. family dispatches #270/#278, split verdict #280, the #289 (c)-report, and warm continuations #260/#288/#292) + 2 STOP-REPORTED zero-edit (premises falsified: #262 InitiativeEmptyState guard LIVE defense via the combatSummary-null first-commit window; #264 hexViewMath MAX_ZOOM clamp LIVE defense via the usePoiWeave height-unguarded viewport-degenerate rect) + ZERO wrong deletions across the tier. Sweeps #40-#49 ALL GREEN (10; latest #49: 3916 files / 36,335 tests / 0 failures; lint 0). The 🗑 queue is EMPTY: tail chain complete (#243-#279) + wire-vs-delete remainder complete (#280-#282) + every session follow-on discharged (#278/#283-#294) + PP125 owner-gated SKIP + PP124 tier-routed (⚠ :1458 decorative seed stamps / 📌 :1459 redundant guard / 📌 :1460 winding-linear) + the sibling trio 📌-routed (:1231). REMAINING PROGRAM (per the recorded go-ahead): ⚠ Cat1 FIX ALL (unlogged-refusals ×10+ families incl. #171-reclassified bonusAttacksHandler + guardianOfFaith/faithfulHound + #268's primalCompanionSpellShareService:64-67 silent-refusal candidate + #269's popup-only observation, injection-audit ×3, abilities-ARRAY ×3, ||-chain ×4, EA residual ×3, regenerateHandler lane-verification, ArcaneWard dead UI, tempHpBuffHandler wiring, seededCampaign PUT, maps.js:1614 + map-lane fallback sweep, case-strict triage list, #84 logFeatureRefusal facet, #222 antimagic DC-fallback half-line, the session-7 ⚠-tagged discoveries, #1458 decorative seed stamps) → ⚠ Cat2 FIX per no-fallback (NaN-GATE family minus the dropped member, useCustomHandlers twins, postCastHeal/massHeal healer-frame, checklistProgress, travel-hook {q,r} fixtures, #71 bare-.bonus siblings) → ⚠ Cat5 FIX ALL minus the two coverage-gap items → 📌 fix-all (the session-7 📌 cluster + the session-8 📌 observations: #246 test scaffolding, #251 stale refs, #253 cite drift, #262 comment sharpening, #264 usePoiWeave guard-tightening, #265 prototype-lookup hardening (owner cluster), #266/#267 doc prose, #271 WizardStepBasic comment, #272 isRoadConnectable degenerate pair + the 7-file handlePOIDrop mock-key trims, #274 blank lines, #275 memo-deps, #276 improvedBrutalStrike refs, #282 stale cites, #284 consumed-flag comments, #288 plan-doc cites, #293 polymorphService.test.js:46-48, the :1231 sibling trio, :1459/:1460 adjacentDungeonGenerator) → residuals (fix live code-side ones) → FINAL TALLY. Owner adjudications pending (do NOT dispatch): item-7 benefit-1 · #139 summonCreatureFromObject demotion (#293 re-confirmed LIVE at truePolymorphService.js:280) · item-9 radius veto · #140 server legs · #144 · #156 warMagic three · #177(a) · wire-vs-delete WIRING questions · #199 · #203 · #240 · #241 · #238 monsterJinx surface (PP125) · #289's updater-call question (the (c) residual) · the report-only observation cluster (PP167's list + this session's additions). **SWEEP #50: RUNNING NOW — the tier-exhaustion verification sweep. EDITS SINCE SWEEP #50: 0 — next sweep due after ~5 more fixes (⚠ phase cadence).**

## 📌 Deferred tidy-ups (post-queue)
> STRUCTURAL NOTE (fixpass orchestrator, 2026-12-14): mid-pass inserts stacked newer tier-tagged items in insertion order across the ⚠/🗑/📌 areas below — the in-text tier tag (⚠/📌/🗑) and "Cat-N class" markers are AUTHORITATIVE for phase routing, not the section header an item happens to sit under. Every item carries its fixpass stamp; grep the stamps for complete inventories.
- 📌 (fixpass#59 stamp, 2026-12-14) The 5e off-hand TWF+Druidic concat face (attackCalc.js:414, '+3 + +2') has NO suite-wide test pin — the concat-parse fix corrects it but carries no regression guard (the item's obligation named only the 2024 combine row, which was added). Owner parity call: add the off-hand row pin.
- ⚠ (fixpass#65 census, 2026-12-14, owner-triage class — client-side timestamp uniformity) 144 of 274 non-test `addEntry(` call sites in src/services/rules/spells/ + src/services/automation/handlers/spells/ lack a client-side `timestamp` (helpers.js:344/:394, counterSpellHandler ×5, polymorphHandler ×6, sleepHandler ×5, sleetStormHandler ×7, stinkingCloudHandler ×7, webAreaSaveHandler ×6, truePolymorphService ×5, ~20 more files; 3 spot-checked genuine). SEVERITY CONTEXT: server/routes/log.js:105-110 unconditionally overwrites `timestamp: Date.now()` on POST-lane rows (regression pin log.test.js:812 — server stamp always wins, client can't forge audit ordering), so the disk-level impact is mitigated; the gap is row-shape uniformity + any pre-POST consumer. The fixpass#65 module-idiom fix (castHex) was the filed 🔴 item; a fleet sweep of the other 144 warrants owner triage first (cosmetic-at-disk, not data-loss).
- ⚠ (fixpass#58 discovery, 2026-12-14, DATA-AUTHORITY class — owner ruling, COLLECT not fix) Earth Genasi subrace: its resistance types (Bludgeoning/Piercing/Slashing) live ONLY in the structured `damage_resistance` field that no prose extractor reads — the validation lane grants it nothing. Same class as the lane header's existing Dragonborn/Tiefling FLAG. Fixing it is a data-authority/design question for the owner (should prose extractors also read structured fields? or is the structured field the canonical 5e lane and the prose extractors preview-only?), NOT a tokenizer fix.
- ⚠ (fixpass#57 discovery, 2026-12-14, owner-call + latent candidates — resistance-tokenizer family residue) (1) featBuffService.js:23 `RESISTANCE_PATTERN = /(?:You have|You gain) resistance to (\w+)/i` — same single-token class; feat disk carries 8 "resistance to" hits but ZERO coordinated (grep-verified) → LATENT only; its test lane names the limitation ("firstWord", computeFeatBuffs.5e.test.js:376). Converge when the owner wants family uniformity. (2) applySubraceBuffs ROUTING BYPASS (raceBuffService.js:156-165): subrace `racial_traits` never reach the 5e resistance/proficiency prose tokenizers (raw push) — this is why the bug-list's Water Genasi wizard-flow claim mis-reproduced. Whether subrace prose SHOULD route through the tokenizers (or the structured damage_resistance field is the intended 5e canonical — the field already grants both types) is a DESIGN question for the owner; any future routing fix flips the Water Genasi pin's comment context. (3) resistancesValidation.js dead tokenizers (post-fix lines :85-86 Dragonborn subrace-trait, ~:106 addResistanceMatch, :292 collectLimits5e Dragonborn special case; class-immunity :191/:215/:241 — whitelist rejects all disk captures): risk-class only, converge with the no-legacy sweep if desired.
- ⚠ (fixpass⚠#314 reported follow-up, 2026-12-15, SESSION 12 — same fixture-hygiene class as the consumed #56 line, outside its dispatched edit set; category adjudication AT DISPATCH — the #314 lane is the template): NON-HOOK lanes carrying {q,r} mocks that contradict the documented {col,row} coordinate space (their SOURCES read .col/.row — HexMap.jsx:466,927 · hex3dScene.js:1381,1476-77 · usePoiWeave.js:104): HexMap lanes ×7 (HexMap.additional/arrival-toast/chrome-toast/load-rejected-toast/travel-toggle-adoption/weather-mount + HexMap3D) · useHexMapSSESync ×2 · useMapLoader ×2 · POIContextMenu ×2 · App.runtime-events.test.jsx:640-641 (eviction seeds — the values are never consumed as coordinates; low priority) · regenerateMap.test.js:119 (opaque pass-through — regenerateMap.js:26 never touches partyPosition; low priority) · ~9 server-route guard lanes ({q,r} as opaque guard pass-bytes — adjudicate whether guard lanes should mirror the true shape or stay opaque). EXCLUDED by design: hexMapUtils.test.js (legitimate AXIAL lattice math — not a travel-coordinate mock). The PP84 stamp carries the #314 classification table; its re-census is the starting inventory.
- 📌 (fixpass#49 stamp, 2026-12-14) Map-handlers.test.jsx:13-16 header comment still describes "ItemsPanel's null-players slip-through" as a live face (branch deleted by fixpass#49); test assertions (absent-key mount smoke) remain valid — comment-only refresh at the lane's next touch.
- ⚠ (fixpass#47 census, 2026-12-14, owner-call sweep candidates — no-legacy/unification class) (1) The `ability_use` lane `saveSuccess` is a FULLY LIVE SECOND convention: writers reactionSaveHealHandler.js:150,166 · relentlessRageService.js:214,230 · ElementalAttunementModal.jsx:134,312; consumer LogAbilityUseEntry.jsx:22-23; pin lanes LogMetamagicPool.test.jsx:157-182, reactionSaveHealHandler.test.js:378,416, relentlessRageService.saveResults/save-dismissed/errors.test.js, ElementalAttunementModal.npc-save/player-save.test.jsx. Unifying to saveResult would be its own dispatch (own renderer + pin set) — NOT covered by the LogRollEntry migration (#48). (2) MonsterCardHelpers.js:2896/:3091 + monsterSpellReflection.js:276 — dead-end `saveSuccess` RETURN fields nobody reads (MonsterCardModal:3074-3092 reads only popupHtml) — cosmetic cleanup candidate only. (3) saveProcessing.js buildSaveDamageLogData rows carry NO saveType/saveDc — SaveInfoBadge never renders on monster save-damage rows; stamping them during the #48 migration was considered and left OUT (minimal-migration scope; owner may want the badge parity as a follow-on).
- ⚠ (fixpass#46 discovery, 2026-12-14, Cat-1 class pending product call — auto-success prose lane) logService.js:47-51 `saveOutcomeLabel` (used at :125/:137) — the roll-row PROSE lane: 'soulstitch_auto_success' falls through to `String(saveResult)`, so log text renders the raw machine token "— soulstitch_auto_success" for those rows. Same family as the fixed badge face (fixpass#46 allowlist), different lane; whether the prose should read "SUCCESS" or an auto-flavored label is a PRODUCT CALL — dispatch after the owner weights in (or fold into the next logService touch). audioCues.js:255-258 checked: silence for the auto variant is DOCUMENTED INTENT (:296-300), pinned audioCues.test.js:136 — not a defect.
- (fixpass#45 stamp, 2026-12-14) 🗑 candidate: LogHpHealingEntry.jsx HealingEntry `|| entry.healingName` fallback — after the producer migration ZERO live log-row producers stamp `healingName` (it rides `healing-popup` EVENTS only, per the fixpass#45 census). Dead-branch removal candidate under the no-legacy/dead-code law — zero-consumer re-verify at current bytes before deleting; renderer cleanup, owner-visible copy unchanged.
- (fixpass#45 stamp, 2026-12-14) 📌 LogHpHealing.test.jsx:9-22 header comment still describes the pre-fix state ("both author `source`… filed as a SOURCE BUG"; "healingName leg… dead code pending that source cleanup") — stale after fixpass#45; comment-only refresh at the lane's next touch.
- (fixpass#44 stamp, 2026-12-14) stalkersFlurry.test.js:356-357 historical comment claims the migration "keep[s] oncePerTurn.js's legacy numeric read branches live" — stale prose (branches deleted by fixpass#44; test itself object-shape and green); comment-only touch at the lane's next pass.
- (fixpass#35 stamp, 2026-12-14) ElementalAttunementModal stale comments after the Thunder fix: .error-handling header (:9, :32-34, :59-61) still describes the Thunder dead-code as current; .elemental-data header (:49-52) "push is never applied"; .phase-flow header (:13) "Thunder dead-code pin"; .summary :300-301 inline "push is dead code"; .summary.test.jsx:49/:70 + .npc-save/.player-save headers :16-17 name the old "duplicate-clock FLAG test" (fixpass#34) — all comment-only, assertions pass unchanged.
- (fixpass#35 cosmetic stamp, 2026-12-14) ElementalAttunementModal failed-Thunder summary/processing row doesn't mention the push (result objects carry no `effect` field for push; renderer special-cases only speed_reduction) — cosmetic, owner-visible only.
- (fixpass#29 stamp, 2026-12-14) CharSpecialActions.featureChoice.test.jsx:105-108 — stale "SOURCE BUG (reported, not laundered)" comment above the CORRECT routing pin (:109 `expect(capturedPopup).toBe(result.payload)`) — the run2#1912/#1913 items are NOT-REPRODUCING (renderPopup object-face support predates the report); refresh the comment at the lane's next touch.
- (fixpass#27 stamp, 2026-12-14) spellCalc2024-advanced.test.js:8,10 stale header cites reference the two renamed base-lane faces by pre-fix names (comment-only); classRules2024.test.js:26-31 stale header note says the consumer reads `?.spellcasting` (retires WITH the 🗑 getHighestMajorLevel deletion); 13 sibling spellCalc2024-*.test.js mocks `getHighestMajorLevel: () => undefined` now inert (module no longer imported by spellCalc2024.js) — drop in a future sweep.
- (fixpass#23 stamp, 2026-12-13) saveOnlyHandler.js getDefaultEffects non-Stunning-Strike branch dead read (`auto?.effects?.fail?.[0]?.condition` — unreachable: getDefaultEffects only called when auto.effects is falsy); pre-existing, tidy at the lane's next touch.
- (fixpass#16 stamp, 2026-12-13) truePolymorphService.transforms.test.js:22-23 SHED LEDGER comment cites the retired PIN title "PIN: recast-overwrites-first-snapshot…" / "recast snapshot clobber" — comment-only staleness (no assertion depends on it); correct at the lane's next touch.
- CharCharacterAdvancement.jsx:37-44 inline styles on Choice rows/highlight — violates no-inline-styles convention (behavior correct; run2 #31).
- ShortRestModal.coverage.test.jsx rename candidate -> ShortRestModal.memorizeSwap.test.jsx (contents now CLA-226-only); base ShortRestModal.test.jsx:26 unimported rollExpression mock cleanup (pass #295; ✅ coverage:414 vacuous removed).

contextBuilder-cover deletion; grease wiring ticket; conditionMatches
extraction; Fast Hands dupes; relentless latch; massCureWounds spellAbilities
pin; prayerOfHealing:288 dupe; reactionBonusHandler.helpers inline-and-delete;
6-dead-predicates-one-commit; Sessions.jsx handleMoveLink→util refactor;
rulesFactory.test.js:436 + rules.getPlayerStats.test.js:305 toBeDefined()→
value-pins; reaction.test.js interception-pair shed (rec #2108);
infoBuilder.test-utils stale-fabricated alignment if it re-surfaces.

> Staleness note: the first two entries were completed by fix#73 (G12b: CharAdvancement scoped
> classes + ShortRestModal.memorizeSwap rename) — verify before acting on them.

## Pass run2#290 (TargetWithCheckboxesPopup.test.jsx)
- 📌 a11y design debt: base + TargetWithCheckboxes render clickable <div> rows (no button/checkbox role) — family forced to getByText; role pass would simplify. (pass #290)
  **QUEUED-OWNER fix#336S-p3 (a11y role redesign — clickable-div→button/checkbox role pass across popup family is an owner design call touching every consumer) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (a11y role redesign: clickable <div> rows in popup family remain an owner design call at current bytes; sibling fix#336S :423 FIXED resolved a DIFFERENT host (ShortRestButton mocks) — no resolution exists for this popup-family row; hold confirmed).**

## Pass run2#359 (useModalHandlers-flurry.test.js)
- 📌 design: useModalHandlers.js — CLA-144 confirm-flow triplicates result-handling (differ only in healingTarget arg); refactor candidate. (pass #359)
  **QUEUED-OWNER fix#336S (needs-owner-decision: confirm-flow still routes healingTarget variants (:220-235+); result-handling triplicate refactor is a design change to the modal handler core — owner call, not sweep-cheap).**
   **QUEUED-OWNER-big fix#362-reconfirmed (arbitration fork spelled out: triplicate is NOT one-field routing — handleFlurryOfBlowsConfirm tail (:248-277) and executeFlurryWithHealing (:279-309) both await handOfHarmSavePromises (:251-257/:283-289) while executeFlurryWithoutHealing (:311-333) OMITS that block; intentional-skip law (skip ⇒ all-harm routed via openHandTargets, saves not yet spawned) ⇒ fold 3→2 keeping WithoutHealing distinct, latent-omission ⇒ fold 3→1 with save-await canonical; either normalization changes confirm semantics of cross-pinned flows (applyFlurryOfBlows already defaults healingTarget=null, bonusAttacksHandler.js:535, so :235 field-routing is sibling-shape compliant TODAY) — modal-handler-core owner call)**
  **QUEUED-OWNER-CONFIRMED fix#366 (modal-handler-core arbitration: fix#362 reconfirmed stamp at :562 stands — save-await fork handleFlurryOfBlowsConfirm/WithHealing awaits (:251-257/:283-289) vs WithoutHealing omission (:311-333) un-adjudicated; zero bytes touched).**

## Pass run2#379 (WizardStepBackground.test.jsx)
- 📌 public/data/2024/backgrounds.json — OCR typos in descriptions (modicu1n/poweer/me1nories); cosmetic, report-only. (pass #379)
  **QUEUED-OWNER fix#336S-p3 (disk-data: public/data/** NEVER-edit territory — owner data pass) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (disk-data: public/data/2024/backgrounds.json OCR typos modicu1n/poweer/me1nories — NEVER-edit territory, owner data pass).**

## Pass run2#393 (WizardStepSpells.feature-touched.test.jsx)
- 📌 WizardStepSpells.jsx:41 vs :215/228/240 — banner gate (featNameMatches, object feats) wider than auto-open gate (string/f.index only): index-less object feat shows banner, never auto-opens.
  **QUEUED-OWNER fix#336S-p3 (behavior adjudication: banner-vs-auto-open gate mismatch is a live source-semantics change with pin flips — owner ruling at WizardStepSpells' own pass) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (behavior adjudication, live re-verified at bytes: featNameMatches :41-42 accepts object feats via .name; auto-open gates :219-240 match f===name||f.index only — index-less object feat shows banner, never auto-opens; unifying gates flips wizard-lane pins; fix#365 queued verdict stands).**

## Batch #164 flush (run2#679-#692, 2026-10-18)
- 📌 DATA public/data/monsters.json sphinx-of-valor roar_stages[1]: prose says Paralyzed repeats save at end of each turn but repeat_save:null (Androsphinx stage2 authors repeat_save) — prose/field inconsistency (#692)
  **QUEUED-OWNER fix#336S-p3 (disk-data: public/data/** NEVER-edit territory — owner data pass) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (disk-data: public/data/monsters.json sphinx-of-valor roar_stages[1] prose/field inconsistency repeat_save:null vs prose; NEVER-edit territory, owner data pass #692).**
- ACTIVE REC carried: ElementalAttunementModal.player-save flake (3x under parallel load) — root-cause at that lane's audit turn

## Batch #166 window (run2#708-, 2026-10-18)
- 📌 REC cross-file: add tiger Rend to handlePlainDamage.hitClause.test.js HIT_CLAUSE_ROWS (:224-282) — tiger landing unpinned in owner lane (#715)
  **QUEUED-OWNER fix#336S (owner-decision: HIT_CLAUSE_ROWS :224-282 has no tiger row on disk; adding needs the tiger disk stat-envelope fixture — test-data addition owned by that lane's turn).**
  **QUEUED-OWNER-CONFIRMED fix#366 (BI-adjacent hold law: handlePlainDamage.hitClause lane sits in the frozen hitClause/BI region; HIT_CLAUSE_ROWS lacks a tiger row — test-data addition of the tiger disk stat-envelope fixture is owner call #715).**
- 📌 REC cross-file: repeatSaveService.test.js vs saveProcessing.save-margin-rider.test.js deep-fail/strip-keep cycle overlap — consolidate roller branches into repeatSaveService at their turns (#713)
  **QUEUED-OWNER fix#336S (owner-decision: deep-fail/strip-keep cycle consolidation spans two hosts (hooks+services) — cross-lane refactor, both live).**
   **QUEUED-OWNER-big fix#362-reconfirmed (architecture-at-bytes: no shared helper absorbs both hosts — services/repeatSaveService.js cycle = SUCCESS→strip / FAIL→keep te channel: stripTe :34-40, stripCondition :42-49, endRepeatSaveOnSuccess :74-79, called at :119 `if (success) await endRepeatSaveOnSuccess(...)`; hooks/saveProcessing.js cycle = GRANT-on-deep-fail margin rider :851-897: `const margin = context?.saveMargin; ... if ((saveDc - saveTotal) < margin.failsBy) return; const condition = margin.also;` :868-871 + rounds:600 clock — save_margin/margin.failsBy concept has ZERO occurrences in repeatSaveService.js, and saveProcessing.js:826-831 ALREADY forwards row.repeat_save.effect to grantRepeatSaveEffect, so the overlap is cycle vocabulary across two different channels; consolidation = moving production margin-rider into the te channel — cross-host refactor owned by both lanes' passes)**
  **QUEUED-OWNER-CONFIRMED fix#366 (architecture hold, dedup to fix#362 reconfirmation at :769: no shared helper absorbs both hosts at bytes — repeatSaveService.js te-channel stripTe/stripCondition :34-49/success-terminal :74-79/:119 vs saveProcessing.js margin-rider :851-897 (save_margin/failsBy vocabulary ZERO occurrences in repeatSaveService); cross-host consolidation owner-owned).**
- 📌 REC suite-wide: 40+ sibling boilerplate mocks getAbilitySaveModifier:()=>0 — real leaf pure+mock-free proven at #765; unmock candidates
  **QUEUED-OWNER fix#336S-p3 (shared mock-kit extraction — multi-lane boilerplate collapse, owner batch scope) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (mock-kit: 40+ sibling getAbilitySaveModifier:()=>0 boilerplate mocks — shared mock-kit extraction, owner batch scope).**
- 📌 REC: spell-attack.test.jsx (MA-0033) ~100-line mock template duplicate of scorching-ray — shared mock factory in MonsterCardModal.test-utils.js dedupe candidate (#767)
  **QUEUED-OWNER fix#336S-p3 (shared mock-kit extraction — multi-lane boilerplate collapse, owner batch scope) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (mock-kit: spell-attack.test.jsx ~100-line mock-template duplicate of scorching-ray — shared mock factory in MonsterCardModal.test-utils.js extraction, owner batch #767).**
- 📌 REC cross-file: RoadLayer.test.jsx:7-94/:140-155 wholesale vi.mock(hexMapUtils) + descriptor-null cases + memoization call-count tests — same oracle/zero-mock + memo-identity cuts per #813/#791/#796 discipline at its own turn (#813)
  **QUEUED-OWNER fix#336S-p3 (shared mock-kit extraction — multi-lane boilerplate collapse, owner batch scope) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (mock-kit: RoadLayer.test.jsx :7-94/:140-155 wholesale vi.mock(hexMapUtils)+descriptor-null+memoization call-count collapse per #813/#791/#796 discipline — shared mock-kit extraction, owner batch scope).**
- 📌 REC cross-file: target-effect-removal.test.jsx:104-119 14-effect it.each all traverse identical removeTargetEffect predicate — trim to ~4 reps (sanctuary/banishment/forcecage findResolved/slasher_enhanced_critical compute-override) at its own turn (#825)
- 📌 REC cross-file: EffectAdder.effects-config.test.jsx :47-55 creature-name census superseded by creatures byte-exact census (#857); ability field toContain('wis') could upgrade to toEqual per #856 census
- 📌 REC: consumeGuardianProtectionAcBonus MA-1463 (attackPostProcessing) has NO unit lane — its own ticket lane when queued (#932); REC PlacedItems-localhost-rendering-2.test.jsx:50 redundant w/ #930 localhost legs (#930)
- 📌 REC cross-file: weakening-breath lane trim keep-low byte (base owns #938) at ITS turn [now queued NEXT]; useLoggedDiceRollAttack.misc-effects 'no lucky when forcedMode set' dupes feats-of-chaos #936 rows 4/5 — feats cited owner, trim misc-effects at its turn (#938)
- 📌 suspect spell.js:82 dragon_companion hardcodes noConcentration:false while free_spell:22 reads auto.noConcentration — pinned as-is drop-pin #960; summonSpiritHandler.js:366 ||10 despawn-clock + :304 1_minute mislabel confirmed earlier #951
  **QUEUED-OWNER fix#336S (owner-decision: spell.js:82 pin-as-is stands (#960); summonSpiritHandler.js:271-274 hour->rounds recipe (:274 n*600) + :304 '1_minute' label are game-clock semantics under owner §no-timers review — architecture, not this lane).**
  **QUEUED-OWNER-CONFIRMED fix#366 (disk-adjudication semantics, NOT dead field: dragon_companion builder-out noConcentration:false spell.js:82 is live-pinned — spell.test.js :83/:123 toEqual full-shape pins include it and :301-305 pin declared-true DROP as custom-drops law (header :20); a cheap-delete would flip full-shape pins, no dead-by-census path; free_spell:22 read-asymmetry owner semantics, #960 pin-as-is stands; summonSpiritHandler clock legs separate no-timers lane).**
- 📌 REC cross-file: six duplicate NdM stub parses (bonuses-basic/featureDamage/weaponHitBonuses/automationBonuses/frenzy/genericSteps) -> shared diceStub.js helper at their turns; fidelity pinned @diceRoller #1072
  **PARTIAL-EXECUTED + KIT-HOLD fix#363: within-lane fold DONE — attackRollDamageSteps-featureDamage.test.js carried THREE byte-identical NdM parse preludes (:31/:46/:62 pre-pass), folded to one factory-local parseNdM helper inside vi.mock (roller tails verbatim incl. maximizer '0'-guard asymmetry + 6-vs-12 fallbacks; 4-lane family 78 green); cross-file diceStub.js = shared mock-kit per pass-3 kit law (same class as mockServices-prelude-kit row) => QUEUED-owner RECONFIRMED; genericSteps lane retired #1064 so family is 5 not 6**
  **QUEUED-OWNER fix#336S-p3 (shared mock-kit extraction — multi-lane boilerplate collapse, owner batch scope) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (kit-half hold reconfirmed: intra-lane half EXECUTED fix#363 per :1094 (three byte-identical NdM preludes folded to factory-local parseNdM); cross-file diceStub.js shared mock-kit across the six lanes remains owner batch).**
- 📌 monsters.json vrock Stunning Scream: damage_dice_primary 3d6 but NO damage_type_primary (Thunder in prose only; banshee carries field) — consumers reading field get undefined (#1083)
  **QUEUED-OWNER fix#336S (disk-data: public/data/monsters.json damage_type_primary absent on vrock row — NEVER-edit territory, owner data pass #1083).**
  **QUEUED-OWNER-CONFIRMED fix#366 (disk-data re-verified at disk bytes today: vrock Stunning Scream keys carry damage_dice_primary but NO damage_type_primary — NEVER-edit territory, owner data pass #1083).**
- 📌 lair chip/modal suites (MonsterCardModal.lair-sand-cloud/darkness/insect-cloud + 4 SaveAttackAoeModal.lair-*) repeat zone-arm/picker shape per monster — collapse to one-representative-per-affordance + data-driven ITS turns (#1099)
  **QUEUED-OWNER fix#336S (needs-owner-decision: suites alive on both sides of the border — SaveAttackAoeModal.lair-[darkness/sand-cloud/zone] in-territory + MonsterCardModal.lair-[names] out-of-territory; one-representative-per-affordance collapse spans two territories and is owner's sequencing call; note lair-zone is a third sibling beyond the rec's 4).**
  **QUEUED-OWNER fix#363 RECONFIRMED (in-territory half ALREADY distinct: SaveAttackAoeModal.lair-[darkness/sand-cloud/zone] are 3 different affordances 2-3 its each, headers cite the owner split, no in-lane dupe to fold; the per-monster repeats live in MonsterCardModal.lair-* out-of-territory card lanes — one-representative-per-affordance spans two territories + lair-zone third-sibling, owner sequencing call, zero bytes touched)**
  **QUEUED-OWNER-CONFIRMED fix#366 (two-territory owner sequencing, dedup to fix#363 reconfirmation :1132: in-territory SaveAttackAoeModal.lair-[darkness/sand-cloud/zone] already distinct 2-3 its each with owner-split headers; per-monster repeats live out-of-territory in MonsterCardModal.lair-* — collapse owner's call, zero bytes touched).**
- 📌 ma1948/ma1916/ma1924/ma1932/ma1940/ma1970 pre-template truth-table recheck flagged @ma1996 (#1125R) — all already folded #1118-#1122, verify-only on any touch; DC24+"5-6" 9-row twin pool documented @ma1996 header

## Batch #197 flush (run2#1211-#1225, 2026-10-20)
- 📌 evasionUtils.js:60-62 matchesSaveType byte-identical clone of applyDamage.js:118-122 hasEvasionForSave — reuse candidate (#1214)
  **QUEUED-OWNER fix#336S (owner-decision: reuse-swap to applyDamage.hasEvasionForSave (:118) has signature nuance — matchesSaveType takes pre-normalized arg; cross-file dedupe owed at #1214 owner pass).**
  **QUEUED-OWNER fix#363 RECONFIRMED-with-DIFF (rec's 'byte-identical' stale at current bytes: applyDamage.hasEvasionForSave :118-122 takes RAW saveType, normalizes internally + length-guard; evasionUtils.matchesSaveType :60-62 takes PRE-NORMALIZED arg, unguarded — swap needs signature alignment + caller audit across two production files = cross-file kit, out-of-reach by task law (evasionUtils-shared cross-file-hold); zero bytes touched)**
  **QUEUED-OWNER-CONFIRMED fix#366 (cross-file kit, dedup to fix#363 RECONFIRMED-with-DIFF :1262: rec's 'byte-identical' stale — applyDamage.hasEvasionForSave :118-122 normalizes RAW saveType internally + length-guard, evasionUtils.matchesSaveType :60-62 takes PRE-NORMALIZED arg unguarded; swap needs signature alignment + caller audit across two production files, #1214 owner pass).**

## Batch #198 flush (run2#1226-#1238, 2026-10-20)
- 📌 rec abilityCalc2024.test.js same bespoke-shape table fold (DONE #1232 ✓); default-STR/×1.5 rows live in abilityCalc twin, move if carryingCapacity audited (#1231)

## Batch #202 flush (run2#1284-#1298, 2026-10-20) — effects domain CLOSED (15 lanes)
- 📌 FAKE/WEAK HARVEST (fixed at files): vacuous GTE(0) x2 + not.toThrow async (#1298), indistinguishable +1 regenerate tick (#1296), order-dependent caster-mismatch leaks x2 (#1286), never-asserted buff strip (#1291), bare some()/length>0 waves (#1290/#1294/#1295), clearAll-masked dispatch 4 vacuous toHaveBeenCalled (#1287), trivially-empty gates (#1297)

## Batch #204 flush (run2#1314-#1328, 2026-10-20) — shortRest family CLOSED + turnStart seam consolidated; 1 file DELETED (#1321)
- 📌 ACCIDENTAL-PASS MOCK-SURFACE CLASS x2 found+fixed: 4 real modules running unmocked in draconic-incapacitated (#1327), REAL dice roller transitively live in dread-ambush via unmocked constrictGrappleService (#1328) — canon: mock surface = real import set 1:1, verify against source imports

## Batch #205 flush (run2#1329-#1342, 2026-10-20) — turnStart seams closed + features/ folder OPENED (first 10 lanes)
- 📌 ACCIDENTAL-PASS CLASS now 5 fixed: constrict+diceRoller real (#1329), whirlwind+constrict real (#1330), whirlwind+constrict real again (#1330 dup-lane), constrictService real diceRoller transit (#1328 pre-batch), 4 unmocked modules (#1327); + test-the-mock SWEEP class (#1332); + mock theater buildSaveDc (#1336); + VACUOUS replace #1340; features canon: mock 1:1 real imports mandatory — audit method copied per lane, conclusions not
- 📌 rec contextBuilder-sync.passives:418/:431 near-dup arrays placement (#1342); rec bane base prune (sp011 twin owns composed #1335) — DONE via #1336 sentinels
- 🔁 turnStart seam map COMPLETE: base #1283, _additional #1324, innerRadiance #1325, constrict-pre-guard #1326, draconic-tick #1327, dread CLA-100 #1328, expeditious #1329, infernal #1330, resistance-PRODUCER #1331, zone clock #1332

## Batch #206 flush (run2#1343-#1355, 2026-10-20) — enchantment/dominion family mapped+closed (13 lanes)
- ⚑ app-invented injury-advantage proxy currentHp<maxHp vs RAW 'you or allies fighting it' — pinned-as-is in charmMonster/dominateBeast/dominateMonster copies (#1343/#1354/#1355)
- ⚑ advantage:undefined leak (target missing from initiative rows -> envelope carries undefined not false) dominateBeast service:21 + dominateMonster same shape (#1354/#1355); refund popup lies when runtime slot null & guard skips (beast only) (#1354)
- 🔁 enchantment family SEAM MAP complete: trigger(s)/handler(s)/utils/confirm split recorded per-lane in headers (compulsion x3, charm x2, dominate x3 + cockatrice ladder + compelledDuel + deathWard interceptor + confusion producer)

## Batch #207 flush (run2#1356-#1369, 2026-10-20) — features/ protection/domination cluster closed (14 lanes); 1 marker incident fixed
- ⚑ friendsService: recordFriendsCast BEFORE executeHandler — failed casts burn 24h cooldown; concentrationDc verbatim-dup of expeditiousRetreatService.js:27; double-dot log :76+:81; cross-ruleset gate applies 2024-only checks to lv1 5e (#1367)
- ⚑ fleshToStoneService.js:7 terminal DC omits casting-ability modifier (near-dead: triggerSpells supplies spellSaveDc); faerieFire disk save:null vs hardcoded DEX parity rec; expeditiousRetreat prof||2 coerces real prof 0 (benign lv1); fearService prof-chain; dominance quirk trio person-vs-beast divergence (injury-proxy retired person-side only) (#1360/59/62/56)
- 📌 MARKER INCIDENT #1361: subagent stamped '// AUDITED...' variant — orchestrator corrected to canonical '// @maintained-by-ai' line 1, re-verified green. Canon re-stated in every future prompt: ANY variant stamp voids the pass.
- 🔁 disk-parity GOLD method: read BOTH rulesets' rows every lane — 4 findings/this batch (forcecage divergence REAL, foresight parity holds, globe rename FALSE alarm, falseLife fallback drift)

## Batch #208 flush (run2#1370-#1383, 2026-10-21) — features/ restorative+holy cluster CLOSED (14 lanes)
- ⚑ quirk ledger adds: proficiency||2 x2 more data-points (heal :74-class, holdMonster :9, inspiringSmite-free, hypnotic throws-not-coerces spectrum now: bane||2 / heal||2 / holdMonster||2 / imprisonment||2 / holyAura-NaN / hypnotic-THROW — six-way coercion census now pinned); :0-chains hypnotic :70 + mageArmor n/a + imprison 2-row; chokepoint inline-dup #1357: cloakOfShadowsHandler+turnStartEffects inline-strip vs invisibility export, inspiringSmite :19 inline-dups usesSpellSlot (3 live importers), mageArmor header-claim behavioral-not-literal

## Batch #209 flush (run2#1384-#1397, 2026-10-21) — features/ mass/heal/companion cluster closed (14 lanes)
- ⚑ rayOfEnfeeblementService.js:6-14 STRUCTURAL: metaCtx never attached -> handler :29 metamagicHeighten permanently falsy via this forwarder (#1397)
- 📌 FAKE-CENSUS #1389: 3 vacuous it.each rows (ignored case-objects, re-ran hardcoded name) — guard untested; repaired. Claimed-pin audit method active: #1394/#1396 verified claimed pins EXIST (method working both directions)

## Batch #210 flush (run2#1398-#1411, 2026-10-21) — features/ regen+relentlessRage+revivify+roar clusters CLOSED (14 lanes)
- ⚑ house-quirks new members: 5-arity inert skipSync repeatSave:38 (+targetEffectDefinitions:1510 consistent pattern) (#1405); unanchored-regex swallow class (helpers :33) (#1402); dual-producer death-keys race modal-vs-service (#1400); saveResults ONE-writer reconciliation (:194) corrects earlier two-writer maps (#1403)
- ⚑ chokepoint: regenerate turnStart inline-computes ALL regen ticks, service never imported = chokepoint-FICTION reconfirmed (#1398); roaring modal inline ctx cited (#1410/11)

## Batch #211 flush (run2#1412-#1425, 2026-10-21) — features/ spell-queue cluster CLOSED (14 lanes, s->w alphabetical span)
- ⚑ #1378 chokepoint inline-dup new members: useAreaEffectHandlers.js:110 byte-identical stinking-cloud envelope (#1421); core-handlers UI info-builder smite shape (#1418 benign); modalSpells.js:231 silence-cast dup (#1413 drift-pinned)

## Batch #212 flush (run2#1426-#1439, 2026-10-21) — wardingBond x6 CLOSED + zone-engine quad mapped + rules-root ticket trio (MN-020/FT-046/Hunter's-Prey) CLOSED
- ⚑ quirk-class NEW members: te-source-blind arrival-order tes[0]-wins (whirlwind #1432, joins #1295/90/31); curly-vs-straight apostrophe gate decoy class (hunterPrey #1439 + tashas #1423); tie->Strength >= silent-precedence (hunterPrey :19); optimistic-log-vs-stranded-store (#1428 joins #1382); fake-thenable-mis-model stub class retired x3 files (#1428/29/30)

## Batch #213 flush (run2#1440-#1453, 2026-10-21) — rules-root + rules/spells/ clusters CLOSED (14 lanes incl MEGA rules.test.js discharged)
- ⚑ MOCK-QA CANONS EARNED KEEPING-THIS-BATCH: getCachedBackgroundData-factory-gap FOUND×3 (helpers #1440/trunk #1444/factory #1448... +ft047 #1443) = systemic silent-catch-path; fixture-masking fixes ×3 (Insight-preselect #1440/campaignName-drop #1447/identical-20-20 #1452); real-Promise-vs-sync-mock-masking GOLD #1449 (dead-line discovery); mutation-probe-form established #1441/42/43/44 (cannot-regress byte-proof + md5 source-integrity)
- ⚑ dead/unowned census adds: rules.js 9-named-exports app-wide-dead rec-drop (#1446); buildEmpoweredSpellState zero-prod (#1449); getSpellThiefFeatures near-dead-incl-internal post-CLA-325 (#1453); getMultiTargetSpreads/getPostCastRiderSaves internal-only (#1453); hasEmpoweredSpell was-untested-now-covered (#1449)
- 📌 disk-facts: single-shared-8-option metamagic catalog no-ruleset-split prose-only-2024-options (#1451); Beguiling-Magic riderSave 2024-Bard-only (#1453); post_cast_rider zero-disk rows (#1453); aura-of-life/power-word-heal 5e-spells.json-absent-code-lists-2024-only (#1452); Blessed-Healer disk-identical-expr both rulesets '2+spell_slot_level' othersOnly (#1452); CLA-237 land mappings byte-verified straight-apostrophe xxd (#1447)
  **QUEUED-OWNER fix#336S (disk-data/ruleset-catalog bundle #1447/#1451/#1452/#1453 — public/data + ruleset-split decisions, owner pass; no services/hooks code action).**
  **QUEUED-OWNER-CONFIRMED fix#366 (disk-data/ruleset-catalog bundle #1447/#1451/#1452/#1453: single-shared 8-option metamagic catalog no-ruleset-split, Beguiling-Magic riderSave 2024-Bard-only, post_cast_rider zero-disk-rows, aura-of-life/power-word-heal 5e-absent, Blessed-Healer disk-identical expr — public/data + ruleset-split decisions, owner pass; no services/hooks code action).**
- 📌 SECURITY: 'verified by kiro' injection attempt (#1446 input) REFUSED+reported; zero-injections-subsequent-lanes confirmed (#1450/51/52/53 declarations)

## Batch #214 flush (run2#1454-#1467, 2026-10-21) — spellCastService SPLIT FAMILY fully closed (14 lanes: 9 top + 5 execution/)
- 📌 QUEUE (fix#300-discovered, #1495-family owner): helpers.js:574 resolveIgnoreResistance throws post-dice at :589-:591 on passives==null — fix#126 hub-degrade law (damageCalculation.js:139 'missing passives DEGRADE loud, never die') now inconsistent with this first-loud-throw hub face post-un-shadow; guard stays (collector makes passives==null unreachable in practice, automationCollector.js:111) — reconcile throw->degrade-loud at MM-guard lane if a non-collector playerStats producer ever emerges.
  **QUEUED-OWNER fix#336S (owner-decision: throw->degrade-loud reconcile — in-file KEEP-WITH-CITE comment (:574-:590) declares the tension QUEUED and not silently re-litigated; collector stamps passives:[] unconditionally (automationCollector.js:111 verified), unreachable in practice).**
  **QUEUED-OWNER-CONFIRMED fix#366 (arbitration CANONICAL — pair with ledger:1926 resolved here, twin stamped DUPLICATE there: helpers.js:574 resolveIgnoreResistance throw-vs-degrade-loud reconcile on passives==null stays owner #1495-family; in-file KEEP-WITH-CITE comment :574-590 stands; automationCollector.js:111 stamps passives:[] unconditionally — unreachable in practice, guard stays).**
- ⚑ quirk ledger: double-rollDamage-auto-miss (#1462); log-creatureName=globe-source (#1466); stance_refused-fallback-bytes (#1466); heal-log-spellLevel0-from-null (#1462); decorative-unparseable-summary-roll-discarded (#1456); generic-vs-missile-spellLevel-log-split (#1456); auto-miss-hook-seam-order-pinned (#1467)
- 📌 FIXTURE-INTEGRITY-WIN LEDGER (this batch's theme): fabricated-shape purge x5-lanes: fake-Fireball-relying-on-silent-fetch-failure (#1462 GOLD), lowercase-'dex'-dc-fabricated (#1464), 5e-Grease-array-vs-object-shape (#1464), fabricated-Cure-Wounds-'max'-replaced-first-real-Resurrection (#1464), Fear-automation-object-vs-array (#1457), regenerate-stripped-envelope (#1455); dead-mock paths x2 (../../../rules #1433, ../../../../services #1467); phantom-module-mock deleted (#1464); matcher-purge-grep-proof standard newly applied (#1464 zero-bare-positives documented)

## Batch #215 source-bug flush (run2#1468-#1482, execution/ damage+early-chain+helpers family)
- ℹ helpers.js:165-169 DC=10+cast-slot-level documented as deliberate design vs RAW spell-level — not logged as bug (#1478)

## Batch #216 source-bug flush (run2#1483-#1501, savePath-family close + spellResolution trio)
- NOTE #216 discipline breach: boundary check ran 19 lanes after #215 not 15 — corrected, cadence reset (next due 15 lanes after #1501); record so post-compaction resumes honest counting.

## Batch #217 source-bug flush (run2#1502-#1516, helpers family CLOSE + spellPreparation family OPEN)
- fixcheck341 ADJUDICATED GREEN (50th consecutive): full suite 2758 files / 30,762 pass / 3 expected-fail only (orchestrator-relayed lane log at sandbox tmp after lane died mid-report); eslint clean on spellPrep+spells lanes; certifies fix#341 isFreeCast list-derived + Favored-Enemy capped symmetric restore.
- 📌 public/data/classes.json 5e Warlock L15 prose defect 'Choose one 6th- level spell' (RAW 8th; service gates off level, no impact) (#1515)
  **QUEUED-OWNER fix#336S-p3 (disk-data: public/data/** NEVER-edit territory — owner data pass) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (disk-data: public/data/classes.json 5e Warlock L15 prose 'Choose one 6th- level spell' vs RAW 8th — service gates off level, no impact; NEVER-edit territory, owner data pass #1515).**
- ℹ Spell Breaker casting_time guard benign-if-removed (same literal); idempotence mutant coverage noted (#1514)

## Batch #218 source-bug flush (run2#1517-#1531, spellPreparation family FULLY CLOSED + spellValidation + trackedResources)
- 📌 trackedResources.js:202/:316 — darkOnesLuckUses + _Star_Map_freeCastCount computed but ABSENT from ALL_TRACKED_RESOURCES (would shadow server-only pre-seed) (#1531)
  **QUEUED-OWNER fix#336S (owner-decision: absence from ALL_TRACKED (:4) confirmed live (:202/:347) — adding keys changes store-filter semantics at :450 for two server-seeded pools; owner ruling #1531).**
  **QUEUED-OWNER-CONFIRMED fix#366 (product-decision, NOT dead code — census: computed at trackedResources.js:217/:381, consumed live by CharClassFeatures.jsx:698 (darkOnesLuckUses TrackedResourceInput) + :305 (_Star_Map_freeCastCount TrackedResourceInput) and CharSheet.handlers.js:425 (darkOnesLuckUses decrement); gap deliberately pinned in-lane trackedResources.test.js:213 computedOnly + :461 override-not-blocked + subclass :221/:240/:374 gap-pinned — adding registry keys changes store-filter semantics at :450 for two server-seeded pools, owner ruling #1531).**

## Batch #220 (final flush, run2#1547-#1549 — QUEUE COMPLETE 2682/2682)
- 📌 server-flush (fix#307 queue): campaigns-changedata.js:59/:102/:114 — three error-text signpost clauses name retired storage.getProperty/setProperty APIs (dead-exports gone; error messages still accurate-but-listing-retired-examples); refresh-at-server-lane-own-turn; 45-test-factory-vi-mock-pin-flush optional-cosmetic-inert-proved.**
  **QUEUED-OWNER fix#336S-p3 (server-owned file server/routes/campaigns-changedata.js — error-text signpost refresh owed at server lane's own turn; bytes :59/:102/:114 confirmed still naming retired APIs) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (server-owned: server/routes/campaigns-changedata.js :59/:102/:114 error-text signposts still name retired storage.getProperty/setProperty — NEVER-server region this sweep, refresh owed at server lane's own turn).**
- 📌 youtubePlayer.js:52/:60/:66 defensive guards unreachable given queue-clearing invariants — owner cleanup candidates (#1549)
  **QUEUED-OWNER fix#336S (owner-decision: guard removal depends on queue-clearing invariants holding through future edits — owner cleanup candidates #1549, keep until owner cuts).**
  **QUEUED-OWNER-CONFIRMED fix#366 (owner-cleanup call: youtubePlayer.js :52/:60/:66 defensive guards' removal depends on queue-clearing invariants holding through future edits — keep until owner cuts #1549).**
- 📌 equipment.json Heavy Crossbow properties still lack "Heavy" (PHB Ammunition/Heavy/Loading/Two-Handed) — fix#90 sanctioned Light-removal only; add Heavy at owner data pass after confirming no consumer depends on its absence. (fix#90 census)
  **QUEUED-OWNER fix#336S-p3 (disk-data: public/data/** NEVER-edit territory — owner data pass) (pass-3 final discharge sweep, 2026-10-23)**
  **QUEUED-OWNER-CONFIRMED fix#366 (disk-data: public/data/equipment.json Heavy Crossbow properties still lack 'Heavy'; fix#90 sanctioned Light-removal only — add at owner data pass after confirming no consumer depends on absence).**
- ⚠ empowered-evocation negative-INT residual class x2 (fix#162 census): attackRollDamageCalc.js:77 unbaked-fallback re-floors >0 (PINNED by owner #1027 — needs owner arbitration NOT silent flip), SaveAttackAoeModal.jsx:552/:569 same >0 class report-standby. Primary lane subtracts end-to-end post-fix#121/#162. (fix#162)
  **QUEUED-OWNER-LIVE fix#350-refresh (re-verified at current bytes 2026-10-24: attackRollDamageCalc.js:76-77 'empEvocMod > 0' re-floor LIVE — OWNER-DECISION-FROZEN per #1027, no silent flip, zero edit; ADJUDICATION half stays open: bytes prove the DIVERGENCE not the ruling — the two upstream producer lanes are already signed (`!== 0` at useAttackDamageResolution.js:146 and postCastRiderService selector verbatim) while this consumer step floors and the negative append is pinned honest at attackRollDamageSteps-damageRolling.test.js:169-185; flipping >0->!== 0 or ratifying the floor = owner call; queue pointer stamped in cla120 lane header; SaveAttackAoeModal.jsx:552/:569 same class report-standby).**
  **QUEUED-OWNER-CONFIRMED fix#366 (owner-pin: attackRollDamageCalc.js:76-77 'empEvocMod > 0' re-floor OWNER-DECISION-FROZEN per #1027, no silent flip; SaveAttackAoeModal.jsx:552/:569 same-class report-standby; fix#350-refresh :1868 bytes re-verified — adjudication half awaits owner).**
- ⚠ DATA Adult Bronze Dragon Spellcasting DC-arithmetic stale (fix#173 census): authored DC 17 vs 8+PB5+CHA5=18, prose +10-to-hit matches CHA — pb/CHA/DC vertex stale, adjudicate at own turn (save_type NOT contradicted).**
  **QUEUED-OWNER-LIVE fix#337S (LIVE DATA: monsters.json Adult Bronze Dragon bytes hold spell-save 'DC 17' AND breath 'DC 19' tokens — authored-vertex staleness (8+PB5+CHA5=18 vs 17) open; public/data/** edits OWNER-only by constraint + ability-score-table cross-check owed; save_type NOT contradicted; row self-defers 'adjudicate at own turn').**
  **QUEUED-OWNER-CONFIRMED fix#366 (disk-data: Adult Bronze monsters.json spell-save 'DC 17' + breath 'DC 19' tokens hold authored-vertex staleness vs 8+PB5+CHA5=18; public/data edits OWNER-only + ability-score-table cross-check owed at own turn; fix#337S LIVE verdict :1880 stands; save_type NOT contradicted).**
- ⚠ OWNER-LANE paralyzingBreathService:161 escalate-still-stamps-paralyzedRounds??10 (vestigial numeric surviving rehydrate): apply fix#127 canonical rounds:Infinity+until:combat + retire :20 DEFAULT + SaveAttackAoeModal:816 forward until + lane-pins-flip (:85/:102/:177/:201/:357) — exact bytes in fix#174 report; sleep/weakening sibling numeric clocks same-class-companion. (fix#174 producer-done-half)
  **QUEUED fix#349 (census-complete, RETAINED-CITED: rounds field IS consumed by the expiration machinery — readers BY census (non-test): paralyzingBreathService.js:288 stagedEffect.paralyzedRounds -> escalateToParalyzed param -> :216 addExpiration({rounds}) -> expirationQueue.js:23 expiryRounds = rounds ?? Infinity -> processExpirationList :43-:64 matures the numeric clock at appliedRound+rounds (the CLA-334 1-minute=10-round auto-success clock itself); display readers SaveAttackAoeModal.jsx:797/:1259 minutes-fmt; stamps: stageEffect :113 + SaveAttackAoeModal.jsx:816 forwarder; live-proof pins: paralyzingBreathService.test.js :192 te key-set + :249/:368 escalation expiration payloads carry rounds, MonsterCardModal.paralyzing-breath.test.jsx #755 contrast pin PROVES rounds:10 matures at appliedRound+10 — deleting the stamp would DELETE the auto-success clock (behavior change), so NOT vestigial; the fix#127 canonical rounds:Infinity + until:'combat' + :20 DEFAULT retirement + modal:816 forward + lane-pin flips :85/:102/:177/:201/:357 remain the fix#174 OWNER-LANE policy conversion — row stays QUEUED with this census as evidence).**
  **QUEUED-OWNER-CONFIRMED fix#366 (#174 owner-lane NO-CLOCK-policy hold, dedup to fix#349 RETAINED-CITED :1882: paralyzedRounds IS consumed by expiration machinery (:288 stagedEffect -> addExpiration :216 -> expirationQueue.js:23 rounds ?? Infinity -> processExpirationList :43-64); canonical rounds:Infinity+until:combat flip + retire :20 DEFAULT + SaveAttackAoeModal:816 forward + pin-flips :85/:102/:177/:201/:357 = owner game-clock lane per fix#174 report).**
- 🗑 helper-direct-import-in-consumer-lanes class x20 (fix#271 census): saveProcessing.{euphoria-breath:74,exhaustion:71,speed-half:18,ma0875-thp-grant:74} + SaveAttackAoeModal.{weakening-breath:101,speed-zero,speed-reduce,demilich-howl,kraken-toxic-ink,crackling-wave,cold-gale} + monsterLairActions:42 + solar-slaying-bow-dc-success:26 + MonsterCardModal.{legendary-uses-x2,cockatrice-bite} et al — convert-to-literal-per-fix#271-derivation-law at own turns (owners exist all MonsterCardHelpers.*).**
  **QUEUED-OWNER fix#336S (needs-owner-decision: class live across 3 territories — 8+ in-territory SaveAttackAoeModal.[name] lanes still import MonsterCardHelpers directly (cold-gale:84, crackling-wave:86, demilich-howl:82, kraken-toxic-ink:87, ma2059:27, ma2063:31 et al); convert-to-literal law is owner batch call; cited weakening-breath:101 line-no now stale).**
  **QUEUED-OWNER fix#363 RECONFIRMED (class x20 live across 3 territories AT current bytes; convert-to-literal per fix#271 derivation law spans ~20 lanes batch = owner kit call, judgment-split hold law applies; owners exist all MonsterCardHelpers.*; no in-territory single-lane fold available inside this batch's file list; zero bytes touched)**
  **QUEUED-OWNER-CONFIRMED fix#366 (kit batch: helper-direct-import class live x20 across 3 territories at bytes — 8+ SaveAttackAoeModal.[name] lanes still import MonsterCardHelpers directly (cold-gale:84, crackling-wave:86, demilich-howl:82, kraken-toxic-ink:87, ma2059:27, ma2063:31 et al); convert-to-literal per fix#271 derivation law = owner batch call; fix#363 RECONFIRMED :1919 stands, zero bytes touched).**
- 🗑 additive-twin-candidate (fix#306 census, report-only so far): useWizardFeatBuffs.js:9-16 additive twin on copied abilities vs buffApplier.applyAbilityScoreIncreases — fold-candidate-at-wizard-lane-own-turn; :53-63 unapply/SUBTRACTION + :118-124 index-lookup MUST-NOT-fold (distinct semantics preserved).**
  **QUEUED-OWNER fix#336S (owner-decision: fold-vs-preserve adjudication at wizard lane's own turn — rec explicitly preserves :53-63 unapply/subtraction + :118-124 index-lookup MUST-NOT-fold semantics; :9-16 additive twin fold awaits owner).**
  **QUEUED-OWNER fix#364 RECONFIRMED (re-scope at current bytes): useWizardFeatBuffs buildFormDataWithBuffs :4-17 additive twin vs canonical buffApplier.applyAbilityScoreIncreases (buffApplier.js:4-16) still 2 implementations live — NOT collapsed to <=1, no execute; featBuffService inline twin already folded (#1534, buffApplier.js:2-3 cite); fold awaits wizard-lane own-turn per fix#336S; MUST-NOT-fold :53-63 unapply + :118-124 index-lookup semantics untouched**
  **QUEUED-OWNER-CONFIRMED fix#366 (held-record — twins DISTINCT at bytes verified: useWizardFeatBuffs.js buildFormDataWithBuffs :4-17 prev-clone + nonChoice filter + mergeDeduplicated composition vs buffApplier.js applyAbilityScoreIncreases :3-16 canonical direct-mutation on caller array; folding changes wizard-form clone semantics; :53-63 unapply/subtraction + :118-124 index-lookup MUST-NOT-fold preserved; fix#364 RECONFIRMED :1932 stands, fold awaits wizard-lane own turn).**
- 🗑 sp-note-static-clone class x6 (fix#318 census): AreaEffectTargetModalBase.utils:68, SetConditionModal:243, SaveAttackAoeModal:1949, SaveAttackHealModal:284, AOEConditionModal.subcomponents:69/:72 — same marginTop-8px-on-note shape: fold-to-shared-CSS-token at own lanes (bases previously NEVER-touch-cited; own-turn now sanctioned by this queue).**
  **QUEUED-OWNER fix#336S (needs-owner-decision: 3/6 sites already discharged (SaveAttackHealModal :285 class-token, AOEConditionModal.subcomponents marginTop gone + .css:7 token); remaining Base.utils:68/SetCondition:243/SaveAttackAoe:1949 inline styles persist — shared token cannot land on out-of-territory global .sp-note (common/SavePromptModal.css), in-territory token placement is owner design call).**
  **QUEUED-OWNER fix#364 RECONFIRMED (re-scope at current bytes): clones surviving = 3 (Base.utils:68, SetConditionModal.jsx:244, SaveAttackAoeModal.jsx:1953 — byte-identical marginTop:'8px' note shape), 3/6 discharged (SaveAttackHealModal token, AOEConditionModal :548 own-class idiom + subcomponents marginTop gone); 3 > <=1 threshold so no execute — shared-token placement across three host files remains owner design call per fix#336S ruling; zero bytes touched**
  **QUEUED-OWNER-CONFIRMED fix#366 (kit hold reconfirmed at bytes: 3 survivors > 1 threshold — Base.utils:68, SetConditionModal.jsx:244, SaveAttackAoeModal.jsx:1953 byte-identical marginTop:'8px' note shape; 3/6 already discharged; shared-token placement across hosts + out-of-territory global .sp-note (common/SavePromptModal.css) is owner design, fix#364 RECONFIRMED :1935 stands).**
- 📌 mockServices-prelude-kit-candidate (fix#320 census, needs-owner-rec): rangeCheck 24-lane verbatim + savePromptService 29-lane cluster + expirationQueue 9 + handleOverchannelSelfDamage 9 + useRuntimeState 21-lane-cluster = ~190 removable lines; applyDamage/diceRoller/combatData clusters EXCLUDED-genuinely-divergent (14/20/36 variants); AreaEffectTargetModalBase.utils 3-lane-verbatim-tiny-left. (fix#320 census)**
  **QUEUED-OWNER fix#336S (needs-owner-decision: rec self-declares needs-owner-rec — ~190-line prelude-kit extraction across 60+ lanes is a mock-kit extraction, explicitly owner-scope per sweep rules).**
  **QUEUED-OWNER fix#364 RECONFIRMED (one grep proof): grep -rl 'vi.mock(rangeCheck' src = 169 test files — cluster grew, not collapsed, >>1; kit extraction explicitly owner-scope per rec's own needs-owner-rec; no refactor started; zero bytes touched**
  **QUEUED-OWNER-CONFIRMED fix#366 (mock-kit prelude extraction: ~190 lines across 60+ lanes — rangeCheck/savePromptService/expirationQueue/handleOverchannelSelfDamage/useRuntimeState clusters, divergent clusters excluded; fix#364 grep-proof :1938 cluster grew (169 files) not collapsed; explicitly owner-scope per rec's own needs-owner-rec, zero bytes touched).**

## RUN3 flush (2026-11-14, run2#1550-#1564, Batch #221)
- 📌 SpellOverlayControls.test.jsx:179-182 ("hides placement hint when not active") — subsumed by strengthened unarmed-params render-face test (run2#1556); remove row when that file is next processed (it is already @maintained-by-ai, so needs a follow-up lane, not an auto-pass queue hit).
- 📌 SpellOverlayControls.test.jsx:1 dated marker '// @maintained-by-ai: 2026-10-14' — normalize to exact canonical '// @maintained-by-ai' per #1361 variants-VOID canon (run2#1556 report).
- ⚠ MonsterCardModal.rage-aura.test.jsx:1 legacy '// @maintained-by-e2e' stamp REPLACED by '// @maintained-by-ai' (run2#1551, exactly-one-marker rule). If the e2e pass is marker-gated on the e2e stamp, this file re-enters that queue / its e2e completion record is lost — owner check.
- RUN3 SOURCE BUGS: none (zero across all 15 lanes).

## RUN4 Batch #222 flush (2026-11-26, run2#1565-#1579)
- 📌 App.runtime-events.test.jsx:353 ("does NOT auto-open the creation wizard" plain-campaign) ~80% duplicate of App.no-auto-wizard consolidated test 1; trim to offer-key + no-wizard lines at its turn (run2#1566 report).
- 📌 Initiative.effectAdder-away-gate.test.jsx "control: a PRESENT card still opens… zero store traffic" weaker-oracle dup of Initiative.effectAdder-local open leg; trim to gate-essential (opens once + ea-target-name) at its turn (run2#1575 report).
- 📌 audioCues.test.js: bounded-FIFO eviction law (MAX_CUED_ROW_IDS, audioCues.js:252) has no test in its home module — only CombatCues 260-row flood covers it via component; add direct alreadyCued eviction test there, then CombatCues flood becomes drop-candidate (run2#1572 report).
- 📌 App.empty-campaign-state.test.jsx / App.no-auto-wizard.test.jsx future passes: seedless "no starter-checklist button" assertion is strongest in EmptyCampaignState.test.jsx test 1 — trim App-level dup lines, keep App-wiring half only (run2#1570 report).

## RUN4 Batch #223 flush (2026-11-26, run2#1580-#1594)
- 📌 ToolbeltSettings.test.jsx:131-132 — tautological `TOOLBELT_VIEWS.every(()=>true)` no-op line; delete at its turn (run2#1592).
- 📌 routes/config.test.js:97-101 — NAV_ITEMS labeled-view loop partially overlaps strengthened TOOLBELT_VIEWS test in sidebarNav.test.js; trim candidate at its turn (run2#1592).
- 📌 MusicPlayer.mixed-save-warning.test.jsx:1 — legacy marker '// @maintained-by-ai 2026-11-13: 2026-11-13' duplicated-date colon form; normalize when re-queued (run2#1582).
- 📌 useTvSoundPresence.test.js — its pagehide + no-double-release tests are the SOLE coverage of releaseTvPresenceKeepalive (url/keepalive/body asserts) after soundOwner trim: keep intact at its turn (run2#1593).
- 📌 MapsManager.description-tooltip.test.jsx:124 — 'existing row affordances stay intact' light subset of base-file aria census; trim candidate (run2#1594).
- 📌 MapsManager.rename-confirm-cancel.test.jsx:82 — toolbar-create-Enter dup of base file; low priority (rename-lane context) (run2#1594).
- ORPHAN: queue slot run2#1585 first dispatch used phantom path MusicPlayer.save-blank-overrides.test.jsx (never existed in git/queue) — void lane, re-dispatched correctly; phantom came from orchestrator carryover text, not the manifest.

## RUN4 Batch #224 flush (2026-11-26, run2#1595-#1609)
- ⚠ src/hooks/ui/useTvSoundPresence.js:69-77 — pageshow->reAnnounce lane structurally unreachable for any write (reAnnounce needs marker-missing mirror, but pagehide release is POST-only so mirror still carries marker at bfcache resume; announce effect re-marks first; bfcache re-mark actually handled by echo self-heal). Dead code candidate (run2#1602).
- STILL OPEN notes: routes/config.test.js:97-101 trim; MusicPlayer.mixed-save-warning:1 marker normalize; MapsManager.description-tooltip:124 + rename-confirm-cancel:82 trim candidates.
- 📌 NPCListItem.jsx:99 onPrintNPC(npc) called unguarded (prop required) — contract note only, both callers pass it (run2#1609).

## RUN4 Batch #225-flush-A (2026-11-26, run2#1610-#1624)
- 📌 Notes.jsx:239-241 — stale comment claims legacy 'No location' row-label fallback "still renders for older rows"; Notes.jsx:93-96 renders partyLocation bare, no fallback — comment misleads readers/tests (run2#1613).
- 📌 Sessions.mark-played-stamp.test.jsx test 1 — duplicates Sessions.test mark-played addEntry/status/close asserts; trim to laneCalls ordering only at its turn (run2#1618).
- 📌 SessionPlannerModal.test.jsx 'toggles checklist items' second render (1 of 2 ready) marginal overlap with sessionPlannerUtils merge logic — trim candidate if queued (run2#1618).
- 📌 CampaignAdmin.rollback-modal.test.jsx:149 vs CampaignAdmin.snapshot-restore.test.jsx:97 — ~70% overlap on shared ConfirmModal dismiss; drop rollback-modal Cancel once snapshot-restore confirmed keeper (run2#1612).
- 📌 Notes.close-discard-confirm.test.jsx:225 — 'delete rides shared DeleteConfirmModal' dup of Notes.test delete-open + Cancel-inert now owned there (run2#1613).
- 📌 Sidebar.nav-drawer.test.jsx — visitor Map-navigates case double-pins player onMapsClick wiring also in Sidebar.test; trim to drawer-close at its turn (run2#1610).
- OPTIONAL (run2#1621): replace steps-config source-regex wiring guard with full-wizard render-at-step-12 integration assert (would live in CharacterCreationWizard.integration.test.jsx); guard is sole coverage today — keep until then.

## RUN4 Batch #226 partial flush (2026-11-26, run2#1625-#1639)
- 📌 CampaignSelection.create-modal-dismiss.test.jsx — 'standard New Campaign Create path still POSTs typed name' fully subsumed by CampaignSelection.test POST/success/reload test; delete candidate (run2#1632).
- 📌 CampaignSelection.localhost-gating.test.jsx — 'renders New Campaign...closes on Cancel' overlaps base modal test + standard-modal-a11y Cancel lane; trim to gating assertion only (run2#1632).
- 📌 CharHitPoints.death-save-chip.test.jsx / CharHitPoints.test.jsx — later pass: check onRollResult callback-shape asserts vs DeathSavingThrows per-roll report pins (chip-side vs lane-side, possibly legitimate split) (run2#1636).
- SOURCE BUGS this window: none new (15 lanes).
- ORPHAN #2 (2026-11-26): slot run2#1649-first-dispatch went to phantom 'handlePlainDamage.ma1547-werewolf-disintegrate.test.js' — never existed; MA-1547 is Draining Kiss (owned by saveProcessing + MonsterCardHelpers ma1547-draining-kiss files). Void lane, re-dispatched to true head handlePlainDamage.ramAttack.test.js. Orchestrator discipline fix: dispatch paths MUST come from a fresh queue rebuild read, never memory.
- 📌 STALE-CITE SHIFT (run2#1653 hitClause 130->16 rewrite): handlePlainDamage.ma1732*.test.js header cites hitClause :226/:304/:366/:393/:403/:475; healingBlock.test.js cites :226/:340-342 — all cited behaviors PRESERVED but line numbers shifted after the trim; refresh cites when those files are next processed.
- 📌 useLoggedDiceRollDamage.death-strike.test.js — failure tests dispatch bare 'bonus' (masks the :269/:285 bug); switch to saveBonus/total production shape at its turn; legacy marker '2026-10-15: 2026-10-14' needs normalize (run2#1655).
- ⚠ resolvePlayerSaveDisadvantage restoreBalance source-count (handlePlayerSaveDamage.js:127) excludes disadvantage_on_next_save rider/ability targetEffects — rider+one-aura counts 1 and cancels; untested, possibly unintended (needs owner intent before pinning) (run2#1661).
- 📌 handlePlayerSaveDamage.pending-data.test.js ~:205 metamagicHeighten/saveAdvantage:false defaults overlap this lane's default case — future pending-data pass may trim (run2#1661).
- 📌 AiWorldConsole ledger family: ledger-pending.test.jsx 'sibling kinds never show the pending face (recap)' + ledger-incomplete.test.jsx 'non-quest kinds stay silent when a lane would reject' both duplicate name-scrutiny.test.jsx 'sibling kinds never query the ledgers' loadNPCs-not-called law; consolidate into name-scrutiny, each sibling keeps face-specific negative only (run2#1664).
- 📌 CampaignAdmin family shared-busy: backup-restore busy it.each + snapshot-restore:152 + data-management wipe-invariants + rollback-upload busy = 4 probes of one isBusy flag; candidate to collapse to one representative per POST-bearing lane (per-lane busy TEXT genuinely distinct — keep texts) (run2#1665).

## RUN4 Batch #228 flush (2026-11-26, run2#1655-#1669)
- 📌 Settlements.jsx SettlementModal overlay/modal divs carry no role=dialog/aria-modal (unlike shared DeleteConfirmModal tier) — potential a11y gap, owner consideration (run2#1669).
- (Earlier-in-window items recorded above at #1655/#1661/#1664/#1665 blocks.)
- 📌 Quests.duplicate-name.test.jsx:1 legacy marker '2026-10-24: 2026-10-25' colon double-date — canonical re-mark at next pass (run2#1671).
- 📌 Settlements.saveDelete.test.jsx:5-13 header bullet says duplicate/409 copy defers to duplicate-name file; generic server-rejection leg actually lives in saveDelete now — reword at next touch (run2#1671).
- 📌 CharSummary-Display subtitle fixture race:{name:'Elf'} lacks speed -> benign console warning '[charSummaryCalc] no race speed' (run2#1677).
- 📌 src/config/utils.duplicate-name.test.js:1 + src/config/utils.skill-cap.test.js:1 legacy colon markers — canonical re-mark at their passes (run2#1678).
- 📌 Players.select-armed-cue.test.jsx 'fogged tokens never paint' + Players.token-status.test.jsx 'rings fogged-away tokens never paint' — core fog-cull creature-group count now canonical in Players.test.jsx; trim the group-count checks in those files, keep cue/ring-specific asserts (run2#1679).
- 📌 DiceTray.glyph-leak.test.jsx:25 'accessible names remain Roll dN' now fully covered by DiceTray.test.jsx consolidated button test — removal candidate there; leak-lane loops stay (run2#1681).
- 📌 CharSpecialActions.combatHandlers.test.jsx:133 — provably-redundant mock.calls[0] toHaveLength(1) alongside toHaveBeenCalledWith (same pattern removed in async-confirm lane); drop at its turn (run2#1682).
- 📌 CharSummary.jsx:62 Mage Armor tooltip hardcodes '13' while badge text uses ctx.mageArmorAc — divergence latent (currently unreachable: producer stamps baseAc:13, calc falls back ||13) (run2#1690).

## RUN4 Batch #230 partial flush (2026-11-26, run2#1685-#1694)
- 📌 CharSummary.jsx:62 Mage Armor tooltip hardcodes 13 vs dynamic ctx.mageArmorAc (latent divergence, currently unreachable) (run2#1690).
- 📌 CharSpecialActions.combatHandlers.test.jsx:133 redundant toHaveLength(1) arity assert (run2#1682, above).
- 📌 CharSummary-PassiveEffects.test.jsx speedBonusPassive helper defaults bonusExpression='10' masking production default arm (now pinned family-wide in test-mocks suite); optional drop of helper default (run2#1703).
- 📌 handlePlainDamage.hitClause.test.js:328 locally re-implements reason template '${actionName} (escape DC ${escapeDc})' instead of importing production bytes — mirror-drift risk; strengthen at its next pass (run2#1704 re-run).
- ⚠ handlePlainDamage.js:1085 — rows with grapple_ongoing_damage but no hit_conditions/targetEffect skip the rider via early-return (no such authored row today; honesty note) (run2#1704 re-run).
- ⚠ saveProcessing.js:943 grantSuccessImmunity still encodes >=1-min success_immunity as 600-round countdown (durationMinutes*10, CLA-334) vs no-timers canon '>=1min combat-scoped' (plans/no-timers.md:28; expirationQueue until:'combat'/Infinity lane exists). Possible intentional carve-out per 2026-11-10 owner ruling at :886-888 (retains x10 for save-margin riders) — OWNER CONFIRM NEEDED; test pins 600 honestly pending decision (run2#1706).
- 📌 saveProcessing family (ma1547/ma1639+sibs): same hand-mirrored applyDamage.js resolver mock block — candidate shared mock-factory helper (run2#1706).
- ⚠ infernalWoundService.js grantInfernalWound — 1-min duration still grants minutes×10 rounds:10 clock vs AGENTS duration policy (>=1min combat-scoped); owner-pending same family as :943 item; tests pin bytes honestly (run2#1707).
- 📌 applyDamage.helpers.test.js header marker '2026-10-20' legacy format — normalize at its turn (run2#1707).
- 📌 saveProcessing.* family: every test mirrors computeDamageAfterEvasion/computeDamageAfterSave in applyDamage.js factory mock (full-arm dup across >=3) — shared mirror-factory helper candidate (run2#1707 w/ #1706).
- 📌 MonsterCardHelpers.ma0875-thp-clause.test.js header:3 cites this file ':74/:84' — stale after run2#1708 (build now ~:77-:90); re-anchor by symbol (HUNGER_ROW/parseTempHpGrantClause module-scope build) at its turn.
- 📌 saveProcessing.js:915 applySaveMarginRider hardcodes first merged-clock effect 'poisoned' — correct for all current margin rows (prose 'while poisoned'), mis-reports if a non-poisoned-condition rider is ever authored (run2#1709).
- 📌 saveProcessing.save-margin-rider.test.js:1 legacy colon marker '2026-10-15: 2026-10-14' — canon at its turn (run2#1709).
- 📌 Legacy colon markers sighted: saveProcessing.ma1639-vampire-bite-recover.test.js:1, saveProcessing.exhaustion.test.js:1 (run2#1710).
- 📌 saveProcessing.ma1847-apep-devour-no-healing.test.js:1 legacy colon marker '2026-10-15: 2026-10-14' — canon at its turn (run2#1711).
- 📌 saveProcessing.failed-save-conditions.test.js:149 asserts applyDamageToTarget toHaveBeenCalledTimes(1) — mock-internal pattern; replace with hp observation at its turn (run2#1712).
- 📌 FakeEventSource scaffold duplicated ~25 lines in useLog.test.js + subscriber.test.jsx — shared test-helper candidate (would have prevented this run's 8-file addEventListener-regression class) (run2#1713).
- 📌 useCharacterWizard.donning.test.js stubs native alert the hook stopped calling after Item 7 in-app dialog migration — dead stub, remove at that file's turn (run2#1714).
- ⚠ useWizardData.js:69 isDataLoading = racesData.length===0 && classSubtypes.length===0 stays true forever after failed/empty load (perpetual-loading); latent — CharacterCreationWizard.jsx:239 destructures it, zero consumers (run2#1717).
- 📌 Wizard component suites (Subclass/Race/Subrace/MagicItems + 6 mock factories) copy-paste 'mirror useWizardData.js exactly' fixtures — hook lane now authoritative; slim/dedupe at their turns (run2#1717).
- ⚠ applyDirectorIntent.js:17 docstring 'every outcome is logged' vs :59-61 needs_human/empty/null early-returns skip audit() (never log; possibly intended for dismissal-only — clarify docstring) (run2#1720).
- ⚠ applyRuling.js:104,106 — null/unknown-type rulings early-return before audit(), contradicting header promise 'every outcome audit-logged as ai_ruling_applied' (same early-refusal quirk family as applyDirectorIntent.js:59-61) (run2#1721).
- ⚠ applyWorldProposal.js:64-66 — third instance of family docstring quirk: needs_human/null/missing-kind early-return skips audit() despite ':11' every-outcome promise. Family-wide docstring-vs-behavior cleanup candidate (director/ruling/world all share it) (run2#1722).
- 📌 d20RollComputation.subtract-die.test.js — add attacker-fixture row for target-self-applied source===targetName branch at compute seam, then retire misc-effects lane's lone bane-self test (run2#1725).
- 📌 savePrompt.drain-evict + drop-pending tests each separately re-pin 'last row DELETEs both bucket keys' — consolidate into drain-evict at family sweep (run2#1726).
- 📌 giantAncestry family: one giantAncestryUtils unit file owning branch→message/slug mapping would let firesBurn/frostsChill/hillsTumble drop message-table dupes to one representative row each; frostsChill now sole home of frosts_chill_refused logged pins (run2#1729).
- 📌 giantAncestry-stormsThunder.range.test.js — stale colon-era marker + hand-rolled option literal; re-date + getOptionByName at its turn (run2#1730).
- 📌 useTwoStageHandlers.protectionFromEnergy.test.js asserts its own injected cfClearPending prop-spy (mock-internal) — rewrite to observable pending/stage state at its turn (run2#1733).
- 📌 skip.test.js header claims general skip authority but table excludes the 3 two-stage handlers — add one-line pointer to gate-two-stage lane (run2#1733).
- 📌 useSpellMetamagicFlow.handler-guards.test.js + returnValue.test.js stale colon markers '2026-10-15: 2026-10-15' — canon at their turns (run2#1735).
- 📌 Stale void colon markers: useSpellMetamagicFlow/confirm-payloads.test.js:1 + useSpellMetamagicFlow.upcast.test.js:1 ('2026-10-15:' colon form) — canon at their turns (run2#1737).
- 📌 complex-handlers.spells.test.js:458-459 comment mis-cites TP skip owner (says multi-stage; multi-stage has ZERO handleTruePolymorphSkip hits) — correct: path-storage multi-stage, pre-select skip skip.test.js, mid-machine skip special-paths.animal-polymorph (run2#1738).
- 📌 returnValue.test.js pending-getter census asserts existence only — add on-mount toBeNull() census to absorb special-paths' removed initial-state cell (run2#1740).
- ⚠ buffHandler.js:518 — after Psionic Energy Die spend, gateBuffUses returns still-exhausted usesRemaining(0): 'restore a use' log misleading, activation pays-per-die, consumeBuffUse rewrites 0 via max(0,-1). Pinned honestly (run2#1744).
- ⚠ encouragingSongHandler.js:66-69 — confirm decrements uses latch BEFORE slicing targets => zero-target confirm burns a use (arguable rules bug; pinned honestly) (run2#1745).
- ⚠ tranceOfOrderHandler.js:59 — restore-path log hardcodes 'Trance of Order' not ${featureName}: custom-named features log wrong name (test avoids cementing; fix then pin) (run2#1748).
- 📌 tranceOfOrderHandler.js activation popups (:66-74,:109-117) omit automationType while refusal popups (:32-41,:86-95) include it — schema divergence pinned honestly (run2#1748).
- ⚠ spellThiefHandler.js:151,182,188,255 — prompt/success/failure description strings hardcode 'INT save' regardless of automation.saveType (only roll-log field honors it); unpinned to avoid enshrining wrong string — fix then pin (run2#1749).
- 📌 dreadAmbush.test-utils.js single-consumer now — inline candidate; defaultBeforeEach ignores its setRuntimeValue param + clearAllMocks (no impl reset) footgun; fix alongside its test (run2#1750).
- 📌 cosmicOmenHandler.pending-store.test.js:1 stale 2026-10-15 marker — refresh at its turn (run2#1751).
- 📌 searingVengeance quad sweep complete (run2#1754-1756). Carry notes: heal lane header :10-12 cites now-deleted Handler test name 'filters creatures by ally range...' — reword at heal's next touch; searingVengeanceHandler.js:219 '1 creatures take…' unlocalized plural (cosmetic, pinned as-is).
- ⚠ useTrackedResource.js:44 — maxGetter in effect deps: inline-arrow callers re-read store every parent render; store lag silently clobbers just-committed update() value (latent, observed while testing) (run2#1757).
- ⚠ useTrackedResource.js:66 — update() skips clampToMax w/ no guaranteed re-resolve (stable getters) => over-max write persists/renders inverted until dep change; 'commit lanes own arithmetic' comment says by-design — owner confirm. Sibling rec: max-clamp.test.js:90 near-dup of storage-hit 0 row (run2#1757).
- 📌 telekineticThrustHandler.test.js:166 'toContain(No target selected)' now duplicated weaker by thrustRestGate's zero-write/zero-log census — drop copy at its turn (run2#1759).
- ⚠ bonusAttacksHandler.js:450-451 — specialActions branch of resolveHandOfHarmAutomation omits saveAbility:'WIS' stamp that reactions branch applies (:457) => 'ability' DC from that home takes CON default. Latent (real data files under reactions); pinned honestly (run2#1760).
- 📌 useTravelManagement family: all 14 lanes redeclare identical ~100-line harness (~1.3k lines) — shared travelTestHarness.js factory candidate (must parameterize main file's valuesEqual-skip+notify setRuntimeValue semantics) (run2#1761).
- 📌 useSpellMetamagicFlow.gate.test.js + gate-sorcerer.test.js carry old colon markers '2026-10-15: 2026-10-15' — canon at their turns (run2#1764).
- ⚠ primalCompanionHandler.js:102,135-137 — resolveMonsterActions stamps save rows w/ attack_bonus=spellAttackMod + damage_dice_primary:'' (attack chip may surface on save-only actions); :120 Fury save-row twin inherits Force type + twice-per-turn prose contradicting adjacent comment (run2#1766).
- ⚠ versatileTricksterHandler.js:111,115 — log entry hardcodes abilityName/'via Versatile Trickster' prefix even w/ custom action.name (popup/effect-source honor it) — hardcoded-label twin class w/ spellThief; pinned honestly (run2#1767).
- 📌 attackRiderHandler family lenient-assertion sweep candidates (masked-row class, run2#1769): save-success-eviction.test.js + log-honesty.test.js ability_use rows w/ objectContaining (full-shape feasible, no timestamps); charger-size-gate.test.js find()+toContain refusal rows; save-flow Shield-Bash modal payload loose.
- 📌 useLoggedDiceRollEventHandlers.js:470 — 'Infernal Glaive' hardcoded fallback actionName: unnamed wound-arm row mislabels grant as Bearded Devil's weapon (indistinguishable from real row name, unpinnable) (run2#1770).
- 📌 useLoggedDiceRollEventHandlers.test.js:1 colon marker '2026-10-15: 2026-10-14' VOID — canon at its turn; pendingSaveRegistry read-once-vs-repeatable eviction gap worth registry-level test (run2#1770).
- 📌 useLoggedDiceRollDamage family: ~150-line vi.mock boilerplate duplicated across ~13 sibling files — shared mock-setup module candidate (run2#1773); popup-data.test.js:506 partial-overlap fold option.
- 📌 save-disadvantage lane (run2#1775): ~13 useLoggedDiceRollDamage.* siblings incl. death-strike:1 colon-variant markers — family-wide canon sweep queued (lane claimed aoe-overlay:1 colon too — orchestrator recheck shows CANON, already fixed run2#1773; claim was overgeneralized).
- ⚠ useActionSpellMetamagic.js:254 — castSpellAttackWithoutMetamagic sizes cast from attack.spellLevel||0 while sorcerer queue path :298 uses spell.level||0: non-sorcerer w/ spellLevel-less attack row casts known spell at level 0 (inconsistent); source dedupe candidate :231-232 vs :301-302 (run2#1777).
- 📌 handleAutoMiss.js has zero handler-level suite; handlePotentCantripHalfDamage branch untested — dedicated handleAutoMiss.test.js warranted (run2#1778).
- ⚠ handlePlainDamage.js:515 — damageApplied:true hardcoded even when target absent/no apply ran (pinned as current behavior; intentional-but-surprising, owner look) (run2#1778).
- 📌 Sanctuary semantics: damage-path does NOT end ward on passed save+damage (matches RAW-2024 — ward ends on warded creature's OWN attack, implemented useLoggedDiceRollAttack.js:63/contextBuilder-sync.js:650/spellCastService execution :705); if owner intends 'breaks when hit' that's a gap at handleSanctuarySave.js:79-88. Dup-to-cut if family shrinks: registration+eviction pinned both in sanctuary wrapper lane + handleSanctuarySave store lane (run2#1779).
- 📌 useLoggedDiceRollAttack.test.js header overclaims Compelled Duel (only Taunting-Step gating; expiry lane owned by blocked-attacks) — credit blocked-attacks at next touch; useLoggedDiceRollEventHandlers.js:371-372 pending-seam lacks blocked-attacks' notice assertion (candidate); starryDragon.js real pins live ONLY in blocked-attacks (keep) (run2#1783).
- ⚠ useCharacterManagement.js:73-74 — save/download filename uses getName()+lowercase ('dark lord.json') vs canonical characterFileName recipe ('Dark_Lord.json') used by create/delete: saved file can't round-trip to the delete-lane server path; characterFileName.js:5-8 claims all lanes shared (save lane may be local-only — owner look; pinned honestly) (run2#1787).
- 📌 delete-error sibling tests 2+3 re-arm same failure leg (4->3 trim candidate) + 25-line harness dup x2 (run2#1787).
- 📌 useCampaignManagement.test.js 'does not fetch on mount' asserts only empty list — add expect(mockFetch).not.toHaveBeenCalled() to actually pin the census (run2#1788).
- 📌 saveProcessing.ma2021-thunderbird-wing-clap.test.js:1 stale colon marker '2026-10-15: 2026-10-14' — canon at its turn (run2#1791).
- 📌 vowOfEnmityHandler.test.js:241 free-reactivation strictly subsumed by listeners HP-shapes census (minus currentHp:0 branch — move or drop at its turn); vowOfEnmityHandler.test.js + applyTargetChoice.test.js markers stale 2026-10-15 (run2#1793).
- ⚠ tempTeleportHandler.js:219 — log prose 'Expend a level 3 spell slot' whenever consumedSlotLevel passed, even when consumeSpellSlot (:96-105) found zero slots & consumed nothing (run2#1795).
- 📌 tempTeleportHandler.cla366-transposition.test.js:6 stale marker 2026-10-15 + factory-baked impls — re-seed recipe at its turn (run2#1795). [CLA-230 vacuous replace-test caught+fixed in main file: stale-te source mismatch meant filter never fired]
- 📌 useSpellCastExecutor family: makeProps/cast helper verbatim dup across 9 siblings (~250 lines) — shared co-located test-util candidate; MODAL_ROUTE_MAP hand-mirror of MODAL_STATE_KEYS — export map/keys getter so table asserts lockstep (source rec) (run2#1799).
- ⚠ countercharmHandler.js:203 — gate refusals always pass targetName:null => out_of_range popup reads generic 'The roller is beyond 30 feet' though roller name known (only uses_exhausted threads it); :60 out_of_range hardcodes '30 feet' not parsed rangeFt (wrong for custom range) (run2#1800).
- 📌 countercharmUses re-arm unregistered in ALL restRules/trackedResources tests — long-rest registry pin lives only in countercharm handler lane; register-lane gap worth owner look (run2#1800).
- 📌 warMagicSpellHandler twin: factory-baked impls + description-only refusal pins — same trim recipe queued at its turn (it IS next-queued lane run2#1802); cantrip file now owns stronger refusal/save-shape anchors for deferral (run2#1801).
- 📌 buildAttackContext-map.test.js:316-320 mockSanctuary *Once chains — convert to keyed mockImplementation at its turn; :366 overlaps noMap test-2 (map version stronger, future trim may rely on noMap pin) (run2#1808).
- ⚠ (fixpass#42 census, 2026-12-14, owner-call census candidate — NOT filed defects) ~35 SELF-CONTAINED numeric latch lanes sharing the legacy-numeric SHAPE but never routed through the oncePerTurn helper (their own `Number(x) === round` readers AND writers — internally consistent, so not dead-compat): warMagicCantripHandler (:292/:56/:275), executeActionManeuvers (_Commanders_Strike_/_Riposte_/_Parry_/_Commanding_Presence_usedRound), weaponMasteryHandler:259 (_Nick_UsedRound), twinklingConstellationHandler:108, counterSpellHandler:69, attackRollBonuses:322/:538, eldritchStrikes:36, attackRollHousekeeping:65, psionicStrikeHandler, wrathOfTheSeaHandler, shadowyDodgeHandler, dualWielderAttackHandler, reactionSpell/Debuff/DamageHandler, giantAncestryTraits/Dispatch, superiorHunterDefenseHandler, dreadAmbushHandler, damageTypeModifierHandler, damageReductionHandler, expeditiousRetreatDashHandler, knowEnemyHandler/combatSuperiorityUtils (relentlessUsedRound), extraActionHandler (actionSurgeUsedThisRound), combatStanceHandler, primalCompanionHandler:509, summonSpiritHandler:605, epitomeEmpoweredStrikes, crusher/colossusSlayer/superiorHuntersPrey/tavernBrawlerPush/assassinate, fleetStepService, boonOfCombatProwess, useCharActionsEventListeners:57. Whether to converge these onto markOncePerTurn's object shape is an owner consistency call (single-shape law per concept) — a conversion program, not a defect fix; NOT dispatched without a ruling. SWEEP ADDENDA (fixpass#44 report): useCharActionsAutomation.js:99 writes `_StunningStrike_usedRound` as a direct object literal instead of via markOncePerTurn (shape-compatible; one-writer-per-key uniformity candidate); cunningStrikeUtils.js:25-27 `resolveRoundStamp` (`raw && typeof raw === 'object' ? raw.round : raw`) retains a NUMERIC-FACE TOLERANCE on the read side with its consumer pin still live (attackRollRiders.test.js:242-247 'used stamp, legacy number form') — a direct-read lane (not the oncePerTurn helper), same legacy-tolerance class for the no-legacy sweep.
- ⚠ (fixpass#35 discovery, 2026-12-14, Cat-3 class — PRODUCT DECISION, COLLECT for ruling) ElementalAttunementModal player-side push implementation GAP: the player chain (queuePlayerSavePrompt → save-result → applyAttunementSaveDamage/applyAttunementSaveEffect) implements damage + speed_reduction ONLY — no player-side push resolver exists anywhere. fixpass#35 adjudicated the player face as damage-first (reordering would silently drop Thunder's 1d6 — strictly worse) with an adjudication comment guarding the site. Wiring the canonical registerTargetEffect push lane into the player face is a product decision for the owner.
- ⚠ (fixpass#34 discovery, 2026-12-14, class pending investigation — modal lane stranding) ElementalAttunementModal zero-target overlay stranding in phase 'processing' — honestly pinned as a FLAG in ElementalAttunementModal.phase-flow.test.jsx (separate defect from the fixed double-commit; investigate the stranding face + whether the pin migrates with a fix).
- ⚠ (fixpass#34 discovery, 2026-12-14, Cat-2 class — null-deref sibling) sessionPlannerUtils.js checklistProgress (:111-116): `items.filter(item => item.done)` dereferences rows with NO null filter — a checklist containing nulls throws here too (same class, same input source as the fixed mergeChecklist crash face). Trivial null-guard fix shape when dispatched.
- ⚠ (fixpass#30 discovery, 2026-12-14, Cat-3 class — design-intent adjudication, COLLECT not fix) buffHandler.js:340 (Draconic Flight), barkskinHandler.js:94, mageArmorHandler.js:103 share the summonSpirit `rounds: expiry?.rounds` silent-undefined shape — but their test lanes PIN rounds:undefined as documented "designed-immortal, honest path" (buffs persist until manual removal — no despawn clock intended). The fixpass#30 investigation showed an undefined-rounds entry is a DEAD never-maturing Infinity hold (store pollution, never fires) — whether the "designed-immortal" contract intends a dead hold or the entry should not be armed at all on unparseable durations is an OWNER-RULING question, not a mechanical twin. monsterSummon.js:440 checked: armDurationClockIfEnforced writes NOTHING on unparseable (documented design) — no action.
- ⚠ (fixpass#18 discovery, 2026-12-13, Cat-2 class — NaN-GATE FAMILY, one grouped dispatch per family precedent; fix shape = the landed fixpass#18 validate-first finiteness guard, per-file verification required) corrupt-store faces where `Number(stored)` NaN passes a `<= 0` gate into a spend write: VERIFIED live siblings — (1) zealousPresenceHandler.js:42-45 (byte-identical pre-fix shape); (2) saveAttackHandler.js:199-207 (+ same idiom :39/:46/:127/:143 for charges/weapon slots) — NOTE: adjacent to the run2#3404 phantom-decrement 🔴 queue item; dispatch the NaN guard AFTER that one lands; (3) combatStanceHandler.js:297-304 — adjacent to the stanceRefusal Cat-1 unlogged-refusal item (sequence after it); (4) resourceCheck.js:12/17/25 SHARED helpers — spendResource writes `current - amount` with NO gate at all (NaN writes unconditionally); checkResourceRemaining fails closed but silently. 【CORRECTION (fixpass#197, 2026-12-14): premise FALSIFIED — the WHOLE resourceCheck.js module was deleted (zero production importers; module + orphan test + 8 stale vi.mock stub sites purged together); DROP member (4) from this family dispatch.】 BROADER CENSUS (verify per site, fix only where NaN can pass gate→write, report the rest): ~20 handlers with `stored != null ? Number(stored) : default` coercion — knowEnemy, spellThief, searingVengeance, dragonWings, sorceryHandler, tireless, naturesVeil, tranceOfOrder, holyNimbus, peerlessAthlete, divineSpark, conditionHandler, healingPool, autoReroll, vowOfEnmity :14/:67, etc. ADJACENT SUB-CLASS (silent-fallback coercion, no NaN leak — no-fallback doctrine): bardicInspirationHandler.js:12-17, countercharmHandler.js:86-87, guardedMindHandler.js:30.
- ⚠ (fixpass#17 discovery, 2026-12-13, Cat-2 class — unresolvable-target-max heal faces) (1) postCastHealService.js:200 — Starry-Chalice off-board ALLY fallback calls `applyHealingDirectly({}, targetName, amount, campaignName, null)` → maxHp resolves undefined → `Math.min(undefined, …)` = **NaN written to currentHitPoints** for a bucket-seeded target; its test pins the 5-arg-null contract, so the fix shape (resolve properly vs loud refuse) needs care — fix per no-fallback doctrine if unambiguous, else route to ruling package. (2) massHealUtils.js:258 + massHealHandler.js:122 — their `resolveTargetMaxHp` ends in `playerStats.hitPoints || 0` (HEALER frame as last resort when the target carries no max anywhere) — the exact residual face fixpass#17 refused to fabricate; bucket/row legs are correct; same class, narrower.
- ⚠ (fixpass#14 discovery, 2026-12-13, DATA — owner ruling required per Data Authority, collect NOT fix) 5e Paladin rows (public/data/classes.json) author NO channel_divinity_charges at any level (Sacred Oath grants CD at L3), so 5e Paladins L1-2 fall to the code's default-2 fallback — data-vs-rules question for the owner (2024 rows author the 0s correctly).
- ⚠ (fixpass⚠#60 discovery, 2026-12-15, DATA/cross — FILED by PP60's full vocabulary census, report-only per the dispatch fence; PP60 §5 carries the classification evidence): SEVEN latent expression-vocabulary gap rows — disk expressions the engine cannot resolve: (1) Dampen Elements (5e Cleric/Nature subclasses, classes.json) `reductionExpression: "resistance"` → damageReductionHandler.js:248 evaluateAutoExpression returns the string → rollExpression fails → SILENT ZERO-REDUCTION (FAIL-OPEN on a defensive reaction); (2-3) "RAW damage" ×2 (5e Warlock/Great Old One + 2024 Warlock, reaction_damage) + (4) Mage Slayer (5e feats.json) `damageExpression: "weapon_attack"` → reactionDamageHandler.js:353-357 rollExpression fails → SILENT NO-OP (no damage, no log, no refusal); (5) Sculpt Spells (5e Wizard/Evocation, classes.json) `count_expression: "1 + spell_level"` — ZERO code readers (inert) AND `spell_level` unknown to the engine (it knows spell_slot_level/spellSlotLevel); (6) Durable (5e feats.json) `bonusExpression: "2 * con_modifier"` — inert effect min_hp_recovery_hit_die, zero non-test consumers, unknown token; (7) Shield Master (5e feats.json) `bonusExpression: "shield_ac_bonus"` — inert effect shield_bonus_to_saves, zero non-test consumers, unknown token. Per-row category adjudication at dispatch (data vs code vs product); the three SILENT faces (1-4) are the urgent class (fail-open/no-op on live reactions).
- ⚠ (fixpass⚠#60 re-filed, 2026-12-15, owner code/data question — FILED by PP60 discretion 1): 5e Inspiring Leader multiTargetAlly gap — the 2024 successor carries the marker but the multiTargetAlly lane (tempHpBuffHandler handleMultiTargetAllyTempHp → resolveInspiringLeaderTempHp :109-126) reads ONLY tempHpExpression + a hardcoded 2024 fallback (level + max(chaMod, wisMod)) and NEVER buffExpression → a data-only fold would mis-route the 5e IL row (which carries buffExpression "level + CHA modifier" post-PP60) into a lane blind to its field, silently granting the 2024 formula (divergent for WIS>CHA, contradicting the row's own description text). Fix = code/data design (buffExpression-aware amount resolution in the lane, or a dedicated 5e route); the row's once-per-rest restriction is rules-correct and the lane's latch would implement it. Do NOT fold data-only.
- ⚠ (fixpass⚠#60 re-filed, 2026-12-15, cosmetic data debt — FILED by PP60 discretion 2): inert trigger bytes `"trigger": "reduce_creature_to_0_hp"` on the 5e DOB row (classes.json) — zero code readers (the kill-trigger is code-implemented in darkOnesBlessingService checkDarkOnesBlessing :124-147); KEPT per the ruling's "re-file" option + the darkOnesBlessingService.js:26-28 production comment documents them as part of the fix#221 record. Also PP60's 7 inert never-read data debts (song_of_rest_die ×4 · half_max_hp · bonusExpression speed ×2) ride the same cosmetic-debt class. Removal or retention = owner housekeeping call; no behavior on either side.
- ⚠ (fixpass#295 discovery, 2026-12-15, Cat-2 class candidate — NaN-GATE family member; FILED by 🔴 PP63's per-site census): celestialResilienceHandler.js:28 + :55 (src/services/automation/handlers/class-warlock/) — the IDENTICAL two-arm `typeof X !== 'number' || X <= 0` guard shape on temp-HP values (selfTempHp/allyTempHp) with no Number.isFinite — the same defect class fixpass#295 fixed in tempHpBuffHandler (🔴 PP63). Reachability note from #295's trace: the live evaluator gates NaN (string fallthrough → loud guard) but PASSES ±Infinity — Infinity is the live-reachable non-finite face for this class. Fix idiom = the #295 shape (Number.isFinite arm-substitution — decision-neutral under the complexity ratchet; existing refusal path; no new machinery). Category confirmed AT DISPATCH (Cat-2 NaN-GATE family vs 🔴 escalation per the #295 precedent).
- ⚠ (fixpass#296 discovery, 2026-12-15 — FILED by 🔴 PP64; category AT DISPATCH — trace-first): giantAncestryModal has NO renderer consumer — useCharActionsAutomation.js:400 registers `giantAncestry: simpleModal('giantAncestryModal')` and giantAncestryEntryPoints.js:19/:74 return `{ modalName: 'giantAncestry' }`, but NO component in src/components consumes the `giantAncestryModal` state key (every sibling modal key IS rendered — CharActionModals.SecondaryModals.jsx / CharSpecialActionsModals.jsx; the MN-016 rallyChoice precedent family, documented at useCharActionsAutomation.js:410-412). The option-selection modal may be silently dropped — trace at dispatch; if confirmed dead → 🔴-class escalation candidate (the giant-ancestry option-selection face unreachable for players). Consequence context: the SoE corrected description (PP64) currently has no live UI render lane.
- ⚠ (fixpass#297 discovery, 2026-12-15 — FILED by 🔴 PP65; category at dispatch — trace-first): BastionOfLawModal.jsx:19 carries the IDENTICAL falsy guard as the just-fixed handler defect (`Number(spPool) || spMax`, plus its own hardcoded `spMax = 10` at :18 and a second debug `console.error` at :28 — 📌-family, run2#3556 sibling) — the modal UI lets a spent-all-SP character pick SP the now-honest handler refuses (the spendable-bound math swallows a legal stored 0). The handler-side fix landed in fixpass#297; this is the cross-file UI twin (left alone per one-bug-per-dispatch). Fix idiom = the #297 shape; the hardcoded spMax=10 question adjudicates at dispatch (deliberate modal default vs stale?). Its lane (BastionOfLawModal.test.jsx, 21 tests) passes unchanged — no pin exercises the falsy face.
- ⚠ radianceOfDawnHandler.js:189 — results HTML hardcodes '(CON)' regardless of auto.saveType (hardcoded-label class) (run2#1810). EXTENDED (fixpass#13 report): the same buildRadianceResultsHtml damageWord logic (`r.success ? 'no' : 'full'`) now also mis-words 5e SUCCESS saves as "no damage: 10" — it doesn't know the half clause; fix both facets in one pass when dispatched.
- 📌 defensiveTacticsHandler.js:7 — handle passes campaignName 3rd arg to getRuntimeValue whose real sig (useRuntimeState.js:62) is 2-param — silently ignored, misleading call site (vs misc-effects #1725 claim that 3-arg threading is the convention — two call conventions coexist; worth owner reconciliation). Sibling defensiveTacticsHandler.test.js:54-56/79-86 toBedefined/for-loop idiom upgrades queued (run2#1811).
- ⚠ classifyBucket.js:19 FREE_BUCKETS omits 'legendary' though it claims to mirror turnState.js:24 — chargeSlot(legendary) passes gate, spend() ok:true unchanged => zero-diff turnState write (spurious SSE) instead of intended no-write path; no legendary rows today (run2#1815).
- 📌 assertCanAct family tails: away.test.js marker 2026-11-08 + second-turn.test.js 2026-11-09 stale-ish (re-date at their turns); away lane's per-header 'fast-path untouched' re-pin now redundant w/ main it.each census — drop if touched (run2#1816).
- 📌 server/routes/inventory.js copy unpinned by server tests: transfer-lane strings ('Transfer one item or one currency set per request', 'Party has only N of \"X\"', 'Character <name> not found') + adjust 400 currency-amount copy — only item-lane 400s pinned (inventory.item-intent.test.js); table pins suggested at server-lane turn (run2#1819).
- 📌 animateDeadHandler family: getMonsterSaveBonuses mock is MIRRORED real logic in 5 sibling lanes (confirm/confirm.initiative/confirm.storage/multicast; storage lane embeds mirror-derived saveBonuses bytes) — convert to sentinel or real-helper pass-through at each turn; semantics owner = encounterToInitiative.test.js:159. confirm.test.js 'sets targetName to null' thin test fold candidate; animateDeadHandler.js:52 header comments reference a non-existent fallback (docs-only staleness) (run2#1820).
- ⚠ createUndeadHandler.js:186-212 — success return's logEntries uses a FRESH Date.now() that can differ from the addEntry timestamp at :192 => returned mirror not byte-identical to persisted entry (storage lane masked it with expect.any(Number)) (run2#1821).
- ⚠ truePolymorphService.js:295 — summon ships monster.name verbatim, no getNextUniqueMonsterName uniquification (siblings do) => duplicate combat names + ambiguous name-keyed summoned te.
- ⚠ truePolymorphService.js:351-356 — save-proficiency probe substring-matches ability letters in special_abilities names ('Sprint' => phantom INT prof); dead on disk rows, live for synthetic callers.
  (all four pinned honestly, report-only — run2#1822)
- ⚠ healingHandler.js:673,678 — Healer feat (uses:null, string healExpression '1d6 + 4 + healer_kit') reaches handleFlatHeal and passes the raw expression STRING as heal amount — string math broken in prod; deliberately unpinned (run2#1829).
- ⚠ reactionDamageHandler.js:827 — Energy Redirection featureDescription hardcodes '2d12' regardless of auto.damageExpression (real roll :832-833 uses data expr) => modal text can lie for non-2d12 rows (run2#1832).
- ⚠ reactionDamageHandler.js:360 — applyFailInfliction logs condition 'Disadvantage on next attack roll' unconditionally, ignoring alsoInflicts value (te row correct, log row lies) (run2#1832).
- ⚠ (carried, re-verified) reactionDebuffHandler.js:455 — resolveMapPositions 2-arg call into 3-arg (campaignName,mapName,attackerName): live range gate resolves null, out-of-range refusal silently unreachable; pinned at mock level only (run2#1833).
- ⚠ reactionDebuffHandler.js:505 — wardingFlare range gate: resolveMapPositions 2-arg into 3-arg signature (third instance of the arity defect after :455) => live range refusal unreachable; test rig reproduces skip without cementing (run2#1835).
- ⚠ reactionSaveHealHandler.js:22-32 — generic '<n> * <field>' regex matches ANY field: unknown field (e.g. '3 * monk_level', classes.json:7034) silently heals 0 instead of unparseable-fallback; not live-reachable for reaction_save_heal today, pinned as behavior (run2#1836).
- ⚠ reactionSaveHealHandler.js:112-113 — dcScaling dead knob: currentUses always 0 at DC-calc (>=1 refuses upstream, maxUses hardcoded 1 at :97) (run2#1836).
- ⚠ reactionSaveHealHandler.js:54 — stance gate name-matches 'Rage' while data treats stance via effect:'stance' tag; renamed rage-like buff silently fails gate (design smell, pinned) (run2#1836).
- ⚠ healingHandler.js:347 — hasPhysiciansTouch yields undefined (not false) when specialActions absent; :392 picker adds || false defensively but commit payload doesn't (cosmetic modal-prop divergence) (run2#1846).
- ⚠ saveOnlyHandler.js:111/:133 — success/fail log descriptions hardcode 'Speed halved'/'Stunned' copy regardless of custom effects (cosmetic, pinned) (run2#1851).
- ⚠ coronaAuraUtils.js:76 — getCoronaSaveDisadvantage takes campaignName arg (uses it for getCombatSummary) but loads map via getRuntimeValue('__campaign__','campaignName') instead; diverges from sibling arg-preference pattern (auraOfProtection campaignName || runtime fallback). Novel campaignName-shape read; NOT pinned (would lock suspect behavior) (run2#1852).
- ⚠ campaignService.js:102-103 — updateCharacter lacks server-{error}-body extraction that createCharacter has (:76-84) though server answers 4xx with {error}: renames/conflicts surface only generic statusText (run2#1857).
- ⚠ campaignService.js:29-32/:48-51 — getCharacterFiles/loadCharacters swallow ALL failures to [] — same outage-masquerades-as-empty defect the 2026-11-02 fix retired for getCharacterFolders; header claims intentional split, dead-end remains (run2#1857).
- ⚠ automationExpressions.js:71-72 — getPsionicEnergyDieSize guards playerStats?.level then dereferences playerStats.class UNGUARDED; buildDiceTokenValues:101 passes raw playerStats (not ps||{} copy) => resolveDiceExpression(anyExpr,null) throws while every other token builder is null-safe (loud-fail divergence, pinned honestly) (run2#1860).
- ⚠ automationExpressions.js:12 — resolveUses maps ANY unrecognized string silently to player level (closest analog of the silent-success family; pinned 'unknown_pattern'->5, level0->1) (run2#1860).
- ⚠ CHARINVENTORY LANE NOTE (run2#1874): CharInventory.purse.test.jsx:1 VOID marker '2026-11-17: 2026-11-17' (colon+double-date) — needs space-form replacement at its turn (queue will re-list it since gate fails). equipmentData itself CLEAN on all 5 hygiene points (shared test-utils lane never mocks store — phantom class N/A); 3->2 via same-branch zero-weight merge w/ disk-alms-box positive leg kept.
- ⚠ boonOfRecoveryHandler.js:30-39 — six awaited setRuntimeValue writes have NO .catch unlike addEntry sites :49/:56 => store-write rejection rejects handle() MID-COMMIT, partial latch/HP state possible (reported, unpinned) (run2#1875).
- ⚠ reactionBonusHandler.js:211/:219 — getRuntimeValue activeConditions omits campaignName that the adjacent setRuntimeValue passes (family 🔴-class inconsistent channel addressing, third handler instance) (run2#1877).
- ⚠ reactionBonusHandler.js:402 — null targetAc renders '(Roll 19 >= AC null)' (cosmetic) (run2#1877).
- ⚠ SEVERITY CORRECTION (run2#1880 discovery, applies BACKWARD to earlier filed notes): useRuntimeState.js:63 getRuntimeValue is a 2-PARAM signature — the 3rd campaignName arg passed by ANY getRuntimeValue call site is SILENTLY IGNORED. Therefore prior 🔴/⚠ notes about campaignName 'dropped' vs 'passed' on getRuntimeValue READS (saveAttackHandler :35/:176, saveOnlyHandler :96/:188, boonOfRecovery verify, reactionBonusHandler :211/:219, corona :76) are INTENT-ONLY/cosmetic asymmetries, NOT cross-campaign read bugs — reads key off character store regardless. setRuntimeValue writes genuinely thread campaign (4-arg census rows) — write-side notes stand. Owner should still normalize call shape; re-rank these in the final report. (run2#1880)
- 📐 BOOKKEEPING: batch #242 lanes run consecutively 1865-1879; earlier notes labeled cuttingWords.latch 'run2#1880' — canonical lane numbers: LATCH=run2#1878, MAIN=run2#1879; batch #243 starts run2#1880. (Orchestrator correction 2026-11-27.)
- ⚠ useOverlayEntranceFocus.js:94 — cleanup's fallback setTimeout(restoreFocusIfStranded, 0) NEVER captures/clears its id: when a jsdom env tears down inside that 1-tick window (per-file suite races), callback fires post-teardown => uncaught 'ReferenceError: document is not defined' (whole-suite EXIT:1 with ALL 37,774 tests passing; repro file SaveAttackAoeModal.ma2059 ordering, green in isolation). Test-side drain fix being dispatched as arbitration; owner fix = clearTimeout in effect scope. (run2# boundary-242 incident)
- ⚠ toolValidation.js:78-101 — numWords regex accepts digits 1-10 but wordToNum lacks digit keys => digit counts silently fall back to 1 (quirk-table pinned); :78 no word-boundary anchors: mid-word count matches ('twenty-one ... one different' -> count 1 discarding twenty) — no disk trigger, unpinned (run2#1885).
- ⚠ CHARSELECT NOTE (run2#1888): AOEConditionModal.expiry.test.jsx:1 VOID colon marker '2026-10-16: 2026-10-16' — needs space-form replacement at its lane. CreatureSelectionModal itself: 29->21 blocks/23 cases (7 same-branch consolidations; confirmDisabled latch was UNTESTED at seam — added; badge copy demoted to spellOverlayService-owned pins w/ sibling proof; overlay mocks top-level re-seed).
- ⚠ REACTION-QUEUE MARKER NOTE (run2#1890): useSpellMetamagicFlow.webStamp.test.js:1 VOID colon double-date '2026-10-15: 2026-10-15' — replace at its lane. webDispatch itself 5->4 (source-text caller-liveness pin shed to behavioral webStamp cover; reference-identity toBe upgrades; mid-test clearAllMocks removed; ALL cites re-verified vs index.js today).
- ⚠ greaseAreaSaveHandler.js:184/243/260 — popup/log prose hardcodes 'Prone'/'become Prone' while condition key derives from tracking.condition (data-driven :164/:172) — latent inconsistency (spells.json always Prone today); pinned honestly. ALSO queued-ahead note: greaseAreaSaveHandler.js:106-112 '1_minute'->10 rounds minutes×10 encoding diverges >=1min-combat-scoped canon — honest-bytes pin + #1822 cite recommended at handle.test.js (#1922) lane (run2#1891).
- ⚠ sleetStormHandler.js:381-385 — areaSave lane hardcodes saveType:'DEX' in listener+prose, IGNORES tracking.saveType it stored at :57 (grease twin DOES forward it — real family bytes-divergence; sole producer writes DEX so no prod mismatch, latent-only). Gate-order also NOT family-uniform: sleet area->prone->immunity vs grease area->immunity->prone — shared guard table (#1891 rec) MUST carry per-family order or it launders this (run2#1892).
- ⚠ webAreaSaveHandler.js:177-vs-:342 PROD-NORMAL saveType CONTRADICTION: tracking store written saveType:'DEX' while recurring lane hardcodes 'STR' (behaviorally RAW-correct today; but if anyone applies the grease-twin forwarding idiom here, recurring save silently downgrades DEX) — contradiction pinned honestly (run2#1894).
- 📌 AREA-SAVE FAMILY MAP NOW COMPLETE (grease #1891 / sleet #1892 / stinkingCloud #1893 / web #1894): saveType: grease=FORWARDS, sleet=hardcoded-DEX, stinking=hardcoded-CON, web=hardcoded-STR w/ contradicting stored 'DEX' byte; reject-contract: grease addEntry+save both swallow, sleet/stinking propagate, web addEntry-swallows-but-save PROPAGATES; gate orders: grease area->immunity->prone, sleet area->prone->immunity, stinking no-condition-gate (re-save every turn start), web = sleet-twin order. Recurring-lane popups ALL inline-composed (not spellNoticePopup) — stinking/web headers corrected on this. PENDING OWNER: shared guard-table consolidation rec (must carry per-family order — would launder divergence otherwise). CARRIES: web .zone (#1993) own store-side 'DEX' positive pin; web handle (#1992) minutes×10 :81-82 honest+#1822 cite; #1990 edgeCases: ??0 recurring legs now owned by .areaSave, cast-only face remains.
- 📌 GAP (run2#1913): CharSpecialActions.jsx:823-825 grid-lane result.logEntries flush branch (MN-002) has ZERO component-test coverage anywhere — best home generic grid-lane file (automationClickHandlers/uncovered), NOT UMD lane (real handler logs directly, no logEntries — pinning here would fabricate shape). ALSO modalMocks.jsx:14 'magical_cunning' listed twice (harmless dead-weight in shared harness).
- 📌 (run2#1916) utils.getName mocks diverge across 5 HandOfHealing sibling lanes ((n||'').trim() vs real utils.js:12 'Unknown' coercion) — harmless for current fixtures, faithful-mock pattern to propagate; refusal-note still waitFor's a sync swap (minor, owns its bytes).
- 📌 HealingPool FAMILY PURGE BACKLOG (phantom keys getTargetFromAttacker/addStorageChangeListener + conditionUtils CONDITIONS mirror + stale inline-style claims) — still to purge at own turns: overheal, amount-capacity, pool-clamp-hints, live-conditions-echo.test.jsx, stale-closure (run2#1918-#1924; each lane graph-verified its own imports, headers OVER-LIST — distrust). utils.js mock family-wide retirement candidate (pure object literal, zero imports). ALSO forced-click-on-disabled pins exist at overheal:183/216 — remove at that lane's turn (React suppresses onClick through disabled buttons, probe-verified #1920).
- 📌 HealingPoolModal.jsx:823/:829 duplicate noHealCapacity prop + :417-425 CD-latch-before-charge quirk — family-known, harmless/quirk-pinned, owner cleanup only (no action queued).
- ⚠ travelService.js:64/:81/:98-99 — guards read `cost === null`/`!== null` but table lookup yields UNDEFINED for unknown terrain → NaN silently poisons totals (pinned as current behavior run2#1925). 🗑 travelService.js:69 getHexMoveCost + :92 getTotalTravelTime DEAD EXPORTS zero callers (former carries cost/3-vs-×2 rate contradiction, ledger #2011) → owner-deletion list; isHexOnRoad de-export candidate (internal-only).
- 📌 CARRY weatherService.test.js (now sweeping): stale cite 'travelService.js L94' for getDailyHexBudget — current source line is L86, fix in-lane; must NOT re-pin TRAVEL_PACES/getDailyHexBudget bytes (travelService lane owns full-shape census). useTravelManagement.test.js:15 stubs getDailyHexBudget→6 vs real 4: legitimate, no action.
- ⚠ (cosmetic) charmSpellUtils.js:264 attackScope: targetNames.length > 1 ? 'single' : 'single' — TAUTOLOGICAL ternary, both branches identical, likely 'single'-vs-'all' intent lost; behaviorally inert today, tidy candidate (run2#1927 note, out of lane scope).
- 📌 CARRY charmSpellUtils.metamagic-disadvantage.test.js (still 2026-10-17): carries SAME spellNoticePopup MIRROR-MOCK (line 94, mockImplementation re-baseline at :182) — adopt aura-immunity #1929 real-builder/import-graph-isolation pattern; charmPerson-shaped refusal copy owned by aura-immunity, keep only charmMonster-shaped copy there. (run2#1929.)
- ⚠ summonSpiritHandler.js:220 — getCasterInitiativeValue falls back to Math.random() for absent/blank-initiative caster — nondeterministic initiative sort out-of-combat; left unpinned (untestable deterministically) (run2#1930).
- 📌 summonSpirit duration honest-bytes w/ #1822 cite now on MAIN lane (1h->600 rounds, thrall 1-min->10 rounds CLA-334); cla138/mao sibling markers stale 2026-10-17 (queue-bait, will sweep); cla138 header 'SP-120 chooser default owned by main' wording now folded into main census — theirs to update. (run2#1930.)
- ⚠ DivineSparkModal.jsx x6 (run2#1934, all byte-re-verified): :184 dead guard damageTypes.length>1 && !damageType (damageType inits damageTypes[0]||'Radiant'); :37/:167 '(Maximized)' suffix NEVER renders (setResult omits maximized); :139/:147/:200 unguarded awaits isWithinRange/getCombatContext — rejection strands modal at 'Rolling…' no buttons; :277/:292 window save-result/save-dismissed listeners NO unmount cleanup (leak masked by unique promptIds); :254 '+'+undefined saveBonus -> '1d20+undefined' log (pinned honest as defect-pin); :130/:190 dice consumed BEFORE 30ft range-gate refusal. 1d20+undefined leg kept pinned; saveBonus:0 -> '1d20' leg ADDED replacing same-branch negative.
- 📌 CARRY DivineSparkModal.save-dismissed.test.jsx: phantom logSaveDismissed mock key :46 (component imports only createSaveListener) + applyHealingToTarget undefined-baseline — mirror #1934 purge/re-baseline idiom at its turn.
- 📌 SavePromptModal family mock-factory hazard (run2#1935): sibling lanes (duplicate-mount, dismiss-hygiene, save-dismissed, coverage) mock only 2-3 keys while real graph imports sendSavePrompt/deleteRuntimeKey/setRuntimeObject/getAllStoreKeys — same key-audit+add applies at their turns. dismiss-hygiene :327/:343 objectContaining Done payloads now overlap actions' exact pin — trim to key-shape there. Actions lane purged phantom useSyncedState+listeners, added 4 missing keys.
- ⚠ SavePromptModal.jsx:254-vs-:206 — buildBonusDetail gates Warding Bond token on saveBonus>0 while roll reader folds any TRUTHY (&& b.saveBonus): negative saveBonus changes total but renders NO token (roll/display disagree; pre-roll twin :235 handles negatives). Unpinned per policy (run2#1936). ⚠ cosmetic :767 '+ -12' negative-total copy (implicitly pinned live-breakdown:199).
- 📌 DISCHARGE (run2#1936): 4 missing mock keys added in bonuses lane too (sendSavePrompt/deleteRuntimeKey/setRuntimeObject/getAllStoreKeys) + phantom useSyncedState/listeners purged — hazard now cleared in actions AND bonuses; still owed at duplicate-mount, dismiss-hygiene, save-dismissed, coverage lanes. CLA-324 lastAttack spell-save branch was pinned NOWHERE — now owned by bonuses.
- 📌 (run2#1937) inert-guard face REPLACED (empty saveModifiers kills no mutant -> real-shaped decoy grantor rows killing :110 row-shape-guard); mock hazard cleared in cla034 too; SPOT-CHECK owed: .dodge-2024/.zealous-presence/.rendering likely still carry useSyncedState/listeners phantom remnants.
- 📌 FLAKE WATCH (batch #246): ElementalAttunementModal.phase-flow.test.jsx 'summary stays behind the pending gate' failed ONCE under full-suite load (1018ms = default waitFor timeout) while everything else passed; standalone 16/16 (193ms) + immediate full-suite re-run EXIT:0. Load-sensitive timing brittleness — at that lane's queue turn, widen the waitFor timeout explicitly / convert to sync-or-event assertion per flush idiom (run2#1939 family pattern).
- 📌 (run2#1945) promptQueueCounterText census UPDATED: faces already full-string-pinned at .resolved-header (both arms toBe) + DeathSavePromptModal #1897 + actions/coverage/dismiss-hygiene/duplicate-mount — unit test still absent but modal pins are multiple & exact; rendering lane never mounts counter arms (null-face kept). ⚠ findTargetCharacter/resolveTargetSaveBonus STRING-arm (SavePromptModal.jsx:487-488/:87) now has ZERO pins (roster it.each removed as zero-discrimination) — belongs to a roll lane if anywhere. .resolved-header stale 2026-11-19 + /must make a/i waits — future sweep.
- ⚠ useSaveRerollHandlers.js:20/:28/:48 + savePromptHandlers.js:50/:60/:70 — FF/DS/GM DOUBLE-WRITE same runtime key per click (hook writes, handler re-writes identical value; Indomitable is the only single-write lane). Spend pins use toContainEqual value+campaign shape so a de-dup fix stays green (run2#1946).
- ⚠ SavePromptModal.jsx:729-730 — cross-pool coupling: truthy fanaticalFocusUsed (Barbarian flag) ALSO hides Disciplined Survivor + Living Legend lanes; Living Legend further hides on indomitableUses>=1 — likely-unintended, pinned as-is w/ cross-lane legs (run2#1946).
- ⚠ SavePromptModal.jsx:316(+145) — explicit adv+dis flags: modal keeps MINIMUM labeled (Disadvantage) while displaying BOTH badges (:916); concentration twin offsets to plain d20 (concentrationPromptRoll.js:100, RAW-correct) — modal/arithmetic divergence pinned as-is (run2#1947).
- 📌 CARRY evasion-note-selection.test.jsx (2026-11-24): still carries useSyncedState/listeners phantoms + missing sendSavePrompt — mock-canon sweep at its turn (run2#1947).
- ⚠ src/test/mockComponents.jsx:36/:27/:132 — MockWizard.complete/MockCampaignSelector.onCampaignSelect/MockMap.onOpenMap call props WITHOUT optional chaining while sibling guards use ?. — inconsistent click-safety across shared doubles; latent (all current consumers wire the props) (run2#1950).
- ⚠ ClairvoyantCombatantModal.jsx x4 (run2#1951): :239 inline-style (convention violation); :64/:99 unguarded awaits -> rejection parks modal at step='result',result===null rendering NOTHING (no close path); :238-244 unusable info screen has NO Cancel button (user trapped); :202-203 save-result/save-dismissed window listeners never removed on unmount (post-close store writes possible). Family pattern matches DivineSparkModal :139/:147/:200 + :277/:292 findings (#1934) — same-modal-class defect sweep candidate for owner.
- 📌 Clairvoyant family phantoms (run2#1951): getCombatSummary/loadCombatSummary/clearRuntimeState mock keys present in ALL FIVE sibling files (component imports none) — each queued lane purges its own. Sibling headers' '12 tests' counts now stale (=9) but in-substance maps accurate.
- ⚠ ClairvoyantCombatantModal.jsx:127-129 queue-trim filter keys en.target+effectKey+source but IGNORES ef.target while sibling te :120 / buff :135 filters honor it → cross-target cla clocks over-trimmed on save success; asymmetry now pinned as current behavior w/ one-line fix noted (:129 ef.target===targetName) (run2#1953 refines #1951 family flag).
- ⚠ HurlThroughHellModal.jsx defect cluster (run2#1956; all pre-existing/flagged, pinned honest): :273 inline-style (flag-only); :39-41 pact decrement vs pactSlotsAvailable unreconciled, absent cell writes -1 (pinned); :95/:101/:128/:137 hardcoded 'Hurl Through Hell Damage'/'Psychic' ignores action.name/damageType (pinned); :233-234 save listeners in handleConfirm w/o cleanup (pinned); :52-53 rollExpression-null AND legit total-0 both silently fall back to damageTotal prop (both arms pinned); :74-75 null combatSummary -> applyDamageToTarget(null,...) (pinned); :100 roll-row total=finalDamage contradicts own rolls/formula (pinned); :34/:37/:41 uncaught awaited writes can strand null-result stage (flag-only). Same defect FAMILY class as Clairvoyant #1951/DivineSpark #1934 — owner sweep candidate.
- 📌 CARRY (run2#1956): .saveResults.test.jsx stale :212 addExpiration cite (actual :187) + 15ms sleep at :98 -> microtask flush; resultScreen NEXT: no hasUse=false confirm (pact ledger = branches-exclusive), no addEntry-row/popup re-pins.
- 📌 (run2#1957) resultScreen 3->2 cases (fiend arm = same-:297-branch dup; fail arm re-cut w/ Orc-DEX name/saveType interpolation duty). branches header :13-14 my-lane cite now stale (2-arm) — update at their next sweep.
- 📌 PROCESS NOTE (run2#1962): lane temporarily reverted a source fix (bug-adv-chip) to prove pin bite, then restored; orchestrator git-status check on DiceRollResult.jsx + src/services/combat confirmed CLEAN afterward. Policy hardened for future dispatch prompts: NO temporary source edits for mutation-proving (use contradicted-value fixtures instead) — already written into run2#1963 prompt.
- 📌 (run2#1963) CharSpecialActions.modals DISCHARGED the #1913 logEntries-branch gap (:823-825 now pinned present+absent legs w/ entry identity). Recs: modalOnClose.weapons:73-80 weaker open-routing dup -> defer to modals lane at its turn; modalMocks.jsx :14 dup 'magical_cunning' + payload-echo-span upgrade (shared harness, report-only); combatSuperiority MODAL_DISPATCH setter has NO component-level pin anywhere — natural home = lane overriding useCombatSuperiorityModal w/ stable capture.
- 📌 (run2#1966) modalsInline VACUOUS-PIN catch: queryByText('Destructive Stride') could NEVER match (node text 'Destructive Stride:') — masked null-census leg fixed via mount-testId probes + positive controls. Portent Cancel now owned here (was covered NOWHERE). #1963 header drift reported: 'Popup-RESULT handling -> modalsInline' actually lives automationClickHandlers/useMagicDevice; 'lineage -> modalsInline' actually gnomishLineage lane. ⚠ POTENTIAL HOLE: elfish lineage confirmElfisLineage host has ZERO component-lane coverage (service tests only) — ownership to verify before filling. Dups: handlers.test :153-203 Bolstering/Encouraging confirm-skip twins (modalsInline now exact-args both ways); combatHandlers Moonlight-YES/Portent re-pins + :133 toHaveLength(1) redundant length pin.
- 📌 PROCESS NOTE (run2#1967): lane AGAIN attempted a temporary source mutation (violating hardened rule), self-reported, reverted same-command; orchestrator git status + git diff on CelestialResilienceModal.jsx independently confirmed CLEAN (empty). Two incidents in two lanes (1962, 1967) — dispatch prompts from now on put the NO-SOURCE-EDIT rule as the FIRST scoping bullet in bold caps. Legit discrimination proof standards (contradicted-value + exact-copy + identity witnesses) restated in 1968 prompt.
- 📌 (run2#1969) MapContextSync source CONFIRMED skipSync-clean (:55/:72 mirrors always skipSync=true, guard-free force-stamp sole POST lane — no SSE-loop defect possible). Recs: dedupe.test :52-61 + read-only.test :58-72 overlap the new sequence test's single-mount/one-POST face — trim candidates at own turns.
- 📌 (run2#1970) slow lane refreshed: #1931 dead-mock purge DONE here (7 modals + 2 mirrors + executor + hasTacticalShift; SpellDetailPopup KEPT as deliberate lazily-child-absence-pin exception). Overlap note report-only: spells #1911 :336 Thorn-Whip hit-args duplicates slow's chip-arg threading branch — if max-trim ever wanted, spells' pin is the drop candidate (args ownership assigned to slow per #1911).
- ⚠ CharSheet.handlers.js:268/:389-vs-DiceRollResult.handlers.js:103/149/213/233 — damageTypes fallback NEVER fires on upstream payloads: builder emits damageType?[damageType]:[] and [] IS TRUTHY for ||, so 'no damage type' dispatches EMPTY types array to applyDamageToTarget/resistance-math instead of intended fallback; both consumer legs pinned verbatim (pins fail-by-design if ||->?.length fix lands) (run2#1971 closes #1933 gap w/ re-aim: click-handler was pin-nothing site, real branches at :268/:389).
- ⚠ summonSpiritHandler.js:304 buildSummonedMarker — no-Concentration marker HARDCODES duration:'1_minute' regardless of stamped duration (10-minute + instantaneous casts still write '1_minute'; pinned as current bytes cla138 tests 2/3); :414 buildSummonCastLabel same producer-contract assumption in prose '(duration 1 minute)' (cosmetic label face) (run2#1972).
- 📌 (run2#1972) LOUD :377 refusal seam NOW PINNED (times(1) exact-bytes console.error + zero-clock census + non-clock writes still commit) — main's :355 silent asymmetry stays unpinned-by-policy. SP-120 header wording UPDATED per #1930 note. mao-huge-slam: stale 2026-10-17 marker noted, trio-split wording already aligned.
- 📌 (run2#1977) FLAKE FIX TEMPLATE PROVEN in-family: 12 sync-polling waitFors -> act-flush + direct asserts (saveResultBusLive 1->0 delta anchor); configure({asyncUtilTimeout:3000}) is patience not the fix — phase-flow queued lane should copy. Stale cites owed at own turns: .deactivation/.test.jsx/.elemental-data inline-style flag :579-603,653 -> :597-621,673; summary header's ':290-340' ref -> ~:745+.
- 📌 (run2#1978) summary lane: harness DECLARED NPC-branch (no Fire-failed collision w/ player-save's player line); defect redisplay ([5]=8 double-roll contradiction) pinned honestly via REAL computeDamageAfterSave (mirror stubs purged). Stale-cite debt now consolidated for owner turns: .error-handling header cites player-save rejection at :290-340 (now ~:758); .deactivation/.test.jsx/.elemental-data carry :579-603,653 (real :597-621,673). Product notes added: jsx:692 resolution-order, jsx:578 hardcoded description.
- ⚠ OpenHandTechniqueModal.jsx:91-98 — never passes committed to shared ChooserModalFooter (family precedent AttackRiderModal.jsx:349 committed={dispatched}); apply awaits indefinite save-listener so Apply stays clickable during pending window -> re-click re-dispatches (double save-prompt + double log). DELIBERATELY UNPINNED (pinning would ossify the bug — first such no-pin-by-design call in family; fix with latch THEN add times(1)-during-pending pin) (run2#1983).
- 📌 (run2#1983) phantom saveType prop REMOVED from fixture (component destructure never accepts it, host never passes — fixture-vs-signature audit added to dispatch rec); CHOOSER_FOOTER_LABELS singular/plural trap: /Apply Effect/ regex blesses 'Apply Effects' — exact-copy rule for all chooser-footer lanes.
- ⚠ PolymorphSelectionModal double-dispatch defect-face (run2#1984, report-only per #1983 precedent): handleConfirm synchronous, Apply never latched (no committed), double-click protection parent-unmount-ONLY. NOT pinned (would ossify). Base lane may document-or-file at its turn. Also noted: mock ??-vs-|| swallow nuance pinned in-file; base-lane recs queued for its turn (exact no-results tail, exact Movement: bytes).

## RUN4 Batch #250 flush (2026-11-27, run2#1985-#1999)
- ⚠ SearingVengeanceModal.jsx:14 — UI copy "Blinded until end of your turn" vs classes.json `until_end_of_current_turn`; reaction triggers on the trigger creature's turn — displayed duration may mislead (pass #1988; tests honestly pin shipped string).
- 📌 AOEConditionModal.results-face.test.jsx — ~60-line mock/harness block duplicates overlay lane (`overlayHarness` base stub + `makeCtx`); extract shared `AOEConditionModal.test-utils.jsx` (SaveAttackAoeModal.test-utils.jsx pattern exists) when owning lane is queued (pass #1989).
- 📌 AOEConditionModal.expiry.test.jsx:265/:274 — summary-count tests duplicate summary assertions riding save-flow NPC fail/success tests; trim candidate when that file is queued (pass #1990).

## RUN4 Batch #251 flush (2026-11-27, run2#2000-#2014)
- ⚠ HypnoticPatternShakeModal.jsx:28 — addEntry payload hardcodes `abilityName: 'Shake Out Stupor'` while header/action use custom `featureName` (:19/:49): log row can disagree with action name unless normalizing is intentional (pass #2013).
- ⚠ rangeValidation.js:199 isHostileNPC — null/unknown attitude treated hostile, so service-unknown placed NPCs count as reactions threats; old mock-era test implied exclusion intent; behavior now honestly pinned (pass #2014).
- 📌 ElementalAttunementModal.summary.test.jsx:40 — cross-cites deactivation exact-payload block "at :267-277", line-shifted by #2003 rewrite (now ≈:271-282); re-cite or reference symbolically on that lane's turn.

## RUN4 Batch #252 flush (2026-11-28, run2#2015-#2029)
- ⚠ COVERAGE GAP: services/combat/steps slasher.js & piercer.js have NO step-level test files; useAttackDamageResolution.feats lane (#2026) is their sole crit-gate/behavior coverage — owner decision: create step tests or accept lane-level pinning (pass #2026).
- 📌 WizardProgressBar.jsx:10-13 — dynamic inline `style` width violates no-inline-styles convention (project rule); refactor candidate (pass #2019).
- 📌 steps-config.js:269/:281 — getVisibleSteps/getDisplayNumber silently ignore `isEditing` though callers pass it; param shape misleading, contract-wise harmless (pass #2020).
- 📌 EncounterModal.jsx:10 — header claims role="dialog"+aria-modal; save/load panel renders role="presentation"+plain .ct-modal (chrome only in embedded DeleteConfirmModal); doc drift (pass #2028).
- 📌 MonsterAction.ma1378 (~:25) cites ma0611 clobber-guard (now lives solely in ma1378's fused lock); MonsterCardModal.ma0558 header cites ma0611-djinni:2353 (was stale pre-trim; behavior at ma0558's own :180) — re-cite on those lanes' turns (passes #2022/#2023).
- 📌 EncounterBuilder.join-failure.test.jsx test 2 — successful-join addEntry+navigate leg partially subsumed by #2028 ordering+payload owner; slim to no-error-toast pin on its turn.
- RECIPE (standing): MA-04xx/05xx spellcasting twin lanes (ma0421, ma0532, ma0552, ma0558, ma0576, ma1323 family analogues) — replace subset loadSpells mocks w/ disk-faithful tables (dead 2024-fallback stale-pin class), consolidate per-monster twin renders to one e2e + data-locks (proven 10->3 / 34->21 at #2022/#2023).

## RUN4 Batch #253 flush (2026-11-28, run2#2030-#2044)
- ⚠ StepsOfTheFeyTauntModal.jsx:217-224 — handleSkip emits free-cast prose but logs NOTHING and skips the token-move seam, unlike handleFreeCastSkip's CLA-037 every-resolution-logs fix; neutrally pinned in integration lane, not endorsed (pass #2041).
- 📌 StepsOfTheFeyTauntModal.jsx:538/:558 — inline `style={{ color: '#ccc' }}` in disappearing/refreshing confirm bodies violates no-inline-styles; render lane deliberately scopes its zero-style pin to the chooser only (passes #2038/#2044).
- 📌 noTargetRefusal.test.js:2-6 — header claims usage lane re-pins monster-side bytes through the re-export; stale after #2030 (bytes now sole-owned there). MonsterCardHelpers.ma0314-archmage:101 /3\/Day · 0 left/ e2e regex droppable if direct pin stands (pass #2030).
- 📌 targetEffectDefinitions.test.js — add thri_kreen_bite_poison description-copy guard to its census block: prior pin in ma1584 removed at #2031, prose now unpinned anywhere.

## RUN4 Batch #254 flush (2026-11-28, run2#2045-#2059)
- 📌 WizardStepNumbering.test.jsx:86-101 ('renders gap-free shifted numbers for the 5e flow') now folded-able: tab-number face co-located into WizardSidebar step-list at #2051; display-number tables stay in steps-config lane (pass #2051).
- 📌 'Saved — takes no damage' prefix: staged-petrify shed its copy (#2059); remaining owners staged-sleep:174 (as completion signal — could migrate to addTargetResult signal) + damage-edge-cases:~202 (sole prefix owner candidate) (pass #2059).
- 📌 difficultyBands.js has NO unit test file; calculateDifficultyIndex covered only via EncounterBuilder.helpers UI test (pass #2045 header note).

## RUN4 Batch #255 flush (2026-11-28, run2#2060-#2074)
- 📌 useCharActionsAutomation.js:184 — `auto?.trigger && auto.trigger !== '' &&` logically redundant ahead of `=== 'after_casting_action_spell'`; :474 `|| []` unobservable behind Array.isArray guard on :475. Harmless tidy (pass #2065).
- 📌 MonsterCardModal.guiding-light-ancient-gold.test.jsx:177 — exhausted-(3/3) leg duplicates generic exhausted gate (service monsterLegendaryUses.test.js:171 + canonical modal leg at legendary-uses #2063); trim when queued (pass #2063).
- 📌 pounce-ancient-gold / pounce-dracolich / pounce-shadow-dragon lanes each re-run the delegated-press face; keep one, trim rest when queued (pass #2063).
- 📌 lair-sibling headers carry stale #610-style line refs into lair-actions lane (now function-ref canon): lair-sand-cloud-young-blue, lair-lightning-arcs, lair-insect-cloud — header-only refresh on their turns (pass #2061).
- NOTED FIXED: useInitiativeEffects restoreCalmEmotions multi-condition clobber (#351-era note) — current source does single merged activeConditions write; verified at #2070.
- RESUME FOLD RECS carried: StepNumbering :86-101 foldable (from #2051); summary.test.jsx:40 re-cite (#2003); join-failure slim (#2028); noTargetRefusal header re-cite (#2030) — all still pending their lanes' queue turns.

## RUN4 Batch #256 flush (2026-11-28, run2#2075-#2089)
- ⚠ CelestialResilienceModal.jsx:15 — description hardcodes 'Choose up to 5 allies…' while maxTargets is a separate prop: copy↔cap decoupling that fix#164 eliminated in ShortRestModal; benign while classes.json maxAllies:5, drift-prone; interpolate at that lane's turn (pass #2076).
- 📌 useCharActionsAttackHandlers.js:318-324 — finally-block re-nests `if (brutalStrikeChoice?.useBrutalStrike)` identical to enclosing guard; inner always true there (harmless dead logic) (pass #2084).
- 📌 MonsterCardModal.ma0853-githzerai-psionic-defense.test.js:65-67 — monsterReactionUsesRemaining fresh/spend re-pins near-duplicate at-will-sentinel parameterized table; trim candidate on its turn (pass #2078).
- 📌 modals/CelestialResilienceModal.test.jsx — icon-typo pin + note-interpolation duplicate the shared picker contract now covered once via #2076's open test; consider trim when queued (pass #2076).

## RUN4 Batch #257 flush (2026-11-28, run2#2090-#2104)
- 📌 monsters.json cambion row carries dead prose-era fields spell_save_dc:14 + spellcasting_ability:'Charisma' alongside canonical save_dc/save_type (unread by seam) — owner-side disk cleanup candidate (pass #2092).
- 📌 SilenceModal.jsx:66 comment cites old test name 'nothing castable until a target is picked' (renamed at #2104 to '...confirm gated at zero') — stale doc ref, fix when source lane is touched (pass #2104).
- 📌 Re-cite on next turns: ma0459-cambion header :11, ma0532 header :14, ma0536 header cite 'ma0543:213' -> render face now ma0543-cyclops-oracle:146 (moved at #2094 restore).
- 📌 ma0552-dao :205 post-refusal store byte = mild redundancy pattern cut at #2096; low-priority trim on its turn (pass #2096).
- NOTE #2094: prior-pass lesson generalizes — before treating a cite as dangling-owner, CHECK whether the cited face was deleted from the owner lane (restored dual-tier render here).

## Batch #259 flush (2026-11-28, run2#2120-#2134)
- 📌 src/components/char-sheet/useAttackDamageResolution.js:449 — trailing `...ctxOverrides` raw spread re-applies every override verbatim, making resolveDamageContextFlags' per-key `?? ctxOverrides` lines behaviorally redundant/untestable through the hook seam. Pass run2#2132.
- 📌 src/components/char-sheet/useAttackDamageResolution.js:604 — push branch `String(option.effect).match(/(\d+)/)?.[1] || 15` inherently indistinguishable from hardcoded 15 (exact-match gate admits only 'push_15ft'); no test can separate. Pass run2#2133.
- 📌 src/components/creature-selection/CreatureSelectionModal.test.jsx (path per its own folder) — heavy CSS class-name pins (secondary-target-selected/-disabled, .secondary-target-row) candidate for class-pin-shedding pass; also :289 'unlimited selection when maxTargets undefined/0' lane deserves a NaN-tolerance audit so tolerance isn't silently widened. Rec from run2#2127.

## Batch #260 flush (2026-11-28, run2#2135-#2149)
- 📌 src/components/character-creation/MagicInitiateModal.test-utils.js:470 — tautology `allSpells: allSpells || allSpells` (dead right operand, behaviorally inert, misleading); tidy pass candidate (passes run2#2139/#2140).
- 📌 src/components/char-sheet/useInitiativeEffects.effectClearing.test.js:33 + useInitiativeEffects.buffClearing.test.js:26 — stale getAllStoreKeys mocks + comments claiming boonOfCombatProwess imports it (false since per-creature-seam-law retirement; only getRuntimeValue/setRuntimeValue imported). Purge on their turns (rec from run2#2138).
- 📌 useInitiativeEffects.buffClearing.test.js:137-141 exact-name table — could gain 'Awakened Mind' row to generalize mechanics (optional; run2#2138).
- ⚠ (observation, by-design-flagged) src/components/char-sheet/...ModalHandlers trio — `!targetNames` guard admits empty array through to bulwarkOfForce/zealousPresence/psychicWhispers services (modals gate selection themselves; unpinned by choice; run2#2137).

## Batch #261 flush (2026-11-28, run2#2150-#2165)
- 📌 MonsterCardHelpers.flat-hit-damage.test.js header — TRIPLE stale-cite: cites ma0747-composite-damage ':53,69'/':52-57' (dead ranges; retract inert-row cite-skip, actual coverage auto-damage-roll/enlarged-damage) + goat-ram-charge ':202' (file ~155 lines; re-point to 'MA-0885 monsters.json data lock' describe). Passes run2#2160/#2161.
- 📌 MonsterCardModal.cultist-flat-secondary.test.js header cites ma0747 ':54-57' — dead range; live owner is handlePlainDamage.secondaryDamage.test.js:334. Pass run2#2160.
- 📌 MonsterCardHelpers.ma0314-archmage-counterspell.test.js header cites ma1120:104/:116 + gated-reaction :244-259 — lines no longer exist after rewrites. Passes run2#2152/#2156.
- 📌 MonsterCardHelpers.usage.test.js header :3-4 cites ma0305:14 by line number — shifted after rewrite; convert to describe ref. Pass run2#2153.
- 📌 MonsterCardHelpers.ma1563-swarm-save-damage.test.js:13 + MonsterCardModal.ma1563-swarm-save-damage.test.js:12 — cite tarrasque swarm lock at dead ranges :156-165/:150-165 (lock now ~:82-91 first describe); Helpers-side :14 'same file :55' Swallow parse leg should drop (re-read shed). Pass run2#2162.
- 📌 ma1264 + ma1266 parser tests — '+'-joined unparseable grammar guards fold candidate into diceRoller.test.js rejection tables; row-derived roll legs become inert once rows are verbatim locks (ma1267 recipe). ma1608 test 2 re-pins bytes now full-row-locked in owners — shed-with-cites candidate. Pass run2#2157.
- 📌 src/components/char-sheet/modals/WeaponMasteryModal.jsx — uses inline styles, conflicts with no-inline-styles convention. Pass run2#2164.

## Batch #262 flush (2026-11-28, run2#2166-#2180)
- 📌 useInitiativeEffects.js:293 — `currentFP >= maxFP` clause outcome-redundant with later `newFP > currentFP` check (no distinguishing input). Non-defect; tests correctly pin observable no-write. Pass run2#2177.
- 📌 Audit overlap: CharActionModals.stalkersFlurry-resume.test.jsx vs useAttackDamageResolution.stalkersFlurryResume.test.js — possible twin coverage; keep stronger owner when either is queued. Pass run2#2172.

## Batch #263 flush (2026-11-28, run2#2181-#2195)
- 📌 useMapLoader.js:124 — loadedMapNameRef reload guard keyed on mapName only; campaignName/characters changes never reload document (#799, standing, honestly pinned). Pass run2#2194.
- 📌 Map.tool-interlock.test.jsx tests 4/6 re-drive single-tool routing rows (gridPointerDown args + honest-zero) now exclusively owned by Map-tool-handlers matrix — shed to pure interlock-state bytes when queued. Pass run2#2187.
- 📌 services/maps/hexViewMath.test.js — add dedicated hexGridPixelBounds describe (currently pinned only via hex-map hook tier). Pass run2#2184.
- 📌 Factions.duplicate-name.test.jsx header cites stale describe names ('duplicate-name guard'/'save and edit' -> now 'save'/'modal lifecycle'). Pass run2#2191.
- 📌 Factions.conflict-reload.test.jsx test 2 console-assert partially overlaps Factions.test server-rejection — slim to no-Reload-button contrast. Pass run2#2191.

## Batch #264 flush (2026-11-28, run2#2196-#2210)
- 📌 handlePlainDamage.multiTarget.test.js:186-188 — twin bytes re-pin owned by popupData lane; keep fan-out-order legs only; header ':579' cite stale. Pass run2#2204.
- 📌 attackRollBonuses-cla048-celestial-rider.test.js:10-12 lane-split note stale post-#2208 trim (guards CANON only in natural20-celestial now; zero-guard stays automationBonuses). Pass run2#2208.
- 📌 MonsterCardModal.ma1853-archlich-cast-cantrip.test.js:112 — cites ma1850:40/:170 by line; retarget to 'MA-1850 monsters.json data lock' describe. Pass run2#2197.
- 📌 docs/test-setup-playbook-archive-2026-11.md:1543 — mergeCombatSummaryWithCharacters factory claim stale for sp069 (mock purged). Pass run2#2201.
- ⚠ STANDING: useMapLoader.js:124 #799 mapName-only reload guard (honestly pinned). attackRollBonuses.js:304/:311 3-arg call into 2-param getRuntimeValue — catalogued quirk, not defect.

## Batch #265 partial flush (2026-11-28, run2#2211-#2224)
- 📌 Standing carry-ins un-retired: ma1853:112 stale cite (#2197 rec); cla048 header lane-split note (#2208 rec); multiTarget :186-188 trim (#2204 rec); hexViewMath hexGridPixelBounds describe (#2184 rec).
- 📌 initiative.localhost-gate.test.jsx:225 — ArrowRight routing row restates initiative-callbacks GM-side bytes; cite owner instead of owning. Pass run2#2225.
- 📌 navigationHandlers.test.jsx:16 — keydown listener cite stale (Initiative.jsx:564 -> :991). Pass run2#2225.

## Batch #266 flush (2026-11-28, run2#2226-#2240)
- 📌 ItemsPanel.jsx:89 players=null degrade arm has no unit test (mount smoke is sole proof) + comment references "legacy map document" slip-through — no-legacy sweep candidate. Pass run2#2231.
- 📌 src/services/shared/abilityLookup.js — no test file; ladder/normalize pinned only via conditionUtils. Create lane, then shed 6 delegated rows. Pass run2#2240.
- 📌 navigationHandlers.mn013-parry-latch / wm008-vex-latch headers cite old numeric lines — cite test names from updated cited-face map. Pass run2#2226.
- 📌 navigationHandlers.js:408-409 source comment cites Initiative.jsx:705/:563 (drifted) — awareness only. Pass run2#2226.

## Batch #267 flush (2026-11-28, run2#2241-#2255)
- 📌 MonsterCardModal.terrifying-presence-dracolich.test.jsx "legendary header authors numeric uses:1 (MA-0620)" — strict subset of pounce-dracolich full-row header lock; removable. Pass run2#2242.
- 📌 pounce-shadow-dragon / pounce-ancient-gold / damageless-spell-save-leg:20 (barlgura:191 drift) — numeric cites stale; retarget to describe refs on next touch. Passes run2#2242/#2248.
- 📌 CreatureCard.conditions.test.jsx + older badge-family siblings: pre-canon full-byte pins (getByText without tier clauses, stale dates) — same census/canary recipe applies when queued. Pass run2#2253.
- 📌 STANDING (unchanged): 🔴 automationPassives.js:162 legacy branch; 🔴 LogHpHealingEntry.jsx:155 "Healed (undefined)"; 🗑 LogEncounterEntry dead arms; #799 useMapLoader.js:124; WizardStepSpells.jsx:364 ordinals.

## RUN4 batch #268 flush (2026-11-28, lanes run2#2256-#2270)
- ⚠ MonsterCardHelpers.js:2863,3058 — returns `saveSuccess` while every log producer uses `saveResult`; likely origin of the dead branch above. (run2#2264)
- ⚠ attackRollPostDamage.js:317 — `rollResult?.total || 7` silently fabricates 7 poison damage on null roll; contradicts no-fallback/#1044 loud-refusal doctrine. (run2#2266)
- ⚠ handleCleaveTargetSelected (attackRollDamageSteps/cleave lane) — `!ctx.rollDamage` early-return leaves modal open + `_cleavePending` unresolved; believed unreachable in production wiring, pinned honestly in t6. (run2#2265)
- 📌 lineOfSightGate.js:6 — header comment cites computeEffectiveWalls; code calls computeMovementObstacles (comment-only drift). (run2#2261)
- 📌 attackRollDamageSteps-automationBonuses.test.js:547 — header cites natural20-celestial by line numbers; re-cite by test name at its next pass. (run2#2268)
- 📌 attackRollBonuses-cla048-celestial-rider.test.js header — "CANON in automationBonuses AND natural20-celestial" stale post-#2208 (automationBonuses keeps only <=0 arm). (run2#2268)
- 📌 attackRollBonuses.js:419 — comment cites frenzy label at :71-74; actual location :133-136 (dead cite). (run2#2268)

## RUN4 batch #269 flush (2026-11-28, lanes run2#2271-#2285)
- 📌 steps/observers.js — three .catch handlers use two console.error prefix styles ('[observer] ...' vs '[observers:log-error]'); cosmetic unify. (run2#2276)
- 📌 attackRollPostDamage.masteryDoneTerminal.test.js t1 (masteryDone wiring bytes) strictly subsumed by golden census in attackRollDamageSteps.test.js — fold when that file is maintained (keep t2 ordering leg). (run2#2272)
- 📌 steps/features/shieldBash.test.js — restoreBaseAttackAfterBash describe belongs in a co-located shieldBashBaseAttack.test.js when that leaf enters the queue (this file only re-exports). (run2#2274)
- 📌 CreatureCard.badges.test.jsx header delegation 'condition/concentration break-click -> conditions.test.jsx' half-stale: concentration-x leg lives in CreatureCard.secondTurnBadges — re-point. (run2#2285)
- (VERIFIED NOT-A-BUG, pinned both faces: CreatureCard.jsx:648/289 condition-badge click live for player visitors via canRoll=player||localhost while concentration is localhost-gated — intentional per-player-roll design.) (run2#2285)

## RUN4 batch #270 flush (2026-11-28, lanes run2#2286-#2300)
- 📌 HexMap.jsx:846 — dynamic inline style={{cursor}} on map SVG violates no-inline-styles canon (run2#2296)
- 📌 POILayer.jsx — inline style objects on text/hit rects, canon-discouraged (run2#2297)
- 📌 POILayer.enter-click.test.jsx:115 — 'non-enterable POI drag lane unchanged' restates POILayer.test.jsx's now-stronger dispatch test (exact once-each + second-POI id binding) — delete there or add counts (run2#2297)
- 📌 MonsterCardModal.paralyzing-breath.test.jsx — relocate real sweepCombatScopedExpirations test into expirationQueue.test.js so component lane sheds last infra leg (run2#2293)
- (Phantom-discarded: 'HexMap.trio-mirror 35->26' delivery named a nonexistent file; its bug claims NOT filed — owner re-check: getPartyIcon null-branch arms only via live POILayer delivery.)

## Data Authority record — Blindness/Deafness 2024 higher_level stripped (2026-12-03, improve run)
- ⚠ LANE GAP (discovered, OUT OF SCOPE, for a future cycle): the same row's authored text says "At the end of each of its turns, the target repeats the save, ending the spell on itself on a success" — the engine applies a flat `expiryRounds:10 until:'combat'` clock with NO repeat-save prompts (BlindnessDeafnessModal.addConditionToCreature). Repeat-save-at-turn-end adjudication is unimplemented on this lane (compare Dominate Person's damage-triggered repeat prose, also un-enforced).

## toggleBuff re-cast audit (2026-12-03 owner ruling, improve globe-recast-disclosure) — discovered, NOT fixed
- ⚠ LATENT (no disk row can reach it today): `buffAllyHandler.js:9-26` consumes `auto.usesMax/uses` UNCONDITIONALLY before the toggleBuff at :28 — if any `buff_ally` row ever declares uses, a press while active spends a use and only REMOVES the buff (the Globe shape this audit just disclosed away on the picker lanes). Today only the Haste spell rows carry `buff_ally` (both rulesets) with NO uses → dead branch. When a uses-bearing buff_ally row lands, apply the shared `recastToggleOffDisclosure` pattern (buffToggle.js) or gate consumption on `!wasActive` like `buffHandler.consumeBuffUse` (buffHandler.js:247-248).
- ⚠ FACE SKEW (no slot/SP/uses spend; reaction economy only): `reactionBonusHandler.js:428-431` (Defensive Duelist `handleAcBonus`) calls `toggleBuff` FIRST and on `wasActive` returns "X is already active" — but the toggle already REMOVED the standing buff, so the copy claims active while the state is off. Zero-spent (reaction chip lane), outside this audit's affected family; honest repair = `isBuffActive` pre-check before the toggle (buffHandler corona/trickster idiom). Not touched this run (scope discipline).

## RUN4 batch #271 resume flush (2026-12-10, lanes run2#2301-#2311; carried from interrupted batch — sources: state-file CURSOR/RESUME notes)
- 📌 shared-trip.test.js:150 — dup cancel scenario restatement; fold into lane-unwired negative (run2#2301).
- 📌 coverService half-cover-sign collapse — half-cover sign tests can collapse (run2#2306 carried rec).
- 📌 EventDialog.jsx:39-40 — inline styles violate no-inline-styles canon (run2#2305).
- 📌 malison trio byte-plain prune (ma1827/ma1830/ma1834) — twin-recipe byte-plain prune x3 (run2#2310 carried rec).
- 📌 MonsterCardModal.paralyzing-breath sweeper relocate -> expirationQueue.test.js (run2#2293 carried rec).
- 📌 badges.test.jsx header re-point (run2#2285 carried rec).
- 📌 ConditionEffectBadges.spell-effects.test.jsx:177 — carried rec, pre-tail detail lost (file path resolved at flush; re-derive at lane turn).
- 📌 ConditionEffectBadges REMOVE_HANDLERS 6-arm gap — carried rec, pre-tail detail lost (REMOVE_HANDLERS lives in ConditionEffectBadges component; re-derive at lane turn).

NOTE: POILayer.enter-click:115 restatement deletion already in this file (#270 flush, line ~1136) — not re-filed. Inline-style 📌 HexMap.jsx:846 + POILayer.jsx already filed (#270 flush).

## RUN4 batch #272 flush (2026-12-10, lanes run2#2312-#2326)
- ⚠ POIContextMenu.jsx:132 — (hasLink ? 5 : 4) over-counts linked POIs by one slot: Link/Unlink share the SAME single MenuOption slot, so linked menus allocate height for 5 rows but render 4 → 22px dead space at bottom of every linked-POI menu (height 118 vs 96); contradicts the helper's own invariant comment; unpinned (census checks names only, clamp tests use unlinked POIs) (run2#2324).
- ⚠ POIContextMenu.jsx:104/:113/:304 — link-picker geometry: last picker row baseline always exactly 6px above Delete's (vs 22px row rhythm); at fontSize 11 descenders collide with Delete's caps and Delete renders inside the picker background rect; honestly pinned (code-derived) at POIContextMenu.viewport-clamp.test.jsx:107-108 — browser verification needed before any fix, existing pin would flip (run2#2324).
- 📌 charSummaryCalc.js:216 — wind_walk resistanceTypes display fold (buff-stamp resistances folded into allResistances) has ZERO coverage in any char-summary test; recommend one case in CharSummary-BuffResistances.test.jsx or CharSummary-ResistanceTypes.test.jsx (run2#2315 carried rec).
- 📌 questsService.js:9 — JSDoc claims @returns {Promise<{quests: Array}>} but line 20 returns a bare array (data.quests || []); modal unwrap handles both, no behavioral impact (run2#2323).
- 📌 Wind Walk reverted-phase badge label ("Wind Walk — Return to Cloud (1 min)") unpinned anywhere; press behavior service-covered (run2#2314 carried note).

## RUN4 batch #273 flush (2026-12-10, lanes run2#2327-#2341)
- ⚠ useMapLoader.js:408-470 (renderFreshMap, create/rejected-load lanes) — resets journeyTrailRef/journeyTrail/resumedTripRef but NEVER travelStateRef.current or travelInit, while the adopt path resets all (adopt :276/:279/:281). In-place switch to a map whose load misses/is rejected keeps the previous map's travelState bytes riding the new map's first save envelope (:468) + renders stale travelInit = cross-map trip/trail resurrection. Reachability caveat: only miss/reject targets (existing targets go through adoptLoadedTrip which resets). Create-lane trail re-seed (:435-436) currently untested — pin the full law AFTER the fix (run2#2330).
- ⚠ Heroes' Feast 5e-prose off-by-one (OWNER-RULING CANDIDATE, not a code fix — Data Authority: code follows disk): public/data/spells.json Heroes' Feast description says "Up to twelve OTHER creatures can partake" (caster + 12 others = 13) but gate creatureTargets includes the caster and CreatureSelectionModal.jsx:522 counts every selection (caster included) against maxTargets: 12 → a 5e caster can feast only 11 others. 2024 text ("Up to twelve creatures") unambiguous under the byte; owner dispatch 2026-11-30 explicitly authored maxTargets: 12 on both rows (spellGateHelpers.js:18 cites). Run2#2337.
- 📌 useSpellMetamagicFlow.returnValue.test.js:182-265 — hand-maintained PENDING_GETTERS + SPELL_HANDLERS lists provably stale (missing pendingWindWalk/pendingTrueSeeing + handlers — the exact lanes green through the Wind Walk outage); subsumed by spellGates.host-audit's dynamic flow-layer test. Replace with dynamic derivation from buildPendingStates/getGateSpellNames or narrow to CORE_FUNCTIONS + STAGE_KEYS (run2#2338 rec).

## RUN4 batch #274 flush (2026-12-10, lanes run2#2342-#2356)
- 📌 campaignKeys.last-attack.test.js:22-24 — stale header comment lists combatSummary as "Excluded by design" but it joined CAMPAIGN_KEYS 2026-12-10 (body :70-77 already acknowledges); comment-only cleanup (run2#2344).
- 📌 applyDamage.js:1217 — seam call-site wiring armorOfAgathysOnDamageApplied into every damage application has no test in src/services/rules/combat/ — wiring-gap candidate for that file's pass (run2#2346).
- 📌 armorOfAgathysHandler.js:218 — passes a third campaignName arg to getRuntimeValue which takes only 2 params — harmless no-op, tidy candidate (run2#2346).
- 📌 ~10 sibling handler tests embed the same redundant drain-matrix rows owned by concentrationBackstopDrainMatrix.test.js (77 tests): longstriderHandler (~200-230), protectionFromPoisonHandler, aidHandler, bladeWardHandler, heroesFeastHandler, starryFormHandler, avengingAngelHandler.frightfulAura, monsterSelfBuff, silenceHandler, holyNimbusHandler — same trim in their own queued passes (run2#2347 + run2#2350).
- 📌 turnStartEffects.js:276 — seam invoking applyGuardianOfFaithTurnStart not explicitly pinned (turnStartEffects test files mock past it) — informational (run2#2350).
- 📌 clearAllExpirationEffects_rest_cleanup.test.js:36/:40/:45 — mocks for rangeValidation/slowHandler/tashasLaughterHandler likely equally unreachable dead mocks (same barrel-graph proof as rest-convergence); audit in that file's pass (run2#2352).
- 📌 windWalkHandler.js:215 — plural-target popup description branch (targets.length > 1) unpinned cosmetic copy, non-defect (run2#2351).

## RUN4 batch #275 flush (2026-12-10, lanes run2#2357-#2371)
- ⚠ blockChecks.js:56 — reverting-gate `why` clause hardcodes "transformation back to cloud form" but isWindWalkReverting (windWalkService.js:103-107) fires for phase==='reverting' in BOTH directions; a to_normal revert (cloud buff still standing) logs a wrong-direction refusal reason. Log-only cosmetic; refusal itself rules-correct both directions (run2#2361).
- 📌 blockChecks.test.js:151-155 — ownership note delegates "reverting/gaseous refusal bytes" to blockChecks.wind-walk; after pruning the GASEOUS half is fully owned by B2 + beast-spells + write-site pins (reverting delegation stays valid). Also :12-20 gate enumeration omits the WW2 reverting leg (blockChecks.js:55-67) (run2#2361).
- ⚠ narrationService.js:15 + :430 — comments claim the sanitizer's two copies are "pinned to each other by tests on both sides" but server/services/ai/promptBuilder.test.js contains NO test for sanitizeNarrationLine (exported promptBuilder.js:517) — server half unpinned; queue server-side sanitizer coverage (run2#2365).
- 📌 SpellDetailPopup.sp-sp015-summon-upcast.test.jsx:8-9 — header claims "first-available pre-select lives in SpellDetailPopup.rendering.test.jsx"; skip-to-payable variant actually lives in zeroSlotCue (basic pre-select remains in rendering) — comment-only cleanup (run2#2369).
- 📌 SpellDetailPopup.jsx:524 — variable `isDispelMagicAsBonusAction` misleadingly named; implementation is registry-driven per :523 comment (behavior correct) (run2#2371).

## RUN4 batch #276 flush (2026-12-10, lanes run2#2372-#2386)
- 📌 CharActionModals.inline-modals.test.jsx:50 + CharActionModals.async-confirm-handlers.test.jsx:381 — mock the unused handleClearWard member; drop when those files are next maintained (run2#2376).
- 📌 handleNpcSaveDamage.advanced.test.js:216 — optionally add maxHp: 13 to the bloodied-threshold hp_change assertion (the removed metamagic-lane test was the only other pin of that field) (run2#2375).
- 📌 auraOfVitalityHandler residual coverage gap: player maxHp BUCKET-FIRST precedence (bucket hitPoints vs row maxHp disagreement) now unpinned — removed internal test was the only pin; row-fallback law (the actual 2026-12-07 bug) remains pinned (run2#2384).
- ⚠ saveProcessing.js:881-887 — armRepeatSaveClause legacy fork keys only on ABSENCE of repeatSave.effect → non-FP rows with legacy-shape repeat_save misroute to the FP leg. Live instance: Arcanaloth "Banishing Claw" (monsters.json repeat_save {save_type:'Charisma'}, no effect, dc 17) → failed save arms frightful_presence te + strips a Frightened condition never held + grants immunity + logs "Frightened by …'s Frightful Presence (DC 17)" for a demiplane-trap action. Reachable via MonsterCardModal.jsx:1658/:2191. Needs OWNER RULING on the routing fork (e.g. key on condition==='frightened') (run2#2383).
- 📌 frightfulPresenceService.js:47 — comment cites "saveProcessing.js:864" for the forwarding seam; actual line is 887 (run2#2383).
- 📌 saveProcessing.* family — other saveProcessing.*.test.js files reference expirationQueue and may carry similar queue-leg tests (owner: expirationQueue.test.js); audit in their own passes (run2#2381).
- 📌 useSpellMetamagicFlow.sp075-magicMissile-upcast.test.js:7-8,135-137 — comments claim the full totals matrix lives in spellGates.magicMissile.test.js; it lives in spellDamageUtils.magicMissileDarts.test.js — comment-only touch-up (run2#2385).
- ⚠ useConfirmableFlow.js:190→225-245 — object-transport heal confirm fired WITHOUT targetName still pays the slot (:190) and stamps the cast row targets:[undefined] (:225-230) before the runner's !targetName guard (useSimpleSpellHandlers.js:124/:248) swallows the cast. Likely UI-unreachable (picker always supplies a target); honest test pins "no trigger, pending cleared"; owner awareness only (run2#2386).

## RUN4 batch #277 flush (2026-12-10, lanes run2#2387-#2401)
- ⚠ useSpellMetamagicGates.js:427+435 + spellGates.js:955 — tryGateSpell returns the handler's raw result UN-AWAITED and `if (handled) return` treats it as handled; the four async gates (spellGates.js:98 gateHoldPerson, :173 gateCharmPerson, :677 gateAnimalFriendship, :779 gateAuraOfLife) always return a truthy Promise, so an async-gate REFUSAL (e.g. Hold Person vs all-Ooze board, Aura of Life w/ no party) silently drops the cast — no pending, no fallthrough to the paid lane, no refuse-log/popup — while sync-gate refusals fall through. Behavioral asymmetry; OWNER RULING needed (refuse-must-log-and-popup face per SP-080/SP-125 family, or awaited fallthrough). Tests pin both faces honestly (run2#2387).
- ⚠ choiceStorage.js:22 — read-path campaignName override is DEAD: passes a 3rd arg to getRuntimeValue (arity 2, useRuntimeState.js:141); callers elementalAffinityHandler.js:17, fiendishResilienceHandler.js:15, boonOfEnergyResistanceHandler.js:14 pass it expecting campaign-scoped reads that silently never happen (run2#2394).
- 📌 choiceStorage.js:18 — stale JSDoc "@returns ... or undefined"; store returns null for missing keys (useRuntimeState.js:152); tests pin null (run2#2394).
- 📌 useSyncedState.js:65 — comment "every existing caller ignores the return" is stale: MusicPlayer.jsx:849 awaits commitMusic(...); behavior correct, comment-only (run2#2393).
- 📌 useRuntimeState.js:117 — seedTrackedResources' store.get(key) !== value guard makes seeding a stored undefined impossible (absent ≡ undefined); test-helper limitation, no production impact (run2#2393).
- ⚠ quiveringPalmHandler.js:243 — applyDamageToTarget is async (applyDamage.js:1150) but called WITHOUT await here: applyResult?.finalDamage on a Promise is always undefined → the resistance-adjust console.error (:245-247) is UNREACHABLE in production (?? fallback is the only live path) and any rejection becomes an unhandled rejection. ~9 sibling un-awaited call sites look like the same family (executeAttackRider.js:65, aoeService.js:78, giantAncestryUtils.js:76, portentHandler.js:224, reactionBonusHandler.js:147, radianceOfDawnHandler.js:79, wrathOfTheSeaHandler.js:113, helpers.js:625, attackRollPostDamage.js:171 — unverified, follow-up audit) (run2#2400).
- 📌 quiveringPalmHandler.shockwave.test.js:162-182 — "logs console.error when applyDamageToTarget adjusts damage" pins the dead branch above via sync mockReturnValue({finalDamage:27}) production never produces; re-pin (mockResolvedValue) or delete once the handler awaits (run2#2400).
- 📌 useMetamagicHandler.js:85-87 — mutates the caller's result.options array in place when appending 'Psionic Sorcery'; harmless today (pending clears before re-confirm) (run2#2389).
- 📌 spellGates.magicMissile.test.js header — "hook-level gate wiring → useSpellMetamagicFlow.gate.test.js" slightly stale for Magic Missile specifically after the gate-test trim (no coverage hole: host-audit pins registration, magicMissile lane pins payload) (run2#2387).
- 📌 MM lv1 confirm path executes in 3 files (spellConfirm, confirm-payloads, sp075-magicMissile-upcast lv1 case) — foci differ (sp075 uniquely owns payment-options contract); future consolidation candidate: fold lv1 base into spellConfirm.test.js (which claims lv1 baseline ownership), leaving upcast tiers in sp075 (run2#2388).

## RUN4 batch #278 flush (2026-12-10, lanes run2#2402-#2416)
- ⚠ buffHandler.js:232-236 + draconicFlightService.js:20,25-30 — Aasimar "Heavenly Wings" (2024/races.json: same fly_speed_equals_walk_speed effect + recharge:'long_rest', dispatched via temp_buff → buffHandler) hits the retract lane, but endDraconicFlightBuff strips only buffs named exactly 'Draconic Flight': retraction silently no-ops (no buff removal, no log) while the popup says "toggled OFF"; the handler ignores the service's false return. Wings stay active until the clock matures (run2#2403).
- 📌 buffHandler.js:355/371 — activation popup renders the raw disk enum to users: "activated on yourself (10_minutes)" — underscore text never normalized for display; display-only (run2#2403).
- 📌 draconicFlightService.test.js header — claims registration-side ownership by a "Draconic Flight modal lane" that doesn't exist; the clock registration lives in buffHandler (run2#2403).
- 📌 post-fix assertion handoff (tied to the two 🔴 above): after an owner fix of `.bonus` → `.saveBonus ?? .bonus`, strengthen useLoggedDiceRollDamage.death-strike's failure test to assert `saveBonus: 3` (log row) + `deathStrikeSaveBonus: 3` (popup) — currently omitted with a comment at the assertion site; handlers/handlePlainDamage.deathStrike.test.js re-arm test is the alternative carrier (run2#2406).
- ⚠ useLoggedDiceRollSaves.js:190 — logQuickRollEvasion names a chooser-ticked Leading Evasion fold 'Evasion' while the prompt-save lane logs 'Leading Evasion' (saveProcessing.cla211-leading-evasion.test.js:116) — cross-lane log-label inconsistency; the contested label deliberately left unpinned (run2#2407).
- 📌 archdruidWildShapeService.js:1 — stray legacy `// @improved-by-ai` marker on a SOURCE file (marker canon is for test files; out of test-maintain scope, noted for the owner) (run2#2412).
- 📌 quiveringPalmHandler.catchCoverage.test.js:185 — incidentally pins exact release popup copy (toBe); canonical owner is quiveringPalmHandler.test.js — suggest dropping the copy pin there (run2#2415).
- 📌 quiveringPalmHandler.successCatch.test.js:128 — incidentally pins exact happy-path popup copy; same suggestion (run2#2415).
- 📌 quiveringPalmHandler.handle.test.js:186,206 — incidental toContain('Quivering Palm set on Goblin') in the resource-default lane; ALSO its marker is stale (2026-10-15) and its useRuntimeState mock lacks deleteRuntimeKey which the real targetEffectsBucket imports — latent hazard if a future test reaches the evict branch (run2#2415).

## RUN4 batch #279 flush (2026-12-10, lanes run2#2417-#2431)
- ⚠ public/data/2024/classes.json (Circle of the Stars → Starry Form) — row declares resourceKey:"starryFormUses" but starryFormHandler.js:83,107 hardcode 'wildShapeUses' and never read auto.resourceKey; the row's own prose ("expend a use of your Wild Shape feature") makes the code rule-correct; the disk byte is dead/misleading — DATA/CODE inconsistency for OWNER RULING (run2#2417).
- 📌 same Starry Form row carries no uses field → the usesMax>0 branch (starryFormHandler.js:88-105, incl. the distinct no_uses_remaining refusal) is unreachable from production data — custom/homebrew-only lane (run2#2417).
- 📌 same Starry Form row prose typos: "restores Hit Points to a creative" (→creature), "When you maize an Intelligence" (→make) — display-text data defects (run2#2417).
- 📌 twinklingConstellationHandler.test.js:471 — SF3 missing/corrupt-queue test is a strict subset of starryFormHandler's it.each over the same shared helper — removal candidate; :424 mode-switch test near-identical to the base-lane test, unique value is only the twinkling wiring — slim to ordering-only pin (run2#2417).
- ⚠ saveProcessing.js:490 — resolveFailedSaveRiderDamage's ?? (getRuntimeValue('campaign','lastAttack')||{}).finalDamage fallback is dead: the sole producer (MonsterCardModal.jsx:2277→:2307) unconditionally stamps saveRiderAttackDamage (honest 0 on miss), and the code's own comment (:450-452) notes lastAttack is REPLACED by the save descriptor before grant — no-fallback-policy violation (dual-read leniency), not a behavior defect (run2#2418).
- 📌 stale comment pointers to the deleted useSpellMetamagicFlow.returnValue.test.js: useSpellMetamagicFlow.simple-handlers.test.js:19, useSpellMetamagicFlow.special-paths.test.js:20, spellGates.host-audit.test.js:54 — repoint to handler-guards + host-audit (run2#2423).
- ⚠ auraOfLifeHandler.js:115 — getCombatSummary(campaignName) called WITHOUT await here while handle awaits the same function at :34; currently harmless (real getCombatSummary is a synchronous cache read, combatData.js:79) but if it ever becomes async, addConcentration receives a promise and throws (unguarded in concentrationService.js); a null summary (empty cache) throws the same TypeError — near-unreachable only because empty rosters early-return (run2#2424).
- ⚠ barkskinHandler.js:82-94 — re-applying Barkskin to a target that already has the buff skips only the buff write: addExpiration still re-arms the 600-round clock, addEntry still logs "cast Barkskin… AC becomes 17", and the target counts toward appliedTargets → popup reads "1 target(s) gained Barkskin" though nothing changed. Spell text: "has no effect" on an existing target — clock reset/false log suspect; duplicate target names hit the same path (run2#2425).
- 📌 buffBackstopClock.js — no dedicated test file; its loud fallback path (unparseable duration → HASTE_AUTHORED_DURATION constant + console.error) is no longer pinned anywhere after the advanced-effects lane switched to the authored-duration path — a small dedicated buffBackstopClock.test.js (parse/fallback/no-clock) would close it (run2#2426).
- ⚠ buffHandler.js:747-755 — handleTricksterBlessing builds allyTargets with a filter admitting ALL creature types (player/npc/monster) and does NOT exclude the caster, despite the "ally selection" comments (:86, :746) and the sibling corona/telepathic lanes both excluding self; the UI (SecondaryTargetModals.jsx:92) passes the list through unfiltered — possible honest pin of loose targeting (run2#2427).
- 📌 buffHandler.psychic-whispers.test.js:134 — modalName-only anti-regression pin now subsumed by the stronger telepathicSpeech modal-contract case in buffHandler.modal-delegation.test.js; removal candidate, though it serves the CLA-276 multiTarget gate concern — orchestrator's call (run2#2427).
- ⚠ conditionHandler.js:17 — saveDc: auto.saveDc || 'ability' truthiness-demotes a numeric saveDc: 0 to an ability-based DC, contradicting the contract buildSaveDc itself pins ("returns numeric saveDc as-is, including 0 (never a truthiness demotion)" — savePrompt.js:56, pinned savePrompt.test.js:170-173). Latent only: no "saveDc": 0 exists anywhere in public/data/** (verified) (run2#2428).
- 📌 conditionHandler-necroticShroud.test.js:147-162 — "channel_divinity typed feature remains gated at 0 charges and carries live charges" duplicates canonical charge-gate + passthrough coverage now in conditionHandler.test.js — trim to its CLA-239 witness role or drop; :120-126 durationRounds===2 expectation duplicates the duration table — its conditionName/saveType assertions are CLA-239-specific and stay (run2#2428).
- ⚠ invisibilityShared.js:67 — the shared log description unconditionally appends "Spell ends if target makes an attack roll, deals damage, casts a spell, or rolls initiative." to GREATER Invisibility log entries too; both disk rows (public/data/spells.json:5085 5e, public/data/2024/spells.json:6483) and the spell text have NO attack-end clause for Greater Invisibility (ends on spell cast/concentration loss). invisibilityHandler.test.js:11-14 already flagged the phrasing regular-only and required parameterisation "before the greater lane reuses it" — the greater lane now reuses it unparameterised; tests deliberately do not pin the clause (run2#2429).
- ⚠ hasteHandler.js:86-89 vs :52-61 — in a multi-target cast where a target is already hasted, the buff write is skipped but the returned description still claims that target "gained Haste" (:78 still logs the cast for it) — user-facing inaccuracy in an edge case, currently pinned behavior; SAME FAMILY as the barkskinHandler.js:82-94 re-application finding (run2#2430).
- 📌 hasteHandler.js:101 — isHasteActive has no consumer outside the barrel re-export (automation/index.js:616); isStoneSkinActive/isBarkskinActive/isInvisibilityActive share the identical pattern → barrel API surface, not a haste-specific dead export (run2#2430).
- 📌 heroesFeastHandler.js:132 — Math.min(currentHp + hpIncrease, currentHp + hpIncrease) is a dead expression (min of two identical values); harmless vestige (run2#2431).

## RUN4 batch #280 flush (2026-12-11, lanes run2#2432-#2446)
- ⚠ invisibilityShared.js:89-90 — single-target popup description always names the CASTER as beneficiary ("${playerStats.name} gained ${abilityName} from ${action.name}") even when the sole target is an ally; the multi-target branch lists targets, the single branch never does — misattributed player-facing copy on a single-ally cast (run2#2432).
- ⚠ invisibilityShared.js:63-68 — LIVE-CONFIRMED in source (reinforces the batch #279 entry): the shared log's attack-end clause fires unconditionally for Greater Invisibility via greaterInvisibilityHandler.js:41; no disk row or spell text has that clause for Greater (run2#2432).
- ⚠ tempHpBuffHandler.js:237 — `if (usesMax > 0)`: with CHA modifier ≤ 0 (and no uses key, per the dead operand above) the uses check is silently skipped → unlimited Mantle of Inspiration uses, no refusal popup. Data declares uses_expression 'CHA modifier', recharge 'long_rest'; whether a minimum-1 floor is required is an OWNER RULING; not pinned by a test (run2#2440).
- ⚠ avengingAngelHandler.js:252-256 vs :284 — latent write race: the player branch's aura-target update is a fire-and-forget read-modify-write inside promise.then that reads the store pre-:284-write; in a mixed NPC-fail + player-fail scenario the two POSTs to avengingAngelAuraTargets can land out of order, dropping either side's failures from damage-cleanup tracking (frightened conditions + expirations survive). Not tested — nondeterministic in production; a mock-order pin would be false confidence (run2#2442).
- 📌 avengingAngelHandler.js:240 — `dcSuccess: false` passed to createSaveListener; describeSaveRoll (savePrompt.js:588-589) only recognizes 0/0.5 so false renders "full success" — sibling no-damage feature massFearHandler.js:107 passes 'none'; cosmetic log-wording inconsistency, tests pin current value honestly (run2#2442).
- 📌 avengingAngelHandler.js:221 — `rawRolls: [roll1, roll1]` duplicates one roll; every other producer passes two distinct rolls and SavePromptModal.jsx:617-618 renders a length-2 rawRolls as "5, 5" — display quirk, honest pin kept (run2#2442).
- ⚠ gloriousDefenseHandler.js:56 vs :20-21 — display AC uses `attackEvent.effectiveAc ?? targetAc` but the CHA-adjusted new AC is computed from `targetAc` alone; when effectiveAc differs (e.g. cover) the verdict is evaluated against a different AC than the popup shows; pinned as current behaviour in the still-hits table case 3 (run2#2444).
- 📌 shieldOfFaithHandler.js:53-63 vs :72-81 — already-shielded target: buff write skipped but the expiration clock IS refreshed and a "Target's AC increases by 2" log row IS written + counted in "targets gained +2 AC"; likely intentional timer-refresh but the wording overstates; multi-target test honestly pins current behavior (run2#2439).
- 📌 drain-matrix trim family REMAINING: barkskinHandler.test.js (~339-387) + wardingBondHandler.test.js drive the real expirationQueue from handler tests — same canonical-owner trim applied today to longstrider/mageArmor/protectionFromPoison/bardicInspiration/holyNimbus/avengingAngel-frightfulAura; a wider grep shows ~30 handler test files referencing queue functions — worth a queued audit, not actionable piecemeal (run2#2433/#2434 carry-overs).

## RUN4 batch #281 flush (2026-12-11, lanes run2#2447-#2461)
- ⚠ vowOfEnmityHandler.js:12 (and :65) — `classLevel?.channel_divinity || classLevel?.class_specific?.channel_divinity_charges || 2` treats an AUTHORED `channel_divinity: 0` as absent. Live in public/data/2024/classes.json: Cleric L1 and Paladin L1–L2 have channel_divinity: 0 with no class_specific charges → those levels resolve to the default 2 charges instead of 0 (a level-1 Cleric passes the Vow of Enmity gate). Rules-wise 2024 Cleric/Paladin gain Channel Divinity at L2/L3 — a level below should be refused, not granted 2 uses. Test pins the quirk honestly; fix needs an OWNER RULING per data-authority policy (run2#2448).
- ⚠ oceanicGiftHandler.js:74 — confirm seam reads `getRuntimeValue(...) ?? 0` while the handle seam (:31) and EVERY sibling wildShapeUses handler (naturesSanctuaryHandler.js:62,191, wrathOfTheSeaHandler.js:59, wildShapeCreatureBuilder.js:103) read `?? maxWS` — an unset counter passes the handle gate but confirm spends from 0 → writes -1 (pinned by the renamed test with a fix-update comment) (run2#2449).
- ⚠ oceanicGiftHandler.js:76 — only the double variant re-checks cost at the confirm seam; the single variant spends unconditionally, so a counter dropping between handle and confirm also goes negative (run2#2449).
- ⚠ wrathOfTheSeaHandler.js:35-55 vs :63 — the refusal() helper logs refusal rows WITHOUT the W13=A machine reason token and without characterName, while logFeatureRefusal (no-Wild-Shape refusal) includes both — two divergent refusal-row shapes in one handler (contract drift, not behavior break) (run2#2450).
- 📌 wrathOfTheSeaHandler.js:90,100 — activation copy hardcodes "10 minutes" even when automation.duration parses a non-default token (e.g. '5_minutes' → 50-round clock): clock and user-facing copy diverge for authored non-default durations (latent; canonical feature is 10 min) (run2#2450).
- 📌 wrath_of_the_sea_end expiry-clear (clearExpirationEffects.js:573 handleWrathOfTheSeaEnd) — ZERO test coverage anywhere in src/services/rules/effects/*.test.js despite the old header claiming it — queue a dedicated clear-lane test (run2#2450).
- 📌 dead restoreUses FAMILY: fiendishLegacyHandler.js:131, elfishLineageHandler.js:168, gnomishLineageHandler.js:96 export the same pattern; their test files pin it (fiendishLegacyHandler.test.js:218, elfishLineageHandler.test.js, gnomishLineageHandler.test.js) — queue those three for the same trim alongside a source-side dead-export sweep if the owner approves. Family now: stonecunning, fiendishLegacy, elfishLineage, gnomishLineage + buffHandler.js:720 restoreAdrenalineRushUses + healingRoll.js:11 rollHealingForAction (run2#2451).
- 📌 naturesSanctuaryHandler.js:99 — hardcoded landMappings table duplicates the disk-owned machine-readable map (public/data/2024/classes.json:3950-3953, public/data/classes.json:5385-5388); values currently match, but Data Authority makes the JSON canonical — divergence risk if disk is edited (run2#2452).
- 📌 naturesSanctuaryHandler.js:221 — activation popup text hardcodes "15-foot cube within 120 feet … Lasts 1 minute … 60 feet" while auto.cubeSize/range/duration/moveRange are config-driven (range even stored from config at :200-201) — latent text-lies-if-config-differs, invisible under current disk values (run2#2452).
- 📌 tirelessHandler.js:34 — spends a use (setRuntimeValue currentUses-1) BEFORE the invalid-roll guard at :40, so a defensive roll failure consumes a use with no temp HP, no log row, no refusal row. Unreachable in practice (rollExpression always returns a total in production); flagged because the refusal-log fleet law assumes pre-spend refusal points (run2#2453).
- 📌 clockworkCavalcadeHandler — the `spentSP > 0` "N SP spent to restore the use" suffix branch in confirm-level ability_use logs is unpinned (one-line template conditional; noted for a future pass) (run2#2454).
- ⚠ darkOnesLuckHandler.js:40-42 — the recency guard ("No recent ability check or saving throw") is a player-facing refusal (prerequisite missing, fleet-wide pattern per refusalLog.js:1-15) but returns WITHOUT a `<feature>_refused` log row, unlike the uses-zero arm promoted to logging (W13=G12c comment :28-30). Test honestly pins current behavior (addEntry not called) (run2#2457).
- 📌 darkOnesLuck zero-uses refusal row asserted in both lanes (mock lane full description string; integration test :128-133 automationType/reason + call count) — intentional per headers; orchestrator may want the integration-side log pin trimmed to store-state only (run2#2457).
- 📌 darkOnesLuckHandler passes campaignName as a 3rd arg to getRuntimeValue (arity 2) — harmless ignored argument, same family as choiceStorage.js:22 ⚠ (there the dead arg carried caller EXPECTATIONS; here it is inert) (run2#2456).
- 📌 autoRerollHandler.js:286/:127/:142 index `class_levels[(level)-1]` positionally while getBardicDieSize (:182) uses `.find(cl => cl.level === level)` — inconsistency diverges if class_levels is ever not a level-indexed array (a removed test artifact exposed exactly this); unconfirmed against production data shape (run2#2461).
- 📌 autoRerollHandler.js:370 — still-miss branch assigns `result = handleAttackRoll(...)` WITHOUT await (the :367 hit branch awaits) — functionally harmless today (no side-effects on a miss) but an asymmetry worth a glance (run2#2461).

## RUN4 batch #282 flush (2026-12-11, lanes run2#2462-#2476)
- ⚠ initiativeHandler.js:72-77 — Bardic Inspiration is consumed BEFORE the roll; a null rollExpression result would silently waste the use with no popup. Practically unreachable (rollExpression('1dN') returns null only for empty/unparseable formulas — diceRoller.js:123,158), so the !rollResult guards at :77/:195 are effectively dead code. Spend-before-guard family (cf. tirelessHandler.js:34) (run2#2463).
- ⚠ initiativeHandler.js:10-13 vs :134-135 — inconsistent max-BI resolution within one file: resolveBardicMax uses positional `class_levels[(level||1)-1]` + `|| proficiency`; the regain handler uses `.find(cl => cl.level === level)` + `?? proficiency`. Equivalent for contiguous level data; diverges on level gaps or an authored 0 (same inconsistency family as autoRerollHandler.js:286/:127/:142 vs :182) (run2#2463).
- 📌 massFearHandler.js:115 — target-log description hardcodes "uses Mass Fear!" regardless of option.name; a custom ability name appears in abilityName/popup but the sentence still says "Mass Fear" — cosmetic copy inconsistency (run2#2464).
- 📌 SaveAttackAoeModal.fey-melody-variant.test.jsx:261,289 — carry the same Q3 queue-lifecycle legs that expirationQueue.test.js proves exhaustively — same redundancy pattern trimmed in the demogorgon-gaze lane; candidate for that file's own pass (run2#2465).
- 📌 useSpellMetamagicFlow.complex-handlers.spells.test.js:458 — stale comment: "Path storage and skip are owned by multi-stage.test.js" — path-storage ownership correct, but TP skip is owned by special-paths.animal-polymorph.test.js:285-315 (run2#2466).
- 📌 coronaOfLightHandler.js:40 — log description hardcodes 'Corona of Light' while buff name/expiration buff name/popup all propagate action.name — a renamed/custom-named ability logs a mismatched name (same family as massFearHandler.js:115) (run2#2468).
- 📌 dragonCompanionHandler — handle/confirm pass a 3rd campaignName arg to getRuntimeValue (arity 2; ignored — benign, consistent across siblings, cf. choiceStorage.js:22 ⚠ where callers HAD expectations); depleted-popup block duplicated verbatim between the two exports (maintainability); DragonCompanionModal.test.jsx:41 comment references shifted line range (run2#2469).
- 📌 dragonWingsHandler.js:5-6 — stale header comment claims the clock carries "the until:'combat' sweep marker", contradicting the enforced ladder (600 rounds ⇒ until:'rest'); :49 thrown error text uses retired pre-ladder "combat-scoped" terminology — comment/copy only, behavior correct (run2#2470).
- ⚠ animalFriendshipHandler.js:127 vs :168 — inconsistent metamagic threading: the listener lane passes `disadvantage: action.metaCtx?.metamagicHeighten`, the NPC auto-roll hardcodes `false`; AND animalFriendshipService.js:67-75 never sets action.metaCtx, so the threading is unreachable in production — no test added (would enshrine the inconsistency) (run2#2471).
- 📌 animalFriendshipHandler.js:20 — dead parameter: applyAnimalFriendshipCharm takes `action: _action`, unused; caller at :206 still passes it (run2#2471).
- 📌 banishmentHandler.helpers.test.js (#1873) — tests 2-4 now duplicate #1874's documented absorbed set; only unique content is the "read campaign:targetEffects once per predicate call, never writes" pin (L51-61) — reduce/absorb in that file's own turn (run2#2472/#2473).
- 📌 imprisonmentHandler.helpers.test.js — header references the retired dispatchSaveResult L46-51 seam map + stale line numbers; comment-only staleness (run2#2474).
- ⚠ turnStartEffects.js:731-739 — applyConfusionTurnStart re-logs type `condition`/action `turn_start_behavior` with the same fields handleConfusionTurnStart (confusionTurnStartHandler.js:53-61) already logged → EVERY confused turn-start writes TWO identical log entries. Owned by the turnStartEffects lane (run2#2476).
- 📌 protectionFromEvilAndGoodHandler test mock — useRuntimeState mock lacks deleteRuntimeKey (the real targetEffectsBucket imports it); no current or planned test hits the evict branch here; eviction law owned by targetEffectsBucket.test.js (run2#2467).
- 📌 combatStanceHandler.applyStanceOption.test.js — "sets flySpeed when chosen option has flySpeed and player is not wearing armor" + "allows flySpeed when noArmor is false" pin two halves of the same gate; optional consolidation when that file comes up (run2#2462).

## RUN4 batch #283 flush (2026-12-11, lanes run2#2477-#2491)
- ⚠ aidHandler.js:88 — `Math.min(currentHp + hpIncrease, currentHp + hpIncrease)`: both arguments identical, so the Math.min is a no-op (dead expression); LIKELY A LOST CAP against the new max HP. Same dead-Math.min family as heroesFeastHandler.js:132 (📌 #280 flush) but with a stronger lost-behavior hint — if a max-HP cap was intended, heals can exceed max (run2#2478).
- ⚠ reactionBonusHandler.js:796-799 — applyInspiringMovement stamps self `inspiringMovementNoOA` (+expiration) UNCONDITIONALLY, ignoring the `noOAs` flag, while the ally's no-OA stamp is gated on it (:750) — inconsistent self-vs-ally behavior when `noOAs: false` (test pins current behavior honestly) (run2#2480).
- 📌 reactionBonusHandler.js:819 — campaign log line always states "Movement does not provoke Opportunity Attacks." regardless of `noOAs` (the popup correctly omits the sentence at :808) — with noOAs:false the log overstates the grant (run2#2480).
- 📌 banishmentHandler.helpers.test.js (#1873) — UPGRADED rec: fully subsumed by banishmentHandler.isBanishmentBlocked.test.js (all 4 of its tests have strictly stronger versions there, which additionally pin null/undefined arms and the ignored campaignName arg) — recommend deleting #1873 WHOLE in a later pass (run2#2481).
- 📌 calmEmotionsHandler.js:295 — addConcentration(combatSummary, casterName, 'Calm Emotions', spellDc) hardcodes the spell name while the rest of handle uses action.name (popup, ability_use log, storeSpellLastAttack) — a custom-named cast registers concentration under a name no action.name-matching consumer finds; hardcoded-name family (massFearHandler.js:115, coronaOfLightHandler.js:40) (run2#2482).
- 📌 confusionHandler.test.js (#1890) + confusionTurnStartHandler.test.js (#1891) — same stale 2026-10-16 marker + same useRuntimeState seam as the saveResults lane: both likely need the deleteRuntimeKey mock addition if their lanes ever write an empty te bucket; #1890's header references stale line numbers + the pre-bucket te-write shape — queue for their turns (run2#2483).
- 📌 faerieFireHandler.summary.test.js header (~L23-25) cites #1908's now-consolidated test name ('should call addTargetResult with failure details' → 'should record the failed save: …'); #1907/#1909 headers carry stale handler line refs ("outlineTarget L28-111" now L41-124; "automationRouter.js L255" — faerie_fire isn't routed there) — same fix family, their turns (run2#2484).
- 📌 imprisonmentHandler.js:58 — getRuntimeValue('campaign','targetEffects',campaignName) passes a 3rd arg the real 2-param signature ignores: dead argument implying a campaign-scoped read that does not exist (the store is a module-global Map keyed by characterKey only) — ignored-arg family (choiceStorage.js:22 ⚠ is the harmful instance; darkOnesLuck/dragonCompanion/imprisonment are inert) (run2#2485).
- 📌 AreaEffectTargetModalBase.jsx:47-57 — trapEffectBlocksAttack re-implements the same-source rule inline, generalized across forcecage/maze/banishment/imprisonment — owner-decision consolidation candidate (flagged in the helpers-test header) (run2#2485).
- ⚠ truePolymorphService.js:228 — `bronze_statue: 'fa-statue'`: fa-statue is NOT in FA Free (no statue: key in icons.yml); CreatureCard.jsx:138 renders the stored icon → MISSING-GLYPH AVATAR IN PROD. ObjectTransformModal.jsx:12's chip was fixed to fa-monument (valid) but the service table never followed — pinned as shipped (run2#2488).
- ⚠ truePolymorphService.js:249 vs :412 — case-sensitivity split: the forward incap check is case-sensitive `includes('incapacitated')` while object-revert strips case-insensitively → a stored 'Incapacitated' suppresses nothing forward and duplicates (run2#2488).
- 📌 truePolymorphService.js:284 — log composes `an ${objectType}` raw: "an stone_block" (wrong article + snake_case key) — cosmetic, pinned honest (run2#2488).
- 📌 truePolymorphService.js:281-282 (+ confirm twin :204-206) — log entries hardcode `saveDc: 0, success: false` regardless of the actual save — cosmetic dishonesty, pinned in #1983/transforms (run2#2488).
- 📌 truePolymorphService.js:149 — summon branch passes `slotLevel: spell.level || 9` but summonCreatureFromObject doesn't destructure it → silently dropped (pinned in #1985) (run2#2488).
- 📌 truePolymorphHandleModes.test.js header — still names the now-deleted "#1984 .queries" lane — harmless tidy for a future pass (run2#2487).
- 📌 automationCollector.expertDivination.test.js — the casting_time READ branch of the expert_divination builder is discriminated nowhere: the disk row's 'passive' equals the builder default, so a hypothetical hardcoded casting_time:'passive' passes every existing pin — a one-line synthetic amendment (non-default casting_time input) closes it; envelope home stays there (run2#2490).
- ⚠ healing.js:12 (twin healingPoolHandler.js:82) — explicit `auto.dieType` passes through un-normalized: a string like 'd12' reaches HealingPoolModal.jsx:628 (`Math.floor(Math.random() * dieType) + 1`) → NaN roll/heal. LATENT only — the sole disk row (2024/classes.json:12291) authors numeric 6; the test honestly pins the string passthrough (run2#2491).
- 📌 healing.js:230 — `hpMaxIncrease: 11` when hpMaxIncreaseExpression is absent: a magic display constant (2d10 average) with no named source; documented in-test, undocumented in code (run2#2491).

## RUN4 batch #284 flush (2026-12-11, lanes run2#2492-#2506)
- ⚠ 5e.js:89 — the poison grant checks subrace NAME 'Scout Halfling', which exists nowhere on disk (Halfling subraces are Lightfoot/Stout): per 5e rules + disk trait text, STOUT HALFLING should grant poison resistance but getResistances never does. Cross-lane inconsistency: resistancesValidation.js:56-57 reads the same grant from trait TEXT instead. Test pins current behavior honestly (run2#2501).
- ⚠ getPreSelectedSpells.js:71-90 — extractor em/phrase regexes miss definite "always have the **Speak with Animals** spell prepared" grants in 2024 subrace descriptions (public/data/2024/races.json Forest Gnome) — a real race-granted spell is never pre-selected; the 2024 Gnome test honestly pins the resulting []. OWNER RULING needed on whether prepared-grant phrasing should be captured (run2#2496).
- ⚠ proficiencyUtils2024.js:23 — `starting_proficiency_options.from[0]` unguarded (TypeError on missing/empty `from`) while the traits lane (:32) and major lane (:45) both guard with `pc.from && pc.from.length > 0`; same defect in the 5e twin at proficiencyUtils.js:131. Test pins the broken behavior honestly (run2#2497).
- 📌 proficiencyUtils2024.js:23-25 — the entire starting_proficiency_options lane is effectively dead on 2024 data: the field exists nowhere in public/data/2024/races.json (verified) and the 2024 pipeline never fabricates it; reachable only via user-supplied race keys. Owner ruling on deleting the branch per no-legacy policy (would retire the file's two synthetic spo tests) (run2#2497).
- ⚠ 2024.js:78 — `Object.assign(race, playerSummary.race)` shares the sheet race's nested references into the result (contrast: 5e.js:35 deep-clones both sides; the 2024 subrace join at :85 clones its JSON side). If a sheet race ever carried nested data or ability_bonuses, the in-place conversion at :90-95 would rewrite the caller's playerSummary.race.ability_bonuses items — theoretical under current shapes (campaign sheet races are {name, subrace} only; no 2024 disk race has ability_bonuses); the transforms-lane clone-independence assertion now guards the mutation side (run2#2498).
- ⚠ 2024.js:136 (+ same no-op pattern at :66 getImmunities) — dead sort comparator: `resistances.sort((a,b) => (a.name||'').localeCompare(b.name||''))` on STRINGS (a.name always undefined → always 0); order actually comes from deduplicateAndSort (custom-resistances path) or insertion order. Contrast 5e.js:98 which uses a real .sort(). FUTURE-FIX CAUTION: switching to a.localeCompare(b) would change the merge test's expected order to ['Acid','cold','Fire','Poison'] (run2#2499).
- 📌 public/data/races.json:982 — Stout Halfling trait is named "Scout Resilience"; the 2014 PHB names it "Stout Resilience" (description text matches PHB verbatim) — data-vs-textbook mismatch candidate per Data Authority, owner ruling (run2#2501).
- 📌 damageResistanceTypes.js — no dedicated test file; its unknown-shape loud contract is owned by 5e-resistances.test.js:110 — consider a dedicated damageResistanceTypes.test.js so both consumer lanes don't each carry extractor-contract assertions (run2#2499).
- 📌 2024-immunities.test.js — may pin ordering claims affected by the same no-op-sort defect (2024.js:66) — audit in its own turn (run2#2499).
- ⚠ skillValidation/expertise.js:144 — LATENT (no disk instance): the grant-shape lane parses counts with `/choose\s+(\d+)/i` (digits only) and defaults to 2 for word-number rows; all current disk "Expertise" grant rows say "two" so the default coincidentally matches, but a future "Choose one…" class_feature/expertise_options row would be silently miscounted as 2 (run2#2504).
- 📌 postCastRiderHandler.js:186 — popup description hardcodes "choose Charmed or Frightened for 1 minute" regardless of the actual condition/duration fields — a rider with a different condition/duration shows misleading popup text; test pins as-is (user-facing copy) (run2#2492).
- 📌 createUndeadHandler.confirm.storage.test.js — header itself notes it still mocks getNextUniqueMonsterName with a stale inline mirror ('Ghoul', 'Ghoul 2', …) while confirm.test.js was fixed (2026-11-27) to the real helper via importOriginal (first spawn is 'Ghoul 1' per the 2026-11-09 series law) — migrate on that file's own turn; confirm-lane mocks should also include deleteRuntimeKey for completeness (run2#2494).
- 📌 feat-helpers.js:22-47 — featGrantsExpertise lets the description text-parse win over automation.count for benefits carrying both shapes; disk scan shows the only such feat (Boon Of Skill) has matching counts (1/1) → no behavioral defect on current data (run2#2502).
- 📌 giantAncestry-hillsTumble.regression.test.js:110-119 — "chip lane is reachable" now duplicates the routing path covered by the stronger disk-provenance test in elemental-handlers.test.js — low priority (embedded in the CLA-169 narrative); the firesBurn regression's routing test (:93-106) is NOT redundant — fire_burn routing has no other coverage (run2#2506).

## RUN4 batch #285 flush (2026-12-11, lanes run2#2507-#2521)
- 📌 postCastRiderHandler.js:186 — popup description hardcodes "choose Charmed or Frightened for 1 minute" regardless of the actual condition/duration fields — a rider with different fields shows misleading popup text; test pins as-is (user-facing copy) (run2#2507).
- 📌 createUndeadHandler.confirm.storage.test.js — header itself notes it still mocks getNextUniqueMonsterName with a stale inline mirror ('Ghoul', 'Ghoul 2', …) while confirm.test.js was fixed (2026-11-27) to the real helper via importOriginal (first spawn is 'Ghoul 1' per the 2026-11-09 series law) — migrate on that file's own turn; confirm-lane mocks should also include deleteRuntimeKey for completeness (run2#2510).
- 📌 dominateHandler.beast.test.js header :36-39 — the "KNOWN GAP … all three handler files hand-copy their ladder fixtures" note is now stale for person AND monster (both disk-anchored with drift guards earlier today); beast itself carries no ladder fixture — trim when that file is next queued (run2#2516).

## RUN4 batch #286 flush (2026-12-11, lanes run2#2522-#2536)
- ⚠ CelestialRevelationModal.jsx:23 — handleApply awaits confirmCelestialRevelation with NO try/catch (contrast BendFateModal.jsx's error/retry path): a handler rejection becomes an unhandled rejection with the chooser silently unchanged. Pre-existing, documented in the test header (run2#2523).
- 📌 antimagicFieldHandler.js:148 — isCreatureAffectedByAntimagicField ignores its campaignName param (moot once the dead export is removed); :40 — handler-local DC fallback `saveDc || 8 + (proficiency || 2)` deviates from the canonical PlayerStats saveDc pattern (pinned Q4) (run2#2525).
- 📌 compelledDuel stale line-range comments: applyDamage.compelledDuel.test.js:5, compelledDuelService.test.js:14, execution/compelledDuelExpiry.test.js:14 point into the re-consolidated handler test with shifted refs — comment-only, their turns (run2#2526).
- ⚠ polymorphService.js:81-85 — confirmPolymorphTransform clobbers polymorphOriginal UNCONDITIONALLY on recast (no isFirstTransform guard like canonical animalShapesService.js:66-73): a re-polymorph snapshots beast-form values, PERMANENTLY LOSING the true original form. Pinned honestly in-test (run2#2528).
- ⚠ polymorphService.js:193-194 — revertPolymorphCreature with a missing/partial polymorphOriginal snapshot assigns undefined to maxHp/ac (creature loses HP stats); defensive-only in practice (confirm always writes a snapshot); pinned as actual behavior (run2#2528).
- ⚠ shapechangeService.js:27 — applyShapechange has ZERO production callers (the live cast lane invokes shapechangeHandler.handle directly via modalSpells.js); its existence is the sole reason :7 imports the handler — dead-API #1916 pattern, owner-flagged (run2#2529).
- 📌 shapechangeService.js:254-259 — revertShapechange logs "reverts to their normal form" unconditionally even for a never-shapechanged creature (honestly pinned as-shipped; SMELL FLAG for owner) (run2#2529).
- ⚠ shapechangeService.js:211-212 — speed restore is guarded (`if (original.speed !== undefined)`) but maxHp/ac are NOT: an empty shapechangeOriginal wipes them to undefined — inconsistent guard within the same block; same family as polymorphService.js:193-194 (run2#2529).
- 📌 webAreaSaveHandler.js:213-214 + :132-133 + :27-28 — three stale comments claim the zone clock carries "the until:'combat' sweep marker (AGENTS.md 2026-11-29)" / "Expires at the combat boundaries … swept at a new initiative roll", but the code emits until:'rest' for '1 hour' (sweepClassForRounds(600)) per the enforced ladder; an initiative roll must NEVER drain it — comment-vs-code-law contradictions (the file's own :87-89 comment says so) (run2#2530).
- 📌 webAreaSaveHandler cross-refs: errors.test.js:17-19 points at this file's registry pin (canonical home is now solely targetEffectDefinitions.test.js); main webAreaSaveHandler.test.js:19-21 cites old zone test names + "600 + until:combat" (run2#2530).
- 📌 fix#9 producer→real-queue family replicated in feature files: barkskinHandler.test.js:342, ElementalAttunementModal.duration-clock.test.jsx, StepsOfTheFeyTauntModal.tauntingStep.test.jsx — each a concatenation of producer-args pin + addExpiration.ba001-single-write + expirationQueue coverage; same pruning review, file by file (run2#2531).
- 📌 twistDurationToExpiry (beguilingTwistHandler.js:21) pinned only from the CharReactions UI-lane file; beguilingTwistHandler.test.js doesn't cover it — module-local ownership move possible (run2#2531).
- 📌 saveResultLogging.js has NO dedicated test file anywhere in the repo — the HypnoticPattern player-saves lane is its only coverage (run2#2533).
- 📌 MassSuggestionModal.jsx:105 — `target?.saveBonuses` optional chain unreachable-optional (:102 `if (!target) continue;` already guarantees non-null) — harmless redundancy (run2#2536).

## RUN4 batch #287 flush (2026-12-11, lanes run2#2537-#2551)
- 📌 fearHandler.saveDc.test.js — marker 2026-10-17 pre-dates content; header stale refs (fearHandler.js:81, handler:69); te.dc assertion rides the setRuntimeValue chain via the real writeTargetEffectsBucket (passes, but could re-pin to the mocked bucket for the clean boundary fearHandler.test.js now uses) — handle on its own turn (run2#2538).

## RUN4 batch #288 flush (2026-12-11, lanes run2#2552-#2566)
- ⚠ slowHandler.js:191 — `disadvantage: action.metaCtx?.heightenTarget === targetName` is prod-unreachable: neither producer (spellCast lane, metamagic confirm lane) ever stamps `heightenTarget` for slow (run2#2554).
- ⚠ spellCastHandler.js:397 + :224/:258 — array `auto.spell` interpolated into player html on route[1] renders `False Life,Invisibility` (comma, no space) (pinned as Q3) (run2#2556).
- ⚠ spellCastHandler.js:282-284 — inline multi-exhausted recharge ternary duplicates `rechargeTextFor` (L229-233) but lacks its `short_rest` arm; a `short_rest` multi feature shows Long Rest prose (D2 — confirmed independently in two lanes) (run2#2556/#2557).
- ⚠ spellCastHandler.js:313 — non-tracking multi popup hardcodes "Channel Divinity expended." regardless of `auto.resourceCost`; Star Map (no resourceCost) claims a Channel Divinity spend it never made (D1, pinned as-is) (run2#2557).
- 📌 spellCastHandler.js:212 — route[0] block hardcodes "Finish a Long Rest…", never consults `auto.recharge`/`rechargeTextFor`; an exhausted `short_rest` expression feature shows Long Rest prose (pinned as D1) (run2#2556).
- 📌 spellCastHandler.js:204,238,270,273,305,369 — `getRuntimeValue` called with a 3rd `campaignName` arg; signature takes 2 params (useRuntimeState.js:141); arg inert, non-behavioral inconsistency (run2#2556).
- 📌 truePolymorphHandler.js:25 (+ 12 call sites in truePolymorphService.js) — 3rd `campaignName` arg to `getRuntimeValue` silently ignored (2-arg signature, useRuntimeState.js:141) (run2#2558).
- 📌 webAreaSaveHandler.js:214 — stale comment claims zone expiration carries `until:'combat'` but the code produces `until:'rest'` (sweepClassForRounds(600)); re-confirms the #286 flush flag; comment-only, no behavior impact (run2#2560).
- 📌 hypnoticPatternShake.test.js — carries stale `@maintained-by-ai 2026-10-17` marker + ~28-line historical header (run2#2553); ALSO pins the identical wakeOnDamageShake factory quirk ("string conditions do not match; monster branch reads cond.key") as sleepShakeHandler.target-selection.test.js — shared factory, one factory-level quirk pin would arguably suffice; decide owning lane when both are next queued (run2#2552/#2553).
- 📌 spellCastHandler.damage.test.js — SEPTET header carries stale line refs for the majesty lane ("isMantleOfMajestyCast (L370-372) + handleMantleOfMajesty (L75-120)") and stale file length ("418 ln" — now 430); comment-only drift, touch up on its turn (run2#2555).
- 📌 frightfulPresenceService.test.js:15 — header note "ma1577-tarrasque re-runs the DC-17 chain (report-only overlap)" is now stale (the ma1577 re-runs were removed); drop the clause at its next maintenance (run2#2566).
- 📌 MonsterCardModal.ma1578-tarrasque-swallow.test.jsx:32-34 — cited line range ":100-119 (#711)" for the delegated FP byte-scope is stale after the ma1577 trim (now ~:48-52); update at its next maintenance (run2#2566).

## RUN4 batch #289 flush (2026-12-11, lanes run2#2567-#2581)
- 📌 truePolymorphService.js:204-206 — log entry hardcodes `saveDc: 0, success: false` (cosmetic; the transformation already happened). Pinned honest (run2#2573).
- 📌 automation/index.js:614 — stray double space in the barrel re-export list (`getWardingBondSource,     isWardingBondActive`) — cosmetic (run2#2574).
- 📌 ElementalAttunementModal.jsx:652-670, :728 — inline styles in picker + "All targets resolved" note violate the no-inline-styles house rule (run2#2577, re-confirmed run2#2578).
- 📌 ElementalAttunementModal.jsx:58-63 vs :18-56 — ELEMENT_DESCRIPTIONS prose restates ELEMENT_DATA fields; "15 ft." additionally hardcoded at :128 and :718 duplicating effectValue:'15' (:25) — silent drift risk (run2#2577).
- ⚠ EyebiteEffectModal.jsx:314 — unguarded `await getAuraConditionImmunities` in handleSaveResult's fail arm: rejection/hang strands resolution mid-branch (no writes, no addTargetResult, no rows, no popup) and the rejection escapes unhandled (:289-414 never catches; fire-and-forget call-site :454-456); prompt not consumed (:413 after await) so re-dispatch recovers (run2#2580).
- ⚠ EyebiteEffectModal.jsx:289-414 (tail :413) — pending prompt NOT claimed before awaiting: two save-results in one flush double-resolve (duplicated rows/target-results; targetEffects stacks an exact duplicate via :328-337 append-without-dedupe) (run2#2580).
- ⚠ EyebiteEffectModal.jsx:195-204 — cast-time PENDING prompt logged as `save_result` with `success: false` and no timestamp — indistinguishable from an answered fail (run2#2580).
- ⚠ EyebiteEffectModal.jsx:212-213 — `isNpc = !targetCreature || type === 'npc'`: 'monster'-typed/type-less creatures route into the player prompt branch (pinned in .npc-save; cross-lane observation) (run2#2579/#2580).
- 📌 EyebiteEffectModal.jsx:77,203,357,400 (+ gate rows :244,256; stage-two description :528) — log/popup descriptions hard-code literal 'Eyebite' regardless of `featureName` (abilityName and title/CTA interpolate it) (run2#2579/#2580/#2581).
- 📌 EyebiteEffectModal.jsx:17-21 vs eyebiteHandler.js:7 — EFFECT_OPTIONS (key/label/condition) duplicated between component and handler with independent test pins — drift hazard (run2#2581).
- 📌 EyebiteEffectModal.jsx:104-113 + :328-337 — targetEffects append without dedupe: re-cast stacks duplicates (run2#2579/#2580).
- 📌 EyebiteEffectModal.jsx:230-246 vs :62-79 — gate duplicates resolveSave's store+log preamble — drift risk (run2#2579).
- 📌 EyebiteEffectModal save_result rows lack `timestamp` while ability_use/condition rows carry it — inconsistent row shape (run2#2579).
- 📌 elemental-data.test.jsx:290 — vacuous `getCombatSummary.mock.results[0].value === fixture` identity pattern (partially rescued by the rendered target-count assertion on the adjacent line); the identity check adds nothing — remove on that file's next pass (run2#2578).
- 📌 EyebiteEffectModal.test.jsx + .save-dismissed.test.jsx — still mock `splitAuraCoveredConditions`, which EyebiteEffectModal.jsx no longer imports (dead mock surface; the export itself is alive via saveProcessing.js); npc-save and player-save lanes already dropped it — verify/remove in those files' passes (run2#2579/#2580).
- 📌 EyebiteEffectModal.player-save.test.jsx header — ownership sentence previously credited npc-save with the gate byte-exact rows; the npc-save lane trimmed those rows into player-save this batch — verify the ownership map reads correctly now (run2#2579 rec; player-save's own FLAG refs were corrected in run2#2580).

## RUN4 batch #290 flush (2026-12-11, lanes run2#2582-#2596)
- ⚠ log-test-utils.jsx:51 — `travel()` factory default is `hex: { q: 3, r: -7 }` (stale shape matching the chronicleService defect); any test relying on the default renders coords as `(undefined, undefined)`. Migrate to `{ col: 3, row: -7 }` in the SAME change as the chronicleService.js:166 fix. (run2#2590)
- ⚠ HypnoticPatternShakeModal.jsx:99 vs wakeOnDamageShake.js:84-92 — modal copy promises "target must be within {rangeFeet} feet" but the hypno-target branch applies NO range gate (out-of-range charmed/incapacitated monsters still surface); not documented in the factory's quirk header (which only pins the log asymmetry). Now pinned by hypnoticPatternShake.test.js test 2. (run2#2583)
- ⚠ powerWordStunHandler.js:51 — `applyPowerWordSpeedZero` spreads `getRuntimeValue(...) || []` with NO Array.isArray guard, unlike the stunned path (:11-12); a truthy non-array `activeConditions` (e.g. a string) would spread char-by-char into the condition list. Inconsistent defensiveness, latent. (run2#2584)
- 📌 hypnoticPatternShake.js:12-17 — 5 of 8 config keys inert (`removalConditions`, `conditionReason`, `logTag`, `slumberPhrase`, `spellName`): the module destructures only `handle`, and those keys feed only the factory's `handleConfirm`/`shakeConditionEntry`, never registered/exported for this spell (dead-deleted 2026-11-29). Dead config. (run2#2583)
- 📌 automation/index.js:235,550 — the `hypnotic_pattern_shake` registration has no registry-wiring pin test (contrast regenerateHandler.test.js:292, which pins registration via the real executeHandler). (run2#2583)
- 📌 powerWordStunHandler.js:78 — unknown-HP branch renders "unknown HP (more than 150)" — the parenthetical is misleading when HP is unknown; behavior (unknown HP → speed_zero) is a defensible RAW reading and pinned. Cosmetic. (run2#2584)
- 📌 MonsterCardHelpers.js:1083 — third guard clause `|| si.duration_minutes == null` is dead/unreachable: null→Number(null)=0 caught by `durationMinutes <= 0`, undefined→NaN by `!Number.isFinite`. Harmless defensive redundancy. (run2#2585)
- 📌 MonsterCardModal.jsx:2192-2193 — `buildAbilitySaveRollContext` comment still says "Petrified 24h" while the code + the lane-B ruling (:1618-1632) implement class-5 indefinite with no clock. Comment-only drift. (run2#2587)
- 📌 MonsterCardModal.cockatrice-bite.test.jsx:17-18 — header claims "parseStagedPetrifyClause arming on the DC-14 regent row is owned by cockatrice-regent-bite.test.jsx"; stale after the regent trim (covered by the sibling's own :45 + gorgon-breath:170). Comment-only; the file was maintained earlier the same day — refresh on any future touch. (run2#2588)
- 📌 PartyMarkerLayer.jsx:57-58 — document `pointermove`/`pointerup` listeners added on drag start are removed only inside `handlePointerUp`; if the layer unmounts mid-drag (position → null / campaign switch) the listeners leak and keep invoking `onPositionChange` (no useEffect cleanup). (run2#2594)
- 📌 PartyMarkerLayer.jsx:38 vs :79 — `handlePointerDown` reads `disabled` (const) declared 40 lines below its definition; safe today only because events fire post-render — a use-before-declaration smell one refactor away from a TDZ crash. (run2#2594)
- 📌 WeatherAmbience.test.jsx:40-49 — "the law IS the overlay's own render face (cross-check)" test renders the real WeatherOverlay but asserts only root presence/absence for 8 conditions + clear/unknown — a strict subset of WeatherOverlay.test.jsx's stronger pins (className + particle counts + renders-nothing); hasWeatherOverlay already directly tested at :27-38. Drop candidate on its pass. (run2#2591)
- 📌 monsters.json adult-gold-dragon Weakening Breath `save_effect` contains duplicated auto-success sentences — parser takes the first match, both author "1 minute", output correct; census test pins the row without flagging the redundancy. Data-tidy candidate. (run2#2586)
- 📌 Sibling comments cite MonsterCardHelpers.gaze-immunity.test.js by stale line numbers (yeti-chilling-gaze-dc-success.test.js:58 cites :34-37, now :39-42; smaug/tiamat cite :48, now :76) — comment-only, will keep drifting as the file changes. (run2#2585)

## RUN4 batch #291 flush (2026-12-11, lanes run2#2597-#2611)
- 📌 automationInfoBuilder/save.js:299 — `const damage = rawDamage` is a no-op alias (rawDamage used exactly once on the next line). Dead intermediate variable, cosmetic. (run2#2603)
- 📌 automationInfoBuilder family — five more siblings carry the same redundant handler-level null-automation `toThrow(TypeError)` loop removed from temp.test.js/starry.test.js (facade guard `if (!auto) return null` at automationInfoBuilder.js:48-49 pre-dispatch makes it unreachable via the only supported call path): sorcery.test.js:273, spell.test.js:442, save.test.js:490, reaction.test.js:677, resource.test.js:226; plus utility-handlers.test.js:129-130 (narrower two-handler variant — confirm before queueing). Remove on each file's own pass. (run2#2604)
- 📌 ConditionEffectBadges.target-effect-removal.test.jsx header — claims "isLocalhost remove-gating is owned by auras.test.jsx AND generic-registry-badge.test.jsx"; generic-registry-badge.test.jsx:167 overlaps the gating law now consolidated in auras test 1 — trim the dual-ownership claim or the generic-badge gating row on that file's pass. (run2#2601)
- 📌 ConditionEffectBadges.jsx:406,410 — globe_barrier/antimagic_field specs hardcode `removable: true` while sibling specs use `ctx.isLocalhost` — moot (render site :766 gates with `isLocalhost && b.removable`) but inconsistent; now documented in the auras test comment. (run2#2601)
- 📌 MonsterCardModal.popupData.test.jsx header :24 — still cites ".multiTarget :9 / queued NEXT" for the twin/multi popup bytes that .popupData now owns outright — stale cross-reference, touch when .popupData is next queued. (run2#2607)
- 📌 MonsterCardModal.ma1814/ma1818 test hygiene — their `beforeEach` re-establishes `mockImplementation` on the runtime mocks after `vi.clearAllMocks()` — redundant (clearAllMocks preserves implementations); deletion candidates in their passes. (run2#2609)
- 📌 yuan-ti malison trio (ma1827/ma1830/ma1834) — all three now in the same 2-test exact-bytes shape; a `describe.each` fold across the three files is the remaining orchestrator-level option (each file's header notes it). (run2#2611)

## RUN4 batch #292 flush (2026-12-11, lanes run2#2612-#2626)
- 📌 turnState.js:177-181 — `spendMovement` JSDoc claims "feetCharged may be less than requested when the budget runs out" and "ok:false only when nothing at all could be charged", but the implementation (:182-191) never clamps against remaining budget and ok:false is unreachable — stale doc describing clamping that doesn't exist (tests pin the real honest-over-spend behavior, #945). (run2#2618)
- 📌 turnState.js:24 — `FREE_BUCKETS` is behaviorally dead: none of its members exist in BUCKET_CAPS, so budgetCap() already returns undefined for them and all three consumers (hasBudget:82, spend:93, refund:158) have an identical `cap === undefined` leniency path — deleting the set changes no observable behavior. (run2#2618)
- 📌 automationService.test-utils.js:25 — stale comment: claims "resolveDiceExpression passes playerStats.abilities which defaults to {} not []", but automationExpressions.js:129 passes `ps.abilities || []` and no production `abilities: {}` default exists. The pinned tolerance itself is still valid (real impl throws on {}); only the rationale is outdated. (run2#2623)
- 📌 conditionEffects.test.js shrink (213->67) left stale line cites in siblings: restoreBalance.test.js header (:15 `:217/:230/:267`, :25 `:222-223`, :53/:126 `:281-294`); conditionEffectsCompute.test.js header (:9-10 `:155/:176/:191/:230`, :136 dodge consumer cite — the dodge row is now removed); conditionEffectsCombine.test.js (:5 `:230-249`, :20 `:244`); conditionEffects.clairvoyant.test.js (:29 `:337`). Comment-only follow-up pass to re-anchor or de-line. (run2#2615)
- 📌 attackRollDamageSteps-automationBonuses.test.js:282 — "frenzy: flat non-dice expression declines LOUD" (flat '2') overlaps the same gate branch as attackRollBonuses.frenzy-cla147's strengthened rage_damage→'4' arm (real token-table resolution — stronger). The sibling's header cites the frenzy file as the frenzy-lane CANON; weigh the cite ledger before queueing a removal. (run2#2624)
- 📌 createNpcClickHandler-fallback.test.jsx:6 and -monster-path.test.jsx:8 — sibling cite-map comments carry stale line anchors into the npc-path file ("(:103, :128)" of the old shape). Comment-only drift; touch on their next passes. (run2#2622)
- 📌 ma1990/ma1991 healing-breath twins share a near-identical mock harness + press flow (different disk rows) — a future parameterized consolidation could halve the boilerplate, but per-row regression files are the established convention; cosmetic only. (run2#2620)

## RUN4 batch #293 flush (2026-12-11, lanes run2#2627-#2641)
- ⚠ diceRoller.js:172,179 — `rollExpressionDoubled` gates or/plus with case-SENSITIVE `.includes(' or ')`/`.includes(' plus ')` while `rollExpression` (:129,:136) and `canRollExpression` (:117-118) use `/\s+or\s+/i`/`/\s+plus\s+/i`: `canRollExpression('1d8 PLUS 2d6')` → true and `rollExpression` → 13, but `rollExpressionDoubled` → null — the exact can/roll parity break fix#337S/#1072 repaired in rollExpression. (run2#2628)
- ⚠ diceRoller.js:136-155 (and doubled :179-200) — an all-invalid plus chain fabricates a zero roll: `rollExpression('junk plus junk')` returns `{total: 0, rolls: [], modifier: 0}` while `canRollExpression` → false — violates the file's own "junk fails honestly to null" contract (#945 family). (run2#2628)
- 📌 diceRoller.js:210-217 — `rollExpressionMaximized` delegates solely to `parseExpression`, which doesn't understand ` plus ` — `canRoll('1d8 plus 2d6')` true, roll/doubled work, maximized → null (can/roll divergence, arguably by-design). (run2#2628)
- 📌 map.test-utils.js:124 — `const _vi = vi` alias makes every `_vi.mock` call invisible to vitest's hoist transform (hoistMocks skips the file; hoistable regex requires bare `vi.`/`vitest.`), converting all registrations to call-time. Root cause of the above. (run2#2633)
- 📌 map.test-utils.js:126-129 — `MockEventSource` stub is redundant with src/test/setup.js:28-42's global `InertEventSource` and strictly weaker (no add/removeEventListener); calling `setupMapMocks` overwrites the global stub, downgrading it for the whole test file. Latent hazard + dead weight. (run2#2633)
- ⚠ automationService.js:192 — `getAllSaveProficiencies` dereferences `auto.type` with NO null guard, while sibling `getEvasionEffects:133` skips nulls (`if (!auto) continue`, #979). A sparse `automation: [null]` throws TypeError here but is tolerated by the executor (automation/index.js:718) and by getEvasionEffects. Asymmetric null-tolerance; deliberately NOT pinned by a test (pinning the crash would cement the bug). (run2#2635)
- 📌 conditionEffects.js:566-567 — `hex_save_disadvantage` with no `ability` pushes literal `undefined` into `saveDisadvantage` (`te.ability?.toLowerCase()`); production te's always carry ability — dead-but-sloppy; the empty-list footgun is honestly pinned. (run2#2638)
- 📌 conditionEffects.js:387/396/409/422 — `te.value || 10` in speed_reduction/frozen_grip/push/prone_and_push coerces an explicit `value: 0` to the 10 default. (run2#2638)
- 📌 conditionEffects stale-cite re-anchor pass COMPLETED for compute joins: conditionEffectsCombine.test.js header cites compute :96-103 (now ~:196-218); conditionEffects.clairvoyant.test.js cites compute :263/:271 + conditionEffects.test.js:337 (stale); restoreBalance.test.js cites compute :112-113 (now ~:104-106) — these three joins complete the earlier 📌 item; the remaining sibling-side refreshes (restoreBalance :15/:25/:53, combine :5/:20, clairvoyant :29) still stand for their own passes. (run2#2638)

## RUN4 batch #294 flush (2026-12-11, lanes run2#2642-#2656)
- ⚠ superiorHuntersPrey.js:26 vs :46-47 — a Hunter's Mark concentration with NO target passes the `:26` guard (`atk.concentration.target && …` explicitly tolerates a missing target), then is ALWAYS denied at `:46-47` because `markedTarget` is looked up by `undefined` name and never found. The unrestricted-mark allowance is dead code. Needs an owner ruling before any fix (the removed test row was an honest pin of the denial). (run2#2643)
- 📌 Phantasmal HP-halving TRIPPLICATED: `initiativeService.js:141-151` (resolvePhantasmalHp), `encounterToInitiative.js:160-168` (expand), `encounterToInitiative.js:440-448` (join) — three identical copies of one rule; a rules change must be made thrice. The join copy was previously untested anywhere (now covered via the encounterToInitiative 5-row table). (run2#2645/#2654)
- 📌 initiativeService.js:163 — `applyNpcMonsterData` parses `initiative_details` with raw `parseInt` while both `parseInitBonus` copies use the sign-regex; the two diverge on a bare unsigned string (`'2'` → +2 vs +0). Honestly pinned for the `'flat +2'` case only. (run2#2654)
- 📌 hexTerrainGenerator.js:9 — default `gridSize = 30` duplicates `DEFAULT_GRID_SIZE` (src/config/outdoorConfig.js:3) as a bare literal and is unreachable from production callers (GenerateTerrainModal.jsx:62-65 and seededCampaign.js:365 always pass gridSize); latent divergence if the config default ever changes. (run2#2648)
- 📌 autoRewardService.js:62-63 — `loot?.totalEncounterXp || 0` / `loot?.lootEntries` null-guard `loot`, but :78/:89 (`loot.totalEncounterXp`) would throw on a null return — the guards are dead defensive code and internally inconsistent (the generator always returns an object). (run2#2650)
- 📌 lootGenerator.js:79-88 — `normalizeCurrency` does not preserve value for negative totals: `-5.25` decomposes to `{pp:-1, gp:-6, sp:-3, cp:-5}`, re-reconstituting to `-1060.35` gp (Math.floor + signed `%` on negatives). Currently only reachable if a caller passes a negative total; test pins it honestly (#959). (run2#2651)
- 📌 hexMapUtils.test.js T9 — consider adding negative-dimension rows (`[-1,3,[]]`, `[3,-1,[]]`) for `getAllHexes`: hexTerrainGenerator's removed "negative hexCols" row leaves that behavior unpinned anywhere; the utils lane is its owner. (run2#2648)
- 📌 applyDamage.buffs.test.js:15 + :227 — stale line references ("applyDamage.test.js :494-544") to the ward RECORD lane shifted after the applyDamage pass; comment-only, no urgent action. (run2#2649)
- 📌 monsterSelfBuff sibling comment cites of stale line ranges in monsterSelfBuff.test.js (will-o-wisp-invisibility :23-24,38; imp-invisibility :25,28,180; ma2071-ziz :174,204) — already stale pre-pass; a future comment-hygiene pass could point them at describe names instead of line numbers. (run2#2655)
- 📌 Optional future trim (as reported by run2#2654): the `combatData.test.js` shim-path variant's "falls back to the first creature" and "API fails → null trio" tests are weaker versions of coverage the services lane pins more strongly, but they double as shim-path end-to-end checks — low priority. (run2#2654)

## RUN4 batch #295 flush (2026-12-11, lanes run2#2657-#2671)
- 📌 adjacentDungeonGenerator.js:288 — `else if (sortedByConnections.length > 1)` is a redundant guard (already guaranteed at :284); minor dead condition. (run2#2664)
- 📌 adjacentDungeonGenerator.js:91-100 — `winding` and `linear` share identical source-selection logic (`pickSourceRoomIndex` both return `rooms.length - 1`); they diverge only via one RNG draw on the first placement — the UI's "Winding" style has no meander-specific behavior. Test table pins this honestly. (run2#2664)
- ⚠ monsterSelfAura.js:24 — `SELF_AURA_LIGHT_ADVISORY` fallback constant still reads "No illumination model (§70): darkness does not obscure, suppress darkvision, or block light in-engine — GM-enforced." — the same internal engine vocabulary ("§70", "in-engine") that data commit c8e8ee73c stripped from rendered monster prose in monsters.json; the data fix touched only the JSON and missed this code-side constant, which renders into the exact same arm-log/popup prose for rows without an authored advisory. (run2#2665)
- 📌 ADVISORY-DRIFT FAILING FAMILY (EXTERNAL CAUSE — data commit c8e8ee73c "strip residual internal engine vocabulary from rendered monster prose" landed between batch #294 and #295; merge 09b68d2e2): 10 files / ~20 tests still pin pre-commit advisory strings and fail — monsterActionAdvisory.test.js + .ma1224 + .ma1450 + .ma2068, monsterLegendaryUses.test.js + .ma1581 + .ma1944 + .ma1962, monsterSelfAura.ink-cloud + .giant-squid-ink-cloud. monsterSelfAura.test.js's one failing pin was resolved in-lane (run2#2665: disk string is a sensible rendering, rules meaning intact → test follows corrected data per Data Authority). The remaining 10 files are queued — each needs the same drift-resolution treatment on its turn: verify the disk string kept rules meaning; if yes, update the pin; if a disk string LOST rules meaning, report as data bug, do not paper over. (run2#2660/#2661/#2665)
- 📌 monsterSelfBuff.ghost-ethereality.test.jsx:81 — still carries the direct `monsterAbilitySaveUsesGate(ROW, {})` null call that the imp/quasit/sprite/succubus lanes removed as template duplicates (gate-null truth-table owned by monsterAbilityUses.test.js:122-133). File was maintained earlier today; candidate for removal on any future touch. (run2#2662)
- 📌 ~10 sibling applyDamage.*.test.js files (buffs, darkOnesBlessing, helpers, hpChangeSourceName, npcConcentrationAdvanced, relentlessHunter, relentlessRage, silence, tempHpAbsorb, thinBucket) mock `tashasLaughterHandler.js` — applyDamage.js does not import it directly or via first-level handler imports (grep-verified by run2#2671). Dead-mock removal candidates for a dedicated pass. CAUTION: the `rangeValidation` mock in applyDamage.tempHpAbsorb.test.js is NOT dead — that file does not mock silenceService, so the real silenceService loads and imports rangeValidation; do not blind-remove there. (run2#2671)
- 📌 ZERO_HP_INTERCEPTORS dispatch order / dual-holder short-circuit gap re-confirmed by FOUR independent lanes (run2#2666/#2667/#2668/#2671): no test pins interceptor order or the dual-holder case (e.g. Paladin with both Undying Sentinel + Last Stand → Sentinel fires, Last Stand must not double-write); the source comment calls the order "rule-significant". Needs a dedicated lane or owner ruling.
- 📌 boonOfRecoveryService.js:75 — dispatches `combat-summary-updated` but its own service test doesn't pin it (was only asserted in the lastStand integration test, where it was redundant); consider adding to the service test if the owner wants that pinned. (run2#2666)
- 📌 contextBuilder-map.test.js:9-11 header already flags former contextBuilder-cover.test.js as a redundant duplicate recommended for deletion — already queued by a prior pass; no new action. (run2#2669)
- 📌 LEAD-CORRECTION RECORD (interceptor lanes): run2#2666's report-only claim that the undyingSentinel/relentlessEndurance "intercept-byte and throw tests duplicate their service-file owners" was verified WRONG for RE (checkRelentlessEndurance has no service-file test — applyDamage.relentlessEndurance.test.js is the sole owner, run2#2667) and RIGHT for US (undyingSentinelService.merged-intercept-write.test.js exists and owns those faces, run2#2668). Rule for future interceptor lanes: verify service-file ownership per interceptor before trimming.

## RUN4 batch #295 FIX-UP flush (2026-12-11, off-queue lanes run2#2672-#2706)
- ⚠ monsterLegendaryUses.js:332 — `buildLegendarySpendLog` hard-codes the tail "(regain at the start of <monster>'s turn; 4 in lair advisory)" into EVERY monster's spend log, including lair-less monsters (androsphinx/gynosphinx/colossus/king-kong/blob — verified lair-less on disk) and non-4 lair economies: the campaign log misinforms the GM about a lair rule the monster doesn't have. PRE-EXISTING (not caused by the hygiene commits). Flagged independently by FOUR lanes (run2#2676/#2692/#2693/#2696); deliberately NOT pinned in tests (pinning would cement wrong copy). The services test :159 pins the same tail for aboleth where it IS accurate.
- ⚠ DATA (owner-ruling candidate, pre-existing): monsters.json — Beholder + Ancient Gold Dragon legendary headers are NAMED "Legendary Action Uses: 3 (4 in Lair)" but their descriptions OMIT the "In its lair the … has 4 uses." sentence every other 4-in-Lair header carries. Verified pre-existing via git show 09b68d2e2^1 (not strip-caused). Tests pin disk reality honestly (beholder lane has a comment forbidding a "fix" pin). (run2#2690/#2694)
- 📌 DATA (authoring artifact, owner-ruling candidate): monsters.json adult-white Freezing Burst save_effect (lines ~2965, 3311, 4237, 4414 — 4 rows) states the self-cooldown clause TWICE ("Failure or Success: … Success: …" — the second sentence fully redundant). Cosmetic; no rules-meaning loss; engine clause-match identical; ancient-white row carries the clean single-clause form. (run2#2691)
- 📌 Un-pinned handoffs created by fix-up trims (queue to the named sibling lanes if data-drift protection is wanted): Ladon `uses:3` header + Bite/Coil delegates_to (owner: ma1939/ma1940 lanes — run2#2678); Orcus header uses:3 + Attack→Necrotic Bolt delegate + Necrotic Bolt numerics (owner: ma1958/ma1959 modal lanes — run2#2679); Brass Pounce byte has no owner anywhere (run2#2690 loop kept as its protection).
- 📌 monsterSelfBuff.ma1936-king-kong-climbing-dash-advisory.test.js (passing, marker 2026-10-20) carries the stale 3-test structure with render+press Nth copies of ma1581/base+ma1883 ownership + a raw-indentation anchor — flagged twice (run2#2679/#2678); apply the family trim pattern on its turn.
- 📌 MonsterCardModal.terrifying-presence-dracolich.test.jsx — :16-19 header cites stale ranges (legendary-uses.test.jsx:196-211 → MA-0070 now ~:434; thunderclap-sphere:183 still resolves); :120-123 "legendary header authors numeric uses:1 (MA-0620)" now a strict subset of pounce-dracolich's full-row header lock (run2#2704) — safe to remove on its pass.
- 📌 MonsterAction.ma1223-nalfeshnee-teleport-advisory-chip.test.jsx — malformed double-date marker ("// @maintained-by-ai 2026-10-18: 2026-10-18"); file is green; normalize on any future touch (run2#2698). Its /GM-enforced/ title pin is weak (also matches the AdvisoryLink fallback copy 'GM-enforced (no engine consumer)', MonsterAction.jsx:397) — prefer a row-disk-only fragment (run2#2682).
- 📌 Coverage gap: no byte-lock of the Nalfeshnee Teleport advisory_message exists anywhere (Pursuit has one in its disk-lock lane; Teleport gets key/bonus/DC/usage + one fragment in the base table) — belongs in the base lane's disk-lock table if byte-level prose protection is wanted (run2#2698).
- 📌 Optional sweep: sibling modal lanes mocking useLoggedDiceRoll with a closure-held popupHtml share the leak pattern fixed in legendary-uses.test.jsx (stale popup renders into the next test's DOM; survives vi.clearAllMocks) — add setPopupHtml(null) resets where failure dumps show foreign popups (run2#2697/#2706).
- 📌 monsterLegendaryUses.ma1580:94 + ma1582:15 comment cites of ma1581 line ranges shifted after the ma1581 trim (comment-only; fix on their turns) (run2#2677); ma1582 cites stale ranges into the re-trimmed services base file (run2#2676).

## RUN4 batch #296 flush (2026-12-11, lanes run2#2707-#2721)
- 📌 monsterJinx.js:306 — `pending.consumed !== true` guard is production-unreachable: nothing in the codebase ever writes `consumed: true` on `campaign.pendingJinx` (consume nulls the stamp instead). Defensive redirect-twin parity; tested via the inert table but no live writer exists. (run2#2718)
- 📌 psychicVeilService.js:4 — `getRuntimeValue(attackerName, 'activeBuffs', campaignName)` passes a third argument the 2-arg signature (useRuntimeState.js:141) silently ignores (the conditions read at :7 correctly passes two); harmless dead argument, same app-wide family as monsterLegendaryUses.js:454/459. :8-9 — `attackerConditions` immediately re-aliased as `attackerCondArray` (redundant double variable). (run2#2713)
- 📌 Psychic Veil coverage gap: the authored "or forcing saving throw" strip half (2024 classes.json:10172 — "Ends after dealing damage or forcing saving throw") appears uncovered — buffHandler.psychic-veil.test.js pins only the uses/gate contract, not a save-forced strip. (run2#2713)
- 📌 damageReductionHandler.js:71-75 — stale comment "The app has no fall-damage producer yet" contradicted by fallDamage.js:6 ("first in-app producer of trigger:'falling' events app-wide", CLA-315 shipped); the matchesTrigger code itself is correct. Comment-only. (run2#2714)
- 📌 dungeonGenerator.js:63 — decorative seed stamp (same defect class as adjacentDungeonGenerator.js:521/:593): unseeded runs stamp `seed: Math.floor(Math.random()*2147483647)` while the actual RNG was `Math.random` (:37) — a saved unseeded map's reported seed cannot reproduce it. Test honestly pins ("decorative here, asserted not hidden"). (run2#2710)
- 📌 dungeonGenerator.seeded-shuffle.test.js:81-90 — "post-fix engine-independent census" leg re-pins bytes the dungeonGenerator flagship already pins stronger (g20/s42/density 0.5: walls 256, 34 items, name, seed echo); its unique value is the replay/stability legs — census leg droppable or reducible to placedItems.length on that file's pass. (run2#2710)
- 📌 aoeService.js:11-16 — `hasSoulstitchProtection` exists TWICE: private copy here + exported canonical at loggedDiceRollUtils.js:127 (same stamp-key format, effectively identical semantics) — consolidation candidate if the service→hooks-combat import direction is acceptable. Vestigial 3rd-arg `getRuntimeValue` pattern also present (aoeService.js:14, circleOfCircleHandler... circleOfPowerHandler.js:99). (run2#2717)
- 📌 MonsterCardHelpers.berserk-lashing.test.js:16 — cites monsterJinx.test.js as an owner of "getGatedMonsterReaction plain-row null discrimination"; that file has no such leg (never did) — gated-reaction.test.js:82 is the sole owner (#417). Stale cite; drop monsterJinx.test.js from the list on that file's pass. (run2#2718)
- 📌 monsterJinx.js:304 — comment says "Pinned by monsterJinx.test.js ride + one-shot + inert-table legs"; the one-shot leg is no longer a distinct test (structural composition after run2#2718). Comment-only. (run2#2718)
- 📌 applyDamage.buffs.test.js header — cites "projectedWardDamage RECORD lane → applyDamage.test.js :494-544"; the describe actually starts at :524 — stale line range for a future pass. (run2#2716)
- 📌 monsterSummon.orcus-conjure-undead.test.js + monsterSummon.sun-wukong-monkey-clones.test.js — citation tables cite stale line ranges into monsterSummon.test.js (`:75-101`, `:153-173`, `:383-386`, `:412-447`, `:546-550`, `:553-598`, `:810-817`, `:1064-1072`) pre-dating the 2026-11-26 layout, now doubly stale after run2#2711's restructure — refresh to the new header's concept table on their turns (no test removals needed; their exhausted presses are row-unique stripped-useKey slugs). (run2#2711)
- 📌 monsterSummon.test.js `buildSummonPopup` `durationMinutes = 10` default parameter — latent trap against the never-fabricate-10-minutes law; every current caller either passes it explicitly or hits the failure branch that never prints it (pinned as expected behavior, not a defect). (run2#2711)
- 📌 MonsterCardHelpers.conditions-extraction.test.jsx — marker 2026-10-18 + header cites stale monsterLairActions line numbers (retired 587-line version); its coverage claim is accurate again (run2#2708's generalized T11 owns the no-condition-prose census) but the file is re-queue-eligible; banish-transport.test.js:14 cites monsterLairActions.test.js:318 (owner T13 kept, line shifted — comment-only). (run2#2708)
- 📌 monsterAbilityUses.test.js — the `(N/Day Each)` regex branch currently has no on-disk author (reachable-by-authoring, not dead code); synthetic ladder inputs honestly labeled in comments. (run2#2707)

## RUN4 batch #297 flush (2026-12-11, lanes run2#2722-#2736)
- ⚠ attackCalc.js:454-455 + attackCalc2024.js:285-290 (resolveMeleeAbilityPair) — TEXTBOOK DIVERGENCE, BOTH RULESETS: melee ability = `max(STR, DEX)` with NO finesse gate (no `Finesse` property check exists in the melee lane); 5e/2024 rules use STR for non-finesse melee weapons. Owner-ruling candidate (none found in .opencode/). Honestly pinned by attackCalc.test.js DEX>STR test + abilities-guard :242. (run2#2731/#2732/#2733)
- 📌 attackCalc.js:507 + attackCalc2024.js:620 — dead parameter `allSpells` in `getAttacks(allEquipment, allSpells, playerStats)`: never referenced in either module body (only JSDoc); callers rules-core.js:6 / rules.js:416-421 (fed from :561) still forward it. (run2#2731/#2732/#2733)
- 📌 attackCalc.js:454 vs attackCalc2024.js:298-306 — guard asymmetry: the 2024 twin refuses equipped-melee rows when the STR/DEX ability row is missing (#1243); the 5e path throws a raw TypeError on the same malformed data. Pinned honestly (abilities-guard :263-270). (run2#2731/#2733)
- 📌 attackCalc.js:267-302 — UNCOVERED 5e branch (both lanes): `buildRangedAttacks` ≥2-light-ranged off-hand split + Crossbow Expert arm covered by neither attackCalc.test.js nor attackCalc-5e-attacks.test.js. DELIBERATELY not pinned: ranged TWF off-hand is not standard 5e (TWF requires light MELEE weapons) — pinning without an owner ruling would cement a possible defect. Needs a ruling, then a lane assignment. (run2#2731)
- 📌 NPCFormModal.ai-refine.test.jsx:140 — pins only `expect(projected).not.toHaveProperty('image')`; the sibling strips of `imageName`/`imagePath` (npcFormUtils.js:85-87 loops all three) are pinned NOWHERE. A regression leaking those into the refine payload re-breaks the `additionalProperties:false` server preflight — the exact bug class of commit 27b2f07e3. Add the two missing not.toHaveProperty assertions there (or consolidate projectNPCForRefine pure-function pins into npcFormUtils.test.js). (run2#2727)
- 📌 npcGenerator.js:238 + :221 — ranged description double-periods the range unit ("range 150/600 ft.. Hit:") because `rangedRange()` strings already end in "ft."; same shape at :221 for spells ("range 60 ft.."). Cosmetic prose defect; pinned verbatim with a "quirk" comment. (run2#2728)
- 📌 abilityCalc.test.js (5e twin, next in queue) — same dead `loadWildMagicSurgeTable` mock key + constant-5 `evaluateAutoExpression` mock as its 2024 twin had (de-mock treatment applies); its expertise test partially overlaps abilityCalc.expertise-parity.test.js but carries one extra row (Athletics 6) — orchestrator's call. (run2#2730)
- 📌 computePassiveSkills.test.js:14-22 — comments cite abilityCalc2024.test.js:154/:154-161/:111-116 ("8 = 2 + 3 prof + 3 expertise"); those rows left with the redundancy removal — the parity file now owns them. Stale comment cites. (run2#2730)
- 📌 carryingCapacity.test.js:73 — comment cites "abilityCalc.test.js:295-304"; the twin's capacity test is now ~308-317. Stale line ref. (run2#2730)
- 📌 abilityCalc2024.js:87 — log message embeds a line reference ("abilityCalc.js:43") that tests pin byte-exact; a synchronized test update is needed if the twin's message ever changes. (run2#2730)
- 📌 attackCalc2024-edge-cases.test.js:7/:15/:109 — header cites class-features line ranges (`:113-157`, `:37-178`, `:159-178`) that drifted after run2#2732's +11 lines (Soulknife now :119, TB→BW/DW :39-237, BW-fallback :239) — re-anchor to describe names on that file's pass. (run2#2732)
- 📌 attackCalc2024-light-ranged.test.js:14-15 — cites fighting-styles `:98-123` and `:241-251`; now stale (Archery-fires ≈ :105-116, stack ≈ :237-248) — convert to label anchors. (run2#2733)
- 📌 monsterUtilitySpellCast.ma1014-ice-wall.test.js:27-29 — stale note "the sibling ma1016 copy of this guard press is a duplicate — removal recommended there, not done here"; the ma1016 duplicate was already deleted per #1157 — update the comment on ma1014's pass. (run2#2735)
- 📌 monsterRecharge.ma1948-nidhogg-corpse-wind.test.js:89 — `gale.recharge` absence pin duplicates ma1952's test-1 absence canary (`GALE.recharge === undefined`); ma1952 is the documented owner of Grave Gale's row shape (#1101/#1121 split) — ma1948's copy is the removal candidate, one line, low priority. (run2#2724)
- 📌 Data note (not a bug): "Druidic Warrior" +2-damage fighting-style entry exists in shared public/data/fighting-styles.json; the 2024 Ranger class feature of the same name on disk (2024/classes.json:8099) is cantrips-only — naming/acquisition legality belongs to the class-features lane; the folding itself has a disk source. (run2#2733)

## RUN4 batch #298 PARTIAL flush (2026-12-11, lanes run2#2737-#2746 gated; run stopped mid-batch by owner directive)
- 📌 PREMISE CORRECTION to the batch #296 flush entry: the "dead tashasLaughterHandler mocks in ~10 applyDamage.* siblings" sweep premise is WRONG for the applyDamage family — `tashasLaughterHandler` is transitively reachable from applyDamage.js (applyDamage.js → sleepService.js → automation/index.js → tashasLaughterHandler.js, verified run2#2737), so those mocks replace a real ~250-import barrel and are ALIVE. The dedicated sweep must ANNOTATE (matching the existing "kept" comments in buffs/warding-bond/darkOnesBlessing), not purge. The effects/* carriers mock it through a different graph — separate per-file verification. (run2#2737)
- 📌 abilityCalc.js:42-43 — 5e `getHitPoints` silently defaults a missing Constitution (`constitution?.bonus || 0`) with NO log, while the 2024 twin (abilityCalc2024.js:86-87) loudly console.errors the identical "Constitution missing — data defect" condition (fix#352(b) precedent) — cross-twin inconsistency vs the no-fallbacks law. Test honestly pins current 5e return (missing CON → base HP); stays green if 5e later adds logging. (run2#2741)
- ⚠ sleepService.js:48-81 — RULES-FIDELITY DIVERGENCE (owner ruling wanted): implements exhaustion/Trance/type gates (lawed by 2024 disk text + the registry's own sleep_staged description) but NOT the 5e-2014 charm clause ("creatures immune to being charmed aren't affected" — public/data/spells.json Sleep); `isSleepImmune` never branches on the character's `rules` field, so charmed-only fey (Fey Spirit rows) are sleep-immune per 5e text but not per the service. File comments treat it as GM-adjudicated; now pinned behaviorally, not fixed. (run2#2744)
- 📌 sleepService.js:423 — `playerStats.spellAbilities?.saveDc` derefs unguarded; undefined `playerStats` → raw TypeError. Unreachable via the live SleepModal caller (always passes playerStats); honest golden pin kept. (run2#2744)
- 📌 sleepService.js:49 — `'magical sleep'` immunity check has ZERO disk backing: 0/636 monsters.json rows grant a Magical-Sleep condition immunity (census 2026-12-11) — defensive-only predicate leg. (run2#2744)
- 📌 execution/helpers.js:609 cites spells.json:8779 (Shield text now :9140); :615 cites MonsterCardHelpers.js:1888-1899 (buildShieldBuff now :1946, path components/encounter/) — comment-only citation drift. (run2#2746)
- 📌 helpers.test.js:37-41 header cites dead/stale refs ("getMagicMissileCount :558" — symbol deleted; line drift) → function-name anchors on its pass. (run2#2746)
- 📌 execution/noSavePath.test.js T7 name cites "missile.test.js:43 cites old :111-115" — stale pointer into the re-trimmed missile file; refresh to a function-name cite on its pass. (run2#2745)
- 📌 10+ MonsterCardModal.*.test.jsx lanes re-implement rangeValidation via `vi.mock` (e.g. MonsterCardModal.logic.test.jsx:122) — dead-mock-purge candidates with transitive-path verification per the spellCastHandler precedent; each mock's load-bearing status needs individual verification (the applyDamage-family tashasLaughterHandler correction above is the cautionary precedent). (run2#2739)
- 📌 helpers.sp075-magicMissile-upcast.test.js — marker stale (2026-10-21) + drifted internal line refs (:542/:568/:535/:558); was IN FLIGHT at the stop (run2#2747) — if its lane completed, its pass resolved these; if not, handle on its turn. Its live tier loop is cited by helpers-magicMissile as ladder ownership — if trimmed, ownership must be reassigned. (run2#2746 lead)

## RUN4 batch #298 run2#2747 addendum (gated post-stop; sp075 upcast lane)
- 📌 spellCastService.missile.test.js:37-39 — header cites sp075 for "REAL rollDamage payload" at "EVERY disk tier"; after run2#2747 the per-tier REAL pin is the applyDamage tuple, and the REAL rollDamage payload is pinned at the lv1 face (Test 2). Optional wording refresh, not blocking.
- 📌 noSavePath.js:62-67 — internal comment carries drifted line refs (:669 rollTargetMissiles, :672 applyMissileDamage → :614, logMagicMissileSpell :625-650; actual: :682, :685 → :625, :636-661) — comment-only staleness that could mislead future maintenance. (run2#2747)

## RUN4 batch #299 flush (2026-12-11, lanes run2#2752-#2766)
- 📌 clearExpirationEffects.test.js:26-27 + clearExpirationEffects_additional_types.test.js:15-16 — headers still route `remove_aura_of_life_buff` to the aura-of-life lane; drop the retired type name when the dead handler above is removed (comment-only). (run2#2760)
- 📌 clearExpirationEffects.js:643 — comment cites `handleRemoveTargetEffect :255`, now lives at `:356` (stale comment ref). (run2#2761)
- ⚠ toppleCleanup.js:42 vs collectExpiredToppleTargets:10-11 — guard disagreement: `!te.appliedRound` retains the row, but the collector only skips `appliedRound == null` and its `>=` boundary accepts `appliedRound: 0` — a 0-appliedRound entry would clear Prone yet retain the te row forever (zombie row, re-scanned every turn). Unreachable in production (rounds start at 1, CLA-100) — latent inconsistency only. (run2#2762)
- 📌 restRules-constants.js LONG_REST_RESOURCES — ~18 duplicate entries (secondWindUses, psionicEnergy, focusPoints, superiorityDice, kiPoints, actionSurgeUses, actionSurgeUsedThisRound, layOnHandsPool, preserveLifePool, gloriousDefenseUses, warlockPactMagic, uncannyMetabolismUses, sorceryPoints, arcaneRecoveryLevels, _Boon_of_Combat_Prowess_usedRound, strokeOfLuckUsed, poisonedWeaponsActive, illusorySelfUses, relentlessRageUses appear twice) — harmless for null-fan-out idempotence, dead weight. (run2#2755)
- 📌 forcecageService.js:16-17 — comment claims the cage te is "combat-scoped … cleared at initiative/rest seams", contradicting owner ruling W18=A (2026-11-30: forcecage removed from INITIATIVE_CLEARED_EFFECT_KEYS) and the 'rest' duration rung; handler forcecageHandler.js:39-41 correctly stamps `{rounds:600, until:'rest'}`. Stale comment only. (run2#2756)
- 📌 expireStaleEffects.web.test.js header — "Maturity arithmetic is the twin #1298 (expirations_expireStaleEffects.test.js)" now stale: arithmetic lives in expirationQueue.test.js; the twin owns wiring. (run2#2762)
- 📌 expirationQueue.test.js header — cites "maturity truth table (expirations_expireStaleEffects.test.js)": circular ownership; the table is now owned by expirationQueue.test.js itself. (run2#2762)
- 📌 turnStartEffects_additional.test.js header — "Queue maturity operator table and dispatch-arg routing: same owner file": dispatch-arg routing still valid (table expiry row), "maturity operator table" has moved to expirationQueue.test.js. (run2#2762)
- 📌 spellCastService.heal.test.js:323 — optional strengthen: add 3 zero-count pins (resolveHealingBonusesWithDetails / rollExpression / markFortifiedHealthUsedIfGranted not called + triggerPostCastAllyHeals times(1)) to fully absorb the picker-cancel census removed from index.genericHealFortified.test.js; the guard kill is already solid. (run2#2753)
- 📌 ADJUDICATION NOTE (not a bug): run2#2765 suggested cla048's LR latch test might be subsumed by restRules-longRest.test.js's registry loop; run2#2763's deeper analysis proves the opposite — the registry loop iterates the list itself and cannot catch a latch REMOVED from LONG_REST_RESOURCES (CLA-130 dead-latch family), so the single-key LR tests in cla048/cla096/cla099/cla130/cla140 are irreplaceable membership proofs. KEEP all; do not queue for consolidation. (batch #299 orchestrator ruling)

## RUN4 batch #300 flush (2026-12-12, lanes run2#2767-#2781)
- 📌 restRules-longRest.js:553 — redundant dead-code observation: the Cosmic Omen seam calls `clearAllExpirationEffects(name, campaignName, 'longRest')`, but :677 fires the identical call unconditionally on every long rest — the Omen-specific call is behaviorally subsumed (idempotent, harmless). The zero-confidence test that pinned it was removed in run2#2768. (run2#2768)
- 📌 prayerOfHealingLatch.js:12-14 — stale comment claims the latch is "registered in LONG_REST_RESOURCES (restRules-constants.js; CLA-130 rule…)"; the key is ABSENT from restRules-constants.js — the real reset is the hard-coded `resetFlags` entry at restRules-longRest.js:731. An auditor checking LONG_REST_RESOURCES would conclude the latch never re-arms. Comment-only. (run2#2772)
- 📌 prayerOfHealingLatch.js:11 — stale line ref "restRules-longRest.js:697" for the relentlessEnduranceUsed byte-twin; actual entry is restRules-longRest.js:722. Comment-only. (run2#2772)
- 📌 restRules-longRest-special.test.js header (~8-11) — claims "Spell Thief batch tracking + null-branch live in restRules-longRest.test.js"; stale after run2#2773 moved the caster-null leg out — the null-branch test lives in the special file itself. Comment-only. (run2#2773)
- 📌 restRules-longRest.test.js:654 — optional low-priority trim: its `_spellThiefCasterBlock → null` assertion exercises the same null branch (restRules-longRest.js:261) now fully pinned by restRules-longRest-special.test.js's Caster2 case; embedded in that test's "last thief entry pruned" narrative. (run2#2768)
- 📌 restRules-shortRest.js inline comments + restRules-shortRest.test.js header — stale line refs: gate `:453` → now `:503`, overwrite `:440` → now `:477`, preset `:75` → now `:473-475`. Comment-only. (run2#2779)
- 📌 beholderEyeRayService.js:187,192 — `options = {}` / `options.skipSync === true` branch unreachable from the only production caller (navigationHandlers.js:276 invokes with no options); family-convention extension point (paralyzingBreathService has the same shape), not a behavioral defect. The misleading test-side skipSync assertion was removed in run2#2781. (run2#2781)

## RUN4 batch #301 flush (2026-12-12, lanes run2#2782-#2796)
- 📌 passWithoutTraceService.js:7 — the dead function derefs `spell.name` outside its try/catch (null spell → raw TypeError instead of the function's null-return contract); moot once the dead export is removed. (run2#2795)
- 📌 weakeningBreathService.js:215 — fail-branch log description interpolates `te.autoSuccessMinutes` with no fallback; `weakening_breath` is GM-manually-addable via the registry (targetEffectDefinitions.js:454), and a hand-added te without that byte logs "auto-succeeds after undefined minutes — lasts NaN rounds". Cosmetic copy defect. (run2#2788)
- 📌 spiritualWeaponService.js:229 — log copy interpolates `range gate ${nearForce ? 'pass' : 'fail'}` but the line is only reached when `nearForce === true` (the `!nearForce` refusal returns at :212-214): the 'fail' arm is dead code. Cosmetic only. (run2#2796)
- 📌 expirationQueue.test.js:14-16 — header claims the until:'combat' sweeper seams are owned by zoneDurationClock.test.js; stale after the run2#2790 trim — class-filtering seams are owned by the drain-matrix files + per-creature-seam; zoneDurationClock now owns wrapper gates/delegation/log copy. Comment-only. (run2#2790)
- 📌 clearExpirationEffects.test.js:17-19 — header still claims "charmed/dominated" ownership (#1287); stale after run2#2789 removed those rows — clearExpirationEffects_additional_types.test.js is now the actual owner of the dominated→charmed mapping. Comment-only. (run2#2789)
- 📌 clearExpirationEffects.condition-expiry-log.test.js:23 — "charmed/dominated strip bytes: clearExpirationEffects_additional_types.test.js" is now stale/inverted (condition-expiry-log:297-316 owns the stateful mapping; additional_types delegates). Comment-only. (run2#2789)
- 📌 clearExpirationEffects.calm-emotions-end.test.js:23 — references 'charmed'/'dominated' as the additional_types lane; verify wording on its next pass. Comment-only. (run2#2789)
- 📌 OWNERSHIP NOTE: hpMaxReduceService.test.js base lane (queued) should own the generic drain numerics if hpMaxReduceService.aura-of-life.test.js's string-'true' scenario ever needs further trimming — the W22=A note copy (buildHpMaxReduceNote, player clause) must move with it. (run2#2794)

## RUN4 batch #302 flush (2026-12-12, lanes run2#2797-#2811)
- 📌 spellCastService/execution/index.js:314 — tautological dead operand: `metamagicHeighten: hasInvisible || metaCtx?.metamagicHeighten` — :933 already folds `hasInvisible` into `metaCtx.metamagicHeighten`, so the first operand can never change the result (#1357/58-class quirk; reported/pinned-not-fixed per the magicalAmbushTransport header). (run2#2806)
- 📌 DEAD-MOCK FAMILY (test-side): the `buffService` vi.mock path is wrong depth (`../../../` resolves to a nonexistent file; should be `../../../../` matching index.js's import) in 10 sibling execution tests — the REAL `isInnateSorceryActive` runs and its `activeBuffs` store read leaks into censuses: aoeHealingSpecial.test.js:88, aoeSpells.test.js:149, compelledDuelExpiry.test.js:102, earlyReturns-generic.test.js:129, earlyReturns-noDamage.arm-reachability.census.test.js:186, execution.laneGz.test.js:47, index.castRowTargetName.test.js:102, index.genericHealFortified.test.js:125, index.genericHealMonsterBoardRow.test.js:99, earlyReturns-modal.test.js:146 (`../../` — even shallower). Fixed in spellCastService.healingEdgeCases.test.js by run2#2808 (censuses there updated). Each remaining file needs the path corrected + any census containing an `[x, 'activeBuffs', CAMPAIGN]` entry updated, on its own turn. (run2#2808)
- 📌 Stale-cite cluster from the special.test.js 8-blocks→1 trim: ottoDanceService.test.js:12 (→ featureTriggers/special refs gone), compelledDuelService.test.js:9 (→ "special.test.js:316/:355" nonexistent), tashasHideousLaughterService.test.js:29 (→ index census) and :110 (→ migration-twin arm) — re-point when those files are queued. Also: the file-wide lowercase-index census (old special Test 6) is un-homed — spells5eSrdAudit covers 5 SRD staples + Tasha's canonical index but NOT the both-tables "zero uppercase index bytes" census (#1423 corruption guard); candidate for a data-integrity suite if the owner wants it. Optional: bare 'Hideous Laughter' GATE-decline pin now only implicit via tasha.test.js:128-141. (run2#2798)
- 📌 execution-early-resolutions.test.js:316-318 — header cites nonexistent files (`execute.test.js:341-377 / noformula-modals:484-531`); refresh to current owners. (run2#2801)
- 📌 execution-post-cast-lanes.cla389.test.js:444 — Hunter's Mark `applyHexEffects times(0)` census duplicates the CLA-389 skip pin owned by spellCastService.hexEffects.test.js (header explicitly assigns it); removal candidate on a cla389 pass — its unique value there is the surge-gate context, not the skip. (run2#2802)
- 📌 spellCastService.hexEffects.test.js:~352 — cites "helpers.test.js :233" for rounds-byte ownership; the pin now lives in helpers H1's exact toEqual after run2#2805's trim (delegation semantically honored; comment-only). (run2#2805)
- 📌 resilientSphereService.test.js:41 — cites "spellCastService.featureTriggers.test.js and siblings" for caller dispatch; that coverage now lives solely in spellCastService.noformula-services.test.js + earlyReturns-noDamage.test.js — re-point on its turn. (run2#2807)
- 📌 helpers.js:109-113 — internal try/catch behaviorally redundant with the block-level `.catch` at index.js:791-793 (same console byte, same cast survival); harmless defensive layer — owner may keep or simplify; no test change needed either way. (run2#2807)
- 📌 powerWordStunService.test.js:9 — cites spellCastService.healingEdgeCases:155 (old dead-mock line); re-point or drop. (run2#2808)
- 📌 addExpiration.test.js header — fold-notes cite ba001 line numbers (:37-64, :66-91, :93-118) stale after run2#2811's consolidation (rows now ~:41-88, append ~:90-119); the file re-queues anyway (marker 2026-10-21, now the batch #303 head). (run2#2811)
- 📌 spellCastService.helpers-powerWordHeal (execution/helpers-powerWordHeal.test.js):345 — cites "contrast hub generic delta-0 log, heal.test.js:290"; that line no longer exists after run2#2797's trim (contrast behavior pinned by index.genericHealFortified row 2) — re-point only. (run2#2797)

## RUN4 batch #303 flush (2026-12-12, lanes run2#2812-#2826)
- ⚠ clearExpirationEffects.js:596 — orphaned dead write: the `tashas_laughter_expiration` handler resets `tashas_laughter_<target>_damageTrigger` to `false`, but no production code ever sets that key to `true` and nothing reads it (repo-wide grep) — the space→underscore transformation protects a key with no consumer. (run2#2814)
- ⚠ dragonWingsService.js:18,66 + clearExpirationEffects.js:554-566 — the service's `'expired'` branch (END_LOG_TEXT.expired) has ZERO production producers (CharSummary.jsx:326 and dragonWingsHandler.js:146 both pass `'retracted'`); the live expiry is an INLINE re-implementation in clearExpirationEffects.js duplicating flag-clear + strip + log bytes — single-source-of-truth violation; the service copy survives only on test pins. (run2#2815)
- ⚠ clearExpirationEffects.js:558 — inline dragon-wings expiry matches on `effect === 'dragon_wings'` ALONE, while the service's `isDragonWingsBuff` requires name AND effect; a same-effect/different-name buff would be stripped+logged by the inline handler but not the service (latent; no current producer writes such a row). (run2#2815)
- 📌 postCastRiderService.js:26,72,176,273 — `getPostCastRiderSaves`, `getMultiTargetSpreads`, `getSoulstitchFeatures`, `getBewitchingMagicFeatures` exported with no consumers outside the module (each used internally by its own trigger/getter) — test-only exports, milder finding, possibly deliberate for testability. (run2#2818)
- ⚠ webAreaSaveHandler.js:197 — the `_web_<caster>` tracking producer stores `saveType: 'DEX'` while the recurring-save lane hardcodes `'STR'` (:313/:334/:366): the stored byte is dead and contradicts the issued save in prod. Already honestly documented/pinned by webAreaSaveHandler.areaSave.test.js. (run2#2822)
- 📌 wardingBondService.js:33 vs :153 — caller passes `combatSummary` into `shareWardingBondDamage` but the destructure ignores it: dead parameter (2 lanes). (run2#2823, run2#2825)
- 📌 wardingBond family headers — .test.js, .concentration, .edgeCases (and .damage partially) still carry pre-refactor stale service line refs (gates :57-62 → :128-133; distance :67-75 → :138-146; hp_change :37-46 → :75-94; .catch :19/:46 → :30/:94; concentration :78-98 → :95-120) + issue-number noise — re-anchor on the next sweep of those files. (.log re-anchored by run2#2825; .damage/.errors by run2#2823/:2824.) (run2#2823-#2825)
- 📌 OPEN STRENGTHENING (not adopted): wardingBondService.log.test.js Kestrel row — add `expect(staleSummaryCaster.currentHp).toBe(77)` (the "player caster in summary is never mutated in place" facet of the deleted .damage player row is pinned nowhere else). Recommended by run2#2823; the run2#2825 lane kept its 2 rows without it. Carried open for a future pass or owner decision. (run2#2823)
- 📌 expirations_additional.test.js:10 — stale comment "addExpiration queue write + barrel-import smoke: #1280/#1281 lanes" points at tests that no longer exist; redirect to addExpiration.test.js / addExpiration.ba001-single-write.test.js. (run2#2812)
- 📌 clearExpirationEffects.test.js:13 — header claims "maturity math is expireStaleEffects.test.js" — misdirection; maturity math lives in expirationQueue.test.js + the twin. (The file was maintained in run2#2814 before this note arrived; refresh on its next pass.) (run2#2821)
- 📌 expireStaleEffects.grease.test.js — could adopt the same two-leg it.each consolidation as its web twin (currently 2 separate bodies mirroring the old web shape). (run2#2822)
- 📌 webAreaSaveHandler.areaSave.test.js:18 — cites expireStaleEffects.web.test.js:101-124; line refs shifted after the run2#2822 consolidation — re-pin on its next pass. (run2#2822)
- 📌 primalCompanionSpellShare.share-chain.test.js header — cites the service lane's "golden TypeError" exact-V8-message pin as owner; that pin was intentionally dropped in run2#2817 (now contract-level `rejects.toThrow(TypeError)`) — comment slightly stale. (run2#2817)
- 📌 whirlwindService.js:88,110 — cosmetic: a te carrying no `source` renders "Restrained in the whirlwind's whirlwind"; defensive-default-only path, unreachable from disk canon (Djinni zone row always supplies a source), explicitly pinned as intentional golden copy. (run2#2826)

## RUN4 batch #304 flush (2026-12-12, lanes run2#2827-#2841)
- 📌 savePath.js:80/:84 — the AoE arm derefs bare `spell.dc.dc_type` / `spell.dc.dc_success` unguarded: absent `spell.dc` + unresolvable `fullSpell.dc` rejects with a raw TypeError and silent console, while the single-target arm of the same module has the #1494 guard (:268-271, loud console.error + null decline). Asymmetric crash surface, masked in production by the caller gate (index.js:887); honestly pinned by savePath-aoe-damage. (run2#2829)
- 📌 rules.js:459 — dead write: `playerStats.senses = []` (2024 early seed) is unconditionally overwritten by `computeSenses` (rules-senses.js assigns `playerStats.senses` in BOTH branches) at rules.js:568; no output can ever observe it. (run2#2827)
- ⚠ rules.js:497-502 — asymmetric legacy-placeholder cleanup (LOW CONFIDENCE): the `"N from: X"` filter cleans only `proficiencies`, never `skillProficiencies`, while the source comment's own example ("1 from: Arcana, History" for skill expertise) suggests skill-lane placeholders existed in legacy saves; if so they'd survive load. Could not confirm from disk data that `skillProficiencies` ever carried that shape. (run2#2827)
- 📌 earlyReturns-noDamage.arm-reachability.census.test.js:263 — the mocked replica's SERVICE_HANDLED set still carries the RETIRED `'hideous laughter'` literal (the real set retired it per the 2026-11-19 migration; the replica's own integrity scan checks source literals, not set equality, so it drifted silently). Delete the member from the replica. (run2#2835)
- 📌 "No dead-end dispatch" invariant now pinned NOWHERE — after removing triggerSpells' unsound regex-scraped hijack census (it scraped HANDLER_MAP from source text; the key regex could silently PASS a dead-end), nothing pins that every consumed row's `automation.type` resolves a registered handler (history: fix#132 Regenerate dead-end). If the owner wants it: a data-census lane against a properly exported key list (`resolveHandler` is module-private at automation/index.js:652). (run2#2835)
- 📌 relentlessRage sibling headers — deathSaves.test.js ~:23 and saveResults.test.js ~:33 cite "arity-2 quirk … pinned by check lane #1399"; that pin was removed in run2#2839 (it pinned inert call shape — getRuntimeValue is 2-param). Also multiple sibling headers cite stale source line numbers (reader :71 → :150, predicate :52 → :131). Comment-only docs pass. (run2#2839)
- 📌 maps/spellOverlayService.test.js:122 — asserts console.error COUNT but not message bytes; strengthening with `'[spellOverlayService] Failed to fetch spell overlays:'` would let savePath-aoe-damage T4's message assertion shrink to pure seam containment (it's currently the only home for those bytes). (run2#2829)
- 📌 aoeSpells.test.js:326 — hub face asserts the same full `saveAttackAoe` payload toStrictEqual as savePath-aoe-damage T1 (unit face); both kept per existing project pattern, flagged as double-maintenance cost. (run2#2829)
- 📌 savePath-aoe-meta.test.js header (~:39-40) — "aoeCondition popup content + soulstitch tuple/order … → savePath-aoe-condition" ownership cite stale for soulstitch tuple/order (removed in run2#2828 as redundant; tuple owned by aoe-damage T1/T9, overchannel:272, empowered-evocation:267, single-target:220/366). Update on its next pass. (run2#2828)
- 📌 savePath-aoe-overchannel.test.js:226 — carries the same `handleSavePath.toHaveLength(1)` arity pin trimmed in the EE sibling (run2#2830); candidate for the same treatment. (run2#2830)
- 📌 postCastRiderService.test.js — pins the throw+console arm only for the `multi_target_spread` twin (:156-161), not for `getEmpoweredEvocationFeatures`; if the real selector's crash bytes (see 🔴 savePath.js:170 above) should be pinned at their source, a row belongs there. (run2#2830)
- 📌 Stale-cite cluster from the getPlayerStats rewrite: spellPreparationService.shadowTouched.test.js:55,61 (line refs shifted); rules.test.js:8 (:431-569 order map) and :247 (header :52-54) cite removed header sections; rules-playerStats-senses-speed.test.js:6 (line shifted); rules-initiative.test.js:10 claims a TypeError-quirk pin "lives in" getPlayerStats — the file never had an explicit TypeError test (only rules.ft047-keenMind.test.js:414 does); pre-existing stale citation. (run2#2827)

## RUN4 batch #305 flush (2026-12-12, lanes run2#2842-#2856)
- ⚠ public/data/equipment.json (index `net`) — the Net row carries NO `damage` object, so an equipped Net throws at `buildWeaponAttack` (attackCalc.js:109) before any attack row builds. Pre-existing data-authority gap, still on disk, honestly noted in attackCalc2024-special-attacks comments; report-only per data policy. (run2#2853)
- ⚠ rules-armorClass.js:263-266 — `applyProtectionItems` (Cloak / Ring of Protection, +1 AC) is gated `!is2024` and labeled "5e-specific", but `public/data/magic-items.json` is the SHARED catalog (zero 2024 gating; Ring of Protection at :5770) and the 2024 DMG Ring of Protection grants +1 AC — 2024 characters silently lose it. Possibly intentional product scoping; flag for owner ruling. (run2#2855)
- 📌 rules-armorClass.js:272-275 — the 2024-lane `throw new Error('Missing array: passives…')` has no test owner; deliberately left untested (pinning it would cement a hard crash on malformed sheets; adding it needs an owner decision on whether the throw is desired behavior). (run2#2855)
- 📌 rules-magicItems.js:38 — the 5e missing-catalog branch spreads any row verbatim; a plain-string row becomes a char-indexed garbage object (`{...'Ghost Item'}` → `{0:'G',1:'h',…}`). The 2024 arm (:33-36) classifies custom-vs-miss correctly. Not pinned in tests (a pin would canonize broken behavior). (run2#2849)
- 📌 prayerOfHealingService.js:57-64 — `requireCreatures` traps only `== null`; a truthy non-array `creatures` (e.g. `{}`) slips the guard and dies raw on `.filter` at :82 with no `console.error` (#1360 gap). The honest pin of this gap was pruned in run2#2848 rather than kept (a guard improvement would break a raw-TypeError pin). (run2#2848)
- 📌 prayerOfHealingService.js:22 — `getSpellCastingMod` returns `ability.bonus` unguarded; a bonus-less ability row yields `undefined`, the `MOD` token is never substituted (:45-47), and a literal `'2d8 + MOD'` reaches the dice roller. Honest "quirk" pin kept in the ladder test. (run2#2848)
- 📌 relentlessRageService.js:39 — the unanchored `/2\s*\*\s*barbarian_level/i` arm shadows the anchored generic arm: `'12 * barbarian_level'` heals 2×level (22 at lv11) instead of 12×level (132), and `'2 * barbarian_level + 5'` silently discards the `+5`. Disk data only ever contains the exact `'2 * barbarian_level'` string, so custom/off-disk automations only; honestly pinned by the helpers-lane arm table. (run2#2842)
- 📌 spellCalc.js:103,108,110,228 — bare `cantrips_known +=` in the subclass-bonus/subclass-adjustment lanes: same NaN-seeding shape as the #1268 race-lane bug but bypasses `bumpCounterIfTracked`. Unreachable with current disk data (AT/Light/Nature/Land hosts all carry `cantrips_known`; only Paladin/Ranger lack it and have no cantrip subclasses) — latent inconsistency with the #1268 loud-skip law. (run2#2856)
- 📌 attackCalc2024.js:105 — `if (lightRanged.length === 0) return attacks;` is behaviorally redundant: the `< 2` branch at :110 handles the empty list identically (pushes nothing, returns); removing it changes no output. Harmless optimization, not a defect. (run2#2852)
- 📌 Stale-cite cluster after the rules.test.js 25→13 trim: core/rules-armorClass-2024.test.js:8-10 (cites removed AC rows); core/rules-languages.test.js:7 (stale range :510-598); featBuffService.ritualMaster.test.js:10-12 (cites removed computeAllFeatBuffs stub mock); core/rules-core.test.js:68,:81 (cites removed mock graph); rules.helpers.test.js:16 (stale range :631, directionally correct). Comment-only. (run2#2849)
- 📌 Stale-cite cluster after the attackCalc2024-family trims: attackCalc2024-light-ranged.test.js:~22 (cites attackCalc2024.test.js:110-149 → now :123-142); attackCalc2024-edge-cases.test.js:21/:108 (cites :331/:101-108 → now :193-215/:111-121) and :12-13/:72-73 (PB-split note claims special :156-170 exercises PB 2/3/6 — that file now exercises PB 6 only). Comment-only. (run2#2852-#2854)
- 📌 massHealingWord twin notes: (1) massCureWoundsService.test.js never pins the floating `addEntry` rejection catch (`logTag '[massCureWounds]'`, massHealSpellFactory.js:138) — a mirror test is recommended there; (2) the twin's negative-delta Titan assertion (massCureWoundsService.test.js:465) omits `isHealing: false` — the mass-heal sign-stamp false arm now lives only in massHealingWordService.test.js; (3) massHealSpellFactory.js has NO dedicated test file — its comprehensive coverage rests entirely on the twin; if the twin is trimmed in a future pass, factory-level pins (dice routing, MOD arms, Fortified latch, cap slice) would be lost. Keep the twin comprehensive. (run2#2850)
- 📌 prayerOfHealingService.test.js header — cites ".results" line ranges (:149-162/:412-508/:571) that pre-date the run2#2847 trim; comment-only, fixable on its next pass. (run2#2847)
- 📌 OWNERSHIP NOTE: revivify disk-canon facts (lv3, V/S/M, Instantaneous, both material strings, `heal_at_slot_level {3:'1'}`, 2024 school Necromancy vs 5e Conjuration) are pinned NOWHERE after the run2#2844 source-regex drift-detector removal (the regex pinned source text and broke on any refactor). If the owner wants data-integrity pins, they belong in a `public/data` validation lane, not a service file. (run2#2844)
- 📌 rules-initiative.js:17-18 — re-reported (pre-existing): derefs `abilities.find(DEX).bonus` unguarded — throws on a missing Dexterity row; the :13-16 apex guard covers only a null `playerStats`. (run2#2851)

## RUN4 batch #306 flush (2026-12-12, lanes run2#2857-#2871)
- ⚠ massHealSpellFactory.js:150-160 — `selectLawfulTargets` filters ONLY by range; the disk description (public/data/spells.json:6967, "This spell has no effect on undead or constructs") has no enforcement anywhere in the lane — in-range undead/constructs get healed. Same rules-fidelity family as the healService gap below. (#1384's choice-clause verdict covers affiliation, not this exclusion.) (run2#2864)
- ⚠ healService.js:109-163 (absence) — no undead/construct exclusion gate despite the 5e disk text "no effect on undead or constructs"; undead are healed; honestly pinned by the undead test. (run2#2862)
- 📌 healService.js:66 vs :162 — unknown slot level heals at the highest-key tier (100) while `result.formula` reports `healAtSlotLevel[slotLevel] || '70'` → `'70'` — amount/formula asymmetry, pinned in fallback row 1. (run2#2862)
- 📌 healService.js:79 vs :83 — `resolveTargetHpBounds` null-guard asymmetry: `maxHp` falls back only via `??` (a stored `''` hitPoints would flow through as maxHp) while `currentHp` additionally rejects `''`; pinned in SP-060 row D. (run2#2862)
- ⚠ empoweredSpellService.js:110 — rules divergence, honestly pinned: `Math.min(chaMod, originalRolls.length)` rerolls ZERO dice at chaMod=0 and STILL spends 1 SP, vs disk RAW "up to your Charisma modifier (minimum of one)" (classes.json Metamagic text). Owner ruling needed: fix to RAW-min-one, or keep the pin. (run2#2870)
- 📌 empoweredSpellService.js:130 — error text "No combat summary found. Cannot reapply damage." also fires when the real cause is a missing `targetName` (:121 conflates both); cosmetic only. (run2#2870)
- 📌 damageCalculation.js:130 — `playerStats.name.replace(...)` deref runs BEFORE any gate in `computeRadiantSoul`: a nameless caster throws an uncaught TypeError that kills the whole cast. Sibling `computeOverchannel` (:164-168) was deliberately fixed to degrade loud instead (#1495 family); this lane keeps the throw and the test honestly pins it (#1360 family). (run2#2871)
- ⚠ turnStartEffects.js:731 + confusionTurnStartHandler.js:53 — every confused-creature turn start writes the SAME `type:'condition'/action:'turn_start_behavior'` log entry twice (the handler logs the behavior; the wrapper re-logs identical fields from `result.behaviorText`). Owner ruling needed (drop the handler's log or the wrapper's); whichever is removed, the surviving pin must follow. Flagged in the sibling test header; honest pin kept in expirations_additional. (run2#2860)
- 📌 rulesFactory.js:122,128,162 — threaded `campaignName` third arg to `getRuntimeValue` is ignored (reader is arity-2, useRuntimeState.js:141) — gates/land resolution campaign-blind until #1520; known documented quirk (fix#339), honestly pinned by rulesFactory T7b. Restated for the record. (run2#2869)
- 📌 rulesFactory.js:158-161 — "Expected class to be an object" guard unreachable (both real getClass implementations fall back to `{ class_levels: [] }`, never null); deliberately unpinned in both lanes (a pin would cement a hard crash). Re-confirmed. (run2#2868)
- 📌 removeCurseService.js:3 — `metaCtx` parameter received but never referenced (dead param; caller triggerSpells.js:447 still passes it). Harmless dormant seam. (run2#2866)
- 📌 removeCurseService.js:4 — `spell.name` deref sits outside the try/catch: `triggerRemoveCurse(null, …)` rejects with a TypeError instead of returning null; unreachable via the only production caller (host gates on `spell.name &&` first) but the exported function is unguarded. (run2#2866)
- 📌 massHealSpellFactory.js:115,123-138,206 — confirmed-present pinned quirks: unconditional `addEntry` over-logs delta-0 entries; negative `actualHeal` (storedHp > maxHp) reaches the log and returned `totalHealed` unclamped (the twin pins `totalHealed: -8`). Report only. (run2#2864)
- 📌 Stale-cite cluster (comment-only): regenerateHandler.active.test.js L61-64 cites the removed applyTurnStartEffects L250-272 heal+count pin (coverage now sole-owned by expirations_additional L268-282); confusionTurnStartHandler.test.js:32-34 flags the prod double-log as "owned by the turnStartEffects lane" (see ⚠ above — owner ruling); wardingBondService.test.js:13-15 attributes the lethal-end census to .concentration (stale — census lives in .test.js's own SP-125 row; .concentration keeps only the em-dash byte + dc-before-end); wardingBondService.edgeCases.test.js:28-29 cites ".concentration — dc stamp :47-49 … player no-write-back quirk" (both stale; quirk retired by fix#349); prayerOfHealingService.test.js header cites pre-trim .results ranges (noted batch #305, still open). (run2#2859, #2860, #2867, #305-note)
- 📌 invisibility buff-name constants `Invisibility`/`GreaterInvisibility` triplicated as local consts (invisibilityService.js:5-6, invisibilityHandler.js:7, greaterInvisibilityHandler.js:7) — values agree, no behavior bug; a shared export would remove the drift risk. Non-defect. (run2#2863)

## RUN4 batch #307 flush (2026-12-12, lanes run2#2872-#2886)
- ⚠ speedUtils.js:97 — `isWearingArmor` uses exact `equippedItems.includes(eq.name)`, unlike `armorCategoryOf`/`checkShieldEquipped` which strip magic suffixes via `parseItemName`: an equipped armor name carrying a suffix (e.g. "Plate Armor ( +1 )") would be detected by `checkHeavyArmor` but NOT by the `no_armor_no_shield` gate — silently allowing gated bonuses while wearing (magic) armor. Report-only per scope. (run2#2883)
- 📌 spellCastService/execution/index.js:249-250 — the proficiency guard (:238-241) only fires on the cached-absent arm; with cached saveDc + `proficiency: null` + a named ability row, `8 + bonus + null` silently coerces to `8 + bonus`, bypassing the guard's "proficiency is required" law (inconsistent guard coverage; reachable only with malformed playerStats). (run2#2874)
- 📌 spellCastService/execution/index.js:299 — cast log uses `spell.dc ? spellSaveDc : null` while save-path dispatch at :1051 checks `spell.dc || fullSpell.dc`: a caller row missing `dc` whose disk lookup supplies one takes the DC save path but logs `saveDC: null` (disclosure inconsistency). (run2#2874)
- 📌 spellPreparationService.js:1311 — stale comment citation: "full byte-evidence comment lives on resolveFreeCastPayment (:344)" but the function is at :571 (cosmetic doc drift; behavior correct). (run2#2877)
- 📌 carryingCapacity.js:15-16 — source comment cites `greatWeaponFightingApplies (greatWeaponFighting.js:42, fix#204)` as a live posture exemplar, but that export was DELETED in #1246 (dead reference in documentation; behavior itself fine and tested). (run2#2881)
- 📌 COVERAGE-GAP SUGGESTION: the REAL triggerSpells name gates (e.g. `handleHoldMonster`'s dual 'hold monster'/'hold person' gate, triggerSpells.js:95) are never executed directly — every hub test mocks the module; only Tasha's/Remove Curse/Command/GenericAutomation have real-handler lanes. Worth queueing a real-handler name-gate lane. (run2#2873)
- 📌 spellPreparationService.js:589 — `Shadow_Arts.buildNote` is arity-1 while the call site :607 passes `(spellName, count - 1)`; the second arg is silently ignored — correct for usesMax=1 ("spent" wording, never "N remaining") unlike the phantasmal twin at :585. Previously adjudicated intentional; now documented in the shadowArts test header. (run2#2879)
- 📌 Stale-cite cluster (comment-only): earlyReturns-noDamage.test.js:2-3 (ownership note uses old line ranges + no longer mentions Holy Aura dispatch ownership) and :61-62 ("Holy Aura … gap REPORTED, not added" — closed by run2#2872); earlyReturns-noDamage.arm-reachability.census.test.js header (:363-:371 drift; "Tashas … 2024-only disk" claim contradicts the 2026-11-19 migration) and :561 ('Hold Person' loop entry pins the same hub-routing fact as 'Hold Monster' — name-blind hub, mocked arm); seeInvisibilityService.test.js:20 (cites earlyReturns-noDamage.test.js:318 — stale after the rewrite; suggest file-level cite); spellCalc2024.ft035-free-spell-row.test.js (:276/:256/:713/:754/:748/:745/:762 + a ref to telekinetic-master's old :124); spellCastService.test.js:302 + :287 (duplicate the spellStats guard test + 8+prof arm — trim candidates; spellStats is the declared arithmetic owner) and :252 vs index.magicalAmbushTransport.test.js:467 (both pin the cached-saveDc verbatim arm — :252 also pins saveType/dcSuccess/log/hostile side-effects, so REVIEW rather than remove); spellCastService.heal.test.js:53 (header claims "MOD substitute" coverage the file doesn't contain); spellCastService.execute.test.js:36 + spellCastService.test.js:174-175 (cite index.js pre-:234-274 layout); spellPreparationService.shadowTouched.test.js:55,61 (carried from batch #305 — line refs shifted). (run2#2872-#2874 + #305 carry)
- 📌 greatWeaponFighting.js JSDoc — title says "Damage Die Reroll"/"reroll logic" but the function maps minimum damage dice (1/2→3); cosmetic only ("Damage Die Reroll" is literally the app's own 2024 feats.json benefit name, and behavior matches disk data). (run2#2882)

## RUN4 batch #307 addendum (2026-12-12, boundary-check flake)
- 📌 PartyInventory.stale-save-banner.test.jsx — "the merged truth converges under the open banner — ghost row gone, zero phantom writes" FAILED once under full-suite load (TestingLibraryElementError: "Edit QA Ghost Lantern" not found — async convergence race) while passing 4/4 scoped re-runs in 524ms. Untouched by batch #307 (all lanes were src/services/rules/**). Test-hygiene item for the file's next maintenance pass: make the convergence wait robust (waitFor/findBy with adequate timeout, or deterministic resolution signals) so full-suite runs under load stop flaking. (batch #307 boundary check)

## RUN4 batch #308 flush (2026-12-12, lanes run2#2887-#2901)
- 📌 friendsService.js:81 — `logFriendsNoEffect` appends `.` to reasons that already end in `.`, producing "...not a Humanoid.." in the campaign log. Cosmetic; honestly pinned in-test. (run2#2891)
- 📌 silenceService.js:91-92 — the radius is double-parsed: `getSilenceRadius` already returns a number (or default 20), then the caller's `radiusNum` re-`parseInt`s it; the `: 20` arm silently remaps a stored 0/NaN radius to 20. Harmless redundancy, not a defect. (run2#2895)
- 📌 smiteOfProtectionService.js:21 — inline-duplicates the negated `spellUtils.usesSpellSlot` chokepoint instead of importing it (the export has ~6 live importers, so it is not dead). Maintainability note. (run2#2896)
- 📌 useRuntimeState.js:156 — `setRuntimeValue` declares 4 params; the app-wide 5th "skipSync" arg (wildMagicSurgeService.js:141/153/154 + ~10 other handlers) is silently ignored — writes always POST/notify. Benign for latch writes (should broadcast) but the arg is dead; arity-5 censuses pin an inert convention. RE-CONFIRMED (also noted batch #296). (run2#2897)
- 📌 wildMagicSurgeService.js:101,149 — reads pass a 3rd `campaignName` arg, but the real `getRuntimeValue` (useRuntimeState.js:141) takes only 2 — campaign ignored (store keyed by characterKey alone); `oncePerTurn.js:34` reads 2-arg, so the inconsistency is producer-side. RE-CONFIRMED as the known app-wide 3-arg convention; behavior unaffected. (run2#2897)
- 📌 spellCastService/execution/index.js:344-350 — the deleted-Fear-arm comment claims "modalSpells.handleFear's gate (name + spell.dc) requires it → DECLINE" and "the route home modalSpells.handleFear stays byte-stable", but modalSpells.js:189 (fix#308) states handleFear is RETIRED with zero production importers — the comment describes a gate on a function that no longer exists. (run2#2899)
- 📌 modalSpells.js:191-192 + index.js:341 — comments cite ":710 handleGenericAutomation" and "automation/index.js:530"; actual current positions are index.js:985 and automation/index.js:512 (comment-only drift; behavior correct). (run2#2899)
- 📌 spellCastService/execution/index.js:365 — the fix#296 Confusion-twin comment cites "noformula-services 'early chain … twins never fire' pin" as a live owner; that pin was removed in run2#2900 (coverage survives in earlyReturns-modal.test.js:604 + earlyReturns-noDamage DELETED_TWINS landmines). Comment should be re-pointed. (run2#2900)
- 📌 Stale-cite cluster after the batch #308 execution-folder trims: execution/modalSpells.silenceSize.test.js:8 (cites noformula-modals ":428" disk-coincident-constants row — now :414-432); execution/index.magicalAmbushTransport.test.js:~26 (cites "spellCastService.execute.test.js:534" for ruleset-aware lookupFullSpell URL routing — that test was removed; routing remains pinned at noformula-modals:339 + both-ruleset arms + aoeHealingSpecial); execution/execution-early-resolutions.test.js:~14-16/:322/:431 (cite "execute.test.js:341-377" for silence bytes — stale; noformula-modals SP-106 is the owner); spellCastService.noformula-modals.test.js:~60 ("Cited-by: execute.test.js:38/:335 … gate-ORDER pin" — stale; the order pin lives in execution-early-resolutions fix#126). Comment-only. (run2#2898-#2899)
- 📌 LANE-RETRY NOTE (process): run2#2895 (silenceService.test.js) — the first subagent session was interrupted mid-work (truncated reasoning delivery; file left with its stale 2026-10-21 marker; orchestrator GATE-FAIL). A FRESH retry lane completed the work (15→12, stamped 2026-12-12, gate-verified). No file damage persisted beyond the interrupted session's own edits, which the retry superseded. (batch #308 orchestrator record)

## RUN4 batch #309 flush (2026-12-12, lanes run2#2902-#2916)
- ⚠ spellLimits.js:341-342 — when a prepared row lacks `prepared_spells` AND no `abilityScores` are passed, the cap is `null` and any non-cantrip selection emits `"Prepared spells: 1/null"` and is rejected (`1 > null` coerces true) against an UNKNOWN cap. Honestly pinned (📌 quirk in spellLimits.test.js); production impact limited because `WizardStepSpells.jsx` always passes `abilityScores`. (run2#2910)
- 📌 spellLimits.js:95,107,112,125,209 vs :278 — `getDefaultSpellLimits(className)` is called WITH an argument at 5 sites but the function declares ZERO parameters (arg silently ignored). Cosmetic. (run2#2910)
- 📌 helpers.js:373/:383 — unreachable defensive fallbacks (`damageResult?.total ?? 0` / `?.rolls || []`): `rollExpression('12d12')` always returns a full object (diceRoller.js:122-166 returns null only for unparseable formulas; '12d12' is a hardcoded valid constant) — the repo's no-fallbacks convention argues these guards are dead code. (run2#2907)
- 📌 spellCastService.js:4 — re-exports `refundSpellBreakerSlot` with zero production importers — DOCUMENTED as an intentional keep-with-cite at execution/index.js:1071-1078 (fix#300/#1462); the live refund path runs through helpers.js directly. Observation only. (run2#2902)
- 📌 rules.js:45 — `resortActionArrays` duplicates the exported `sortActionArrays` (rules-fightingStyles.js:295) — identical logic in two places; refactor candidate, not a defect. (run2#2916)
- 📌 Cross-file arity-pin duplication: `prepareSpellCast.length === 3` pins live in spellPreparationService.cla130-faithful-steed.test.js:180 + cla138-fey-reinforcements.test.js:145 (the quickRitual copy was removed in run2#2912) — implementation-detail test duplicated across files; consolidate into one owner (arity-unify.test.js) or delete when those files are processed. (run2#2912)
- 📌 OPEN dead buffService mock-path family (CARRIED from batch #302): aoeHealingSpecial.test.js:88, aoeSpells.test.js:149, compelledDuelExpiry.test.js:102, earlyReturns-generic.test.js:129, arm-reachability.census.test.js:186, execution.laneGz.test.js:47, index.castRowTargetName.test.js:102, index.genericHealFortified.test.js:125, index.genericHealMonsterBoardRow.test.js:99, earlyReturns-modal.test.js:146 (`../../` — even shallower). The wrong depth (`../../../`) resolves to a nonexistent file, so the REAL `isInnateSorceryActive` runs and its `activeBuffs` store read leaks into censuses. NOTE: three of these (aoeHealingSpecial, compelledDuelExpiry, earlyReturns-modal) were maintained TODAY (run2#2903/#2904/#2905) WITHOUT addressing the mock path — aoeHealingSpecial's lane explicitly kept its mock block byte-identical. Each remaining file needs `../../../../` + any census containing `[x,'activeBuffs',CAMPAIGN]` updated, on its own turn. (batch #302 origin; batch #309 status update)
- 📌 Stale-cite cluster (comment-only, batch #309 trims): rules-playerStats-basics.test.js:249-251/:293-294 (defect-era comments claim getCarryingCapacity "currently returns HP" + cite rules-core.test.js:96-114 as a "defect pin" — source fixed at rules.js:396-405; the cited test is a #1251 FIXED regression, and rules-core was trimmed again in run2#2914); rules.test.js:22-24 (DO-NOT-RE-ADD header cites "passthrough identities" + "#1251 REAL law → rules-core.test.js" — post-trim owners are the behavioral lanes + rules-carryingCapacity.test.js); spellCastService.test.js:367-369 (cites aoeHealingSpecial :655/:674 — consolidated into the Overchannel hub-seam describe :1039); execution-early-resolutions.test.js:16-17 (cites execute.test.js:452-470 for corrupt-activeConditions ABORT bytes — now owned by featureTriggers.test.js:400 + spellCastService's slim fold-byte row); execution/helpers-spellBreaker.test.js:124 (comment says the canonical 2→3-at-lv3 arm is "delegated by spellCastService.test.js:235" — that row tests 0→1-at-lv3; the 2→3 arm lives in the sibling's own arms array); automation/handlers/class-wizard/overchannelHandler.test.js:13 (parenthetical "(spellCastService.test.js)" for the live overchannel increment is stale — live pins are damageCalculation.test.js:355 + aoeHealingSpecial.test.js:655); earlyReturns-generic.test.js header ~:16 (cites earlyReturns-modal per-arm ":702-:709" — stale, now :955-:977); modalSpells.massSuggestion-pay-at-confirm.test.js:7/:32-33 (claims hypnoticPattern producers run REAL at "#1471 arms" — now wrong: earlyReturns-modal MOCKS it, spellCastService.special.test.js owns the REAL bytes; also lists retired handleFear + stale :204/475 cites); modalSpells.powerWordSpread.test.js:15-17 (cross-cites earlyReturns-modal :202/:203/:406-408 — stale line numbers post-trim); spellPreparationService.uncovered.typeFiltering.test.js:276 + spellPreparationService.test.js:84 (cite "oracle :NNN" line numbers for the Aura toLowerCase quirk — stale before this batch, valid by gate number). (run2#2902-#2906, #2911, #2914)

## RUN4 batch #309 addendum (2026-12-12, boundary-check flake)
- 📌 ElementalAttunementModal.phase-flow.test.jsx — "processing line is exact for unresolvable Wisdom defaults its bonus" FAILED once under full-suite load (TestingLibraryElementError: "Waiting for save roll..." not found; DOM showed the processing phase rendered with an empty abjure-results-list — async phase-transition race) while passing 3/3 scoped re-runs (12/12 each). Untouched by batch #309 (all lanes were src/services/rules/** test files; zero source changes). Test-hygiene item for the file's next maintenance pass: make the phase-transition wait robust (findBy/waitFor with adequate timeout, or a deterministic resolution signal) so full-suite runs under load stop flaking. (batch #309 boundary check)

## RUN4 batch #310 flush (2026-12-12, lanes run2#2917-#2931) — FINAL BATCH per owner directive
- 📌 wardingBondService.js:130-131 — multi-buff shadow-block: `find` locks onto the first bond-shaped entry; a `warding_bond` entry lacking `sourceCharacter` aborts the whole apply, permanently shadow-blocking a valid bond behind it. Honest report-only pin kept in wardingBondService.edgeCases.test.js; a `find` predicate including `sourceCharacter` would skip malformed entries — owner-ruling territory. (run2#2920)
- 📌 wardingBondService.js:130 — unguarded `b.effect` deref: a null entry in `activeBuffs` throws TypeError synchronously with zero try/catch in the service, propagating across the sync-void `applyDamage.js` caller boundary (fail-fast with no partial state, but a plausible hardening target). The removed golden test pinned the crash as-is; the general sync-throw contract is owned by wardingBondService.errors.test.js:274. (run2#2921)
- 📌 rules.js:36 — dead re-export: `export { is2024, getRulesType, mergeAutomationSpecialActions } from './rules-helpers.js'` has zero named-import consumers (rules.js is default-import only: CharSpellSlots.jsx:4, rulesFactory.js:1; every consumer imports from rules-helpers.js directly). Matches the batch-#304 dead named re-export surface (:35-41). (run2#2924)
- 📌 rules-languages.js:58 vs :34 — misleading dead defense: `playerStats.class?.languages || []` (:58) and `class?.language_choices` (:20) imply missing-class tolerance, but `subclassLanguageBonus` derefs `playerStats.class.subclass` unguarded (:34; :32 in the 2024 arm) — a missing class always TypeErrors; the optional chains never get a chance to tolerate. Honestly pinned as golden. (run2#2924)
- 📌 wardingBond family header re-anchor (REMAINING): wardingBondService.test.js:17-19, .concentration:22-24, .log:21-22, .errors:11-12 still attribute "sign convention" rows to .edgeCases (removed in run2#2920); .damage:17-18 delegates "Overkill-clamp / exact-drop arithmetic rows" to the removed .edgeCases sign-convention it.each — re-anchor to .damage's own rows 1-2. (.log re-anchored run2#2825; .edgeCases/.test.js headers fixed in runs #2920/#2921.) Comment-only. (run2#2920-#2921)
- 📌 useSpellMetamagicGates.powerWordKillSlots.test.js:167-176 — "handlePowerWordKill ignores non-PWK spells" calls the handler directly with ONE unrelated name ('Fire Bolt'); strictly weaker duplicate of modalSpells.powerWordSpread's decline test (3 sibling names per gate incl. cross-gate rejection). Candidate for removal or conversion to a true hook-level assertion. (run2#2929)
- 📌 earlyReturns-noDamage.arm-reachability.census.test.js:626 — "generic heal … each rider exactly ONE call" is a strict count-only subset of cla389 T4 (same Cure Wounds path, same campaign/target); consolidation candidate, BUT it anchors the fix#355(c) stamp-chain audit suite's self-containedness — keeping both is defensible; the cla389 header documents the relationship. (run2#2928)
- 📌 RE-CONFIRMATIONS: wardingBondService.js:144-146 dead guard (4th cite — runs #2920/#2921) and :33/:153 dead param remain present; damageCalculation-cla120 re-confirmed the two pre-existing savePath 🔴s (negative-INT clamp vs fix#1468(a); unguarded EE selector vs fix#126 law) — both owned by the savePath lanes, unfixed per scope.
- 📌 BUG-LEDGER SELF-RE-ANCHOR (orchestrator bookkeeping): the batch-#306 entry above cited "damageCalculation-cla120.test.js T4 pins the signed fold" — test numbering went stale in run2#2927's 5→3 trim; the signed-fold pin is now the 3rd test, named "fix#1468(a): negative INT modifier folds SIGNED…". Re-pointed by name here. (run2#2927)

## RUN4 batch #311 flush (2026-12-12, lanes run2#2932-#2946)
- ⚠ spellValidation.js:79 — `extractRaceSpells` joins array-shaped descriptions for 5e only; the 2024 arm reads them raw. Disk-inert today (verified: zero 2024 races carry array trait/subrace descriptions) but inconsistent with the feat/background extractors which always join. Pinned via the STRUCT row. (run2#2946)
- 📌 spellPreparationService.js:571-577 — `resolveFreeCastPayment` computes `isFreeCastAuthorized` unconditionally even when `freeCastAuthorized` is falsy; every plain paid cast runs the full validator store-scan and discards the result (both the refutation log and the intersection require the flag true). Confirmed dead work on the most common path — perf-only, not correctness. (run2#2935)
- 📌 dataLoader.js:604 — comment cites `dataLoader.test.js:462-470`, a line range that no longer exists after run2#2932's trim. Comment-only. (run2#2932)
- 📌 musicTransport.js — the `DEFAULT_MUSIC` wiring has no dedicated test file (musicConfig.test.js covers the config module only; DEFAULT_VOLUME===0.6 is pinned there). Addition candidate for a future pass. (run2#2933)
- 📌 rules-playerStats-senses-speed.test.js:7 — stale comment "carryingCapacity DEFECT pin -> rules-core.test.js:95-114"; rules-core.test.js is only 95 lines and no longer holds that pin (capacity-law lane lives in rules-carryingCapacity.test.js since run2#2934). Comment-only. (run2#2934)
- 📌 hpModifier.heal-never-drains.test.js:101-110 ("damage lanes are untouched") — identical fixture+assertions to hpModifier.test.js's monster-lane "damage unclamped" row; removal candidate when that file comes up. :112-122 ("maxHp-0 STRUCT exemption") mirrors a hpModifier.test.js row but pins the floor's own exemption gate — borderline, keep. (run2#2936)
- 📌 hpModifier.js:46 — `currentHp !== ''` guard is behaviorally inert for every possible input (`Number('') > 0` is false either way); defensive redundancy only. (run2#2936)
- 📌 storage.js — the same `/api/campaigns/${encodeURIComponent(...)}/${encodeURIComponent(...)}` URL is built at 4 separate sites (get:129, set:171, set:192, sendScopedPatch:61); latent duplication, not a behavioral defect — wire-pin tests intentionally cover each lane. (run2#2937)
- 📌 EncounterModal.delete-close.test.jsx vs EncounterModal.delete-confirm-modal.test.jsx — overlapping leaf coverage: Cancel pair (delete-close:90 ≈ delete-confirm-modal:142) and confirm-success pair (delete-close:70 ≈ delete-confirm-modal:153), each asserted twice at the same boundary with slightly different extras. Consolidate when those files come up. (run2#2939)
- 📌 EncounterBuilder.rename-toast.test.jsx:5,15,17 — stale header pointers to EncounterBuilder.uncovered-handlers.test.jsx (deleted as vacuous in #2054); its claim that dispatch args/no-confirm are owned there is now false (ownership: rename-flow + useEncounterManagement.test.js:340). Comment-only. (run2#2942)
- 📌 attackRollDamageSteps-toppleMastery.test.js:21-24 — header still says "masteryDone terminal … t1-t3 own it end-to-end"; after run2#2943's trim the end-to-end runs are t1–t2 and wiring ownership sits wholly with the census lane. Comment-only. (run2#2943)
- 📌 attackRollPostDamage.js:792/:795 — comments cite stale line numbers "toppleMastery (:667)" / "cleaveMastery (:520)"; actual homes are :731 / :587. Comment rot only. (run2#2943)
- 📌 trackedResources.test.js:14-17 — header lane-map still lists `tranceOfOrder(never seeded, CLA-364)` as owned by Additional; stale after run2#2944 (Ownership.test.js (c) lane owns it). Comment-only. (run2#2944)
- 📌 featFinder.miss-log-dedupe.test.js — test 3 ("first-occurrence log content stays byte-familiar") largely subsumed by featFinder.test.js's full-4-arg-tuple miss-taxonomy assertion (consolidation candidate); test 4 ("dedupe is log-only") redundant within its own file (test 1 already asserts toBeNull() on all three repeat misses). (run2#2941)
- 📌 nameUtils.test.js — `expect(stripParenthetical.length).toBe(1)` arity pin is the same low-value implementation-detail pin class removed from featFinder.test.js in run2#2941; removal candidate when that file comes up. (run2#2941)

## RUN4 batch #312 flush (2026-12-12, lanes run2#2947-#2961)
- 📌 featFinder.test.js:14/38/61 — comments claim "BOTH tables contain ZERO parenthetical-name rows" / "no disk feats row contains parentheses", but the census only scans TOP-LEVEL rows; `public/data/2024/feats.json:3259` does contain a nested paren name ('1d8 Damage (No Weapons)'). Test assertions stay true (top-level) but the comments are misleading — scope them to "top-level rows" when the file is next processed. (run2#2947)
- 📌 useCharacterManagement.test.js ~:500-504 — the `beforeEach` comment points cancel protection at "CharSummary-Display.test.jsx:157, CharSummary-DeleteConfirm.test.jsx"; the DeleteConfirm pointer is now stale (that lane no longer owns cancel after run2#2948's trim — Display's parameterized cancel test + the hook's own confirm-blindness pin own it). Drop the stale pointer when queued. (run2#2948)
- 📌 CharSummary vi.mock mount block — the ~30-line `vi.mock` mount block is duplicated verbatim across ~29 CharSummary test files (incl. kit-classes, VisitorButtonFace). A shared mock module would dedupe it, but `CharSummary.test-mocks.test.jsx` has a hard no-`vi.mock` constraint, so it would need a new separate file — larger refactor, owner's discretion. (run2#2948)
- 📌 incrementFreeCastResource.test.js:26-29 (the non-uncovered sibling) — dedup map lists "featureLevel-null spell match" as owned by the uncovered file, but that positive face is actually pinned by the sibling itself (fey `Summon Fey` 0→1) and the uncovered file has always delegated it. Stale map entry — correct that line when the sibling is processed. (run2#2952)
- 📌 spellPreparationService.js:663 — the `'next'` vs `'fallthrough'` outcomes of `adjustSharedUsesCounter` are observably identical for all reachable pooled-entry shapes (fallthrough requires a spell mismatch, and the post-shared-branch `entrySpells` check at :701 misses identically); the ternary could collapse to a single return. No behavioral impact — incrementFreeCastResource.test.js pins both paths anyway. Cosmetic. (run2#2952)
- 📌 durationLadder.js — no dedicated test file; the `sweepClassForRounds` boundary table + `sweepClassEarlyEndCopy` coverage lives in expirationQueue.test.js (sole coverage). Optional later tidy: move the ladder boundary table to a future `durationLadder.test.js` when one is created. (run2#2957)
- 📌 featFreeCastBaseLevel.test.js — natural long-term home for a pooled-branch CLA-312 twin if the family prefers consolidation; the CLA-312 pooled name-arm escalation currently lives in isFreeCastAuthorized's L1 lane (run2#2953), which owns uses_expression mechanics. Ownership note only. (run2#2953)

## RUN4 batch #313 flush (2026-12-12, lanes run2#2962-#2976)
- 📌 Quests.test.jsx:11 — header comment says "markdown row preview + 100-char truncation → Quests.preview-markdown.test.jsx", but truncation is owned by Quests.row-preview-toggle.test.jsx and preview-markdown now owns markdown rendering only. Update the pointer when queued. (run2#2962)
- 📌 EncounterBuilder.toolbar-labels.test.jsx:124-132 — the incidental "empty-gate leg unregressed" test duplicates EncounterBuilder.empty-save-gate.test.jsx coverage; update-save-confirm.test.jsx:9 explicitly assigns empty-draft-gate ownership to empty-save-gate. Safe to drop when toolbar-labels is next maintained. (run2#2963)
- 📌 Stale header pointers to EncounterModal.delete-close for delete close-on-success ownership: EncounterModal.delete-confirm-modal.test.jsx:16, EncounterModal.delete-confirmation.test.jsx:20, EncounterModal.test.jsx:22 — delete-confirm-modal.test.jsx:153 is the SOLE owner of that behavior (do not trim its overlay-unmount assertion); re-point the three comments when queued. (run2#2966)
- 📌 EncounterModal.jsx:131-136 (+ :339-340, :242) — the `mode==='rename'` + `renameTargetProp` arm has ZERO production callers; no-legacy-policy cleanup candidate per EncounterModal.test.jsx:33-36 (source + its name-gate/error-clears coverage). Owner-ruling territory. (run2#2966, re-posted run2#2967)
- 📌 Quests.test.jsx:356-374 — its delete close-on-success assertions overlap Quests.delete-close.test.jsx test 1 (the file's own header delegates close-on-success there); the unique face is the in-flight 'Deleting…' disabled state — trim the rest when queued. (run2#2969)
- 📌 Quests.save-error-single-log.test.jsx — once the delete-lane double-log (item above) is fixed, consider extending its census rig to the DELETE leg (it currently covers SAVE only). (run2#2969)
- 📌 massHealHandler.test.js — does not mock/assert the postCastHealService rider seam; the "Mass Heal handler owns no heal rider" invariant is currently provable only via the arm-reachability census file's byte-scan (the handler never executes in any hub-level lane). A direct-lane rider-seam assertion there is worth a future pass. (run2#2970)
- 📌 triggerSpells.removeCurse.test.js:113 & :141 — same redundant `Object.keys(result)` assertions that were trimmed in the tasha twin (run2#2971); optional micro-trim for consistency. (run2#2971)
- 📌 PartyInventory.chip-delta-lane.test.jsx #2 ("merges a mixed-sign burst into ONE net signed delta") — subsumed by PartyInventory.currency-debounce.test.jsx's multi-coin mixed-sign test (gp-only vs gp+sp); removal candidate if further trimming is desired. NOTE: run2#2973's other recommendation (consolidate rapid-currency #1+#2) was FULFILLED in-batch by run2#2975 — do not re-file. (run2#2973)
- 📌 normalizeEquipmentName paren-guard (PartyInventory.jsx:119) — provably unobservable on current disk data: normalization is symmetric (query and catalog sides run the same function) and a guard-off simulation yields identical matches and zero collisions. The Agate comma-in-parens test cannot fail on guard removal alone; kept as a canary against asymmetric-normalization refactors. Observation only. (run2#2974)
- 📌 PartyInventory.jsx:1030 — the currency-lane finally-refill is unreachable from the UI (chips are `disabled={saving || modalOpen}` at :1385 while a flush is in flight), but it is a deliberate defensive queue idiom mirroring the reachable items-lane refill. No action suggested. (run2#2975)
- 📌 App.jsx isLocalhost threading — no test pins App.jsx actually threading `isLocalhost` into CampaignSelection (all App tests mock the component); the component-side law is pinned in CampaignSelection.localhost-gating.test.jsx, the wiring is not. Coverage-gap observation. (run2#2976)

## RUN4 batch #314 flush (2026-12-12, lanes run2#2977-#2991)
- ⚠ StepsOfTheFeyTauntModal.jsx:218-226 — `handleSkip` (the no-targets skip from the taunting/dreadful chooser) sets result prose claiming "Cast Misty Step without expending a spell slot (N remaining)" but performs NO `decrementCount`, NO log entry, and NO teleport-seam call — unlike every other terminal lane (cf. the CLA-037 "every resolution logs" comment at :229). Its behavior is pinned as expected in sibling files (dreadfulStep/integration tests), so it may be intentional decline semantics rather than a defect — owner-ruling territory. (run2#2988)
- 📌 MALFORMED-MARKER FAMILY (2 files): targetAcComputation.cover-no-stack.test.js:1 and ItemDetailsDock.art.test.jsx:1 both carry doubled-date markers ('// @maintained-by-ai 2026-11-21: 2026-11-21' / '2026-11-22: 2026-11-22') — normalize to a single date when each file is next processed. Related hygiene: map/DeleteFromMapModal.jsx:1 (a SOURCE file) carries a DATELESS `// @maintained-by-ai` marker — outside the test queue, flagged for hygiene. (run2#2986, run2#2987, run2#2991)
- 📌 MapContextSync.null-stamp.test.jsx:17-18 — header comment says "MapContextSync.read-only.test.jsx (2 tests)"; the count is now stale (1 test after run2#2979). Comment-only. (run2#2979)
- 📌 LogHpHealing.test.jsx:31 — stale comment claims "formatTimestamp bytes → log-utils.test.js"; formatTimestamp is NOT tested there (pattern-level coverage lives in the component suites; exact locale-byte pins were judged brittle in run2#2985). Fix when that file is next touched. (run2#2985)
- 📌 log-utils.js:66 — latent (production-unreachable): `getEntrySearchText(null)` would throw on `entry.type`, while the `getEntryText` it calls explicitly guards nullish input (:343). Log rows are always objects in production. Observation only. (run2#2985)
- 📌 rules/combat/coverService.test.js:6 — header comment calls the creature lane "intervening-CREATURE −2 lane"; stale sign, should read +2 (comment-only; the +2 law is pinned with literals elsewhere). (run2#2986)
- 📌 DEPENDENCY NOTE: usePlayerDragging.speed-resolution.test.js's "a 40 ft drop lands RAW: no snap, no denied row, exactly 40 ft billed" row is now the SOLE owner of the exact-fit-no-snap pin (the movement-budget duplicate was removed in its favor, run2#2984) — that row must survive a future maintenance pass on that file. (run2#2984)

## RUN4 batch #315 flush (2026-12-12, lanes run2#2992-#3006)
- ⚠ useSyncedState.js:34-37 + useTravelManagement.js:781 — function-valued defaults leak into state on the listener path: `useState(lazyDailyBudget)` unwraps via React's lazy initializer (synced value is a number at mount — probe-verified), but `currentValueRef` keeps the RAW FUNCTION, so if the store key is later removed (e.g. admin change-data clear), `checkForUpdates` does `setValue(defaultValue)` → `dailyBudget` becomes a function → `newAccrued > dailyBudget` at :781 is a NaN comparison (always false → budget rejects silently stop firing; the flag effect at :469 also goes dormant). `buildPublishSnapshot`/`forcedMarch` defensively resolve function budgets (:100, :891) but the reject comparison does not. Exotic trigger, real inconsistency. Report-only. (run2#2996)
- 📌 DEAD-MOCK-KEY FAMILY: ~18 sibling files in `src/hooks/management/` carry a dead `generateRandomEvent` key in their `randomEventService` mock factory (arm-budget, session-phase, extreme-weather-copy, quiet-arming, quiet-cancel, combat-event-prose, traveling-phase, useTravelChallengeLanes, first-roll-budget, cross-client-advance, quiet-adopt-reconcile, null-echo, navigation-restore, weather-budget-init, day-exhausted-init, map-writeback, trip-owner, travel-route, forced-march-day-budget) — nothing under `src/` imports it anymore. The main `useTravelManagement.test.js` is already clean, and session-phase (run2#2982) + forced-march-budget (run2#2994) stripped it in recent batches — RE-VERIFY the list at sweep time. Safe to strip per file in a future sweep (verify each file's module graph first). (run2#2994)
- 📌 PARTY-POSITION FIXTURE-SHAPE FAMILY: ~15 sibling files in `src/hooks/management/` also seed `partyPosition: {q: 0, r: 0}`, contradicting the hook contract (the source reads `.col/.row` per the only caller, HexMap.jsx:466 — fixed in day-exhausted-init by run2#2995). No behavioral impact today (their accrued states never trigger the mount scan, or `dayExhausted` starts true), but the shape is wrong — low-priority queue pass. (run2#2995)
- 📌 LogToolbar.test.jsx:6 — stale header comment claims the "Post as:" author label is "owned by LogFilters.test.jsx"; LogToolbar now tests it itself (LogFilters no longer touches it after run2#2992). Comment-only. (run2#2992)
- 📌 encounterStagingService.activate-lane.test.js:79 — "activation never fires before the document write lands" is subsumed by its own line-57 ordering assertion `calls == ['create','put','activate']`; removal candidate for that file's future pass. (run2#2998)

## RUN4 batch #316 flush (2026-12-12, lanes run2#3007-#3021)
- ⚠ Factions.jsx:252-254 + useEntityManagement.js:73-75 — a non-conflict save failure is red-logged TWICE for one error: the hook funnel logs `Failed to save factions:` and the component catch logs `Failed to save faction:` (singular). Violates the hook's own stated doctrine ("one redacted line per choke point, not one per layer", useEntityManagement.js:70-72), and the component's comment ("only genuine failures get a red console line here") assumes it is the sole logger. Both lines are currently PINNED BY TESTS (Factions.save-transport-error.test.jsx:72 and Factions.conflict-reload.test.jsx) — the duplication is test-locked, so any fix must update both pins in the same change. Report-only. (run2#3017)
- ⚠ SessionListItem.jsx:25-27 — `handleKeyDown` fires `onEdit` on Space WITHOUT `e.preventDefault()`, so Space on a focused row both scrolls the page and opens the editor (minor a11y defect for a `role="button"` element). Report-only. (run2#3018)
- 📌 SessionListItem coverage gap (optional follow-up, out of audit scope): untested behavior — keyboard Enter/Space activation, 120-char summary truncation, Played/Planned/Active status badges, link/contingency counts, checklist progress label. Queue a separate pass if the owner wants full-component coverage. (run2#3018)
- 📌 Settlements.conflict-reload.test.jsx:9-11 — stale comment claims "the settlements route publishes no `settlements-list-*` SSE broadcast"; FALSE per server/routes/settlements.js:26-27 + settlements-broadcast.test.js. The file's own scope conclusion still holds (its 409 lane is triggered by rejected saves, not the existing SSE skip lane), but the stated rationale should be corrected. (run2#3020)
- 📌 SSE-sync cross-lane consistency: Notes.sse-sync.test.jsx and NPCs.sse-sync.test.jsx still carry the standalone subscribe/unmount test whose unmount leg is redundant with common/subscriber.test.jsx — the Settlements fold (run2#3020: unmount leg pinned against the real client; campaign-wiring assertion folded into the adoption test) could be applied there for consistency. (run2#3020)
- 📌 Notes.close-discard-confirm.test.jsx:225 ("delete rides the shared DeleteConfirmModal") overlaps Notes.test.jsx:349-379 delete-wiring block — its only unique angle is delete-tier-over-a-dirty-draft + Cancel-keeps-draft. Consolidation review candidate, not a clear duplicate. (run2#3012)
- 📌 Notes.save-error-single-log.test.jsx:132 — asserts the reload button via class selector `.notes-error-reload-btn` where a role query would do; minor brittleness, no behavior loss from swapping. (run2#3012)
- 📌 Quests.reload-discard-confirm.test.jsx:147-165 — "clean editor: Reload list stays one click" executes a near-identical recovery ladder to Quests.conflict-reload.test.jsx test 1 (focuses differ: toll-absence vs verbatim-copy/recovery contract; the split is documented in both headers). If further trimming is ever desired, the ladder assertions there could slim to the toll-only facts. Optional. (run2#3016)

## RUN4 batch #317 flush (2026-12-12, lanes run2#3022-#3036)
- 📌 EncounterModal.rename-flow.test.jsx:16-17 — stale "do NOT re-pin" pointer: the header says the ×-cancel and empty-name legs are owned by EncounterBuilder.rename-toast.test.jsx, but after run2#3034's trim those legs are owned by rename-cancel-reset / name-gate (rename-toast now owns only the success-toast copy + the failure→zero-builder-toast exclusivity contract). Update the pointer when that file is next touched. (run2#3034)
- 📌 createCreatureHandlers.gm-hp-death-floor.test.js:178 — "monster negative clamps to 0, logs the dead row…" partially overlaps the full-shape dead-row log test in createCreatureHandlers.hp-clamp.test.js (same execution path, weaker toMatchObject). Narrow it to its unique assertion (sendDeathSavePrompt not called for monsters) and drop the clamp/log assertions when that file is next processed. (run2#3033)

## RUN4 batch #318 flush (2026-12-12, lanes run2#3037-#3051)
- 📌 encounterToInitiative.js:301 vs :565 — `loadEncounterToInitiative` fires `storage.set('activeCreatureName', …)` UN-AWAITED at :301 while the join lane AWAITS it at :565 — harmless under the resolve-with-status contract, but an inconsistency a future pass could unify. (run2#3046)
- 📌 Revival-contract split (optional consolidation): createCreatureHandlers.test.jsx:210 ("player revived from 0 resets all death-save state" — counter resets) and createCreatureHandlers.gm-hp-death-floor.test.js's revival test (prompt-clear + healing row + no re-prompt) split the revival contract — complementary, not redundant; optional consolidation candidate if that file is ever re-maintained. (run2#3051)
- 📌 Cross-lane ConfirmModal note: CampaignAdmin.rollback-modal.test.jsx's "Cancel dismisses the modal without POSTing" and CampaignAdmin.snapshot-restore.test.jsx's dismiss test both exercise the identical shared ConfirmModal on different lanes — dedup possible but low-value; rollback-upload.test.jsx's delegation comments reference both files. Recommend keeping as-is. (run2#3037)

## RUN4 batch #319 flush (2026-12-12, lanes run2#3052-#3066)
- ⚠ CampaignBuilder.jsx:353-365 — load-failure DEAD END: when `loadDrafts` rejects, the early-return panel shows the alert plus misleading "No AI drafts to review." copy, and the Refresh button is gated `!busy && !error` — the GM has NO in-panel retry path after a failed load. Report-only. (run2#3059)
- 📌 ConditionEffectBadges.target-effect-removal.test.jsx:12-13 — stale header comment: isLocalhost remove-gating "is owned by auras.test.jsx AND generic-registry-badge.test.jsx"; after run2#3052's trim (the gating test was removed as redundant with auras) it is auras-only. Reword when that file is next processed. (run2#3052)
- 📌 Indoor twin symmetry: src/components/map/hooks/useMapLoader.rejected-load.test.js still has the pre-consolidation shape (separate falsy-resolve-silent and successful-load-silent tests, plus a success-load zero-write leg) — the same two-way consolidation as the outdoor lane (run2#3057) applies for symmetry; check its success-load zero-write leg against the indoor api/zero-write census file before keeping. (run2#3057)
- 📌 DATELESS-MARKER family (grows): src/services/maps/mapLoadNotice.js:1 carries a dateless `// @maintained-by-ai` marker (alongside the earlier map/DeleteFromMapModal.jsx:1 cite from batch #314) — date-gated queue-bait; normalize when those files are next processed. (run2#3057)
- 📌 MapsManager.rename-cancel-error.test.jsx:193-216 ("existing gates preserved: kebab-junk commit errors, same-name commit cancels silently") — its kebab-junk half duplicates rename-refusal-keeps-open.test.jsx:119-135 and its same-name silent-close half duplicates :176-199; candidate for removal or reduction to the cancel-lane-specific legs only, when that file is next processed. (run2#3063)
- 📌 AiDesignerSection.aria-labels.test.jsx:80-91 — "accessible-name queries still drive plan edits (no behavioral change)" is now a THIRD copy of the debounced plan-edit-persist path; pending-plan-freshness.test.jsx:48-60 pins the same execution path more strictly (with the savedAt echo) — removal candidate. Related: rejected-plan-preservation.test.jsx:182-187 is a weak subset of the main file's rehydration test but UNIQUELY pins that the module-scoped preservation Map stays inert without a conflict — defensible as-is. (run2#3061)

## RUN4 batch #320 flush (2026-12-12, lanes run2#3067-#3081)
- ⚠ CampaignBuilder.jsx:187 — the `draftActionErrorMessage` 404 remap wraps the entity name in STRAIGHT quotes (`Draft "${rowDisplayName(row)}" was approved or removed…`), contradicting the 2026-12-02 quote-convention law (curly around entity names across the draft-refusal copy family; straight only for machine-facing field keys, per commit 2b555efc4 and the kept pin in CampaignBuilder.approve-all-batch-errors.test.jsx). The race-loser-copy tests only `toContain(name)`, so the drift is UNCAUGHT. Report-only. (run2#3077)
- ⚠ HexMap3D.jsx:44-47 — the init `catch` logs and sets the error state but NEVER DISPOSES the constructed scene: if `init()` throws AFTER the WebGLRenderer is created (hex3dScene.js:521), that renderer leaks. Minor/theoretical: the common no-WebGL failure throws in the renderer constructor itself (nothing allocated), and `dispose()` is idempotent (hex3dScene.js:1592). Report-only. (run2#3081)
- 📌 PlacedItems.token-stacking.test.jsx:8-9 — header comment claims the single-token rect face is "also pinned by PlacedItems.hit-area-classes.test.jsx"; that cross-reference is now STALE (hit-area-classes delegates the token lane instead, run2#3076); the actual pin lives in token-stacking at line 46 — no coverage loss, update the comment in a future pass. (run2#3076)
- 📌 CampaignBuilder.approve-all-cross-kind-batch.test.jsx header — says "Mirrors CampaignBuilder.approve-all-batch-errors.test.jsx render/mock setup"; now slightly stale (batch-errors' sseClient mock is a plain no-op, no captured handler, after run2#3077). Comment-only follow-up. (run2#3077)
- 📌 hex3dScene.js:68 — comment says "0.5 for its 6-neighbours" while the code law is 0.55; comment drift only (hex3dScene.test.js correctly pins 0.55). (run2#3075)

## RUN4 batch #322 flush (2026-12-12, lanes run2#3097-#3111)
- ⚠ createCreatureHandlers.js:557 — the `!targetName.startsWith('overlay-')` exclusion in `isFriendlyFireTarget` is a DEFENSIVE DEAD BRANCH under sane data: ally lists hold creature names only and no authoring UI can produce an `overlay-*` string, so the guard is decisive only against attacker-stored junk. It mirrors the live overlay exclusion at :180 (which IS reachable for real overlay arms). Informational; report-only. (run2#3110)
- 📌 AiWorldConsole.ledger-incomplete.test.jsx:118 — "incomplete pill reuses the pending pill chrome" asserts className contains `ai-world-pending`; structural/brittle — removal-or-rewrite candidate when that file is next processed. (run2#3099)
- 📌 CampaignAdmin.regenerate.test.jsx:214 — its aria-label assertion is a regex prefix (`/Open Campaign Admin to re-roll the adventure/`); consider pinning the full exact accessible name incl. the settlement suffix (`…(keeps Thornhollow)`) since that exact-string pin was removed from FirstSessionChecklist.test.jsx. (run2#3103)
- 📌 EncounterModal.kit-chrome.test.jsx:93-103 — its backdrop-close half is subsumed by escape-backdrop-close's stronger it.each; its in-panel-inert half is now the SOLE owner of that behavior — keep, optionally strengthen the inert half with an overlay-survives assertion. Do not delete. (run2#3109)
- 📌 EncounterModal.delete-confirm-modal.test.jsx:168-175 — "Escape with NO dialog open still closes the whole Load overlay" is a near-duplicate of escape-backdrop-close's Escape case but weaker (no zero-dispatch assertions); defensible as a dialog-precedence regression guard — trim to precedence-specific assertions or leave. (run2#3109)
- 📌 createCreatureHandlers.target-ownership.test.js:209 — "friendly-fire lane stays EXACTLY ONE audit row" is now strictly subsumed by friendly-fire's strengthened accept-lane test (total-addEntry-1 + full byte contract) — removal candidate when that file is next processed. (run2#3110)
- 📌 The zero-roster confirmClear test (now in createCreatureHandlers.friendly-fire.test.js) is topically out of place in a friendly-fire file — relocation candidate into createCreatureHandlers.test.jsx's handleClear/confirmClear describe (requires editing two files; deferred). (run2#3110)
- 📌 Initiative mock-block duplication: the ~95-line mock block is copy-pasted across ~5 Initiative sibling test files (the allyEditor/tv/zero-creature-mount family) — a shared test-helper would DRY it up; refactor beyond maintenance-pass scope. (run2#3107)
- 📌 Coverage-gap observation: the real CreatureCard AlliesButton GM-gate render has no direct test — Initiative.allyEditor.test.jsx's mock is its only coverage; closing the gap belongs in a CreatureCard test file. (run2#3105)
- 📌 FirstSessionChecklist.jsx:68 hardening observation: the `typeof updated === 'object'` guard would admit an ARRAY seed, which would then blank the panel via `seed?.entities` — unreachable in practice (the publishing route only ever emits object documents). (run2#3111)
- 📌 seededCampaign.js:348-352 — odd indentation (cosmetic, not a defect). (run2#3102)
- 📌 useSpellOverlay parseOverlayEvent comment nuance: the comment claims the lanes' `.length` gate owns non-array payloads, but a non-empty string `overlays` would reach `.filter` and throw — unreachable in practice because the server 400s non-array payloads before broadcast (spell-overlay.js:185); comment-only. (run2#3104)
- 📌 MusicPlayer.jsx:739/:741 — duplicated banner comment "--- Campaign-specific categories (improve 2026-11-07) ---" (CARRIED from the stopped batch #321 lane-1 note; report-only cosmetic). (run2#3082)

## RUN4 batch #323 flush (2026-12-12, lanes run2#3112-#3126)
- 📌 FriendlyFireConfirmModal.jsx:1 — the SOURCE file carries a dateless `// @maintained-by-ai` marker (housekeeping; normalize when that file is next processed — outside test-file edit scope). (run2#3126)
- 📌 maps-manager style-bleed guard (no `maps-manager-*` class in the confirm subtree) now exists NOWHERE — it was only pinned in FriendlyFireConfirmModal.test.jsx, at the wrong level (consumer testing a dependency's DOM). Recommend re-adding it to common/DeleteConfirmModal.test.jsx, where the class family lives. (run2#3126)
- 📌 SavePromptModal.duplicate-mount.test.jsx:214-227 — "a cleared-key (null) echo still evicts the queued prompt" is strictly subsumed by dismiss-hygiene's queue-precision null-echo test (same no-clear/no-send assertions + sibling-survival); candidate for removal — caveat: it also serves as a regression pin inside that file's identity-dedupe lane, so may be kept. (run2#3119)
- 📌 campaignKeys look-alike-negative family: the look-alike negative `it` blocks in campaignKeys.pendingOas.test.js, campaignKeys.copilot-sound.test.js, and campaignKeys.travel-events.test.js are near-identical in execution path to campaignKeys.last-attack.test.js's (the strongest — it adds the case-variant `LastAttack`). Keep last-attack's and drop the other three; low marginal value either way. (run2#3112)
- 📌 App.* mock/helper duplication: the ~150-line mock/helper block is mirrored across ~25 `App.*.test.*` files — a shared App-render fixture would be a maintainability win (out of maintenance-pass scope). (run2#3118)

## RUN4 batch #324 flush (2026-12-12→13 day boundary, lanes run2#3127-#3141)
- ⚠ ClairvoyantCombatantModal.jsx:276,278,280 — result-body copy hardcodes "Clairvoyant Combatant" while the header (:287) and the `ability_use` log description (:123) use the customizable `featureName`/`action.name`; a renamed action (e.g. "Spectral Sight") logs the custom name but the result modal still reads the hardcoded one. Low-confidence copy inconsistency, PINNED AS INTENDED by .result.test.jsx's screenCopy (which hardcodes the same string even for the custom-name case) — product-review flag, not a test gap. Report-only. (run2#3129)
- 📌 ClairvoyantCombatantModal.jsx:221-222 — the `save-result`/`save-dismissed` window listeners are added in `handleConfirm` with no unmount cleanup effect; a modal torn down before resolution leaks the listener closures. Known/family-flagged (already noted in sibling headers) and mitigated by the unique-promptId guard. Report-only. (run2#3129)
- 📌 SavePromptModal.jsx:917 — the `if (current.result)` branch inside `handleDismiss` appears UNREACHABLE from the UI (the Dismiss button only renders when `!hasResult` (:775-782) and `handleDone` covers the rolled path) — may be a deliberate defensive guard. Report-only. (run2#3130)
- 📌 ElementalAttunementModal.jsx:548 — the effect deps list both `pendingPrompts.length` and `pendingPrompts` (redundant but harmless). Related: `queuePlayerSavePrompt`'s `return null` tail is unreachable for the four authored elements — defensive, not dead code worth flagging. (run2#3132)
- 📌 DivineSparkModal pre-existing defects RE-CONFIRMED in code (already documented at DivineSparkModal.test.jsx:189-207, remain owner-deferred — do not re-file as new): unmount listener leak :277,:292; unguarded awaits in `handleHarm`; dead `damageTypes.length > 1 && !damageType` guard :184; `'1d20+undefined'` formula :254. (run2#3135)
- 📌 attackRiderHandler `handleRiderSave`'s strict `success === true` / `=== false` guards make the "neither" path unreachable-but-defensive; for every reachable shape the branches behave identically to a truthy check — no production gap. (run2#3137)

## RUN4 batch #325 flush (2026-12-13, lanes run2#3142-#3156)
- 📌 ClearCombatConfirmModal.jsx:7-9 — stale header comment claims "backdrop clicks and Escape do NOT dismiss — the user must choose an explicit button," CONTRADICTING the actual shared-component behavior since 2026-11-13 (DeleteConfirmModal.jsx:8-9, 71-74, 104-110: Escape and pure backdrop clicks route to `onCancel`, closing the prompt). Comment-only defect; behavior correctly pinned in DeleteConfirmModal.test.jsx. (run2#3155)
- 📌 ClearCombatConfirmModal.jsx:1 — source file carries a dateless `// @maintained-by-ai` marker (joins the DATELESS-MARKER family: mapLoadNotice.js:1, DeleteFromMapModal.jsx:1, FriendlyFireConfirmModal.jsx:1); normalize when those files are next processed. (run2#3155)
- 📌 CreatureCard.initiativeVisitorFace.test.jsx:170-175 — "localhost away row keeps the disabled input face with the rejoin hint" duplicates CreatureCard.away.test.jsx's away-face test AND contradicts that file's own header (line 14: "NOT owned here: away disabled-input faces + rejoin tooltip → CreatureCard.away.test.jsx"). Recommend deleting those 6 lines when that file is next processed; keep line 177 (visitor-away exception — legitimately the visitor-predicate's own lane). (run2#3148)
- 📌 attackRiderHandler.save-success-eviction.test.js:14-15 — header comment delegates "repeatSave descriptors and the Poison-success eviction" to repeat-save-descriptor.test.js; the Poison-success eviction no longer lives there (owned by save-success-eviction itself after run2#3145). Comment update needed. (run2#3145)
- 📌 useTvPresentation.js:16,22 — duplicates TV_PREF_KEY and re-implements the raw localStorage read instead of calling the store's `getTvPref()` — maintainability smell, not a behavior defect (both paths agree on '1'-semantics). (run2#3147)
- 📌 MusicPlayer.local-stop-unmount.test.jsx evict-chain test — OPTIONAL one-line addition: `expect(screen.queryByTitle('Play Crypt ambience')).toBeNull()` would preserve the sidebar-chip-removal evidence lost when custom-categories' PATCH test was removed as redundant (store-level removal already asserted there). Cosmetic. (run2#3142)

## RUN4 batch #326 flush (2026-12-13, lanes run2#3157-#3171)
- 📌 savePrompt.js:114 — the middle operand `detail.attackerName` in `pd.attackerName || detail.attackerName || targetName` is effectively DEAD: SavePromptModal.buildResultDispatchDetail (:305-322) never includes `attackerName`, and the only other `save-result` producer (App.jsx:107-117 redispatchSaveResult) spreads a pending row built from the same config (`attackerName: config.attackerName || null`), so `detail.attackerName` can never differ from `pd.attackerName`. Harmless defensive redundancy. Report-only. (run2#3157)
- 📌 CreatureCard.conditions.test.jsx:118 — its prop-level "player clicks DC badge → exactly one save with (name, condition)" dispatch assertion is now the weaker duplicate of CreatureCard.noDcBadgeClick.test.jsx's real-chokepoint control (that file's header already delegates the stronger version here). BUT the same test uniquely covers the malformed-conditions guard (null/'invalid' entries skipped) — TRIM OF THE ROLL-DISPATCH LEG, not deletion, when that file is next processed. (run2#3163)
- 📌 NOTE (batch character — no new items): #326 was a dedupe/trim-heavy batch (the Initiative second-turn family, board-order pair, speed-resolution/shapes, canTakeAction seam matrix, MonsterCardModal OA pair, turn-economy-speed) with only ONE genuinely NEW coverage gap found and closed (run2#3170: paralyzed-attacker spent-chip branch at MonsterCardBody.jsx:362) and several VACUOUS/unobservable assertions fixed (run2#3164's setRuntimeValue-never that could not fail; run2#3167's behaviorally-unobservable non-ST branch; run2#3160's idempotency test that passed with no sorting; run2#3158's away-flag-dropping mirror gap). The remaining findings were stale cross-file pointers already filed in earlier flushes.

## RUN4 batch #327 flush (2026-12-13, lanes run2#3172-#3186)
- 📌 TravelPanel.jsx:202 — a redundant ternary `mods.length ? … : ''` with an UNREACHABLE empty branch (line 199 already returns early when `mods.length === 0`); harmless dead expression. Report-only. (run2#3185)
- 📌 LogEnforcementDenied.test.jsx:73-78 — the same LOW VALUE `<script>` XSS test removed from LogWriteRejected (that component also renders plain text, no sink; React's framework escaping is not component behavior); safe to remove by the same reasoning when that file is next processed. (run2#3178)
- 📌 LogEnforcementDenied.test.jsx:80-86 — the test named "filtering on Enforcement Denied shows only these rows" NEVER CALLS `fireEvent.change`; it only asserts both rows render unfiltered — a MISLABELED NO-OP FILTER TEST. Either make it actually filter (then it duplicates LogWriteRejected's separation test's enforcement leg) or fold it away. (run2#3178)
- 📌 TravelToast.jsx:1 — SOURCE file carries a dateless `// @maintained-by-ai` marker (joins the DATELESS-MARKER family: mapLoadNotice.js:1, DeleteFromMapModal.jsx:1, FriendlyFireConfirmModal.jsx:1, ClearCombatConfirmModal.jsx:1); source files don't enter the test queue — normalize when that file is next processed. (run2#3182)

## RUN4 batch #328 flush (2026-12-13, lanes run2#3187-#3201)
- 📌 map3dScene.js:861-866 — the comment claims "Art parity law with 2D PlacedItems.jsx" for `npcImages > item.imageUrl`, but 2D (PlacedItems.jsx:292-293) reads a DIFFERENT field (`item.imagePath`, GM uploads) with the OPPOSITE precedence (imagePath wins over npcImages); `item.imageUrl` appears nowhere in 2D. Comment-accuracy defect only (the 3D lane is intentional per docs/test-setup-playbook.md "Creature art"). Related observation (not a bug): `item.imageUrl` on map items has NO in-app writer — reachable only via hand-authored/external map JSON; documented + intentional. (run2#3194)
- 📌 Initiative.modal-target-arm.test.jsx:248 — "REGRESSION: the released visitor still loses the overlay (hoisted controller computation gates identically)" is a STRICT SUBSET of Initiative.statblock-release-gate.test.jsx's REGRESSION test (same open → released-board adoption → modal-unmount path, minus the tracker-survival assertion); recommend deleting it so the release-gate regression lives in exactly one place. (run2#3190)
- 📌 AttackResultPopup.footer-button-names.test.jsx — its "Cancel attack pressed via the exact-name locator still routes the honest cancel" test now duplicates the full cancel-log contract (fields + zero dispatch + close) that AttackResultPopup.staged-cancel.test.jsx owns; trim to its unique purpose (exact-name locator resolution) in a later pass. (run2#3195)
- 📌 MusicPlayer.toast.test.jsx — uses the weaker pattern Sidebar.rules-popup just outgrew: CSS-class probes (`.music-toast`) + real-time `waitFor` auto-hide waits (lines 66, 149-156); worth a fake-timers + role-based pass in its own turn. (run2#3199)
- 📌 AttackResultPopup popup.jsx:1 + several siblings carry dateless `// @maintained-by-ai` markers (SOURCE files — outside the test queue; joins the dateless-marker family: mapLoadNotice.js:1, DeleteFromMapModal.jsx:1, FriendlyFireConfirmModal.jsx:1, ClearCombatConfirmModal.jsx:1, TravelToast.jsx:1); normalize when those files are next processed. (run2#3195)
- 📌 subscriber.test.jsx:2 — carries a legacy `// @improved-by-ai` marker alongside the dated `@maintained-by-ai` on line 1; the file is date-gated out of the queue, so the legacy marker will persist until the file's contents change — strip/refresh on its own turn. (run2#3192)
- 📌 CampaignSelection.jsx:361 observation — `handleCreateSeededCampaign`'s empty-name guard has no test anywhere (the seeded modal always prefills a name; the standard lane's identical guard is pinned by the sibling); deliberately not added per the minimum-count goal. (run2#3193)
- 📌 App.enter-retry.test.jsx:281-282 — asserts the campaign busy face by `.loading-overlay` + text but not role/aria-busy; App.loading-overlay.test.jsx's static scan already pins those attributes — adding them there would be mild redundancy; skip unless that file is touched for other reasons. (run2#3198)

## RUN4 batch #329 flush (2026-12-13, lanes run2#3202-#3216)
- ⚠ HandOfHealingModal.jsx:103-117 — `HandOfHealingPickerStage` NEVER PASSES `fullHpCue` to `SecondaryTargetModal`, but SecondaryTargetModal.jsx:218-221 documents the cue as arming for "the HoH family" (whose commit lane DOES refuse at full HP), and EVERY sibling heal picker passes it (CharActionSpellPopups.jsx:72,78; CharBonusActions.jsx:148; TargetSpellPopups.jsx:144,350,375,389; MassCureWoundsModal.jsx:28) — the HoH picker alone renders no 'At full HP' vacancy cue. Likely omission from the 2026-12-04 vacancy-cue improve; user-visible UI inconsistency (the refusal behavior itself is correct and pinned). Needs an owner ruling on adding the cue. Report-only. (run2#3216)
- 📌 server/services/ai/authoring/entitySchemas.name-law.test.js:91-99 — the `nameLawViolation` "returns null for non-string/blank" + "reports the field" tests are now STRICT DUPLICATES of entityNameLaw.test.js coverage; removal candidates — keep the ENTITY_KINDS lockstep test (:86-89, unique — needs ENTITY_SCHEMAS). (run2#3208)
- 📌 entityNameLaw.js:1 — SOURCE file carries a dateless `// @maintained-by-ai` marker (joins the dateless-marker family: mapLoadNotice.js:1, DeleteFromMapModal.jsx:1, FriendlyFireConfirmModal.jsx:1, ClearCombatConfirmModal.jsx:1, TravelToast.jsx:1, popup.jsx:1 + siblings); normalize when next processed. (run2#3208)
- 📌 CampaignSelection.standard-modal-a11y.test.jsx — its "dismiss lanes unchanged: Escape / Cancel / backdrop each close with zero create traffic" test (plus its `expectZeroCreateTraffic` helper + `confirmSpy` setup that exist ONLY for it) is now FULLY SUBSUMED by CampaignSelection.create-modal-dismiss.test.jsx's parameterized rows; its own header already delegates the full dismiss-family law there — removal candidate when that file is next processed. (run2#3213)

## RUN4 batch #330 flush (2026-12-13, lanes run2#3217-#3231)
- 📌 gridInput.js:7 — stale header comment: says "terrain 30–100" but production passes (30, 150) (GenerateTerrainModal.jsx:44, the owner's 2026-12-08 ceiling). Comment-only defect. Report-only. (run2#3217)
- 📌 boonOfRecoveryService.js:35 — the `Math.min(1 + healAmount, maxHp)` cap is effectively DEAD CODE: since `healAmount = floor(maxHp/2)`, `1 + healAmount > maxHp` only when `maxHp < 1`; for `maxHp = 0` it yields `newHp: 0` with `isHealing: false` (a "rescue" that heals nothing). Defensive-only; no realistic input exercises it. Report-only. (run2#3222)
- 📌 trackedResourcesOwnership sibling headers (trackedResources.test.js, trackedResourcesAdditional.test.js, trackedResourcesSubclass.test.js) delegate "case-dup collapse" and "LONG_REST registration coherence" to trackedResourcesOwnership.test.js; after the #330 trim those laws are canonically pinned by the base-lane golden/Venn and restRules-longRest.test.js respectively — the delegation wording is now slightly stale (cosmetic; no coverage gap). Update when those files are next processed. (run2#3218)
- 📌 useMapLoader.api.test.js:22 — header says "fitVersion stamp law (claims, dwell, carry) → useMapLoader.fit-stamp.test.js", but api.test.js itself now provably owns the dwell census (:245) and the carry (exact-envelope matches :172, :205). Comment-only fix when that file is queued — the lane map should read "claims + raw-stamp reporting → fit-stamp; dwell + carry → this file". (run2#3229)
- 📌 EncounterModal.kit-chrome.test.jsx:67,70 — its verbatim Rename/Delete title assertions are now DUPLICATED by EncounterModal.row-icon-titles.test.jsx's census (title==aria across both rows) + kit-chrome's own verbatim pin; low value to remove (incidental to the kit-class lane) — queue or skip at the owner's discretion. (run2#3231)

## RUN4 batch #331 flush (2026-12-13, lanes run2#3232-#3246)
- 📌 ItemContextMenu.jsx:84, :87, :43 — three UNREACHABLE defensive ternary branches (minor dead code, harmless, no behavior impact): :84 rename row `flags.isCreature ? 86 : 64` — showRenameOption ⇒ isNpc ⇒ isCreature, so the `: 64` branch is unreachable; :87 stats row `flags.isCreature ? 108 : 86` — showViewStats ⇒ isNpc ⇒ isCreature, so the `: 86` branch is unreachable; :43 `rotateOffsetFor`'s `if (showViewStats) return 108` — showViewStats ⇒ npc ⇒ showRotateOption false ⇒ the Rotate entry is never pushed, so 108 is never consumed. Report-only. (run2#3243)
- 📌 ItemContextMenu.keyboard.test.jsx:25 — cites the viewport-clamp file for "viewport clamp placement (+ its keyboard regression guard)"; the parenthetical is STALE now that the keyboard-clamp test was removed from the clamp file (run2#3243). Comment-only trim.
- 📌 POIContextMenu.test.jsx:17,36,62 + POIContextMenu.keyboard.test.jsx:25-26 — fixtures use `q`/`r` fields, but the component and the on-disk POI data (public/campaigns/Frostfall/maps/*.json) use `col`/`row`; harmless today (those suites assert no geometry — hexToPixel(undefined, …) just yields NaN) but the fixtures should be corrected for accuracy. (run2#3236)
- 📌 oncePerTurn.js:254 — NO test anywhere asserts the SINGULAR audit description ("1 once-per-turn latch"): the `cleared === 1` branch of the template is unexercised; a one-line addition to oncePerTurn.clearCombatLatches.test.js's audit test would close it. (run2#3245)
- 📌 PartyInventory.currency-move-amount.test.jsx:239 — its inert/disabled test overlaps PartyInventory.modal-background.test.jsx's new it.each at the MECHANISM level (same `modalOpen` flag, different modal); not a strict duplicate — merging the two legs into one parameterized suite is a candidate for a future pass on that file. (run2#3235)

## RUN4 batch #332 flush (2026-12-13, lanes run2#3247-#3261)
- 📌 noTargetRefusal.js:4-6 — stale ownership comment (comment-only): claims the chip-default copy is "pinned by MonsterCardHelpers.usage.test.js via the re-export," but that file's header states the OPPOSITE ("The byte-exact popup/log default templates are OWNED by noTargetRefusal.test.js … this lane pins only the re-export wiring plus the slug-normalization branches") — misleading about which suite owns the byte pins. (run2#3251)
- 📌 encounterToInitiative.test.js:12 — header still says "roll-row honesty + dangling-row census → encounterToInitiative.join-log-honesty.test.js"; the dangling census no longer exists (superseded by that file's own byte-exact toEqual, run2#3247). Update on that file's next pass to point at the honesty lane's actual scope (negative-bonus sign formatting + qty-numbered descriptions, both lanes). (run2#3247)
- 📌 expireStaleEffects.test.js SP-111 negative block (2 legs: tracking-swept, te-on-another) is a STRICT SUBSET of expireStaleEffects.web.test.js's 3-leg negative trio over the same shared `processZoneTurnStartSaves` helper — pruning candidate in that file's own maintenance pass. (run2#3252)
- 📌 audioCues.js:16 — stray `//` mid-comment ("a one-time// pointerdown listener"); harmless comment text. Cosmetic. (run2#3253)

## RUN4 batch #333 flush (2026-12-13, lanes run2#3262-#3276)
- 📌 RulesetSwitchConfirmModal.jsx:118-125 — the `targetDataLoaded === false` warning line is UNPINNED at render level anywhere; its natural home is RulesetSwitchConfirmModal.capped-rows.test.jsx (renders the modal directly over a preview prop) — testing it through the wizard fetch lane would be order-dependent on the dataLoader cache, so it was NOT added in the wizard file (run2#3266). Queue for that file's turn.
- 📌 RulesetSwitchConfirmModal.jsx:1 — SOURCE file carries a dateless `// @maintained-by-ai` marker (joins the dateless-marker family; source files don't enter the test queue — normalize when next processed). (run2#3266)
- 📌 GMScreen.test.jsx's duplicate-Exhaustion labeling test exercises `GMScreenQuickRef.jsx`'s `conditionLabels` logic, NOT the container — it belongs in GMScreenQuickRef.test.jsx (that sibling's fixture has no duplicate names, so this is the ONLY coverage); RELOCATE (do not delete until relocated) when that file is next processed. (run2#3269)
- 📌 App.runtime-events.test.jsx:35 — comment says bucket-null-echo owns "(bystander/actor/404 legs)"; the actor leg no longer exists as a separate test (run2#3270) — the comment should read "(bystander/404 legs)" on that file's next pass. Its :684 "non-object data on character key" row overlaps bucket-null-echo's real-store scalar-noise test but adds ghost-store/no-crash smoke value inside the broader parameterized test — recommend KEEP, no action. (run2#3270)
- 📌 Initiative.tv.test.jsx:340-343 — comment says the live `onAnimationEnd → onDone` wiring is "confirmed in the browser via Playwright"; that wiring now has UNIT coverage in HpFeedback.test.jsx (run2#3268) — refresh that comment on that file's turn.
- 📌 useCharacterWizard.test.js:238 + useCharacterWizard.conflict.test.js:175 — NEAR-IDENTICAL tests (same plain-update-failure leg, same dialog face + console census); one can be dropped when those files get their turn — keep useCharacterWizard.test.js:238 (it owns the verbatim-message law via expectErrorDialog). (run2#3276)

## RUN4 batch #334 flush (2026-12-13, lanes run2#3277-#3291 — includes the run's FIRST FILE DELETION: run2#3290 Players.context-menu-gate.test.jsx deleted as fully redundant)
- 📌 Players.test.jsx:7-8 — the header pointer "visitor/owned opener GATE law → Players.context-menu-gate.test.jsx" is now STALE (that file was DELETED as fully redundant by run2#3290 — every law lives in Players.cosmetics.test.jsx:161/171/181, Players.test.jsx:237, Players.token-status.test.jsx:69-83); repoint the header to Players.cosmetics.test.jsx (whose header already claims ownership of the visitor opener law) when that file is next processed. Also note: Players.cosmetics.test.jsx's gate describe (152-195) is now the SINGLE OWNER of the gate law — the gate lane no longer has a dedicated file. (run2#3290)

## RUN4 batch #335 PARTIAL flush (2026-12-13, lanes run2#3292-#3296 — stopped mid-batch per owner directive)
- ⚠ MusicPlayer.jsx:1033-1042 — the "Upload audio" button renders for EVERY client (no `isLocalhost`/permission gate), but `POST /api/campaigns/:c/audio` answers non-GM origins with 403 "Access denied: GM-only feature" (server/routes/campaign-audio.js:65) — a player DJ gets a DEAD-END AFFORDANCE that only fails after they pick a file. Server-as-enforcement-point is documented design; the UI not hiding/labeling the lane is the gap. Report-only. (run2#3296)
- 📌 SavePromptModal.bonuses.test.jsx:284 + SavePromptModal.rendering.test.jsx:225 — the SAME VACUOUS `queryByText('Half damage on successful save')` negative assertion (the string is rendered NOWHERE in source — P1 subsumed it into the stakes line; grep-verified across all of src by run2#3292); removal candidates when those files are next processed. (run2#3292)
- 📌 campaignKeys.js:172 / `PLAYTEST_KEY` — the playtest registration is pinned by NO test (playtestService.test.js only pins mocked producer calls); a `campaignKeys.playtest.test.js` tier file is recommended (its own plan/rollback story; out of last-attack's 2026-11-24 sweep scope). Coverage gap. (run2#3293)
- 📌 campaignKeys.combat-summary.test.js header — cosmetic comment drift: claims the character-name negative lane pins `isCampaignKey('War_Cleric')`, but campaignKeys.last-attack.test.js actually pins `'ElderPaladin'` (the lane exists; only the example name is off). (run2#3293)
- 📌 src/config/tokenClassRings.js — NO dedicated unit test exists; Players.cosmetics.test.jsx's renders are its only coverage (that file's header now documents it). Coverage observation, not a defect. (run2#3295)
- 📌 MusicPlayer.kit-classes.test.jsx ("track-editor actions ride the hierarchy") — should ADD the upload button's kit-tier pin (`ct-btn ct-btn-primary ct-btn-sm`, title "Upload a locally-hosted audio file (offline ambience)"): run2#3296 removed the only pin from local-tracks (the control's existence is proven by the remaining getByLabelText drivers, but the tier styling would now be unpinned). (run2#3296)

## RUN4 batch #336 flush (2026-12-13, lanes run2#3307-#3321 + 1 extra owner-directed off-queue lane)
- ⚠ useTravelManagement.js:235 + useSyncedState.js:25-27 — the lazy-getter `defaultValue` (`lazyDailyBudget`) for travel-dailyBudget resolves to a number ONLY because React's `useState(fn)` treats it as a lazy initializer (empirically confirmed: fresh mount renders dailyBudget = 6). Consequently the defensive `typeof dailyBudget === 'function'` branch at useTravelManagement.js:891 (and the synced-value path of :100) is unreachable dead code, and the contract is FRAGILE: any useSyncedState change that stops passing the raw default into useState would leak a function into rendered/published state. Report-only. (run2#3312)
- ⚠ LevelUpCelebration.jsx:181-183 — the prompt copy "Open the wizard to choose your new features." renders OUTSIDE the `canOpenWizard` guard (:169): if `canEditCharacter()` ever returns false (the planned per-character ownership layer), the banner would instruct the player to open a wizard whose button is absent. Unreachable today (guard always true). Report-only. (run2#3320)
- 📌 gridInput.js:7 — stale comment says terrain bounds are "30–100", but GenerateTerrainModal.jsx:44 passes `parseGridInput(gridSize, 30, 150)` per the owner's 2026-12-08 grid-ceiling ruling (also documented in gridInput.test.js + outdoorConfig.js). Comment-only defect; code is correct. (run2#3316)
- 📌 useZoomPan.test.js:204-208 — comment claims the horizontal bracket is "INVERTED" at 10×10/VIEW_RESET_ZOOM; it is NOT (bracket is normal; the golden bytes are correct centerHexView output). Comment-only inaccuracy; no test change warranted. (run2#3313)
- 📌 BedSVG.test.jsx header — claims rotation lives in "PlacedItems' `<use href="#bed">` transform"; STALE: the prop lane now renders `<image>` sprites. Comment-only fix. (run2#3314)
- 📌 PlacedItems.names.test.jsx:1 — malformed legacy-style marker `// @maintained-by-ai 2026-11-01: 2026-11-01` (the builder's regex reads the first date; normalize to a single date on that file's turn). (run2#3314)
- 📌 EmptyCampaignState.jsx:1 — SOURCE file still carries a legacy `// @improved-by-ai` marker (source files don't enter the test queue; normalize when next processed). Observation, not a defect: the `canCreateCharacter() &&` guard at :44 is currently always-true — an intentional architectural seam per the characterPermissions.js docs. (run2#3318)
- 📌 Sidebar.test.jsx NAV_BUTTONS table omits **Drafts** (`campaignBuilder`, localhostOnly) — its "renders %s on localhost" table misses that GM button. THAT FILE IS BATCH #337'S HEAD (queue line 1) — fix in-lane on its turn. (run2#3319 + extra Sidebar.toolbelt lane, deduped)
- 📌 NPCs.stale-list-recovery.test.jsx:120 — its skip-leg `updated` frame is sent WITHOUT a `row` payload (the rowless-no-op weakness in intermediate assertions, same shape just fixed in NPCs.sse-sync's key-routing test); its close-leg (`findByText(/other-tab notes/)`) still catches gate removal, so it is robust overall. Optional fix on that file's turn. (run2#3321)

## RUN4 batch #337 flush (2026-12-13, lanes run2#3322-#3336)
- ⚠ useEntityManagement.js:43-45 — stale-response race: NO request-generation/abort guard between overlapping `loadFn` calls; a slower in-flight load resolving after a campaign switch (or SSE re-fetch) overwrites the newer rows via `applyItems` unconditionally — campaign A's rows can render under campaign B. The existing campaign-switch test only covers the first-load-completes-before-switch ordering. Report-only. (run2#3323)
- 📌 spellGates.js:144 — misleading diagnostic: the console.error bakes in the LITERAL string `characters.length=undefined` (a `characters` variable that doesn't exist in that scope), so the log always prints that regardless of actual state; same family at spellGateHelpers.js:14 ("empty for unknown"). Cosmetic only. (run2#3333)
- 📌 Coverage observation (no action required): post-run2#3329, NO test literally selects a zero-character PLAIN campaign (runtime-events' plain-campaign row was removed as redundant with no-auto-wizard's arena row). Source proves the seam name-blind (App.jsx:525-534 — seeded presets and plain campaigns ride the same code); if literal coverage is ever wanted, a `test-campaign` row in no-auto-wizard's it.each would be the place. (run2#3329)
- 📌 Non-defect observation: App.jsx:225's `'activeMap' in data &&` guard is behaviorally redundant (`data.activeMap === null` is equivalent since `undefined !== null`) but documents intent and costs nothing — not a bug, left alone. (run2#3325)

## RUN4 batch #338 flush (2026-12-13, lanes run2#3337-#3351)
- ⚠ CharSummary.jsx:703-705 — `handleXpModeToggle` mutates the `playerStats` prop IN PLACE (`playerStats.xpMode = newMode`); forces every consumer to spread-copy. Known and intentionally pinned (fixture-poisoning test), but a genuine defect worth a future owner ruling. (run2#3341)
- 📌 Settlements.jsx:717 — `pick(sizeDescs.governments || '')` passes a STRING fallback where the other four procedural lines pass `[]`; behaviorally identical today (`''[0]` → undefined, same as `[][0]`) but a type-inconsistent dead fallback that would silently change behavior if `pick` ever gained string handling. (run2#3338)
- 📌 CharSummary.jsx:309-311 — the subclass-group closing `)` renders unconditionally, so a subclass-less character shows a stray `")"`. Known defect, documented in CharSummary-Display.test.jsx:205-209 and deliberately not pinned; reporting for awareness. (run2#3341)
- 📌 CharSummary-XPModes.test.jsx:19-22 — its header delegates "XP modal open via clickable suffix + 'Current:' display" to FixtureContract, but XPModes itself exercises both; after the FixtureContract trim the delegation is stale in BOTH directions — reword in the next XPModes pass (its assertions are the stronger owners and stay). (run2#3341)
- 📌 handlePlainDamage.js:797 — the `rollHitConditionChoice` (MA-0913 gray-slaad chaos claw) comment header LOST ITS OPENING LINE(S): starts mid-sentence with an unmatched closing quote on `4 Incapacitated"` — likely a botched edit in an earlier pass; no behavioral impact. (run2#3347)
- 📌 hpMaxReduceService.js:91 — the lethal log HARDCODES the copy "(Life Drain death clamp)" for every lane; a Draining Kiss lethal reads "…the target falls (Life Drain death clamp)". Cosmetic copy defect. (run2#3349)
- 📌 hpMaxReduceService.js:83 — the lethal clamp HARDCODES `['Necrotic']` regardless of the attack's actual damage type (Draining Kiss is Psychic); behaviorally inert because the call passes `ignoreResistance: true` (all type checks in applyDamage.js:55-89 short-circuit on it) — metadata-only. (run2#3349)

## RUN4 batch #339 flush (2026-12-13, lanes run2#3352-#3366)
- 📌 warpingImplosionHandler.js:92-93 — `attackerPos` is hardcoded `{ gridX: 0, gridY: 0 }` (a placeholder, not the attacker's real grid position) and the sole consumer WarpingImplosionModal.jsx NEVER reads it — dead payload field stub (contrast: BlindnessDeafnessModal receives a real position and uses it in AreaEffectTargetModalBase range validation). Report-only. (run2#3361)
- 📌 warpingImplosionHandler.js:20 — `getEmanationRange(auto, playerStats, playerName, campaignName)`: the `playerStats` parameter is never referenced in the function body (dead parameter). Report-only. (run2#3361)
- 📌 buffBackstopClock — NO dedicated test exists: the `{rounds:10, until:'combat'}` backstop clock shape is re-pinned in BOTH buffAllyHandler.test.js and hasteHandler.test.js (each runs the shared buffBackstopClock.js emitter for the same Haste duration). A focused emitter test would let handler tests assert only "arms the clock with these identity args" instead of re-verifying the duration→clock conversion each time. (run2#3356)
- 📌 saveProcessing.js:927-931 — the duration-less example cites Homunculus "until the end of the homunculus's next turn" prose, but the LIVE Homunculus Bite row authors "for 1 minute" in its description, which parseSaveMarginClause (MonsterCardHelpers.js:400) harvests via the fallback → the live row rides a FINITE 10-round clock, not the duration-less sweep path. Comment-only. (run2#3365)
- 📌 saveProcessing.save-margin-rider.test.js:18-20 — same stale "Homunculus prose" claim in the generic suite header (its actual MA-1215 test at :292 uses a synthetic duration-less clause, so the test itself is correct; only the header example is wrong). Comment-only; reword on that file's turn. (run2#3365)

## RUN4 batch #340 flush (2026-12-13, lanes run2#3367-#3381)
- 📌 MonsterCardHelpers.gaze-immunity.test.js:14-16 — the lane-canon comment says the FP siblings "only pin the armed leg for their own distinct disk FP rows"; POST-TRIM only the Smaug twin pins an armed leg (Tiamat's was removed as a byte-mirror in run2#3368) — the comment still implies both do. Reword on that file's turn. (run2#3367/3368)
- 📌 CharSheet.test-utils.jsx:9 — `mockPlayerSummary` is a DEAD EXPORT (only `createDefaultProps` references it internally; zero import consumers, re-verified in run2#3374) — de-export candidate for a source-file pass. (run2#3374)
- 📌 HandOfHealingModal.jsx:36-44 — the dedup Set in `getTargetConditions` is behaviorally UNOBSERVABLE through current consumers (harmless defensive code; the removed test that named it could not have detected its deletion — traced in run2#3381). (run2#3381)
- 📌 RE-CONFIRMED (dedup — same item as the #339 flush, do not double-count): saveProcessing.js:927-931/928-929 stale Homunculus duration-less example (the live row authors "for 1 minute" via the description fallback → finite 10-round clock). Re-verified by run2#3369 while fixing the test-side header twin.
- 📌 Cross-file note (owner ruling candidate): the #1395-split headers of primalCompanionSpellShareHandler.test.js and primalCompanionSpellShare.share-chain.test.js CONTRADICT on ownership of the zero-spend range denial — the chain header claims it "Owned HERE, nowhere else" while the handler header claims it here; the chain version is an assertion superset but sits at the composition seam. Both kept per the ratified split; which lane keeps it is an owner ruling. (run2#3372)

## RUN4 batch #341 flush (2026-12-13, lanes run2#3382-#3396)
- ⚠ CelestialResilienceModal.jsx:17 — the description HARDCODES "Choose up to 5 allies…" while `maxTargets` is a live prop (line 16), violating the fix#158/fix#164 "number from data" coupling law that the sibling inline mount honors (CharSpecialActionsModals.jsx:394 interpolates `${celestialResilienceModal.maxTargets}`). LATENT, not live: all producers emit 5 today (celestialResilienceHandler.js:70 `auto.maxAllies || 5`; public/data/2024/classes.json:12331 `maxAllies: 5`) — but a data change would silently desync this render site's copy, and NO test covers drift here (the host drift test exercises the inline mount only). Candidate fix: interpolate maxTargets in the wrapper + update the description pin in the same change. Report-only. (run2#3386)
- ⚠ savePromptBreakdown.js:181 vs SavePromptModal.jsx:172 — the display-side twin `getLiveBuffSaveBonusParts` finds the first `warding_bond` buff WITHOUT the truthy-saveBonus predicate, while the roll seam's `.find` includes it: for `[{warding_bond, no saveBonus}, {warding_bond, saveBonus: 5}]` the roll folds +5 but the pre-roll header shows no chip — the exact header/record divergence live-breakdown.test.jsx exists to prevent, and savePromptBreakdown.js:169-171's comment claims equality. LATENT only: wardingBondHandler.js:95 dedupes target warding_bond buffs, so the shape is defensive-only. Report-only. (run2#3392)
- 📌 charmSpellUtils.js:247 — dead ternary: `attackScope: targetNames.length > 1 ? 'single' : 'single'` (both branches identical; #1885's header already flags it to the owner). Report-only. (run2#3383)
- 📌 CharActions.jsx:57 + :78-80 — latent mislabel: for STRING-form damage (e.g. '8d6'), `damageType` resolves to `''` and `renderActionSpellTypeCell` falls back to 'Utility', so a damage-dealing spell with string damage is labeled "Utility" in the Type column. The component explicitly supports string damage (line 57; getSpellDamageDisplay passes strings through), but all 79 damage-bearing spells in public/data/spells.json use structured shapes — no live data hits it today. Report-only. (run2#3396)
- 📌 createUndeadHandler confirm-lane observation: `resolveGhoulInitiative` treats a caster initiative of exactly `0` as UNSET via `initiativeValue || fallback`, so a 0-init caster's ghouls roll randomly instead of acting at −0.1. Honest current behavior, NOT pinned by tests; classic falsy-zero quirk — owner may rule. (run2#3394)
- 📌 ClairvoyantCombatantModal family stale cites (fold into the next sibling passes): (a) `confirm.test.jsx:20` + `.test.jsx:34-37/:226-228` still carry the stale "inline style :239 on the no-uses note" flag — the component has ZERO style= attributes (grep-verified run2#3387; already dropped from .expiration by run2#3388 and verified absent from .result by run2#3389); (b) `.expiration.jsx`'s header (maintained today) cites ".edgeCases.jsx — 2 tests" but vitest ground truth is 3 RUNS (1 it + 2-case it.each) — reconcile on its next pass. (run2#3387/#3388/#3389)
- 📌 SavePromptModal.cla211-leading-evasion.test.jsx:20-21 — stale ownership cross-reference: still says "chooser row tick/untick UX, overlay modal inertness, confirm-closes-chooser-leaves-save-PENDING, external-clear/dismiss advancement → .coverage.test.jsx"; dismiss-advancement lives in .dismiss-hygiene (since 2026-12-12), tick/untick + Apply(0) gating live in .actions (run2#3391/#3393) — drop or split the citation on that file's turn. (run2#3393)
- 📌 ResourcePoolModal placement note: the reverse-conversion happy path now lives ONLY in the bug-pin file ResourcePoolModal.full-slot-refusal.test.jsx ("converts normally when a level 1 vacancy exists") — intentional per the dedup rule, but if a future reorganization retires bug-pin files, that coverage must move back to the main file. (run2#3385)

## RUN4 batch #342 flush (2026-12-13, lanes run2#3397-#3411)
- ⚠ ElementalAttunementModal.jsx:426-446 + :478-481 — unguarded async surfaces: the map-path IIFE's setTargets/setPhase and the processing effect's `.then(setResults/setPendingPrompts)` fire on an UNMOUNTED component if the modal closes mid-load; no cancellation flag. Report-only. (run2#3400)
- ⚠ wildMagicSurgeHandler.js:253-263 — `handleFeatsOfChaos` zero-uses refusal returns a popup with NO campaign log row, while the sibling `handleTamedSurge` refusal (:140-153) writes a W13=G12c refusal row ("Nothing spent."); inconsistent with the fleet-wide refusal-row pattern documented in refusalLog.js (W13=A ruling). Report-only. (run2#3403)
- ⚠ healingRoll.js:55 + healingHandler.js:640,713 — ally-lane heals clamp against the HEALER's max HP: `applyHealingDirectly` uses `targetMaxHp ?? playerStats.hitPoints` and the ally-lane callers never pass targetMaxHp. Pre-existing, documented in healingHandler.test.js's header, pinned by healingHandler.targeted.test.js. Report-only. (run2#3406)
- ⚠ useRuntimeState.js:141 — `getRuntimeValue(characterKey, propertyName)` takes only 2 params, yet nearly every call site passes a third `campaignName` that is SILENTLY DROPPED (reads are not campaign-scoped); stinkingCloudHandler.js is internally inconsistent about it (3-arg at :55/:115/:131, 2-arg at :538). Behaviorally identical today, but dead-arg smell / latent multi-campaign read leak. (Same shape as the savePrompt.js:275 third arg documented intentional pending #1520 in batch #338 — that one is deliberate; this one is fleet-wide.) Report-only. (run2#3411)
- 📌 ElementalAttunementModal.jsx cluster: :128,305 raw `<strong>${targetName}</strong>` HTML interpolated into log descriptions (XSS safety depends entirely on downstream log-render sanitization of combat names); :632-633 `abilityName: action.name` but description hardcodes "Elemental Attunement" (custom action names can silently drift — also flagged by the summary lane's jsx:578 cite); :652-671,728 inline styles violate the house no-inline-styles rule. Report-only. (run2#3400)
- 📌 HypnoticPatternShakeModal.jsx:21,30 — the `confirmStartedRef` double-press guard is UNREACHABLE via the UI: setProcessing(true) unmounts the confirm button before any second click can land (defensive belt-and-suspenders per the MassSuggestion idiom; the real double-spend prevention is the processing face). Report-only. (run2#3401)
- 📌 radianceOfDawnHandler.js:192 — `buildRadianceResultsHtml` hardcodes `(CON)` in the popup HTML regardless of the actual saveType; a non-CON save would render the wrong save ability to the table. Cosmetic but user-facing. Report-only. (run2#3402)
- 📌 healingHandler.test.js's own header — the "Healer feat passes raw expression STRING" defect note is STALE: handleFlatHeal (healingHandler.js:689-711) now evaluates/rolls to a number and targeted.test.js:469 pins the fixed behavior. Comment-only. (run2#3406)
- 📌 Stale-cite cluster (comment-only, fold into the next sibling passes): CharBonusActions.lesserRestoration.test.jsx:15 cites CharBonusActions.jsx:884 (destructure now :931) (run2#3397); CharCharacterAdvancement.coverage.test.jsx:6-10 seam-map lists "Gaps for that audit" — all three long since implemented in .options.test.jsx (run2#3398); reactionDamageHandler.handOfHarm.test.js:30-34 "Flag TO the main lane" cites a main-file test removed 2026-11-27 (run2#3407); reactionDamageHandler.reactiveStrike.test.js:14-18 stale "merge/trim candidate" flag on an already-removed test (run2#3407); ElementalAttunement .duration-clock.test.jsx:272-278 duplicates the deactivation test's byte-exact Fire expiration log line (trim candidate — keep its derivation + drain-matrix legs) and .phase-flow.test.jsx:279 / .summary.test.jsx:389 cite stale .deactivation line numbers (run2#3400).
- 📌 Coverage observation: reactionDebuffHandler.js:91-92 — the damage-lane executor's "No recent damage event found" refusal is reachable only via a damageTypes-non-empty / totalDamage-0 event (the :640 gate already excludes the other two conditions) and is PINNED NOWHERE in the octet. Candidate for a reactionDebuffHandler.defaultPath.test.js pass. (run2#3408)
- 📌 stinkingCloudHandler.js:475,477 — buildStinkingCloudSummary leaves a double space before "Affected" / trailing space at end-of-string when immuneCount === 0 (empty immuneNote interpolation); cosmetic copy artifact honestly pinned by two tests — product decision needed if copy is ever fixed. (run2#3411)
- 📌 Cross-file removal candidate: stinkingCloudHandler.results-payload.test.js:143 ("early refusals stay plain automation_info notices") — the weakest subset of stinkingCloudHandler.test.js's gate-refusal it.each case 1 (null combat; asserts only envelope type + description containment vs this file's full popup bytes + zero-spend census). Removal candidate in that file's own pass. (run2#3411)
- 📌 Context note (NOT a defect — do not re-file): sleetStormHandler.js:240-246/:349-355 `_sleetStorm_concentration_<caster>` loss-list still has NO consumer — the known, owner-documented PENDING-WIRING contract pin, re-verified by grep in run2#3410.

## RUN4 batch #343 flush (2026-12-13, lanes run2#3412-#3426)
- ⚠ ElementalAttunementModal.jsx:443-445 — the map-load catch logs and ABANDONS: phase stays 'targets' (renders null), no error UI, no retry, no exit except remount. Report-only. (run2#3412)
- ⚠ ElementalAttunementModal.jsx:412 vs :87 — NON-ATOMIC PERSIST: `applyDamageToTarget` mutates the summary BEFORE `persistAndNotify` runs; a persist failure loses HP silently. Report-only. (run2#3412)
- ⚠ healingHandler.js:743 — the uses-lane exhaustion gate HARDCODES "…until you finish a Long Rest" regardless of `auto.recharge` (the self-lane's gateTrackedUses :463-464 IS recharge-aware); short-rest-recharge features show the wrong message. Honestly pinned by the short_rest probe. Report-only. (run2#3417)
- ⚠ useRuntimeState.js:156 — `setRuntimeValue` accepts exactly 4 params; 5-arg call sites (healingHandler.js:547, :568 etc.) pass a `skipSync` argument that is SILENTLY DROPPED — dead-arg callers believing they suppress sync. (Write-side sibling of the #342-flush ⚠ getRuntimeValue dead third arg.) Report-only. (run2#3417)
- ⚠ RE-CONFIRMED (dedup — same item as the #342 flush, do not double-count): healingRoll.js:55 + healingHandler.js:640/:713 — ally heals clamp at the HEALER's max HP (targetMaxHp never passed by ally-lane callers). (run2#3417)
- 📌 reactionSaveHealHandler.js:22-33 — latent quirk (pinned as behavior in the test table): any `<n> * <unknown_field>` expression matches the generic multiplier regex and silently heals 0; no live data uses such an expression for this handler type. (run2#3418)
- 📌 ElementalAttunement family stale-cite/mock cluster (comment/mock-only; fold into the next sibling passes): deactivation.test.jsx:106 still carries the phantom setCombatSummaryCache mock key (#1910 — purged in summary/npc-save/player-save/phase-flow) and ~:270's ".phase-flow.test.jsx:300-301" cite shifted (run2#3414); phase-flow.test.jsx:15's header claims .summary owns the onClose pin — summary trimmed it in run2#3416 (intra-batch lane interaction); error-handling's ':290-340' player-addEntry cite stale (now .player-save's bottom describe); the NPC-side Cold dedupe branch (jsx:116-121 — mirror of the player guard now pinned by run2#3415) remains unpinned — .npc-save Cold-section candidate; .elemental-data/.duration-clock/.deactivation/main .test.jsx CreatureSelectionModal mocks — run2#3413 recommended purging, run2#3414 DISPROVED for .phase-flow (that lane renders without activeOverlay; mock reachable + load-bearing, anti-purge note added) — verify each on its own turn. (run2#3412-#3416)
- 📌 web/spell-family stale-cite cluster (comment-only): index.webDispatch.test.js:7 header counts "quintet, 48 tests: .areaSave #1989 (19)" — now 18, total 47 (run2#3425); sleetStormHandler.areaSave.test.js:364-385 + greaseAreaSaveHandler.areaSave.test.js:36 carry the identical 2-leg immunity it.each with the mocked-guard "rule guard answers false" title — consolidation report-only, own headers already flag (run2#3425); clearExpirationEffects.grease-sleet-zone-expiry.test.js:3 cites "greaseAreaSaveHandler.handle.js:76" — file is greaseAreaSaveHandler.js, producer now :144 (run2#3419); greaseAreaSaveHandler.areaSave.test.js:44-47 cites the superseded "#1822 divergence" framing + stale :106-112 (now :31-37) (run2#3419); webAreaSaveHandler.js:214 comment says until:'combat' but the ladder resolves ≥1-hour authors to until:'rest' — stale comment, behavior correct; :206-208 registry-missing console.error is a dead defensive branch ('web' exists in targetEffectDefinitions.js:1282) (run2#3426); truePolymorphHandleModes.test.js header names the deleted "#1984 .queries" lane (run2#3424, already ledgered earlier).
- 📌 stinkingCloudHandler.js:245 — calls writeTargetEffectsBucket WITHOUT await while the turn-end twin (:62) awaits it — harmless since the helper is synchronous; cosmetic inconsistency. (run2#3422)
- 📌 Cross-file removal candidate re-flagged: stinkingCloudHandler.results-payload.test.js:143 ("early refusals stay plain automation_info notices") — the weakest subset of the .test.js gate-refusal it.each case 1 (run2#3411 filed it; run2#3422 confirmed no overlap with .areaSave). Removal candidate in that file's own pass.

## RUN4 batch #344 flush (2026-12-13, lanes run2#3427-#3441)
- ⚠ automationRouter.js:311 — the `ROUTES[info.type] || pushTo('specialActions')` catch-all is reachable by 5 builder-registered types with NO ROUTES entry: `heroic_inspiration_buff` (healing.js:144; in public/data/2024/feats.json), `defensive_tactics` (core-handlers.js:254; in both classes.json), `reaction_counterspell` (reaction.js:198; in both spells.json), `dread_ambush_damage` (reaction.js:289; in 2024/classes.json), `damage_modifier` (damage.js:74; not in public/data). FOUR ARE LIVE DISK-DATA TYPES silently landing in specialActions via the fallback — needs an OWNER RULING on explicit routing. Not pinned as truth by the types test (its rosters route through the real registry). Report-only. (run2#3429)
- 📌 TerrainLayer.jsx:8 — `terrainLookup[t.id] = { fill: t.fill, stroke: t.stroke }` stores `stroke` that is NEVER READ anywhere in the component (JSX uses `fill` only) — dead property. (run2#3434)
- 📌 Coverage-infrastructure recommendations (run2#3434): `src/services/maps/hexColors.js` has NO test file — consider queuing a `hexColors.test.js` to own the jitter/tint laws and host the tripwire literal (currently the only absolute drift anchor lives inside TerrainLayer.test.jsx); after that, the tripwire can move out. Also: WaterLayer.test.jsx:95-110 carries the same redundant zero-overlap geometry-test pattern trimmed from TerrainLayer (geometry owned by hexMapUtils goldens; its own expectScene already pins exact d bytes) — consolidation candidate; WaterLayer.test.jsx:122-124 export-surface-only test — same low-value sentinel class, optional removal.
- 📌 Stale-comment cluster (comment-only, fold into the next sibling passes): featBuffService.ritualMaster.test.js:26 + :174 describe the saveType branch as an "in-place write (L626-627)" — stale since the 2026-11-29 fresh-copy fix (now L635-636) (run2#3428); featBuffService.computeAllFeatBuffs.2024.test.js ~:30 + .5e.test.js ~:28 headers cite the now-fixed "featBuffService.js:626-627 mutates rows" defect in PRESENT tense (run2#3428); automationService.feyReinforcements.test.js:7 cites automationCollector.types.test.js:67 and restoreBalance.test.js:116 cites :116 — both line cites stale post-consolidation (fey_reinforcements now in the casting_time bonus-or-action roster; restore_balance now in the reaction-types roster) (run2#3429); CharacterCreationWizard.ruleset-switch.test.jsx:107 comment says Feats is "canonical 7 on the 5e ladder" — it is canonical 8 / display 7 (the Step 7: Feats assertion itself is correct) + WizardStepBasic.test.jsx:8 comment claims "heading numbering via shared getDisplayNumber" but WizardStepBasic receives stepNumber as a prop and never imports it (run2#3438).
- 📌 Coverage observation (deliberate non-add, optional): container-level feature-ON wiring (HexMap → TravelRouteCandidatesLayer/TravelPanel route props) is pinned nowhere at container level — the branching contract itself is fully covered at hook level (useTravelRoutePlanning.test.js), so the gap is optional and adding it at component level would be a weaker duplicate; recorded for a future owner decision. (run2#3432)

## RUN4 batch #345 flush (2026-12-13, lanes run2#3442-#3456)
- ⚠ PartyMarkerLayer.jsx:68 — `onEncounter(col, row)` fires without `.catch`, so a generator throw on the manual-spawn lane surfaces as an unhandled rejection; the HexMap travel-accept lane handles both outcomes correctly, the context-menu lane does not await at all. Report-only. (run2#3446)
- ⚠ usePoiManagement.js:34 — `isRoadConnectable(poi.type, poi.type)` passes the same type as both `typeA`/`typeB`; works under current rules but the pair-signature call shape is suspicious (per-poi check, not per-pair). Report-only. (run2#3450)
- 📌 Dead mock-key cluster (test-side tidy): HexMap.travel.test.jsx:182, HexMap.chrome-toast.test.jsx:168, HexMap.extreme-weather.test.jsx:180 (+ others) include a `handlePOIDrop: vi.fn()` key that usePoiManagement never returns. (run2#3450)
- 📌 MapToolbar.display-name.test.jsx:16 — header comment references a stale test name in MapToolbar.test.jsx ("should render the map name formatted correctly"); cosmetic comment fix. (run2#3443)
- 📌 useInitiativeEffects.cleanup.test.js:28 — dead `getAllStoreKeys` mock; its lane-map comment (:20-24) claims boonOfCombatProwess.js imports it, but current source imports only getCurrentCombatRound + getRuntimeValue/setRuntimeValue; the file's marker is also stale (2026-10-18) — queue for a cleanup-test pass. (run2#3455)
- 📌 useInitiativeEffects.edgeCases.test.js:37-40 — comment credits activeStateClearing with covering "automation null/{passives,actions:undefined}"; after run2#3455's consolidation only the `null` shape remains (it subsumes the other). Comment-only staleness. (run2#3455)
- 📌 RoadLayer.jsx:30 — the `desc && desc.path` guard is unreachable in practice (buildWindingPathDescriptor only returns null for inputs RoadLayer has already filtered); harmless defensive guard, noted for awareness, not a defect. (run2#3445)

## RUN4 batch #346 flush (2026-12-13, lanes run2#3457-#3471)
- ⚠ revivifyService.js:119-132 + revivificationHandler.js:121-132 — resurrection-family writers that do NOT stamp `resurrection:true` (HoUoM does), so a Revivify resurrection renders as a plain 'Healed' heart row with no dove/badge — inconsistent with the "corpse-revives separable" rationale in the HoUoM comment; low-confidence design note, owner ruling needed. Report-only. (run2#3470)
- 📌 compulsionHandler.js:93,122,173 — popup/log description prose hardcodes "Compulsion" while popup `name` (:92) and rollback `spellName` (:78) use `action.name`; a custom-named action yields inconsistent prose. Cosmetic only — no in-repo producer sends a non-default name. (run2#3471)
- 📌 compulsionHandler.js documented dead-lane (re-verified): registry-live (HANDLER_MAP dispatch) but NO in-repo producer of a `type:'compulsion'` envelope exists — the test file pins a registry-live, currently-unproduced lane; intentionally retained per prior maintainer notes. (run2#3471)
- 📌 Cross-file comment cluster (comment-only, fold into the next sibling passes): useSpellOverlay.js:92-93 names the deleted test "logs and keeps optimistic state when the transport fails" as the keep-optimistic pin — re-point to useSpellOverlay.refusal-rollback.test.js; useSpellOverlay.refusal-rollback.test.js:10-11 header says the keep-optimistic pin "lives in useSpellOverlay.test.js" — after run2#3459 its own transport-failure test is the owner; createCreatureHandlers.sp069.test.js:10 cites createCreatureHandlers.test.jsx for "delta-0 zero-writes" — stale since hp-clamp (2026-12-12) took that law, re-point; createCreatureHandlers.arm-race-context.test.js:12-13 cites "arm/clear/overlay exact patch bytes" — after run2#3464 only the ARM bytes remain in the main file; clear-transition + overlay-hit bytes now live in target-ownership.test.js (:175, :199), split the citation. (run2#3459, run2#3464)

## RUN4 batch #347 flush (2026-12-13, lanes run2#3472-#3486)
- ⚠ shieldBash.js:37-39 — the `buildSaveDc` branch is unreachable from collected data AND the 2024 Shield Bash row's top-level `saveDcExpression` is never read in this lane (the collector's attack_rider handler at attack.js:99-121 never emits an `.automation` sub-object on passives; only reaction.js:23-24 reads saveDcExpression). Real Shield Bash always takes the 8+STR+PB fallback — behavior matches the 2024 text, but the branch + data field are dead. Report-only. (run2#3474)
- 📌 Tavern Brawler (2024) top-level `automation:{type:'passive_rule', effect:'tavern_brawler_push'}` is IGNORED for 2024 characters (featBuffService.js:541-549 parses only `benefits` in 2024; the feat-level automation branch is 5e-only). The Push benefit path (featBuffService.js:476-483 → passive.js:204) covers the feature — behavior correct, the top-level field is redundant. (run2#3474)
- 📌 Cross-file fixture-shape recommendations (align in those files' own passes): shieldBash.test.js DC-resolution fixtures (`newPassive.automation` sub-object; 5e trigger+options shape at :255) pin shapes the production collector never emits — align after the source-bug ruling; crusher.test.js `CRUSHER_FEAT` fixture (options array, `sizeLimit: null`) doesn't match the shape collected from real 2024 data (options `[]`, benefit name `Push`). (run2#3474)
- 📌 Three sibling save-dismissed twins — hitResolution.save-dismissed.test.js, sanctuarySave.save-dismissed.test.js, handleSanctuarySave.save-dismissed.test.js — carry the same pre-consolidation 4-test shape as run2#3479's handlePlainDamage file (redundant "arms exactly ONE" test + separate stale-result test); each could take the identical 4→2 consolidation. (run2#3479)
- 📌 Comment-rot cluster (comment-only, fold into the next sibling passes): SilenceModal.jsx:77 cites a nonexistent modal-lane test name "nothing castable until a target is picked" (the pin lives as the confirmButton(0)).toBeDisabled() assertion inside the config-forwarding test) (run2#3484); useInitiativeEffects.js:178 cites the helper at :123-129 (now :147-153) + :471 cites buildInitiativeUpdates at :69 (now :93) (run2#3486); useCharActionsAttackHandlers.improvedBrutalStrike.test.js header carries stale source line refs :256/:311 (run2#3476); SaveAttackHealModal.jsx:23/:106 — applyAndLogHealNpcDamage + applyAndLogSaveDamage are near-identical duplicates (maintainability smell only, behavior correct) (run2#3472).

## RUN4 batch #348 flush (2026-12-13, lanes run2#3487-#3501)
- ⚠ COVERAGE GAP — sanctuarySave.js (attack-path module): its early return (no sanctuary effect, or self-cast `source === attackerName` → true, no prompt) and its rolled-save faces (fail → false + failure row + lost-attack popup; success → true + success row) have NO real-module coverage anywhere — all seven `useLoggedDiceRollAttack.*` files `vi.mock` the module. Recommend queueing a dedicated `sanctuarySave.test.js` mirroring `handleSanctuarySave.test.js` (damage path). Report-only. (run2#3488)
- 📌 Cross-file consolidation candidates from the popupData dedup (own passes): useLoggedDiceRollDamage.popup-data.test.js:206 — "carries the full core popup structure with sane defaults" is now the WEAKER duplicate of handlePlainDamage.popupData.test.js's byte-exact census (consolidate or trim there); :274 — its intercept test lacks the hp bytes the kept superset row asserts (trim candidate); the two files' conflicting "authoritative popup-data lane" ownership claims need reconciling in the same change. (run2#3496)
- 📌 save-variant-clock.test.jsx:197-201 — the real-table no-drain loop (`entryDrainsAtSweepSeam` false ×3 on the produced rounds:2 stamp) is a redundant composition of expirationQueue.test.js:273-307 class-1 ladder proofs given the same test byte-pins the produced stamp; lower priority (5-line loop, not a full render-and-replay). (run2#3491)
- 📌 expirationQueue.test.js:16-17 — stale defer comment: "until:'combat' seam wiring at initiative/rest — MonsterCardModal.paralyzing-breath.test.jsx". That defer was never honored (the file tested the queue function directly, not wiring; the test was removed as redundant in run2#3495) and zoneDurationClock.test.js:21-22 already assigns caller wiring to createCreatureHandlers/initiative/restRules-*. Delete or repoint. (run2#3495)
- 📌 getResistanceInfo (resistancesValidation.js:407) — DEAD EXPORT re-verified (zero consumers outside its own module; already flagged #1916 in the test header). Coupling note: if the source is removed, resistancesValidationInfo.test.js retires with it. (run2#3499)
- 📌 archdruidWildShapeService.js:1 — still carries a legacy `// @improved-by-ai` marker; queue for marker migration in a later pass. (run2#3498)
- 📌 Re-confirmation (dedup — same family as the #342/#343 flush items): resilientSphereHandler.js:48,220,240,244,251,256 pass a 3rd `campaignName` arg to the 2-param `getRuntimeValue` (useRuntimeState.js:141) — silently ignored, benign today, misleading arity; and classRules.test.js's marker line carries trailing prose after the date (the queue builder's regex is substring-tolerant, so it parses — cosmetic only). (run2#3489, run2#3498)

## RUN4 batch #349 flush (2026-12-13, lanes run2#3502-#3516)
- 📌 stoneSkinHandler.js:61,72 — log/popup descriptions HARDCODE "Resistance to Bludgeoning, Piercing, and Slashing damage" even when `damageTypes` is custom (e.g. ['Cold']), so the log/popup text misreports the actual granted resistance. Cosmetic; current tests honestly pin the hardcoded string. (run2#3506)
- 📌 useComplexSpellHandlers.js:126 — `handleAnimalShapesBeastConfirm` passes `spell: getPending('animalShapes')?.spell`, which is ALWAYS undefined at that point (pending is cleared by `createConfirmHandler` at the target-confirm seam, useConfirmableFlow.js:219-223); masked silently by the `spell?.name || ANIMAL_SHAPES_SPELL_NAME` fallback at animalShapesService.js:61 — output identical, but the argument is dead/misleading. Report-only. (run2#3505)
- 📌 Cross-file comment/citation cluster (comment-only, fold into the next sibling passes): MonsterCardModal.adult-white-fp.test.jsx:11 + ancient-black-fp.test.jsx:12 cite frightfulPresenceService.test.js:147-172/:174-221 — stale after the run2#3503 restructure (the cited subjects remain covered; rewrite to subject-based references without line numbers); concentrationBackstopDrainMatrix.test.js:41 — stale delegation comment "sub-minute class-1 no-seam controls → parkedSitesG3DrainMatrix.test.js" (the trimmed G3 no longer has a standalone one; G2 already contains its own bladeWard sub-minute control at :172-192 — repoint there); SpellDetailPopup.pactMagicNotice.test.jsx:118 — test named "non-ladder spell paid from a higher slot stays silent" is misleading (fixture has a level-1 ladder, silenced by the !isUpcastable gate, never reaches getPactMagicEffectiveCastCopy — rename to reflect the upcast-gate behavior it actually proves; no removal recommended). (run2#3503, run2#3507, run2#3509)

## RUN4 batch #350 flush (2026-12-13, lanes run2#3517-#3531)
- ZERO source bugs this batch — a clean sweep (every lane verified source behavior against its pins; the only findings were test-side vacuity fixes already applied in-lane).
- 📌 Stale header pointers (comment-only): encounterToInitiative.join-write-failure.test.js's header cites "joined-row-ack-window" for the false-throw/companion-shape pins — the false-throw now lives in party-fanout/join-race; encounterToInitiative.test.js ~:277 cites "joined-row-ack-window.test.js" for companion-row pins — now encounter-seam/party-fanout. Update both in their next passes. (run2#3521)
- 📌 Coverage gap (pre-existing, optional): the LOAD lane's stampAuditText funnel is asserted nowhere — only the join lane's is (encounter-seam.test.js:104 + the joined-row-ack-window E2E). One assertion would give funnel parity on both lanes. (run2#3521)
- 📌 Indoor-twin parity candidate: src/components/map/hooks/useMapLoader.save-failure-retry.test.js carries the same 7-test structure as the hex-map file trimmed in run2#3525 — the identical consolidation (fold console-dedupe into the ladder test; merge the three 4xx tests into one sequential test; add the transient SAVE_FAILED_COPY wiring assertion) brings it to 4. Queue when its turn comes. (run2#3525)
- 📌 Optional: useTravelManagement.quiet-cancel.test.js could add travel-dailyBudget survival to its exit census (now pinned in arm-budget for the arm seam; no action required). (run2#3526)

## RUN4 batch #351 flush (2026-12-13 FINAL, lanes run2#3532-#3540)
- ZERO source bugs this batch — the queue closed out clean (the final batch's only findings were test-side vacuity fixes already applied in-lane; run2#3532's file deletion was a vacuous-placeholder retirement, not a defect).
- 📌 spellPreparationService.resource-flow.test.js (:81-96) + spellPreparationService.uncovered.prepareSpellCast.test.js (:131-138): their `useRuntimeState` mocks OMIT `claimOncePerRoundLatch`, so their LIST-backed free-cast tests pin the claim-skip only implicitly (a stray claim would TypeError today). If someone "completes" the mock later, the safety net vanishes silently — add an explicit `expect(claimOncePerRoundLatch).not.toHaveBeenCalled()` (or an intentional-omission comment) in each. (run2#3535)
- 📌 Deletion note (orchestrator record, not a defect): HexMap.travel-event-prose.test.jsx was DELETED in run2#3532 as a vacuous placeholder — the repo total test files drop 3686 → 3685; the queue builder counts existing files only, so it never re-queues. Its coverage lives in HexMap.travel.test.jsx, HexMap.additional.test.jsx, travelEventProse.test.js, and useTravelManagement.combat-event-prose.test.js (all verified strongest-version homes). (run2#3532)

## RUN5 batch #352 flush (2026-12-15, lanes run2#3541-#3555)
- ⚠ protectiveFieldHandler.js:22 — `_trackedResources?.[usesKey]?.max || 6` resurrects an explicit max:0 pool (sibling guardedMindHandler treats maxUses<=0 as refusal and its test exercises a max:0 fixture). Adjudication: reachability of an explicitly-zeroed shared psionicEnergy pool. (run2#3550)
- ⚠ protectiveFieldHandler.js:23 — `Number(getRuntimeValue(...) ?? defaultMax)` lacks the Number.isFinite guard used by guardedMindHandler.js:28-31 resolveUses; a non-numeric stored value yields NaN, `NaN <= 0` is false, activation proceeds and writes NaN as the use count. Same guard-family as the 🔴 tempHpBuffHandler.js:71 item. (run2#3550)
- 📌 oncePerTurn.js:70-71 — checkOncePerTurnWithSkip passes campaignName as a 3rd arg to getRuntimeValue(characterKey, propertyName) (useRuntimeState.js:141 takes 2) — silently ignored, harmless dead weight; checkOncePerTurn:34 correctly omits it. Dead-arg family member (cf. run2#3489 note). (run2#3555)
- 📌 useWizardAbilities.js:126 — hardcodes maxPoints = 27 while validation reads total_points from rules data; all disk rulesets are 27 so behavior matches — latent divergence only if a future ruleset changes the budget. (run2#3554)
- 📌 Cross-file trim candidate: stalkersFlurry.test.js:363-396 — the "canonical object-stamp round-trip" describe duplicates mark/block/re-arm/skip/clear integration now covered at module level in oncePerTurn.test.js + oncePerTurn.clearCombatLatches.test.js; its header already defers helper-internal bytes to oncePerTurn.test.js. Trim to a lane-only smoke when that file comes up. (run2#3555)
- 📌 Optional assertion: MonsterCardHelpers.slowed-clauses.test.js — Psychic Shatter's REAL save_effect ("Failure: Stunned until the end of its next turn. Success: Half damage and no Stun.") parses to null (parser over-match control on the actual mis-route row; the existing byte-inert test uses a synthetic string). (run2#3553)
- 📌 buffHandler.js:407,728 — addEntry called without timestamp unlike sibling call sites; benign by design (server/routes/log.js:108 stamps timestamp: Date.now() server-side). Noted, no action. (run2#3542)
- 📌 confirmPsychicWhispers hardcodes "within 35 feet" in log/popup copy rather than reading auto.range — copy matches authored data, no behavioral defect. Noted, no action. (run2#3543)
- 📌 bastionOfLawHandler.js:69 (run2#3556, stop-session flush 2026-12-15) — leftover debug logging: unconditional `console.error('[bastionOfLaw] handleApply called', {...})` fires on every apply. Tidy-up; remove when the file is next touched. (run2#3556)
