# fixpass #1186 — S115: spell.js recharge tails → spellPreparationService entry.recharge gate

LEAF EXECUTOR record, 2026-12-23. Queue source: `.opencode/plans/test-maintain-bugs.md` S115
(the #1177 out-of-fence census byproduct — Class A census-first; serialization after #1176
CLEARED, #1179 took the data pair instead). Predecessor records read at current bytes:
`.opencode/plans/resolved/fixpass-1177-recharge-tail-census.md` (the structural proof + the
`damage.js:172` honest-absence control), `fixpass-1174-mch-zero-gates.md` +
`fixpass-1168-choosertails-family.md` (the guard idiom), `fixpass-1182` (the keep-with-
evidence valve).

## 0. Fences honored

TOUCHED (exactly): `src/services/combat/automation/automationInfoBuilder/spell.js` ·
`.../automationInfoBuilder/spell.test.js` ·
`src/services/rules/spells/spellPreparationService.isFreeCastAuthorized.test.js` · this plan
file. `spellPreparationService.js` itself needed NO edit (the gate's falsy-recharge bail IS
the honest semantic the fix completes — see §3). NOT touched: #1180's set (aura-of-purity
service + ConditionEffectBadges.jsx — IN FLIGHT), #1185's set (Dampen Elements handler/data
— IN FLIGHT), `public/data/**` (zero data edits — the census found NO Class B face),
`public/campaigns/**`, git (read-only: status/diff/log inspection only). The full suite NOT
run (orchestrator owns the checkpoint sweep).

## 1. Verify-first: the three tails at current bytes + the seam trace

The three named tails (content-grep located the file:
`src/services/combat/automation/automationInfoBuilder/spell.js` — NOT a rules/ file):

- **free_spell** (:18 @ census): `recharge: auto.recharge || 'long_rest'`
- **fey_reinforcements** (:44 @ census): `recharge: auto.recharge || 'long_rest'`
- **dragon_companion** (:80 @ census): `recharge: auto.recharge || 'long_rest'`

