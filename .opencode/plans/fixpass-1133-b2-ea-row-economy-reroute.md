# Fixpass #1133 — B2: the EA fu1 row-economy re-route (SESSION 35, Wave 4 item 4)

**Owner adjudication: IMPLEMENT** — "We never defer; an unimplemented book-granted
feature makes the game not follow the rules and disadvantages that player."

## VERIFY-FIRST findings (all verified against CURRENT working-tree bytes)

1. **EA row shape** [public/data/2024/classes.json :6713-6729, Monk → majors →
   Warrior of the Elements → lv3 feature]: automation block authors
   `type: elemental_attunement` + `action: 'bonus_action'` +
   `cost: {focus_points, 1}` + `saveType: STR` / `saveDc: ability` /
   `saveAbility: WIS` + `duration: '10_minutes'` +
   `casting_time: '1 bonus action'`. The two economy fields are BOOK-WRONG:
   the row's own description (PHB 2024 pp.106-107) says "At the start of your
   turn, you can expend 1 Focus Point…" — a start-of-turn activation, NOT a
   bonus action. Premise CONFIRMED at current bytes (the #1126 fabricated lv10
   'Elemental Strike' row deletion is already in the working tree at :6758-6778;
   the EA row itself is untouched by foreign edits).
2. **Superior Defense precedent** [2024/classes.json :6426-6441]: a
   start-of-turn FP activation ("At start of your turn, expend 3 Focus Points…")
   hosted with NO `action` and NO `casting_time` fields; display bucketing
   (featureCategorizationUtils.categorizeFeatures → resolveCastingTime: no
   casting time → categorizeByCategoryDefinitions → name not in any category
   list → specialActions); clickability via INTERACTIVE_PASSIVE_EFFECTS;
   hosting in CharSpecialActions (handleAutomationClick → executeHandler →
   popup). The WOtE siblings Stride of the Elements / Elemental Epitome /
   Destructive Stride follow the same shape (no BA economy → specialActions;
   INTERACTIVE_HANDLER_TYPES registration; CharSpecialActions local modal bags).
3. **Fleet Step book text** [2024 PHB, Warrior of the Open Hand lv11 — verified
   4 sources: D&D Beyond subclass page, trakkur.com compendium, open5e SRD
   2024, olddungeonmaster 5.5 review]: "When you take a Bonus Action other than
   Step of the Wind, you can also use Step of the Wind immediately after that
   Bonus Action." Fleet Step arms ONLY on Bonus Actions. EA is not a Bonus
   Action → the current arming-on-EA-use is book-wrong. Mechanism: the arming
   gate (useCharActionsAutomation.js:559) is FIELD-DRIVEN
   (`auto?.casting_time === '1 bonus action' || auto?.action === 'bonus_action'`)
   — the EA row's two economy fields make it match. The re-route (deleting both
   fields) IS the CLA-405 fix; no Fleet Step lane code change is needed (the
   attack-row lane at useCharActionsAttackHandlers.js:141 only matches
   `attack?.type === 'Bonus Action'` rows — EA is a feature row, never matched).
