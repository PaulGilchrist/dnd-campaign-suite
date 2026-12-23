# fixpass #1139 — S73: lingering-clock re-grant hazard — clock-replace-on-stamp, fleet-wide

**Status: LANDED (local, leaf executor).** Owner ruling 2026-12-22 #4→(a): the skip-if-exists
buff lanes remove any existing expiration-clock entry for the buff name BEFORE arming a new
one, so an old clock can never strip a re-granted buff — the landed FORESIGHT re-grant-hygiene
shape extended to the skip-if-exists lanes.

---

## 1. Landed-idiom reference followed

The fix is the **revert-then-arm** shape, per the ruling's named precedent:

- `foresightService.js:86-101` — "Re-grant hygiene (SF3 revert-then-arm…)": filter the
  caster's own `pendingExpirations` store BEFORE `addExpiration`, write the kept list only
  when it changed; garbage (non-array) store is inert — no cancel write, clock still arms.
- `dropQueuedBuffExpiry` idiom — `armorOfAgathysHandler.js:74-81` and
  `trueSeeingHandler.js:135-142` (VERBATIM twins): file-local helper, caster-store read via
  `KEY` from the `expirations.js` barrel, filter on `remove_active_buff` + `buffName`,
  length-check write. These are SINGLE-TARGET lanes, so their copies are UNSCOPED.