**The seam (#1177's structural proof, re-derived at current bytes):** the builder tails emit
COLLECTED info rows → `collectAutomationFromFeatures` (automationCollector.js:143) →
`routeAutomation` (automationRouter.js:360) → `playerStats.automation.{actions,
bonusActions,specialActions}` → `spellPreparationService.collectAutomationActions` (:855) →
THREE `entry.recharge` truthiness gate sites:

1. `rechargeEntryGrantsCast` (:103) — `if (entry.uses == null || !entry.recharge || entry.uses_expression) return false;` — the AUTHORIZATION branch (grants a slotless free cast while the feature counter has uses).
2. `sharedFreeCastCounterKey` (:205) — `isRechargePool = entry.uses != null && entry.recharge && !entry.uses_expression` — the spent-disclosure lane.
3. `adjustRechargeCounter` (:711) — same gate shape — the CONSUME branch (decrements `_Name_freeCastCount` on a free cast).

The builder ALSO fabricates `uses: usesMax` (always a number — `auto.uses || 1` or the
evaluated expression) and `uses_expression: auto.uses_expression || ''`. So for any collected
row WITHOUT uses_expression/perSpellTracking, the gate's pool forms iff `recharge` is truthy —
the fabricated `'long_rest'` is the operative fabrication (the `uses: 1` leg alone can never
form a pool). The handler press lanes are UNAFFECTED (pressed rows are the feature-derived
RAW rows — #1177 §2 name-collision structural proof; `handleWildCompanion`/`handleMantleOfMajesty`
/`FREE_CAST_ROUTES` all read RAW bytes; `reresolveAutomationUsesMax` (automationExpressions.js:410)
stamps usesMax/uses on uses_expression entries only — never touches recharge).

## 2. Census — every production row of the three types (read-only disk scan, 2026-12-23)

Scan of `public/data/**` + `public/data/2024/**`: 17 unique rows (free_spell ×15,
fey_reinforcements ×1, dragon_companion ×1) + the three rules.js code-synth lanes (Magic
Initiate :271-291, Fey Touched :304-323, Shadow Touched :342-357 — ALL declare
`recharge: 'long_rest'` explicitly; the tail never rides them).

**13 of 15 free_spell rows DECLARE recharge** (War God's Blessing 'short_or_long_rest',
Paladin's Smite, Faithful Steed, Favored Enemy ×2 rulesets, Misty Wanderer, Contact Patron,
Fey Touched, Shadow Touched, Magic Initiate 'Level 1 Spell', Detect Thoughts). **The tail
fires on exactly 4 rows — ALL free_spell:**

| Disk row | Type | Tail fires? | Bucket (router) | Gate reachability |
|---|---|---|---|---|
| Druid lv2 **Wild Companion** (Find Familiar, `resourceCost: 'wild_companion'`) | free_spell | YES | actions → check #8 | **LIVE — corrupt** |
| Bard lv6 **Mantle of Majesty** (Command, `freeCasts: 'at_will_while_active'`, concentration) | free_spell | YES | bonusActions → check #10 | **LIVE — corrupt** |
| Druid lv3 **Star Map** ([Guidance, Guiding Bolt], `uses_expression: 'WIS modifier_min_1'`) | free_spell | YES | actions → check #8 | **INERT** — the pooled branch (`uses_expression && usesMax`) decides; all three gate sites bail on uses_expression (:103 disjunct, :205 isRechargePool, :711) |
| Fighter lv18 **Telekinetic Master** (Telekinesis) | free_spell | YES | actions → check #8 | **INERT** — the CLA-356 `_telekineticMasterFreeCast` stamp authorizes at check #2 (:531) BEFORE any bucket scan; `decrementFreeCastResource` early-returns (:873) so the pool is never consulted or consumed |
| Ranger lv11 **Fey Reinforcements** (Summon Fey) | fey_reinforcements | **NO — DECLARES 'long_rest'** | specialActions → check #12 | n/a — tail unreachable; row also carries `uses_expression: '1'` → pooled branch (doubly inert) |
| Sorcerer lv18 **Dragon Companion** (Summon Dragon) | dragon_companion | **NO — DECLARES 'long_rest'** | actions → check #8 | n/a — tail unreachable |

**Book ground truth (disk descriptions + web-verified 2024 PHB text):**

- **Wild Companion (2024 Druid 2):** "you can **expend a spell slot or a use of Wild Shape**
  to cast the Find Familiar spell without Material components" — NOT a free cast; the cost is
  the slot/Wild-Shape use. Designed lane: WildCompanionModal pays → stamps the
  `_Wild_Companion_freeCast` array → the gate's shared-array probe (:156-158) authorizes.
  The row's counter-absence is **drift-throw-pinned** (spellPreparationService.wildCompanion
  .test.js:62-66: "NO counter bytes on the row, so the shared-array auth branch is the only
  live channel") and `_Wild_Companion_freeCastCount` is **never re-armed** at long rest
  (restRules-longRest.wildCompanion.test.js:142-143). The fabricated pool let a druid cast
  Find Familiar **free — no slot, no Wild Shape use, no modal** — a game value no authoring
  path produces. CORRUPT.
- **Mantle of Majesty (2024 Bard 6, College of Glamour — text web-verified):** "As a Bonus
  Action, you cast Command without expending a spell slot, and you take on an unearthly
  appearance for 1 minute or until your Concentration ends. During this time, you can cast
  Command as a Bonus Action without expending a spell slot" — activation + at-will-while-
  active; **no counter pool anywhere in the book**. Disk encodes the intent:
  `freeCasts: 'at_will_while_active'`. Designed lanes: the handler stamps the buff
  (activation is slotless BY CONSTRUCTION — `handleMantleOfMajesty` never consults the gate)
  + the buff-lane authorization (check #11) covers the at-will half. The fabricated pool let
  the bard cast Command **free from the sheet with NO mantle active** — extra-book. CORRUPT.
- **Star Map:** "Wisdom modifier times, minimum once" — the pooled lane; re-arm rides the
  hardcoded `_Star_Map_freeCastCount` long-rest reset (restRules-longRest.js:545), NOT
  entry.recharge. The recharge omission is structurally legitimate.
- **Telekinetic Master:** "Cast without spell slot" — UNLIMITED; a 'long_rest' recharge
  would be semantically WRONG for the feature. The omission is correct authorship.
- **Fey Reinforcements / Dragon Companion (both "regain on Long Rest" — disk descriptions
  verbatim):** 'long_rest' IS the rule-defined value; both rows DECLARE it.

## 3. Root cause + fix

**Root cause:** the free_spell builder tail fabricated `recharge: 'long_rest'` on counter-less
disk rows. The collected row's fabricated truthy `recharge` (+ the builder's always-numeric
`uses`) turned those rows into **phantom free-cast pools** at the entry.recharge gate — on
the two gate-live rows (Wild Companion, Mantle of Majesty) granting free casts the book never
grants and bypassing the designed payment/authorization lanes (modal array / buff lane). The
fabricated value had ZERO legitimate production consumers: every pool-declaring row DECLARES
recharge (13 disk rows + 3 rules.js synths), and the two other firing rows are gate-inert.

**Fix (builder-side, one face):** `spell.js` free_spell tail → `recharge: auto.recharge || ''`
— the honest-absence idiom (#1116 face [b] control, damage.js:172, cited in #1177 §3 as
"the shape every in-fence face above resolves to"). Declared values ride verbatim.
`spellPreparationService.js` needed NO edit: the gate's existing falsy-recharge bail IS the
honest semantic — with honest absence, counter-less rows form no pool, the designed lanes
(modal array / buff / pooled / stamp) carry everything, and the two inert rows are
byte-identical at the gate. The guard is why no console.error rides the emission: the census
proved the omission is LEGITIMATE authorship on half the firing rows (Star Map — the pooled
lane never reads the field; Telekinetic Master — an unlimited feature where 'long_rest' would
be wrong), so a loud per-row refusal would mislabel healthy rows; the corruption was the
tail's fabrication, now removed at the source (no corrupt ROW exists to refuse — both corrupt
riders are complete for their own lanes; no Class B data fix is owed).

