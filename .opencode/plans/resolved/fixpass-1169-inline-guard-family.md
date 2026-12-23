# Fixpass #1169 — S103: the W13=A INLINE-guard adjacent family (Class C, census-first)

LEAF EXECUTOR record, 2026-12-22. Queue source: `.opencode/plans/test-maintain-bugs.md`
line 72 (S103), surfaced by #1163 F-1 (the four INLINE-guard files #1157's census grep
missed — the grep targeted the hoisted `return refuseMissing\w*Duration\(` shape; these
four carry INLINE `logFeatureRefusal` guards inside handle()). Doctrine (verbatim
inheritance): `refusalLog.js` :7-8 (developer data-hole guards stay console-only) +
:13-14/:44 (the hardcoded "Nothing spent." tail is TRUE only PRE-spend) + the #1119/S66
doctrine + #1157 O-1 (re-shape-once is safe — console-only is NEVER a false claim) +
the #1163 S98 template (logFeatureRefusal block deleted; console.error byte-identical;
popup tail `. Nothing spent.` → ` — zero writes.`; docblocks cite the post-spend
doctrine; orphan-import cleanup per file). Reference shapes: the 17 landed S98 family
guards + #1153's `refuseMissingStoneSkinDamageTypes`.

## 0. Fences honored

TOUCHED (exactly): `armorOfAgathysHandler.js` + `.test.js`,
`guardianOfFaithHandler.js` + `.test.js`, `faithfulHoundHandler.js` + `.test.js`, and
this plan file. `reactionDebuffHandler.js` + its tests = READ-ONLY (its #1141/#1147
landed-uncommitted pins are CONTROLS — verified via git status: that file carries
uncommitted landed work, the three reshaped files were clean at HEAD). NOT touched:
#1167's set (attackRollPostDamage/useModalHandlers/useAttackDamageResolution/
attackRollDamageCalc — IN FLIGHT), #1168's set (fiendishResilience/elementalAffinity/
useCharActionsAutomation/SingleResistanceSelectionModal/ElementalAffinityModal/
MonsterCardHelpers — IN FLIGHT; useCharActionsAutomation.js was READ for the lane proof
only), the 17 S98 family files (READ-ONLY template references), the #1153/#1157 landed
four, the attack-lane files, `public/campaigns/**` (never).

## 1. THE CENSUS MAP (recorded BEFORE any edit — census-first law)

### 1a. Inline-guard locations (current bytes, pre-edit)