4. **Economy-field consumer census** (complete):
   - `action: 'bonus_action'` readers: classifyBucket ACTION_BUCKET (post-reroute
     no consumer routes EA — CharSpecialActions hardcodes bucket 'special');
     the Fleet Step arming gate (the CLA-405 bug); routeSaveStyle /
     routeCtPassiveBonusOrAction / routeBonusByAction (EA NEVER reaches the
     router — automationInfoBuilder DISPATCH has no elemental_attunement
     builder → buildAttackInfo null → collector skips the row);
     BonusFeatureList render (via bonusActions array membership, not the field).
   - `casting_time: '1 bonus action'` readers: categorizeFeatures/
     resolveCastingTime (the display-bucketing host — the row lands in
     bonusActions → CharBonusActions renders it); the Fleet Step gate;
     classifyBucket CASTING_BUCKET; normalizeCastingTime family.
   - Campaign data: ZERO references to elemental_attunement in
     public/campaigns/** (no campaign migration owed).
   - Census pins: earlyReturns-generic.test.js consumes spells.json rows only
     (the #1120 `consumed: N` family) — unaffected by a classes.json row edit.
     featureCategories2024.test.js pins the CATEGORY CONSTANTS against disk —
     'Elemental Attunement' is in NO category list (verified) — constants
     unchanged by this edit.
5. **#1128 watcher + clock lane**: turnStartEffects.endElementalAttunementIfIn-
   capacitated reads runtime keys only (hosting-independent); the {rounds:100,
   until:'combat'} clock is the modal's own clauseDurationClock commit (read-
   only lanes — NOT disturbed).
6. **#1058 handler**: elementalAttunementHandler.handle returns
   `{type:'modal', modalName:'elementalAttunement', payload:{action,
   playerStats, campaignName}}` (or popups on already-active / empty pool) —
   lane-agnostic via executeHandler. ElementalAttunementModal is self-contained
   (props action/playerStats/campaignName/onClose; commit = 1 FP spend +
   elementalAttunementActive flag + addExpiration clock; NO internal seam
   needed — the fence's "report the need" clause does NOT fire).
7. **Foreign-edit scan (concurrent #1130/#1131/#1132 + post-commit landings)**:
   classes.json foreign hunks at :2881 (a `range` add) + :6758-6778 (#1126's
   fabricated-row deletion) — DISJOINT from the EA row. useCharActionsAutomation
   .js foreign hunk at :234-258 (no-fallback attack guard) — DISJOINT from the
   :390 modalMap + :557-563 Fleet Step regions. CharActions.jsx foreign hunk
   (#1113 S37 dead pass-throughs) — not an EA consumer change. NO textual
   overlap with this pass's fence; nothing reverted, nothing forced.

## The build

### 1. DATA EDIT (AUTHORIZED — EA row economy fields ONLY, precedent shape)
public/data/2024/classes.json EA row automation: delete
`"action": "bonus_action"` + `"casting_time": "1 bonus action"`. Everything
else byte-identical (type/cost/saveType/saveDc/saveAbility/duration — B3's
canonical contract SURVIVES). Markers-only, exact-string, JSON-validated,
cold-disk (no server on :80).

### 2. MODAL/ROW HOSTING RE-ROUTE (bonus_action lane → specialActions lane)
- automationService.js: INTERACTIVE_HANDLER_TYPES += 'elemental_attunement'
  (the specialActions lane's clickability consumption — without it the rerouted
  row renders inert; the lane-internal necessity beyond the three named files,
  reported).
- CharSpecialActions.jsx: ElementalAttunementModal import + local
  elementalAttunementModal state + MODAL_DISPATCH `elementalAttunement` entry +
  setElementalAttunementModal in the handleAutomationClick dispatch bag + the
  modal host render (the TacticalMasterModal in-file precedent — CharSpecial-
  ActionsModals.jsx is NOT in the fence).
- CharActionModals.SecondaryModals.jsx: the EA host block + import REMOVED
  (tombstone comment per the file's fearModal orphan-retire idiom).
- useCharActionsAutomation.js: the dead `elementalAttunement` modalMap entry
  REMOVED (the CharActions tree no longer routes EA; no-legacy law — no compat
  branch kept).

### 3. CLA-405 (Fleet Step arming-on-EA-use)
The data re-route IS the fix (field-driven gate). Pinned, not re-coded:
- useCharActionsAutomation.fleetStep.test.js: new falsifier — the EA row's
  post-reroute disk shape never arms the grant (the lane's existing
  "non-BA rows never arm" contract, extended with the book cite).

### 4. PINS (strongest form)
- NEW CharSpecialActions.elementalAttunement.test.jsx (the illusoryReality
  mirror rig): disk row economy NEGATIVE (no action/casting_time) + B3
  contract survival (byte-exact) + real categorizeFeatures/categories2024 →
  EA ∈ specialActions, ∉ bonusActions + CharSpecialActions render: clickable
  row → click → handler modal result → REAL ElementalAttunementModal opens →
  Cancel closes zero-write → reopen → Activate commits 1 FP + flag +
  addExpiration {rounds:100, until:'combat'} through the new hosting.
- automationService.interactive.test.js: census comment 51→52 / 47→48 +
  interactive-face row for elemental_attunement.
- CharSpecialActions.modalMocks.jsx: mirror list += 'elemental_attunement'
  (the file's stated mirroring contract; real membership pinned by the
  framework lane).
- #1120 fixture migration (9 modal test files, 10 sites): the disk-mirror
  fixtures' `casting_time: '1 bonus action'` removed (inert for the modal —
  it never reads the field — but the "Disk-true" claims must stay true).
- Activation economy UNCHANGED pins = existing siblings, run not rewritten:
  duration-clock ({rounds:100,'combat'}), phase-flow (commit), watcher
  (turnStartEffects.elemental-attunement-incapacitated), handler
  (elementalAttunementHandler.test.js), init-rolled flag clear.

### 5. NOT in scope (report-only)
- B3 (per-hit Elemental Strikes/Reach) — NEXT build; the row's
  saveType/saveDc/saveAbility contract survives byte-identical for it.
- docs/automations-manifest.json — orchestrator ruling: CLA-111 re-verification
  AFTER B3 (the manifest's CLA-405 entry is ALSO stale — "not implemented" —
  but the manifest is out of fence entirely).
- The Stride entries (owner item 9 pending) — untouched.
- The start-of-turn TIMING gate (activation refused outside turn start) — the
  #1128 ledger already logs "EA activation is not condition-gated" as the
  program-wide owner question; the timing gate is the same family → REPORTED,
  not built (not in the adjudicated scope).

## Verification (scoped only — NEVER the full suite)
- vitest: the new lane + ALL CharSpecialActions.* siblings + ALL
  useCharActionsAutomation.* siblings + ALL CharActionModals.* siblings +
  automationService* + featureCategorizationUtils + featureCategories2024/5e +
  the EA cluster (10 modal suites, handler, watcher, init-rolled, monk summary,
  passive-effects, epitome/stride handlers, spellOverlayService, fleet-step
  CharBonusActions + attack-handlers lanes, cla143-gate, classifyBucket ×2,
  earlyReturns-generic census sentinel).
- eslint: every touched file (zero warnings).
- JSON validity + exact diff evidence for the data edit.