# fixpass#1224 — S201 push-lane residual batch (Class E trace + B5-13 census)

**Queue line:** S201 — push-lane residual batch [#1222 follow-ons (f1)+(f2)+(f3)] (Class E trace + B5-13 census, #1222's adjudicated shapes)
**Fixpass:** #1224 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1222-shieldbash-live-cure.md` (face (b)'s census — the prone_and_push te row was stripped in `e385d0a85`, never re-added; the badge lane silently refuses definition-less keys; the condition lane is the book-true expression — face (c)'s guard shape — validate-first + loud `console.error` + honest refusal popup, zero fabricated writes).

---

## (a) Class E trace table — the `prone_and_push` fold

**Target:** `conditionEffects.js` EARLY fold `prone_and_push` (was :430-436, writing `pushEffect`/`pushDistance`/`proneEffect`) + its pin. Traced at the 100%-sure bar by content-grep at current bytes.

| # | Trace face | Method | Result | Verdict |
|---|---|---|---|---|
| 1 | **te-row PRODUCERS of the key** — any lane writing a `targetEffects` row with `effect: 'prone_and_push'` | grep `prone_and_push` across src + public/data + tests; audit every `writeTargetEffectsBucket` caller and every `effect: option.effect` copy-lane (openHandTechniqueHandler:294, revelationInFleshHandler:124, attackRiderHandler buildRiderEffect:684, brutalStrikeGrants:27, eldritchStrikes:16, crusher:33) | **ZERO.** The literal in non-test src appears ONLY at the fold definition itself + comments (telekineticThrustHandler.js:189, shieldBash.js:309/312). The ONLY occurrence in all of `public/data/**` is `2024/classes.json:5637` — the Telekinetic Adept L7 **OPTIONS** lane (`options: [{name:'Prone + Push 10ft', effect:'prone_and_push', value:10}]`), consumed solely by `telekineticThrustHandler.applyThrustEffect` (:271-309), which writes **condition + log only — never a te row**. Every `effect: option.effect` copy-lane pulls its effect string from its OWN feature's data (none of which contains `prone_and_push`). The sole te-row producer (`shieldBash.js` Prone leg) had its write removed by #1222 face (b) — verified at current bytes (:309-312 is now the deletion comment). | Dead |
| 2 | **READERS of the fold's exclusive output field `proneEffect`** | grep `proneEffect` across all of src + tests | **ZERO readers anywhere.** No defaults-block init (the :94-95 defaults carry `pushEffect`/`pushDistance` only), no production read, no test read besides the pin. The literal exists ONLY at the fold's write (:435) + the pin (:229). Bracket/template dynamic access is impossible without the literal appearing (task method note) — it appears nowhere else. | Dead |
| 3 | **READERS of the fold's shared output fields `pushEffect`/`pushDistance`** | grep both across all of src + tests | Zero production reads of the FOLDED fields (all other hits are unrelated local variables / `auto.pushDistance` automation fields / `auto.pushEffect` string normalization in saveAttackHandler:527). BUT these two fields are **shared with the surviving `push` fold** (:417-422), which HAS a live producer (`weaponMasteryHandler.js:348-356` writes `push` te rows — WM-004 re-add) — so deleting the prone_and_push fold orphans NOTHING: the fields keep their own producer fold. (Whether the `push` fold's folded fields have consumers is a SEPARATE census — producer-present, out of this pass's scope.) | Shared — fold deletion safe |
| 4 | **Dispatch behavior for the key post-deletion** | read `applyTargetEffect` (:689-718) | `const early = EARLY_TARGET_EFFECT_HANDLERS[te.effect]; if (early) early(effects, te);` — an unregistered key is **inert by contract** (no crash, no byte moves), pinned by `conditionEffectsCompute.test.js:212` ("unregistered unknown te keys are inert — no crash, no byte moves (kept per #998)"). The generic saveType+condition leg (:706) does not fire for the key's historical row shape (no saveType/condition fields). | Inert |
| 5 | **Handler-map iteration** (a reader of the fold's EXISTENCE) | grep `EARLY_TARGET_EFFECT_HANDLERS` / `LATE_TARGET_EFFECT_HANDLERS` across src | Only the two definitions + the two key-lookups (:690, :714). No `Object.keys`/iteration anywhere. The compute-census test iterates the REGISTRY (`TARGET_EFFECT_DEFINITIONS`), not the handler map — `prone_and_push` is not in the registry (stripped `e385d0a85`, never re-added per #1222 face (b)), so it is not in the CENSUS list. | No existence-readers |
| 6 | **Pins** | grep `prone_and_push` in test files | EXACTLY ONE fold pin: `conditionEffectsCompute.test.js:229` ("prone_and_push folds push + prone"). All other test hits are OPTIONS-lane fixtures (telekineticThrustHandler.test.js:75/421, psionicStrikeHandler.test.js:193, thrustRestGate.test.js:116 — option rows, not te rows) or deletion comments (shieldBash.test.js:544). | One pin — flipped |

**Verdict (a): 100% DEAD → DELETE.** Producerless (face 1) + exclusive-output-readerless (face 2) + shared fields keep their producer fold (face 3) + inert-dispatch contract (face 4). The fold + its `te.value || 10` tail went with it. Deleted with a tombstone comment at the site (the file's retired-entry documentation pattern — cf. the 4.7(a) `no_opportunity_attacks` note); pin flipped (see Pins).

---

## (b) B5-13 census — per-face verdicts

### Face (b1) — `mapPushEffectOption`'s `|| 10` tails (attack.js; cited :55 in the queue, current bytes :70/:75 pre-fix) → **CORRUPT-ONLY → GUARD**

**What the tails laundered:** TWO fabrication sites in one 4-line function:
1. `String(effect.distance || '10 ft')` — a missing `distance` fabricated the string `'10 ft'`.
2. `parseInt(dist, 10) || 10` — an unparseable distance (or an AUTHORED `0`) laundered into `10`.

**Consumer chain + game-value reach:** `mapPushEffectOption` ← `mapAutomationEffectOption` (`option === 'push'` branch) ← `resolveAttackRiderOptions` — reached ONLY when `auto.options` is empty AND `defaultRiderOptions` returns null (effect is neither `push_or_prone` nor `reduce_speed`) AND `auto.effects` is an array. The mapped option rides the attack_rider action row → chooser → `applyRiderEffect` push branch → `applyPushEffect`. **Critical:** a fabricated `10` rode THROUGH #1222's landed apply-side guard (`10` is finite and positive) — the guard cannot catch upstream fabrication, which is exactly why #1222's follow-on (f2) filed this as a separate site. Reach: the option's `value` feeds `applyPushEffect`'s log + popup (no position write — push is instant/log-only there).

**Producer census (current bytes — ALL THREE `"option": "push"` data rows verified):**
| Row | Lane | Distance authored? |
|---|---|---|
| Charger Attack — `2024/feats.json:791` | `effects` array → **through the mapper** | YES — `'10 ft'` (+ sizeLimit) |
| Tavern Brawler "Push" — `2024/feats.json:936` | `effects` array → **through the mapper** | YES — `'5 ft'` (+ sizeLimit; the row's top-level `effect:'push'`/`distance:'5 ft'` never reach the mapper — the effects array short-circuits `defaultRiderOptions` at :19) |
| Charger — `feats.json:95` (2014) | `options` array → **bypasses the mapper** (`resolveAttackRiderOptions` returns `auto.options` verbatim) | n/a (raw `{option:'push', distance:'10 ft'}` shape — see Follow-on (f6)) |

**Is 10 a rules fact?** NO — #1222 face (c)'s census stands: every book push feature states its OWN distance (Shield Bash 5 ft, Tavern Brawler 5 ft, Charger Attack 10 ft); there is no book-universal default push distance.

**Verdict:** corrupt-only value-fabricating fallback → **GUARD per the landed shape**, adapted to the mapper's site (a pure sync collector function cannot pop the refusal popup — the honest refusal popup is the apply-side guard, already landed): validate-first (parse only what is authored) + loud `console.error` at the fabrication site + honest `value: null` (the generic branch's own honest shape at :107 — `value: effect.value || null`) + honest name fallback (`'Push'` instead of `Push null ft`). Zero fabricated distances anywhere; an authored `0` now rides through honestly and the apply-side guard refuses it (`0 <= 0`).

### Face (b2) — `telekineticThrustHandler.applyThrustEffect`'s `|| 10` tail (:287) → **CORRUPT-ONLY → GUARD**

**What the tail laundered:** a missing/zero/non-finite `option.value` → a fabricated "pushed 10 feet away" claim in the `ability_use` log line.

**Consumers + game-value reach:** `pushValue` fed ONLY the log description. The lane's mechanical effect is the **Prone condition** (`addCondition`, :283-285) — distance-independent. No position write anywhere in the lane (the push is GM-adjudicated narrative). The popup (`buildResultMessage` → `getEffectDescription`) is NAME-driven — `prone_and_push` falls through to `option.name` (data-authored "Prone + Push 10ft"); it never reads `option.value` (verified — buildResultMessage.js:9-15). Reach = log narrative only.

**Producer census:** the SOLE producer of `telekinetic_thrust` options in all data is `2024/classes.json:5630-5644` (Telekinetic Adept L7), which authors `value: 10`. The info builder (`automationInfoBuilder/psionic.js:58-73`) passes `options` through verbatim; `psionicStrikeHandler` never reads option values (grep-verified: zero `option.value` hits in that file). Test fixtures :75 (authored 10) / :421 (valueless — the fabrication pin, flipped).

**Is 10 a rules fact?** For THIS feature, 10 ft IS the book distance ("transport it up to 10 feet horizontally" — Telekinetic Adept) — but it is **authored in the data row** (`value: 10`). The rules fact belongs in the data, never in a code fallback: the tail only launders a CORRUPT row (value absent) into the book's number. Same verdict class as #1222 face (c).

**Verdict:** corrupt-only → **GUARD per the landed shape**: validate-first (`Number.isFinite(option.value) && option.value > 0` — #1222's predicate) + loud `console.error` naming option + action + the offending value + honest log (the Prone claim stands; the fabricated push tail is DROPPED — the Prone condition, the mechanical book-true effect, still applies because it is distance-independent). Zero fabricated distances in any write. NOTE the deliberate divergence from face (c)'s full-effect refusal: there, the push WAS the entire effect (refusal = zero writes); here the push distance is a rider on the log narrative of an independent book-true condition effect — refusing the Prone condition over a corrupt distance field would be over-refusal.

---

## Fixes (landed)

1. **`src/services/combat/conditions/conditionEffects.js`** — DELETED the `prone_and_push` EARLY fold (7 lines incl. its `te.value || 10` tail) + tombstone comment at the site recording the Class E deletion + census. The `push` fold (:417-422) and the `pushEffect`/`pushDistance` defaults (:94-95) stay (the push fold's live producer — weaponMasteryHandler — keeps them).
2. **`src/services/combat/automation/automationInfoBuilder/attack.js` — `mapPushEffectOption`.** Both fabrication tails removed: distance parsed ONLY when authored (`effect.distance ? String(...).match(...) : null`); `value` rides as honest `null` when nothing parsable is authored; loud `console.error` at the fabrication site; name fallback `effect.name || (value !== null ? \`Push ${value} ft\` : 'Push')`. Census + rationale in the function comment.
3. **`src/services/automation/handlers/class-sorcerer/telekineticThrustHandler.js` — `applyThrustEffect`.** `option.value || 10` replaced with the validate-first guard (#1222's predicate): invalid → loud `console.error` + honest log (`"...knocked X Prone."` — no fabricated distance); valid → the authored distance rides verbatim. The Prone condition write above is untouched. Census + rationale in the guard comment.

**Fence honored:** edited ONLY `conditionEffects.js`, `automationInfoBuilder/attack.js`, `telekineticThrustHandler.js` + their three test files. In-flight lanes untouched (#1218 five sibling flow files + spellGates.js + useSpellMetamagicGates; #1223 massHealSpellFactory.js + prayerOfHealingService.js). `public/data/**` read-only census. Git strictly read-only. Campaign data: none (code-only lane).

---

## Pins handled (strongest form — flips, not deletions)

1. **`conditionEffectsCompute.test.js:229` — FLIPPED (Class E honest pin handling).** "prone_and_push folds push + prone" `{pushEffect: true, pushDistance: 5, proneEffect: true}` → "prone_and_push te row is inert — fold deleted (producerless, fixpass#1224)" `{}` (the `folded()` exact-diff-vs-defaults contract: `{}` proves inertness). *Falsifier:* re-adding the fold (or any fold of the key) fails the row — the deletion is pinned, not just uncovered. The :212 unknown-key pin stays (unchanged, still green) as the contract's general form.
2. **`telekineticThrustHandler.test.js:406` — FLIPPED (face b2).** "uses default push value when option has no value property" (pinned the fabricated "pushed 10 feet away") → "refuses to fabricate a push distance when the option authors none — Prone still applies, log drops the push claim, LOUD (B5-13 / fixpass#1224 face (b))". Pins: the exact `console.error` message + `undefined` value, the honest log byte `'TestHero knocked Goblin Prone.'` (the fabricated tail GONE), and `addCondition` still called (the distance-independent mechanical effect). *Falsifier:* restoring `|| 10` (or any fabrication) fails the log + console assertions. The healthy-case wording pin (:305 — authored `value: 10` → "pushed 10 feet away") stays untouched, so the suite's header-noted own-copy wording coverage is intact.
3. **`attack.test.js:130` — FLIPPED (face b1).** The effects-mapper census table's distanceless "Thunder Push" fixture row: `value: 10` (the fabrication, pinned here until this pass) → `value: null` (the honest shape), with the flip rationale in a comment. The row's authored-distance sibling (:129 — 'Push 15 ft', value 15) stays byte-exact.
4. **`attack.test.js` — ADDED (face b1).** "corrupt distanceless push row → honest null value + loud console.error, never a fabricated 10 (B5-13 / fixpass#1224 face (b))": pins the full corrupt-row outcome — `{name:'Push', effect:'push', value:null, sizeLimit:null}` (honest name fallback + null value) + the exact `console.error` message + the offending row object. *Falsifier:* restoring either tail fails both assertions.

**Controls (unchanged, all green):** #1222's landed pins (`attack.test.js:53` push_or_prone set, `attackRiderHandler.test.js:350` applyPushEffect guard, `shieldBash.test.js:535` no-te-row pin) + the shield-bash family + the thrust lanes + the conditionEffects siblings (18 files — see RAW numbers). No test deleted.

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline).

**Affected files (3 — the edited lanes):**
```
npx vitest run src/services/combat/conditions/conditionEffectsCompute.test.js \
               src/services/combat/automation/automationInfoBuilder/attack.test.js \
               src/services/automation/handlers/class-sorcerer/telekineticThrustHandler.test.js

 Test Files  3 passed (3)
      Tests  274 passed (274)
   Start at  02:50:55
   Duration  915ms
```

**Controls (18 files — #1222 landed pins + shield-bash family + thrust lanes + conditionEffects siblings):**
```
npx vitest run attackRiderHandler.test.js attackRiderHandler.save-flow.test.js \
               attackRiderHandler.shield-bash.test.js attackRiderHandler.charger-size-gate.test.js \
               shieldBash.test.js ShieldBashChoiceModal.test.jsx \
               useAttackDamageResolution.feats.test.js useAttackDamageResolution.shieldBashResume.test.js \
               attackRollPostDamage.shieldBashRider.test.js \
               psionicStrikeHandler.test.js psionicStrikeHandler.thrustRestGate.test.js \
               psionic.test.js automationInfoBuilder.test.js crusher.liveData.test.js \
               conditionEffects.test.js conditionEffects.clairvoyant.test.js \
               conditionEffects.symbol-discord.test.js conditionEffects.animal-spirit.test.js

 Test Files  18 passed (18)
      Tests  253 passed (253)
   Start at  02:51:03
   Duration  1.29s
```

**ESLint (all 6 edited files, `--max-warnings 0`):**
```
npx eslint conditionEffects.js conditionEffectsCompute.test.js \
           automationInfoBuilder/attack.js automationInfoBuilder/attack.test.js \
           telekineticThrustHandler.js telekineticThrustHandler.test.js --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

---

## Follow-ons (report, don't touch — outside the #1224 fence)

- **(f1) `psionicStrikeHandler.js` twin-chain hardcoded 10s (:265/:269).** The Psionic Strike Thrust chain (the near-copy twin of this pass's face — flagged for unification in `telekineticThrustHandler.test.js`'s header :11-16) hardcodes "pushed ${targetName} 10 feet away" (log) + "Prone + pushed 10ft" (popup) WITHOUT reading `option.value` at all. NOT a B5-13 fallback face (hardcoded book-true copy, not a value-laundering tail — the data row authors value: 10), but a hardcode-vs-data divergence: if the authored distance ever changes, the chain's copy lies. Census at its turn (likely folds into the source-unification the test header already calls for).
- **(f2) Sibling `|| 5` push-distance tails — shove lane.** `telekineticShoveHandler.js:62` (`auto.pushDistance || 5`) + `automationInfoBuilder/class-feature-handlers.js:46` (`pushDistance: auto.pushDistance || 5`, the telekinetic_shove info builder). Same B5-13 family as this pass's faces (silent numeric fallback), different lane + different fabricated value — NOT part of S201's two named faces. `telekineticShoveHandler.test.js:171` pins the default face ("defaults pushDistance and saveType when falsy") — a B5-13 census (is 5 a rules fact for the shove feature? do live producers author it?) is required at its turn before any guard.
- **(f3) 2014 Charger options-row shape bypass.** `feats.json:87-103` (2014 Charger) authors `options: [{option:'damage_bonus', dice:'5'}, {option:'push', distance:'10 ft'}]` — a RAW options array that `resolveAttackRiderOptions` returns VERBATIM (no `mapAutomationEffectOption` pass). These rows lack the `effect`/`value`/`name` fields the rider dispatch + chooser read (`applyRiderEffect` dispatches on `option.effect`; #1222's applyPushEffect guard reads `option.value`). The 2024 siblings author the mapper-consumed `effects` shape instead. Latent data-shape divergence in the 2014 lane — census at its turn (may be a live 2014 Charger push defect; NOT adjudicated here, outside both faces).
- **(f4) #1222's follow-ons (f1)/(f2)/(f3) are now RESOLVED by this pass** (face (a) = #1222-f1, face (b1) = #1222-f2, face (b2) = #1222-f3). #1222's follow-on (f4) (#1220's residual (d)) remains as filed there — untouched.

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read/git-history-verified this pass (the fold + its single pin, the key's sole data occurrence + its options-lane consumer, the zero `proneEffect` readers, the dispatch's inert-key contract, all three `"option": "push"` data rows + their lanes, the thrust producer chain data→psionic.js→handler, `buildResultMessage`'s name-driven fallthrough, the psionicStrike twin's hardcoded copy, the #1222 landed guard shape at attackRiderHandler.js:648-673).
- Fence honored: edited ONLY the three face files + their three test files. In-flight lanes (#1218, #1223) untouched. `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).