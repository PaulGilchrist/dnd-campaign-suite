# Fixpass #1137 — B3: EA fu2 per-hit Elemental Strikes / Reach (SESSION 35, post-compact Wave 1)

**Owner adjudication: IMPLEMENT** ("We never defer; an unimplemented book-granted feature makes
the game not follow the rules and disadvantages that player."). Final item of the EA cluster;
the second-largest owner-mandated build. B2 (#1133) landed the activation; this is the
per-hit benefit face.

## 1. BOOK VERIFICATION (multi-source, 2024 PHB Warrior of the Elements lv3)

The queue line is a SUMMARY; the contract below is the BOOK text, verified against the row's
own description (`public/data/2024/classes.json:6713-6726`, which is byte-identical to the
book) and five independent web sources:

- **dnd5e.wikidot / dnd2024.wikidot** (Warrior of the Elements): "At the start of your turn,
  you can expend 1 Focus Point… lasts for 10 minutes or until you have the Incapacitated
  condition. **Reach.** When you make an Unarmed Strike, your reach is 10 feet greater than
  normal… **Elemental Strikes.** Whenever you hit with your Unarmed Strike, you can cause it
  to deal your choice of Acid, Cold, Fire, Lightning, or Thunder damage rather than its normal
  damage type. When you deal one of these types with it, you can also force the target to make
  a Strength saving throw. On a failed save, you can move the target up to 10 feet toward or
  away from you…"
- **aidedd.org/en/monk-2024** — identical text.
- **olddungeonmaster.com** 5.5 PHB review — "reach increases by 10 feet… target makes a STR
  save or you can move it up to 10 feet toward or away."
- **rpgbot.net** 2024 subclass guide — confirms per-strike type choice + push/pull, no
  once-per-turn limit ("every punch that deals elemental damage calls for a Strength save").
- **pocketdm.com.br** + **caverns-and-creatures.com** — corroborate (1 FP, +10 ft reach,
  five-element choice, STR save-or-10-ft-move, "works with every unarmed strike hit, no size
  restriction", "no use limit").

**Derived mechanics (the contract this build implements):**
| Face | Trigger | Effect | Frequency |
|---|---|---|---|
| Reach | Unarmed Strike, EA active | +10 ft reach (passive, no roll) | always while active |
| Elemental Strikes | Unarmed Strike HIT, EA active | choose Acid/Cold/Fire/Lightning/Thunder INSTEAD of normal type | EVERY hit ("whenever you hit") — NO latch |
| Save-or-move | an elemental type was DEALT | force STR save (DC = row contract); on fail, move target up to 10 ft toward/away | per elemental hit |

No dice on the save/move. The five types are the book-fixed set (the row carries NO
`damageTypes` field — the set is the RULE, not a configurable). The row's
`saveType:STR / saveDc:ability / saveAbility:WIS` contract is canonical (fleet-consistent with
Open Hand Technique #1073) and is CONSUMED, never re-authored.

## 2. CENSUS OF REUSED MACHINERY (no parallel systems)

- **Per-strike CHOICE shape:** the `damageTypeChoice` modal + the `damageTypeModifiers` step
  (`attackRollPostDamage.js`) — the Empowered-Strikes / unarmed-rider lane. EA is a NEW
  producer face on that step (the `_elementalStrikes` token joins `_attackRider` /
  `_damageTypeModifier` / generic as the InlineChoiceModals routing key). Chosen over
  `elementalAffinity`'s one-time picker and `brutalStrikeSelection` (both are
  acquire-time/stored-key shapes — #1126's caution forbids a stored-element key).
- **EA active flag:** `elementalAttunementActive` runtime key (B2-landed modal commit; read by
  `strideOfTheElementsHandler` / `elementalEpitomeHandler` as the gate precedent).
- **EA row reach:** the row is NOT collected into `playerStats.automation` (automationInfoBuilder
  has no `elemental_attunement` builder — the collector skips it; it is hosted by
  CharSpecialActions). The save contract is therefore read off `playerStats.class.major.features`
  (the resolved 2024 subclass list — `classRules2024.js:177`).
- **Reach math:** `featRangeEffects.meleeReachBonus` → `computeRangeEffect` (melee band
  `MELEE_RANGE_FT + bonus`). The static `computeFeatRangeEffects` lane is memoized on
  playerStats and CANNOT see a mid-combat flag flip → the EA grant rides the attack-context
  build (`contextBuilder-map.js`), runtime-gated. MAX convention (reach never stacks) mirrors
  `resolveMeleeReachBonus`.
- **Save lane:** `createSaveListener` + `buildSaveDc` (savePrompt.js) — the generic
  `save_result` row is stamped by the listener itself; the move is LOG-ONLY (token position is
  GM-enforced — the app has no grid token-move lane; the OHT push_15ft / telekinetic_movement
  precedent). NO new targetEffect type added (checked `targetEffectDefinitions.js`).
- **Modal threading:** the 6-file damageTypeChoice handler chain
  (useModalHandlers → useCharActionModals → CharActions → CharActionModals →
  CharActionModals.SecondaryModals → InlineChoiceModals).

## 3. WHAT WAS BUILT

### 3.1 Reach (`src/services/automation/contextBuilder-map.js`)
`applyElementalAttunementReach(feats, attack, playerStats, campaignName)` — exported; wired
into `buildAttackContext`'s feats resolution. GATE ORDER: `weaponType === 'unarmed'` FIRST
(no runtime read for the ~all non-EA characters), then the `elementalAttunementActive` flag,
then `meleeReachBonus: Math.max(existing, 10)`.

### 3.2 Per-strike choice — the EA face (`src/services/combat/steps/attackRollPostDamage.js`)
- `ELEMENTAL_STRIKE_DAMAGE_TYPES = ['Acid','Cold','Fire','Lightning','Thunder']` (book-fixed).
- `resolveElementalStrikesChoice(ctx, ps, damage)` — ROW-FIRST gate (`class.major.features`
  find `elemental_attunement`), then the flag, then validate-first on the row's save contract
  (loud `console.error` + null refusal — never a fabricated DC), then `buildSaveDc(auto, ps)`
  + a finiteness gate. Returns the `damageTypeChoice` pause carrying `_elementalStrikes`
  `{ featureName, saveType, saveDc, targetName }`.
- Wired as the ADDITIVE TAIL of the `damageTypeModifiers` step handler: fires ONLY on a clean
  hit (`!damageTypeAlreadyApplied`; a rider/empowered MODAL pause already returned). For every
  non-EA character the row gate is false → zero behavior change (proven by the untouched
  strict-mock census in `attackRollDamageSteps-featureDamage.test.js`).

### 3.3 Shared save-or-move leg (`src/services/automation/handlers/combat/elementalStrikesHandler.js` — NEW)
`applyElementalStrikesSave({ targetName, saveType, saveDc, playerName, featureName, campaignName })`
— validate-first (no target / non-finite DC → loud refusal, ZERO writes), stamps the
ability_use TRIGGER row, arms `createSaveListener`, and on a FAILED save stamps the move row
("may move it up to 10 feet toward or away — GM adjudicates"). Lane-agnostic (both the hook
handler and the standalone pause twin call it).

### 3.4 Modal commit handlers (`src/components/char-sheet/useModalHandlers.js`)
- `handleElementalStrikesChoice(chosenType)` — swaps `attack.damageType` + the formula bracket
  (the Empowered-Strikes rewrite, **NO once-per-turn latch** — the book grants it on EVERY
  hit), lands the typed damage via `proceedWithDamage`, then fire-and-forgets
  `applyElementalStrikesSave`. Validate-first guard on a missing `_elementalStrikes` token.
- `handleElementalStrikesSkip()` — lands the normal damage, forces NO save.

### 3.5 Pause stash + standalone twin (`src/components/char-sheet/useAttackDamageResolution.js`)
- `applyPauseState` damageTypeChoice branch stashes `_elementalStrikes` (stashed-undefined
  discipline, like `_attackRider` / `_damageTypeModifier` / `isCrit`).
- `buildDamageTypeChoicePayload` (the standalone/OA lane) gains the `_elementalStrikes`
  onChoose branch (same type-swap + save leg); onSkip already lands base damage correctly.
- The EA pause is SYNTHESIS-family (like damageTypeModifier): the handler lands via
  proceedWithDamage and abandons the paused chain — NOT added to `isApprovedResumePause`.

### 3.6 Routing + threading
- `InlineChoiceModals.jsx` — `_elementalStrikes` routing branch on BOTH the type buttons and
  the Skip button.
- Threaded `handleElementalStrikesChoice` / `handleElementalStrikesSkip` through the 6-file
  chain (useCharActionModals, CharActions, CharActionModals, CharActionModals.SecondaryModals).

## 4. FENCES HONORED (zero violations)

UNTOUCHED: `docs/automations-manifest.json` (the CLA-111/CLA-405 refresh rides S77 — note:
the manifest's EA entries are stale; refresh deferred per the orchestrator ruling),
`public/data/monsters.json` (#1138), mageArmor/deathWard/barkskin (#1139),
`attackRollBonuses.js` (the build did not need any face of it), the B2 activation/economy
lanes (`elementalAttunementHandler.js`, `ElementalAttunementModal.jsx`, CharSpecialActions EA
hosting, `useCharActionsAutomation.js`) — read-only reference, `public/campaigns/**`, all
2014/5e data, `public/data/2024/classes.json` (**NO data edit was needed** — the EA row's
save contract already exists; the five types are a book-true constant, not a row field).

**NO git writes. NO subagents. NO full-suite run.**

## 5. RAW VERIFICATION NUMBERS (scoped vitest — NEVER the full suite)

| Run | Files | Tests | Failed |
|---|---|---|---|
| `attackRollDamageSteps-featureDamage` (EA face, final) | 1 | 24 | 0 |
| `useModalHandlers-damage` (EA handlers, final) | 1 | 33 | 0 |
| `elementalStrikesHandler` (service, NEW) | 1 | 4 | 0 |
| `contextBuilder-map` (reach, final) | 1 | 51 | 0 |
| `useAttackDamageResolution useCharActionModals useModalHandlers CharActionModals` | 65 | 394 | 0 |
| `elemental attackRoll contextBuilder-map CharSheet.handlers turnStartEffects.elemental` | 57 | 699 | 0 |
| comprehensive: `elemental attackRoll useAttackDamageResolution useModalHandlers useCharActionModals CharActionModals InlineChoiceModals contextBuilder-map CharSheet.handlers` | 123 | 1108 | 0 |
| `CharActions` (threading) | 65 | 658 | 0 |
| `CharActionModals.inline-choice-closes` (EA routing case added) | 1 | 6 | 0 |
| `useAttackDamageResolution.standalonePauseSubclasses` (EA standalone face, +2) | 1 | 12 | 0 |
| `earlyReturns-generic` (census sentinel) | 1 | 5 | 0 |
| **FINAL comprehensive** (all of the above combined) | **189** | **1774** | **0** |

**Census-pin migrations (same change, per the #1129/#1135 lesson):**
- `useAttackDamageResolution.pausedStates.test.js` — the three damageTypeChoice stash fixtures
  gained `_elementalStrikes: undefined` (stashed-undefined discipline; the `ownKeys` census).
- `useCharActionModals.integration.test.js` — exact-key set 32 → 34 (+ the two handlers, in
  `makeModalHandlersResult` + the sorted list + the title).
- `useModalHandlers.test.js` — exact-key set 18 → 20 (+ the two handlers + the title).
- `attackRollDamageSteps-featureDamage.test.js` — `READ_KEYS` += `elementalAttunementActive`
  (read ONLY by the EA-face cases; every other case has no `class.major` so the row-first gate
  short-circuits before the read) + `buildSaveDc` added to the savePrompt mock.

## 6. LINT

`npm run lint` (full): **CLEAN — 0 errors, 0 warnings.** (An earlier run caught a transient
`reactionBonusHandler.js:183 max-depth` warning from fixpass #1142's concurrent foreign edit —
S80 face [a], the typeless-reversal `damageTypes: []` restore; #1142 resolved it on their side
before the closing run. It was never in my fence and I did not touch it.) All B3 files are
lint-clean.

## 7. DATA EDITS

**NONE.** No `public/data/**` file was edited (the EA row's save contract pre-exists; the five
types are a book-true constant). Therefore no cold-disk / JSON-validity / server-on-:80
obligation fired.

## 8. EA COMMIT-arm hygiene [routed from #1139 — READ-ONLY investigation]

**Question:** does the EA modal COMMIT need replace-on-stamp hygiene — i.e. does re-activating
EA while already active re-charge the 1 FP and/or queue a SECOND expiration clock?

**Verdict: NO double-charge / clock-stack in the normal flow — the commit path is GATED.**
- `elementalAttunementHandler.handle` (`elementalAttunementHandler.js:12-23`) reads
  `elementalAttunementActive` FIRST and, when active, returns a popup
  ("Elemental Attunement is already active.") — the modal (and therefore the commit) NEVER
  opens while EA is active. The commit (`ElementalAttunementModal.handleActivate`) is reachable
  ONLY from the inactive state.
- Single-tab double-press is guarded by the modal's `committedRef`
  (`ElementalAttunementModal.jsx:59-60, 84`).
- `addExpiration` APPENDS (`expirationQueue.js:38-41`, `[...list, entry]`) — there is NO
  replace-on-stamp; a second commit WOULD stack a clock + re-charge FP. But it is unreachable
  while active (the gate above).
- **Residual (theoretical) hazard:** `handleActivate` does NOT re-read the active flag at
  commit time. A CROSS-TAB race — open the modal while inactive (tab A), activate EA from
  another tab/machine (tab B), then commit in tab A — would re-charge FP + queue a second
  clock. This is a narrow same-character cross-tab race.
- **Bounded fix shape (FOLLOW-ON — NOT built; the activation lane is READ-ONLY for this pass
  and outside the adjudicated B3 scope):** a commit-time flag re-check (validate-first) in
  `handleActivate` — re-read `elementalAttunementActive` before the FP spend; if already
  active, `raiseRefusal` (loud, zero writes), mirroring the modal's existing FP-pool refusal
  idiom. **Charter triage: Class A (validate-first guard at the write seam)** — BUT it is
  gated behind a cross-tab same-character race that the Single-GM-Machine ruling largely
  deprecates, so the owner may rule "not-a-bug / won't-fix." → **owner short-list** (the
  fix-vs-deprecate call is a semantics/ruling question, not auto-dispatchable).
- **B3 impact: NONE.** The per-hit features read `elementalAttunementActive` (the flag) and are
  robust to whatever the commit path does today.

## 9. FOLLOW-ON DISCOVERIES (triaged per the charter classes at filing time)

1. **Flurry of Blows lane gap — OWNER SHORT-LIST (feature-scale / semantics).** The Flurry lane
   (`bonusAttacksHandler.applyFlurryOfBlows` → `resolveFlurryHitStrike` →
   `applyFlurryAttackDamage`) does NOT run the attack pipeline (`buildAttackRollDamageSteps`),
   so the EA per-strike choice does NOT fire for Flurry of Blows unarmed strikes. The book says
   "whenever you hit with your Unarmed Strike" — Flurry strikes ARE unarmed strikes (and are the
   monk's primary damage output: 2-3 strikes/turn). The dispatch scoped B3 as an
   "attack-pipeline build"; the Flurry lane is a separate handler with its own per-strike
   mechanics (Open Hand Technique rides `pendingOpenHandTargets`). Extending EA to Flurry is
   additional feature-scale scope → **owner short-list** (does B3's "whenever you hit" include
   the Flurry lane, and is that in scope?).
2. **Multi-chooser collision (Empowered Strikes / unarmed rider vs EA) — reported limitation,
   candidate owner short-list (semantics).** The EA face fires ONLY on a clean hit (it is the
   additive tail of the step). On a hit where Empowered Strikes (once/turn) or an unarmed rider
   fires, EA does not offer that hit (and vice-versa — EA never shadows an existing face). An
   EA-active monk with Empowered Strikes therefore gets the Empowered chooser on the once/turn
   hit and the EA chooser on the others — they never stack on one strike. This is the conservative
   additive choice; which chooser "should" win when both are available is a semantics question →
   **candidate owner short-list** if the owner wants a combined chooser.
3. **Rider-stored-option + EA edge — reported.** If an unarmed rider APPLIED a stored damage
   bonus (returned null, mutated the formula) the EA face still fires on the mutated damage.
   Rare (requires the Unarmed Fighting feat's stored-option flow + EA). Class-C-adjacent; no
   action taken (the common EA monk has no rider).
4. **Manifest staleness — REPORTED (out of fence).** `docs/automations-manifest.json` EA entries
   (CLA-111 + the CLA-405 family) remain stale; the refresh rides S77 per the orchestrator
   ruling. NOT touched.

## 10. STOPPED FOR OWNER SHORT-LIST

- **Flurry of Blows EA gap** (item 9.1) — feature-scale / semantics; the book's "whenever you
  hit" plainly includes Flurry, but the Flurry lane is outside the adjudicated "attack-pipeline"
  scope. Needs an owner ruling (in-scope follow-on build vs. accepted limitation).
- **#1139 EA commit-arm race** (item 8) — the fix-vs-deprecate call (Class A validate-first vs.
  Single-GM-Machine-deprecated race).
- **Multi-chooser collision** (item 9.2) — only if the owner wants a combined Empowered+EA
  chooser rather than the landed conservative "EA on clean hits" behavior.

Everything else LANDED green and lint-clean (my files).