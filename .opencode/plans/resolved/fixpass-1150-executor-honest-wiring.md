# fixpass #1150 — S74: executeAttackRider Brutal Strike executor — KEEP, FULLY WIRED HONEST

**Owner ruling #5 (SESSION 35, 2026-12-22 — gated.md FINAL RULINGS stamp): KEEP, FULLY WIRED HONEST.**
The lane is production-dead on current disk (zero maneuvers.json rows carry `automation`) but the file's
Sweeping leg is LIVE. Keep + wire honest; no deletion, no Class E conversion.

**Files touched (fence honored):**
- `src/services/automation/handlers/class-fighter-rogue/executeAttackRider.js` (+104/−27 region; the executor)
- `src/services/automation/handlers/class-fighter-rogue/combatSuperiorityAttackRider.test.js` (+44/−~12; co-located pins)

**Read-only, never edited (fence):** `attackRollBonuses.js` [#1148 IN FLIGHT], all data files
(maneuvers.json/2024/classes.json = census reads only), `public/campaigns/**` (never touched), #1149's
steps-lane set, #1144/#1145's uncommitted sets, `spellCalc.js`. `git diff --stat` confirms ONLY the two
fenced files changed in this lane.

---

## 1. Disk-shape census (verify-first at current bytes — #1123 playbook lens (a): the FULL collector chain)

### The raw disk rows
- `public/data/2024/maneuvers.json` — **20 rows; ZERO carry `automation`; ZERO carry top-level
  `damageType`; ZERO carry `automation.damageType`** (node census at current bytes, 2026-12-22). The 9
  `attack_rider` rows: Disarming / Distracting / Goading / Maneuvering / Menacing / Precision / Pushing /
  Sweeping / Trip — none with options. **The `isBrutalStrikeRider` lane (options + type `attack_rider`)
  is PRODUCTION-DEAD — the ruling's context re-verified.** No top-level `public/data/maneuvers.json`
  exists; the 5e ruleset has no maneuver file (`loadManeuvers` refuses unknown versions loudly).
- `public/data/2024/classes.json:395-419` — the REAL 2024 Brutal Strike (Barbarian lv9 class feature).
  Its automation block is the ONLY `attack_rider`-options shape the app authors on disk:
  `automation: { type: 'attack_rider', damageExpression: '1d10', damageType: 'same_as_weapon', trigger:
  'strength_attack_hit_after_reckless', oncePerTurn: true, chooseOne: true, options: [Forceful Blow,
  Hamstring Blow], casting_time: 'passive' }` — **`damageType` nested UNDER `automation`, no top-level
  `damageType` on the row.** This is the disk class-feature automation shape the ruling named.

### Through the collector chain (lens (a) — never the raw disk row alone)
- **Executor lane consumption:** `executeAttackRiderManeuver` looks the maneuver up in
  `getManeuversForRules` → `loadManeuvers` (raw rows, no transform; `combatSuperiorityQueries.js` caches
  them as-is). The runtime `maneuver` object IS the raw maneuvers.json row. Entry points:
  `dispatchers.js:184` (combat_superiority modal confirm) + `useAttackDamageResolution.js:849/:1282`
  (char-sheet attack lane) — both carry a maneuvers.json row name.
- **Pipeline lane consumption:** `applyBrutalStrikeBonuses` (`attackRollBonuses.js:390-412`) reads the
  `_brutalStrikeActive`/`_brutalStrikeEffects` stickies + `playerStats.automation.actions/passives`
  (class-feature rows via the collector) → `selectBrutalStrikeRiders` filters `type === 'attack_rider'`
  + `trigger === 'strength_attack_hit_after_reckless'` + `damageExpression` → rolls, labels, applies te,
  consumes the stickies.
- **The bridge check (`rules/core/maneuvers.js` `processManeuvers` — the SOLE maneuvers.json→automation
  bridge):** it transforms ONLY `bonus_action` / `reaction` / `grant_attack` / `movement` / `skill_check`
  rows, and its synth automation blocks copy a FIXED field list (type/maneuverName/actionType/trigger/
  effect/saveType/…/dieExpression) — **`attack_rider` rows are NEVER transformed into automation
  actions, and the row's own `automation`/`options`/`damageType` fields are NEVER forwarded.**

## 2. The read-shape fix [a]

`resolveBrutalStrikeDamageType` read `maneuver.damageType` (TOP-LEVEL) — a shape **NO disk row carries**
(neither the maneuvers.json rows nor the classes.json class-feature row authors a top-level damageType;
the #1112-era fixtures carried it as a fixture invention). **Fixed to `maneuver.automation?.damageType`**
— the disk class-feature automation shape, which is also where the `isBrutalStrikeRider` GATE already
reads from (`maneuver.automation?.options` / `?.type`): the gate and the read now live at the same place.
The `'same_as_weapon'` token resolution is UNCHANGED (#1112's landed frenzyDamageLabel precedent:
resolves against `attackInfo.damageType`, else loud refusal — never fabricate). The refusal's
`console.error` diagnostic payload moved to the same read (`authored: maneuver.automation?.damageType`).

**Fixture migration (no-legacy law):** the three options-lane fixtures in
`combatSuperiorityAttackRider.test.js` authored damageType at the TOP LEVEL (legacy fixture shape).
Migrated in the same change to the disk-canonical shape — damageType ONLY under `automation`:
- `'Brutal Strike'` (healthy explicit-type control): `automation.damageType: 'slashing'`, no top-level
  field — mechanics bytes unchanged ('Goblin takes 4 slashing damage').
- `'Brutal Strike Token'` (Class C token control): `automation.damageType: 'same_as_weapon'`, top-level
  removed — token resolves against the attack row.
- `'Brutal Strike Typeless'` (corrupt face): unchanged — no damageType anywhere → loud refusal.

## 3. The spend-gap resolution [b] — WIRE the spend (evidence-backed decision)

**The gap (gated.md item 5, verified at current bytes):** the executor rolls the die (`rollManeuverDie`)
but the spend-skip was keyed on the EFFECT KEY (`effect === 'secondary_damage' || 'ally_movement'`).
An options row carrying `effect: 'secondary_damage'` (the test-fixture/disk-shape pairing) hit the skip,
then dispatched to `applyBrutalStrikeRider` — which applies damage IMMEDIATELY with no picker/confirm leg
— so the die was **never spent**: a silent roll-then-no-spend, a free maneuver.

**Decision: WIRE the spend** (not refuse-and-no-roll), because:
1. The lane NEEDS the roll — `dieValue` IS the secondary damage amount; there is no healthy-row path
   that avoids rolling.
2. The file's own landed doctrine (the W10(a) comment, owner ruling 2026-12-20 B4-4): *"Every other
   effect in this executor applies immediately (no picker, no cancel face) and keeps the handle-time
   spend."* The options lane IS immediate — the deferral was wrongly catching it by effect key.

**The shape landed (reuses the file's landed idioms — no parallel systems):**
- `defersSpendToPickerConfirm(maneuver, brutalStrikeRider)` — the deferral now keys on the TWO PICKER
  LANES (Sweeping open / Maneuvering ally open — whose confirm legs spend via
  `spendSuperiorityDieOnConfirm`), never the effect key alone. **The spend rule mirrors the dispatch
  rule — one key (`isBrutalStrikeRider`), both seams** — so a row can never be spent as an immediate
  lane yet dispatched as a picker lane. Relentless free-d8 semantics ride `expendedDie` unchanged
  (no decrement on the free roll).
- **The refusal stays PRE-SPEND-TRUE (#1119/S66 doctrine):** `refusalLog.js:44` hardcodes
  `"Nothing spent."` in every W13=A refusal row — a claim TRUE only before any spend. Wiring the spend
  at the handle-time seam would have made the in-rider refusal a POST-spend site (false claim — the
  exact S66 defect class). So the damageType gate was hoisted BEFORE the die roll as
  `gateBrutalStrikeDamageType` — the file's own third pre-roll gate (MN-015 size gate / #27 ally gate
  doctrine: *"a refusal never expends a die"*). Consequences: corrupt row → refusal with NO roll, NO
  spend, the W13=A popup + `logFeatureRefusal` row ("Nothing spent.") TRUE; healthy row → gate passes →
  roll → handle-time spend → immediate apply.
- **Single-sourced refusal:** `refuseBrutalStrikeDamageType` — ONE refusal shape (console.error +
  logFeatureRefusal + popup), used by BOTH the pre-roll gate and the rider's own guard (no duplication).
- **Complexity ratchet:** `executeAttackRiderManeuver` sat at EXACTLY the 15 ceiling pre-change; the
  inline gate + spend predicate pushed it to 18 (lint warning). Both conditions extracted into
  sibling-idiom helpers (`gateBrutalStrikeDamageType` — 4 params; `defersSpendToPickerConfirm` — 2
  params; both under max-params 5). Function is back at ≤15; lint clean. **Observation: the function
  is once again AT the ceiling — any future addition to it needs another extraction first.**

## 4. Collision analysis [c] — NO collision; lanes structurally disjoint

- **Row sets are disjoint by file:** the executor consumes maneuvers.json rows (picker lookup by name);
  the pipeline consumes classes.json class-feature rows (via `playerStats.automation.actions` + the
  `_brutalStrikeActive` sticky). A maneuvers.json options row can NEVER be the Barbarian's class-feature
  row and vice versa.
- **No bridge exists:** `processManeuvers` (the sole maneuvers.json→automation bridge) skips
  `attack_rider` rows entirely and never forwards `automation/options/damageType` (§1). The pipeline's
  `selectBrutalStrikeRiders` never sees a maneuvers.json row; the executor's lookup never sees a
  classes.json row. **No double-fire path in code.** The only theoretical collision is a data-authoring
  collision (same feature authored in BOTH files) — a data question, not a lane collision.
- **`applyBrutalStrikeRider` (executor) vs `applyBrutalStrikeBonuses` (pipeline):** different modules,
  different triggers (executor: picker-selected rows; pipeline: `strength_attack_hit_after_reckless` +
  sticky), different log rows (executor: `ability_use` with the die description + applied claim;
  pipeline: `used X on Y` + sticky consumption). The honest wiring (handle-time spend on the immediate
  lane) does NOT make the executor lane fire on the real Brutal Strike — it only makes a FUTURE
  maneuvers.json options row spend honestly when one is authored.
- **#1148 FOREIGNNESS NOTE (fence directive):** `attackRollBonuses.js:399` still carries the
  `(rider.damageType || 'same_as_weapon')` fabrication face at current bytes — #1148 (S70, both halves)
  is IN FLIGHT on that file. This pass READ it read-only for the collision analysis; ZERO interaction
  with the executor lane (disjoint lanes, disjoint row sets, no shared code — `resolveBrutalStrikeDamageType`
  is executor-local). Any label-resolver changes #1148 lands cannot affect this wiring. Not attributed,
  not reverted; the #1123 `heavyWeaponRiderLabel` resolver (:124-128) was read as the reference precedent
  the ruling cited.

## 5. Guards-verified record ([c] — #1123/#1112 guards stay)

- `resolveBrutalStrikeDamageType` (#1112's landed no-fallback resolver): KEPT — only its read path moved
  to the disk shape; token resolution + loud refusal unchanged.
- `applyBrutalStrikeRider`'s in-rider validate-first guard (#1112 landed shape): KEPT as the rider's own
  contract (the pre-roll gate normally catches the face first; the guard is the function's honest
  self-contract for any future caller), single-sourced through the shared refusal builder.
- The Sweeping leg's landed guards (the #1106/#1112/#1123-era damageType triple resolution + loud
  refusal at `resolveSweepingAttack`, the no-fallback `resolveOriginalAttackRoll` chain): UNTOUCHED —
  the ruling scoped [a] to the Brutal Strike executor face; the Sweeping leg is LIVE and its chain is a
  different concept (three authored legs, first two the pipeline-stamped sources).
- The MN-015 size gate + #27 ally gate (pre-roll doctrine): UNTOUCHED — the new gate joins them as the
  third pre-roll gate in the same uniform `const XRefusal = …; if (XRefusal) return XRefusal;` idiom.
- `isBrutalStrikeRider` itself: UNTOUCHED (already reads the correct `automation.options/type` shape).

## 6. Pins (strongest-form)

- **Migrated (no-legacy):** 3 options fixtures — damageType moved top-level → `automation.damageType`
  (the disk shape); the healthy control's mechanics bytes byte-identical.
- **Added:** handle-time spend pin on the healthy options lane
  (`setRuntimeValue('TestFighter', 'superiorityDice', 3, …)` — the die is not free).
- **Strengthened:** both corrupt-face refusal pins now also prove PRE-ROLL + PRE-SPEND
  (`rollExpression` not called; `setRuntimeValue` not called at all — the W13=A "Nothing spent." row is
  TRUE at the site). The deferred-spend sides (Sweeping open / ally_movement open) stay pinned in their
  own tests (byte-identity controls — green).
- Zero pins deleted-to-pass; the only pin changes are the mandated fixture migration + strengthening.

## 7. RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | `combatSuperiorityAttackRider.test.js` (executor lane pins — primary) | 1 | 29 | 0 |
| 2 | `class-fighter-rogue/` dir (executor family + maneuver family + #1112/#1123 guard pins + Sweeping twin + #1119 Menacing W13=A shape + confirmSpend) | 43 | 598 | 0 |
| 3 | Controls: `attackRollBonuses-brutalStrike` + `brutalStrikeSelection` + `contextBuilder-sync.brutal-strike` + `useAttackDamageResolution.automationDamage` (#1123 S54 end-to-end) + `earlyReturns-generic` canary | 5 | 32 | 0 |
| 4 | Lens (b) hook family: `useAttackDamageResolution.maneuvers/.missManeuver/.mn015SaveDc` + `useCharActionsAttackHandlers.improvedBrutalStrike` | 4 | 32 | 0 |
| 5 | (post-extraction re-run) `class-fighter-rogue/` dir | 43 | 598 | 0 |
| 6 | (post-extraction re-run) controls 3+4 combined | 9 | 64 | 0 |
| 7 | (final) `combatSuperiorityAttackRider.test.js` | 1 | 29 | 0 |

- **`npm run lint`: CLEAN — 0 errors, 0 warnings** (zero foreign transients observed at run time; the
  #1144/#1145-era transients noted in earlier records are no longer present).
- **`node .opencode/plans/no-timers-guard.mjs`: OK** — 53 timer sites, all benign UI categories (no
  timers added by this pass).
- Full suite NOT run (orchestrator owns the checkpoint sweep — stacking on sweep #154 GREEN baseline).

## 8. Follow-ons triaged per the charter

1. **[Informational — report only] Picker trigger-matcher gap for future options rows:**
   `combatSuperiorityQueries.js` `TRIGGER_MATCHERS` has no entry for
   `strength_attack_hit_after_reckless` (the class-feature trigger) — and the MN-014 default is
   deliberately FALSE for unknown triggers. A future maneuvers.json options row would only be OFFERED by
   the picker if it carries a recognized trigger (or none/`'any'`). Not a defect today (the lane is
   production-dead; the default-false is a PINNED intentional contract — MN-014 exclusion). Whoever
   authors the first options row must pick a matcher-covered trigger.
2. **[Observation — out of ruling scope, not dispatched] The Sweeping leg's third chain leg reads the
   top-level `maneuver.damageType`** (`resolveOriginalAttackRoll`). The ruling scoped the read-shape fix
   to the Brutal Strike executor face; the Sweeping leg is LIVE with its landed guards (#1106/#1112-era,
   its own census: corrupt-only belt behind the two authored legs). Whether the third leg should also
   read the automation shape is a semantics/scope question beyond the ruling → owner short-list note
   (low priority; the leg is unreachable-corrupt on current disk).
3. **[Observation] Complexity ceiling:** `executeAttackRiderManeuver` is back at exactly 15 after the
   two helper extractions. No action — logged so the next pass on this function extracts before adding.
4. **NO Class A/B/C/D/E dispatch items surfaced** — the spend-gap fix IS the Class A no-fallback work
   the ruling mandated; no new fallback faces, data errors, family twins, or dead code were found in
   the lane (the lane is production-dead but KEPT per ruling — not a Class E candidate).
5. **#1148 foreignness recorded (§4)** — no attribution, no revert, no interaction.

## 9. What a future authored options row gets (the honest wiring's promise)

A maneuvers.json row with `automation: { type: 'attack_rider', options: [...], damageType: ... }`:
- damageType read at `automation.damageType` (the disk shape); `same_as_weapon` resolves against the
  attack row or refuses loud.
- Unresolvable damageType → PRE-ROLL refusal: no roll, no spend, W13=A popup + true "Nothing spent."
  refusal row, zero fabricated writes.
- Resolvable → roll → handle-time spend (die decremented; Relentless free-d8 exempt) → immediate
  secondary_damage te write + damage + honest applied-value claims (#667/#669 legs intact).
- No collision with the pipeline lane (disjoint row sets, no bridge).