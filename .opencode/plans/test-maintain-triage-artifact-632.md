# TRIAGE ARTIFACT — fixpass#632 (read-only ⚠ re-adjudication, 2026-12-18)

> SESSION 23 artifact's 13/13 heads COMPLETE (recorded in bug-fix-handoff-notes.md). This is the
> FRESH ranked dispatchable artifact rebuilt from ALL residual ⚠ lines at CURRENT bytes, per the
> #618 triage discipline. Read-only pass — zero code edits; the only writing is this plan-file
> record. Orchestrator stamps it verbatim.
>
> BOOT STATE: ⚠ 136 open (re-grep `^- ⚠` verified) / 📌 593. SWEEP #116 fired at 6 landings since
> #115 (baseline #115 = 3972/37,903/0 stands until #116 records). LIVE CONCURRENCY AT TRIAGE TIME:
> fixpass#633 LANDED mid-triage (06:45–46 tree stamps; the §-residual EASY 2-site line was ITS
> backing line, pruned count-guarded by the lane itself); fixpass#634 (registry-external §-family)
> DISPATCHED + RUNNING. This triage is read-only → zero contamination of either lane.

## COUNTS

- ⚠ before: **136** · after this pass: **136** (ZERO CONSUMED-BY-DRIFT prunes by this pass — see
  the prune evidence table; the §-residual line's prune was #633's own landing record, verified).
- Filings by this pass: **0** (ONE filing gap reported below for the orchestrator to file).
- Net effect of the pass: classification + ranking only.

## IN-FLIGHT (excluded from the ranking — do NOT dispatch, do NOT prune)

- **:1184 registry-EXTERNAL §-sweep family** (#622 f/u 3; monsterGrantReaction.js:80/:86 +
  monsterSelfBuff.js rendered grantDesc cluster + MonsterCardModal.jsx zone-grant + reactionDebuffHandler
  out-of-class note) — **fixpass#634 RUNNING** (with #633's f/u 2 enrichment riding its prompt; the
  #604 precedent: enrichment rides the prompt, the line isn't edited). The line is pruned by #634's
  landing record, not by this pass.

## RANKED DISPATCHABLE ARTIFACT (EASY → LIVE → HARD)