| File | Guard | Line (pre-edit) | Reason token | Popup tail |
|---|---|---|---|---|
| buffs/armorOfAgathysHandler.js | damage-ladder (MA-1215) | :92-106 | damage_ladder_unresolvable | `. Nothing spent.` |
| buffs/armorOfAgathysHandler.js | duration (#1078) | :120-134 | duration_missing | `. Nothing spent.` |
| spells/guardianOfFaithHandler.js | slot level (#1076-fu1) | :216-230 | slot_level_missing | `. Nothing spent.` |
| spells/guardianOfFaithHandler.js | damage ladder (MA-1215) | :240-254 | damage_ladder_unresolvable | `. Nothing spent.` |
| spells/guardianOfFaithHandler.js | duration (#1062) | :268-282 | duration_missing | `. Nothing spent.` |
| spells/guardianOfFaithHandler.js | buff faces (#1074) | :300-314 | spell_faces_missing | `. Nothing spent.` |
| spells/faithfulHoundHandler.js | damage ladder (MA-1215) | :160-174 | damage_ladder_unresolvable | `. Nothing spent.` |
| spells/faithfulHoundHandler.js | damage_type (#1055) | :188-202 | damage_type_missing | `. Nothing spent.` |
| spells/faithfulHoundHandler.js | duration (#1060) | :217-231 | duration_missing | `. Nothing spent.` |
| reactions/reactionDebuffHandler.js | range (#1141) | :667-668 | range_missing | `Nothing was spent.` (popup copy — TRUE here, see §1c) |
| reactions/reactionDebuffHandler.js | duration (#1147) | :680-681 | duration_missing | `Nothing was spent.` (popup copy — TRUE here) |

Scope note: #1163 F-1 enumerated ALL of these guards per file (armorOfAgathys :92/:120,
guardianOfFaith :216/:240/:268/:300, faithfulHound :160/:188/:217, reactionDebuff
:667/:680) — not just the duration faces. Every one is the SAME row class: a post-press
W13=A refusal row minting the false "Nothing spent." tail at a corrupt-data guard.
Class C (family extension): the adjudicated fix's proven shape applies to identical
instances; restricting to duration-only would leave six byte-identical false claims
beside the reshaped ones. All post-spend guards in the three spell files re-shape.

### 1b. Spend-state proof per production route (verified at current bytes)

**The three spell handlers (armorOfAgathys / guardianOfFaith / faithfulHound) —
handle() is POST-SPEND on EVERY production route:**

1. **Dispatch route:** all three are registered in the automation registry
   (index.js:622-624) AND intercepted by name on the executeSpellCast EARLY chain
   (execution/index.js:1203-1205 → triggerSpellsGz.js:51/71/90 — the LANE GZ legs,
   which synthesize `{type:'armor_of_agathys'|'guardian_of_faith'|'faithful_hound'}`
   and call executeHandler). Both routes run INSIDE executeSpellCast.
2. **The pay-before-execute order:** the sheet lanes enter executeSpellCast only after
   the spend — CharSpells/CharBonusActions (Armor of Agathys is a 2024 BONUS ACTION
   spell → the CharBonusActions lane, the #1163-proven haste shape :377) route through
   gateMetamagic → useMetamagicHandler handleConfirm/handleSkip → prepareSpellCast
   PAYS → onExecute → castAction → runCast charges the classified slot
   (`assertCanAct charge:true`, useSpellCastExecutor.js:61-68 — RE-VERIFIED at current
   bytes this pass) → executeSpellCast → early chain → handle(). The #1163 census
   (§1a, family-wide proof, landed hours ago on the same bytes) applies verbatim.
3. **The one executeSpellCast caller that bypasses runCast:** useCharActionsAutomation.js:609
   (handleDivineInterventionCast). Its picker (divineInterventionHandler.js:55-63)
   admits CLERIC spells ≤ level 5, non-reaction casting times. Disk census:
   Guardian of Faith IS Cleric/Paladin (5e) / Cleric (2024) level 4 "1 action" → the
   Divine Intervention lane CAN route guardianOfFaithHandler.handle(). But that lane
   is ALSO post-spend: onSpellSelected DECREMENTS divineInterventionUses
   (divineInterventionHandler.js:114, `skipSlotCost: true` — the RAW free-spell grant)
   BEFORE handleDivineInterventionCast calls executeSpellCast (:600 → :609). At the
   guard, the feature's use IS spent; "Nothing spent." is a FALSE claim there too.
   (Armor of Agathys — Warlock-only, 2024 — and Faithful Hound — Wizard-only, 5e — are
   NOT Cleric rows, so the DI lane cannot route them; the normal lane already covers
   both.)
4. **No other callers:** grep census — the handlers' other exports
   (armorOfAgathysOnDamageApplied ← applyDamage.js; applyGuardianOfFaithTurnStart ←
   turnStartEffects.js; resolveFaithfulHoundBite ← CharBonusActions.jsx) are SEPARATE
   seams that never touch these guards (the turn-start/bite-lane guards are already
   console-only / the bite lane's own houndRefusal channel). handle() itself is reached
   only via executeHandler inside executeSpellCast.

**Verdict for the three spell files: POST-SPEND on every production route → re-shape to
the S98 template (all 9 guards).**

### 1c. The reactionDebuffHandler sub-family — PRE-SPEND-TRUE → KEEP byte-identical

#1163 flagged that the reaction sub-family's spend semantics might differ (a reaction
charges a bucket, not a spell slot). Census at current bytes PROVES the guards at
:667/:680 are genuinely PRE-SPEND on every route:

1. **The internal spend lands AFTER the guards:** reactionDebuffHandler.handle()
   :1221-1224 — `if (outcome.refused) return outcome.response;` BEFORE
   `spendUse(...)`. handleAttacksVsAlly's range/duration guards return
   `refused(infoPopup(...))` → the uses bucket is NEVER touched on the refusal path.
2. **The reaction-bucket charge lands after resolve (#24 owner ruling 2026-12-20,
   W-REACTION):** CharReactions.handleAutomationReaction (CharReactions.jsx:996-1107)
   — the dispatch gate charges NOTHING (:1005 assertCanAct is enforcement-only); the
   popup face charges via `chargeIfResolved(result)` (:1082, :813 — ONLY a
   handler-stamped `resolved: true` marker charges; a refusal carries none → "refusals
   do NOT charge is the DEFAULT by construction"). The refusal popups from
   handleAttacksVsAlly carry no resolved marker → the reaction bucket is untouched.
3. **The only press route is this lane:** routeCtPassiveOrReaction
   (automationRouter.js:54-60) is a UI list-router (pushes the row into
   result.reactions → CharReactions renders it); the PP32 trace in-file
   (:569-570) confirms row → handleReactionClick → executeHandler.
4. The popup copy at :668/:681 is `Nothing was spent.` (distinct from the S98 family's
   `. Nothing spent.` tail) and it is TRUE at both guards.

**Verdict: PRE-SPEND-and-true → KEEP W13=A byte-identical per the #1157 §4 precedent
(recorded here; the #1141/#1147 in-file comments already state the pre-spend truth —
"the spend lands in handle() only after this route returns non-refused"). File NOT
edited; its pins are CONTROLS.**

### 1d. Picker consumption census

NONE of the three spell handlers' handle() paths returns a picker (only automation_info
popups — refusal + success). Guardian of Faith's Divine Intervention reachability (§1b
item 3) is a PICKER, but it is consumed upstream of the guards and the lane is
post-spend at the guard — the #1163 SPLIT branch ("real consumed PRE-SPEND picker")
has no instance in this family. No picker re-shape/split question arises.

### 1e. Orphan-import disposition (Class E discipline, per file)

- armorOfAgathysHandler.js: logFeatureRefusal used ONLY at :92/:120 → import :6 DELETED.
- guardianOfFaithHandler.js: used ONLY at :216/:240/:268/:300 → import :10 DELETED.
- faithfulHoundHandler.js: used ONLY at :160/:188/:217 → import :8 DELETED.
- reactionDebuffHandler.js: KEEP (many real pre-spend guards — :577/:585/:597/:667/:680/
  :713/:1172/:1203/:1214; untouched).

### 1f. SCALE-VALVE VERDICT

3 faces re-shaped (9 guards), 1 face KEEP-recorded (2 guards, byte-identical), zero
ambiguous splits, zero pinned-intentional contracts blocking, zero semantics forks, no
feature-sized build. NO PAUSE. No owner short-list gates hit.

## 2. The re-shape spec (S98 template adapted to INLINE guards)

The guards are INLINE blocks (no standalone refuseMissing* function, no call sites), so
the template's "signature → (action)" and "call sites updated" items are N/A; the rest
applies verbatim per guard:
1. **Delete the `logFeatureRefusal(...)` block** (the false post-spend W13=A row).
2. **console.error: BYTE-IDENTICAL** (message + second arg unchanged).
3. **Popup description tail** `. Nothing spent.` → ` — zero writes.`
4. **Guard comments** rewritten to cite the S98/#1169 post-spend doctrine + the
   per-file spend proof (mirroring the landed heroismService.js:27-36 wording).
5. **Orphan imports** DELETED per §1e.
6. Zero writes on refusal stays (validate-first guard already refuses before any store
   write); the refuse itself stays honest (popup remains user-visible).

## 3. Pin flips (9 — every fabrication-blessing pin, strongest form, ZERO deleted-to-pass)

Per reshaped face: `expect(logPoster.addEntry).toHaveBeenCalledWith(… <slug>_refused …)`
(+ the `toHaveBeenCalledTimes(1)` legs) → `expect(logPoster.addEntry).not.toHaveBeenCalled()`
(the guard now writes NOTHING on the refusal path — cast log AND refusal log both
absent; all three test files `vi.clearAllMocks()` in beforeEach → leak-safe); the exact
console.error assertions KEPT (unchanged messages); the popup description assertions
updated to the new ` — zero writes.` copy (armorOfAgathys duration pin is toBe — updated
exact; the toContain('Nothing spent.') pins → toContain(' — zero writes.')). Comments/
titles above each pin rewritten to cite the post-spend doctrine. The reactionDebuff
pins (#1141/#1147) are CONTROLS — untouched.

## 4. Verification (scoped ONLY — orchestrator owns the checkpoint sweep; baseline
## sweep #154 GREEN — 4083 files / 40,518 tests / 0 failed)

- Run 1: the three reshaped handler families (co-located tests).
- Run 2: controls — reactionDebuffHandler families (#1141/#1147 landed pins), the
  #1157/#1163 re-shaped families (heroismService, stoneSkinHandler, + a sample of the
  17), refusalLog family, earlyReturns-generic.test.js canary.
- `npm run lint` (full — foreign in-flight transients reported, not fixed).
- `node .opencode/plans/no-timers-guard.mjs` (no timers added — expect OK).

## 5. Results (landed 2026-12-22)

### 5a. The re-shapes applied (3 faces — 9 guards, the §2 spec, S98 template verbatim)

- **armorOfAgathysHandler.js** (2 guards: damage ladder + duration): logFeatureRefusal
  blocks DELETED; console.error BYTE-IDENTICAL (diff-verified — zero call-line changes);
  popup tails `. Nothing spent.` → ` — zero writes.`; guard comments rewritten to cite
  the S98/#1169 post-spend doctrine + the per-file spend proof; orphan import DELETED
  (Class E — the guard was the sole consumer).
- **guardianOfFaithHandler.js** (4 guards: slot level + damage ladder + duration +
  buff faces): same treatment ×4; orphan import DELETED.
- **faithfulHoundHandler.js** (3 guards: damage ladder + damage_type + duration): same
  treatment ×3; orphan import DELETED.
- **reactionDebuffHandler.js — KEEP W13=A byte-identical** (§1c: the :667/:680 guards
  are genuinely PRE-SPEND on every route — handle() returns refused BEFORE spendUse
  (:1221-1224) and the #24 ruling's chargeIfResolved never charges a refusal). File
  NOT edited; its #1141/#1147 pins ran as CONTROLS in Run 2.

Totals: 9 guards re-shaped, 3 orphan imports deleted, 2 guards KEEP-recorded. The
validate-first refusals, the zero-write guarantees, and the loud console.errors are
UNCHANGED; only the false campaign-log row + the false popup spend-claim are gone.

### 5b. Pin flips (9 — every fabrication-blessing pin, strongest form, ZERO deleted-to-pass)

- armorOfAgathysHandler.test.js ×2 (ladder + duration): `addEntry` row censuses →
  `expect(logPoster.addEntry).not.toHaveBeenCalled()`; the exact console.error
  assertion KEPT; description pins updated (the toBe pin → the new exact
  ` — zero writes.` copy; toContain pins → ` — zero writes.`).
- guardianOfFaithHandler.test.js ×4 (ladder / duration / faces it.each / level it.each
  ×3 cases — 4 pin BLOCKS): the `toHaveBeenCalledTimes(1)` + full-row censuses →
  not-called; description pins → ` — zero writes.`.
- faithfulHoundHandler.test.js ×3 (ladder / damage_type / duration): same treatment.
- Titles + comments above each pin rewritten to cite the post-spend doctrine.
- **Verification:** `duration_missing` + `_refused` row tokens have ZERO live
  references in the three test files (grep-verified — the remaining "Nothing spent."
  strings are doctrine-citation comments only).

### 5c. RAW verification numbers (scoped ONLY — orchestrator owns the checkpoint sweep;
### baseline sweep #154 GREEN — 4083 files / 40,518 tests / 0 failed)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | the 3 reshaped handler families (co-located tests) | 3 | 54 | 0 |
| 2 | controls: ALL reactionDebuffHandler families (#1141/#1147 landed pins incl. attacksVsAlly — the KEEP-face controls) · heroismService · stoneSkinHandler · protectionFromPoisonHandler · protectionFromEnergyHandler (#1153/#1157) · refusalLog · earlyReturns-generic (canary) | 33 | 602 | 0 |
| 3 | adjacent S98 controls: invisibilityHandler · wardingBondHandler · webAreaSaveHandler (#1163 family samples) | 3 | 41 | 0 |

- **`npm run lint` (full): CLEAN — exit 0, zero warnings, zero errors.** The 5 foreign
  errors #1166 reported (SingleResistanceSelectionModal ×2, attackRollPostDamage ×3)
  are NO LONGER PRESENT (the in-flight lanes resolved them) — nothing foreign to report.
- **no-timers guard: OK — 53 timer sites, all benign UI categories** (no timers added).
- git status/diff reviewed: my footprint is EXACTLY the 6 fence files (3 sources +
  3 tests) + this plan file; the reactionDebuffHandler.js + .attacksVsAlly.test.js
  `M` entries PRE-DATE this pass (#1141/#1147 landed-uncommitted — verified in the
  pre-edit git status; untouched).

## 6. Follow-ons triaged per the charter (A/B/C/D/E or owner short-list)

1. **No auto-dispatchable defect classes remain in this family.** All 4 named files are
   closed: 3 re-shaped (Class C complete), 1 KEEP-recorded (pre-spend-true). No new
   instances of the proven false-claim class were found inside the fence.
2. **F-1 (OBSERVATION — no class, no dispatch):** a fleet-wide read-only grep shows
   `logFeatureRefusal` consumers in ~35 non-test files beyond this family. The vast
   majority are the W13=A-INTENDED pre-spend press-refusal family (refusalLog.js:1-8 —
   "resource spent, prerequisite missing, economy exhausted" are the ruling's own
   examples, all pre-spend-true; this pass's reactionDebuff KEEP is the model). No
   post-spend false-claim instance was PROVEN outside the 4 named files, so there is
   nothing to auto-dispatch (charter: instances of a RULED class dispatch; unproven
   candidates do not). If the orchestrator wants exhaustiveness, a spend-state census
   of inline `logFeatureRefusal` guards fleet-wide is the verify task — filed as an
   observation, NOT a queue item.
3. **F-2 (OBSERVATION — candidate defect face, NOT adjudicated here):** the Divine
   Intervention lane spends BEFORE the cast — `divineInterventionUses` is decremented
   in onSpellSelected (divineInterventionHandler.js:114) before
   handleDivineInterventionCast calls executeSpellCast (useCharActionsAutomation.js:
   600→609), and NO refund path exists for a downstream handler refusal (e.g. a
   corrupt-row refusal from one of this pass's reshaped guards — a Cleric ≤ lv5 row
   missing only level/duration passes the DI picker's classes/level filters). This is
   a use-lost-on-refusal face, distinct from the log-honesty class this pass fixed.
   NOT triaged to a class: reachability needs a verify-trace at the 100% bar and the
   refund semantics (should the DI use bounce on a corrupt-row refusal?) is a
   semantics question → **owner short-list candidate** if the orchestrator confirms the
   trace. Files are #1168's fence — filed, not touched.
4. **F-3 (OBSERVATION — Class D cosmetic, owner/orchestrator discretion):** two
   reshaped guards' console.error messages carry a corrupt-row copy fallback —
   `spell.level || 1` (armorOfAgathysHandler ladder message) and `spell.level || 4`
   (faithfulHoundHandler ladder message). The S98 template's console.error
   BYTE-IDENTITY law protected them this pass (changing them would have violated the
   template); they are developer-facing copy only, zero writes. Flagged for the
   cosmetic sweep, not auto-dispatched.
5. **No owner short-list items hit as hard gates.** No semantics fork stopped a face
   (the reaction face resolved by PROOF, not a fork); no pinned-intentional contract
   blocked; no pre-spend consumed picker existed. No Class B (data) candidates — the
   disk rows author the validated faces on both rulesets for all guards (the guards
   are corrupt-only faces; the DI-reachability note in F-2 is the only data-adjacent
   observation and it is a code-face question, not a book-text correction).

