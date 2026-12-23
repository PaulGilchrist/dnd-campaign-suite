# fixpass #1263 — sleepHandler ruleset census + RoE handler 5e modeling (S228)

**Queue line:** S228 — census-first code lanes (test-maintain-bugs.md). Foundation: #1257's landed
data work (record: `.opencode/plans/fixpass-1257-classb-data-candidates.md`).
**Faces:** (1) the sleep lanes' ruleset census at current bytes · (2) the 5e Sleep HP-pool routing
verdict · (3) the RoE handler's 5e modeling vs the 2014 book.

**VERDICT: SLEEP — all CODE faces honest post-#1257 (close-as-record on the cluster-#4
precedent; one stale TEST pin found red and migrated). RoE — LIVE wrong-ruleset arming
confirmed (the name-keyed gate routes BOTH rulesets' casts into the 2024-model handler; a
5e cast got a fabricated CON save + 2024 riders) → bounded B5-13 validate-first refusal
lane LANDED in the handler (mutant-verified); the true 2014 attack model is feature-scale
→ owner short-list. The 2024 controls are untouched and green.**

Method: verify-first at current bytes (every named row + gate + handler dumped pre-edit — no
memory adjudications). Both data rows re-dumped via node (5e Sleep keys end at `subclasses`;
5e RoE carries `attack_type:"ranged"` + NO dc; 2024 Sleep dc WIS + automation/effects.fail;
2024 RoE attack_type null + dc CON). Scoped vitest pre-fix baseline FIRST (found the one red).
Git read-only throughout. No campaign data touched.

## 1. Sleep ruleset census — face-by-face (current bytes)

