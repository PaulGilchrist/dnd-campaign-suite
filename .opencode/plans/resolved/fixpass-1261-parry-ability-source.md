# fixpass #1261 — S227: 2014 Parry ability-source — book-verify + bounded fix

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md` S227 [#1258 F1] · **Method:** book-verify-first, census at current bytes, leaf executor (no subagents), mutant-verified

## VERDICT (valve outcome)

**VALVE (a) — BOUNDED FIX, EXECUTED: the 2014 Parry IS DEX-only (book-verified, three mirrors) and the dispatch's claim is TRUE. The fix honors the row's `modifierAbility` — NO is2024 edition-split needed, because the DATA already carries the edition divergence (the 2024 row authors `["STR","DEX"]`; the new 5e row authors `["DEX"]`) — strictly better than the #1046 fleshToStone code-split precedent, which was necessary only because that spell's data could NOT carry the divergence (book-true both editions, code hardcoded one face). Both executor lanes fixed (reaction lane + modal lane — the census found the hardcode TWICE), the 5e Parry row authored (cold-disk), 10 new pins, mutant-verified.**

## 1. Book verification [cites] — fetched 2026-12-23

**2014 PHB Parry — DEX-ONLY, CONFIRMED (the dispatch's claim, verified not assumed):**

1. **archive.org 2014 PHB full text** (the #1255/#1258 mirror — `https://archive.org/stream/dungeon-masters-guide/Player%27s%20Handbook_djvu.txt`, downloaded to a throwaway file, grepped, deleted — no repo residue), Maneuvers section, lines 13230-13233, VERBATIM: *"Parry. When another creature damages you with a melee attack, you can use your reaction and expend one superiority die to reduce the damage by the number you roll on your superiority die + your **Dexterity modifier**."* — no Strength face, no "your choice".
2. **tabletopjoab.com/battle-master-maneuvers-5e** (quotes the 2014 PHB — links ISBN 0786965606; its 16-maneuver list is the 2014 set): same text verbatim + *"This is best if you've built your character around Dexterity rather than Strength."*
3. **The app's own `classes.json:6013`** (5e Battle Master Combat Superiority details HTML — #1258 book-verified as the verbatim 2014 list): *"…reduce the damage by the number you roll on your superiority die + your Dexterity modifier."* — matches both mirrors.

**2024 PHB Parry — STR-or-DEX (your choice), CONFIRMED:**

1. **dnd2024.wikidot.com/fighter:battle-master**: *"When another creature damages you with a melee attack roll, you can take a Reaction and expend one Superiority Die to reduce the damage by the number you roll on your Superiority Die plus your Strength or Dexterity modifier (your choice)."*
2. **aidedd.org/en/fighter-2024** (Battle Master → Maneuvers → Parry): same text.
3. **The app's `2024/maneuvers.json:122-130`**: description matches; the row authors `modifierAbility: ["STR", "DEX"]` — the edition-true face, already on disk.

**Mechanic shape (both editions):** reaction · trigger = the holder is damaged by a melee attack · effect = damage reduced by (superiority die roll + ability modifier) · ability source is the ONLY edition divergence (2014 DEX-only vs 2024 STR-or-DEX your choice). Everything else (reaction economy, one-per-attack, the attack-only trigger) is edition-identical — the lane already executes it (gateParryReaction/parryTriggerRefusal).

## 2. Data-row census [at current bytes]