- **Target-SCOPED twin (the shape this pass extends)** — `protectionFromPoisonHandler.js:208-213`:
  `expList.filter(e => !(e.target === targetName && effects.some(remove_active_buff && buffName)))`
  — the entry's `target` is what the `remove_active_buff` leg acts on
  (`handleRemoveActiveBuff` → `removeBuffByName(targetName, …)`,
  `clearExpirationEffects.js:219-225`), so a sibling target's live clock is NOT stale and must
  survive. All 9 family lanes are MULTI-TARGET → the scoped shape is mandatory (an unscoped
  filter would kill a sibling target's live clock, making that buff immortal — a rules deviation).

**Remove-leg idempotency re-confirmed at current bytes (#1105 trace):**
- `removeBuffByName` (`clearExpirationEffects.js:157-160`) = unconditional name-filter write —
  idempotent over a consumed buff (the #1105 coexistence pins hold, verified green unchanged).
- The new drop leg: `!Array.isArray(expirations) || !expirations.length` → early return (zero
  writes); filter + length check → zero writes when nothing matches. Pinned per lane
  (`[]`/`null`/`undefined` loop — no write, arm proceeds).
- Write ordering is sound in production: `setRuntimeValue` updates the local store
  SYNCHRONOUSLY (`useRuntimeState.js:177`) before the network POST, so `addExpiration`'s
  subsequent re-read sees the kept list — the same mechanism the landed foresight/PfP shapes
  ride. No new export was needed → the clock module is UNTOUCHED (fence preference honored).

## 2. Family census

Census criteria (dispatch): (a) checks buff presence before stamping (skip-if-exists) AND
(b) calls addExpiration / arms a clock — with the ruling's strip leg being `remove_active_buff`
keyed on the buff name.

### LANES CHANGED (9 files, 10 spell lanes — all multi-target, all `remove_active_buff` clocks)

| # | File | Lane(s) | Clock arm shape | Drop placement |
|---|------|---------|-----------------|----------------|
| 1 | `handlers/buffs/mageArmorHandler.js` | Mage Armor (ruling-named) | stamp-gated `{4800,'rest'}` | inside `if(!existing)` + `if(expiry)`, before arm |
| 2 | `handlers/buffs/deathWardHandler.js` | Death Ward (ruling-named; 0-HP intercept consumer) | stamp-gated `{4800,'rest'}` | inside `if(!existing)` + `if(expiry)`, before arm |
| 3 | `handlers/buffs/barkskinHandler.js` | Barkskin (ruling-named) | stamp-gated (early-return on existing) `{600,'rest'}` | inside `if(expiry)`, before arm |
| 4 | `handlers/shieldOfFaithHandler.js` | Shield of Faith | per-cast `{...clauseDurationClock}` `{100,'combat'}` | unconditional, before arm |
| 5 | `handlers/buffs/longstriderHandler.js` | Longstrider | per-cast `{600,'rest'}` | unconditional, before arm |
| 6 | `handlers/buffs/circleOfPowerHandler.js` | Circle of Power | per-cast anchored hold `{rounds:undefined, expireOnCreatureName}` | unconditional, before arm |
| 7 | `handlers/buffs/holyAuraHandler.js` | Holy Aura | per-cast anchored hold `{rounds:undefined, expireOnCreatureName}` | unconditional, before arm |
| 8 | `handlers/buffs/hasteHandler.js` | Haste (spell lane) | per-fresh-grant via shared `armBuffBackstopClock` `{10,'combat'}` | on the fresh path, before the emitter call — **emitter UNCHANGED** |
| 9 | `handlers/buffs/invisibilityShared.js` | Invisibility `{600,'rest'}` + Greater Invisibility `{10,'combat'}` (SHARED apply — one seam, both lanes; keyed on the passed `buffName`) | per-cast backstop | unconditional, before arm |

Per-cast lanes (4-7, 9) arm on EVERY cast (the buff stamp is the skip face), so the drop rides
the arm unconditionally → one live clock per (buff, target) at all times, never a stacked twin
(the `tricksterBlessingClock` 6.6(2) "RESET the live clock, never stack a twin" doctrine).
Stamp-gated lanes (1-3) drop only when a fresh arm actually happens (the drop is tied to the
arm per the ruling's "BEFORE arming a new one"); a live buff's clock is NOT stale and is
untouched on a skip re-cast.

### LANES EXAMINED-AND-EXCLUDED (with reasons)

**Already carry the landed hygiene (precedents — no fix needed):**
- `protectionFromPoisonHandler.js:208-213` — TARGET-SCOPED drop already landed (the scoped-shape precedent).
- `trueSeeingHandler.js`, `armorOfAgathysHandler.js`, `guardianOfFaithHandler.js`
  (`dropQueuedGuardianExpiry`), `faithfulHoundHandler.js` (`dropQueuedHoundExpiry`),
  `symbolHandler.js` (`dropQueuedSymbolExpiry`), `spiritualWeaponService.js`
  (`dropQueuedForceExpiry`) — unscoped drop-then-arm landed (single-target lanes).
- `foresightService.js:86-101` — the ruling's named precedent.
- `starryFormHandler.js` (`cancelStarryFormClock`) + `twinklingConstellationHandler.js`,
  `windWalkHandler.js`/`windWalkService.js` (`cancelWindWalkCloudClock`),
  `holyNimbusHandler.js` (`cancelHolyNimbusClock`), `forcecageHandler.js`
  (`cancelForcecageEscapeClocks`) — SF3 cancel legs landed (re-apply-in-place/toggle lanes).
- `tricksterBlessingClock.js` `refreshTricksterBlessingClock` — anchor-RESET shape (owner
  ruling 6.6(2)) — a different landed mechanism for the re-grant lane; not this ruling's family.

**HP-revert effect family (different effect type — owner short-list, see §6):**
- `aidHandler.js` — skip-if-exists buff row + unconditional clock, but the leg is
  `remove_aid_buff` (`revertHpBuff`: buff strip + WHOLE `aidHpMaxIncrease` key revert,
  `clearExpirationEffects.js:549-552`), and Aid INTENTIONALLY STACKS HP-max increments across
  casts (`currentIncrease + hpIncrease`). Replace-on-stamp would change which cast's seam
  reverts the shared stack — a stacking-window SEMANTICS question beyond the ruling's
  `remove_active_buff` scope.
- `heroesFeastHandler.js` — same family (`remove_heroes_feast_buff`, stacked `heroesFeastHpMaxIncrease`).

**Dedicated-leg / anchored-hold family (owner short-list / Class C candidate, see §6):**
- `feignDeathHandler.js` — skip-if-exists stamp + unconditional anchored hold, but the leg is
  `remove_feign_death_buff` (dedicated), `rounds:undefined` + `expireOnCreatureName` hold.
  Same hazard class, different effect family than the ruling's `remove_active_buff` shape.
- `protectionFromEnergyHandler.js` — RE-APPLY-IN-PLACE lane (replaces the buff row on
  re-cast — fails census criterion (a) "skip-if-exists") with an unconditional clock arm; the
  re-apply clock-stacking hazard is a sibling of this ruling, not a member.

**Toggle lane class (`wasActive`-gated; landed toggle hygiene = sacredWeapon cancel-on-off):**
- `sacredWeaponHandler.js` — toggle-off leg "also cancels this clock so it can never kill a
  future re-activation" (the landed toggle precedent, file comment :176-181).
- `buffAllyHandler.js`, `buffHandler.js handleHasteToggle` — Haste TOGGLE lanes (the other two
  `armBuffBackstopClock` consumers; G2 D1=B comment names all three lanes). The emitter fix was
  deliberately NOT made at the shared-emitter level: the drop is the spell lane's own pre-arm
  leg, leaving the toggle lanes byte-identical.
- `bladeWardHandler.js`, `passWithoutTraceHandler.js`, `resilientSphereHandler.js`,
  `protectionFromEvilAndGoodHandler.js`, `cloakOfShadowsHandler.js` (condition clock),
  `dragonWingsHandler.js` (retract/activate toggle + dedicated `dragon_wings` leg),
  `superiorDefenseHandler.js`/`thirdEyeHandler.js`/`combatStanceHandler.js`/
  `useMagicDeviceHandler.js`/`elderChampionHandler.js`/`largeFormHandler.js` (no clocks or
  toggle class) — toggle/re-apply lane class; which hygiene is canonical for toggles
  (cancel-on-off vs replace-on-stamp-at-activation) is a lane-class semantics question.

**Non-buff lanes:**
- `avengingAngelHandler.js` — enemy `frightened` CONDITION clocks (save-fail faces), not buff lanes.
- Monster lanes (`monsterSelfBuff.js` etc.) — GM/monster lane, not the player buff-lane family.

**EA FENCE (reported, not edited — see §6.1):**
- `elementalAttunementHandler.js` — has a skip-if-exists GATE (`elementalAttunementActive` →
  "already active" popup) but arms NO clock (zero `addExpiration` in the file). Its clock leg
  (`clear_runtime_value` `elementalAttunementActive`, ~100 rounds) is armed by
  `ElementalAttunementModal.jsx`'s commit lane; the `turnStartEffects.js:182-232` fu5 watcher
  (#1128/#1137 territory) ALREADY carries the queue-filter cancel ("a stale clock firing at
  maturity would clear a RE-assumed attunement"). **EA is NOT a member of the
  remove_active_buff skip-if-exists family.** Whether the modal's commit arm needs
  replace-on-stamp hygiene is #1137's (B3) question — REPORTED, zero EA files touched.

## 3. Per-lane diffs (summarized)

Each of the 9 files received:
1. `KEY` added to the `expirations.js` barrel import (the landed agathys/trueSeeing import
   idiom; `hasteHandler.js` gained the barrel import line — it previously reached the clock only
   via `armBuffBackstopClock`).
2. A file-local `dropQueuedBuffExpiry(casterName, targetName, buffName, campaignName)` —
   the foresight revert-then-arm shape, target-scoped per the PfP twin, with a comment citing
   the ruling + precedents + the multi-target scoping rationale.
3. The drop call immediately BEFORE the lane's `addExpiration`/`armBuffBackstopClock` arm
   (placement per the table in §2 — stamp-gated lanes drop inside the arm gate; per-cast lanes
   drop unconditionally).

No other code touched. No clock-module change (no new export needed — fence preference honored).
No data edits. No new timers (the change rides the round-seam-driven clock module). No log-row
changes (the drop is a queue-hygiene write, not a state claim — Class D untouched: every lane's
existing log rows keep their exact stamps/claims).

## 4. Pins — flips and additions

**Pin flips: ZERO.** No pin in the tree blessed the old skip-if-exists-stale-clock behavior
(the hazard was unpinned — which is why it existed). The #1105 deathWard coexistence pins
("a lingering clock over an ALREADY-consumed buff is the idempotent same-list write") cover the
clock-FIRING-over-consumed-buff scenario, which this fix does not change (the fix prevents
RE-GRANT stacking); they pass byte-identical.

**One pin ADAPTATION (mock robustness, NOT a behavior flip — assertions unchanged):**
- `barkskinHandler.test.js` "mixed cast" (:306) — OLD: sequential
  `getRuntimeValue.mockReturnValueOnce([]).mockReturnValueOnce([existingBarkskin])` keyed to
  read ORDER (two buff reads); the new drop leg's caster-store read per fresh stamp consumed
  Ally2's queued buff list → Ally2 stamped as fresh (the test FAILED, reproduced first).
  NEW: keyed `mockImplementation((name, key) => …)` answering target `activeBuffs` AND the
  caster `pendingExpirations` read explicitly — immune to read ordering, models the drop leg's
  read honestly. All original assertions (1 clock / 1 log / "1 target(s) gained … Ally1" /
  "no effect on Ally2") kept verbatim; the test is green.

**24 new strongest-form S73 pins added** (ruling's pin list, per lane):
- **Re-grant after early consumption → exactly ONE live clock**: seed the caster store with
  `OLD_CLOCK(buff,target)` + `SIBLING_CLOCK(buff,otherTarget)` + `FOREIGN_CLOCK(otherBuff,target)`;
  cast on the fresh target; assert the drop write is `(caster, 'pendingExpirations',
  [SIBLING_CLOCK, FOREIGN_CLOCK], campaign)` — old gone, sibling + foreign byte-identical — and
  `addExpiration` called EXACTLY ONCE.
- **The fresh buff keeps its FULL duration**: the single `addExpiration` args pinned verbatim
  per lane (mageArmor/deathWard `{4800,'rest'}`; barkskin `{600,'rest'}`; shieldOfFaith
  `{100,'combat'}` via the REAL unmocked parser; longstrider `{600,'rest'}`; circleOfPower/
  holyAura the anchored-hold shape; haste `{10,'combat'}`; invisibility `{600,'rest'}`;
  greater `{10,'combat'}`).
- **Foreign clock entries (other buff names) survive**: the kept-list assertion above. PLUS the
  Greater-Invisibility pin seeds the SISTER spell's `Invisibility` clock — proving the SHARED
  lane's drop is keyed on the passed `buffName` (the two spells never strip each other).
- **Idempotent no-op leg**: `[]`/`null`/`undefined` caster-store loop → zero drop writes, arm
  proceeds (the #1105 idempotency trace, pinned per lane).
- **Per-cast lanes only** (shieldOfFaith/longstrider/circleOfPower/holyAura): buff-ALIVE re-cast
  → drop-then-arm re-anchor — still exactly ONE clock, NO buff rewrite, never a stacked twin.

## 5. Verification — RAW numbers

| Run | Scope | Files | Tests | Failed |
|-----|-------|-------|-------|--------|
| 1 | 10 touched-lane test files (mageArmor/deathWard/barkskin/shieldOfFaith/longstrider/circleOfPower/holyAura/haste/invisibility/greaterInvisibility) — PRE-FIX baseline | 10 | 185 | 1 (the barkskin :306 mock-shift, reproduced then fixed) |
| 2 | Same 10 files, POST-FIX + 24 new pins | **10** | **209** | **0** |
| 3 | Clock module + precedents + family: zoneDurationClock, expirationQueue, addExpiration, addExpiration.ba001-single-write, clearExpirationEffects, foresightService, deathWardService, spiritualWeaponService, armorOfAgathysHandler, trueSeeingHandler, protectionFromPoisonHandler, buffAllyHandler | **12** | **150** | **0** |
| 4 | KEY-risk intersection: every test file importing `automation/index.js`/`useSimpleSpellHandlers` that mocks the expirations barrel WITHOUT `KEY` (the handlers now import KEY — empirical disproof of the KEY=undefined risk) | **71** | **853** | **0** |
| 5 | Direct-importer files (CharSheet.actionHandlers/modalConfirmHandlers, SaveAttackAoeModal.circle-of-power, SavePromptModal ×5, handleNpcSaveDamage ×3, handlePlayerSaveDamage ×8, useLoggedDiceRollDamage ×3, evasionUtils, holyAuraDamageService) | **24** | **220** | **0** |
| 6 | Spell-dispatch hub directory `src/hooks/combat/useSpellMetamagicFlow/` (useCustomHandlers.barkskin etc.) | **26** | **241** | **0** |
| 7 | `npm run lint` (full, `--max-warnings 0`) | — | — | **clean (zero warnings/errors)** |
| 8 | `node .opencode/plans/no-timers-guard.mjs` | — | — | **OK — 53 timer sites, all benign** |

Full suite NOT run (leaf-executor clause — the orchestrator runs the checkpoint sweep).

## 6. Follow-ons triaged per the charter

### 6.1 EA lane finding (FENCED — reported, zero EA files touched)
`elementalAttunementHandler.js` carries a skip-if-exists gate but arms NO clock; EA's clock leg
is `clear_runtime_value` (not `remove_active_buff`) armed by `ElementalAttunementModal.jsx`'s
commit lane, and the fu5 watcher (`turnStartEffects.js:213-225`) ALREADY cancels the attunement
clock on incapacitated consumption ("a stale clock firing at maturity would clear a RE-assumed
attunement" — the exact hazard class, consumption-side, landed). EA is NOT a remove_active_buff
skip-if-exists family member. **Whether the modal's COMMIT arm needs replace-on-stamp hygiene**
(re-grant after early consumption → old `clear_runtime_value` hold stripping the re-assumed
attunement) is a #1137 (B3) question — triaged as **report for #1137's owner**, not this pass.

### 6.2 Owner short-list (semantics — do NOT auto-dispatch)
- **Aid + HeroesFeast HP-revert family** — the lingering-clock hazard is real (an old
  `remove_aid_buff`/`remove_heroes_feast_buff` clock reverts the WHOLE stacked HP key a re-grant
  added), but both lanes INTENTIONALLY stack increments on one key, and replace-on-stamp changes
  which cast's seam reverts the shared stack. Stacking-window semantics = a ruling the
  `remove_active_buff` family does not cover. (Class: owner short-list.)
- **feignDeathHandler dedicated leg** — `remove_feign_death_buff` + anchored hold; same hazard
  class, effect family beyond the ruling's scope. (Class: owner short-list / Class C candidate
  IF the owner extends the ruling to dedicated buff-strip legs.)
- **protectionFromEnergyHandler re-apply stacking** — re-apply-in-place lane whose unconditional
  arm stacks a twin on every re-cast (old clock strips the re-applied buff early). Sibling of
  this ruling, different lane class. (Class: owner short-list / Class C candidate.)
- **Toggle-lane hygiene audit** — bladeWard/passWithoutTrace/resilientSphere/PfEWG: does their
  toggle-off leg cancel the clock like sacredWeapon's? If not, their re-activation hazard is
  live. Which hygiene is canonical for toggles (cancel-on-off vs replace-on-stamp-at-activation)
  is a lane-class semantics question. (Class: owner short-list.)

### 6.3 Orchestrator discretion (optional, no ruling needed)
- **Duplication note**: 9 per-lane copies of the target-scoped `dropQueuedBuffExpiry` — the
  landed idiom IS per-lane copies (6+ unscoped precedents + the PfP inline scoped twin), and the
  fence preferred per-lane code over a new shared export. A shared-helper extraction
  (`automation/common/`) would be a DRY refactor beyond this ruling's minimal-fix mandate.
- The barkskin :334 "applies to multiple targets" test still uses sequential
  `mockReturnValueOnce([])×3` — it SURVIVES the read-order shift (the third read lands on
  undefined → inert), but it is read-order fragile like :306 was. Left untouched (green,
  minimal-fix discipline); noted for any future test-robustness pass.

## 7. Fences honored
- ZERO Elemental Attunement files touched (#1137 fence).
- ZERO `public/data/**` edits (code pass), zero `docs/automations-manifest.json`, zero
  owner-refactored char-sheet files (`CharSheet.handlers.js`/`useAttackDamageResolution.js`/
  `persistConvertedAttackHit.js`), zero attack-pipeline files.
- Clock module (`zoneDurationClock.js`/`expirationQueue.js`) UNTOUCHED — no new export needed.
- `buffBackstopClock.js` (shared emitter) UNTOUCHED — haste's drop is the lane's own pre-arm leg;
  toggle lanes byte-identical.
- Git read-only throughout; no commits.