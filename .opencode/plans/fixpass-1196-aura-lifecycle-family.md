# fixpass #1196 — S175+S176+S177 FAMILY BATCH: the sustained-aura duration lifecycle completion (SP-008/#1189/#1191 family)

**Lane:** LOCAL. **Queue lines:** `test-maintain-bugs.md` S175 + S176 + S177 (#1191 follow-ons 1a + 1b + 2 — bundled under the family-batch exception: the three faces share ONE trace — how a sustained aura's clock, backstop, and cleanup complete).
**Classes:** S175 Class E (verify-trace dead-code) · S176 Class C (family extension — the holyAura fix is the proven shape for the identical instance) · S177 Class C (auto-dispatch — the exact #1189 HALF-1 shape).
**Fence (edit scope):** `auraOfVitalityHandler.js` + `clearExpirationEffects.js` + their test files. Landed: the two handlers' fix sites, the vitality test pin flip, the NEW `clearExpirationEffects.holy-aura.test.js` twin, the `clearExpirationEffects.test.js` lane-map line. holyAuraHandler.js CLEAN (#1191) but OUT of fence — untouched. IN-FLIGHT lanes untouched (spellMasteryHandler/signatureSpellsHandler/SavantHandler = #1194; MonsterCardHelpers.js = #1195). No data edits (code-only lane).

## Leaf-executor discipline

No subagents spawned. Git read-only (status/diff inspection only — the tree carries OTHER fixpasses' uncommitted work [#1189/#1191 aura lanes, #1194/#1195/#1197/#1198]; my diff was verified additive-stacked on #1189's uncommitted purity entry, no overwrite). VERIFY-FIRST at current bytes: every cited face re-confirmed by content-grep before editing. SCOPED verification only (per-file vitest + per-file eslint; the orchestrator owns the checkpoint sweep). Campaign data untouched (test-campaign not needed — code-only lane).

---

## Per-face verdicts

### S175 — Vitality phantom-buffName dead clock → **FIX LANDED** (Class E: 100% dead, clock deleted)

**Census evidence (the 100% bar, current bytes):**
- `rg "Aura of Vitality" src --glob '!*.test.*'` → the ONLY non-test, non-comment occurrences: `auraOfVitalityHandler.js:315` (the dead `remove_active_buff` leg ITSELF — a reference, not a stamp) and `:319` (`addConcentration` spell name — a concentration record, NOT an `activeBuffs` row). Everything else: comments, popup titles, the te registry label (`targetEffectDefinitions.js:733`).
- The generic concentration-buff producer `trackConcentrationBuff` (`spellPreparationService.js:1225`) is **whitelist-gated**: `CONCENTRATION_BUFF_EFFECTS = { "Hunter's Mark": 'hunters_mark_concentration', 'Hex': 'hex_concentration' }` (:1220-1223) — `if (!effect) return` for every other spell. 'Aura of Vitality' is NOT in the map.
- All other buff-stamping lanes are spell-specific handlers stamping their OWN names (holyAura/purity/life/shieldOfFaith/deathWard/… census via the `activeBuffs` writer file list) — none stamps 'Aura of Vitality'.
- Campaign data on disk: `rg "Aura of Vitality" public/campaigns` → ZERO hits.
- **Verdict: the #1191/S174 census was CORRECT — NO lane stamps an 'Aura of Vitality' buff row. The clock was a dead no-op when it fires. The STOP valve (a stamper exists) does NOT fire → delete.**

**Fix:** the dead clock registration deleted — the `{ type: 'remove_active_buff', buffName: 'Aura of Vitality' }` leg AND the retired `{ rounds: undefined, expireOnCreatureName: casterName }` anchor shape (the SP-008-retired shape: the anchor would have fired at the caster's round-2 turn-start against a phantom target). The clock registration was re-armed as the S176 backstop (below) — the registration itself is NOT gone, only its dead leg + retired shape.

**Honest pin handling (recorded):** the ONE pin that documented the dead clock — `auraOfVitalityHandler.test.js:538-545` — was **FLIPPED IN PLACE** (zero tests deleted) to the exact-object fixed shape; the test comment records the retired pin bytes and why. The exact-object `toHaveBeenCalledWith` proves BOTH the dead leg's absence AND the caster anchor's absence (a surviving `remove_active_buff` leg or `expireOnCreatureName` fails the pin — the #1189/#1191 rationale). The four `addExpiration not.toHaveBeenCalled()` refusal pins (:220/:369/:471/:501) are unaffected and green.

### S176 — Vitality missing 1-minute backstop → **FIX LANDED** (Class C: holyAura byte-shape mirror)

**Verify-first census (binding valve):** the generic concentration lane covers the **BREAK** seam — `clearCasterConcentrationTargetEffects` (`concentrationService.js:242-248`) sweeps `te.source === caster && te.duration === 'concentration'` (the `aura_of_vitality` te's carry `duration: 'concentration'` via `registerTargetEffect` :1811) and `clearPendingExpirations` (:276-283) flushes the caster's clocks. It does **NOT** cover the unbroken-concentration case: NO round-seam backstop existed for the aura faces — unbroken concentration let the free-recast window (the caster's own `aura_of_vitality` te, gate #13 `spellPreparationService.js:395`) outlive the book's "Concentration, up to 1 minute". **The STOP valve does NOT fire → mirror.** (Book: Aura of Vitality = Concentration, up to 1 minute — both editions; the lane's own cast-log copy :357 says so.)

**Fix (the clock shape — the byte-shape mirror of #1191):** `rounds: AURA_OF_VITALITY_DURATION_ROUNDS (10)` + `until: sweepClassForRounds(10)` ⇒ `'combat'` (`durationLadder.js:39`: 10 ≤ 10 < 600) + **NO caster anchor** — identical call shape to `holyAuraHandler.js:113-115`, with the SP-008-family comment block mirroring `holyAuraHandler.js:12-24`.

**Effect-leg divergence (the ONE design call — documented for owner audit):** the holyAura mirror keeps its `remove_active_buff` leg because holyAura STAMPS a real 'Holy Aura' buff row; for vitality that leg is 100% dead (S175 census) and S175 mandates its DELETION — re-arming a leg just proven dead would violate Class E + the no-dead-code rule. The replacement is the **landed te-strip type** `remove_target_effect` with `{ effectKey: 'aura_of_vitality', source: casterName }`:
- Landed-type precedent: `EXPIRATION_HANDLERS['remove_target_effect']` → `handleRemoveTargetEffect` (`clearExpirationEffects.js:408-417`, registered :654).
- Finite-clock + remove_target_effect precedent: `symbolHandler.js:545` (`rounds: clock.rounds, until: clock.until` + the leg).
- NO-target-scope precedent: `protectionFromPoisonHandler.js:266`, `resistanceHandler.js:39/:107`, `compelledDuelHandler.js:117` — `{ effectKey, source }` without target.
- **No target scope is DELIBERATE:** both te faces must die at the seam — the target's badge AND the caster's free-recast gate (S176's own words: "unbroken concentration lets the free-recast window outlive the book duration"). A target-scoped leg would leave the caster's te (the gate face) alive.

**Concentration face:** stays concentration — AGENTS.md duration policy: "**Concentration stays concentration — never fabricate a clock**." The primary ender is the break seam (flushes the clock via `clearPendingExpirations` + sweeps the `duration:'concentration'` te's); the clock is the BACKSTOP (the #1191 D5 doctrine: "CONCENTRATION is the primary ender ... the clock arms ... as a BACKSTOP only"). Family-consistent: the landed holyAura/life/purity backstops equally do not end the concentration record at the clock seam (see follow-on 1).

### S177 — Holy Aura expiry-seam entry → **FIX LANDED** (Class C: the exact #1189 HALF-1 shape at the correct seam)

**Fix:** `HOLY_AURA_CLEANUP_BUFF_NAME = 'Holy Aura'` constant + the `'Holy Aura'` entry in `ACTIVE_BUFF_NAME_CLEANUP`, byte-shape-identical to the #1189 HALF-1 form:
1. **Triple-scope `removeTargetEffectsIfChanged`** — `!(te.effect === 'holy_aura' && te.target === targetName && te.source === attackerName)` (the SP-008 triple scope; `attackerName` = the clock armer = the caster, `expirationQueue.js:151`).
2. **ONE merged `setRuntimeObject` write** on the target store — the buff re-filter (§39 atomicity belt, the purity/life rationale verbatim).
3. **The holy-aura key clear = the roster drop:** this target is dropped from the caster's `holyAuraTargets` roster — the lane's NAMESAKE enforcement key (the handler's own `HOLY_AURA_TARGETS_KEY`, `holyAuraHandler.js:9/:133`; `isHolyAuraActive` / the fiend-undead blind lane `holyAuraDamageService.js:25-26` chain it; the `holy_aura_active` condition modifier matches it roster-side, `conditionEffectsInternal.js:133`). The per-target faithful clear at a per-fired-entry seam is dropping THIS target. Dirty-guarded (zero writes when the roster lacks the target — the `cleanupHolyAuraEffects:482-485` dirty-guard idiom). The roster leg is the CASTER-side store (different endpoint — no §39 inter-store reorder hazard; the life/purity entries write target-store-only because THEIR enforcement keys are per-target — holy aura is the first family member with a caster-side key).
4. **`holyAuraSaveDc` deliberately NOT cleared:** it is PER-CAST (one value for the whole cast, `holyAuraHandler.js:87`) — clearing it at a per-target seam would kill a SURVIVING target's blind-lane DC (`holyAuraDamageService.js:30-31` reads it). It goes inert once this target's te dies (the blind lane is te-gated FIRST, :20-23) and re-stamps unconditionally on the next cast. The twin test PINS the DC's survival (the over-reach avoidance is pinned, not assumed).

**Behavior after the fix:** when the rounds:10 clock matures (or a sweep seam drains it, or the concentration-break seam flushes it via `clearPendingExpirations`), `handleRemoveActiveBuff` strips the buff AND the entry strips the te + drops the roster membership in the same pass — the ghost-te window (#1191 follow-on 2, present pre-fix from round 2) is closed at the correct seam.

---

## Pins flipped / added

**Flipped (1 — strongest form, exact values; ZERO tests deleted):**
- `auraOfVitalityHandler.test.js` :538-545 (test retitled "applies healing, registers targetEffect on target and caster, arms the SP-008-family 1-minute backstop clock (te-strip leg, rounds 10, combat, NO caster anchor) and concentration"): `{ effects: [{ type: 'remove_active_buff', buffName: 'Aura of Vitality' }], rounds: undefined, expireOnCreatureName: casterName }` → `{ effects: [{ type: 'remove_target_effect', effectKey: 'aura_of_vitality', source: casterName }], rounds: 10, until: 'combat' }`. The EXACT-object pin proves the dead leg AND the anchor are ABSENT. The in-test comment records the retired pin bytes (the honest-pin record S175 demanded).

**Added (3 tests, 1 new file — the purity template's own pattern, per the task's "add the holy-aura twin"):**
- `clearExpirationEffects.holy-aura.test.js` (NEW, sibling of `clearExpirationEffects.aura-of-purity.test.js` (#1189) + `clearExpirationEffects.aura-of-life.test.js` (#1289)):
  1. **production leg purges together** — buff, te badge AND the roster membership all resolve at the seam; another target's te (different target) and another caster's te (different source, same target) survive byte-intact; the co-existing Bless buff survives; the OTHER target's roster membership survives; the per-cast `holyAuraSaveDc` survives (the over-reach avoidance pinned).
  2. **remove_active_buff leg ALONE** — proves the ACTIVE_BUFF_NAME_CLEANUP entry itself does the work: the emptied te bucket drains-to-evict (`toBeUndefined()` — the real `writeTargetEffectsBucket` → `deleteRuntimeKey` path, `targetEffectsBucket.js:100-102`) + the roster drop lands.
  3. **empty baseline no-op** — never throws; the `removeTargetEffectsIfChanged` write-gate keeps the campaign store untouched (`toBeUndefined()`); the dirty-guarded roster leg writes NOTHING when the roster is absent (`toBeUndefined()`); the per-target buff read resolves clean (`[]`).
- Lane-map header line added to `clearExpirationEffects.test.js` (that file's own convention documents each sibling leg — the #1189 purity line is the template; stacked additively on #1189's uncommitted line).

**Zero deleted.** The four refusal `addExpiration not.toHaveBeenCalled()` pins are unaffected and green.

---

## RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | affected: `auraOfVitalityHandler.test.js` (pin flipped) + `clearExpirationEffects.holy-aura.test.js` (new); controls: `clearExpirationEffects.aura-of-life.test.js` + `clearExpirationEffects.aura-of-purity.test.js` + `auraOfPurityHandler.test.js` + `holyAuraHandler.test.js` | 6 | 81 | 0 |
| 2 | shared-file neighbors: `clearExpirationEffects.test.js` (lane-map line) + `clearExpirationEffects_additional_types.test.js` (remove_active_buff delegate — behavior-neutral check: no existing test fires a 'Holy Aura' buff removal) | 2 | 40 | 0 |
| 3 | verbose confirmation: `clearExpirationEffects.holy-aura.test.js` | 1 | 3 | 0 |

- Final-state totals (unique): **8 files / 121 tests / 0 failed** (81+40; run 3 is a subset of run 1).
- **Lint:** `npx eslint src/services/automation/handlers/buffs/auraOfVitalityHandler.js src/services/automation/handlers/buffs/auraOfVitalityHandler.test.js src/services/rules/effects/clearExpirationEffects.js src/services/rules/effects/clearExpirationEffects.holy-aura.test.js src/services/rules/effects/clearExpirationEffects.test.js --max-warnings 0` → **exit 0, zero errors/warnings.**
- **Timer guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 benign UI sites; this change adds NO timers — the rounds:10 clock is the landed expiration lane).
- Full suite NOT run (leaf-executor SCOPED clause; the orchestrator owns the checkpoint sweep). Sweep delta if counted: +1 file (the holy-aura twin), +3 tests; the vitality pin flipped in place.

---

## Follow-ons (REPORTED, not touched — outside the fence / owner lane)

1. **Concentration-record residual at the clock seam (FAMILY property — owner ruling, not a leaf fix).** The landed aura-family backstops (holyAura #1191, life SP-008, purity #1189, and now vitality #1196) end the aura's FACES at maturity/sweep, but the concentration record on `combatSummary` survives until a break or a rest seam — e.g. after a matured vitality backstop, casting another concentration spell still forces a CON save against the ended "Aura of Vitality". This is the landed family shape under AGENTS.md's "Concentration stays concentration — never fabricate a clock" + the #1191 D5 doctrine; changing it (e.g. a calm_emotions_end-style concentration-ending leg) is a family-level owner adjudication.
2. **Stale-clock / re-grant edge — the S73 lane (family property).** The vitality lane arms a clock on EVERY cast with NO S73 `dropQueuedBuffExpiry` — consistent with the aura-family (life/purity also arm without a drop; the drop lane belongs to the skip-if-exists BUFF lanes, owner ruling 2026-12-22 #4→(a)). Edge: aura ends early (manual GM badge removal) → re-cast → the stale first-cast clock matures inside the NEW instance's window and strips the re-granted te early. Extending S73 to the aura family is an owner/orchestrator decision (the drop filter's shape would differ: `remove_target_effect`/`effectKey` vs `remove_active_buff`/`buffName`).
3. **`handleRemoveTargetEffect` unconditional write (`clearExpirationEffects.js:408-417`).** It writes the bucket even when nothing was filtered — a sibling no-op clock re-fire (the multi-cast case: cast 2's clock firing after cast 1's already stripped everything) costs one churn write. Landed behavior shared by EVERY `remove_target_effect` producer — not this batch's to change; a dirty-guard there is a separate adjudication.
4. **Unattributed manual-add te boundary (inherited, by design).** The backstop's scope (`effect` + `source`) cannot match a manual-add te with NO source stamp — the same boundary the #1189 entries and the landed family carry; removal stays the GM's badge-× lane (#1180 follow-on 4, CLOSED AS RECORD).
5. **`holyAuraSaveDc` residual (inert, documented).** After all of a cast's te's die, the caster's `holyAuraSaveDc` key survives until the next cast re-stamps it (`holyAuraHandler.js:87`) or the concentration seam clears it (`cleanupHolyAuraEffects:486-489`). Inert — never read once the te's are gone (the blind lane is te-gated first). Documented in the entry comment; the DC-survival is PINNED in the twin test (test 1) so the per-cast scoping decision cannot silently drift.

---

## Net change summary

- `src/services/automation/handlers/buffs/auraOfVitalityHandler.js`: `sweepClassForRounds` import + `AURA_OF_VITALITY_DURATION_ROUNDS = 10` (+ SP-008-family comment block) + the dead-clock registration DELETED and re-armed as the backstop (`rounds: 10`, `until: 'combat'`, NO anchor, `remove_target_effect` te-strip leg, no target scope) + the arm-site comment.
- `src/services/automation/handlers/buffs/auraOfVitalityHandler.test.js`: :538-545 pin flipped to the exact-object fixed shape (dead leg + anchor absence proven) + test title + the honest-pin comment. Zero deleted.
- `src/services/rules/effects/clearExpirationEffects.js`: `HOLY_AURA_CLEANUP_BUFF_NAME` constant + the 'Holy Aura' `ACTIVE_BUFF_NAME_CLEANUP` entry (#1189 HALF-1 byte-shape: te triple-scope + ONE merged target-store write + the dirty-guarded caster-side roster drop; the per-cast DC deliberately not cleared — rationale in the entry comment).
- `src/services/rules/effects/clearExpirationEffects.holy-aura.test.js`: NEW — 3 expiry-seam pins (the purity template's twin).
- `src/services/rules/effects/clearExpirationEffects.test.js`: lane-map header line only.
- No data edits. No fence violations. No in-flight-lane touches (#1194/#1195 files untouched; holyAuraHandler.js untouched). No subagents. Git read-only.
