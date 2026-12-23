# fixpass#1234 — S208 conditionEffects push-fold inert-field Class E trace

**Queue line:** S208 — conditionEffects push-fold inert-field Class E trace [#1229 f5] (Class E trace)
**Fixpass:** #1234 · leaf executor (no subagents) · 2026-12-23
**Read first:** `.opencode/plans/fixpass-1229-sibling-tail-census.md` [the f5 verdict — the zero-consumer identifier census] + `.opencode/plans/fixpass-1224-push-lane-residuals.md` [the prone_and_push fold deletion precedent — the producer/readers-zero method + the shared-fields orphan analysis].

---

## Zero-consumer re-verification (current bytes)

The fold at current bytes was `EARLY_TARGET_EFFECT_HANDLERS.push` (:417-422 pre-edit):

```js
push: (effects, te) => {
  effects.pushEffect = true;
  if (!effects.pushDistance) {
    effects.pushDistance = te.value || 10;
  }
},
```

Content-grep `pushEffect|pushDistance` across ALL of `src/` (`*.js` + `*.jsx`) + `server/` + `public/` at current bytes — **every hit classified:**

| Hit lane | Nature | Reads the folded fields? |
|---|---|---|
| `conditionEffects.js:94-95` (defaults), `:418-420` (the fold), `:436` (comment) | the fold + its default declarations | — (writer side) |
| `conditionEffectsCompute.test.js:196` | the census OVERRIDE pin | test pin only |
| `wrathOfTheSeaHandler.js` (`pushDistanceFt`/`pushedDistanceFt` locals) | local variables | NO |
| `telekineticShoveHandler.js` + its test (`auto.pushDistance`) | the shove feat's **automation field** (data: `2024/feats.json:3158`) | NO |
| `saveAttackHandler.js:526-528` + `saveAttackHandler.handle-2.test.js` (`auto.pushEffect`) | **automation string field** normalization (`auto.pushEffect: 'push'` → `auto.effect`; data: `2024/classes.json:4315/4331`) | NO |
| `weaponMasteryHandler.js:348` (`const pushEffect = {...}`) | local variable naming the te row the producer writes | NO |
| `attackRiderHandler.js:664` (`const pushDistance = option.value`) | local in `applyPushEffect` log composition | NO |
| `class-feature-handlers.js` + its test (`auto.pushDistance`, `resolveValidatedShovePushDistance`) | the shove builder's automation field (#1226/#1229 landed guards) | NO |
| `server/` | **zero hits** | — |
| `public/` | only the two automation data rows above | — |

**Result: ZERO production readers of `effects.pushEffect` / `effects.pushDistance`** — the #1229 f5 census holds at current bytes; nothing appeared since. Dynamic access is impossible without the literal (the #1224 face-2 method note) — the literal appears nowhere else. No generic iteration of the effects object exists either (`Object.entries(effects` / `Object.keys(effects` — zero hits in src). No stored-state surface: the fields were computed ephemera, never in the runtime store (`server/` zero hits; `public/campaigns/**` zero hits) — no migration question.

## The orphan question — producer te rows' fate

**The 8 push-te producers** (re-censused at current bytes via `effect: 'push'` grep; all author `value`): shieldBash.js:250, tavernBrawlerPush.js:61, wrathOfTheSeaHandler.js:157, SaveAttackAoeModal.jsx:913/:1338, weaponMasteryHandler.js:353 (WM-004), brutalStrikeGrants.js:59, useAttackDamageResolution.js:1451, attackRiderHandler.js:244. Spot-verified at current bytes: WM-004 (`writeTargetEffectsBucket`, :356), tavernBrawlerPush (`writeTargetEffectsBucket`, :61), wrathOfTheSea (`registerTargetEffect`, :156 — its own comment: "instant te marker + log per WM-006/CLA-357 precedent"), SaveAttackAoeModal (`registerTargetEffect`, :913 — "instant te persists as marker, GM moves the token — §7 no position consumer"), brutalStrikeGrants (grants object, :53-64).

**Does deleting the FOLD orphan those writes? NO.** The producers write te ROWS to the `campaign.targetEffects` bucket; the fold was one consumer of the bucket inside `computeConditionEffects`. The rows keep their own live consumers, census-verified at current bytes:

1. **Badge lane (the primary consumer):** `ConditionEffectBadges.jsx` reads the bucket (`getRuntimeValue('campaign', 'targetEffects')`, :44/:50) and `buildGenericBadges` (:752-756) renders every te row through the REGISTRY — `push` is registered (`targetEffectDefinitions.js:1673-1681`: label "Pushed", icon `fa-hand`, group Movement, `defaults: { value: 10 }`). The "Pushed" badge is registry-driven, NOT fold-driven — it survives the fold deletion untouched. (Same shape as #1224's `no_opportunity_attacks` precedent: "the mover-side row renders through the registry generic-badge path".)
2. **brutalStrike grant log:** `brutalStrikeGrants.js:76` `buildBrutalStrikeGrantEntry` reads `te.effect === 'push'` + `te.value` from the te row — independent of the fold.
3. **Test lanes reading the bucket:** `SaveAttackAoeModal.cold-gale.test.jsx` (:149/:152/:173/:195), `SaveAttackAoeModal.repulsion-breath.test.jsx` (:151), `useAttackDamageResolution.feats.test.js` (:399) — all read the te rows, all stayed green unedited.

**Dispatch post-deletion:** `applyTargetEffect` (:691-720) — `EARLY_TARGET_EFFECT_HANDLERS['push']` → undefined → `if (early)` skips; the push te rows carry no `noOpportunityAttacks`/`saveType`+`condition` (the generic legs at :704/:708 don't fire for the producer row shape); no `push` key in `LATE_TARGET_EFFECT_HANDLERS` (verified — the LATE map :452-689 has no push entry). The row folds NOTHING — inert by contract, the identical contract #1224 pinned for `prone_and_push`. Handler maps have no existence-readers (re-verified: only the two definitions :288/:441 + the two key-lookups :692/:716; no `Object.keys`/iteration anywhere).

**Producer dependency verdict: NONE.** The fold is not load-bearing for any producer write, log, popup, or te row. Deleting it changes only the (unread) computed effects object.

## Verdict

**CLEANLY DELETABLE → DELETE.** The folded fields have zero readers (production + tests, re-verified at current bytes); no pin depends on the fold's OUTPUT (the single pin was the census OVERRIDE entry, flipped below); the producer te rows have their own fate (badge lane + grant logs + test bucket-readers — all independent, all green unedited); the `te.value || 10` tail died WITH the fold — no guard needed for a dead fold (#1215 automationCollector precedent: the removal is the stamp, not a guard).

## Deletions (each with its why)

1. **`conditionEffects.js` — the `push` fold (:417-422 pre-edit), including its `te.value || 10` tail.** Why: consumer-absent Class E — its only outputs `pushEffect`/`pushDistance` had zero production readers (#1229 f5 census, re-verified); the 8 producers' te rows keep their own consumers; the key becomes an unregistered te key → inert by contract. Replaced with the tombstone comment at the site (the file's retired-entry documentation pattern — cf. the #1224 prone_and_push tombstone + the 4.7(a) note). The tail needed no guard: a dead fold launders into nothing (#1215 precedent).
2. **`conditionEffects.js` — the default fields `pushEffect: false, pushDistance: null` (buildBaseEffects, :94-95 pre-edit).** Why: orphaned by deletion 1 — the fold was their SOLE writer (verified: the fold was the only code that ever assigned them) and they have zero readers; leaving them would be dead code "just in case" (forbidden by project law) and would violate the one-canonical-shape rule. #1224 kept them precisely because "the push fold's live producer keeps them" — that rationale died with this pass. A short tombstone comment records the removal at the site. Symmetric-safe: both test files' `folded()` helpers compute DEFAULTS dynamically (`computeConditionEffects()`), and no test asserts the full literal shape.
3. **`conditionEffects.js` — the stale clause in #1224's tombstone (:436 pre-edit).** Why: "pushEffect/pushDistance ride the surviving push fold above" became FALSE the moment the push fold itself was deleted; honest documentation updated to "then rode the push fold above — itself DELETED in fixpass#1234 (consumer-absent; both fields are gone from buildBaseEffects)". Comment-only.

**NOT deleted (deliberately):** the `push` REGISTRY entry (`targetEffectDefinitions.js:1673`) — outside the fence AND load-bearing: it is the badge lane's render source for the producers' te rows. The 8 producers + their lanes — outside the fence; their te rows, logs, and popups keep their fate.

## Pins handled (strongest form — flips/additions, no deletions)

1. **`conditionEffectsCompute.test.js` OVERRIDE `push: { pushEffect: true, pushDistance: 10 }` (was :196) — FLIPPED (removed + tombstone).** The registry census iterates `TARGET_EFFECT_DEFINITIONS` and expects `OVERRIDE[effect] || {}` for a bare te; with the fold gone the bare `push` te folds NOTHING, so the entry is absent from OVERRIDE (the census then expects `{}` automatically) with the `no_opportunity_attacks`-precedent tombstone comment (:151-158 shape) recording the deletion + the registry-entry survival. *Falsifier:* re-adding the `push` fold fails the census row (expects `{}`, gets `{pushEffect: true, pushDistance: 10}`).
2. **`conditionEffectsCompute.test.js` — ADDED explicit parameterized pin** (next to the #1224 prone_and_push inertness pin): "push te row is inert — fold deleted (consumer-absent, fixpass#1234)" — `{ targetEffects: [{ effect: 'push', value: 5 }] }` → `{}`. Pins the deletion against the REAL producer shape (value-bearing — the `|| 10` tail's historical input), not just the bare census form; the prone_and_push-pin precedent. *Falsifier:* any fold of the key (bare or value-bearing) fails.
3. **Controls (unchanged, all green, UNEDITED):** #1224's landed pins (`conditionEffectsCompute.test.js` prone_and_push inertness row, `telekineticThrustHandler.test.js` honest-log) + the push-te producer lanes — `weaponMasteryHandler.push.test.js` (WM-004: te-write shape, registry-existence pin, accept/refusal logs — none touch the fold), `shieldBash.test.js`, `tavernBrawlerPush.test.js`, `attackRollBonuses-brutalStrike.test.js` (brutalStrike grant log reads te.value), `attackRiderHandler.test.js`, `useAttackDamageResolution.feats.test.js`, `SaveAttackAoeModal.cold-gale/repulsion-breath.test.jsx` (bucket te-row readers) + the registry golden (`targetEffectDefinitions.test.js`) + the badge lane (`ConditionEffectBadges.generic-registry-badge.test.jsx`) + the conditionEffects siblings (clairvoyant/symbol-discord/animal-spirit/combine). No test deleted.

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline). All runs POST-deletion (final state).

**Affected files (2 — the edited lane + its census sibling):**
```
npx vitest run src/services/combat/conditions/conditionEffectsCompute.test.js \
               src/services/combat/conditions/conditionEffects.test.js

 Test Files  2 passed (2)
      Tests  279 passed (279)
   Start at  03:32:36
   Duration  844ms
```

**Controls (15 files — #1224 landed pins + the push-te producer lanes WM-004 et al. + registry golden + badge lane + conditionEffects siblings):**
```
npx vitest run conditionEffects.clairvoyant.test.js conditionEffects.symbol-discord.test.js \
               conditionEffects.animal-spirit.test.js conditionEffectsCombine.test.js \
               weaponMasteryHandler.push.test.js shieldBash.test.js tavernBrawlerPush.test.js \
               attackRollBonuses-brutalStrike.test.js attackRiderHandler.test.js \
               useAttackDamageResolution.feats.test.js SaveAttackAoeModal.cold-gale.test.jsx \
               SaveAttackAoeModal.repulsion-breath.test.jsx targetEffectDefinitions.test.js \
               ConditionEffectBadges.generic-registry-badge.test.jsx telekineticThrustHandler.test.js

 Test Files  15 passed (15)
      Tests  346 passed (346)
   Start at  03:32:41
   Duration  1.23s
```

**ESLint (both edited files, `--max-warnings 0`):**
```
npx eslint src/services/combat/conditions/conditionEffects.js \
           src/services/combat/conditions/conditionEffectsCompute.test.js --max-warnings 0
→ ESLINT CLEAN (exit 0, 0 warnings)
```

---

## Follow-ons (report, don't touch — outside the #1234 fence)

- **(A) #1229 follow-on (G) is RESOLVED by this pass** — the f5 Class-E dead-code question ("a dedicated ruling should decide deletion vs. a consumer-facing re-purpose") is adjudicated here: DELETION (the folded fields are inert; the producers' te rows keep their registry-badge fate; there is no consumer to re-purpose toward).
- **(B) Sibling inert-fold census.** The push fold was the #1229 census's only inert-face finding, but the question generalizes: do OTHER early/late te folds write fields with zero readers? (#1224 deleted `prone_and_push` — producerless; #1234 deleted `push` — consumer-absent.) A systematic folded-field → reader census across `EARLY_TARGET_EFFECT_HANDLERS` + `LATE_TARGET_EFFECT_HANDLERS` would catch the next one before it hardens. Not queued this pass.
- **(C) The `speed_reduction`/`frozen_grip` `te.value || 10` tails (:398/:407).** Same literal tail shape as the deleted push fold — BUT these are consumers-present (the MA-0087/MA-1012 comments pin `charSummaryCalc` as the consumer of `speedReduction`), so they are NOT inert faces; they are #1229-follow-on-(F)-family B5-13 fabricator tails (corrupt-only census at their turn — the :191-195 census pins note the consumer default 10 must equal Hobgoblin Warlord Javelin RAW).
- **(D) `weaponMasteryHandler.push.test.js:12-14` header note** ("only the existence of the 'push' te key is pinned here") stays accurate — the registry entry survives; nothing to update.

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read/git-history-verified this pass (the fold + defaults + the #1224 tombstone at current bytes; the repo-wide `pushEffect|pushDistance` census with every hit classified; the 8-producer re-census + 5 spot-verified producer writes; the badge-lane bucket read + `buildGenericBadges` registry path; the `push` registry entry; the LATE-map push-absence; the no-iteration handler maps; the inert-dispatch contract; the zero-generic-effects-iteration check; the census test's registry-iteration mechanics).
- Fence honored: edited ONLY `conditionEffects.js` + `conditionEffectsCompute.test.js` (`git diff --stat` on the conditions dir shows exactly these two files; +47/−17 includes #1224's pre-existing uncommitted prone_and_push deletion in conditionEffects.js — not this pass). The producers (weaponMasteryHandler et al.) NOT touched. In-flight lanes untouched (#1232 holyAura, #1233 saveDc/resilient-sphere/CON-fallback + spell data rows). `public/data/**` read-only. Git strictly read-only. Campaign data: none (code-only lane).
- Triage note (charter intake): S208 was filed as Class E (dead code) and executed as such — verify-trace at the 100%-sure bar → DELETE + honest pin handling. No owner short-list item arose; the #1229 f5 observation is now a landed deletion.