| # | Face | File:line (read-only) | 5e row face | 2024 row face | Verdict |
|---|---|---|---|---|---|
| 1 | Modal arming gate | `modalSpells.js:167-192 handleSleep` — `fullSpell.name==='sleep' && fullSpell.dc` | **DECLINES** (row has no `dc` post-#1257) | **ARMS** (dc WIS book-true) | honest ✓ — the #1257 dc-removal made the gate's dc-as-save-proxy honest; pinned by #1257's migrated producer pin + negative pin (`earlyReturns-modal.test.js:716/:758`) |
| 2 | Generic dispatch | `triggerSpells.js:513-515 handleGenericAutomation` — requires `automation.type` + no `effects.fail/success` + not in SERVICE_HANDLED_SPELLS | **DECLINES** (no `automation` key at all → gate's first condition false) | **DECLINES** via the `effects.fail` guard (the 2024 lane rides the modal, never the generic path) | honest ✓ — note `'sleep'` is NOT in SERVICE_HANDLED_SPELLS (`triggerSpells.js:42-71`); the effects.fail guard is the 2024 decline mechanism |
| 3 | Handler reachability | `automation/index.js:525` dispatch key `sleep` ← `sleepService.triggerSleep:464` ← `SleepModal.jsx:43` ← modal leg #1 only | **UNREACHABLE** (no dispatch path exists: #1 declines, #2 declines) | reachable, modal-only | honest ✓ — the handler's WIS hardcode (`sleepHandler.js:53/:130`, docstring :79 "for 2024 ruleset") is ruleset-blind but **harmless post-#1257**: it can only ever run for the 2024 row, whose dc_type IS WIS |
| 4 | Save model (WIS) | `sleepHandler.js` — WIS save → Incapacitated staged → turn-end repeat → Unconscious escalation | n/a (unreachable) | book-true (PHB'24: WIS save → Incapacitated → repeat → Unconscious) | ✓ — `isSleepImmune` auto-success gates (trance/exhaustion/type) + ruling-5.7 `isConditionImmune2024` additive gate + W12(a) rules-aware charm clause (`sleepService.js:65-94`) |
| 5 | Duration face | `sleepService.js:162-188 sleepStageSpec` — absent-key default `unconsciousMinutes:1` ⇒ 10 rounds + `until:'combat'`; sweep marker via `sweepClassForRounds` | n/a | 2024 disk duration "Concentration, up to 1 minute" ⇒ 10 rounds — owner duration law (1 round = 6s) ✓; producer-bug bytes throw LOUD (:166-177) | ✓ |
| 6 | Turn-end repeat lane | `navigationHandlers.js:276` → `applySleepTurnEnd` (`sleepService.js:358`) | can never fire (no 5e Sleep can stage — no resolution path) | fires on staged te only | ✓ |
| 7 | Wake lanes | `wakeSleepOnDamage` (applyDamage hook) + `sleepShakeHandler` | n/a | ✓ | ✓ |
| 8 | **The census test pin** | `earlyReturns-generic.test.js:393 DECLINED_5E` | **STALE — RED at current bytes** (see §4 fix 1) | DECLINED_2024 keeps 'Sleep' ✓ (row keeps automation+effects.fail) | fixed |

**End-to-end 2024 verification (the lane consumes its book-true row correctly):** modal arms
(payload carries the full 2024 row + `spellSaveDc`, saveType WIS matching the row's dc_type) →
`SleepModal` target selection → `triggerSleep` (dc coercion ladder, validate-first throws on
missing proficiency/slot) → `sleepHandler` (WIS saves, NPC auto-roll through `rollD20`, players
queued indefinitely — no timers) → `stageSleepTargets` (source-matched ladder, concentration) →
turn-end repeat → escalation on the finite clock. Book-true end to end. ✓

**5e honest-decline verification EVERYWHERE:** modal declines (#1257 negative pin runs green);
generic declines (this census: the row casts bare — zero dispatch, zero writes, the
earlyReturns-generic violation check `:441-443` covers it); handler unreachable (#3); monster
casts route through the same `executeSpellCast` flow → same bare-cast decline (the monster
advisory-log DC is the monster row's OWN save_type per MA-0012 — #1257 F5, monster-lane
question, report-only). No fabricated resolution, no wrong-ruleset arming remains. ✓

## 2. HP-pool routing verdict — CLOSE-AS-RECORD on the cluster-#4 precedent

The census found NO live misbehavior in the sleep lane (all faces above honest). The 2014
HP-pool mechanic (5d8 ascending-HP pool, PHB p.276) remains unimplemented in both lanes
(`sleepService.test.js:20-22` "NOT implemented … grep-clean"). Per the task's governing
precedent (cluster-#4: zone damage — engine has no subsystem → GM-adjudicated + recorded),
this closes as record: **5e Sleep = bare GM-adjudicated cast; the honest end-state #1257
landed.** Implementing the HP-pool model = feature-scale → owner short-list (charter hard
gate 2), NOT a code dispatch. #1257 F1's "ruleset-blindness" concern is demoted by this
census: the handler is unreachable from 5e, so its WIS hardcode is a docstring truth, not a
live face.

## 3. RoE 5e modeling verdict — MIS-MODELED; bounded refusal LANDED

### The live misbehavior (census-proven, pre-fix)

- **Gate:** `handleRayOfEnfeeblement` (`triggerSpells.js:346-354`) gates on NAME only —
  ruleset-blind — and sits in the early service-name chain (`index.js:469`, `swallow`).
  Sole dispatcher of automation type `ray_of_enfeeblement` is `rayOfEnfeeblementService.js`
  (verified: HANDLER_MAP `automation/index.js:589` has no other producer; the service test
  mocks executeHandler). It forwards the disk row (`spell: spell`, service :8) and fabricates
  `saveDc` for rows with no save (`:4` fallback chain).
- **Handler (pre-fix):** models the 2024 face in BOTH rulesets — (a) cast-time CON-save
  prompt (`createSaveListener` saveType CON), (b) success → `disadvantage_next_attack` te
  (the 2024 SUCCESS rider), (c) fail → `ray_of_enfeeble_debuff` te with
  `strCheckDisadvantage` + `rayOfEnfeebleDamageReduction` (the 2024 FAIL riders) +
  end-of-turn repeat-CON-save meta + "must make a CON save (DC X)" log bytes.
- **Net:** a 5e Warlock/Wizard cast of RoE (the spell is on the 5e row's class list) received
  a fabricated CON-save prompt + the 2024 riders + fabricated log/resolution bytes — a
  wrong-ruleset resolution of a spell whose 2014 mechanism is an ATTACK. This is the live
  misbehavior the task's step-3 gate looks for.

### The book (2014 governs the 5e row)

- **2014 PHB p.269** (app's 5e description carries it verbatim, verified at current bytes;
  #1257 §1 multi-source): "Make a ranged spell attack against the target. On a hit, the
  target deals only half damage with weapon attacks that use Strength until the spell ends.
  At the end of each of the target's turns, it can make a constitution saving throw against
  the spell. On a success, the spell ends." — **NO cast save; no success rider at cast;
  the only save is the target's end-of-turn END-the-spell save; the hit rider is HALF
  DAMAGE from Strength weapon attacks** (not disadvantage, not −1d8).
- **2024 PHB p.311** (#1257 §1): CON save at cast; success → Disadvantage on next attack
  roll until start of next turn; fail → Disadvantage on Strength-based d20 tests + subtract
  1d8 from all damage rolls; repeat save at end of each of its turns. — the handler's model,
  correct for the 2024 row (the control).
- The 5e DATA row is book-true (#1257 §1: `attack_type:"ranged"` kept) → the disagreement is
  code-side (data follows the book, code follows data).

### The bounded fix (landed — in-fence, handler-only)

A true 2014 model (spell-attack roll + half-damage-from-Str-weapon-attacks rider + the
end-of-turn END-save) is **feature-scale** (attack-lane integration + damage-calc rider
semantics with no existing te consumer) → owner short-list, not auto. The bounded face per
B5-13 (validate-first + loud console.error + honest refusal, zero writes) mirrors the
#1257-F1 Sleep end-state shape:

`rayOfEnfeeblementHandler.js:25-54` — validate-first guard at the top of `handle()`, before
`buildSaveDc`/`storeSpellLastAttack`/any side effect: a row declaring an attack face
(`spell?.attack_type` truthy — the same byte #1257's data work adjudicated: 5e keeps
`"ranged"`, 2024 nulled it) REFUSES with the exact loud console.error + an honest popup
naming the 2014 mechanic + book cite. Zero writes, zero prompts, zero log entries — the GM
adjudicates. The 2024 row (`attack_type:null` + dc CON) passes unchanged.

Note (recorded, not changed): the refusal popup is DISCARDED downstream
(`triggerRayOfEnfeeblement` doesn't return it; the chain leg `swallow`s at index.js:469) —
the audible faces are the console.error + the absence of any save prompt/debuff + the
generic cast log (index.js:1146, fires before the early chain). Same honest end-state as
5e Sleep's bare cast. The gate-level face (`triggerSpells.js:346` name-key, ruleset-blind;
the service's `:4` dc fallback chain incl. the `|| 2` proficiency fabrication) is OUT of
fence → follow-ons below.

## 4. Fixes / pins / mutant evidence

### Fix 1 — `earlyReturns-generic.test.js` DECLINED_5E pin migration (the sleep-lane census control)

**The one RED at baseline:** #1257's data fix removed the 5e Sleep row's `automation`
markers-only → the row no longer carries `automation.type` → the census classifies it in
NEITHER bucket (consumed needs a dispatch; declined needs `row.automation.type`; the
Symbol/#1206-Stone-Skin precedent in the file's own comment) — but `DECLINED_5E` still
listed 'Sleep'. #1257's §3.7 grep enumerated the 5e-Sleep-reading tests BY NAME and missed
this full-file census. Fence note: this file is the generic routing census that PINS the
sleep lane's membership (both DECLINED lists carry 'Sleep'); the edit is Sleep-pin-only —
flagged here for orchestrator ratification; trivially revertible if ruled out-of-fence.
Fix: removed `'Sleep'` from `DECLINED_5E` + a cite comment (#1257 §3 mechanism, the
neither-bucket rule, the 2024 row's stay). Consumed count 45 UNCHANGED (the row was never
consumed — the generic gate declines it either way; the baseline failure was the declined
list ONLY, proving the consumed face was already consistent).

### Fix 2 — `rayOfEnfeeblementHandler.js` guard (§3) + Fix 3 — pins

- **Refusal pin (strongest form):** exact console.error bytes (full string equality), exact
  popup payload equality (book-cited description), and NINE zero-side-effect assertions
  (buildSaveDc / createSaveListener / storeSpellLastAttack / addTargetResult / setRuntimeValue
  / addEntry / addExpiration / addConcentration / storage.set all `not.toHaveBeenCalled`).
  Pins ride the REAL row shapes (`RAY_5E_FACE = { attack_type:'ranged' }` — the 5e row's
  discriminating byte, no dc key; `RAY_2024_FACE = { attack_type:null, dc:{dc_type:'CON',...} }`)
  because the live caller always forwards the disk row.
- **2024 control pin:** the save-face row passes the guard → rides the full CON-save lane
  (buildSaveDc once + exact createSaveListener args) — no regression.
- **Mutant evidence (guard):** `if (spell?.attack_type)` → `if (false && …)` → the refusal
  pin FAILED (`1 failed | 22 passed` — the control pin stayed green, proving it is
  guard-independent); guard restored → green.
- **Mutant evidence (census pin):** the pre-fix baseline IS the mutant — with 'Sleep' in
  DECLINED_5E the pin FAILED (`expected […(5)] to deeply equal […(6)]`); post-migration
  green. No code mutant needed (the pin tracks the data shape).
- Header docblock of `rayOfEnfeeblementHandler.test.js` extended with the RULESET FACE GUARD
  bullet (live dispatch cites, book cites, the feature-scale owner-lane note).

### Files touched (fence audit)

| file | what |
|---|---|
| `src/services/automation/handlers/spells/rayOfEnfeeblementHandler.js` | the validate-first guard (§3) |
| `src/services/automation/handlers/spells/rayOfEnfeeblementHandler.test.js` | header bullet + 2 pins (refusal + 2024 control) |
| `src/services/rules/spells/spellCastService/execution/earlyReturns-generic.test.js` | Sleep-pin migration (DECLINED_5E, cite comment) |
| `.opencode/plans/fixpass-1263-sleep-roe-census.md` | this record |

**Read-only census (no edits):** modalSpells.js, triggerSpells.js, index.js (chains),
rayOfEnfeeblementService.js + its test, sleepHandler.js, sleepService.js, SleepModal.jsx,
navigationHandlers.js, both spells.json data rows. **Spell DATA rows: untouched** (#1257's
landed work). **In-flight lanes untouched:** #1261 (maneuver executor), #1262 (Inspiring
Leader). **Landed controls untouched:** #1260 batch-2, #1259 CD-lane. Pre-existing
working-tree hunks (per #1257 §4 attribution: #1187/#1233/#1240 + prior lanes) not charged
to this pass. Git read-only (no commit/checkout/stash). No campaign data touched
(test-campaign not needed — no server interaction).

## 5. RAW vitest numbers (scoped — never the full suite)

**Pre-fix baseline (16-file scope: sleep family + RoE lanes + #1257 pins + census controls):**
```
 Test Files  1 failed | 15 passed (16)
      Tests  1 failed | 152 passed (153)
   Duration  1.23s
```
(the one failure: `earlyReturns-generic.test.js:460` — 5e declined list, 'Sleep' stale)

**Post-fix targeted (2 files):**
```
 Test Files  2 passed (2)
      Tests  28 passed (28)
```

**Mutant run (guard neutered — RoE handler file alone):**
```
 Test Files  1 failed (1)
      Tests  1 failed | 22 passed (23)
```
(the refusal pin failed; restored after)

**Post-fix scoped batch (same 16 files as baseline):**
```
 Test Files  16 passed (16)
      Tests  155 passed (155)
   Duration  1.23s
```
(153 baseline + 2 new pins; every #1257 Sleep pin, the sleep family, the staged-breath
lanes, the ma0524 pin, and the 2024 Sleep control green.)

**ESLint:** `npx eslint` on all three edited files `--max-warnings 0` → **clean**.
No timers added (no-timers guard untouched — handler/guard/test edits only).

## 6. Follow-ons (report — orchestrator triages at filing per the charter)

- **F1 (owner short-list, charter hard gate 2 — feature-scale):** the true 2014 RoE model
  (ranged spell-attack roll → hit rider "half damage with weapon attacks that use Strength"
  — no existing te consumer for that semantics — + the end-of-target-turn CON save that ENDS
  the spell, no cast save, no cast-success rider). Until built, 5e RoE casts are the honest
  GM-adjudicated refusal state (this pass). Sibling of #1257 F1 (the 5e Sleep HP-pool
  model) — both are "2014 mechanic unimplemented, honest refusal landed" owner decisions.
- **F2 (Class A candidate, REPORT-ONLY — out of fence):** `rayOfEnfeeblementService.js:4`
  `metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2)`
  — a silent value-fabricating fallback chain: `|| 2` fabricates proficiency, and the whole
  chain fabricates a DC for rows with no save (the handler guard now refuses those rows
  before the DC is consumed, but the service still computes+forwards it). Validate-first
  per B5-13 if dispatched.
- **F3 (report-only):** `triggerSpells.js:346` name-keyed gate is ruleset-blind — with the
  handler guard landed the 5e face is honest, but a gate-level ruleset/face routing (or
  refusal at the gate) belongs with the F1 owner decision (the gate is shared-lane code,
  charter hard gate 5 territory if semantics change).
- **F4 (demoted by this census):** #1257 F1's "sleepHandler ruleset-blindness" — the
  handler is UNREACHABLE from 5e post-#1257 (modal gate + generic gate both decline; the
  dispatch key has no other producer). No code action; the docstring (:79) is already
  honest. The remaining 5e-Sleep gap is purely the unimplemented HP-pool model (= F1 above).
- **F5 (carried, report-only):** #1257 F5 — monster-row generic prose DC on no-save monster
  Sleep casts (monster-lane question, outside this pass's fence).