# Fixpass #1275 — S243 castNoSpellAttack level semantics (book's category law)

**Queue line:** S243 — castNoSpellAttack level semantics [#1218 RE-ADJUDICATED — the BOOK's category law answers the direction]
**Date:** 2026-12-23 · **Fixpass:** #1275 · **Executor:** leaf subagent (no delegation) · **Git:** read-only
**Method:** verify-first content-grep at current bytes → laundered-level consumer census → per-face book-category-law application (B5-13 idiom) → valve check → pins + mutant-verify.
**Verdict:** **FIXED** — the `attack.spellLevel || 0` read (×3) is retired; the level-keyed free-cast face REFUSES a non-spell (consultation retired, honest `false`); the level-keyed spell machinery receives the lane's own no-spell-level shape. Valve did NOT fire (the lane's metamagic eligibility is already category-honest — see §4).

---

## 1. CENSUS (verify-first at current bytes)

### 1a. The laundered-level face

`src/hooks/combat/useActionSpellMetamagic.js` — `castNoSpellAttack` (the no-spellbook feature-attack cast lane, reached from `resolveSpellDamage`'s `!spell` branch at :241 for non-bonus-sorcerers). The retired tail was `attack.spellLevel || 0` at **three** faces:

| # | Site (pre-fix) | Read | Fed into |
|---|---|---|---|
| L1 | :169 | `isFreeCastAuthorized(playerStats.name, attack.name, attack.spellLevel \|\| 0, …)` | the free-cast authorization flag |
| L2 | :171 | `prepareSpellCast({ name, level: attack.spellLevel \|\| 0, baseLevel: 0 }, …)` | the preparation pipeline's level |
| L3 | :178 | `executeSpellCast({ name, level: attack.spellLevel \|\| 0, baseLevel: 0 }, …)` | the execution pipeline's level |

### 1b. #1218 zero-producers finding — RE-VERIFIED, NOT STALE

Content-grep of `spellLevel` across `src/` at current bytes:

- **The ONLY stamper of `attack.spellLevel` on an attack row in the whole tree is the test fixture** `useActionSpellMetamagic.test-utils.js:26 makeAttack` (`spellLevel: 3`).
- Production attack-row builders never stamp it:
  - `CharActions.jsx` — **zero** `spellLevel` matches. Attack rows are `{ ...attack }` (raw feature/weapon row, :717) or `resolveActionSpellRow` (spreads the spellbook row — carries `level`, never `spellLevel`).
  - `CharBonusActions.jsx` `buildBonusSpellAttackItem` (:343) — spreads the spellbook row (`...spell`), carries `level`, never `spellLevel`.
  - The upcast picker rides `upcastLevel` (SpellDetailPopup), never `attack.spellLevel`.
- The guarded sibling faces in the same file (`castKnownSpell` :204, `resolveSpellDamage` sorcery queue :257, `castSpellAttackWithoutMetamagic` :326) are behind the landed #1080 `attack.spellLevel == null && spell.level == null` guards — they do NOT launder (the guard refuses when both faces are nullish; `attack.spellLevel || spell.level` resolves to the spellbook `level` in production). **Untouched by this pass.**

→ The `|| 0` tail fired on **EVERY** production row reaching `castNoSpellAttack` (not corrupt-only) — laundering the row's honest level-absence into a fabricated cantrip level. #1218's grep-proven zero-producers finding holds verbatim.

### 1c. Consumer table — WHICH faces consume the laundered level

The laundered `0` flows into three spell-cast-pipeline faces (all LEVEL-KEYED) — and **zero metamagic faces**:

| Face | Level dependence (evidence) | Verdict |
|---|---|---|
| **`isFreeCastAuthorized`** (L1) | **LEVEL-KEYED** — every free-cast grant branch keys the spell level: mastery `spellLevel === 1/2` (spellPreparationService.js:330-331), Signature Spells `=== 3` (:334), Mystic Arcanum 6–9 (:347), `featureLevel === spellLevel` (:116), ritual-adept base-level equality (:455), `pastBaseLevel` escalation gate (:85). | **REFUSES a non-spell** — no free-cast grant can authorize a feature attack. Consultation retired. |
| **`prepareSpellCast`** (L2) | **LEVEL-KEYED branch** — `isCantrip = spell.level === 0` (:1398) selects the no-slot/no-concentration branch vs the leveled slot-payment/concentration branch. | Receives the lane's own no-spell-level shape (`level: 0`), never the row's face. |
| **`executeSpellCast`** (L3) | **LEVEL-KEYED** — damage ladder `spell.level === 0 ? playerStats.level : spell.level` (execution/index.js:75), log-row `spellLevel: spell.level \|\| 0` (:364), `isCantrip` stamps `baseLevel === 0 \|\| level === 0` (:382/:1019). | Receives the lane's own no-spell-level shape (`level: 0`), never the row's face. |

**Metamagic faces — NONE consume the laundered level:**
- The sorcery metamagic queue (`resolveSpellDamage` :282-305), `queueSpellAttackMetamagic` (:363), and the chooser `handleActionMetamagicConfirm`/`Skip` are ALL gated on a known spell (`spell` found in `playerStats.spellAbilities.spells`).
- `castNoSpellAttack` passes `metaCtx = {}` and **never arms `pendingActionMetamagic`** — a feature attack reaches no metamagic option face (no Heightened/Careful/Twinned/Distant/Psionic, no SP spend, no chooser).
- A bonus-sorcerer with a no-spellbook attack routes to `handleAttackClick` (the level-free weapon-attack lane, :245-248) — not the spell pipeline at all.

---

## 2. THE BOOK'S CATEGORY LAW — applied per face

**The law (work line, verbatim):** *"feature attacks are NOT spells → they carry NO spell level → level-dependent metamagic faces REFUSE, level-free faces PROCEED [category-honest]."*

A no-spellbook feature attack (Dragon Breath, a breath weapon, a save-DC feature) is a **feature**, not a spell. It carries no spell level. The `attack.spellLevel || 0` read was a **B5-13 silent value-fabricating fallback** on a face production rows never stamp and the category law says can never exist — laundering the honest level-absence into a fabricated cantrip (level-0 spell) level on every production row.

**Per-face application (B5-13 idiom — validate-first, honest absence, zero fabricated writes):**

1. **`isFreeCastAuthorized` (level-keyed) → REFUSE.** A free-cast grant authorizes casting a *spell* at a *level*; a feature attack is neither. The face cannot honestly answer for a non-spell, so it refuses: the consultation is **retired** and the honest `false` rides instead. (Its output was provably dead anyway — `prepareSpellCast`'s cantrip branch returns at :1403-1407 **before** reading `freeCastAuthorized`, so the consulted value never reached any write.)
2. **`prepareSpellCast` / `executeSpellCast` (level-keyed machinery) → receive the lane's OWN no-spell-level shape.** The pipeline understands only levels; its sole no-slot/no-concentration shape is the cantrip branch (`level: 0`) — mechanically correct for a feature attack (it pays no slot, concentrates on nothing). The lane now passes `level: 0` as **its own documented shape**, never a read of the row's nonexistent level face.

**Landed idiom reused:** the #1151[a] valve / #1218-face-27 *retirement* form (a proven-fabrication tail is DELETED with a census comment, not guarded into blankness) — the absence here is **categorical** (feature attacks have no level by the book), not a corrupt-row data hole, so a runtime `== null` refusal guard would be the WRONG shape (it would refuse every legitimate production row — the #1218 automationCollector exclusion). The honest-absence shape is: omit the fabrication, pass the honest value, the cast proceeds. (Compare the beaconOfHopeHandler.js:74-76 honest-absence precedent — omit the fabricated level, effect unaffected; no console.error because nothing is defective.)

---

## 3. THE FIX (shipped)

**`src/hooks/combat/useActionSpellMetamagic.js` — `castNoSpellAttack` (the only production edit):**
- RETIRED the `isFreeCastAuthorized(playerStats.name, attack.name, attack.spellLevel || 0, …)` consultation (L1). The honest `freeCastAuthorized: false` now rides the prepare opts (a feature attack is never free-cast authorized).
- RETIRED `level: attack.spellLevel || 0` → `level: 0` (L2 prepareSpellCast + L3 executeSpellCast) — the lane's own no-spell-level shape.
- A category-law docblock records the census + the per-face refusal/shape rationale.
- **Production behaviour is byte-identical** for every production row (which never stamps `attack.spellLevel`, so `|| 0` already produced `0`; the consulted free-cast value was `false` and dead). The fix removes the B5-13 fabrication + the dead level-keyed consultation and makes the lane category-honest; it changes behaviour only for a row that DID stamp a stray `spellLevel` (test-fixture-only today), which the lane now correctly ignores.

**No other file edited.** The `isFreeCastAuthorized` import stays (still used by `castKnownSpell` :233 + `castSpellAttackWithoutMetamagic` :355 — the known-spell lanes, byte-untouched).

---

## 4. VALVE CHECK — did NOT fire

The valve: *"if the census shows the lane's metamagic ELIGIBILITY itself is a category error [feature attacks should not reach ANY metamagic face], STOP + report."*

**Census result (§1c):** feature attacks reach **NO** metamagic face. The chooser/queue/confirm/skip faces are all gated on a known spell; `castNoSpellAttack` passes `metaCtx = {}` and never arms a pending; a sorcerer's no-spellbook attack routes to the level-free `handleAttackClick` lane. **The lane's metamagic eligibility is already category-honest** (no metamagic for non-spells). The valve does NOT fire — the laundered-level consumers are spell-*cast-pipeline* faces, not metamagic faces, and §2 applies the category law to them. No new eligibility system was built (none was needed).

---

## 5. PINS + MUTANT EVIDENCE

**`src/hooks/combat/useActionSpellMetamagic.castClick.test.js`** — new describe `castNoSpellAttack category law (no spell level)` (+2 pins):

1. **Level-dependent-face refusal falsifier** — *"a feature attack takes NO fabricated level: a stray row spellLevel is never consumed and the level-keyed free-cast face is never consulted."* A feature-attack row carrying a stray `spellLevel: 3` (the makeAttack fixture shape) → `isFreeCastAuthorized` **not called** (the level-keyed face REFUSES a non-spell) + `prepareSpellCast`/`executeSpellCast` receive `level: 0` (the lane's no-level shape, never the stray 3) + `freeCastAuthorized: false` + `pendingActionMetamagic` null.
2. **Level-free-face control** — *"a production-shape feature attack (no spellLevel) still proceeds at the lane no-level shape."* A production-shape row (no `spellLevel`) → the cast proceeds: prepare + execute each called once at `level: 0`, `freeCastAuthorized: false`, free-cast face not consulted, no pending.

**Never deleted a test.** The 6 existing castClick pins are byte-unchanged (the `[]`-spells unknown-attack case at :88 only asserts prepare/execute were called — still true). The known-spell sizing pins (attackClick.test.js:219-250, incl. the `isFreeCastAuthorized … 3` pin at :229) are the **known-spell lane** (`castSpellAttackWithoutMetamagic`, spellbook rows) — disjoint from this fix, byte-identical.

**MUTANT-VERIFY (executed):** the pre-fix code was temporarily reintroduced (`attack.spellLevel || 0` ×3 + the free-cast consultation). Both new pins **FAILED** against the mutant:
```
× a feature attack takes NO fabricated level … → AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times
× level-free control …                          → AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times
Tests  2 failed | 6 passed (8)
```
The fix was then restored; both pins pass. (Pin 1 carries two independent falsifiers — the free-cast-face assertion AND the `level: 0`-not-3 assertion — so removing either still falsifies the mutant.)

---

## 6. RAW vitest numbers

```
Affected file (post-fix):
  npx vitest run useActionSpellMetamagic.castClick.test.js
  → Test Files 1 passed (1) · Tests 8 passed (8) · Duration 403ms

Metamagic family controls (7 files: base + castClick + attackClick + confirm +
  skip + aoeClick + modalRouting):
  → Test Files 7 passed (7) · Tests 52 passed (52) · Duration 521ms

#1218 lane + spell-metamagic gate controls (useSpellMetamagicGates + spellGates +
  useConfirmableFlow + useSpellMetamagicFlow):
  → Test Files 80 passed (80) · Tests 592 passed (592) · Duration 4.08s

Spell-metamagic popup/handler controls (MetamagicPopup + useMetamagic +
  CharBonusActions.spellCasting):
  → Test Files 3 passed (3) · Tests 43 passed (43) · Duration 656ms

Mutant-verify (pre-fix reintroduced): castClick → 2 failed | 6 passed (8)
  [both new pins fail — falsification proven; fix restored → 8 passed]

eslint (useActionSpellMetamagic.js + useActionSpellMetamagic.castClick.test.js)
  --max-warnings 0 → LINT_CLEAN (exit 0)
```

Scoped per discipline — full suite NOT run. No timers added (no-timers guard untouched). No data file edited. No campaign data touched (code-only lane; test-campaign not needed). Git read-only throughout.

---

## 7. FOLLOW-ONS (report — DON'T touch; out of fence)

1. **Downstream residual category label (out of fence — spellCastService/spellPreparationService).** The lane now passes the pipeline's `level: 0` no-slot shape explicitly, but the pipeline's internal vocabulary still labels it a cantrip: `logGenericSpellCast` stamps `spellLevel: 0` on the chronicle `spell` row (execution/index.js:364) and the `isCantrip` stamps fire (:382/:1019). A fully category-honest chronicle would omit/blank the spell level for a feature attack — but that requires a "not-a-spell" shape in the preparation/execution pipeline, which is **outside this fixpass's fence** (the castNoSpellAttack metamagic-gate lane file + its tests). If the owner wants the chronicle to stop calling feature attacks level-0 spells, that is a pipeline-shape build (owner/feature-scope call), not a gate-lane fix. The lane-side fabrication (the read + the dead consultation) is fully retired here.
2. **#1218 follow-on 3 (Class E dead-stamp) — still open, NOT this pass.** `useActionSpellMetamagic.js` `queueSpellAttackMetamagic` retains the inert post-guard `spell.level || 0` tails at :391/:394/:404 (the :364-371 comment claims "retired" while the bytes retain them; inert behind the :372 `spell.level == null` guard). Class E verify-trace-then-DELETE candidate — separate lane, separate fixpass. NOT touched here (this pass's named face is the `attack.spellLevel` set in `castNoSpellAttack`).
3. **In-flight lanes untouched per fence:** #1273 [REMOTE] (Holy Aura / Sleet Storm / Dominate Monster / Resistance rider lanes — execution/triggerSpells), #1274 [LOCAL] (spellCalc.js + Wizard Signature Spell data row). Both disjoint from the metamagic gate — verified at current bytes (working-tree modifications to spellCalc.js / execution/index.js / triggerSpells.js are those passes'; this pass's edits are confined to useActionSpellMetamagic.js + castClick.test.js).

---

## Files touched (fence audit)

- `src/hooks/combat/useActionSpellMetamagic.js` — `castNoSpellAttack`: retired the `attack.spellLevel || 0` read (×3) + the dead level-keyed `isFreeCastAuthorized` consultation; honest `freeCastAuthorized: false` + the lane's own `level: 0` no-spell-level shape; category-law docblock. **Only production edit.**
- `src/hooks/combat/useActionSpellMetamagic.castClick.test.js` — +2 pins (refusal falsifier + level-free control) in a new describe.
- No other file edited. `.opencode/plans/test-maintain-bugs.md` / `test-maintain-gated.md` queue-line updates are the orchestrator's lane, not touched here.