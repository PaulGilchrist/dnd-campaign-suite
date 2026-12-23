# fixpass #1189 — S170+S171 BUNDLED: the SP-008 family completion for the aura-of-purity lane

**Lane:** LOCAL. **Queue lines:** `test-maintain-bugs.md` S170 + S171 (#1180 follow-ons 1 + 2, bundled per the queue's own "[fixpass TBD — bundled with S170/S171]" stamps).
**Class:** C (family extension) both halves — SP-008's adjudicated shapes applied to their IDENTICAL instance (Aura of Purity), per the owner's standing charter (B4-1).
**Fence (edit scope):** the shared expiration lane file (`clearExpirationEffects.js`) + `auraOfPurityHandler.js` + their test files. IN-FLIGHT lanes untouched (spellGates.js / spells.json = #1188; spell.js / spellPreparationService.js = #1186). No data edits (code-only lane).

## Leaf-executor discipline

No subagents spawned. Git read-only (log/show only — `87a0f78b8` inspected). VERIFY-FIRST at current bytes: every cited face re-confirmed before editing (:128-130 handler anchor shape, :192-217 registry, :362 pin — all present, no drift). SCOPED verification only (per-file vitest + per-file eslint; the orchestrator owns the checkpoint sweep). Campaign data untouched (test-campaign not needed — code-only lane).

---

## Root cause — per half

### HALF 1 (S170) — the expiry-seam stale-te window (purity)

`clearExpirationEffects.js` `ACTIVE_BUFF_NAME_CLEANUP` (:192-217 pre-fix) carries the SP-008 'Aura of Life' entry that strips the `aura_of_life` te + HP-max flag + turn-start heal when the buff expires — there is NO 'Aura of Purity' entry. The purity handler registers a `remove_active_buff` expiration (`auraOfPurityHandler.js:128-130`), so when that clock fires, `handleRemoveActiveBuff` strips the BUFF but the `aura_of_purity` te AND the `auraOfPuritySaveAdvantageConditions` key (the cast lane's second enforcement face) SURVIVE — a stale-te window at the clock-driven seam. #1180 landed the FIRST removal path (the concentration seam: `clearAuraOfPurityBuffs` now opens with `removeTargetEffectsByEffect('aura_of_purity', casterName, campaignName)`); this fix is the SECOND path (clock-driven expiry), sharing the SP-008 entry shape — no duplication of the #1180 helper (different file, different seam, different scoping channel: the expiry entry is per-fired-entry triple-scoped effect+target+source, not the concentration seam's caster roster sweep).

### HALF 2 (S171) — the SP-008-RETIRED caster-anchor shape in the purity handler

`auraOfPurityHandler.js:128-130` (pre-fix) registered `{ rounds: undefined, expireOnCreatureName: casterName }` — the exact shape SP-008 retired for aura_of_life: the entry lands on the CASTER's pendingExpirations and `processExpirationList`'s creature leg (expirationQueue.js:144-146: `expireOnCreatureName` matches `activeName` && `currentRound > appliedRound`) fires it at the caster's NEXT turn start — truncating a "Concentration, up to 10 minutes" aura to ~1 round while concentration/te/key survive. The book answers for purity identically to life (Aura of Purity = concentration, up to 10 minutes — the owner duration law); SP-008's landed answer for life: `rounds: 100` + NO anchor + the `until: sweepClassForRounds(100)` ⇒ 'combat' backstop (owner ruling D5 shape). The old shape was pinned by the handler test at :362 — flipped WITH the fix (no-legacy law).

---

## SP-008 precedent cite (found FIRST, mirrored exactly)

- **Landed commit:** `87a0f78b8` — "fix(SP-008): Aura of Life — aura truncated to ~1 round at caster round-2 anchor; ghost te badges after purge" (git log -S, read-only). The interim record `.opencode/plans/resolved/...sp-008-aura-of-life-duration-truncated-ghost-te.md` was retired in that commit (28 lines deleted); the landed CODE is the precedent.
- **Handler half:** `auraOfLifeHandler.js:11-17` (`AURA_OF_LIFE_DURATION_ROUNDS = 100` + the SP-008 comment block), `:101-112` (`rounds: AURA_OF_LIFE_DURATION_ROUNDS`, NO `expireOnCreatureName`, `until: sweepClassForRounds(AURA_OF_LIFE_DURATION_ROUNDS)`, `sweepClassForRounds` imported from `../../../rules/effects/durationLadder.js` at :7), and the pin shape at `auraOfLifeHandler.test.js:182-199` (`rounds` 100 / `until` 'combat' / `expireOnCreatureName` undefined).
- **Expiry-lane half:** `clearExpirationEffects.js` `ACTIVE_BUFF_NAME_CLEANUP` 'Aura of Life' entry (:201-216 pre-fix) + its dedicated test `clearExpirationEffects.aura-of-life.test.js` (#1289) — the file SP-008 created in the same commit; the new purity test file mirrors it.
- **#1180 landed shape (read, NOT duplicated):** `concentrationService.js:297-322` — `clearAuraOfPurityBuffs` opens with `removeTargetEffectsByEffect('aura_of_purity', casterName, campaignName)` (SP-014 dual-channel helper) and clears the conditions key to `[]`. The expiry seam here does NOT re-use that helper (different module/seam); it applies the SP-008 entry shape with the file-local `removeTargetEffectsIfChanged` triple-scope (effect+target+source), exactly like its 'Aura of Life' sibling. The conditions-key clear VALUE mirrors the purity lane's own established clear value: `[]` (`concentrationService.js:319`).
- **No contradiction with landed passes:** `resolved/fixpass-1162-aura-of-purity-hardcodes.md:37` describes the old shape as a display-only OBSERVATION (never adjudicated it correct); #1180 follow-on 2 explicitly files it as the SP-008-RETIRED shape for self-adjudication (Class C), and the owner's queue line S171 carries the ruling ("Book answers ... landed precedent answers [SP-008], identical instance [Class C auto-dispatch]. Flip the :362 pin with the fix.").

---

## Fix per half

### HALF 1 — `clearExpirationEffects.js` (shared expiration lane; LANDED)

1. `const AURA_OF_PURITY_CLEANUP_BUFF_NAME = 'Aura of Purity';` beside the life constant.
2. New `'Aura of Purity'` entry in `ACTIVE_BUFF_NAME_CLEANUP`, byte-shape-identical to the SP-008 'Aura of Life' entry minus the turn-start-heal leg (purity has no turn-start entries):
   - `removeTargetEffectsIfChanged(campaignName, te => !(te.effect === 'aura_of_purity' && te.target === targetName && te.source === attackerName))` — the SP-008 triple scope (the `source` channel is what `registerTargetEffect` stamps — targetEffectDefinitions.js:1811; the production fire path passes the clock armer as `attackerName`: expirationQueue.js:151 `targetOwner` = the pendingExpirations list owner = the caster who armed the clock).
   - ONE merged `setRuntimeObject` (§39 atomicity, the SP-008 rationale): buff re-filter + `auraOfPuritySaveAdvantageConditions: []`.
   - No new mechanics, no timers, no fabricated values — the `remove_active_buff` clock is the LANDED expiration lane; this entry rides it.

### HALF 2 — `auraOfPurityHandler.js` (LANDED)

1. `import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';` — identical import path/shape to auraOfLifeHandler.js:7.
2. `const AURA_OF_PURITY_DURATION_ROUNDS = 100;` + the SP-008-family comment block (mirrors auraOfLifeHandler.js:11-17).
3. The addExpiration call (:128-130 pre-fix) flipped to the landed shape: `rounds: AURA_OF_PURITY_DURATION_ROUNDS, until: sweepClassForRounds(AURA_OF_PURITY_DURATION_ROUNDS)` — NO `expireOnCreatureName`. `sweepClassForRounds(100)` ⇒ 'combat' (durationLadder.js:39: 10 ≤ 100 < 600). The single `remove_active_buff` leg stays (no second leg needed — the #1189/S170 cleanup entry strips buff+te+key in one pass; aura_of_life's `aura_of_life_hp_protection_end` second leg was "redundant insurance" for a flag purity does not have).
4. The buff-row `duration` comment updated (its "(expireOnCreatureName below)" cite went false with the fix — comments must not lie): now reads "concentration-driven with the SP-008-family rounds:100 'combat' backstop clock below (NO caster anchor)". The `duration: 'Concentration, up to 10 minutes'` hardcode itself is UNCHANGED (display-only per #1162; the S69[1]/#1092 census-match KEEP stands).

**Behavior after the fix:** the aura lives its authored 10 minutes (100 rounds at 1 round = 6 s) or ends earlier at ANY seam — concentration break (primary ender; the #1180 concentration-seam cleanup + `clearPendingExpirations` flush the clock), a new initiative roll / short rest / long rest (the 'combat' backstop marker), or manual GM action. The ~1-round truncation is dead.

---

## Pins flipped / added

**Flipped (1):**
- `auraOfPurityHandler.test.js:362` (test retitled "registers the SP-008-family 10-minute clock per target (rounds 100, combat backstop, NO caster anchor)"): `rounds: undefined, expireOnCreatureName: casterName` → `rounds: 100, until: 'combat'`. Strongest form: the EXACT-object `toHaveBeenCalledWith` proves the anchor key is ABSENT (toHaveBeenCalledWith is exact — a surviving `expireOnCreatureName` fails the pin), mirroring the SP-008 pin at auraOfLifeHandler.test.js:182-199.

**Added (3 tests, 1 new file — the SP-008 precedent's own file pattern):**
- `clearExpirationEffects.aura-of-purity.test.js` (NEW, sibling of `clearExpirationEffects.aura-of-life.test.js` which SP-008 created in 87a0f78b8):
  1. **production leg purges together** — buff, te badge AND conditions key all die at the seam; another target's te (different target) and another caster's te (different source, same target) survive byte-intact; the co-existing Bless buff survives. Exact final store bytes pinned (te bucket = the 2 surviving rows in order; key = `[]`; buffs = `[Bless]`).
  2. **remove_active_buff leg ALONE** — proves the ACTIVE_BUFF_NAME_CLEANUP entry itself (not a sibling leg) does the work: key cleared + the emptied te bucket drains-to-evict (`toBeUndefined()` — the emptied key is deleted, never persisted as an `[]` ghost; the real `writeTargetEffectsBucket` → `deleteRuntimeKey` path, targetEffectsBucket.js:100-102).
  3. **empty baseline no-op** — never throws; the `removeTargetEffectsIfChanged` write-gate keeps the campaign store untouched (`toBeUndefined()`); per-target keys land clean (`[]`/`[]`).
- Lane-map header line added to `clearExpirationEffects.test.js` (that file's own convention documents each sibling leg — the aura-of-life line at :29-30 is the template).

**Zero deleted.** The refusal test's `addExpiration not.toHaveBeenCalled()` pin (:334) is unaffected and still green.

---

## RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | affected: `auraOfPurityHandler.test.js` (pin flipped) + `clearExpirationEffects.aura-of-purity.test.js` (new) | 2 | 21 | 0 |
| 2 | controls: `cleanupConcentrationEffects.test.js` (#1180) + `ConditionEffectBadges.auras.test.jsx` (#1180) + `clearExpirationEffects.aura-of-life.test.js` (SP-008 sibling) + `clearExpirationEffects.test.js` + `clearExpirationEffects_additional_types.test.js` (shared-file neighbors — both delegate `remove_active_buff`) | 5 | 66 | 0 |

- Final-state totals (unique): **7 files / 87 tests / 0 failed** (21+66).
- **Lint:** `npx eslint` on all five touched files (`clearExpirationEffects.js`, `auraOfPurityHandler.js`, `auraOfPurityHandler.test.js`, `clearExpirationEffects.aura-of-purity.test.js`, `clearExpirationEffects.test.js`) → **exit 0, zero errors/warnings.**
- **Timer guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 benign UI sites; this change adds NO timers — the remove_active_buff clock is the landed expiration lane).
- Full suite NOT run (leaf-executor SCOPED clause; orchestrator owns the checkpoint sweep). Sweep delta if counted: +3 tests (new purity expiry file); file count +1.

---

## Follow-ons (REPORTED, not touched — outside the fence)

1. **The SP-008-RETIRED caster-anchor shape still lives in SEVEN sibling producers** (content-grep `expireOnCreatureName: casterName` at current bytes): `executeAttackRider.js:39`, `fleshToStoneHandler.js:32`, `powerWordStunHandler.js:68`, `ottosDanceHandler.js:39`, `holyAuraHandler.js:96`, `circleOfPowerHandler.js:95`, `auraOfVitalityHandler.js:316` (+ its test pin at `auraOfVitalityHandler.test.js:544`; `circleOfPowerHandler.test.js:205/295-323` too). **NOT auto-dispatchable as one Class C sweep:** these are NOT identical instances — each spell has its own duration semantics (some creature-anchored entries may be the INTENDED "ends at this creature's next turn" design-hold contract, e.g. end-of-combat effects), so each needs its own adjudication against its book duration. `circleOfPowerHandler` is additionally ADJUDICATED unchanged (#1092/#1180 census). Owner short-list candidate if the owner wants a lane-wide anchor census.
2. **S172 (queued) — no interaction:** S172's unconditional conditions-key clear lives in `clearAuraOfPurityBuffs`'s ROSTER-wide loop (concentration seam). This fix's key clear is PER-TARGET (the fired clock entry's own `targetName`) at the expiry seam — scoped by construction; the two seams do not interact. S172's census proceeds untouched.
3. **Unattributed manual-add te boundary (inherited, by design):** the expiry entry's triple scope (`te.source === attackerName`) cannot match a manual-add te with NO source stamp — same boundary the 'Aura of Life' entry and the #1180 concentration-seam lane have; removal stays the GM's badge-× lane (CLOSED AS RECORD in #1180 follow-on 4).
4. **`auraOfPurityHandler.test.js` header lane-map note (:25-29)** still accurate (registerTargetEffect call-shape pin unchanged) — no edit needed; noted for completeness.

---

## Net change summary

- `src/services/rules/effects/clearExpirationEffects.js`: `AURA_OF_PURITY_CLEANUP_BUFF_NAME` constant + the 'Aura of Purity' `ACTIVE_BUFF_NAME_CLEANUP` entry (SP-008 byte-shape; te triple-scope + ONE merged §39 write clearing the buff re-filter + conditions key to `[]`).
- `src/services/automation/handlers/buffs/auraOfPurityHandler.js`: `sweepClassForRounds` import + `AURA_OF_PURITY_DURATION_ROUNDS = 100` + the addExpiration flip (rounds:100, until 'combat', NO anchor) + the stale buff-row comment cite updated.
- `src/services/automation/handlers/buffs/auraOfPurityHandler.test.js`: :362 pin flipped (exact-object, anchor-absent proven) + test title.
- `src/services/rules/effects/clearExpirationEffects.aura-of-purity.test.js`: NEW — 3 expiry-seam pins (mirrors the SP-008 sibling file).
- `src/services/rules/effects/clearExpirationEffects.test.js`: lane-map header line only.
- No data edits. No fence violations. No in-flight-lane touches. No subagents. Git read-only.
