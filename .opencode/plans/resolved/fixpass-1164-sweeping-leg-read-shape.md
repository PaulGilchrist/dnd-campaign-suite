# fixpass #1164 — S85: Sweeping-leg third chain-leg top-level damageType read — LANDED (corrupt-only → #1150[a] shape)

**Queue item:** S85 (surfaced by #1150's report-only flag §8.2, 2026-12-22 — Class C census-first).
**Verdict: CORRUPT-ONLY → FIX APPLIED.** The undefined third-leg read degrades honestly on current disk
(dead leg, loud-refusal failure mode — no fabrication, no crash, no silent skip); #1150[a]'s proven shape
applied with healthy-lane byte-identity (no disk row carries the nested shape either).

**Files touched (fence honored — MAY TOUCH set only):**
- `src/services/automation/handlers/class-fighter-rogue/executeAttackRider.js` — the read (:214) + the
  comment block recording the read shape (:195-207).
- `src/services/automation/handlers/class-fighter-rogue/combatSuperiorityAttackRider.test.js` — the
  additive fixture row (:44-51), the additive read-shape pin (:438-473), the header enumeration (:9-10).
- This plan file.

**Read-only, never edited (fence):** `public/data/maneuvers.json` (does not exist) +
`public/data/2024/maneuvers.json` + `public/data/2024/classes.json` (census reads), `executeManeuver.js`
(the twin — OUT of MAY TOUCH; reported below), `useAttackDamageResolution.js` / `attackPostProcessing.js` /
`dispatchers.js` / `combatSuperiorityQueries.js` (caller traces, read-only), #1162/#1163's in-flight sets
(untouched), `public/campaigns/**` (never). `git diff --stat` on the two fenced files shows ONLY #1150's
landed-uncommitted work + this pass's S85 edits.

---

## 1. The census (verify-first at current bytes, 2026-12-22)

### The read shape (pre-fix bytes)
`resolveOriginalAttackRoll` (`executeAttackRider.js`, pre-fix :202):
```js
const damageType = [attackInfo?.damageType, lastAttack?.damageType, maneuver.damageType]
    .find((t) => typeof t === 'string' && t.trim() !== '');
```
The THIRD chain leg read **top-level `maneuver.damageType`** — the same read-shape #1150[a] retired on
the Brutal Strike executor face. The Sweeping leg dispatches at :468 (`maneuver.effect === 'secondary_damage'`
→ `resolveSweepingAttack` → `resolveOriginalAttackRoll`).

### The disk state (re-verified — #1150's census holds at current bytes)
- `public/data/maneuvers.json` — **DOES NOT EXIST** (the 5e ruleset has no maneuver file; `loadManeuvers`
  refuses unknown versions loudly).
- `public/data/2024/maneuvers.json` — **20 rows; ZERO carry top-level `damageType`; ZERO carry
  `automation`; ZERO carry `automation.damageType`** (node census at current bytes). The `Sweeping Attack`
  row (the only `secondary_damage` row) keys: `name/description/actionType/trigger/effect/damageBonus/
  dieExpression/range` — no damageType anywhere.
- `public/data/2024/classes.json:399-418` — the disk's ONLY `attack_rider`-options shape with a nested
  damageType (the 2024 Brutal Strike class feature: `automation.damageType: 'same_as_weapon'`) — the
  #1150[a] shape reference; that row flows the PIPELINE lane (brutalStrikeSelection), never this executor.

### The production attackInfo producers (leg 1) — both typeless
- `buildRiderAttackInfo` (`useAttackDamageResolution.js:1093-1099`): `{ weaponType, isUnarmedStrike,
  targetName }` — **stamps NO damageType** (the char-sheet attack lane, :889/:1355 call sites).
- The `pendingCombatSuperiorityPrompt.attackContext` writer (`attackPostProcessing.js:221-229`):
  `{ hit, isCrit, weaponType, isUnarmedStrike, targetName, saveDc?, saveType? }` — **stamps NO damageType**
  (the modal-confirm lane, `dispatchers.js:184`).
- The maneuver object the chain receives IS the raw maneuvers.json row (`getManeuversForRules` →
  `loadManeuvers`, cached as-is — #1150's §1 census, re-verified). No runtime producer anywhere authors a
  top-level `maneuver.damageType`.

### The LIVE leg's undefined-read behavior trace (the decision driver)
1. **Leg 3 is inert on every reachable row:** `maneuver.damageType` is `undefined` for all 20 disk rows →
   the `.find` predicate (`typeof t === 'string'`) skips it → the leg contributes no value, crashes
   nothing, fabricates nothing. It is a dead belt on current disk.
2. **Healthy lanes never consult leg 3:** leg 1 is typeless in production (both producers above) → the
   chain resolves from **leg 2 (`lastAttack.damageType`)** — the attack-pipeline-stamped source (the #1106
   census; pinned at `combatSuperiorityAttackRider.test.js:366` "a typeless attackInfo falls through to
   the stashed lastAttack damageType"). Picker payload + `pendingSweepingAttack` stash + confirm-leg damage
   all carry the pipeline's real type.
3. **Corrupt lanes (all legs fail) hit the landed #1106 guard (:221-232):** `!damageType` → loud refusal —
   `console.error('[MN-018] …')` + `logFeatureRefusal` (reason `damage_type_missing`) + popup
   "…could not be resolved — no secondary damage. **Nothing spent.**" — ZERO fabricated writes (no stash,
   no chooser, no damage), and the die is UNSPENT (the `secondary_damage` spend defers to the picker
   confirm via `defersSpendToPickerConfirm` — the picker never opens, so the "Nothing spent." claim is
   TRUE at the site). Pinned at `:403` "no damageType on any leg refuses loud — no stash, no chooser, no
   spend". **This refusal shape matches #1150's executor discipline** (`refuseBrutalStrikeDamageType`:
   console.error + logFeatureRefusal + popup, zero writes; pre-spend-true).
4. The retired legacy tail (`(console.error(...), 'Slashing')` — loud-but-fabricating) is already gone
   (#1106/#1098 family law); nothing in the current chain fabricates.

## 2. The verdict — CORRUPT-ONLY (evidence-backed)

- **No fabricated value, no crash, no silent skip:** the undefined read's only reachable effect is feeding
  the loud guard when it is the last leg standing — the honest face.
- **Nothing is load-bearing on the current undefined behavior:** leg 3 contributes nothing on ANY reachable
  row (zero rows carry the top-level shape), and switching to `maneuver.automation?.damageType` also
  contributes nothing on ANY reachable row (zero rows carry `automation` either) → the `.find` result is
  **identical for every reachable input** → picker payload, stash, chooser description, confirm-leg damage,
  and the refusal path are all **byte-identical pre/post**.
- **Not pinned:** no test pins the top-level read (every Sweeping fixture is typeless — the fixture census
  below); no pinned intentional contract depends on it.
- **Not ambiguous:** the read matched NO disk shape — the #1150[a] fix's exact premise, one instance over.
- **Live-leg caution honored:** the fix changes NO observable behavior on any reachable lane (byte-identity
  proven by the census + the green control pins); the only behavior delta is for a hypothetical row that
  authors `automation.damageType` — which is precisely the belt's purpose.

## 3. The fix (#1150[a]'s proven shape — no parallel systems)

- **The read (:214, post-fix):** `[attackInfo?.damageType, lastAttack?.damageType, maneuver.automation?.damageType]`
  — the nested disk shape, where the executor's `isBrutalStrikeRider` gate and `resolveBrutalStrikeDamageType`
  already read. The validate-first discipline is UNCHANGED (the `.find` string guard + the :221 loud refusal
  stay exactly as landed — this pass moves the read, never the guard).
- **The comment (:195-207):** records the read shape + the census + both typeless production producers, so
  the next reader sees why the leg is a belt and where its value comes from on current disk.
- **The refusal message (:234) unchanged:** "neither the attack context, lastAttack, nor the maneuver row
  carries a damageType" remains accurate under the nested read (a row carrying the type under `automation`
  now resolves; a row carrying it nowhere still refuses).
- **Token semantics NOT added to leg 3:** the chain's concept is "first non-empty authored/pipeline source
  wins" (legs 1-2 are real pipeline types); a `same_as_weapon` token on leg 3 has no resolution machinery
  here and no disk precedent on this lane — a semantics question for a hypothetical future row →
  owner short-list note (§6.2), not implemented.

## 4. Pin handling

- **Fixture migration: NONE NEEDED** — the Sweeping-lane fixtures (`Sweeping Attack` :39, `Custom Sweep`
  :42-50 region) carry NO damageType at all; they already match both the disk shape and the new read shape.
  (#1150's migration covered the options-lane fixtures only.)
- **Added (1 pin):** `'Sweeping Authored'` fixture row (:51 — `automation: { damageType: 'slashing' }`, no
  `options`/`type` so `isBrutalStrikeRider` stays false and the picker-lane dispatch holds) + the test
  "Sweeping Attack: an automation.damageType row resolves via the third chain leg" (:438-473): typeless
  production attackInfo + no lastAttack → the nested read is the resolver's last leg → modal opens,
  payload + stash carry `'slashing'`, chooser description carries `4 slashing damage`, and the W10(a)
  no-spend-at-open contract holds. **The regression hole it closes:** every other Sweeping fixture is
  typeless, so a revert to the retired top-level read (or a deletion of the leg) would pass all other pins
  silently — this pin is the only proof the nested read exists at the site.
- **Zero pins deleted-to-pass.** The byte-identity controls all stayed green unmodified: the :366
  lastAttack fall-through pin, the :403 corrupt-face refusal pin, the :325 chooser-modal pin, the
  `executeManeuver.mn018` twin pins, the confirm-leg pins.

## 5. RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | `combatSuperiorityAttackRider.test.js` (executor lane pins — primary; 29→30 = the new pin) | 1 | 30 | 0 |
| 2 | `class-fighter-rogue/` dir (executor family + maneuver family + #1150 landed pins + #1123 guards + Sweeping twin + confirmSpend; 598→599 = the new pin) | 43 | 599 | 0 |
| 3 | Controls: Sweeping lanes (`combatSuperiorityUtils.sweeping` + `executeManeuver.mn018` + `executeManeuver.pendingPromptDamage`) + #1150 control set (`attackRollBonuses-brutalStrike` + `brutalStrikeSelection` + `contextBuilder-sync.brutal-strike` + `useAttackDamageResolution.automationDamage`) + #1154 adjacent (`reactionDamageHandler` ×3) + `earlyReturns-generic` canary | 11 | 191 | 0 |

- **`npm run lint`: CLEAN — 0 errors, 0 warnings** (zero foreign transients observed at run time from
  #1162/#1163's in-flight lanes).
- **`node .opencode/plans/no-timers-guard.mjs`: OK** — 53 timer sites, all benign UI categories (no timers
  added by this pass).
- Full suite NOT run (orchestrator owns the checkpoint sweep — stacking on sweep #154 GREEN baseline
  4083/40,518/0; expected delta from this pass: +0 files / +1 test).

## 6. Follow-ons triaged per the charter

1. **[Class C — family extension, AUTO-DISPATCH class, OUT of this pass's fence → orchestrator dispatch]
   The `executeManeuver.js` twins carry the SAME retired top-level read:**
   - `:420` (MN-012 damage-bonus rider): `[lastAttack.damageType, maneuver.damageType].find(...)`
   - `:709` (MN-018 Sweeping twin): `[lastAttack.damageType, maneuver.damageType].find(...)`
   The #1150[a]/S85 census governs IDENTICALLY (same maneuvers.json rows: zero carry either shape; the
   twins' loud refusals at :422/:711 are the same honest face; their own comments already carry the census
   note "maneuvers.json census: zero damageType authoring"). The proven shape applies verbatim
   (`maneuver.automation?.damageType` + the same additive-pin idiom — `executeManeuver.mn018.test.js` and
   `executeManeuver.pendingPromptDamage.test.js` fixtures are typeless today, so the same regression-hole
   argument holds). **NOT touched here** — MAY TOUCH is exhaustive (`executeAttackRider.js` + co-located
   tests + this plan file); `executeManeuver.js` is on no in-flight fence list, so no collision — a clean
   separate dispatch. Divergence check: none — the instances are IDENTICAL in shape, guard, and census.
2. **[Owner short-list — low priority, semantics, unreachable] Leg-3 `same_as_weapon` token semantics:**
   if a FUTURE maneuvers.json `secondary_damage` row authors `automation.damageType: 'same_as_weapon'` and
   BOTH attack legs are typeless, the chain takes the literal token into the stash/chooser/damage (no
   resolution machinery on this chain; the disk's token-carrying row flows the pipeline lane instead).
   Unreachable on current disk (zero rows carry `automation`). What the field MEANS on this lane is a
   semantics question (charter hard-gate 3) → owner ruling required before any token handling is authored.
3. **[Informational — no action] The Sweeping refusal runs POST-roll (unlike #1150's pre-roll gate):**
   the die is rolled, then the chain refuses — but the spend defers to the picker confirm (picker never
   opens), so "Nothing spent." is TRUE at the site and no die is lost. This is the landed #1106-era shape;
   not a defect, not changed by this pass.
4. **[Informational — #1150 §8.1 carry-over, unchanged] The picker TRIGGER_MATCHERS gap** for
   `strength_attack_hit_after_reckless` remains a pinned intentional contract (MN-014 default-false
   exclusion) — no interaction with this pass.
5. **NO Class A/B/D/E items surfaced** — no new fallback faces (the guard/refusal machinery is the landed
   no-fallback shape), no data errors (the disk rows are honest: they author no damageType because the
   rules don't put one there — the type comes from the attack), no dead-code conversion (the leg is the
   faithful belt #1150 ruling #5's KEEP-honest philosophy preserves), no log-row honesty changes.

## 7. What a future authored Sweeping row gets (the belt's promise)

A maneuvers.json row with `automation: { damageType: 'slashing', … }` (no `options`/`attack_rider` type):
- The third chain leg resolves the nested type when both attack legs are typeless (pinned, §4).
- Healthy lanes keep resolving from the pipeline-stamped `lastAttack` (leg 2) — byte-identical to today.
- All legs typeless → the loud #1106 refusal: no stash, no chooser, no damage, no spend, true "Nothing
  spent." — unchanged.
