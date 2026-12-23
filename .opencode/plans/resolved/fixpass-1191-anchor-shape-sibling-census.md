# fixpass #1191 — S174: the SP-008-RETIRED caster-anchor shape across sibling producers — CENSUS + bounded fix

**Lane:** LOCAL. **Queue line:** `test-maintain-bugs.md` S174 (#1189 follow-on — self-adjudicated from the subagent's owner-candidate; per-instance census+ladder dispatch, NOT a blind Class C sweep).
**Fence (edit scope):** the six named producer files PROVEN truncating + their test files. Landed: `holyAuraHandler.js` + `holyAuraHandler.test.js` (the only proven-truncating instance). circleOfPower OFF-LIMITS (#1092). IN-FLIGHT lanes untouched (spellGates.js / spells.json = #1188; MonsterCardHelpers.js = #1190). No data edits (code-only lane).

## Leaf-executor discipline

No subagents spawned. Git read-only (log/show/diff only — `87a0f78b8` + the #1189 record inspected). VERIFY-FIRST at current bytes: content-grep `expireOnCreatureName` across `src/` confirmed ALL SIX named producers still carry `rounds: undefined, expireOnCreatureName: casterName` (line numbers at census time: `executeAttackRider.js:37-39`, `fleshToStoneHandler.js:30-32`, `powerWordStunHandler.js:66-68`, `ottosDanceHandler.js:37-39`, `holyAuraHandler.js:94-96` pre-fix, `auraOfVitalityHandler.js:314-316`). SCOPED verification only. Campaign data untouched (code-only lane).

---

## SP-008 precedent cite (read FIRST, mirrored exactly)

- **Landed commit:** `87a0f78b8` — the retired shape is `{ rounds: undefined, expireOnCreatureName: casterName }` on a SUSTAINED aura's `remove_active_buff` clock: the entry lands on the caster's `pendingExpirations` and `processExpirationList`'s creature leg (`expirationQueue.js:144-146`: `expireOnCreatureName` matches `activeName` && `currentRound > appliedRound`) fires it at the caster's NEXT turn start — truncating the sustained grant to ~1 round.
- **Landed fix shape:** `auraOfLifeHandler.js:11-17/101-112` (rounds:100, NO anchor, `until: sweepClassForRounds(100)` ⇒ 'combat' backstop; concentration primary ender) + the #1189 twin `auraOfPurityHandler.js:13-21/141-153` (identical shape, rounds:100 for the 10-minute purity aura). The mirror reuses `sweepClassForRounds` from `src/services/rules/effects/durationLadder.js` (pure leaf; 10 ≤ 10 < 600 ⇒ 'combat').
- **Owner duration ladder (LAW, 2026-11-29):** 1 round = 6 s; ≥1min<1hr → rounds+`until:'combat'`; ≥1hr<24hr → 'rest'; ≥24hr → 'longRest'; sub-minute → plain finite count, NO marker; never `rounds:Infinity` + `until`.

---

## CENSUS VERDICT TABLE (deliverable #1 — all six producers at current bytes)

| # | Producer (site at census) | Shape present? | Book duration (web-verified) | Truncates IT? | Verdict | Action |
|---|---|---|---|---|---|---|
| 1 | `executeAttackRider.js:37-39` — `applyManeuveringAllyGrant` (Maneuvering Attack ally step grant, `maneuvering_step_granted`) | YES | Maneuvering Attack — **NO duration clause in the book** (Tasha's/2024: "can use its reaction to move up to half its Speed without provoking opportunity attacks" — rpg.stackexchange 89791, d20hero 2014+2024) | NO — turn-scale reaction grant; the caster-turn-start anchor is the app's design-hold boundary (`expirationQueue.js:18-19` "design-hold contract — expireOnCreatureName owns the boundary"); nothing sustained is touched | **INERT** | Report only — do not touch |
| 2 | `fleshToStoneHandler.js:30-32` — `applySpeedZero` (the 2024 success/construct-auto-success leg) | YES | 2024: "**On a successful save, its Speed is 0 until the start of your next turn.** Constructs automatically succeed on the save." (dd2024.fr, dndbeyond, dnd2024.wikidot — verbatim; #1046 already book-verified this cite) | NO — the anchor IS the book boundary (caster's next turn start); turn-scale. The SUSTAINED legs are already ladder-true: the Restrained backstop clock uses `clauseDurationClock('Up to 1 minute')` ⇒ {rounds:10, until:'combat'} (`:197-199`, G2 fix); the staged-petrify legs stay CLASS 5 per the G2 adjudication comment (`:13-20`) | **INERT** | Report only — do not touch |
| 3 | `powerWordStunHandler.js:66-68` — `applyPowerWordSpeedZero` (the >150-HP band) | YES | 2024: "If the target has 150 Hit Points or fewer, it has the Stunned condition. **Otherwise, its Speed is 0 until the start of your next turn.**" (dndbeyond; disk `public/data/2024/spells.json` row byte-matches) | NO — the anchor IS the 2024 book boundary; turn-scale. The sustained Stunned leg (>150→no; ≤150→Stunned) registers NO expiration at all (repeat CON saves ride `activeConditionMeta`) — nothing for the anchor to truncate | **INERT** | Report only — do not touch (+ adjacent finding [3] below) |
| 4 | `ottosDanceHandler.js:37-39` — `processOttoDanceSuccessSave` (2024 save-success leg) | YES | 2024: "On a successful save, the target **dances comically until the end of its next turn**, during which it must spend all its movement to dance in place." (worldanvil, roll20, dndbeyond — verbatim; fix#37 owner-ratified) | NO — turn-scale; the anchor (caster's turn START) slightly OVERSHOOTS the book boundary (target's turn END) — the effect persists longer, never shorter. The SUSTAINED legs already carry `clauseDurationClock('Concentration, up to 1 minute')` backstops (2024-fail `:260-263`, 5e-immediate `:365-367`); the G2 comment adjudicates this leg "NOT a hold — untouched" | **INERT** | Report only — do not touch |
| 5 | `holyAuraHandler.js:94-96` — `applyHolyAura` `remove_active_buff` clock for the 'Holy Aura' buff | YES | **Concentration, up to 1 minute** — BOTH editions (dnd5e.info SRD, 5e.d20srd.org, roll20-2024; disk rows agree per `holyAuraService.test.js:110-111`; the buff row's own `duration` label `:81` and the te definition `targetEffectDefinitions.js:684` say the same) | **YES — PROVEN.** The anchored clock fires at the caster's round-2 turn-start (`expirationQueue.js:144-146`) → `handleRemoveActiveBuff` (`clearExpirationEffects.js:239-245`) → `removeBuffByName` strips the 'Holy Aura' buff grant at ~1 round while concentration (`:111 addConcentration`) + the `holy_aura` te badges (`:89`) live on. The EXACT SP-008/#1189 instance: sustained concentration aura + `remove_active_buff` caster-anchor clock (byte-identical instance class to Aura of Purity pre-#1189) | **PROVEN-TRUNCATING SUSTAINED** | **SP-008 MIRROR FIX + PIN FLIP (LANDED — see below)** |
| 6 | `auraOfVitalityHandler.js:314-316` — `applyAuraOfVitality` `remove_active_buff` clock for buffName 'Aura of Vitality' | YES | Concentration, up to 1 minute — BOTH editions (dndlounge-2024, dungeonlib-2014, fandom; the handler's own log copy `:325` says so) | NO — **the clock's removal target is a PHANTOM**: no lane in `src/` stamps an 'Aura of Vitality' `activeBuffs` row (current-bytes grep: zero stamps; the handler stamps only the two `aura_of_vitality` te's `:309/:312` + concentration `:319`). When the anchor fires, `removeBuffByName` filters nothing — a no-op write. The sustained faces (te's carry `duration:'concentration'` via `registerTargetEffect` `:1811`, swept at break by `concentrationService.js:57`; concentration itself) are untouched by this clock | **INERT (dead clock)** | Report only — do not touch (+ follow-ons [1] below) |

**EXCLUDED:** `circleOfPowerHandler.js:95` — OFF-LIMITS, adjudicated unchanged per #1092; not touched.
**Not in the census list (untouched, noted for the record):** the ~60 other `expireOnCreatureName` sites in `src/` are turn-scale design-hold anchors (next-attack advantage, save-success legs, monster guardian/burst lanes) — the queue line S174 named exactly six producers; the rest were not adjudicated here.

---

## Fix applied (the ONE proven-truncating instance)

### `holyAuraHandler.js` — the SP-008/#1189 mirror (LANDED)

1. `import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';` — identical import path/shape to `auraOfPurityHandler.js:3`.
2. `const HOLY_AURA_DURATION_ROUNDS = 10;` + the SP-008-family comment block (1 minute × 10 rounds/minute per the owner duration law; the retired anchor's round-2 truncation rationale; the D5 backstop doctrine).
3. The `addExpiration` call flipped: `rounds: undefined, expireOnCreatureName: casterName` → `rounds: HOLY_AURA_DURATION_ROUNDS, until: sweepClassForRounds(HOLY_AURA_DURATION_ROUNDS)` — NO anchor. `sweepClassForRounds(10)` ⇒ 'combat' (`durationLadder.js:38-39`: 10 ≤ 10 < 600). The single `remove_active_buff` leg stays; the S73 `dropQueuedBuffExpiry` clock-replace-on-stamp rides the arm unchanged (its filter is shape-agnostic).

**Behavior after the fix:** the aura buff lives its authored 1 minute (10 rounds) or ends earlier at ANY seam — concentration break (primary ender; `clearPendingExpirations` flushes the clock and `cleanupHolyAuraEffects` — `concentrationService.js:444-471` — strips buff + te + `holyAuraTargets`/`holyAuraSaveDc` keys together), a new initiative roll / short rest / long rest (the 'combat' backstop marker), or manual GM action. The ~1-round truncation is dead.

### What was NOT touched and why

- The five INERT producers (#1-4, #6): census law — fixes apply ONLY to proven-truncating instances. Each is turn-scale (book boundary = the anchor, or the book carries no duration clause) or a no-op clock; none truncates a sustained effect.
- `clearExpirationEffects.js` / `concentrationService.js` / `spellPreparationService.js` / data files: outside the fence (see follow-ons).

---

## Pins flipped (strongest form — exact values; zero tests deleted)

`holyAuraHandler.test.js` (all flips are EXACT-object `toHaveBeenCalledWith` pins — toHaveBeenCalledWith is exact, so the absent `expireOnCreatureName` key is PROVEN absent; a surviving anchor fails the pin — the #1189 rationale):

1. **:253 "registers the SP-008-family 1-minute clock per target (rounds 10, combat backstop, NO caster anchor)"** (was "registers expiration for each target"): `rounds: undefined, expireOnCreatureName: 'Cleric'` → `rounds: 10, until: 'combat'`.
2. **S73 re-grant test (:399)**: fresh-arm pin flipped to `rounds: 10, until: 'combat'`; the comment "the anchored-hold shape" → "the SP-008-family rounds:10 'combat' backstop shape — NO caster anchor".
3. **S73 fixtures migrated to the post-fix queued shape (no-legacy law — fixtures model what the lane ACTUALLY queues now):** `OLD_CLOCK`/`SIBLING_CLOCK`/`LIVE_CLOCK` `expiryRounds: Infinity, expireOnCreatureName: 'TestHero'` → `expiryRounds: 10, expireOnCreatureName: null, until: 'combat'` (the exact entry shape `addExpiration` writes — `expirationQueue.js:33-37`; `FOREIGN_CLOCK` already carried this shape). The drop filter matches (target, buffName, effect-type), so the S73 drop semantics are pinned unchanged.
4. **S73 buff-ALIVE re-cast test (:435)**: title "the live hold is re-anchored" → "the live clock is re-armed"; the "anchored at the fresh arm" comment updated (comments must not lie post-fix).

**Zero added, zero deleted.** The refusal pin (`addExpiration not.toHaveBeenCalled()` :151) and every other test are unaffected and green.

---

## RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | affected + SP-008 control lanes: `holyAuraHandler.test.js` (pins flipped) + `clearExpirationEffects.aura-of-life.test.js` + `clearExpirationEffects.aura-of-purity.test.js` + `auraOfPurityHandler.test.js` (controls) | 4 | 45 | 0 |
| 2 | affected alone: `holyAuraHandler.test.js` | 1 | 21 | 0 |

- **Lint:** `npx eslint src/services/automation/handlers/buffs/holyAuraHandler.js src/services/automation/handlers/buffs/holyAuraHandler.test.js --max-warnings 0` → **exit 0, zero errors/warnings.**
- **Timer guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 benign UI sites; this change adds NO timers — the rounds:10 clock is the landed expiration lane).
- Full suite NOT run (leaf-executor SCOPED clause; the orchestrator owns the checkpoint sweep). Sweep delta if counted: file count unchanged, test count unchanged (pins flipped in place, none added).

---

## Follow-ons (REPORTED, not touched — outside the fence)

1. **`auraOfVitalityHandler.js:314-316` — dead clock with a PHANTOM buffName (Class E dead-code candidate) + missing 1-minute backstop.** The `remove_active_buff` leg targets an 'Aura of Vitality' buff row that NO lane stamps (current-bytes census: zero `activeBuffs` stamps for that name in `src/`) — the clock is a no-op when it fires. Separately, the sustained aura's faces (the two `aura_of_vitality` te's + concentration) carry NO finite clock: the book's "Concentration, up to 1 minute" ends in-app ONLY at a concentration break (generic break sweep `concentrationService.js:57`) or manual GM action — an unbroken concentration lets the free-recast window outlive the book duration. Deleting the dead clock and/or arming a real rounds:10 'combat' backstop are both behavior changes beyond the census's truncation mandate → owner/orchestrator lane.
2. **Holy Aura expiry-seam cleanup gap — the #1189 HALF-1 family, now at the CORRECT seam.** After this fix, when the rounds:10 clock matures (or a sweep seam drains it), `handleRemoveActiveBuff` strips the buff but the `holy_aura` te's SURVIVE — `ACTIVE_BUFF_NAME_CLEANUP` (`clearExpirationEffects.js:193-237`) has no 'Holy Aura' entry (only Life/Purity/Reckless/Haste/Inner Radiance/Awakened Mind/Barkskin). The fix is the SP-008 'Aura of Life' entry shape (te triple-scope + merged write) + a sibling `clearExpirationEffects.holy-aura.test.js` — both in `clearExpirationEffects.js`-lane files OUTSIDE this fence. NOTE: the ghost-te window exists PRE-fix too (from round 2); this fix moves it to the correct seam and shortens it — the concentration seam is already complete (`cleanupHolyAuraEffects` + `clearPendingExpirations`).
3. **`powerWordStunHandler.js` 5e edition-gating finding (adjacent — NOT the census shape).** The 5e book/disk row says "Otherwise, **the spell has no effect**" for the >150-HP band (`public/data/spells.json`), but the handler's else branch (`:130-138`, ungated by edition) applies the 2024 Speed-0 effect to 5e casters too (popup copy `:80` claims it). The anchor itself is 2024-book-true. An edition gate is a behavior change → owner lane. (The handler's own B2-3 comment cites both editions' texts without flagging this.)
4. **`ottosDanceHandler.js` success-leg boundary nuance (informational, no action).** Book boundary "until the end of its next turn" (the TARGET's turn end) vs the anchor at the caster's turn START — an overshoot (persists longer, never shorter; never truncating). The leg is explicitly adjudicated "untouched" by the G2 fix comment (owner ruling 2026-11-29 D1=B context; fix#37). If the owner ever wants boundary precision, that is a new adjudication.
5. **`executeAttackRider.js` / `fleshToStoneHandler.js` anchors are book-consistent design holds (no action).** Maneuvering Attack carries NO book duration clause (reaction grant; the anchor is the app's boundary per the `expirationQueue.js:18-19` design-hold contract); Flesh to Stone's 2024 anchor is the verbatim book boundary ("until the start of your next turn") and its sustained legs already ride `clauseDurationClock` backstops.
6. **`circleOfPowerHandler.js:95`** — remains the adjudicated-unchanged EXCLUSION (#1092); this census re-confirms it untouched.

---

## Net change summary

- `src/services/automation/handlers/buffs/holyAuraHandler.js`: `sweepClassForRounds` import + `HOLY_AURA_DURATION_ROUNDS = 10` (+ SP-008-family comment) + the addExpiration flip (rounds:10, until:'combat', NO caster anchor) + the arm-site comment.
- `src/services/automation/handlers/buffs/holyAuraHandler.test.js`: 2 exact-object pins flipped to the fixed shape (anchor-absent proven), 3 S73 fixtures migrated to the post-fix queued entry shape, 2 stale titles/comments corrected. Zero deleted.
- No data edits. No fence violations. No in-flight-lane touches (#1188/#1189/#1190 files untouched by this pass). No subagents. Git read-only.