| Row | Face | modifierAbility |
|---|---|---|
| `classes.json:6013` (5e Battle Master details HTML) | 2014 text verbatim — "+ your Dexterity modifier" | n/a (prose face; no structured row — #1258 Q2) |
| `public/data/maneuvers.json` (5e, #1258-authored) | **NO Parry row** (#1258 STOP+REPORTed it — the executor hardcode was the stated blocker) | — |
| `public/data/2024/maneuvers.json:122-130` | 2024 text — "Strength or Dexterity modifier (your choice)" | `["STR", "DEX"]` ✓ |

The census PROVES the authoring need: #1258's F1 table states the 5e Parry row was withheld solely because "a DEX-only row would still compute max(STR,DEX): a rules violation shipped as data. Needs: the executor to honor `modifierAbility`." That need is now fixed → the row is mechanically true → authored (below).

## 3. Executor census [at current bytes]

**The hardcode existed TWICE — both fixed (charter Class C: identical instances, same dispatch):**

1. **Reaction lane** (the book-correct lane — CharReactions → registry `combat_superiority_reaction` [automation/index.js:389] → `handleCombatSuperiorityReaction` [dispatchers.js:248-261] → `executeReactionManeuver` [executeActionManeuvers.js:965] → `executeParryReaction` → `applyManeuverDamageReduction`): hardcoded `Math.max(strMod, dexMod)` + `|| 0` ability tails + hardcoded "STR/DEX" label (old :888-894). Full trigger gate (round latch, #803 rollType gate, one-per-attack).
2. **Modal lane** (the special-action "Use" flow — CombatSuperiorityModal offers ALL known maneuvers incl. reactions [CombatSuperiorityModal.jsx:76-77, shouldShowUseGroup:100-105] → confirm → `useCombatSuperiorityModal.js:195-196` → `executeManeuver` → RUNNER_STEPS `damage_reduction` [executeManeuver.js:307] → `runDamageReduction`): the SAME hardcoded `Math.max(strMod, dexMod)` + label (old :573-578). No trigger gate (pre-existing design — NOT this dispatch's lane; the gate's absence is recorded as a follow-on observation).

**`modifierAbility` consumers at current bytes:** exactly ONE — the synthesis passthrough (`rules/core/maneuvers.js:65`, rides the info row; zero readers). The executors source the maneuver from the DISK row via `findManeuver` (executeActionManeuvers.js:966 / executeManeuver.js:105) — the fix reads the field there.

**The existing ability-source standard REUSED (never invented):** `getAbilityModifier(abilities, code)` — `src/services/shared/abilityLookup.js:19` (normalizes "STR"→"Strength", `?.bonus ?? 0`; the same oracle `pickBestSaveAbility` consumes for the lane's identical "STR or DEX (your choice)" save-DC formula — automationInfoBuilder/combatSuperiority.js:10-21). Multi-code list → BEST listed wins (the lane's existing your-choice modeling — the retired max was that modeling applied to a HARDCODED list instead of the row's). Single-code list → that ability only.

**Gate-placement standard REUSED:** MN-015 ("size gate runs BEFORE the die roll so a refusal never expends a die" — executeManeuver.js:42) + the corrupt-data refusal convention (corrupt-latch guard executeActionManeuvers.js:840-854: loud console.error + defect-naming popup + ZERO writes + NO logEntries; MN-012 comment executeManeuver.js:418-426: fabricate-ban guards console-only).

## 4. Valve verdict — why (a) and why NOT the edition-split

- Book + rows support honoring `modifierAbility`: TRUE (§1 + §2 — both editions' rows/texts carry their own true source).
- The executor has the machinery: TRUE — the row flows to both executors via `findManeuver`; the field rides the disk row; the resolution oracle is the app-wide standard.
- **No is2024 split:** the #1046 fleshToStone precedent split in CODE because the spell's DATA was book-true for both editions and could not carry the divergence (gated.md item 34(iii): "DATA book-true both editions — ZERO data edits" — the code hardcoded the 2024 face). Here the row schema carries the source per-edition (`["STR","DEX"]` 2024 / `["DEX"]` 5e) — Data Authority: JSON is canonical, code follows. A code split would re-introduce a ruleset branch the data already answers.

## 5. Fix + pins + mutant evidence

### 5a. `combatSuperiorityUtils.js` — the shared resolver (new, :160-183)

`resolveManeuverModifierAbility(maneuver, playerStats)` → `{ mod, label }` | `null`:
- Validate-first (B5-13): `modifierAbility` must be a non-empty array of strings, each normalizing (whitespace-stripped, uppercased) to one of the six ability codes (`MANEUVER_MODIFIER_ABILITY_CODES` — the row-vocabulary canon abilityLookup.js's ABILITY_MAP normalizes; cited in the comment). Invalid → `null` → the executor refuses loudly. **No silent max, no silent zero.**
- Resolve: each code via `getAbilityModifier`; BEST listed wins; `label` = the authored codes joined ("/") — `["STR","DEX"]` → "STR/DEX" (byte-identical to the retired hardcoded label), `["DEX"]` → "DEX".
- **F2 family note FIXED (comment-only):** the stale census at the #1229 push guard ("the 5e lane ships no maneuvers.json … so the branch is 2024-only") — now false post-#1258; replaced with the both-rulesets-ship-a-file truth (the guard's corrupt-only characterization HOLDS — both Pushing Attack rows author value: 15). Assertions untouched.
- **Same-family stale parenthetical FIXED (comment-only):** executeActionManeuvers.js:820 "(2014 Combat Superiority; no 2024 maneuver row on disk)" — false (the 2024 Parry row is on disk); replaced with the attack-only-trigger-identity truth. Not named by the dispatch; same F2 family, in a file this fix already edits; comment-only, zero behavior surface. RECORDED here for transparency.

### 5b. `executeActionManeuvers.js` — reaction lane

- `executeParryReaction`: validate-first at the TOP (before any store read, roll, spend, or stamp) — corrupt row → loud console.error + defect-naming popup ("authors no valid modifier ability. Nothing spent." — TRUE pre-spend) + ZERO writes + NO logEntries (corrupt-latch convention).
- `applyManeuverDamageReduction(playerStats, campaignName, dieValue, modifier)`: the retired `Math.max` + `|| 0` tails + hardcoded label GONE; the row-driven `modifier.mod`/`modifier.label` drive the reduction + description. HP read-modify-write (MN-013 server-fresh + NaN guard) UNTOUCHED.

### 5c. `executeManeuver.js` — modal lane

- **Pre-spend gate** `gateManeuverModifierAbility` (damage_reduction-only, mirroring gateRiposteAttack's effect-specific shape): corrupt row → loud console.error + popup + ZERO writes + NO logEntries — fires BEFORE the roll/spend (MN-015 die economy: a refusal never expends a die).
- **Gate-chain consolidation (complexity):** the new gate pushed `executeManeuver`'s cyclomatic complexity 15→16 (eslint max 15). The four pre-spend gates (size → allies → riposte attack → modifier ability — all one contract: "refuse before the roll") consolidated into ONE seam `gatePreSpendRefusal` (:664-693); gate logic + order byte-identical, each gate's rationale comments carried verbatim. Complexity now 13.
- `runDamageReduction`: retired hardcode GONE; re-resolves with the SAME pure predicate the gate validated ("the two can never disagree" — the gateRiposteAttack/findRiposteAttack idiom, fixpass#910 census item 1). HP logic + NaN guard UNTOUCHED.

### 5d. `public/data/maneuvers.json` — the 5e Parry row (AUTHORED, cold-disk)

Cold-disk probe FIRST: `curl --max-time 2` :80 → `000` (server down). Row inserted alphabetically (Menacing Attack → **Parry** → Precision Attack; #1258's 13 → 14 rows, alphabetical order held — node-verified):

```json
{
  "name": "Parry",
  "description": "When another creature damages you with a melee attack, you can use your reaction and expend one superiority die to reduce the damage by the number you roll on your superiority die + your Dexterity modifier.",
  "actionType": "reaction",
  "trigger": "melee_damage_taken",
  "effect": "damage_reduction",
  "dieExpression": "superiority_die",
  "modifierAbility": ["DEX"]
}
```

- Description = 2014 PHB VERBATIM (§1 mirror 1 ⇄ classes.json:6013 — identical).
- Key set/order mirrors the 2024 row (the shape template — #1258's authoring law).
- Trigger `melee_damage_taken` = the 2024 row's token — wired in BOTH the query layer (TRIGGER_MATCHERS, combatSuperiorityQueries.js:55) and the modal predicates (TRIGGER_PREDICATES, CombatSuperiorityModal.jsx:54); the 2014 text ("when another creature damages you with a melee attack") is the same trigger semantics.
- JSON-validity: `JSON.parse` clean, 14 rows, every row carries name/description/actionType/dieExpression (node-checked).
- The 5e Battle Master's selection modal now offers **14 of the book's 16** maneuvers (was 13). Evasive Footwork + Lunging Attack remain — they ride with gated.md item 7 (unchanged by this dispatch).

### 5e. Pins [strongest form]

**`executeActionManeuvers.parry.mn013.test.js`** (reaction lane):
- Fixture migrated (no-legacy law): the mocked Parry row now authors `modifierAbility: ['STR', 'DEX']` (the 2024 disk shape — the fixture pinned the field-less shape the fix retires).
- Accepted-parry pin UNCHANGED assertions (byte-identical output: 4 + DEX 4 = 8, "from STR/DEX modifier", 89 → 97) — the 2024 face is the sibling control.
- **Falsifier (the dispatch's demanded falsifier):** a `["DEX"]` row (2014 face) on a STR-5/DEX-1 character → "Damage reduced by 5 (4 + 1 from DEX modifier)" + NOT "STR/DEX" + HP 89 → 94. The retired hardcode paid STR +5 here.
- **2024 twin control:** `["STR","DEX"]` on the same STR-heavy character → "Damage reduced by 9 (4 + 5 from STR/DEX modifier)" + HP 89 → 98 (best-listed your-choice modeling preserved).
- **Corrupt-row refusals (it.each ×5):** no field / empty array / non-array string / non-ability code ("FOO") / non-string entry → popup + console.error + ZERO writes (no roll, no spend, no latch, no HP) + NO logEntries.

**`combatSuperiorityHandlerManeuver-modals.test.js`** (modal lane):
- Fixture migrated (same no-legacy law).
- The existing damage_reduction pin STRENGTHENED: now also asserts the "from STR/DEX modifier)" label survives (byte-identical control).
- **Falsifier + 2024 twin control:** same pair as the reaction lane, through `executeManeuver` (full-name abilities — the production PlayerStats shape; the file's fixture stats carry ABBREVIATED names which resolve to 0 through both the old `find('Strength')` and getAbilityModifier's normalization alike — recorded so the fixture quirk is not mistaken for behavior).
- **Corrupt-row pin:** PRE-SPEND refusal — popup + console.error + `rollExpression` never called + `setRuntimeValue` never called (the die is never expended) + no logEntries.

### 5f. Mutant verification [executed]

Resolver temporarily reverted to the retired hardcoded-max face (`['STR','DEX']` always, never-null) → the two test files ran: **8 failed / 37 passed** — BOTH lanes' falsifiers failed (paid the max, not the row's source), ALL six corrupt-row pins failed (no refusal), while the 2024 twin controls PASSED (max IS the 2024 behavior — the controls pin the face, not the defect) and every economy/gate test passed. Mutant reverted; both files re-run green (45/45). The pins are provably sensitive to the exact defect S227 names.

## 6. RAW vitest numbers [scoped runs at current bytes, 2026-12-23]

```
# Run 1 — the two affected files (minimal set first):
npx vitest run src/services/automation/handlers/class-fighter-rogue/executeActionManeuvers.parry.mn013.test.js \
               src/services/automation/handlers/class-fighter-rogue/combatSuperiorityHandlerManeuver-modals.test.js
 Test Files  2 passed (2)
      Tests  45 passed (45)
   Duration  708ms

# Run 2 — #1258's 45-file maneuvers-family control (the named tiers: Run 2 core + #1255
# Precision Attack lane pins + the Run-3 modal/executor tier + dataLoader + synthesis):
[45 files listed in §5e/#1258 records]
 Test Files  45 passed (45)
      Tests  633 passed (633)
   Duration  2.59s

# Run 3 — broader assurance: the ENTIRE class-fighter-rogue handler dir (incl. other
# sessions' in-flight lanes: openHandTechnique/spellThief) + modal/hook/step files:
 Test Files  59 passed (59)
      Tests  912 passed (912)
   Duration  3.17s

# Mutant run (§5f): 8 failed | 37 passed (45) — the pins catch the retired face.
```

**Controls: 633 = #1258's 623 + my 10 new pins exactly.** All eight #1255 lane-census pins green (missManeuver ×2, precision-attack modal, attackRollRiders, mn014 ×2, useLoggedDiceRollAttack, maneuvers). ESLint on all five edited files: **CLEAN** (zero warnings — the complexity ceiling drove the §5c consolidation). `node .opencode/plans/no-timers-guard.mjs`: **OK — 53 timer sites, all benign UI categories** (this fix adds zero timers). Full suite NOT run (scoped discipline).

## 7. Family notes [#1258 F5/F6 — folded per the dispatch]

- **F2 (stale comment, combatSuperiorityUtils.js:209):** FIXED here (comment-only, §5a) — the #1229 push guard's census claim now reflects both-rulesets-ship-a-file; the guard's corrupt-only characterization holds (both Pushing Attack rows author value: 15). Plus the same-family :820 parenthetical in executeActionManeuvers.js (recorded §5a).
- **F5 (2024 Sweeping Attack "8 ft" quirk): CENSUS + REPORT ONLY — NOT fixed** (the 2024 file is outside this dispatch's authoring fence; #1258 F5 already routed it to the 2024 file's owner lane). Census at current bytes: `2024/maneuvers.json:178` authors `"range": "8 ft"`; the BOOK says 5 feet in BOTH editions — 2024 PHB (anyflip.com 2024 PHB scan, Fighter section: "Choose another creature within 5 feet of the original target and within your reach") + the 2014 mirrors (rpg.stackexchange.com/questions/159052, dndroll.wikidot.com). The executor hardcodes 5 (`isWithinRange(targetName, secondaryTargetName, 5)`, combatSuperiorityUtils.js:520 — line shifted by this fix's resolver insertion) and NOTHING consumes the row's range field for secondary_damage (the attack-rider option mappers carry it, the sweeping executor never reads it) → the field is INERT; the quirk is a data-hygiene defect (Class B census material — book-contradicting authored value), zero behavior impact. The 5e row authors the book-true "5 ft" (#1258).
- **F6 (manifest):** unchanged — `docs/automations-manifest.json` MN-014 is ruleset-agnostic documentation; no update required by this fix (the 5e Parry row joins the same maneuver-type family as its 2024 sibling).

## 8. Follow-ons (charter-triaged at filing)

1. **2014 Evasive Footwork + Lunging Attack remain unauthored** (the #1258 F1 remainder) — NEW trigger/effect/executor machinery (AC-while-moving lane; reach-extension mechanic). Rides with **gated.md item 7** as dispatched — hard gate 4 (feature-sized code work, not derivable from an existing ruling). NOT this dispatch's lane; the 5e modal now offers 14/16.
2. **Modal-lane Parry has NO trigger gate** (observation, NOT fixed — behavior change beyond the adjudicated fix): the special-action "Use" flow offers Parry (a reaction) and `executeManeuver`'s damage_reduction step applies the reduction with NO qualifying-hit consultation (unlike the reaction lane's gateParryReaction). Pre-existing design (the lane's riposte twin gates attack-presence; Parry's trigger was never gated in this lane). Whether the modal Use flow should offer/apply reactions at all is a semantics question (hard gate 3/4) → owner short-list material, recorded here. Zero-spend corrupt-row refusal (§5c) is unaffected; the observation is about VALID rows using the ungated lane.
3. **`computeRallyExtraHp` silent-fallback (#1258 F3)** — unchanged, still stands (executeActionManeuvers.js Rally lane; Class A shape; not this dispatch's lane).

## Fence compliance

- **Edited (all within the fence):** `combatSuperiorityUtils.js` (resolver + F2 comment), `executeActionManeuvers.js` (reaction-lane fix + :820 comment), `executeManeuver.js` (modal-lane fix + gate consolidation), `public/data/maneuvers.json` (the 5e Parry row — authored under the valve verdict, cold-disk probed), `executeActionManeuvers.parry.mn013.test.js` + `combatSuperiorityHandlerManeuver-modals.test.js` (fixture migration + pins).
- **NOT touched:** `public/data/2024/maneuvers.json` (F5 report-only), `public/data/classes.json` (#1259's in-flight lane), `rules/core/maneuvers.js` (the passthrough already existed — zero need), dispatchers/queries/modal UI (census-only), `shared/abilityLookup.js` (the standard was REUSED, not extended), campaign data (zero writes — test-campaign rule never engaged), any other file.
- **In-flight lanes:** #1259 (classes.json Paladin/channel-divinity) + #1260 (handler/modal upcast) — disjoint, untouched. The working tree's other `M` files (openHandTechnique/spellThief/etc.) are other sessions' work — never read-modified; the Run-3 broader control proves my changes leave them green.
- **Cold-disk:** :80 probed (`curl --max-time 2` → `000`) BEFORE the data write.
- **Git:** read-only inspection only (status/diff/log).
- **No subagents launched** (leaf executor).
