# fixpass#1222 — S198 Shield Bash live cure + lane residuals

**Queue line:** S198 — Shield Bash live cure + lane residuals [#1220 follow-ons (a)+(b)+(c)] (Class C + census, same adjudicated shape as #1220)
**Fixpass:** #1222 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1220-shieldbash-lane2-census.md` (the git-evidence verdict + the proven aligned shape).

---

## Per-face verdicts

### (a) THE LIVE CURE — `defaultRiderOptions` Prone-only synthesis → **ALIGNED (Class C, #1220's proven shape)**

**Census (current bytes).** `src/services/combat/automation/automationInfoBuilder/attack.js` `defaultRiderOptions` (:18-40) still synthesized **Prone-only** for `auto.effect === 'push_or_prone'`. #1220 aligned the contract-level producer (`attackRiderHandler.expandPushOrProneOptions`); this sibling is the **LIVE** face: the collector-built row the click lane actually dispatches gets its options from `resolveAttackRiderOptions` → `defaultRiderOptions` (#1220 record, producer chain `feats.json → computeFeatBuffs → addFeatFeatures → collector → routeAttackRider → findProcessedAttackRider → featEntry → CharActions → handle()`), so the live Lane-2 click-path chooser rode THIS Prone-only set via `handle()`'s passthrough (`options.length > 0`).

- **Sole `push_or_prone` data row (grep-verified this pass):** the 2024 Shield Master benefit, `public/data/2024/feats.json:2665` — authors NO `options`/`effects` field, so `resolveAttackRiderOptions` falls to `defaultRiderOptions`. Book (`feats.json:2660`): *"you either push the target 5 feet from you or cause it to have the Prone condition (your choice)"* → the complete, only book-defined choice set is **{Push (5 ft), Prone}**.
- **Sole consumer:** `defaultRiderOptions` is reached only via `resolveAttackRiderOptions` (attack.js:115) → `attackHandlers.attack_rider` (:122). No other consumer (grep-verified). The transport expresses BOTH outcomes name-driven (`handleShieldBash` gate → `ShieldBashChoiceModal` radios from `opt.name`/`opt.value` → `applyShieldBashEffect` Push/Prone branches) — proven by #1220 + Lane 1, not assumed.
- **Verdict:** ALIGNED to the book's set, mirroring #1220's `expandPushOrProneOptions` byte-for-byte. Same stripping commit (`e385d0a85` stripped both producers in one diff), same unsound origin (te-row-modeling cleanup collateral; the pin a bulk-test-maintenance snapshot — #1220 record).

### (b) `prone_and_push` te definition → **ROUTE THE WRITE TO THE CONDITION LANE (align; registry NOT re-added)**

**Census (current bytes).**

1. **What the Prone branch writes:** `applyShieldBashEffect`'s Prone leg (`shieldBash.js`) wrote te row `{effect:'prone_and_push', value:5, duration:'until_start_of_next_turn', saveType:'STR', saveDc, saveAbility:'STR'}` via `writeTargetEffectsBucket` **AND** `addCondition(prone)` (dc/ability) **AND** an ability_use log.
2. **What the registry lacks:** `targetEffectDefinitions.js` carries NO `prone_and_push` entry. `e385d0a85` (2026-07-30) deleted BOTH `push` and `prone_and_push` (git-show verified: the deleted `prone_and_push` row was `label:'Prone + Push', description:'The creature is knocked Prone and pushed N feet.', cls:'effect-cannot-act'`); `push` was re-added 2026-09-04 (`0f23bbcdbe`, WM-004) but `prone_and_push` never was.
3. **Missing definition → silently refuses, does NOT misrender:** `ConditionEffectBadges.buildGenericBadges` (:759-761) — `const def = getEffectDefinition(te.effect); if (!def) continue;` ("unknown keys get no fabricated badge", the common-lane honesty contract). The `prone_and_push` te row rendered **NO badge** — invisible, no × affordance. (The Prone CONDITION badge renders via the condition lane — `addCondition` → `activeConditions` — so the visible game state was correct; only the te marker row was invisible.)
4. **The row is consumer-less + book-divergent + never expires:**
   - Its `conditionEffects.js:430` fold (`pushEffect`/`pushDistance`/`proneEffect`) has **ZERO production consumers** (grep: only the producer + `conditionEffectsCompute.test.js:229`'s direct fold pin).
   - No seam reads a te row's `duration` string to expire it (expiry runs off `addExpiration` clocks) → the row **accumulated forever** (write-only bucket pollution on every Prone choice).
   - Its name/value (`prone_and_push`, `value:5`) model a **push the Prone option never grants** — the book's Prone option is the Prone condition, mutually exclusive with the 5-ft push.
   - `shieldBash.js` was the **sole** te-row producer of this key (grep: `effect: 'prone_and_push'` in non-test src → only shieldBash.js:307). The sibling `prone_and_push` OPTION lanes (`telekineticThrustHandler`, `psionicStrikeHandler`) write condition + log only, NO te row — `telekineticThrustHandler.applyThrustEffect` (:271-295) is the in-app book-true model for this key.
5. **Verdict:** the book models the Prone option as a CONDITION; the condition lane (already written, carrying the save DC via `addCondition` dc/ability meta) is its sole book-true expression. **Re-adding the definition was rejected** — it would render the old `Prone + Push` / "knocked Prone and pushed N feet" badge, actively misrepresenting a Prone-only option, and duplicate the Prone condition badge. The write is routed to the condition lane: the `prone_and_push` te row write is removed; the registry stays without `prone_and_push` (no lane writes it book-true anymore).

### (c) `applyPushEffect`'s `|| 10` tail → **GUARD per B5-13 (corrupt-only fabricator)**

**Census (current bytes).** `attackRiderHandler.js:648-658` `applyPushEffect` did `const pushDistance = option.value || 10;` then logged + popped `${pushDistance} feet away`.

- **What 10 launders:** a missing/zero/NaN push distance → a fabricated **10 ft** push in the ability_use log + popup.
- **Consumers + game-value reach:** `applyPushEffect` is reached only from `applyRiderEffect`'s `option.effect === 'push'` dispatch (:982-984). Every live producer authors a positive distance: the aligned `push_or_prone` syntheses (#1220's expansion + the face-(a) `defaultRiderOptions` sibling) and Lane 1 author `5`; `mapPushEffectOption` (attack.js:49-58) parses the row's authored `distance`. Data-row census: the `push`-bearing rows all author a distance or route elsewhere — Tavern Brawler (`2024/feats.json:932`, `effects:[{option:'push', distance:'5 ft'}]` → mapper parses 5), Pushing Attack (`2024/maneuvers.json:146`, `value:15`, maneuvers lane), Wrath of the Sea (`2024/classes.json:4261`, own handler). **No live producer omits `value`.**
- **Is 10 a rules fact?** NO. Every book push feature states its OWN distance (Shield Bash 5 ft, Tavern Brawler 5 ft, Pushing Attack 15 ft); there is no book-universal default push distance. 10 is fabricated.
- **Pin coverage:** no test pins the `|| 10` fabrication — `charger-size-gate.test.js:133/137` and `attackRiderHandler.test.js:689` pin AUTHORED values (10 / 15).
- **Verdict:** corrupt-only silent value-fabricating fallback → **guard per B5-13** (validate-first + loud `console.error` + honest refusal, zero fabricated writes).

---

## Fixes (landed)

1. **`src/services/combat/automation/automationInfoBuilder/attack.js` — `defaultRiderOptions` `push_or_prone` branch.** Now returns the book's two-option set, mirroring #1220's `expandPushOrProneOptions` / Lane 1 byte-for-byte: `[{name:'Push', effect:'push', value:5}, {name:'Prone', effect:'prone', saveType: auto.saveType || 'STR', saveDc: auto.saveDc ?? 'ability', saveAbility: auto.saveAbility || 'STR'}]`. Push mirrors Lane 1 (`shieldBash.js:204`); Prone keeps the row's save face verbatim (`??` not `||` — #495 idiom). Rationale + book cite + provenance in the branch comment.
2. **`src/services/combat/steps/features/shieldBash.js` — `applyShieldBashEffect` Prone leg.** Removed the `prone_and_push` te row + `writeTargetEffectsBucket` call. The leg now writes ONLY: #34(i) immunity gate → `addCondition(prone)` (dc/ability meta) → ability_use log → oncePerTurn latch. Book-true rationale + census in the leg comment. `storedEffects`/`writeTargetEffectsBucket` stay (Push leg still uses them). The #34(i) comment's now-vacuous "NO prone_and_push effect row" item dropped.
3. **`src/services/automation/handlers/combat/attackRiderHandler.js` — `applyPushEffect`.** Replaced `option.value || 10` with a validate-first guard: `if (!Number.isFinite(option.value) || option.value <= 0)` → loud `console.error` (names option + action + the offending value) + honest refusal popup (`"${option.name} — ${targetName}: no push distance authored; the push was not applied."`), ZERO fabricated writes. Valid values ride through unchanged (`pushDistance = option.value`).
4. **`targetEffectDefinitions.js` — NOT edited.** Face (b) routes the write to the condition lane; the registry stays without `prone_and_push` (re-adding would render a book-divergent `Prone + Push` badge). The golden census roster is therefore unchanged.

**Fence honored:** edited ONLY the three face files + their test files + the face-(a)-adjacent shield-bash-lane test (`useAttackDamageResolution.feats.test.js`, see Pins). In-flight lanes untouched (#1218 five sibling flow files + spellGates.js + useSpellMetamagicGates; #1221 massHeal/massCure/auraOfVitality files). `public/data/**` read-only census. Git strictly read-only (`show`/`log` only). No campaign data touched (code-only lane).

---

## Pins flipped / added (strongest form)

1. **`automationInfoBuilder/attack.test.js:53` — FLIPPED (face a).** "derives a prone option from effect push_or_prone…" → "derives the book push_or_prone set (Push 5 ft + Prone)…". Both legs (plain + custom-save-field) now pin the two-option set byte-exact: `[{name:'Push', effect:'push', value:5}, {name:'Prone', effect:'prone', saveType, saveDc, saveAbility}]`. *Falsifier:* any drift — re-stripping Push, changing the value, reordering — fails.
2. **`shieldBash.test.js:535` — FLIPPED (face b).** "Prone → exact te…" → "Prone → NO targetEffect row (the condition lane is the sole book-true expression)…". The te-row byte pin replaced with `expect(setRuntimeValue.mock.calls.find(([c,k]) => c === 'campaign' && k === 'targetEffects')).toBeUndefined()` — pins that the Prone leg writes NO te row. The addCondition / latch / log / popup pins stay (unchanged, still green). The immune-case comment (:591) de-referenced the dead row.
3. **`attackRiderHandler.test.js` (applyRiderOption block) — ADDED (face c).** "push option with no valid distance → refuse LOUDLY with zero fabricated writes (B5-13 / fixpass#1222 face (c))". Pins: the exact `console.error` message + `undefined` value, the honest refusal popup byte (`'Shove — Goblin: no push distance authored; the push was not applied.'`), and zero `addEntry` rows carrying a distance. *Falsifier:* restoring `|| 10` (or any fabrication) fails the popup + log assertions.
4. **`useAttackDamageResolution.feats.test.js:265` — REFRESHED (face a adjacent).** The Shield Master describe block's fixture options (hand-authored Prone-only stand-in) + comment ("the synthesized Prone option") updated to the two-option set so they faithfully mirror the collected shape #1222 face (a) now produces. Assertions are options-agnostic (dispatch seam: save DC + chooser + rollDamage count) — unchanged, still green. Treated as a shield-bash-lane test (the block pins the Shield Bash rider dispatch); the refresh is a direct consequence of the face-(a) verdict.

**Controls (unchanged, all green):** `attackRiderHandler.save-flow.test.js` (#1220's flipped two-option pin), `attackRiderHandler.shield-bash.test.js` (#1220 prerequisite lane), `ShieldBashChoiceModal.test.jsx` (#1212 modal radios), `shieldBash.test.js` Push leg (:511, the `push` te append — untouched), `crusher.liveData.test.js` (the live `effect:'push'` row through the real collector — unaffected by the `push_or_prone` branch). No test deleted; two pins flipped, one added, one fixture refreshed.

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline).

**Baseline (pre-fix, the 6 core affected/control files):**
```
npx vitest run automationInfoBuilder/attack.test.js shieldBash.test.js \
               attackRiderHandler.test.js attackRiderHandler.save-flow.test.js \
               attackRiderHandler.shield-bash.test.js ShieldBashChoiceModal.test.jsx
 Test Files  6 passed (6)
      Tests  139 passed (139)
```

**Post-fix — the 6 core files (face a/b/c landed):**
```
 Test Files  6 passed (6)
      Tests  140 passed (140)   (+1 = the face-(c) guard pin)
```

**Post-fix — attackRiderHandler family + shieldBash lanes + collector facade (12 files):**
```
 Test Files  12 passed (12)
      Tests  92 passed (92)
```

**Post-fix — `useAttackDamageResolution.feats.test.js` refreshed:**
```
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

**Post-fix — `crusher.liveData.test.js` (live `effect:'push'` row, real collector):**
```
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

**Post-fix — CONSOLIDATED final (19 files: all affected + all controls + the family + lanes + facade + live-row):**
```
npx vitest run [19 files — attack.test.js, shieldBash.test.js, attackRiderHandler.test.js,
  attackRiderHandler.save-flow.test.js, attackRiderHandler.shield-bash.test.js,
  ShieldBashChoiceModal.test.jsx, useAttackDamageResolution.feats.test.js,
  useAttackDamageResolution.shieldBashResume.test.js, attackRollPostDamage.shieldBashRider.test.js,
  automationInfoBuilder.test.js, crusher.liveData.test.js, attackRiderHandler.no-target-no-charge.test.js,
  attackRiderHandler.charger-size-gate.test.js, attackRiderHandler.repeat-save-descriptor.test.js,
  attackRiderHandler.save-success-eviction.test.js, attackRiderHandler.vt-primary-save.test.js,
  attackRiderHandler.log-honesty.test.js, attackRiderHandler.daze-expiry.test.js,
  celestialRevelationHandler.test.js]

 Test Files  19 passed (19)
      Tests  210 passed (210)
   Start at  02:42:24
   Duration  1.26s
```

**ESLint (all 7 edited files, `--max-warnings 0`):**
```
npx eslint automationInfoBuilder/attack.js automationInfoBuilder/attack.test.js \
           shieldBash.js shieldBash.test.js attackRiderHandler.js attackRiderHandler.test.js \
           useAttackDamageResolution.feats.test.js --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

---

## Follow-ons (report, don't touch — outside the #1222 fence)

- **(f1) `prone_and_push` fold is now producer-less (Class E candidate).** After face (b), NO lane writes a `prone_and_push` te row (grep-verified: `effect: 'prone_and_push'` in non-test src → zero). The `conditionEffects.js:430` EARLY fold (`pushEffect`/`pushDistance`/`proneEffect`) + its direct pin `conditionEffectsCompute.test.js:229` ("prone_and_push folds push + prone") are now dead — the fold has no producer and its folded fields have zero production consumers. Verify-trace at the 100%-sure bar → DELETE the fold + flip/retire the pin. `conditionEffects.js` is outside this fence.
- **(f2) `mapPushEffectOption`'s `|| 10` tail (attack.js:55) — sibling B5-13 shape.** `value: parseInt(dist, 10) || 10` fabricates 10 ft when a `effects:[{option:'push'}]` row authors no parsable `distance`. Same family as face (c) but a DIFFERENT site (the effects-array mapper, not `applyPushEffect`) and outside the face-(c) verdict's scope. Census: the only `push` effects-array producer (Tavern Brawler `2024/feats.json:932`) authors `distance:'5 ft'`, so the tail is corrupt-only today. Report for a B5-13 guard at its turn.
- **(f3) `telekineticThrustHandler.applyThrustEffect`'s `option.value || 10` (:287).** The sibling prone-option lane's push-distance tail — same B5-13 shape, outside this fence (it is not a shield-bash-lane file and not `applyPushEffect`).
- **(f4) #1220's follow-ons (b)/(c) are now RESOLVED by this pass** (face b + face c respectively). #1220's follow-on (d) (#1212's Lane-1 hardcoded options, name-branch fallthrough copy, stale modal-design-comment cites) remains as filed there — untouched.

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read/git-show-verified this pass (the `defaultRiderOptions` branch + sole consumer chain, the single `push_or_prone` data row, the Prone leg's te+condition writes, the registry's missing `prone_and_push` + the `e385d0a85` strip bytes, the badge lane's silent skip, the fold's zero consumers, the `applyPushEffect` dispatch + producer census, the pin coverage).
- Fence honored: edited ONLY `automationInfoBuilder/attack.js` + `attack.test.js`, `shieldBash.js` + `shieldBash.test.js`, `attackRiderHandler.js` + `attackRiderHandler.test.js`, and the face-(a)-adjacent shield-bash-lane test `useAttackDamageResolution.feats.test.js`. `targetEffectDefinitions.js` deliberately NOT edited (face b routes to the condition lane). In-flight lanes untouched. `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).