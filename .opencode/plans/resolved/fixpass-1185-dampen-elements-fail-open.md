# fixpass #1185 — S139: Dampen Elements false-success fail-open — CENSUS: CONSUMED (zero edits)

**Date:** 2026-12-22 · **Dispatch:** queue item S139 (PP150/#379 row-1, SESSION 16-era; PP-collection consumption audit conversion) · **Verdict: CONSUMED — the defect was fixed by fixpass#709 (OWNER RULING SESSION 25 WAVE 1), landed + committed to HEAD. Zero cost, zero edits.**

## Census verdict — CONSUMED (evidence at current bytes)

The filing described: a consumed reaction showing the false-success "reduce damage by 0" row + popup while the player takes FULL damage. That exact face is retired in code and pinned by tests:

1. **The silent `{total: 0}` fallback is GONE.** `rollReductionExpression` (damageReductionHandler.js:198-229) no longer fabricates `{total: 0}` on an unresolvable expression — it returns `null`, and `handle()` refuses loudly at :446-467: `console.error` + `logFeatureRefusal` (token `automation_unresolvable`) + honest "could not be resolved … Nothing spent." popup, ZERO reduction, no `ability_use`/`hp_change` writes. This IS the B5-13 interim shape (validate-first + loud console.error + honest refusal + zero false rows) — landed by #709 rider 2, verbatim documented in the code comment (:447-457: "The retired silent {total: 0} fallback consumed the pressed reaction and logged a false-success 'reduce damage by 0' row while full damage landed — the fleet no-fallback law bars it").
2. **The end-state (book-true disposition) is ALSO landed** — filing option (a), the halving sentinel: `RESISTANCE_HALVING_SENTINEL = 'resistance'` (:29) short-circuits BEFORE the expression evaluator (:211-214) and halves the triggering damage with `Math.floor(totalDamage / 2)` — applyDamage.js parity (`computeDamageAfterResistances`, :56 at current bytes; the #709 comment cites :55, one-line drift, same function). #709 rider 1. The retroactive heal model (damage already landed → grant resistance = heal the reduction back to the damaged creature) matches the book timing ("you can choose after the damage takes place").
3. **Trigger fail-open closed** — #709 rider 3: `acid_cold_fire_lightning_thunder_damage` has its own typed case (:99-108, five elemental types only; was: no case → bare `return true` matched ANY damage type). Later waves hardened the same lane further: #804 W13=A converted this file's refusal rows to the fleet `logFeatureRefusal` shape (:236-242, :286-291); #880/#50 retired the bare `return true` tail entirely + added the `KNOWN_TRIGGER_STRINGS` validate-first unknown-trigger guard (:59-79, :357-379, fail-closed tail :195).
4. **Ally scope + heal routing landed** — #709 rider 4: the book's "you or a creature within 30 feet" scope via `isWithinRange` (:384-392), heal goes to the DAMAGED creature (holder or in-scope ally), ally HP echo read from the ally's own combat-summary row, never fabricated from the holder (:523-548).

**Working tree:** `git status --porcelain src/services/automation/handlers/combat/` → CLEAN. All of the above is committed HEAD, not in-flight work.

**Queue's suspected waves:** #1163 (W13=A family extension) and #1168 (chooser-tails/no-fallback) records contain NO mention of damageReductionHandler/Dampen (grep-verified) — neither touched this lane. The landed waves on this lane were **#709** (the disposition itself), **#804** (W13=A row conversion), **#880/#50** (unknown-trigger fail-closed). The PP-audit conversion of S139 did not re-census; the fix predates the conversion.

**Data row (read-only census):** `public/data/classes.json:3001` — 5e Cleric/Nature lv6 "Dampen Elements", `automation: { type: 'damage_reduction', reductionExpression: 'resistance', trigger: 'acid_cold_fire_lightning_thunder_damage', reaction: true, redirect: false }`. The `resistance` token is the dataset's ONLY damage-derived reductionExpression (the #709 ruling resolved it code-side; the disk row is untouched and needs no migration). No 2024 variant exists (grep of `public/data/2024/` for Dampen/"grant resistance": zero matches) — single-ruleset surface.

**Producer sweep:** the only "reduce damage by" claim producers for this lane are damageReductionHandler.js:507 (ability_use) + :516 (popup), both driven by the resolved `reductionRoll`. For the Dampen row the sentinel ALWAYS resolves (pure arithmetic on `totalDamage`) → a fabricated "by 0" against full damage is structurally dead; the only `0` display is `totalDamage = 0` (honest zero, see Observation O-1).

## Root cause (historical, pre-#709)

`reductionExpression: 'resistance'` reached `evaluateAutoExpression`, whose playerStats-derived token vocabulary has NO damage-derived value → no match → the old silent `{total: 0, display: '0'}` fallback fired → the pressed reaction's charge (consumed at press in CharReactions.jsx, product behavior the lane does not own) bought a false-success "reduce damage by 0" ability_use row + success popup while FULL damage stood. Additionally the trigger had no typed case, so the bare `return true` fail-open let any damage type satisfy the elemental trigger.

## Fix per phase

- **Interim guard (B5-13):** LANDED by #709 rider 2 — validate-first null return + loud `console.error` + `logFeatureRefusal('automation_unresolvable')` + honest refusal popup; zero false rows, zero writes. Pinned: damageReductionHandler.normal.test.js:201-226 (the old silent-{total:0} pin FLIPPED to the loud-refusal census — zero heal, single refusal row, no ability_use/hp_change).
- **End-state (book-true disposition):** LANDED by #709 rider 1 — filing option (a), the halving sentinel per the applyDamage.js idiom (`Math.floor(totalDamage / 2)`), owner-ruled (SESSION 25 WAVE 1 lifted the "inventing semantics is barred" blocker). Pinned: normal.test.js:469-615 (sentinel never reaches the evaluator; floor-rounding 15→7; non-elemental refusal on the full disk row with `dampen_elements_refused`; 30-ft ally pass/refuse; heal routed to the damaged creature; ally HP echo honesty).
- **#1185 actions this pass:** NONE (census-consumed → stop-and-report per dispatch). No code, no data, no test edits.

## Book cite

PHB 2014 p.61, Nature Domain Cleric level 6 (verbatim across dnd-5e.fandom.com/wiki/Cleric, dnd5e.wikidot.com/cleric:nature, and multiple guides — all byte-identical, and identical to the disk row's description at classes.json:3004): *"Starting at 6th level, when you or a creature within 30 feet of you takes acid, cold, fire, lightning, or thunder damage, you can use your reaction to grant resistance to the creature against that instance of the damage."* Core resistance rule: resistance halves the damage of that instance. Timing guides confirm the retroactive reading ("you can pick one instance per round, after saving throws were rolled") — consistent with the landed retroactive-heal model. Book-true disposition = halving = the landed sentinel. ✓

## Pins flipped/added

NONE by #1185 (consumed verdict — the pins already exist and are green):
- FLIPPED (by #709, pre-existing): normal.test.js:201-226 — silent-{total:0} false-success pin → loud-refusal census.
- ADDED (by #709, pre-existing): normal.test.js:469-615 sentinel block (7 pins) + :374-379 trigger-table rows (6 elemental-type cases).

## RAW vitest numbers

`npx vitest run` on the six lane test files (damageReductionHandler.{normal,test,redirect,missile-throw,slow-fall,zero-on-success}.test.js):

```
 Test Files  6 passed (6)
      Tests  142 passed (142)
   Start at  23:47:17
   Duration  932ms
```

`npx eslint src/services/automation/handlers/combat/damageReductionHandler.js src/services/automation/handlers/combat/damageReductionHandler.normal.test.js` → exit 0, zero warnings.

## Follow-ons (report, don't touch)

- **O-1 (informational, NOT a defect):** the elemental trigger gates on damage TYPE, not damage amount (B2-2 closed the zero-damage face for `any_damage`/`damage_taken_of_chosen_resistance_type` only). A degenerate zero-damage stamp carrying an elemental type would pass the trigger and log "resistance = 0" — but that is honest arithmetic on recorded `totalDamage = 0` (0 reduced from 0), NOT a fabricated claim against full damage. No-fallback law not implicated; no producer of such a stamp was found.
- **O-2 (informational):** the `attackTriggerRefusal` notice faces — "No recent attack found" (:381-383) and "did not target you (or a creature within 30 feet)" (:385-392) — return honest popups WITHOUT a `logFeatureRefusal` row. They claim nothing false (not the S139 defect class); whether unlogged refusal popups belong to the W13=A family is a separate family ruling, not derivable from S139's text. Reported for orchestrator triage only.
- **O-3 (product, explicitly out-of-lane per #709's own comment :455-457):** the reaction CHARGE is consumed at press in CharReactions.jsx regardless of the handler's verdict — a refused press does not refund the reaction. S139's "consumed reaction" framing pointed at the false-success surface (fixed); charge-refund-on-refusal is a product-behavior question the damageReduction lane does not own. Reported only.
