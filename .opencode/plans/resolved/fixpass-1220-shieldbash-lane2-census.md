# fixpass#1220 — S191 Shield Bash Lane-2 Prone-only expansion census

**Queue line:** S191 — Shield Bash Lane-2 Prone-only expansion census [#1212 follow-on (a)] (census-first, book-vs-pin tension)
**Target:** `src/services/automation/handlers/combat/attackRiderHandler.js` `expandPushOrProneOptions` (was :226-240, applied at :285)
**Verdict:** **RATIONALE UNSOUND → ALIGNED to the book's set (Class C, mirroring Lane 1's authored shape) + pin flipped strongest-form.**
**Date:** 2026-12-23 · fixpass#1220 · leaf executor (no subagents)

---

## The expansion-path census (current bytes)

### The branch and its trigger

`expandPushOrProneOptions(auto, options)` (now `attackRiderHandler.js:226-254`, applied at `:299` inside `handle()`):

- **Passthrough branch:** `options.length > 0 || auto.effect !== 'push_or_prone'` — authored options ride verbatim.
- **Synthesis branch (the census target):** `auto.effect === 'push_or_prone'` AND `auto.options` empty/missing → the lane synthesizes the chooser set. Pre-fix it synthesized **Prone-only**; post-fix it synthesizes the book's **{Push, Prone}** set.

**Trigger row/shape:** a `push_or_prone` row dispatched to `handle()` with NO `options` field. Exactly ONE row in all of `public/data/**` carries `push_or_prone` (grep-verified): the 2024 Shield Master benefit, `public/data/2024/feats.json:2659-2672` — its RAW automation face (`type: attack_rider`, `trigger: melee_hit_with_shield_equipped`, `effect: push_or_prone`, `oncePerTurn: true`, `casting_time: '1 action'`) authors **no `options` field**. That RAW face is the shape that would trigger the synthesis branch.

### Downstream transport — BOTH outcomes fully expressed (Lane 1 proof)

The synthesized options feed `handleShieldBash` (gate `:306`: `effect === 'push_or_prone' && oncePerTurn && trigger` — the Shield Master row satisfies all three) → modal payload → `ShieldBashChoiceModal` → `applyShieldBashEffect`:

- The modal renders one radio per option from `opt.name` / `opt.value` only (`ShieldBashChoiceModal.jsx:40-46`); `opt.effect`/save fields are never read on this path.
- `applyShieldBashEffect` (`shieldBash.js:224-345`) branches on the chosen **NAME** with hardcoded book-true effects: `'Push'` → te row `{effect:'push', value:5, duration:'instant'}` + ability_use (`:245-261`); `'Prone'` → #34(i) immunity gate, then te row `{effect:'prone_and_push', value:5}` + `addCondition(prone)` + ability_use (`:262-326`); `'skip'` → no write (`:235-243`).
- **Lane 1** (the live step producer) authors `[{name:'Push', effect:'push', value:5}, {name:'Prone', effect:'prone'}]` inline (`shieldBash.js:201-207`) and the same modal + same name-driven apply handle both. The transport expresses BOTH outcomes — proven, not assumed.

### Reachability — the synthesis branch has NO live producer at current bytes

Census of every path that can reach `handle()` with a `push_or_prone` row:

1. **The click lane (the only live Lane-2 entry):** CharActions renders `playerStats.actions` feature rows (`CharActions.jsx:162-165,890`); the Shield Bash feat entry lands there via `categorizeByCastingTime` (RAW `casting_time: '1 action'`, `rules.js:137-140`) and is clickable (`hasAutomation` = `!!feature.automation`, `automationService.js:13-15`; "Shield Bash" is in NEITHER ruleset's `featuresToIgnore`). BUT the entry's `automation` is the **collector-built row**, not the RAW face: `rules.js:223-230` — `featEntry.automation = findProcessedAttackRider(...) || featFeature.automation`, and `findProcessedAttackRider` always finds the built passive for data rows (the collector routes the triggered row to `passives`, `automationRouter.js:72-78`). The built row's options come from `resolveAttackRiderOptions` → `defaultRiderOptions` (`automationInfoBuilder/attack.js:18-40`), which for `push_or_prone` **always synthesizes a Prone-only option** → `handle()` takes the **passthrough** branch. The synthesis branch never fires on this path.
2. **Lane 1 (step lane):** `shieldBash.js` never calls `handle()` — it is an independent post-damage step that authors both options inline.
3. **No other `executeHandler` caller carries a `push_or_prone` attack_rider row:** `handleAttackRiderPrompt` (combat_superiority_attack_rider) returns a combat_superiority modal (`combatSuperiorityQueries.js:141-195`); the spell services carry spell automation types; `processFeatureAutomation` has ZERO production callers (facade re-export only — grep-verified); the CharReactions/CharSpecialActions/CharBonusActions hosts never receive attack_rider rows (`routeAttackRider` routes only to `passives` or `actions`).
4. **The RAW fallback never fires for data rows** (see 1) — and feats are selected by name from disk data, so no character authors a custom optionless `push_or_prone` face.

**Conclusion:** the synthesis branch is a live handler *contract face* (exercised by its own pin via a synthetic optionless row, reachable by construction for any dispatch that passes an optionless `push_or_prone` row) but **no current producer constructs that input**. The **LIVE** book-divergent Prone-only chooser on the Lane-2 click path rides the **SIBLING** synthesis — `defaultRiderOptions` (`automationInfoBuilder/attack.js:28-38`) — via the passthrough branch. Same family, same stripping commit, different file; outside this fence → follow-on (a).

---

## The pin's original rationale (git/comment evidence)

**Read-only git trace (`git log -S`, `git show`):**

1. **BORN BOOK-TRUE — both producers.** The handler's expansion was born in `cb2d0f520` (2026-07-26, "Shield Master - Shield Bash - Feat") authoring **BOTH** options inline:
   ```js
   options = [
       { name: 'Push', effect: 'push', value: parseInt(dist, 10) || 5, sizeLimit: auto.sizeLimit || null },
       { name: 'Prone', effect: 'prone', saveType: ..., saveDc: ..., saveAbility: ... },
   ];
   ```
   (extracted verbatim into `expandPushOrProneOptions` by refactor `5898548ad`, 2026-09-11). The info builder's `push_or_prone` default was likewise born with both options (present at `8250901168`, 2026-06-15 — both Push and Prone, plus a `push`-effect default branch and an `effect.option === 'push'` mapper entry).
2. **THE STRIP — one unexplained batch commit.** `e385d0a85` (2026-07-30, single-line message **"TargetEffect and condition badge colors"**) removed the Push option from **BOTH** producers in the same diff (`attackRiderHandler.js` inline expansion + `automationInfoBuilder/attack.js` default), removed the `push`/`prone_and_push` entries from `targetEffectDefinitions.js`, stopped writing push te rows (`telekineticShoveHandler.js`), deleted the push option tests (`attack.test.js`: `toHaveLength(2)` → `(1)`, push tests removed), AND in the same commit **added** `applyPushEffect` (log + popup, no te row) to `attackRiderHandler.js`.
3. **The rationale the diff supports — and why it does NOT reach the chooser.** The commit's coherent intent, readable from its diff: **"push is instant, not a persistent te state"** — a te-row-modeling cleanup (drop push from the te registry, stop writing push te rows, handle push as log+popup). That rationale is about *effect-row modeling*, **not** about the chooser's choice set. The book grants the player a choice: *"you either push the target 5 feet from you or cause it to have the Prone condition (your choice)"* (`feats.json:2660`). Stripping the Push **option** dropped a book-granted player choice — the apply side kept expressing push the whole time (`applyPushEffect` added in the same commit; `applyShieldBashEffect`'s Push branch never touched; the `push` te definition was **re-added 2026-09-04** in `0f23bbcdbe` (WM-004 weapon mastery) — proving push te rows are legitimate when a feature pushes).
4. **No recorded design decision anywhere.** The commit message is one line about badge colors; no plan doc; the pin's own comment records no reason ("pinned nowhere else").
5. **The pin is a snapshot, not an adjudication.** The Prone-only payload pin in `attackRiderHandler.save-flow.test.js` was born in `e164d40ea` (2026-11-27, bulk **"Test maintenance"** — a 100+ file rewrite). The pre-`e164d40ea` version of that test file contained **no Prone pin at all** (verified: `git show e164d40ea^:...save-flow.test.js | grep Prone` → empty). It pinned the then-existing behavior; it never carried a rationale.

---

## Verdict

**RATIONALE UNSOUND.** There is no transport or design reason for the Prone-only synthesis:

- The effect transport expresses BOTH outcomes name-driven (`applyShieldBashEffect` Push/Prone branches) — Lane 1 authors and renders both today.
- The original synthesis was book-true; the Push option was stripped as **collateral of a te-row-modeling cleanup** ("push is not a persistent state") whose rationale never extended to the chooser's choice set, in a batch commit with no recorded decision.
- The pin is a November bulk-test-maintenance snapshot of the stripped behavior — not an adjudication with a reason.

Per the charter: the book governs — "your choice" = **{Push (5 ft), Prone}** is the feature's complete, only book-defined choice set. The expansion is aligned to it (Class C: the adjudicated shape mirrored from Lane 1), and the pinning test is flipped to the fixed behavior in strongest form.

**Game-value reach (urgency):** a Prone-only chooser **disadvantages the player** — it silently drops a book-granted option (never-defer class). Census nuance: the **expansion branch itself has zero live reach today** (no producer constructs an optionless `push_or_prone` row — the click lane's built row always carries the sibling's Prone-only option via passthrough), so this alignment is **contract-level book-truth with zero live behavior change**; the **LIVE** player-facing Prone-only chooser rides the sibling `defaultRiderOptions` (follow-on (a) — the actual cure, outside this fence). This is NOT a transport limitation (a feature-scale boundary) — it is a book-divergent synthesis with an unsound origin, which is exactly the align class.

---

## Fix (unsound-rationale branch — landed)

**`src/services/automation/handlers/combat/attackRiderHandler.js` — `expandPushOrProneOptions` (:226-254):** the synthesis branch now returns the book's set, mirroring Lane 1's authored shape (`shieldBash.js:203-206`):

```js
return [
    { name: 'Push', effect: 'push', value: 5 },
    {
        name: 'Prone',
        effect: 'prone',
        saveType: auto.saveType || 'STR',
        saveDc: auto.saveDc ?? 'ability',
        saveAbility: auto.saveAbility || 'STR',
    },
];
```

- The **Push option mirrors Lane 1 byte-for-byte** (`{name:'Push', effect:'push', value:5}` — hardcoded 5 = the book's distance; the row's `distance: '5 ft'` agrees; Lane 1 hardcodes; the modal's `RAW_PUSH_FEET = 5` agrees). The July-26 original's `parseInt(dist) || 5` + `sizeLimit: auto.sizeLimit || null` tails were NOT restored — they are fallback-shaped (`|| 5`) and Lane 1 (the canonical shape per the queue) carries neither.
- The **Prone option keeps the row's save face** verbatim from the pre-fix code (`??` not `||` — the #495 idiom: numeric `saveDc: 0` must ride through to `handleRiderSave`'s `buildSaveDc`). Those fields are unread on the gated modal path (name-driven apply) but are the option's save-face contract for the generic rider face; stripping them would be scope creep, not alignment.
- The rationale + book cite + the stripping-commit provenance are recorded in the function comment (`:227-238`).

**Behavior delta (documented, not a guard target):** for the hypothetical optionless `push_or_prone` row that FAILS the `handleShieldBash` gate (no `oncePerTurn` or no `trigger` — ZERO data rows carry that shape), the two-option set changes the generic face from "single-option immediate Prone apply" (`options.length === 1`) to the "ready" popup (`wantsChoice` false, length ≠ 1). This restores the July-26 birth shape and the book's set; no data row can reach it.

**Fence honored:** edited ONLY `attackRiderHandler.js` + its test file. No shield-bash lane file needed an edit (Lane 1 was already book-true; the modal renders whatever set it receives). In-flight lanes untouched (#1218 five sibling flow files + spellGates.js + useSpellMetamagicGates; #1219 regenerate lane). `public/data/**` read-only. Git read-only throughout.

---

## Pins (strongest form for the fixed behavior)

1. **`attackRiderHandler.save-flow.test.js:180-208` — FLIPPED.** The failed-save chooser payload is now pinned byte-exact as the book's two-option set: `[{name:'Push', effect:'push', value:5}, {name:'Prone', effect:'prone', saveType:'STR', saveDc:15, saveAbility:'STR'}]` (the fixture row authors `options: []`, so the pin exercises the synthesis branch end-to-end). *Falsifier:* any drift from the book's set — re-stripping Push, changing the value, reordering — fails this test. Test title + file header updated to name the book set.
2. **`ShieldBashChoiceModal.test.jsx` (unchanged control):** base-props render pins the two book radios + "Push target 5 feet away from you" / "Target gains Prone condition" copy; the authored-`value` passthrough pin (`:242-263`) pins the modal's options read.
3. **`shieldBash.test.js:352-370` (unchanged control):** Lane 1's authored-set byte-identity pin — the mirror source of this alignment.
4. **`attackRiderHandler.shield-bash.test.js` (unchanged control):** prerequisite-refusal lane; its pass legs assert the modal type/modalName only (options-agnostic) — still green against the two-option set.

No test deleted; the single pin flipped to the fixed behavior in strongest form.

---

## RAW vitest numbers

Scoped runs at current bytes (never the full suite, per discipline):

**Baseline (pre-fix, current bytes):**
```
npx vitest run src/services/automation/handlers/combat/attackRiderHandler.save-flow.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.shield-bash.test.js \
               src/components/char-sheet/modals/ShieldBashChoiceModal.test.jsx \
               src/services/combat/steps/features/shieldBash.test.js

 Test Files  4 passed (4)
      Tests  70 passed (70)
   Start at  02:26:08
   Duration  1.13s
```

**Post-fix — scoped (the flipped pin + the controls):**
```
npx vitest run src/services/automation/handlers/combat/attackRiderHandler.save-flow.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.shield-bash.test.js \
               src/components/char-sheet/modals/ShieldBashChoiceModal.test.jsx \
               src/services/combat/steps/features/shieldBash.test.js

 Test Files  4 passed (4)
      Tests  70 passed (70)
   Start at  02:26:41
   Duration  847ms
```

**Post-fix — full attackRiderHandler family (every test file that exercises `handle()`/`applyRiderOption`, incl. the celestialRevelation dynamic-import lane):**
```
npx vitest run src/services/automation/handlers/combat/attackRiderHandler.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.no-target-no-charge.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.charger-size-gate.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.repeat-save-descriptor.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.save-success-eviction.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.vt-primary-save.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.log-honesty.test.js \
               src/services/automation/handlers/combat/attackRiderHandler.daze-expiry.test.js \
               src/services/automation/handlers/class-sorcerer/celestialRevelationHandler.test.js

 Test Files  9 passed (9)
      Tests  78 passed (78)
   Start at  02:26:52
   Duration  704ms
```

**ESLint (both edited files):**
```
npx eslint src/services/automation/handlers/combat/attackRiderHandler.js \
           src/services/automation/handlers/combat/attackRiderHandler.save-flow.test.js --max-warnings 0
→ ESLINT CLEAN (0 warnings)
```

---

## Follow-ons (report, don't touch — outside the S191 fence)

- **(a) THE LIVE CURE — the sibling Prone-only synthesis: `defaultRiderOptions`, `src/services/combat/automation/automationInfoBuilder/attack.js:28-38`.** The census proves the LIVE Lane-2 click-path chooser is Prone-only via THIS face (collector-built row → passthrough), not via the expansion fixed here — same family, same stripping commit (`e385d0a85` stripped both in one diff), same book violation ("your choice"). The adjudicated shape from this pass is the proven fix: mirror Lane 1 → `[{name:'Push', effect:'push', value:5}, {name:'Prone', ...}]`. Its pin (`automationInfoBuilder/attack.test.js:53-77` — "derives a prone option from effect push_or_prone", `toHaveLength(1)`) flips with it. Until it lands, the live click chooser remains Prone-only — **this follow-on is the player-facing urgency**; the expansion alignment alone changes no live behavior. (Class C sibling; file is the shared collector info-builder, not a shield-bash-lane file — fence.)
- **(b) `prone_and_push` te definition missing.** `applyShieldBashEffect`'s Prone leg writes te `{effect:'prone_and_push', value:5}` (`shieldBash.js:307`), but `targetEffectDefinitions.js` carries NO `prone_and_push` entry — `e385d0a85` deleted it; `push` was re-added 2026-09-04 (`0f23bbcdbe`, WM-004) but `prone_and_push` never was. Badge/label rendering for the Prone leg's te row — census observation only.
- **(c) `applyPushEffect` fallback tail** — `option.value || 10` (`attackRiderHandler.js:649`) on the generic push face: a B5-13-shaped silent fallback (fabricates 10 ft for a valueless option). Unreachable from the aligned expansion (which authors `value: 5`) and from data rows; observation only.
- **(d) #1212's follow-ons (b) Lane-1 hardcoded options regardless of row-authored options, (c) `applyShieldBashEffect` name-branch fallthrough copy, (d) stale line cites in the modal design comment** — remain as filed there; untouched.

---

## Operating notes

- Leaf executor: no subagents spawned.
- Verify-first at current bytes: every claim above is content-grep/read/git-show-verified this pass (the branch, the trigger row, the producer chain `feats.json → computeFeatBuffs → addFeatFeatures → collector → routeAttackRider → findProcessedAttackRider → featEntry → CharActions → handle()`, the transport, the git provenance of both syntheses and the pin).
- Fence honored: edited ONLY `attackRiderHandler.js` + `attackRiderHandler.save-flow.test.js` (the unsound-rationale branch). In-flight lanes untouched. No campaign data touched (code-only lane; test-campaign not needed). Git strictly read-only (`log`/`show` only).