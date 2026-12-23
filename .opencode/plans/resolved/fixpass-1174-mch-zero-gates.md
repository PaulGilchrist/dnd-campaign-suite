# fixpass #1174 — S107: MonsterCardHelpers sibling `|| 0` coercion-gate family

LEAF EXECUTOR record, 2026-12-22. Queue source: `.opencode/plans/test-maintain-bugs.md`
line 76 (S107 — the #1170 census byproduct, Class C census-first). Template: #1170[S106]'s
NaN-GATE/validate-first shape (monsterSpellReflection.js `spellReflectionGate`). Governance:
the standing no-fallback law (charter Class A) + the #1170 fixture-launder lesson (S49
discipline) + the Defect Class Charter triage-at-filing discipline.

## 0. Fences honored

TOUCHED (exactly): `src/components/encounter/MonsterCardHelpers.js` + its 9 co-located
test files (gated-reaction / hellish-rebuke / ma1354-mind-corrosion /
ma1407-reflexive-antennae / ma1170-shield-reaction / split / heal-reaction /
berserk-lashing / limited-foresight-reaction) + this plan file.
NOT touched: #1171's set (useActionSpellMetamagic.js / MassSuggestionModal.jsx — IN
FLIGHT), #1172's set (CreatureTargetPopups.jsx / ConditionEffectBadges.jsx /
targetEffectDefinitions.js — IN FLIGHT), monsterSpellReflection.js / useCustomHandlers.js /
greaseAreaSaveHandler.js (#1170 landed — read-only template reference),
faithfulHoundHandler.js / symbolHandler.js (S108 queued), spellGates.js (#1143), the
attack-lane files (#1148–#1169), the combat/steps/ deletions (#1149),
2024/classes.json + automations-manifest.json (#1144), both spells.json (READ-ONLY),
spellCalc.js, useSimpleSpellHandlers.js/blessService.js/baneService.js/
passWithoutTraceService.js, the four services/encounters/ sibling files carrying the
same tail (OUT of the MAY TOUCH fence — filed as follow-on §7.1),
public/campaigns/** (never). The MCH file carries #1138/#1142/#1152/#1158/#1160/#1168's
landed-uncommitted edits — read at CURRENT bytes, NOT attributed, NOT reverted (those
pins ran as controls). Campaign data untouched; git read-only (status/diff/log
inspection only); the full suite NOT run (orchestrator owns the checkpoint sweep;
baseline sweep #154 GREEN 4083/40,518/0).

## 1. Verify-first + the producer trace (the census's spine)

- **The SOLE production producer** (the #1170 census byproduct's "dispatcher :2452
  family"): `readGatedReactionContext` —
  `const currentRound = Number(cs?.round ?? 1);` (MCH :2452 current bytes; the line
  number #1170 cited). `cs` comes from `deps.getCombatContext` (production: the
  campaign combat summary). Healthy faces: no combat (cs nullish) → 1; `cs.round`
  nullish → 1 (the `??`); a numeric round → itself. **Every healthy face hands a
  FINITE number.**
- **The corrupt face**: a non-numeric `cs.round` (e.g. `"abc"`) → `Number("abc")` =
  NaN — and `??` does NOT catch NaN (not nullish) → `currentRound` = NaN. The retired
  `|| 0` tail then launders NaN → 0 → `round > 0` FALSE → **the round-latch gate
  SKIPS (fail-open: a second Reaction inside the same round)** → the resolver's latch
  stores the RAW NaN (`setRV(monsterName, latchKey, currentRound, ...)`) → every later
  press: `Number(NaN) === NaN` is never true → **the round gate NEVER fires again for
  that monster (permanent fail-open until the latch is overwritten)**. JSON disk cannot
  persist NaN (serializes to null → `?? 0` → 0 on the next read), so the corruption
  face is a runtime-store hole — exactly the #1166[a] store-poison launder shape #1170
  guarded in monsterSpellReflection.js.
- **Every one of the 12 resolvers gates FIRST** and every `!gate.ok` path logs one
  `<effect>_refused` row + returns `{ ok: false, message }` with ZERO writes (the
  refusal precedes every `setRV` — CLA-361 latch-before-write ordering, verified per
  resolver: counterspell :2864-era, hellish :2989, mind :3088, antennae :3161, parry
  :1955, shield :2057, split :2205, EA :2337, record-only :2819, heal :2645, attack
  :2783, foresight :3641 — all current bytes). The guard's `{ ok: false, reason:
  'round_corrupt', message }` therefore rides each lane's PRE-EXISTING refusal
  transport — log-only row + zero writes, no parallel system.
- The gates are exported but consumed ONLY by the MCH resolvers + the co-located test
  family (repo-wide grep: no other production importer).

## 2. The complete `|| 0` census — every site → what it feeds → producer trace → verdict

Grep at current bytes: 34 matching lines (some carry two `|| 0`s). Six families:

### Family 1 — round-latch gates (12 sites) → **GUARDED** (corrupt-only, fail-open)

`const round = Number(currentRound) || 0;` → feeds ONLY the round-latch comparison
`round > 0 && Number(usedRound) === round` (the 1-Reaction-per-round gate). Producer
trace: §1 — the sole producer is corrupt-only. Verdict: **corrupt-only → guard per
#1170[S106]'s shape** (validate-first finiteness leg + loud console.error + log-only
`round_corrupt` refusal + zero writes; finite faces byte-identical).

| # | Gate (line @ census) | MA lineage | Resolver refusal transport |
|---|---|---|---|
| 1 | counterspellGate :1642 | MA-0013 | counterspell_refused row |
| 2 | hellishRebukeGate :1696 | MA-0329 | hellish_rebuke_refused row |
| 3 | mindCorrosionGate :1774 | MA-1354 | mind_corrosion_refused row |
| 4 | reflexiveAntennaeGate :1827 | MA-1407 | reflexive_antennae_refused row |
| 5 | parryGate :1905 | MA-0341 | parry_refused row |
| 6 | shieldGate :2014 | MA-1170 | shield_refused row |
| 7 | splitGate :2162 | MA-0399 | split_refused row + popup |
| 8 | elementalAbsorptionGate :2307 | MA-0681 | elemental_absorption_refused row + popup |
| 9 | monsterReactionGate :2431 | MA-0006 | `${def.effect}_refused` row (record-only lane) |
| 10 | healGate :2559 | MA-0467 | heal_refused row + popup |
| 11 | attackReactionGate :2698 | MA-0516 | berserk_lashing_refused row + popup |
| 12 | limitedForesightGate :3578 | MA-0548 | limited_foresight_refused row + popup |

(#1170's census byproduct named 10 of these — the "10+" — and monsterSpellReflection's
own gate, already guarded by S106. The two extras this census caught: attackReactionGate
+ limitedForesightGate carry the IDENTICAL tail.)

### Family 2 — storedUses counters (11 sites) → **REPORTED** (load-bearing, #1170 precedent)

`Number((storedUses && storedUses.X) || 0)` → feeds the `used >= limit` gate comparison
(:1646 counterspell, :1700 hellish_rebuke, :1778 mind_corrosion, :1831
reflexive_antennae, :1909 parry, :2018 shield, :2311 elemental_absorption, :2435
def.effect, :2563 heal, :2702 attack) or the display-only remaining counter (:2403
monsterReactionUsesRemaining). Producer trace: the SOLE writers are the resolvers' spend
legs `{ ...storedUses, X: gate.used + 1 }` — `gate.used` rides the same read, so the
stored value is ALWAYS a finite number. The healthy absent-key face is INTENDED default
semantics: first press, `storedUses = {}` → undefined → 0 → `0 >= limit` false →
admitted (zero uses spent). A corrupt stored value would need external tampering — the
writer never writes non-numbers and JSON disk cannot persist NaN. **The #1170 S106
follow-on #3 REPORTED the byte-identical shape at monsterSpellReflection.js:163 (not
flipped)** — same verdict here, not flipped.

### Family 3 — dealt/damage-sum faces (3 lines, 6 `|| 0`s) → **REPORTED** (load-bearing + fail-closed)

`Number(lastAttack.actualDamage ?? ((lastAttack.primaryDamage || 0) + (lastAttack.secondaryDamage || 0)))`
at :1675 (hellishRebukeIdentityRefusal) + :2675 (attackReactionIdentityRefusal) → feeds
`if (!(dealt > 0)) return 'damage';`; :2271 (elementalAbsorptionPendingDamage) → feeds
`gate.pendingDamage` (display-only: the halved advisory text + popup — the ACTUAL halving
rides the canonical resistance pipeline in resolveCreatureDefenses, never this value).
Producer trace: the inner `|| 0` is LOAD-BEARING on the healthy absent-leg face — most
attacks carry NO secondaryDamage (absent → 0 = "no damage from that leg" is the intended
semantics); the `??`/`||` ladder is the lane's own damage-sum idiom (storeCampaignLastAttack
stamps actualDamage on weapon hits via handlePlainDamage; spell legs stamp primaryDamage).
Corrupt face (non-numeric damage fields): NaN → `!(NaN > 0)` → the EXISTING comparison
refuses ('damage' / no-match) — **fail-closed, zero writes, no wrong state** (the message
says "dealt no damage" where the data was corrupt — the state outcome is still the honest
refusal). Guarding would require refusing rows whose legs are LEGITIMATELY absent — the
load-bearing face — or a repair/inference branch (forbidden). REPORTED, not flipped.

### Family 4 — targetAc display faces (4 sites) → **REPORTED** (display-only)

`newAc = (Number(lastAttack.targetAc) || 0) + buff.acBonus` at :1940 (buildParrySpendLog)
+ :1981 (resolveMonsterParry return) + :2044 (buildShieldSpendLog) + :2088
(resolveMonsterShieldReaction return). Feeds: the spend-log message text ("AC X → Y") +
the returned `newAc` display field ONLY — the modal consumer reads `result.popupHtml`;
the actual AC re-resolution re-reads the stored targetAc in the attack lane; the buff's
acBonus rides the buff object (the consume lanes — consumeParryAcBonus /
consumeShieldAcBonus — read the buff, never this value). Producer: storeCampaignLastAttack
stamps targetAc from the attack-resolution lane (the target's AC — finite on every healthy
face). A corrupt targetAc is a store hole; the laundering is confined to the advisory text
with ZERO game-state impact. REPORTED, not flipped.

### Family 5 — counterspell check numerics (3 sites) → **REPORTED** (producer already coerces)

- :1658 `Number(spellLevel) || 0` (resolveCounterspellCheck) → feeds the `level < 3`
  comparison + `targetDC = 10 + level` + returned spellLevel.
- :1662 `Number(abilityMod) || 0` (same function) → feeds `total = d20 + mod`.
- :2863 `Number(deps.spellAbilityMod) || 0` (resolveMonsterCounterspell) → feeds :1662.

Producer trace: the PRODUCTION route always injects the modal's self-coercing producers —
`resolveGatedSpellLevel` (MonsterCardModal.jsx:1907-1914: every branch returns finite —
`Number(...) || 0`, `?? 0`, isCantrip → 0, `spell?.level || 0`) and `monsterSpellcastingMod`
(:1903-1905: `Number(monster?.ability_score_modifiers?.wis) || 0`). The file's own default
producer (:2857 `(la) => Number(la?.spellLevel ?? la?.overchannelSpellLevel ?? 0)`) could
hand NaN from a corrupt `lastAttack.spellLevel` stamp — but the default route is
test/standalone-only (production always injects resolveSpellLevel), and every healthy
stamper self-coerces (useConfirmableFlow.js:340 `pending.spellLevel || 0`). The healthy
`0` face is INTENDED default semantics (cantrip / unstamped → auto-counter per the
CLA-322 shape — the producers deliberately end in `?? 0`/`|| 0`). Verdict: the corrupt
face is unreachable from any production producer → REPORTED, not flipped.

### Family 6 — charge-bonus modifier (1 site) → **REPORTED** (load-bearing, disk-verified absent key)

:735 `Number(cd.modifier) || 0` (buildChargeBonusOffer) → feeds the formula display
(`modifier ? \`${cd.dice} + ${modifier}\` : cd.dice`) + the offer label + the returned
modifier field (display; the GM-adjudication offer — CLA-325 advisory). Disk census
(READ-ONLY, monsters.json): **30 conditional_damage rows — 16 carry NO `modifier` key
at all** (dice-only rows: "2d6 Bludgeoning", "2d4 Piercing", bloodied/half-HP clauses);
14 author it. Absent → undefined → 0 → formula = dice only — the INTENDED semantics
(disk-verified). REPORTED, not flipped (the #1170 `storedUses || 0` load-bearing precedent).

### Adjacent (out of the named `|| 0` family — informational, NOT touched)

- **Non-zero default tails in MCH**: :1923 parry acBonus `|| 2`, :2031 shield `|| 5`,
  :2130 split minHp `|| 10`, :2349 EA tempHp `|| 10`, :3536 portent pool stamp
  `Number(currentRound) || 1`, :3538 portent threshold `|| 4`. NOT `|| 0` coercion
  gates; the disk rows author every consumed value (parry acBonus 2 + shield 5 + split
  minHp/damageTypes + EA tempHp all disk-locked by the co-located pins). They are
  fabrication-tail candidates of the SAME class #1142/#1152/#1158/#1168 retired — a
  SEPARATE census, filed as a follow-on (§7.3), not scope-crept into this dispatch.
- **#1138/#1142/#1152/#1158/#1160/#1168's landed edits** (parseGrappleOngoingDamage
  type leg, hellishRebukeSpec/mindCorrosionSpec/reflexiveAntennaeSpec validate-first
  legs, split/EA damageTypes validators) — read at current bytes as CONTROLS; the
  co-located pins for those passes ran green unedited.

## 3. The guards applied (12 sites — #1170[S106]'s shape, verbatim idiom)

Each gate's `const round = Number(currentRound) || 0;` became:

```js
const round = Number(currentRound);
if (!Number.isFinite(round)) {
  console.error('[MA-XXXX] <Label> — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
  return { ok: false, reason: 'round_corrupt', message: <label>: the combat round is unreadable — nothing rolled, nothing spent. };
}
```

- Message text: the #1166/#1170 "nothing rolled, nothing spent" family wording, per
  gate label. The nine map-owning gates gained a `round_corrupt` entry in their own
  refusal-message map (HELLISH_REBULE / MIND_CORROSION / REFLEXIVE_ANTENNAE / PARRY /
  SHIELD / SPLIT / ELEMENTAL_ABSORPTION / ATTACK_REACTION / LIMITED_FORESIGHT);
  counterspell / monsterReaction (`${def.label}`) / healGate carry the message inline
  (their pre-existing style). attackReactionGate keeps its lowercase-fragment convention
  ('the combat round is unreadable — …' — the resolver's log row carries the name).
- console.error: the S106 tag shape `[MA-XXXX] <Label> — corrupt combat round …` with
  each gate's own MA lineage tag; monsterReactionGate uses the dynamic `def.label`
  (registry 'Feather Fall').
- **Finite faces byte-identical**: the tail was IDENTITY for every finite value (0
  included — `0 || 0` = 0); the guard passes every finite value through unchanged; the
  `round > 0 && Number(usedRound) === round` comparison line is untouched. The berserk
  table's round-0 pin (`currentRound: 0` → latch skipped → ok:true) is a CONTROL that
  stayed green.
- Canonical census comment on counterspellGate (first in file order); the other 11
  carry a 3-4-line family citation (no duplication — code-simplicity law).

## 4. Pins (37 new tests — strongest form; ZERO flipped, zero deleted-to-pass)

Per gated gate: `it.each([NaN, 'abc', undefined])` — corrupt currentRound → `ok:false`
+ `reason:'round_corrupt'` + the EXACT message + `console.error` EXACTLY once with the
exact tag string + `{ monsterName, currentRound }`. Plus ONE resolver-lane end-to-end
pin (gated-reaction.test.js): `makeDeps({ round: 'abc' })` rides the SOLE producer
(`'abc'` is not nullish → `?? 1` does not catch it → NaN) → `feather_fall_refused` row
carrying `(round_corrupt)` + `setRuntimeValue` NOT called + state `{}` (zero writes).

**Fixture-launder check (the #1170 lesson)** — three files' gate helpers LAUNDER
undefined and would have hidden the undefined face:
- hellish-rebuke.test.js:132 `{ currentRound = 2 }` destructuring default → undefined → 2.
- ma1354-mind-corrosion.test.js:83 + ma1407-reflexive-antennae.test.js:117
  `overrides.round ?? 1` → undefined → 1.
ALL corrupt pins ride DIRECT RAW gate calls with explicit values (the three files'
comments record the launder shape + the S49 discipline). The resolver pin's `round = 1`
default launders only undefined — the pin passes `'abc'` explicitly.

Placement: each gate's pin lives in ITS co-located owner file (the file discipline);
gated-reaction.test.js owns the four gates it already owns (counterspell / parry / EA /
record-only) + the end-to-end pin. **No fabrication-blessing pin existed** (grep: no
test passes a corrupt/undefined round expecting proceed — every pre-existing gate call
carries an explicit finite round; the full family ran green unedited as
byte-identity controls, including #1138/#1142/#1152/#1158/#1160/#1168's landed pins).

## 5. Verification (scoped ONLY — the orchestrator owns the checkpoint sweep; baseline
## sweep #154 GREEN — 4083 files / 40,518 tests / 0 failed)

### 5a. RAW vitest numbers

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | gated-reaction.test.js first validation (4 owned gates + end-to-end pin) | 1 | 47 | 0 |
| 2 | the other 8 co-located files (HR/MC/RA/shield/split/heal/berserk/foresight pins) | 8 | 110 | 0 |
| 3 | **MCH full co-located family — the 70-file discipline** | 70 | 426 | 0 |
| 4 | monster-ability consumer lanes (src/services/encounters/monster*.test.js — jinx/guardian/redirect/burst/reflection/abilityUses/recharge/legendary/…) | 77 | 757 | 0 |
| 5 | chip-press consumer + charge-bonus control (MonsterAction.gated-reaction / at-will-chip / MonsterCardModal.charge-bonus) | 3 | 15 | 0 |
| 6 | canary — earlyReturns-generic.test.js | 1 | 5 | 0 |
| | **TOTAL (runs 3+4+5+6)** | **151** | **1203** | **0** |

Test-count deltas: +37 new tests total (gated-reaction 34 → 47 = +13; the other 8 files
+3 each = +24). Runs 3/4/5/6 are the landing-state numbers; runs 1/2 were the
incremental validations. All controls green UNEDITED.

- **`npm run lint` (full, --max-warnings 0): CLEAN — exit 0, zero warnings, zero
  errors.** No foreign transients (#1171/#1172's in-flight lanes contributed nothing to
  lint this pass).
- **no-timers guard: OK — 53 timer sites, all benign UI categories** (no timers added).
- git diff attribution: my footprint = MonsterCardHelpers.js (12 guards + 9 message-map
  entries + comments) · the 9 co-located test files (+37 pins) · this plan file.
  `git status` confirms NO other file touched by me — the remaining dirty entries
  (test-maintain-bugs.md / test-maintain-gated.md / fixpass-1171 / fixpass-1172 plan
  files / CreatureTargetPopups.aura-of-purity-copy.test.jsx) are the orchestrator's +
  #1171/#1172's in-flight lanes (read, not touched). MonsterCardHelpers.js's uncommitted
  diff ALSO carries #1138/#1142/#1152/#1158/#1160/#1168's landed edits (read at current
  bytes, NOT attributed, NOT reverted — same discipline as #1170).

### 5b. Mutant sensitivity (reasoned — pins are strongest-form)

Restore any `|| 0` tail → the corrupt rows (NaN/'abc'/undefined) launder to 0 →
`round > 0` FALSE → the round gate SKIPS → the gate PROCEEDS (ok:true, or a different
refusal token) → every assertion in that gate's pin reddens (ok, reason, message,
console.error count). The end-to-end pin reddens on the latch/spend writes appearing.
The #1170 S106 first-attempt failure (the undefined face PROCEEDING, ok:true) is the
prior live evidence of this family's mutant sensitivity.

## 6. Hard-gate discipline

No pinned-intentional contract blocked a face. No semantics fork stopped the work. No
Class B (data) candidates — every producer involved authors finite values (the census
found ZERO disk-authored corruption faces; the corrupt faces are runtime-store holes).
No load-bearing face was flipped (families 2-6 all REPORTED with evidence). The only
owner-gate item is the §7.2 semantics observation.

## 7. Follow-ons triaged per the Defect Class Charter

1. **[Class C family-extension candidate — FILED for the orchestrator] the
   services/encounters/ sibling files carry the IDENTICAL `Number(currentRound) || 0`
   round-latch tail — 8 sites, same producer, same fail-open shape**:
   monsterGuardianProtection.js:79 (guardianProtectionGate) + :151 ·
   monsterBurstOfIngenuity.js:87 (burstOfIngenuityGate) + :108 (`grantedRound` stamp —
   the latch-write face) · monsterRedirectAttack.js:105 (redirectGate) + :179 (round
   stamp) · monsterJinx.js:103 (jinxGate) + :178 (round stamp). All four are dispatched
   via the SAME MCH ctx.currentRound producer (§1 trace applies verbatim — corrupt-only)
   and all four resolvers gate-first with zero-write refusal transports. The proven
   shape (#1170 S106 / this pass's 12 guards) applies directly. These files are OUTSIDE
   this dispatch's MAY TOUCH fence (MCH + co-located tests only) → filed as a Class C
   auto-dispatch candidate (charter: identical instances of an adjudicated fix) for the
   orchestrator to dispatch with the correct fence.
2. **[OWNER SHORT-LIST — semantics, hard gate 3/4] monsterSpellcastingMod hardcodes
   WIS** (MonsterCardModal.jsx:1903-1905: `Number(monster?.ability_score_modifiers?.wis)
   || 0`): the production `spellAbilityMod` producer reads WIS for EVERY monster, so an
   INT-casting monster's Counterspell ability check (MA-0314 archmage — RAW "same
   spellcasting ability as Spellcasting"; the archmage's Spellcasting is INT) resolves
   on its WIS mod in production; the INT face is test-injected only (ma0314 deps). This
   is a producer-side fidelity/semantics question (which ability the monster's Counterspell
   check reads — a lane-design call; the fix is a behavior change not derivable from an
   existing ruling) in a file outside this dispatch's fence → OWNER SHORT-LIST, recorded
   from the §2 Family-5 producer trace. NOT adjudicated here.
3. **[Class A candidate — NEW census face, FILED for the orchestrator] the MCH non-zero
   default tails** (§2 adjacent): :1923 `|| 2` / :2031 `|| 5` / :2130 `|| 10` / :2349
   `|| 10` / :3536 `|| 1` / :3538 `|| 4`. Same fabrication-tail class #1142/#1152/#1158/
   #1168 retired (the disk rows author every consumed value — disk-locked by the
   co-located pins — so the tails are corrupt-only candidates), but they are NOT `|| 0`
   coercion gates and were outside this dispatch's named family → a separate census
   dispatch (not auto-dispatched as Class C — not identical instances of THIS fix's
   shape; they need their own per-face census first).
4. **[Informational — no dispatch] monsterSpellReflection.js:163 storedUses** — already
   REPORTED by #1170 follow-on #3 (load-bearing absent-key face; writer always writes a
   number; disk cannot persist NaN). No new action; this pass's Family-2 verdict
   re-confirms it for the MCH siblings.
5. **[Informational — no dispatch] the Family 3/4/5/6 REPORT faces** — load-bearing /
   display-only / producer-already-coerced with evidence recorded in §2; flipping any of
   them would break a healthy face or add a repair branch. No pins flipped.

## 8. Bottom line

- **S107 LANDED: 12/12 corrupt-only round-latch gates guarded** per #1170[S106]'s exact
  shape (validate-first finiteness leg + loud console.error + log-only `round_corrupt`
  refusal via each lane's pre-existing refusal transport + zero writes; finite faces — 0
  included — byte-identical). The census consumed all 34 `|| 0` sites: 12 guarded
  (family 1), 22 reported with per-face evidence (families 2-6: load-bearing /
  fail-closed / display-only / producer-already-coerced).
- **Pins: 37 added (12 gates × 3 corrupt shapes + 1 resolver end-to-end), ZERO flipped,
  zero deleted-to-pass** — no fabrication-blessing pin existed on any guarded face. The
  #1170 fixture-launder lesson was applied at intake (three files' helpers launders
  undefined → all corrupt pins ride RAW calls). #1138/#1142/#1152/#1158/#1160/#1168's
  landed pins + the full healthy-face truth tables ran as byte-identity controls — all
  green unedited.
- **Exclusions honored:** no fence crossed (the four services/encounters/ siblings with
  the same tail were TRACED, not touched — filed §7.1); campaign data untouched; zero
  data edits; git read-only; the full suite NOT run.
- **RAW: 4 landing-state scoped runs — 151 files / 1203 tests / 0 failed (70-file MCH
  family 426 + consumer lanes 757 + chip-press/control 15 + canary 5) · lint: exit 0
  zero warnings zero errors · no-timers OK · all controls green unedited.**
- **Follow-ons filed (§7):** the 8-site services/encounters/ sibling family → Class C
  auto-dispatch candidate (fenced out of this pass); the hardcoded-WIS spellAbilityMod
  producer → OWNER SHORT-LIST (semantics); the MCH non-zero default tails → Class A
  candidate (separate census); the storedUses face → informational (re-confirms #1170).