Head format: {line key @ current bytes · file:site · one-line defect · fix idiom · collision pairs}.
Line keys are CONTENT-anchored (the #605 lesson — locate by content, cites drift).

### TIER EASY (small, clear recipes, byte-verified)

1. **:1185 — formula-description #414-class** · `damageReductionHandler.js:430` (executeRedirect
   featureDescription) · modal copy describes the DEFAULT "2 × MA-die + DEX" even for rows with an
   AUTHORED `redirectDamage` (the :418 expression is already read — the copy just doesn't) · #414
   idiom (reactionDamageHandler:1300-1305 landed): the modal copy reads the row's authored
   `redirectDamage` verbatim; flip the copy pins same-change · collision: NONE live — the file carries
   the #615/#623 landed companions (byte-intact; edit ONLY the featureDescription hunk per the line).
2. **:1190 — SleepShakeModal naming divergence** · `SleepShakeModal.jsx:76` (logFeatureRefusal
   featureName: 'Shake Awake' hardcoded) + `:167` (chooser button label hardcoded) vs `:57` displayName ·
   the :50-57 comment's OWN single-source law ("header, chooser button, and the dispatched action name
   all read this one value") is violated at :76/:167 (the :138 header DOES read displayName) — leaning
   DIVERGENCE (a custom feature name wouldn't show in the refusal/label) · trace per the line:
   intentional (factory-default territory) vs divergence → mirror the #484/#625 idiom (interpolate
   displayName) + flip pins; if intentional → zero-edit verdict with evidence · collision: NONE.
3. **:1193 — reactionDamageHandler ||-face** · `reactionDamageHandler.js:1054` ·
   `lastAttack.actualDamage || lastAttack.rawDamage || 0` — the ||-face IGNORES the now-honest 0-actual
   (post-#628): a resolved-0 (resisted/immune) hit falls through to rawDamage → Thought Shield reflects
   PRE-application damage · trace: should a resolved-0 actual now stop the rawDamage fallthrough? If
   yes → honest shape per the #628 family law; if contractually correct → zero-edit verdict with
   evidence · collision: NONE live (gated :373 touches the SAME FILE's resolveSaveBranchTarget region —
   different region; adjacency note only).
4. **:1195 — spellPreparationService ?? 10** · `spellPreparationService.js:1303` ·
   `playerStats.spellAbilities?.saveDc ?? 10` in the concentration lane (applyNewConcentration →
   addConcentration) — trace: is ?? 10 rules-legitimate (a documented concentration-DC default) or a
   fabricated fallback? If fabricated → honest shape per the lane's contract; if legitimate →
   zero-edit verdict with evidence · collision: NONE.
5. **:1187 — Boon intercept ray-stamp asymmetry** · `handlePlainDamage.js:221-225` · the
   Boon-of-Recovery intercept early-return NEVER wraps `withRayReduction` (the 3 sibling stamp sites
   :189/:205/:229 all do, guarded post-#624) — trace: intentional (an intercept is not an attack hit —
   no ray reduction owed?) vs gap (ray-active intercept damage missing its reduction stamp)? If gap →
   mirror the guarded stamp idiom; if intentional → zero-edit verdict with evidence ·
   collision: **handlePlainDamage.js TRIANGLE with :1186 + :1191 — NEVER share a wave.**
6. **:1199 — OUT-OF-GUARD-CLASS model-absence residuals** (#633 f/u 1, NEW) ·
   `targetEffectDefinitions.js` RENDERED descriptions — 7 clauses carrying NO banned vocabulary (the
   #633 falsifier doesn't catch them): lair_spike_growth "(no auto-dismiss-on-recast consumer)" ·
   lair_insect_cloud · lair_mud · lair_volcanic_gas · lair_dream_plane (legacy rounds:2
   nearest-expiry vocabulary — legacy-shape class too) · the "advisory while enforcement is off" /
   "cadence engine-clocked" clauses (fog_cloud/slimy_ground/spectral_eyes/dream_plane) · per-site
   rendered-vs-dev adjudication (#607/#615 discipline): RENDERED player-facing copy → rewrite per the
   register (drop the consumer-absence framing, keep the operational content); LOAD-BEARING HONESTY
   (tells the GM what the engine will NOT do) → keep as a documented conscious divergence per #588 ·
   collision: NONE live (#633's landed hunks byte-intact companions).
7. **:600 — Leading Evasion log-label** (OLDER residual) · `useLoggedDiceRollSaves.js:176` (drifted
   from :190) · logQuickRollEvasion names the chooser-ticked Leading Evasion fold 'Evasion' (BOTH the
   hasOwnEvasion and hasSelectedEvasion arms produce 'Evasion') while the prompt-save lane logs
   'Leading Evasion' (saveProcessing.cla211-leading-evasion.test.js:116) · align the hasSelectedEvasion
   arm to 'Leading Evasion'; check the cla211 pin + any 'Evasion' pins in the useLoggedDiceRollSaves
   tests · CAVEAT: the filing notes the contested label was "deliberately left unpinned" · collision: NONE.
8. **:922 — extractRaceSpells 2024-arm join** (OLDER residual) · `spellValidation.js:59-61` (drifted
   from :79) · the 2024 arm reads array-shaped descriptions raw while the 5e arm joins (the comment
   itself names it a "pinned quirk"; disk-inert today — zero 2024 races carry array descriptions) ·
   make the 2024 arm join for extractor-family consistency (the feat/background extractors always
   join); update the comment; STRUCT-row pin check · collision: NONE.
9. **:674 — 2024.js dead sort comparator** (OLDER residual) · `race-rules/2024.js:66` (getImmunities)
   + `:144` (getResistances; drifted from the filed :136) + UNNAMED sibling `:176` (passiveSenses —
   same pattern, the family grew) · dead sort comparator on STRINGS (`(a.name||'').localeCompare` —
   a.name always undefined → always 0) · REMOVE the no-op comparators (zero behavior change; order
   comes from deduplicateAndSort/insertion order) · FUTURE-FIX CAUTION (the line's own): do NOT
   "fix" to a.localeCompare(b) — that flips the merge test's expected order · collision: NONE live
   (:673 same file is DEFER-theoretical — if both ever dispatch, serialize).
10. **:721 — powerWordStunHandler spread guard** (OLDER residual, Cat2) ·
    `powerWordStunHandler.js:51` · applyPowerWordSpeedZero spreads `getRuntimeValue(...) || []` with NO
    Array.isArray guard while the stunned path (:11-12) guards — a truthy non-array activeConditions
    would spread char-by-char · mirror the :11-12 guard (Cat2 consistency hardening, latent) ·
    collision: NONE.

### TIER LIVE (byte-verified live defects)

1. **:1198 — ElementalAttunementModal DOUBLE-RESISTANCE** (TOP LIVE — live rules defect) ·
   `ElementalAttunementModal.jsx:88/:196/:276` · the modal pre-reduces via
   `computeDamageAfterResistancesWithDetails` then passes `finalDamage` with `ignoreResistance: false`
   → the engine RE-APPLIES resistance (applyDamage.js:1302) → **resistant targets take DOUBLE damage**
   (immunity likewise) · flip to the SaveAttackAoeModal convention (pre-reduced +
   `ignoreResistance: true` — the in-repo honest shape); mutant-discriminating (a resistant target's
   damage halves ONCE, never doubles); scan the ElementalAttunement test lanes · collision:
   ElementalAttunementModal.jsx is also touched by GATED :369 (stranding faces) + report-only
   :1102/:1113/:1114 — those are NOT dispatchable; the ignoreResistance hunks are disjoint from their
   regions (adjacency note).
2. **:1191 — #628-adjacency refusal-fabrication pair** · `handleNpcSaveDamage.js:726`
   (`primaryApplyResult?.finalDamage ?? finalDamage` — the ??-FACE feeding the NPC popup's
   finalDamage/damageApplied:>0 + lastAttack actualDamage; the NPC buildSavePopupData :534-565 itself
   is HONEST) + `handlePlainDamage.js:567-568` storeDamageLastAttack (`actualDamage:
   applyResult?.finalDamage ?? adjustedTotal` + `damageApplied: true` HARDCODED) · same
   refusal-fabrication class as #628's 8 landed sites; #613's honest-null contract makes both
   DISTINGUISHABLE · mirror the landed sites 9-14 shape (`appliedDamage ?? 0` + `damageApplied:`
   engine-processed predicate, never a constant) · collision: **handlePlainDamage.js TRIANGLE with
   :1186 + :1187 — NEVER share a wave.**
3. **:1194 — saveDc 0-collapse write-side + census-adjacent faces** (7 sites, 6 files) ·
   `attackPostProcessing.js:229` (the SOLE attackContext writer — `saveDc || null` collapses an
   authored 0 AT WRITE TIME; #629's site-8 fix is behavior-inert against this writer until the
   write-side stops collapsing 0) + `dispatchers.js:223` + `useAttackDamageResolution.js:59/:515`
   (`src/components/char-sheet/`) + `reaction.js:26/:154`
   (`src/services/combat/automation/automationInfoBuilder/`) + `handleAoeDamage.js:90` · per site:
   does the face collapse an authored 0 (defect → `??` per the #495/#629 idiom) or is 0≡null
   contractually honest at that consumer (zero-edit verdict with evidence)? · collision:
   attackPostProcessing.js is #628-adjacent territory (landed — byte-intact companion discipline);
   no live queue collision.
4. **:1192 — attackRollPostDamage display-literal/sentinel/dead-assignment cluster** (5 faces, per-site
   adjudication) · `attackRollPostDamage.js` · :529 `primaryType = lastAttack?.primaryDamageType ||
   'weapon'` (display literal — is 'weapon' honest for the actual attack shape or a fabrication?) ·
   :293 (drifted from :278) `${lastAttack.damageType || 'weapon'}` in the poison save_result prompt-row
   description · :834 + :125 `damageType || 'same_as_weapon'` sentinel faces (cleaveMastery t4 pins
   :834's sentinel — the pin may make the sentinel CONTRACT; adjudicate against it) · :71 dead
   chosenType assignment (inert — #628 site-6 verdict class; refactor-class cleanup) ·
   collision: **attackRollPostDamage.js ↔ :1197 site 3 — NEVER share a wave** (the line itself:
   "coordinate per live-tree discipline").
5. **:1186 — hp_change refusal-write honesty** · `handlePlainDamage.js:1378` · writePlainHpResults runs
   UNCONDITIONALLY (regardless of applyResult) → a refused hit writes an hp_change row (delta 0 + a
   breakdown entry under the ||-face) — pre-existing honesty question: should a refused hit write
   hp_change at all, or does the log lane want an honest refusal shape? Trace per the lane contract;
   the ||-face sites are #628's landed territory — do NOT touch them ·
   collision: **handlePlainDamage.js TRIANGLE with :1187 + :1191 — NEVER share a wave.**

### TIER HARD (family sweeps / multi-caller propagation)

1. **:1197 — #630 async-propagation trio** (fences dissolved — NOT owner-gated; per-site verdicts
   LIVE from #630) · (1) `giantAncestryUtils.js:76-77` — un-awaited applyDamageToTarget → fallback
   actualDamage + undefined oldHp/newHp to 6 callers (fix needs `async` + await at the 6 callers in
   giantAncestryTraits.js/giantAncestryDispatch.js); (2) `aoeService.js:78` + `:84-86` — pre-resistance
   finalDamage + undefined newHp/damageReduced in AoE results (fix needs `async processAoeNpcs` + the
   caller handleAoeDamage.js:33's sync-spread await + ~10 test files mock processAoeNpcs — the flip
   surface); (3) `attackRollPostDamage.js:193-194` — log row `finalDamage: app?.finalDamage` always
   undefined — ONE-WORD `await` fix designed (handler already async) · the #460 idiom + #630's census
   table are the templates · collision: **site 3 ↔ :1192 same file — NEVER share a wave**; sites 1-2
   are independently dispatchable (disjoint files). Head rank HARD (sites 1-2 dominate).
2. **:1196 — duration-default fleet** (the broader `duration ||` class) · ~40+ filed; THIS PASS'S
   CENSUS found **79 non-'1_minute' duration-default sites** in non-test src (the family has GROWN —
   e.g. automationInfoBuilder/spell.js:215 '1_hour', save.js:204/:279 'Concentration, up to 1 minute',
   psionic.js:52 + core-handlers.js:310 'until_end_of_turn', spiritualWeaponService.js:58,
   heroismService.js:25/:144, holyAuraService.js:10, protectionFromEnergyHandler.js:49,
   protectionFromEvilAndGoodHandler.js:16 et al.) · per-site discipline when dispatched: the #482
   idiom (derive the claim from the SAME parse as the clock; unparseable → NO claim) + the Q8 owner
   ruling (2026-11-29) + per-site data-row evidence (rows authoring a duration → the fallback never
   fires → honest zero-edit; rows NOT authoring → the fabrication class) · #631's 12-site verdict
   table is the template · owner-interest flag recorded (the line's own framing) · collision: NONE
   (the family spans many files; #631's landed hunks are byte-intact companions).

### COLLISION PAIRS (never share a wave — summary)

- **handlePlainDamage.js**: :1186 (hp_change refusal-write) ↔ :1187 (Boon intercept) ↔ :1191
  (storeDamageLastAttack) — a 3-line triangle; three separate waves.
- **attackRollPostDamage.js**: :1192 (cluster) ↔ :1197 site 3 (one-word await) — two separate waves.
- All other heads are mutually disjoint.

## PRUNE EVIDENCE TABLE (this pass)

| Line | Claim | Byte evidence | Verdict |
|---|---|---|---|
| §-residual EASY 2-site (old :1184) | lair_darkness + frozen_grip §-copy | #633 LANDED 06:45-46: lair_darkness description clause dropped (targetEffectDefinitions.js:1323-1325 current), falsifier extended /§\|in-engine\|in this engine\|not parsed/i (test :240), frozen_grip tooltip "(GM-enforced)" (ConditionEffectBadges.jsx:184), pin flipped to not.toContain('§') (ma1012 :111) | ALREADY PRUNED by #633's own landing record — NOT re-pruned here |
| ALL other 135 ⚠ lines | — | every recently-filed line re-verified LIVE at current bytes (sites present, drift re-anchored); no landed-work consumption found | ZERO prunes by this pass |

**Result: ⚠ 136 → 136 (zero CONSUMED-BY-DRIFT prunes by this pass).** The queue is healthy — the
landing lanes have been pruning their own backing lines (verified: #600-#633 backing lines all absent,
anchor greps clean).

## DISPATCH-STAMP-RESIDUE CLASS CHECK (the :1188/#605 lesson)

**CLEAN.** `grep -n 'DISPATCHED as #'` + `grep -n 'DISPATCHED'` on the backlog: ZERO hits — no
backlog line carries a send-time dispatch stamp. The handoff chronicle's 13 "DISPATCHED as #NNN"
stamps (#600-#607, #628-#632 + dispatches) all correspond to LANDED lanes whose backing lines were
pruned by their own landing records — verified via unique-anchor greps (quiveringPalm / pre-Q8 /
per-site-trace-before-fix / REMAINING-families / awakeTargets / comma-glue / rivers-roads-pois /
Channel-Divinity-expended / Stout-Halfling-constant / refusal-copy-family): all clean or benign 📌
hits. No residue to prune.

## FILING GAP (reported for the orchestrator — NOT filed by this pass)

**#605's "LOAD-EXISTING LANE WEATHER TWIN" follow-on**: the #605 landing record in
bug-fix-handoff-notes.md stamps "Follow-on FILED (⚠): the LOAD-EXISTING LANE WEATHER TWIN (narrow) —
applyExistingMap:341's conditional weather set vs the unconditional collections; the A→B switch where
B's doc lacks the weather key leaves A's weather live → a settling PUT could carry it under B's URL;
trace-first (when the key is absent, the conditional's rationale, the honest fix shape)." — but NO
such line exists in the backlog (grep-verified) and NEVER existed in its git history
(`git log -S 'weather twin'` / `'WEATHER TWIN'` → zero commits). The filing silently failed.
**Proposed filing** (trace-first, narrow, outdoor useMapLoader.js): the orchestrator should (re-)file
it as a ⚠ line.

## GATED-ADDENDUM CANDIDATE INVENTORY (owner-hold lines NOT yet in test-maintain-gated.md)

Locate by CONTENT (the numbers are triage-time snapshots). The backlog lines remain authoritative
(they carry their own do-not-dispatch markers).

1. **:47** — #302 f/u (2): `shadowTouchedSpell`/`ritualMasterSpells` feat-granted spell-name fields
   outside the PP71 normalizer's `spells` scope ("collect unless owner rules the extension").
2. **:439** — slasher.js/piercer.js step-test COVERAGE GAP (one of the TWO coverage-gap collect items
   per the SESSION 19 Cat5 ruling "collect for owner ruling" — never extracted).
3. **:1138** — sanctuarySave.js dedicated-test COVERAGE GAP (the SECOND coverage-gap collect item —
   same ruling; never extracted).
4. **:540** — Blindness/Deafness repeat-save-at-turn-end LANE GAP (rules-fidelity feature gap —
   "OUT OF SCOPE, for a future cycle"; Cat3 collect candidate).
5. **:865** — massHealSpellFactory.js selectLawfulTargets (:242-251 current) filters ONLY by range;
   the disk description "no effect on undead or constructs" (spells.json:6967-class) is un-enforced
   (Cat3 rules-fidelity — same class as :347 which was routed COLLECT; creature.type exists so
   enforcement is feasible).
6. **:866** — healService.js undead/construct exclusion ABSENCE (same class/family as :865; one
   ruling covers both).
7. **:60 + :520** — `saveSuccess` second-convention unification census + dead `saveSuccess` RETURN
   fields (owner-call sweep candidates; :520 is the origin filing of the :60 family).
8. **:1061** — MusicPlayer upload-button dead-end affordance (UI-gating design question: hide vs
   label vs status-quo; server 403s non-GM, UI doesn't hide).
9. **:1180** — §70 notes Orcus/Wraith data rows (the line's OWN GATED marker — data-authority;
   extraction gap: never collected into the gated file).

NOTE — already-routed (NOT fresh candidates): :614 TricksterBlessing (referenced in the gated file's
E1/:655 note — compounds with skip→self; coordinate with the E1 adjudication) · :1161 healingWordService
(SESSION 19) · :303/:337/:338/:339/:341/:347/:348/:356/:367/:368/:369/:371/:373/:374/:375/:376/:378/:379/
:380/:381/:382/:383/:393/:395/:396/:398/:406/:413/:416/:563/:583/:589/:607/:620/:628/:651/:671/:749/
:768/:789/:803/:851/:852/:869/:872/:1034/:1079/:1103/:1119/:1128/:1132/:1161/:1164/:1165/:1167/:1168/
:1170/:1171/:1173/:1174/:1177/:1179/:1181 — all already in test-maintain-gated.md (SESSION 18
collection / SESSION 19-23 addenda).

## CAT3 SKIP+COLLECT (ruling-package material — rules-fidelity / data-authority / design-intent)

Already routed: :58 (Earth Genasi) · :59 (resistance-tokenizer) · :243 (Adult Bronze DC) · :347
(Enhanced Unarmed Strike) · :368 (EA player-push GAP) · :371 (designed-immortal dead-hold) · :374 (5e
Paladin CD) · :563 (Heroes' Feast) · :607 (Starry Form) · :628 (vowOfEnmity CD-0) · :671
(prepared-grant phrasing) · :691 (shapechange dead-API) · :749 (SHP dead allowance) · :768 (beholder/
ancient-gold) · :789 (melee max(STR,DEX) no-finesse-gate) · :803 (sleepService 5e charm clause) ·
:851 (Net no-damage) · :869 (empoweredSpell chaMod=0) · :1132 (shieldBash dead branch) · :1179 (Nature's
Sanctuary) · :1181 (barkskin AC floor).
NEW collect candidates: :540, :865, :866 (see gated-addendum inventory items 4-6).

## CAT4 DEFER (fleet-wide architectural / status-quo family)

- **:57** — 144-site client-side timestamp uniformity census (owner-triage class; already gated).
- **:590** — choiceStorage.js:22 dead 3rd-arg — EXPLICITLY SUPERSEDED into the Cat-4
  campaign-scoped-reads refactor (the backlog header :27-32 names choiceStorage.js:22).
- **:1104 + :1115 + :1172** — the dead-3rd-arg / dead-5th-arg family. **:1172 is the AUTHORITATIVE
  record** (the #543 census: 1,532 direct 3-arg sites / 427 files + the orchestrator scope judgment =
  documented status-quo, revisit only if the owner wants a sweep or a lint rule). :1104 (read-side
  fleet line) and :1115 (write-side skipSync sibling) are older filings of the same class — DUP-flag,
  not pruned (nothing landed; the family is status-quo, not consumed).

## DEFER (report-only / latent / unreachable / defensive — no dispatch this wave)

:430 (PolymorphSelectionModal double-dispatch — report-only per #1983 precedent; base-lane turn) ·
:543 (buffAllyHandler latent uses consumption — recipe documented for when a uses-bearing buff_ally
row lands) · :586 (useConfirmableFlow heal-confirm-no-targetName — owner-awareness only,
UI-unreachable) · :612 (auraOfLifeHandler getCombatSummary await — latent, currently harmless) ·
:621 (avengingAngelHandler write race — latent, nondeterministic, no pin strategy) · :642
(initiativeHandler BI spend-before-roll — practically unreachable) · :643 (initiativeHandler max-BI
inconsistency — latent, equivalent for contiguous data) · :648 (animalFriendshipHandler metamagic
threading — prod-unreachable; no test by design) · :667 (healing.js dieType string passthrough —
latent, sole disk row authors numeric 6; Cat2-watch) · :673 (2024.js Object.assign shared refs —
theoretical; transforms-lane guard exists) · :678 (expertise word-number default — latent, no disk
instance) · :690 (polymorphService revert undefined maxHp/ac — defensive-only) · :693 (shapechangeService
maxHp/ac guard inconsistency — defensive-only, same family) · :701 (slowHandler heightenTarget —
prod-unreachable dead threading) · :711 (EyebiteEffectModal isNpc routing — cross-lane observation,
pinned; no fix recipe stated — trace-first collect) · :811 (toppleCleanup guard disagreement — latent,
unreachable, rounds start at 1) · :833 (dragonWings inline match — latent, no producer writes such a
row) · :842 (rules.js legacy-placeholder asymmetry — LOW CONFIDENCE, unverifiable from disk) · :899
(spellLimits null-cap — honestly pinned quirk, production impact limited) · :955 + :1068
(lazyDailyBudget family — report-only pair, exotic trigger; :1068 is the newer filing — DUP-flag) ·
:981 (HexMap3D renderer dispose — minor/theoretical) · :985 (createCreatureHandlers overlay- dead
branch — informational) · :1004 (ClairvoyantCombatantModal hardcoded copy — PINNED AS INTENDED,
product-review flag) · :1069 (LevelUpCelebration copy outside guard — unreachable today) · :1102 (EA
unguarded async surfaces — report-only, same modal family as gated :369) · :1113 (EA map-load catch
abandons — DUP of gated :369 face 2, which owns it) · :1114 (EA non-atomic persist — report-only,
same family) · :1124 (usePoiManagement isRoadConnectable pair-shape — works under current rules,
report-only).

## HELD (browser-verification prerequisite)

- **:558** — POIContextMenu.jsx:104/:113/:304 link-picker geometry — "browser verification needed
  before any fix, existing pin would flip" (the handoff's "sibling baseline-collision line"; the
  handoff cites run2#3236, the line cites run2#2324 — cite drift, same line). NOT dispatchable
  without browser verification.

## DUP FLAGS (orchestrator may merge — NOT pruned; neither side consumed)

- **:356 ↔ :1191 site 2** — handlePlainDamage damageApplied:true hardcode: :356 (gated SESSION 15,
  "owner-intent on the return-value contract", old cite :515) vs :1191 site 2 (storeDamageLastAttack
  :567-568, #628-family honest-null contract). Same defect-site family (popup/return face vs
  lastAttack-store face); the :1191 fix per the landed family law resolves :356's question. The
  orchestrator may merge :356 into :1191 or keep both (they are consistent).
- **:520 ↔ :60 part (2)** — dead `saveSuccess` RETURN fields (same family; :60 is the census line).
- **:651 ↔ :872** — confusion turn-start double-log (run2#2476 vs run2#2860); both gated (addendum 5
  owns the ruling); :651 is the older filing.
- **:955 ↔ :1068** — lazyDailyBudget family; :1068 is the newer filing.
- **:1104 ↔ :1172** — dead-3rd-arg family; :1172 is the authoritative record.
- **:1113 ↔ :369 face 2** — EA map-load abandonment; :369 (gated) owns it.

## PROTOCOL COMPLIANCE

- Read-only: ZERO code edits; the only writing is this plan-file artifact.
- No test suite run (read-only triage).
- Campaign lockdown: test-campaign only (no campaign touched); public/data untouched.
- Prune discipline: count-guarded grep-display-before-sed (no seds needed — zero prunes).
- Stamp-edits: none applied (no line-tail stamps required — the §-residual prune was #633's own).
- IN-FLIGHT marks: :1184 (#634 running) excluded from the ranking; SWEEP #116 attribution noted.