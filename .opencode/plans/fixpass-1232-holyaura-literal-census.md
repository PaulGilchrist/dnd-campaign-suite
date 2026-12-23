# fixpass #1232 — S202 holyAura spellLevel: 8 literal census (census-first, data-authority fidelity)

**Date:** 2026-12-23 · **Queue line:** S202 (.opencode/plans/test-maintain-bugs.md) — [#1218 adjacent observation (follow-on 2)]
**Method:** verify-first content-grep at current bytes → consumer census → upcast-divergence analysis → book anchor → verdict → convert-branch fix mirroring the #1218 faerieFire retirement (Class C fidelity) → mutant discrimination proved. Leaf executor — no subagents. Git read-only.

**VERDICT: CONVERT → FIXED.** The `spellLevel: 8` literal at spellGates.js:433 (gateHolyAura) is a lane-authored extras override that BYPASSES #1110's "row is the sole author" law (it does NOT bypass #1214's slot-level producer — the holyAura cast lane produces no lastAttack row, and the confirm lane's slot-used face is resolved by the CLA-086 stampPaidSlotLevel seam reading the row's `upcastLevel`). The literal is byte-identical to makePending's validated base stamp on EVERY healthy face (base + upcast — the row is lv8 both rulesets; upcast rides the separate `upcastLevel` field), and launders ANY corrupt non-nullish row (lv≠8) to 8 — the slot-level fabrication class (the retired faerieFire twin, 10 lines below in the same registry). Retired; the validated base stamp is the sole author. 1 mutant-discriminating pin added; all controls green.

---

## 1. Census

### 1.1 The literal (verify-first at current bytes)

`src/hooks/combat/spellGates.js:433` (pre-edit) — `gateHolyAura` passed `spellLevel: 8` in the makePending extras:

```js
cfSetPending('holyAura', makePending('holyAura', spell, {
  spellLevel: 8,   // ← the literal — overrides makePending's validated base stamp
  range,
  creatureTargets,
}));
```

`makePending` (spellGateHelpers.js:100-122) validates `spell.level == null` → loud console.error + THROW (the landed #1080 guard), then stamps the base `spellLevel: spell.level` BEFORE the `...extra` spread — so the extras literal OVERRODE the validated base stamp. The literal is the ONLY production `spellLevel: <numeric>` stamp in the combat hook tree (content-grep `spellLevel: \d` — every other hit is a test fixture). Sibling literal census: NONE (the faerieFire `spell.level || 1` twin was retired by #1218 face #27 — its retirement comment is the shape this pass mirrors).

Provenance: pre-split gate code (the `git log -S` pickaxe lands on the f0239d9c0 useSpellMetamagicGates split refactor; the literal predates the split — recorded without overclaiming).

### 1.2 Consumer census — every reader of the stamped `pending.spellLevel` (holyAura lane)

The pending flows: gateHolyAura → cfSetPending → useConfirmableFlow createConfirmHandler/createSkipHandler (generic confirm/skip lane) + the useSimpleSpellHandlers.js:445 spec runner + the CreatureTargetPopups.jsx:129 picker.

| # | Consumer | Face read | Healthy base cast (lv8 row) | Healthy upcast (upcastLevel set) | Corrupt row (lv≠8, non-nullish) |
|---|---|---|---|---|---|
| 1 | `refuseCorruptConfirmPending` belt (useConfirmableFlow:156) | `pending.spellLevel == null` | passes | passes | passes — the literal MASKS the corrupt row from the belt's intent |
| 2 | `paidSpellLevel` → confirm cast row `spellLevel` (:314, LOG/chronicle) | `metaCtx?.slotLevel \|\| pending.spellLevel` | 8 (== row — byte-identical) | **9 wins** (CLA-086 stampPaidSlotLevel stamps metaCtx.slotLevel from the row's `upcastLevel` — :20-26) | 8 fabricated over the row's truth |
| 3 | `fireConfirmLaneRider` metaCtx.slotLevel (:109) | same `paidSpellLevel` | 8 | 9 wins | 8 fabricated |
| 4 | `gateLevel` fallback chain (:272 `spell.level ?? pending.spellLevel ?? 0`) | row FIRST | — | — | UNREACHABLE (makePending throws on nullish before any pending exists) |
| 5 | `prepareSpellCast` payment (:274, SLOT LEDGER) | the ROW (`pending.spell` + `upcastLevel`) | pays lv8 | pays upcastLevel | row-driven (lv0 → cantrip branch, no payment) |
| 6 | Skip cast row `spellLevel` (:371, LOG — paid leg, rig-reachable) | `pending.spellLevel` | 8 | 8 (row `level` field stays 8 — identical with OR without the literal; pre-existing skip-row shape, control file) | 8 fabricated |
| 7 | Skip refund `rollbackSpellSlot` (:380, SLOT LEDGER — paid leg) | `spell.upcastLevel \|\| pending.spellLevel` | 8 (== row) | **upcastLevel wins (9)** | **8 fabricated — credits spell_slots_level_8 for an lv5 row that paid lv5** |
| 8 | `refuseCorruptSkipPending` belt (:183) | `pending.spellLevel == null` | passes | passes | passes (masking as #1) |
| 9 | Spec runner bodyOf (useSimpleSpellHandlers:445) | NONE — reads `p.spell.duration` / `p.castingTime` only | n/a | n/a | n/a |
| 10 | `applyHolyAura` handler (holyAuraHandler.js:77) | NONE — stamps buff/te/expiry/concentration/spell_effect rows, no level face | n/a | n/a | n/a |
| 11 | Picker UI (CreatureTargetPopups.jsx:129) | NONE — `guard: h.pendingHolyAura` existence only | n/a | n/a | n/a |
| 12 | `holyAuraService.triggerHolyAura` (the SEPARATE automation-trigger lane) | reads `metaCtx?.slotLevel \|\| spell.level` — the row/context read; does NOT consume the pending's spellLevel | n/a | n/a | n/a |

**Game-value reach of the literal:** (a) the confirm cast row + rider slotLevel (LOG face — base cast: 8 == row); (b) the paid-skip refund (SLOT LEDGER face — base cast: lv8 == row; corrupt lv5 row: fabricated lv8 credit); (c) the belt guards (masking). Payment is ROW-driven (never reads the pending's spellLevel). The Counterspell resolver (#1209/#1211/#1214 lane) is NOT a consumer — holyAura casts stamp no lastAttack row (no attack roll, no save; applyHolyAura writes buff/te/expiry/concentration/spell_effect only).

### 1.3 Upcast-divergence analysis (the queue's #1214 question)

**Does the literal bypass #1214's slot-level producer?** NO.
- The holyAura cast lane produces NO lastAttack row — the #1214 producer family (save/AOE/weapon-attack lanes) is untouched by this gate.
- The confirm lane's slot-used face is the CLA-086 `stampPaidSlotLevel` seam (useConfirmableFlow:20-26), which stamps `metaCtx.slotLevel` from the ROW's `upcastLevel` — every downstream consumer (cast row #2, rider #3) resolves at the SLOT USED when an upcast exists. The literal never becomes the resolved face of an upcast cast.
- The skip refund (#7) reads `spell.upcastLevel || pending.spellLevel` — the slot used wins.

**When would the literal diverge from the slot-used doctrine?** Only if a game-value consumer read `pending.spellLevel` WITHOUT consulting the row's upcast face first. Census: NONE does (#4/#5/#7 all read the row first; #2/#3 resolve via the CLA-086 seam). **The divergence is unreachable on every face.**

**Is a 9th-slot holyAura even producible?** The UI upcast door is ladder-driven: `computeIsUpcastable` (SpellDetailPopup.jsx:130-138) arms the selector only for damage/heal/`upcast_at_slot_level`/summon-HP ladders — Holy Aura authors NONE in either ruleset (disk-verified: no `upcast_at_slot_level`, no damage, no `heal_at_slot_level`, not a summon) → `isUpcastable` false → `handleCast` stamps `isUpcast: false, upcastLevel: undefined` (:591-592). Production rows NEVER carry `upcastLevel` for Holy Aura. (Corroborating precedent: #1228's Regenerate census — "upcast rides upcastLevel, a separate field; the modal lane never writes the cast slot into spell.level".) Even IF a 9th-slot cast existed: the base stamp would ALSO be `spell.level` = 8 (upcast rides the separate field), and every game-value consumer reads `upcastLevel` first — the literal stays byte-identical to the base stamp.

### 1.4 The corrupt-row divergence (the only face where the literal ≠ the row's truth)

- **lv0 row:** payment takes the cantrip branch (no slot, no `slotConsumed` stamp → no refund); the cast row would stamp the fabricated 8 (chronicle face). Base stamp: honest 0.
- **lv5 row:** payment pays lv5 (row-driven); the rig-reachable paid-skip refund would credit `spell_slots_level_8` (SLOT-LEDGER fabrication — the literal launders a lv5 payment into an lv8 refund). Base stamp: honest 5.
- **nullish row:** makePending's validate-first throw refuses loudly (unchanged — the literal never reached this face; the extras spread runs AFTER the throw).

The corrupt-row laundering is the exact class #1218 face #27 retired for faerieFire ("the only reachable fire launders a corrupt level-0/NaN row to a fabricated 1" → RETIRE the override).

## 2. Book anchor

**Holy Aura is a level-8 spell in BOTH editions** (disk-verified at current bytes):
- `public/data/spells.json` (5e): level 8, casting_time '1 action', range 'Self', duration 'Up to 1 minute', NO `upcast_at_slot_level`, NO "At Higher Levels" clause in the description.
- `public/data/2024/spells.json` (2024): level 8, casting_time 'Action', range 'Self', duration 'Concentration, up to 1 minute', NO `upcast_at_slot_level`, NO "At Higher Levels" clause.

**SRD 5.1 upcast leg** (#1214's adjudicated cite): "The spell's level is the slot it's cast with" — that doctrine governs the COUNTERSPELL RESOLUTION face (lastAttack rows / `overchannelSpellLevel`), which this gate does not produce. Holy Aura has no upcast clause — the spell's EFFECT does not scale on a higher slot (the app's ladder-driven selector correctly offers no upcast for it). The literal `8` hardcodes the book level into the CODE — a Data-Authority violation shape: if the JSON row ever changed, the code literal could never follow (JSON is the canonical authority; code follows the data, never the reverse).

## 3. Verdict — CONVERT (Class C fidelity)

The literal BYPASSES #1110 ("the row is the sole author — no lane may author ANY face; a book-true default is still a fabrication") — it is a lane-authored duplicate of the row's level. It does NOT bypass #1214 (no lastAttack production; the slot-used face is the CLA-086 seam). The keep-with-evidence branch requires the census to prove the literal CONTRACTUAL (load-bearing) — the census proves the OPPOSITE: no consumer requires 8; the validated base stamp provides byte-identical values on every healthy face (base + upcast); the literal's sole effect is laundering corrupt rows to 8.

**Class C fidelity:** #1218 face #27 adjudicated the IDENTICAL instance (the faerieFire `spell.level || 1` extras override, same registry, 10 lines below, same byte-identical-on-healthy-rows property) as PROVEN FABRICATION → RETIRE, no guard (a `=== 8`/`=== 1` check would hardcode the book level into the gate — the data-authority violation the faerieFire verdict explicitly rejected). The holyAura literal is the same class with the same shape — the proven fix applies verbatim. Keeping it on "byte-identical on healthy rows" alone would be a double standard within the same registry (the faerieFire override was byte-identical too, and was retired).

**No guard added** — makePending's validate-first throw (spellGateHelpers.js:111-114) is the already-landed loud refusal for the nullish face; the corrupt non-nullish face now honestly stamps the row's truth (the row is the author).

## 4. Fix (shipped)

**`src/hooks/combat/spellGates.js` — gateHolyAura:** the `spellLevel: 8,` extras line DELETED; retirement comment in place (the faerieFire #1218 idiom — names the fabrication class, the zero-healthy-function proof, the upcast-leg evidence, and the #1110 law). The #1092/#1110 range face and every other gate in the file byte-untouched (diff audited — the only spellGates hunk attributable to this pass is gateHolyAura; the faerieFire/mageArmor/PfE hunks in the working-tree diff are other passes' pre-existing uncommitted work).

**Behavior proof (healthy lane byte-identical):** every healthy holyAura row is lv8 both rulesets → the base stamp `spellLevel: spell.level` = 8 = the retired literal on every reachable face (base cast; upcast — which the UI never produces for a no-ladder spell, and which the base stamp would match anyway since upcast rides the separate `upcastLevel` field). Every consumer resolves identically (census §1.2 rows #1-#12).

## 5. Pins flipped / added

- **Flipped: NONE.** Census found no test pinning the laundering: the gate.test.js registry-breadth row arms a lv8 row and asserts `pending.spellLevel === 8` (green under BOTH shapes — the literal and the base stamp agree on the healthy face); confirm-payloads.test.js:212 arms a lv8 row and pins dispatch + popup only; the host-audit probe arms a level-1 row but asserts the pending KEY only; CharSpells.Popups.targetSelection.test.jsx:370 pins renderer wiring only. Nothing deleted.
- **Added: 1** — `useSpellMetamagicFlow.gate.test.js`, new describe "gate row-authorship (S202/#1232)": a corrupt lv5 Holy Aura row arms a pending whose `spellLevel` is the ROW's 5, not a lane-authored 8 (#1110 — the row is the sole author). The corrupt-face complement to the breadth row's healthy-lv8 pin. **Mutant discrimination PROVED:** re-adding the literal reddens exactly this pin (1 failed | 20 passed — the breadth row stays green under the mutant because its fixture is lv8); restored byte-identical, 21/21 green.

## 6. RAW vitest numbers

```
Wave 1 (edited file + directly-affected lanes):
  npx vitest run useSpellMetamagicFlow.gate.test.js
                 useSpellMetamagicFlow/confirm-payloads.test.js
                 spellGates.host-audit.test.js
                 useSpellMetamagicFlow.cla086-upcast-slot.test.js
  → Test Files 4 passed (4) · Tests 63 passed (63) · Duration 877ms

Wave 2 (holyAura lanes + skip-refund family + #1218 controls + spec sweep):
  npx vitest run holyAuraHandler.test.js holyAuraService.test.js
                 holyAuraDamageService.test.js
                 useConfirmableFlow.skip-paid-gate.test.js
                 useSpellMetamagicFlow.spellConfirm.test.js
                 useSimpleSpellHandlers.confirm-targets-sweep.test.js
  → Test Files 6 passed (6) · Tests 129 passed (129) · Duration 825ms

Wave 3 (named controls — #1214 stamping pins + #1221 heal-ladder family):
  npx vitest run handleNpcSaveDamage.test.js
                 useLoggedDiceRollDamage.aoe-overlay.test.js
                 massHealHandler.test.js massCureWoundsHandler.test.js
                 auraOfVitalityHandler.test.js massHealingWordHandler.test.js
                 prayerOfHealingHandler.test.js
                 massHealingWordHandler.confirm.test.js
                 massHealUtils.sign-stamp.test.js
  → Test Files 9 passed (9) · Tests 147 passed (147) · Duration 817ms
  (#1228 — the Regenerate upcast census — CLOSED CLOSE-AS-RECORD, zero edits;
   no pins to control; its census corroborates the upcast-rides-upcastLevel analysis)

Mutant run (literal re-added — temporary, restored byte-identical):
  useSpellMetamagicFlow.gate.test.js → 1 failed | 20 passed (the new pin RED)
Post-restore re-verify: useSpellMetamagicFlow.gate.test.js → 1 passed (1) · 21 passed (21) · 696ms

npx eslint src/hooks/combat/spellGates.js \
           src/hooks/combat/useSpellMetamagicFlow.gate.test.js --max-warnings 0
  → LINT_CLEAN (exit 0)

node .opencode/plans/no-timers-guard.mjs
  → OK — 53 timer sites, all benign UI categories (zero timers added)
```

Scoped per discipline — full suite NOT run. `public/data` read-only census (Holy Aura lv8 both rulesets, no upcast clause). No campaign data touched (code-only lane; test-campaign not needed). Git strictly read-only. In-flight lanes untouched per fence: #1229 (telekineticShoveHandler/automationInfoBuilder/combatSuperiorityUtils/conditionEffects) · #1231 (public/data/2024/spells.json + AoV lane). The working-tree diff carries other passes' pre-existing uncommitted hunks (spellGates faerieFire/mageArmor/PfE; gate.test damage-type payloads; etc.) — verified NOT this pass's work via diff-hunk audit.

## 7. Follow-ons (report — DON'T touch)

1. **[Comment drift, control file — out of fence]** `useConfirmableFlow.js:170` cites "the holyAura/faerieFire extras stamp numbers (spellGates.js:433/:449)" as census evidence that every arm site stamps a numeric spellLevel. The :449 faerieFire cite was already stale at #1218 (retired there); the :433 holyAura cite is stale as of this pass (retired here). The CLAIM survives via the first clause (makePending validates + stamps the base) — only the parenthetical is stale. Comment-cleanup candidate in the control file; not this fence.
2. **[Observation — control-file shape, pre-existing, unaffected by this fix]** The skip-lane cast row (useConfirmableFlow:371) stamps `pending.spellLevel` while the refund (:380) reads `spell.upcastLevel || pending.spellLevel` — on a rig-reachable PAID UPSKIP the row and refund would diverge (row 8 / refund 9). This divergence is IDENTICAL with or without the holyAura literal (the base stamp is also 8 — the row `level` field stays 8 on upcast), so it is NOT a literal consequence; it is the skip row's own shape in the control file. A `paidSpellLevel` read on the skip row would close it — control-file call, out of fence, no producer of a paid upcast skip exists in production (confirm clears the pending before a skip can fire).
3. **[Class C completeness — sibling literal sweep NEGATIVE]** Content-grep `spellLevel: \d` across the combat hook tree: the holyAura literal was the ONLY production numeric-literal stamp; every other hit is a test fixture. No further siblings to retire. The faerieFire `|| 1` override (#1218) + this literal (S202) were the last two lane-authored level faces in the gate extras — the gate lane is now fully row-authored for the spellLevel face.
4. **[Informational — host-audit probe]** The host-audit `probeSpell` stamps `level: 1` on EVERY gate row (the generic permissive fixture) — under the retired literal, the holyAura probe pending launders 1 → 8 (the probe asserts the pending KEY only, so it was green either way). Post-fix the probe pending honestly carries the probe row's 1. No pin change owed (the probe's contract is key-enumeration, not level).

## Files touched (fence audit)

- `src/hooks/combat/spellGates.js` — gateHolyAura ONLY: the `spellLevel: 8,` extras line deleted + the retirement comment (the faerieFire #1218 idiom). The file's other content byte-untouched (diff-hunk audited — the faerieFire/mageArmor/PfE hunks in the working-tree diff are other passes' pre-existing work).
- `src/hooks/combat/useSpellMetamagicFlow.gate.test.js` — +1 describe (1 pin), the corrupt-face complement to the breadth row. No existing pin modified or deleted (the :406 damage-type hunk in the working-tree diff is another pass's pre-existing work).
- No other file edited. `.opencode/plans/test-maintain-bugs.md` queue-line update is the orchestrator's lane, not touched here.