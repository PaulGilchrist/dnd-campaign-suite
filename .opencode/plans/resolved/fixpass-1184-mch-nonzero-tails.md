# fixpass #1184 — S114: MonsterCardHelpers non-zero default tails (`|| 2` / `|| 5` / `|| 10` / `|| 1`) census

LEAF EXECUTOR record, 2026-12-22. Queue source: `.opencode/plans/test-maintain-bugs.md`
(S114 — the #1174 follow-on #3, Class A candidate). Template: #1174[S107]'s
validate-first gate-leg shape (the `|| 0` round-latch census) + #1168[S68]'s
honest-absence validator shape (the Split damageTypes census). Governance: the
standing no-fallback law (charter Class A — B5-13) + the #1174 families 2–6
evidence pattern (producer trace per face → guard corrupt-only / report
load-bearing) + the #1170 fixture-launder lesson (S49 discipline).

## 0. Fences honored

TOUCHED (exactly): `src/components/encounter/MonsterCardHelpers.js` + its 5
co-located test files (gated-reaction / ma1170-shield-reaction / split /
portent-reaction / infernal-wound) + this plan file.
NOT touched: the two wound-CONSUMER hook test files (saveProcessing.infernal-
wound / useLoggedDiceRollEventHandlers.infernal-wound — ran as controls, disk
rows carry every key), ma1203-mummy-lord-whirlwind.test.js (parry-row control —
its :71 comment "silent default is 2" is now stale but its pins do not flip →
out of the "pins must flip" fence; noted §7.5), helpers.js /
helpers-magicMissile.test.js (buildShieldBuff byte-shape cite comments + manual
stamp construction — ran green as controls), the services/encounters/ sibling
files (#1174 §7.1's Class C family — separate dispatch), #1182/#1183's
in-flight lanes (faithfulHound / wizard handlers — `git status` shows them
dirty; read, not touched), public/data/** (READ-ONLY census source),
public/campaigns/** (never). MonsterCardHelpers.js carries #1138/#1142/#1152/
#1158/#1160/#1168/#1174's landed-uncommitted edits — read at CURRENT bytes, NOT
attributed, NOT reverted (same discipline as #1170/#1174). Git read-only; the
full suite NOT run (orchestrator owns the checkpoint sweep; #1174 baseline
sweep #154 GREEN 4083/40,518/0).

## 1. Root cause

Six fabrication tails in MCH survived the `|| 0` retirement (#1174) because
they are NOT `|| 0` coercion gates: each silently launders a missing/corrupt
row key into a book-true literal (`|| 2` / `|| 5` / `|| 10` / `|| 1`) — the
exact class #1142/#1152/#1158/#1168 retired for damage-type/trigger strings
("a book-true literal is still a fabrication — the Death Ward lesson"). A disk
census proves every consumed value is AUTHOR-PRODUCED: all 14 parry rows
author per-row `acBonus` (2/3/4/5/6 — there is no single RAW default to launder
toward), all 3 shield rows author 5, both Split rows author `minHp: 10`, the
Elemental Cultist row authors `tempHp: 10`, the sole infernal_wound row
authors `wound_expires_minutes: 1`, and the portent round rides the producer
`readGatedReactionContext` `Number(cs?.round ?? 1)` which hands a FINITE round
on every healthy face (#1174's census trace). Every guarded face is therefore
CORRUPT-ONLY: the tail fires only on a row/store hole no authoring path
produces, and what it writes is game state (AC buffs, a THP grant, a wound
expiry, a pool stamp).

## 2. Verify-first + the producer trace (the census's spine)

- Grep at current bytes (`\|\|\s*[1-9]` + string-literal tails): 11 numeric
  tail lines; the named family (`|| 2` / `|| 5` / `|| 10` / `|| 1`) = 7 faces
  (§3 rows 1–7). Line cites drifted from #1174's adjacent list (:1923→:1974
  parry, :2031→:2090 shield, :2130→:2189 split, :2349→:2424 EA, :3536→:3635
  portent stamp, :3538→:3637 portent threshold) — #1174's own landed edits
  shifted them; the census ran at CURRENT bytes.
- Disk census (READ-ONLY, monsters.json, python walk over all 636 monsters):
  parry effect rows ×14 — every one authors `automation.acBonus` (Bandit
  Captain 2 / Death Knight 6 / Aspirant 4 / Drow Elite 3 / Erinyes 4 / Gladiator
  3 / Hobgoblin Warlord 3 / Knight 2 / Marilith 5 / Mummy Lord Whirlwind 2 /
  Nimblewright 2 / Noble 2 / Warrior Commander 4 / Warrior Veteran 2). Shield
  effect rows ×3 (Mind Flayer Arcanist / Noble Prodigy / Quaggoth Thonot) — all
  author 5 (Shield Guardian's `acBonus: 5` rides effect
  `guardian_protection` — the services/encounters/ lane, NOT MCH). Split rows
  ×2 (Black Pudding / Ochre Jelly) — both author `minHp: 10` + damageTypes
  (#1168's census re-confirmed). Elemental Absorption ×1 (Elemental Cultist) —
  authors `tempHp: 10`. infernal_wound ×1 (Bearded Devil/Infernal Glaive) —
  authors all three wound_* keys (1d10 / 1 / 12; monsters.json:9083-9084).
  Cyclops Oracle Portent — authors `recharge: "4-6"` (→ threshold 4 via
  monsterRecharge.js parseRechargeThreshold).
- Consumer traces: parry/shield acBonus rides activeBuffs → consumeParryAcBonus
  / consumeShieldAcBonus (AC re-resolution = game state) + the lastAttack
  `parryAcBonus`/`shieldAcBonus` stamps + spend-log text. Split minHp gates the
  bloodied leg of the trigger evidence. EA tempHp rides `setTempHp` (a real THP
  grant) + the temp_hp log row + popup text. The portent pool `round` field is
  write-only GM-advisory metadata (repo-wide grep: PORTENT_POOL_KEY read only
  by the resolver's own append + the co-located test) — but the census guards
  it anyway: a silently laundered stamp is the same no-fallback violation
  regardless of consumer severity, and the guard costs one finiteness leg.
- Guard idiom (landed, per #1174): validate-first + loud `console.error` (the
  gate's own MA-lineage tag) + honest refusal via each lane's PRE-EXISTING
  refusal transport (gate `{ok:false, reason, message}` → the resolver's
  `!gate.ok` log-and-return leg; split → the existing 'trigger' refusal; wound
  → the parser's null contract; portent → `buildPortentRefusalLog` +
  `{ok:false}`). ZERO writes on corrupt faces (the refusal precedes every
  setRV/log spend — CLA-361 ordering, verified per resolver). Finite healthy
  faces byte-identical (the guard passes every authored value through
  unchanged); the full healthy-face truth tables ran as unedited controls.
- Guard set per numeric face = EXACTLY the tail-firing set: non-finite
  (undefined/null/'abc'/NaN) OR 0 — the values `n || default` launders.
  Negative faces pass through byte-identical (the tail never fired on them —
  out of this family; recorded as observations, not adjudicated). Round 0 in
  the portent face is a LEGITIMATE face (#1174's berserk round-0 control) —
  only non-finite refuses there; the 0-face now stamps 0 verbatim where the
  tail previously laundered it to 1 (honest pass-through, pinned §5).

## 3. PER-FACE VERDICT TABLE — every tail found

### The named family (`|| 2` / `|| 5` / `|| 10` / `|| 1`) — 7 faces

| # | Face (census line @ current bytes) | Tail | Producer | VERDICT | Evidence |
|---|---|---|---|---|---|
| 1 | `parseExhaustionLevelClause` level (:202) | `\|\| 1` | regex `gains? (\d+) exhaustion levels?` capture | **KEEP** (report) | Provably NO-OP: the regex guarantees a digit string; the only falsy digit is '0' → `Math.max(1, 0 \|\| 1)` = `Math.max(1, 0)` = 1 — the tail cannot change ANY output (huge digit strings → Infinity, truthy, unchanged). Zero fabrication surface. Untouched. |
| 2 | `parseInfernalWoundClause` expiresMinutes (:374 → guard now :384) | `\|\| 1` | disk row `wound_expires_minutes` — the SOLE infernal_wound row authors 1 (monsters.json:9083) | **GUARD** | Corrupt-only. Bare/corrupt row → the WHOLE clause refuses to arm (null = the parser's refusal transport — consumers treat null as "no wound clause") + loud console.error `[MA-0367]`. Zero writes. The fabrication-blessing pin flipped (§5). |
| 3 | `buildParryBuff` acBonus (:1974; gate leg :1994-1998) | `\|\| 2` | disk rows `automation.acBonus` — ALL 14 parry rows author it PER-ROW (2/3/4/5/6) | **GUARD** | Corrupt-only. There is no single RAW default to launder toward (the bonus is row-specific) — the tail fabricated +2 AC game state on a row that never authored it. `parryGate` gains the `acBonus_corrupt` leg + message-map entry; the gate hands the VALIDATED value to `buildParryBuff(lastAttack, acBonus)` (the tail is deleted, not left dead). |
| 4 | `buildShieldBuff` acBonus (:2090; gate leg :2128-2132) | `\|\| 5` | disk rows — ALL 3 shield rows author 5 | **GUARD** | Corrupt-only. The old comment's rationale ("default 5 matches the spell") IS the fabrication — a book-true literal is still a fabrication (Death Ward lesson). Same gate-leg shape; `buildShieldBuff(lastAttack, acBonus)`. |
| 5 | `splitTriggerEvidence` minHp (:2189; validator :2249) | `\|\| 10` | disk rows — BOTH Split rows author `minHp: 10` | **GUARD** | Corrupt-only. #1168's honest-absence shape applied to the SIBLING leg: `resolveSplitMinHp` returns NaN on a corrupt face → the bloodied comparison fails CLOSED through its existing clause (`hp >= NaN` false) → the elemental leg (independently validated) is unaffected → both legs failing rides the existing 'trigger' refusal, zero writes. Loud console.error `[MA-0399]`. |
| 6 | `resolveMonsterElementalAbsorption` tempHp (:2424; gate leg :2478-2484) | `\|\| 10` | disk row — the EA row authors `tempHp: 10` | **GUARD** | Corrupt-only. The grant rides game state (`setTempHp` + the temp_hp log row) — it must never be laundered. `elementalAbsorptionGate` gains the `tempHp_corrupt` leg (validator `resolveElementalAbsorptionTempHp` — null = corrupt); the resolver reads `gate.tempHp` (the tail is deleted). |
| 7 | portent pool round-stamp (:3635; guard :3732-3738) | `\|\| 1` | `readGatedReactionContext` `Number(cs?.round ?? 1)` — FINITE on every healthy face (#1174's trace); corrupt cs.round is a runtime-store hole | **GUARD** | Corrupt-only. The resolver validates BEFORE the roll — the corrupt face rolls nothing, spends nothing, writes nothing (`portent_refused` round_corrupt, the lane's own transport). Round 0 legitimate (stamps 0 verbatim; the tail previously laundered 0→1). Producer-launder faces (absent/nullish cs.round → `?? 1` → 1) are HEALTHY, not corrupt — the e2e pins use exactly the values that survive `??` as non-finite ('abc', stored NaN). |

### Adjacent tails found by the census — OUT of the named family (report, don't touch)

| # | Face | Tail | VERDICT | Evidence |
|---|---|---|---|---|
| 8 | portent spend-log threshold (:3637 → now :3747) `gate.threshold \|\| 4` | `\|\| 4` | **KEEP** (report) | Display-only (log description text). The disk Oracle row authors `recharge: "4-6"` → threshold 4 (truthy) → the tail fires only on a recharge-less/unparseable row; `buildPortentPopupHtml` hardcodes "Recharge 4-6" regardless — flipping the tail would require a semantics ruling on what the log prints for a recharge-less portent row (hard gate 3/4). #1174 family-4 precedent (display-only → REPORT). NOT in the queue's named bracket. |
| 9 | `parseInfernalWoundClause` medicineDc (:375 → now :393) | `\|\| 12` | **KEEP** (report) — Class C follow-on | Corrupt-only (the sole wound row authors 12 — monsters.json:9084) — the SAME object/producer as face 2, but `|| 12` is outside the dispatch's named bracket. The proven shape (face 2's validate-first leg in the same function) applies directly → dispatch-ready Class C auto-dispatch candidate (§7.2). |
| 10 | `parseInfernalWoundClause` bleedDie (:373 → now :391) | `\|\| '1d10'` | **KEEP** (report) — Class C follow-on | Same as face 9 (string tail, same object, same producer; the row authors '1d10'). |
| 11 | `parseAnimalSpiritVariants` fortify tempHp (:308) | `\|\| 20` | **KEEP** (report) | Regex-capture face (`gains (\d+) temporary hit points`): the tail fabricates 20 when a row carries the Fortify header but NOT the THP phrase. Needs its own disk census (does every Fortify-variant row author the phrase?) before a guard verdict — Class A candidate pending census (§7.3). Outside the named bracket. |
| — | :1109 comment (`\|\| 60` success-immunity) | retired | INFO | Historical record of the 2026-11-29 retirement (the census's own template precedent). |

## 4. The fixes applied (6 guarded faces)

Each guard = validate-first + loud console.error (the gate's MA-lineage tag) +
honest refusal via the lane's pre-existing transport + zero writes:

1. **parryGate** — `acBonus_corrupt` leg after the uses check (strictly
   additive: every pre-existing refusal leg keeps precedence); message-map
   entry; the ok-return now carries the validated `acBonus`; `buildParryBuff`
   re-signed `(lastAttack, acBonus)` — the `|| 2` tail DELETED.
2. **shieldGate** — identical shape; `buildShieldBuff(lastAttack, acBonus)` —
   the `|| 5` tail DELETED.
3. **splitTriggerEvidence** — `resolveSplitMinHp(auto)` validator (NaN =
   corrupt; the bloodied comparison fails closed through its existing clause);
   loud console.error at the call site; the `|| 10` tail DELETED. Extracted as
   a helper (the `resolveSplitTriggerTypes` precedent) to keep the function
   under the complexity limit.
4. **elementalAbsorptionGate** — `tempHp_corrupt` leg; `resolveElementalAbsorptionTempHp`
   validator (null = corrupt; extracted for the same complexity reason); the
   resolver reads `gate.tempHp` — the `|| 10` tail DELETED.
5. **resolveMonsterPortentReaction** — finiteness leg BEFORE the roll;
   `portent_refused (round_corrupt)` + `{ok:false}`; the pool entry stamps the
   validated `round` — the `|| 1` tail DELETED.
6. **parseInfernalWoundClause** — corrupt `wound_expires_minutes` (missing/
   non-finite/zero) → the WHOLE clause refuses to arm (null) + loud
   console.error; the `|| 1` tail DELETED. (Sibling tails in the same object —
   faces 9/10 — reported, not silently kept: §7.2.)

Comment hygiene: the stale "silently defaults 2" rationale in
gated-reaction.test.js's parry data-lock header was updated to the fixed
behavior (a row without acBonus now refuses at the gate). ma1203's stale
:s71 comment is out of fence (its pins don't flip) → §7.5.

## 5. Pins (22 added, 1 flipped — strongest form; ZERO deleted-to-pass)

Per #1174's pattern: `it.each` over the corrupt shapes (missing / non-numeric
/ zero) asserting ok:false + the EXACT reason token + the EXACT message +
console.error EXACTLY once with the exact tag string + payload, PLUS one
resolver-lane end-to-end pin per gated face (corrupt row rides the SOLE
producer → ONE `<effect>_refused` row carrying the token + `setRuntimeValue`
NOT called + state `{}` — zero writes).

| File | Added | Flipped |
|---|---|---|
| gated-reaction.test.js | 8 — parryGate it.each ×3 + parry resolver e2e; elementalAbsorptionGate it.each ×3 (corrupt rows keep authored damageTypes so the tempHp leg is the refuser under test) + EA resolver e2e (zero THP grants) | 0 (the :413-420 stale "silently defaults 2" comment updated) |
| ma1170-shield-reaction.test.js | 4 — shieldGate it.each ×3 + shield resolver e2e | 0 |
| split.test.js | 4 — corrupt-minHp bloodied-leg it.each ×3 (bloodied leg refuses, elemental leg stays live) + splitGate corrupt-minHp bloodied press ('trigger' refusal) | 0 |
| portent-reaction.test.js | 3 — corrupt-round resolver e2e it.each ×2 ('abc' + stored NaN — the values that survive the producer's `?? 1`; the payload assertion records that the resolver sees the PRODUCER-converted NaN, unlike the exported gates) + the round-0 legitimacy control (pool stamps 0 verbatim — the mutant that reddens a truthiness guard) | 0 |
| infernal-wound.test.js | 3 — corrupt wound_expires_minutes it.each ×3 → clause null + exact console.error | **1** — the "keys omitted → authored defaults" expect (bare row → full ARMED clause) was the fabrication blessing: removed from the truth-table test (retitled "disk row, overrides normalised"); the face is re-pinned in its strongest form (toBeNull + loud console.error + zero-writes semantics) in the new it.each |

Fixture-launder check (the #1170 lesson): every corrupt pin rides a DIRECT RAW
call/action with explicit corrupt values — no helper default launders the face
before the guard sees it. The portent fixture helper's `cs(round = 1)` default
launders undefined exactly like the producer's `?? 1` — recorded in the pin
comment; the undefined face is a HEALTHY producer face, not a corrupt one.
Control: the full healthy-face truth tables (parry data-lock ×10, shield press
e2e, split truth tables, portent lifecycle, wound disk/override pins, the
#1174 corrupt-round family) ran green UNEDITED.

## 6. Verification (scoped ONLY — the orchestrator owns the checkpoint sweep)

### 6a. RAW vitest numbers

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | the 5 affected co-located files + the 2 wound-consumer hook files (first validation; re-run post-refactor: identical) — SUBSUMED by runs 2+3 | 7 | 104 | 0 |
| 2 | `src/components/encounter/` FULL directory — the MCH family + modal/chip lanes (post-refactor landing state) | 416 | 1846 | 0 |
| 3 | consumer lanes — `src/services/encounters/` + wound consumers + attackPostProcessing.ma1170-shield-consume + canary earlyReturns-generic + helpers-magicMissile (post-refactor) | 119 | 1277 | 0 |
| | **TOTAL (landing state = runs 2+3, disjoint dirs; run 1 subsumed)** | **535** | **3123** | **0** |

Per-file landing counts (run 1 files): gated-reaction 55 (was 47 at #1174 →
+8) · ma1170-shield-reaction 12 (+4) · split 18 (+4) · portent-reaction 8 (+3)
· infernal-wound 6 (+3, net of the migrated flipped expect).

- **eslint (all 6 touched files): exit 0 — zero warnings, zero errors.**
  (First attempt drew 2 complexity warnings — splitTriggerEvidence /
  elementalAbsorptionGate at 16 vs max 15 — fixed by the validator-helper
  extractions §4.3/§4.4, which is also the file's own idiom.)
- **no-timers guard: OK — 53 timer sites, all benign UI categories** (no
  timers added).
- git status attribution: my footprint = MonsterCardHelpers.js + the 5
  co-located test files + this plan file. The other dirty entries
  (test-maintain-bugs.md / test-maintain-gated.md / class-wizard +
  beaconOfHope + faithfulHound handlers / fixpass-1182 / fixpass-1183 plan
  files) are the orchestrator's + #1182/#1183's in-flight lanes — read, not
  touched. MonsterCardHelpers.js's uncommitted diff ALSO carries
  #1138/#1142/#1152/#1158/#1160/#1168/#1174's landed edits (read at current
  bytes, NOT attributed, NOT reverted).

### 6b. Mutant sensitivity (reasoned — pins are strongest-form)

Restore any retired tail → the corrupt rows PROCEED (ok:true / armed clause /
stamped pool entry) → every assertion in that face's pin reddens (ok, reason,
message, console.error count, zero-write state). The portent round-0 control
reddens a truthiness guard (`if (!round)` would refuse the legitimate 0 face).
The wound flipped pin reddens the moment `|| 1` returns (the bare row arms with
a fabricated expiry). Prior live evidence of this family's mutant sensitivity:
#1174's S106 first-attempt failure + #1168's Death Ward lesson.

## 7. Follow-ons (report, don't touch) — triaged per the Defect Class Charter

1. **[Informational — the census's own outcome]** faces 8/11 are display-only
   or census-pending; no dispatch derives from them today.
2. **[Class C family-extension candidate — FILED for the orchestrator] the two
   sibling tails in `parseInfernalWoundClause`'s return object**: `wound_medicine_dc
   || 12` (:393) + `wound_bleed_die || '1d10'` (:391) — corrupt-only (the sole
   wound row authors both), the SAME object/producer as face 2, and face 2's
   validate-first leg is the proven shape applied to identical instances.
   Outside this dispatch's named bracket (`|| 12`/`|| '1d10'` ∉ {2,5,10,1}) →
   filed, not scope-crept. A natural unit-consolidation: extend face 2's leg
   to the whole clause in one dispatch.
3. **[Class A candidate pending census — FILED] `parseAnimalSpiritVariants`
   fortify tempHp `|| 20`** (:308): fabricates 20 when a row carries the
   Fortify header but not the "gains N temporary hit points" phrase. Needs a
   disk census (do all Fortify-variant rows author the phrase?) before a
   guard/keep verdict — same shape as #1174's family-6 disk census.
4. **[Informational — no dispatch] negative numeric faces** (acBonus/minHp/
   tempHp/wound expiry < 0): the retired tails never fired on them (they pass
   through byte-identical, and so do the guards). Whether a negative AC bonus
   / HP floor / THP grant is meaningful row authorship is a semantics question
   (hard gate 3/4) — NOT adjudicated here; no fabrication occurs on these
   faces today.
5. **[Informational — no dispatch] stale comments outside the fence**:
   ma1203-mummy-lord-whirlwind.test.js:71 ("silent default is 2") and
   helpers.js:667's line-cite of buildShieldBuff — both describe the retired
   tail; their pins/behavior are unaffected (disk rows author the keys; the
   magicMissile test constructs the stamp manually and ran green). Out of the
   "test file(s) whose honest pins must flip" fence → reported.
6. **[Informational — re-confirms #1174 §7.1] the services/encounters/ sibling
   round-latch family** (guardian/burst/redirect/jinx `|| 0`): untouched here;
   #1174's Class C filing stands.

## 8. Bottom line

- **S114 LANDED: 6/6 corrupt-only non-zero default tails guarded** per the
  landed idiom (validate-first + loud console.error + honest refusal via each
  lane's pre-existing transport + zero writes; healthy faces byte-identical).
  The census consumed every non-zero tail in the file: 6 guarded (the named
  family minus the provable no-op), 1 KEEP as a provable no-op (exhaustion
  `|| 1` — Math.max-dominated), 4 reported with full producer traces (portent
  threshold `|| 4` display-only; wound siblings `|| 12` / `|| '1d10'` Class C;
  fortify `|| 20` census-pending).
- **Pins: 22 added + 1 flipped (strongest form), ZERO deleted-to-pass** — the
  one flip was the fabrication-blessing pin itself ("keys omitted → authored
  defaults"), re-pinned as exact-null + loud console.error. The #1170
  fixture-launder lesson applied at intake (the portent helper's `round = 1`
  default + the producer's `?? 1` documented; corrupt pins ride raw values).
- **Exclusions honored:** no fence crossed (wound-consumer hook files,
  ma1203, helpers.js/magicMissile, the services/encounters/ siblings,
  #1182/#1183's lanes — all read/ran-as-controls, not touched); campaign data
  untouched; zero data edits; git read-only; the full suite NOT run.
- **RAW: 2 landing-state scoped runs (disjoint dirs) — 535 files / 3123 tests /
  0 failed (416/1846 encounter directory + 119/1277 consumer lanes; the 7-file
  first-validation run is subsumed) · lint: exit 0 zero warnings zero errors ·
  no-timers OK · all controls green unedited.**