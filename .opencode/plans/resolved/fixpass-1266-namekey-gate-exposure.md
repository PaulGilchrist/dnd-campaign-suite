# fixpass #1266 — S233 name-key gate family exposure census (Class C, #1263 RoE family)

**Queue line:** S233 (.opencode/plans/test-maintain-bugs.md:100) — the name-key gate
family [#1263 RoE shape]. **Method:** census-first, verify-first at current bytes
(every cite re-read — no memory adjudications), book-governs per face, scoped
verification only. **LEAF EXECUTOR** (no subagents). Git read-only. Campaign data
untouched (no server interaction needed).

**VERDICT: CLEAN CENSUS — ZERO-EDIT.** The family is LARGE (48 name-gated functions,
~51 name strings) but the EXPOSURE is SINGULAR: ray of enfeeblement is the only
name-gated face carrying the RoE shape (5e `attack_type:"ranged"` row → 2024-model
save handler), and #1263's validate-first guard is LANDED and verified intact at
current bytes (rayOfEnfeeblementHandler.js:44-54 + pins :638-673 green). Every other
edition-divergent face in the family is either (a) already adjudicated + ruleset-aware
at the handler level (Otto's fix#37 · PWSt #1198 · Forcecage D3=B-then-A · Resistance
B1-3/#1188 · Sleep #1257/#1263), or (b) EDITION-CONVERGENT on the census faces
(attack_type byte · save-vs-attack structure · dc face). No unguarded exposure face
exists → no new guard, no pin, no mutant needed. The gate-level ruleset-awareness
question is reported as owner material WITH THE CENSUS EVIDENCE (recommendation: keep
the gate as-is — the per-handler adjudication pattern holds on all 12 divergent faces);
NOT redesigned here (charter hard gate 5 — shared-lane semantics; #1263 F3 carries it).

---

## 1. Gate census — what routes where (current bytes)

### The cites (verified)

- `triggerSpells.js:346` — `handleRayOfEnfeeblement` — the name-key gate shape:
  `spell.name.toLowerCase() === 'ray of enfeeblement'`, ruleset-blind, forwards the
  disk row to `triggerRayOfEnfeeblement` (service :8) → `ray_of_enfeeblement`
  dispatch → `rayOfEnfeeblementHandler.handle`.
- `execution/index.js:469` — `async () => swallow(await handleRayOfEnfeeblement({...}))`
  — the early service-name chain leg inside `runNoDamagePath` (:401-484).

### The family

48 name-gated `handle*` functions in `triggerSpells.js` (each gates on
`spell.name.toLowerCase() === '<name>'` only — no ruleset/face/dc read at the gate),
exported at :652-702. **Sole consumer: `execution/index.js`** (verified: repo-wide
grep — no other non-test importer). Consumption:

- **43 live in the chain:** 39 via index.js:33 + 4 aliases at :43-46
  (handleHolyAura→`handleHolyAuraTrigger` :480 · handleMassCureWounds :495 ·
  handleFalseLife :507 · handleRemoveCurse :525).
- **5 exports kept byte-stable but UNCONSUMED by the chain** (fix#121(c) orphan-code
  rule, index.js:496-506 comment — "triggerSpells forwarders stay byte-stable for any
  other caller"): handleConfusion · handleHypnoticPattern · handleMassSuggestion
  (the modal legs ride modalSpells.js's handleConfusionEarly/handleHypnoticPatternEarly/
  handleMassSuggestion instead — index.js:32) · handleMassHealingWord ·
  handlePrayerOfHealing (their chain legs were deleted as structurally dead,
  fix#121(c)).
- Name pairs: handleHoldMonster gates 'hold monster'+'hold person'; handleOttoDance
  gates "otto's irresistible dance"+'irresistible dance'; handleResilientSphere gates
  "otiluke's resilient sphere"+'resilient sphere' → ~51 distinct name strings.

### Routing order (the three classes)

`handleGenericAutomation` (index.js:1190) runs BEFORE `runNoDamagePath` (:1241), so:

| Class | Mechanism | Examples |
|---|---|---|
| (a) name gate SOLE path | name in SERVICE_HANDLED_SPELLS (triggerSpells.js:42-71, 17 names) → generic declines → chain leg | RoE · dominate ×3 · crown of madness · tasha's · friends · command · regenerate · otto's ×2 · resilient sphere ×2 · blur · expeditious retreat · animal friendship · hex* |
| (b) generic consumes FIRST | row carries `automation.type`, no `effects.fail/success`, not in the set → executeHandler → HANDLER_MAP → the SAME handler the name gate would reach | 2024 sleet storm (automation ARRAY → :549/:576 both key `sleet_storm*` → handleSleetStorm) · 2024 maze ({type:'maze'} → :535) · holy aura rows BOTH editions ({type:'holy_aura'} → :507) · 5e irresistible dance (ottos_dance → :574) · forcecage · tasha's-adjacent · protection ×2 |
| (c) name gate intercepts | row has NO automation (generic's first condition false) | 5e sleet storm · 5e maze · compelled duel (both editions) · power word stun (both) · PWSt-family no-automation rows |

\* hex: in the set but has NO name gate in triggerSpells.js — rides castHex elsewhere
(index.js comment :348 "castHex :718"); NOT a family member.

Both paths (a/b/c) converge on the same per-spell handler — the census therefore
adjudicates the HANDLER face per spell, which is edition-neutral w.r.t. routing.

### Sibling modal gates (census-adjacent, not re-adjudicated)

modalSpells.js name+dc-proxy gates: sleep (name+`fullSpell.dc` — #1257's dc-removal
made it honest; #1263 §1 face 1) · confusion/hypnotic pattern/mass suggestion
(early variants — rows dc-CONVERGENT both editions: WIS/WIS/WIS — the dc-as-save-proxy
is honest). No new faces; #1257/#1263 controls untouched and green (batch 1 below).

---

## 2. Per-face exposure table — the divergent family (12 faces)

Data rows dumped read-only via node (both files, current bytes — incl. #1257's landed
rows, untouched). Census faces per dispatch: **5e `attack_type` byte** (#1257 §1
adjudication: 5e RoE keeps "ranged", 2024 CoM/RoE nulled) · **save-vs-attack
structure** · **dc face**. Book governs each verdict (web-verified where verdict-
critical: Holy Aura 2014 · Sleet Storm 2014/2024 — cites inline).

| # | Face (spell) | 5e row | 2024 row | Handler face | VERDICT · cites |
|---|---|---|---|---|---|
| 1 | **Ray of Enfeeblement** | `attack_type:"ranged"` (book-true, #1257 §1), NO dc | `attack_type:null` + dc CON | models the 2024 CON-save face ONLY | **EXPOSED (the RoE shape)** — 5e cast got fabricated CON save + 2024 riders + fabricated log bytes. **#1263's guard LANDED + verified intact**: rayOfEnfeeblementHandler.js:44-54 (`if (spell?.attack_type)` → loud console.error + PHB p.269-cited popup, zero writes/prompts — read at current bytes this pass) + pins :638-673 ("census #1263 (F4)" describe — refusal + 2024 control) GREEN in batch 1. **CONTROL.** |
| 2 | **Sleep** | bare no-save (post-#1257: keys end at `subclasses` — no dc/automation) | dc WIS + automation sleep | 2024 WIS-save handler (WIS hardcode :53/:130) | **CONVERGED — honest refusal landed.** Modal gate (name+dc) DECLINES 5e; generic declines (effects.fail guard); handler UNREACHABLE from 5e — #1257 §3 + #1263 §1 faces 1-3. Controls green (earlyReturns-modal.test.js, batch 1). |
| 3 | **Power Word Stun** | NO dc, NO automation | dc CON, NO automation | NO cast save either edition; end-of-turn CON repeat is CON in BOTH books; >150-HP band split by `is2024` | **CONVERGED.** Book: #1198 §1 (web-verified, 7 sources — 2014 SRD: ≤150 stunned + end-of-turn CON; >150 "no effect"; 2024: ≤150 Stunned, >150 Speed 0). Handler ruleset-aware — #1198 LANDED (applyPowerWordOver150/applyPowerWordNoEffect). DC computed from caster (service :7), not the row's dc field. 5e row's missing dc = data-incompleteness (end-of-turn save unstructured) → #1264 lane, report-only. |
| 4 | **Forcecage** | NO dc field; automation DECLARES saveType CHA + saveDc 'spell_save_dc' (#1233 landed) | dc CHA + same automation + ruleset:'2024' | NO cast save either edition; CHA save = teleport-attempt escape gate, book-true BOTH (handler :114-119 cites 5e SRD verbatim); duration/concentration SELECTED from the ruleset disk-row envelope | **CONVERGED — adjudicated + landed.** D3=B-then-A (owner 2026-11-29): 5e '1 hour'/non-concentration vs 2024 'Concentration, up to 1 hour' — handler is per-ruleset via forcecageService (#1365); W17=A (no repeat escape save) + W19=A (teleport gate). B5-13 duration validate (:74-80). |
| 5 | **Holy Aura** | NO dc; automation {type:'holy_aura', duration, auraRange:30} | dc CON + same automation shape | NO cast save either edition (fiend/undead-hit rider only); rider save is **CON in BOTH books**; DC computed from caster (holyAuraService :19) | **CONVERGED (census faces).** Book web-verified THIS pass (5e.tools PHB'14 p.251 + dnd-wiki SRD5 + DDB + FreeVTT + 5e-spellbook, verbatim-agreeing): 2014 "The attacker must succeed on a **Constitution** saving throw or be blinded **until the spell ends**"; 2024 CON, blinded "until the end of its next turn". The CON hardcode (holyAuraDamageService :30-56) is book-true for both editions. 5e row's missing dc = data-incompleteness → #1264 lane. **Rider-face observation → F1** (blinded-duration divergence; 2024 copy hardcoded holyAuraHandler.js:141; addCondition :56 arms NO clock). |
| 6 | **Sleet Storm** | NO dc, NO automation | dc DEX + automation ARRAY (sleet_storm + sleet_storm_area_save, both DEX/Prone) | DEX save-or-prone structure BOTH editions; DC computed from caster (buildSaveDc) | **CONVERGED (census faces).** Book web-verified THIS pass (DungeonLib + 5e.tools PHB'14 p.276 + DDB + dndtoolkit + rollquest, verbatim): 2014 = DEX save → prone + a SEPARATE CON save (vs spell DC) to keep concentration; 2024 = ONE linked DEX save → Prone AND lose Concentration. Handler hardcodes DEX (book-true both) → F2 for the concentration-loss rider. 5e row's missing dc/automation = data-incompleteness → #1264 lane. |
| 7 | **Maze** | NO dc, NO automation | NO dc; automation {type:'maze', range:'60 feet'} | NO save either edition (automatic banishment; escape = fixed DC 20 INT check) | **CONVERGED.** Handler stamps NO saveType AND NO saveDc — B2-3 + D1 pins (mazeHandler.js:111-126: "Do not re-add a fabricated save type/DC"); the 2024 automation divergence routes identically (class (b) generic → :535 vs class (c) name gate → triggerMaze — same handler). |
| 8 | **Otto's Irresistible Dance** | name **'Irresistible Dance'**, automation saveType WIS, NO dc | name **"Otto's Irresistible Dance"**, dc WIS + save-at-cast | **SAVE-STRUCTURE DIVERGENT: 2024 has a cast save, 2014 does NOT** (app 5e desc: the WIS save is the target's ESCAPE ACTION) | **CONVERGED — adjudicated + landed.** fix#37 (owner ruling SESSION 29 wave-77, web-verified 2026-12-20): handler :188 `if (!is2024(playerStats))` → `processOttoDance5eImmediateDance` (:343-416 — NO cast save, immediate dance, escape via te-badge reroll); 2024 keeps the createSaveListener flow. Name divergence handled: service :17 matches BOTH names; gate :231 matches both. |
| 9 | **Compelled Duel** | NO dc, NO automation — but description CARRIES the WIS cast save | dc WIS, NO automation | WIS save at cast — book-true per BOTH row descriptions | **CONVERGED.** Handler's WIS face (compelledDuelHandler :30/:42) matches both books' text. Observations → F5: 5e row's missing dc field = data-incompleteness; 5e row provenance (classes ["Paladin"] level 1 — 2014 spell-list status unverified) = #1264 data lane. |
| 10 | **Crown of Madness** | **ROW MISSING** from public/data/spells.json | dc WIS (post-#1257 attack_type:null) | 2024 WIS-save model | **CONVERGED (UNREACHABLE from 5e).** No 5e row → not on any 5e class list → no 5e disk cast can arm the gate; #1257 §1 verified NO monster row references CoM. Observation → F5: the missing 5e row is a data-completeness question (#1264/owner — 2014 PHB p.158 carries the spell). |
| 11 | **Dominate Monster** | dc WIS + automation `{type:'save_only', saveType:'WIS', effects.fail:[charmed]}` | dc WIS, NO automation | WIS save at cast — convergent | **CONVERGED.** The 5e `save_only` automation is INERT for this row: name in SERVICE_HANDLED_SPELLS → generic declines → name gate (index.js:467) is the sole path; HANDLER_MAP's `save_only` key (:312) never sees it. Observations → F5 (5e row's `save_only` shape = #1264 data lane) + F3 (handler log note :123 stamps the 2024 "target takes damage and succeeds on a WIS save" repeat-save clause onto BOTH rulesets — 2014 text unverified; rider face). |
| 12 | **Resistance** | automation `{type:'resistance_save_bonus'}` (no trigger — #56-migrated, #1188-pinned) | automation `{type:'damage_reduction', trigger:'damage_taken_of_chosen_resistance_type', damageTypes:[11]}` | AUTOMATION-TYPE divergent (save bonus vs damage reduction) — but the GATE is ruleset-aware | **CONVERGED — adjudicated + landed.** B1-3 (owner 2026-12-20) + #1188: gateResistance 5e branch → save_bonus lane → `applyResistanceSaveBonusEffect` called DIRECTLY (useTwoStageHandlers.js:140-145 — NOT a HANDLER_MAP dispatch, so the absent 'resistance_save_bonus' key is irrelevant to the live lane); 2024 → damage_reduction chooser (disk-menu-validated, #1188 HALF 1). Book: PHB'14 p.272 save bonus / PHB'24 p.312 damage reduction — both #1188-verified (10 sources each). Observation → F6: the name-chain leg (triggerSpells :638 → index.js:542) forwards the row automation → executeHandler → HANDLER_MAP MISS → null (index.js:729-731) — a potential no-op/dead face for any cast reaching it outside the gate lane (Class E candidate). |

### The convergent remainder (keep-with-evidence — both rows carry the same face)

see invisibility (temp_buff both) · flesh to stone (CON both) · hold monster / hold
person (WIS both) · banishment (CHA both) · confusion (WIS both — modal leg) ·
hypnotic pattern (WIS both — modal leg) · slow (WIS both) · bane (CHA both) · bless
(no dc both) · beacon of hope (no dc both) · mass suggestion (WIS both — modal leg) ·
suggestion (WIS both) · command (WIS both) · ottiluke's resilient sphere (DEX both) ·
blur (no dc both) · expeditious retreat (no dc both) · friends (WIS both) · animal
friendship (WIS both) · dominate beast / dominate person (WIS both) · globe of
invulnerability (no dc both) · stinking cloud (CON both) · faerie fire (**dc DEX both**
— the row-vs-book question (2014 face save-or-no-save) belongs to #1264's in-flight
fabricated-dc family census, NOT this pass — convergent BETWEEN editions, which is
this census's face) · tasha's hideous laughter (WIS both) · imprisonment (WIS both) ·
mass cure wounds / mass healing word / prayer of healing (no dc / heal shapes both) ·
false life (no dc both) · remove curse (no dc both) · heroism (no dc both) ·
longstrider (no dc both) · spare the dying (no dc both) · enhance ability (no dc both
— #1115 synth retired) · protection from energy / protection from poison (no dc both).

**The `attack_type` census byte:** among ALL ~51 gated name strings, EXACTLY ONE 5e
row carries a truthy `attack_type` — ray of enfeeblement ("ranged"). #1257's
adjudication holds at current bytes (CoM/RoE 2024 rows nulled; 5e RoE kept). The RoE
shape does not recur elsewhere in the family.

---

## 3. Fixes / pins / mutant evidence

**ZERO fixes this pass** — clean census (no unguarded exposure face exists; the one
exposed face is #1263's, landed). Per dispatch: "zero-edit is a valid outcome."

- **#1263 guard verified intact (control):** rayOfEnfeeblementHandler.js:44-54 read at
  current bytes — `if (spell?.attack_type)` → exact console.error + PHB p.269-cited
  popup, before any side effect; the 2024 save-face row passes unchanged.
- **#1263 pins verified green (control):** rayOfEnfeeblementHandler.test.js:638-673 —
  the refusal pin (exact console bytes + popup payload + nine zero-side-effect
  assertions) + the 2024 control pin — both in batch 1 (52/52 green).
- **#1257 pins verified green (control):** earlyReturns-modal.test.js Sleep pins
  (migrated 2024 producer + 5e negative) — batch 1 green.
- **Gate-family census pins verified green (control):** earlyReturns-generic.test.js
  (DECLINED_5E/arms buckets — #1263's post-migration state) +
  earlyReturns-noDamage.arm-reachability.census.test.js (the arm list incl.
  handleRayOfEnfeeblement) + triggerSpells.test.js — batch 1 green.
- **Mutant verification: N/A** — no new guard was added, so there is no new mutant to
  run. #1263's guard was mutant-verified at landing (its record §4: neutering the
  guard reddens exactly the refusal pin, control stays green). This pass's evidence
  is the control battery above (the landed state is green at current bytes).
- **Never-delete discipline:** zero tests deleted, zero tests modified, zero source
  files edited. `git status` shows only PRE-EXISTING working-tree hunks from the
  in-flight lanes (#1264 data files · #1265 · prior passes) — none charged to this
  pass (attribution per #1257 §4 pattern).

### Fence audit

| file | what |
|---|---|
| `.opencode/plans/fixpass-1266-namekey-gate-exposure.md` | this record (the ONLY file written) |

Read-only census (no edits): triggerSpells.js (full) · execution/index.js (chains) ·
modalSpells.js cites · rayOfEnfeeblementHandler.js (+test) · ottoDanceService.js +
ottosDanceHandler.js · forcecageHandler.js · mazeHandler.js · compelledDuelHandler.js ·
sleetStormHandler.js · holyAuraService.js + holyAuraHandler.js + holyAuraDamageService.js ·
powerWordStunService.js (+ #1198 record) · dominateHandler.js (grep census) ·
resistanceHandler.js cites + useTwoStageHandlers.js:120-151 · savePrompt.js buildSaveDc ·
automation/index.js (HANDLER_MAP + executeHandler) · both spells.json data rows (node
dump) · useTwoStageHandlers.js · #1257/#1263/#1198/#1188/#1232/#1233 records.
**Spell/monster DATA rows: untouched** (#1264 in-flight — owns them; #1257's landed
rows read-only). **#1265 lane untouched** (tempTeleportHandler/teleportService/moonlight
fallback — verified NON-OVERLAPPING with every census face's handler file; no face
deferred). **Landed controls untouched** (#1260/#1262/#1263). No timers added. No
campaign data touched (test-campaign not needed — no server interaction).

---

## 4. The gate question (owner material — reported, NOT redesigned)

**Family size:** large — 48 name-gated functions / ~51 name strings, ruleset-blind at
the gate by construction.

**Exposure size (this census's answer): SINGULAR.** 1 of 12 divergent faces was
unguarded-exposed (RoE) — and it is now guarded. The other 11 are adjudicated +
ruleset-aware at the handler level (fix#37 Otto's · #1198 PWSt · D3 Forcecage · B1-3
Resistance · #1257 Sleep) or convergent (Maze · Holy Aura · Sleet Storm · Compelled
Duel · Dominate Monster · CoM-unreachable).

**Recommendation: KEEP the name-key gate as-is.** The census evidence shows the
governing pattern of this codebase is PER-HANDLER edition adjudication (is2024 branch
· disk-row-driven semantics · validate-first refusal), NOT gate-level routing — and
that pattern has held on every divergent face examined. A gate-level ruleset split
would be shared-lane semantics (charter hard gate 5) with no demonstrated need: no
unguarded exposure remains, and every new ruleset-divergent spell in future data work
lands in a handler that the per-face method above already reaches.

**Disposition:** the gate redesign question is NOT a new owner item — it remains
carried under #1263 F3 (the RoE 2014 attack-model owner decision). This record's
census is the evidence base for that decision: if the owner ever rules the gate should
become ruleset-aware (defense-in-depth), the family map in §1 is the worklist; absent
that ruling, keep-with-evidence stands and §2's table is the keep record.

---

## 5. RAW vitest numbers (scoped — never the full suite)

**Batch 1 — controls (RoE guard pins + #1257 Sleep pins + gate-family census pins +
triggerSpells census pins):**
```
 npx vitest run rayOfEnfeeblementHandler.test.js earlyReturns-modal.test.js \
   earlyReturns-generic.test.js earlyReturns-noDamage.arm-reachability.census.test.js \
   triggerSpells.test.js

 Test Files  5 passed (5)
      Tests  52 passed (52)
   Duration  807ms
```

**Batch 2 — investigated lanes (the 12 divergent faces' handler/service tests):**
```
 npx vitest run ottosDanceHandler.test.js forcecageHandler.test.js mazeHandler.test.js \
   compelledDuelHandler.test.js sleetStormHandler.handle.test.js holyAuraHandler.test.js \
   holyAuraService.test.js powerWordStunHandler.handle.test.js \
   dominateHandler.monster.test.js resistanceHandler.test.js

 Test Files  10 passed (10)
      Tests  168 passed (168)
   Duration  965ms
```

**Combined: 15 files / 220 tests / 0 failed.** Zero red at baseline (no migration
owed). **ESLint: N/A** — zero source files edited (this record is the only file
written; plan docs are outside lint scope). **No-timers guard: untouched** (no code
changed).

---

## 6. Follow-ons (report — orchestrator triages at filing per the charter)

- **F1 (report-only — rider face, charter hard gate 4: behavior change not derivable
  from an existing ruling):** Holy Aura blinded-duration divergence. 2014: blinded
  "until the spell ends" (web-verified — 5e.tools PHB'14 p.251 + 4 more); 2024:
  "until the end of its next turn". The handler stamps the 2024 copy for BOTH
  (holyAuraHandler.js:141 popup) and `addCondition` (holyAuraDamageService.js:56)
  arms NO clock on the blinded condition — so a 5e cast's rider never matches either
  book face (2014 wants spell-end tie; 2024 wants a next-turn-end clock). Ruleset-aware
  rider = behavior change → owner triage. NOT the census's enumerated faces (save
  ability CON is convergent — this is why it is report-only, not a guard).
- **F2 (report-only — rider face, same hard-gate class):** Sleet Storm
  concentration-loss rider. 2014: DEX fail → PRONE ONLY + a SEPARATE CON save (vs
  spell DC) to keep concentration (unimplemented in any lane); 2024: ONE linked DEX
  save → Prone + lose Concentration. The handler stamps the 2024 linked face for BOTH
  (sleetStormHandler.js:159/:188/:420/:474/:491 — "Prone and loses Concentration");
  a 5e cast's DEX failure carries a concentration loss with no 2014 book basis.
- **F3 (report-only — rider/log face):** Dominate Monster log note (dominateHandler.js:123)
  stamps the 2024 "…or when the target takes damage and succeeds on a WIS save"
  repeat-save clause onto BOTH rulesets; the 2014 text's carry of that clause was not
  verified this pass (out of the enumerated faces) — book/data verification belongs to
  #1264/owner.
- **F4 (report-only — Class A F2-family, carried from #1263 F2):** service-level DC
  fabrication chains — rayOfEnfeeblementService.js:4 (#1263 F2, carried) ·
  powerWordStunService.js:7 · ottoDanceService.js:20 (all `… || 8 + (proficiency || 2)`)
  — plus the holyAura twins' `8 + playerStats.proficiency` with NO fallback
  (holyAuraService.js:19 · holyAuraHandler.js:85 — NaN when proficiency is undefined,
  B5-13 shape). All out-of-fence (services; no proven exposure face routes a guard
  here — the handlers' DCs resolve from the caster, book-true).
- **F5 (report-only — DATA lane → #1264, in-flight owner of the data rows):**
  (a) Compelled Duel 5e row: missing `dc` field (description carries the WIS cast save)
  + 2014 spell-list provenance unverified (classes ["Paladin"] lv1). (b) Crown of
  Madness: the 5e ROW is missing entirely (2014 PHB p.158 carries the spell) — the
  gate's CoM arm is 5e-unreachable only because the row is absent. (c) Faerie Fire:
  both rows carry dc DEX — the row-vs-book face (2014 save-or-no-save) is #1264's
  in-flight fabricated-dc family census, NOT adjudicated here. (d) Otto's name
  divergence (5e 'Irresistible Dance' vs 2024 "Otto's Irresistible Dance") — the gate
  + service match both names; a data unification is #1264's call. (e) Dominate Monster
  5e row's `{type:'save_only'}` automation shape (inert — §2 face 11).
- **F6 (report-only — Class E candidate):** the name-chain Resistance leg
  (triggerSpells.js:638 → index.js:542) forwards the row automation → executeHandler →
  HANDLER_MAP has NO 'resistance_save_bonus' key → null (index.js:729-731). The live
  5e lane calls applyResistanceSaveBonusEffect DIRECTLY (useTwoStageHandlers:140-145),
  so the leg is a potential no-op/dead face for any cast reaching it outside the gate
  lane — verify-trace at the 100%-sure bar before any deletion (Class E bar).
- **F7 (carried — #1263 F3, no new owner item):** the gate-level ruleset-awareness
  question. This census's evidence (§4): family large, exposure singular, per-handler
  adjudication pattern holds → keep-as-is recommendation; owner material only if the
  owner rules otherwise.
- **F8 (informational — dead-export census):** the 5 unconsumed triggerSpells exports
  (confusion · hypnotic pattern · mass suggestion · mass healing word · prayer of
  healing) are kept byte-stable by the fix#121(c) orphan-code rule — recorded here so
  a future Class E sweep does not re-derive the trace (their chain legs were deleted
  as structurally dead; the modal/healing lanes ride modalSpells.js + their own
  services).