**Faces 2/3 (fey_reinforcements, dragon_companion): KEPT with census comments** — see the
verdict table. The fence was NOT widened: #1177's structural proof held (every other
collected-row tail remains inert; contact_patron :86 is out of scope per #1177's own triage
—"Not a free-cast entry type; no field reader found").

## 4. PER-FACE VERDICT TABLE

| # | Face (file:line @ census) | Tail fires on prod data? | Reachable game value? | Book/authoring ground truth | VERDICT | Disposition |
|---|---|---|---|---|---|---|
| 1 | `free_spell` (spell.js:18) | YES — 4 disk rows | YES on 2 rows (WC actions/#8; majesty bonusActions/#10); INERT on 2 (Star Map pooled; TK Master stamp #2) | WC: pay slot/Wild Shape (counter-absence drift-throw-pinned). Majesty: activation + at-will-while-active, `freeCasts: 'at_will_while_active'`, no pool. Star Map/TK Master: omissions legitimate. 13 disk rows + 3 synths DECLARE recharge — zero consumers of the fabricated value | **CORRUPT-ONLY** (fabricated pool reachable on 2 rows, both book-contradicting; no load-bearing consumer) | **GUARDED** — `recharge: auto.recharge \|\| ''` (honest absence; damage.js:172 idiom) + census comment |
| 2 | `fey_reinforcements` (spell.js:44) | NO — sole row (Ranger lv11) DECLARES 'long_rest' | NO — unreachable (doubly: declared + uses_expression pooled branch blocks :103) | "regain on Long Rest" — 'long_rest' is the rule-defined value for the type | **LOAD-BEARING (rules-defined default)** | **KEEP-WITH-EVIDENCE — REPORTED** (comment in code; not forced) |
| 3 | `dragon_companion` (spell.js:80) | NO — sole row (Sorcerer lv18) DECLARES 'long_rest' | NO — unreachable | "regain on Long Rest" — same rule-defined value | **LOAD-BEARING (rules-defined default)** | **KEEP-WITH-EVIDENCE — REPORTED** (comment in code; not forced) |

The per-face asymmetry is census-proven, not arbitrary: face 1's fabrication is REACHABLE on
production data and corrupt where reachable; faces 2/3's tails never fire on production data
and their value is the book's own for the type. Guarding faces 2/3 would be speculative
hygiene with zero production fix (custom/player-authored rows only) → follow-on §7.1, not
forced (the dispatch's "load-bearing/pinned → report, do not force" valve + verify-first
"don't invent work").

## 5. Pins flipped/added (strongest form; ZERO deleted-to-pass)

**FLIPPED (1):** `spell.test.js` BARE.free_spell `recharge: 'long_rest'` → `recharge: ''`
(exact-value flip — the BARE envelope IS the counter-less-row census shape; the fey/dragon
BARE pins at :97/:121 STAY 'long_rest' — their tails are kept; contact_patron :109 stays —
out of scope).

**ADDED (2 regression pins):**

1. `spell.test.js` — "Class A #1186: counter-less disk rows emit honest absence" — the EXACT
   full emitted envelope of the Wild Companion production shape (recharge '' — every byte
   toEqual) + the Mantle of Majesty shape (recharge '') + the declared passthrough control
   ("Paladin's Smite" uses:1 recharge:'long_rest' rides verbatim).
2. `spellPreparationService.isFreeCastAuthorized.test.js` (the oracle sibling — gate
   DECISIONS) — "recharge-channel honesty": the post-#1186 builder shape
   (`uses: 1, uses_expression: '', usesMax: 1, recharge: ''`) in the actions lane authorizes
   **NOTHING** through the counter channel (default deny — the phantom pool is dead at the
   seam); the SAME entry with a DECLARED `recharge: 'long_rest'` **grants** (declared pools
   ride); zero writes, zero logs. The pair pins the fix exactly: the ONLY differing byte is
   recharge, and only the declared byte grants.

**KEPT UNTOUCHED (verified not-fabrication-blessing):** the fey/dragon BARE pins (tails
kept); `spellPreparationService.wildCompanion.test.js` — its fixture uses the RAW disk bytes
and its pins remain behaviorally authoritative post-fix: the builder shape differs from the
raw fixture only in fields the gate never reads for this row (the :103 bail fires on
`!entry.recharge` BEFORE the uses leg; the consume ledger is identical — `adjustRechargeCounter`
bails on falsy recharge, so the exact-of-1 write-set pin holds); all declared-recharge
fixtures (rules.getPlayerStats synths, cla130/cla138/shadowTouched/spentFreeCastDisclosure
lanes) ride verbatim through the guard.

## 6. RAW vitest numbers (scoped ONLY — orchestrator owns the checkpoint sweep)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 (incremental) | the two edited test files (spell.test.js + the oracle sibling) | 2 | 20 | 0 |
| 2 | `src/services/rules/spells/` + `src/services/combat/automation/` (the full gate family + builder family + collector/reresolve lanes) | 165 | 1953 | 0 |
| 3 (controls) | spellCastHandler.majesty/.wildCompanion/.popup/.resourceCost · rules.getPlayerStats · restRules-longRest(.wildCompanion) · index.mistyWanderer | 8 | 104 | 0 |
| 4 (consumer controls) | SpellDetailPopup.sharedFreeCastDisclosure/.spentFreeCastDisclosure · useSpellMetamagicGates.wildCompanionMaterials · WildCompanionModal.double-press | 4 | 24 | 0 |
| | **TOTAL (runs 2+3+4 — landing state)** | **177** | **2081** | **0** |

- Run 2 verbatim: `Test Files 165 passed (165) · Tests 1953 passed (1953)` (7.72s).
- Run 3 verbatim: `Test Files 8 passed (8) · Tests 104 passed (104)`.
- Run 4 verbatim: `Test Files 4 passed (4) · Tests 24 passed (24)`.
- Test-count deltas: spell.test.js 5 → 6 (+1); the oracle sibling 13 → 14 (+1).
- **Lint:** `npx eslint <3 touched files> --max-warnings 0` → **CLEAN, exit 0, zero
  warnings, zero errors.**
- No timers, no campaign data, no server routes touched — code-only lane; test-campaign
  untouched (no campaign I/O in any edited file).

## 7. Follow-ons (report, don't touch)

1. **[OWNER DISCRETION — custom-row hygiene] faces 2/3 (+ contact_patron :86) keep the
   `|| 'long_rest'` tail.** The census proved the tails unreachable on production data with
   rule-defined values — but a PLAYER-AUTHORED/custom row of those types without a declared
   recharge would still mint a phantom pool (the same class face 1's guard killed for disk
   rows). Family-wide honest absence is a behavior change for hypothetical rows (charter hard
   gate 4-adjacent), NOT auto-dispatchable — recorded so the census evidence survives
   (#1182 follow-on #1 pattern). If the owner rules it, the proven shape (face 1's guard)
   applies verbatim to the three kept tails.
2. **[Observation — no dispatch] spellPreparationService.wildCompanion.test.js:124 header
   comment** ("Entry as the live builder assembles it: feature name + automation verbatim")
   is provably imprecise about the builder's shape (the builder adds uses/usesMax/
   recharge:''/action/duration/… — not verbatim). The file's PINS remain behaviorally
   authoritative (§5) — the difference is gate-invisible for this row — so no edit was made
   (fence-minimal; the pins don't flip). A future pass touching that file may reword the
   comment.
3. **[Informational — no dispatch] Mantle of Majesty activation semantics:** the book's free
   Command activation is modeled slotless-BY-CONSTRUCTION (the handler stamps the buff; no
   gate query — spellCastHandler.js:86-130). The guard removes the phantom once-per-lifetime
   sheet-Command pool (extra-book: a free Command with NO mantle). The at-will-while-active
   half rides the buff lane (check #11) untouched. No behavior gap introduced by the guard.
4. **[Informational — no dispatch] Star Map / Telekinetic Master are gate-inert riders:**
   the guard changes nothing for them (byte-identical verdicts). Star Map re-arms via the
   hardcoded `_Star_Map_freeCastCount` long-rest reset (restRules-longRest.js:545); TK Master
   authorizes via the CLA-356 stamp lane (check #2) and skips the decrement phase entirely.
5. **[Out of scope — cited] contact_patron (spell.js:86)** keeps its `|| 'long_rest'` tail
   per #1177's own triage ("Not a free-cast entry type; no field reader found") — not one of
   the three named faces; the fence was not widened.

## 8. Bottom line

**S115 LANDED: the census consumed all three named tails at current bytes.** Face 1
(free_spell) was the ONE genuinely game-value-reachable member of the out-of-fence sibling
family exactly as #1177 proved — the fabricated `recharge: 'long_rest'` minted phantom
free-cast pools on two gate-live disk rows (Wild Companion: a free Find Familiar the book
says costs a slot/Wild Shape use; Mantle of Majesty: a free Command with no mantle the book
never grants) — and is now **GUARDED** to honest absence (`|| ''`, the damage.js:172 control
idiom), with the gate's existing falsy-recharge bail completing the fix (no
spellPreparationService edit needed). Faces 2/3 (fey_reinforcements, dragon_companion) are
**KEEP-WITH-EVIDENCE REPORTS** — their tails never fire on production data (both sole rows
DECLARE the book's 'long_rest'), so there is no reachable fabrication to guard. Pins: 1
flipped (exact value), 2 added (builder envelope + seam-level gate pair), zero deleted.
RAW: 177 files / 2081 tests / 0 failed (scoped) · lint clean · in-flight lanes (#1180/#1185)
untouched · campaign data untouched · git read-only.
