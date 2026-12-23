# fixpass #1228 — S205: Regenerate upcast-path census (#1223 follow-on 1 + #1219 interaction)

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md` S205 · **Executor:** LEAF (no subagents; git read-only; scoped tests only; campaign data untouched; code-only lane — `public/data` read-only census; in-flight lanes #1226/#1227 untouched)
**Deliverable:** census-first. Verdict: **CLOSE-AS-RECORD — no regression, no fix, zero bytes edited.** All faces resolve a legal upcast correctly (or structurally cannot see one).

Read-first sources (verify-first at current bytes): `.opencode/plans/fixpass-1219-regenerate-ladder-refusal.md` · `.opencode/plans/fixpass-1223-heal-ladder-phase2.md` · `helpers-regenerate.test.js:256` pin.

---

## 1. End-to-end path trace — slot 7/8/9 × face

### The disk rows (read-only census, current bytes — both editions identical)
`public/data/spells.json` + `public/data/2024/spells.json`, `index: 'regenerate'`: `level: 7`, `heal_at_slot_level: {'7': '4d8 + 15'}` (**single-tier**), NO `upcast_at_slot_level`, NO `higher_level` clause, NO damage, NO dc, `automation.type: 'healing_start_of_turn'`. Programmatically asserted by `helpers-regenerate.test.js:204-206` (DISK FIDELITY #1365).

### What slot value does a lane actually see? (the census's core question)
- **The cast slot rides DIFFERENT fields per lane.** The only production producers that stamp a chosen slot onto a cast row are `useActionSpellMetamagic.js:208/261/330` (`spellLevel = attack.spellLevel || spell.level`, stamped as `level` via `{ ...spell, level: spellLevel }` at :218/:291/:348 — the DISK lane) and the upcast-popup commit `SpellDetailPopup.jsx:591-602` (`{ ...spell, isUpcast, upcastLevel }` — `spell.level` stays the PRINTED level; the chosen slot rides `upcastLevel`, a SEPARATE field).
- **No production producer can stamp 8/9 for Regenerate:**
  - `attack.spellLevel` has NO production producer for known spells — the hit-chip row `resolveActionSpellRow` (`CharActions.jsx:56-69`) spreads the spellbook row (`level`, never `spellLevel`; the :312-314 comment in useActionSpellMetamagic records exactly this). So `spellLevel = 7` on every production disk cast.
  - The upcast SELECTOR is gated on MULTI-KEY ladders: `computeIsUpcastable` (`SpellDetailPopup.jsx:130-139`) and `isUpcastable` (`useSpellUpcastFlow.js:55-64`) both require `Object.keys(ladder).length > 1`. Regenerate's ladder is single-key → `isUpcastable` FALSE → no "Cast at Level" selector renders, `handleCast` sends `isUpcast: false, upcastLevel: undefined`, and `buildUpcastLevels` returns exactly ONE row (level 7 — `useSpellUpcastFlow.js:83-92`).
  - The only producers that stamp `level: upcastLevel` are `useSpellUpcastFlow.handleUpcastConfirm:125` — its modal is wired (`CharSpells.jsx:205` → `SpellTargetPopups.jsx:55-60`) but renders ONLY off `pendingUpcast`, whose SOLE arming point is `gateUpcast:106-110` — which (a) early-returns false for non-upcastable spells and (b) has **zero production callers** (grep at current bytes: definition + export only; tests are the sole callers) → `pendingUpcast` is always null in production → the stamper never fires — and the cantrip auto-level paths (`SpellDetailPopup.jsx:593`, `useSpellMetamagicGates.js:414`), unreachable for a level-7 spell.
- **The modal lane never writes the cast slot into `spell.level` at all:** `gateRegenerate` (`spellGates.js:1042-1052`) receives the raw row from the sole production `tryGateSpell` caller (`useSpellMetamagicGates.js:496` gateMetamagic) → `makePending` (`spellGateHelpers.js:100-122`, stamps `spellLevel: spell.level` — the ROW level, no mutation) → `runRegenerate` (`useSimpleSpellHandlers.js:232-244`, forwards `spell: pending.spell` raw — note `runHeal:209` passes `level: pending.spellLevel` but `runRegenerate` passes NO level) → `confirmRegenerate` (`regenerateService.js:26-34`) → `applyRegenerateEffect` reads `action.spell.level` = **7**.

### Face 1 — `regenerateHandler.js` `resolveInitialHealExpression` (modal lane, #1219's exact-key + three refusal legs)
- **What it reads:** `spell.level` ONLY (`:65 const slotLevel = spell.level`). It never reads `metaCtx.slotLevel`, `upcastLevel`, or any cast-slot field. The lane's "slot" IS the row level.
- **Slot 7:** exact-key hit `healAtSlotLevel[7]` = `'4d8 + 15'` → heal/stamp/log. ✓
- **Slots 8/9:** STRUCTURALLY INVISIBLE to this face — no producer in the modal-lane carrier chain can put 8/9 into `spell.level` (see above; an upcast carrier `{...spell, isUpcast, upcastLevel: 8}` would still carry `level: 7` → exact-key hit). The three refusal legs fire ONLY on corrupt rows: no ladder / `level == null` / ladder missing the ROW'S OWN level key (the #1219 pins: `{'5': ...}` at level 7 — a row whose ladder lacks its own level is corrupt; both editions author `'7'`).
- **Verdict: CANNOT see a legal upcast → CANNOT refuse one. No regression.** (#1219's retirement of the adjacent reads is sound for this lane: its carriers are raw disk rows, corrupt-only on every gap face.)

### Face 2 — `helpers.js:485-491` `resolveRegenerateExpression` (disk-cast lane — the face that ACTUALLY SERVES disk-cast Regenerate)
- **Route (verified end-to-end):** `executeSpellCast` (`execution/index.js:1114`) → early chain `handleGenericAutomation` DECLINES (SERVICE_HANDLED_SPELLS shield, `triggerSpells.js:70` — fix#211; the disk rows' `healing_start_of_turn` type is shielded) → `!formula` → `runNoDamagePath` → FIRST trigger `:403 handleRegenerate` (name gate `triggerSpells.js:73-82`; consumes every cast named 'regenerate', `handled: true` with-or-without target) → `applyRegenerateSpell` (`helpers.js:562`). Executable proof: `spellCastService.heal.test.js:324-356` (REAL disk rows both rulesets decline the generic gate and land on the chain arm — full write census).
- **What it reads:** `:569 const slotLevel = spell.level` — and the disk-lane callers DO stamp the chosen slot as `level` (`{ ...spell, level: spellLevel }`). So this face is STRUCTURALLY CAPABLE of seeing 8/9 (it is the only face that is), even though no production producer currently does for Regenerate.
- **Slot 7:** exact-key hit → `'4d8 + 15'`. ✓ (pinned: `helpers-regenerate.test.js:201-253` — the full disk-byte write census both rulesets.)
- **Slots 8/9:** exact-key miss → `levels.filter(l => l <= slotLevel).pop()` → highestBelow = 7 → `'4d8 + 15'` → **UNSCALED effect — book-faithful**. The mechanism is pinned at `:256` (Arm B: level 8, ladder without tier 8 → tier-7 formula wins; kill-matrix M3 at :468-469 owns the filter direction). Arm C (:273-291) pins the BELOW-floor face (level 5, `{7}` → no tier at/below → heal skipped, stamps + expiration + ability_use still written — the "Arm C semantics" #1223's follow-on noted).
- **Verdict: serves the upcast correctly (unscaled). Pinned-intentional is the CORRECT book-functional stance — face-(c) logic. STAYS.** Aligning this face to #1219's refusal shape would be the regression: a legal 8/9 cast would fall into Arm C semantics — slot paid, effect stamped, 1 HP/turn granted, ZERO initial heal. That is a book-functional loss, not a fabrication.

### Face 3 — `execution/index.js:548-554` generic heal arm (`resolveHealExpression`, #1223 face (c))
- **CENSUS CORRECTION to the queue evidence's attribution** ("serves Regenerate {7} via highestBelow"): this arm **NEVER serves a disk-cast Regenerate**. `handleRegenerate` is the FIRST trigger of `runNoDamagePath` (`:403`) and consumes every name-matching cast before the generic arm's `if (spell.heal_at_slot_level)` branch at `:512`; the SERVICE_HANDLED shield additionally keeps the early-chain `handleGenericAutomation` (`:1190`) from consuming it first. #1223's OWN follow-on table stated this correctly ("the disk-cast Regenerate lane … routed execution/index.js:403 → triggerSpells.js:73"); the queue line's shorthand merged the two.
- **What it serves instead:** the residual partial-ladder population — 2024 Goodberry `{1:'1'}` (pinned REAL-disk at `aoeSpells.test.js:388`: slot 2 → exact miss → highestBelow → `'1'`, heals 1, unscaled) and the single-rung revive family class. Its slot source differs from face 2's: `resolveGenericHeal:749` reads `metaCtx?.slotLevel || spell.level` (the PAID slot), so this arm DOES see the cast slot — and its identical highestBelow resolves a legal upcast to the unscaled effect. Face-(c) logic, verified #1223, DO-NOT-TOUCH confirmed again here.
- **Verdict: correct for its population; never sees Regenerate. No regression.**

### Slot × face matrix (the deliverable table)

| Cast slot | Face 1 regenerateHandler (modal) | Face 2 helpers.js (disk — the serving face) | Face 3 generic arm (index.js) |
|---|---|---|---|
| **7** | exact-key hit `'4d8 + 15'` ✓ | exact-key hit `'4d8 + 15'` ✓ (routed here by :403 name gate) | never reached for Regenerate (name gate consumes first) |
| **8** | invisible (keys row level 7; exact-key hit even on an upcast carrier) ✓ | exact miss → highestBelow 7 → `'4d8 + 15'` **unscaled** ✓ | n/a (serves Goodberry-class: slot 2 on `{1}` → `'1'` unscaled — pinned) |
| **9** | invisible ✓ | exact miss → highestBelow 7 → `'4d8 + 15'` **unscaled** ✓ | n/a |
| **Production producibility** | row always level 7 (raw forward) | `attack.spellLevel` never produced → level 7; selector gated off (single-key ladder) | — |

**Does a disk-cast Regenerate resolve at ALL legal slots [7/8/9]? YES** — slot 7 exact-hits everywhere; slots 8/9 resolve UNSCALED via the disk face's highestBelow (and are additionally not producible through the production UI, which arms the upcast selector only for multi-key ladders — consistent with the book: a non-scaling spell has nothing to choose). **No face refuses a legal upcast.**

## 2. Book anchor

Regenerate (PHB'14 p.271 / SRD 5.1; PHB'24 p.311 / SRD 5.2.1 — the #1155 §1[3] multi-source record, re-verified against the disk rows): **NO upcast scaling** — no "At Higher Levels" clause exists (disk confirms: `higher_level: null`, `upcast_at_slot_level: null` on both editions). A legal cast at 8th/9th slot (the RAW legality floor permits casting a spell in any slot ≥ its level) resolves to the **UNSCALED effect: 4d8 + 15 initial heal + 1 HP/turn + the reversion**. That unscaled resolution is EXACTLY what face 2's highestBelow read returns for a single-tier ladder — the face-(c) logic #1223 adjudicated for the generic arm, here proven on the serving face itself.

## 3. Verdict

**CLOSE-AS-RECORD — no regression on any face. Zero bytes edited.**

1. **Face 1 (regenerateHandler, #1219):** cannot see slots 8/9 (keys the row level; the modal lane never writes the cast slot into `spell.level`) → its refusal legs are corrupt-only → a legal upcast refusing is IMPOSSIBLE on this lane. #1219's adjudication stands as landed.
2. **Face 2 (helpers.js highestBelow):** the upcast-serving face; resolves 8/9 to the unscaled `'4d8 + 15'` — book-functional. The :256 pin asserts exactly this mechanism and STAYS (see §5). Aligning it to #1219's refusal would CREATE the regression (legal upcast → zero initial heal, slot still paid).
3. **Face 3 (generic arm):** never serves Regenerate (name-gate intercept at :403 — census correction to the queue's shorthand); its face-(c) logic is correct for the Goodberry/revive-class population it actually serves (#1223 DO-NOT-TOUCH re-confirmed; both pins green).

**#1219's "No twin" claim — the census correction's implications (queue question 4):** #1219's follow-on table claimed the disk-cast lane had "No twin"; #1223 corrected it — an adjacent read (highestBelow) EXISTS at `helpers.js:485-491` at current bytes. The correction is a **census-label inaccuracy, not a behavior gap**: the disk lane's read is NOT the stray corrupt-only fabrication face #1219 retired — it is a book-functional upcast resolver for non-scaling rows (the face-(c) class), adjudicated pinned-intentional by #1223. **#1219's retirement stranded NOTHING:** the upcast path was never on the modal face (which keys the row level and never sees the cast slot); it remained with helpers.js's face throughout — untouched by #1219, pinned, and correct. #1223's refusal to extend #1219's ruling to the disk lane was right on population-shape grounds (complete-ladder corrupt-only vs partial-ladder book-functional), and this census closes that open question in the affirmative.

## 4. Fix (if any)

**NONE.** No face refuses or mis-resolves a legal upcast. Fence files verified: `helpers.js` + `execution/index.js` git-clean; `regenerateHandler.js`/`.apply.test.js` carry ONLY #1219's pre-existing uncommitted landed work (+43/−14 / +87/−12, diff-verified against #1219's record — not this pass's bytes). No pin flips, no fixture migrations, no mutants (nothing to kill — no source changed).

## 5. The helpers pin's asserted behavior (`helpers-regenerate.test.js:256`)

The pin ("expression resolution: the HIGHEST tier at or below the slot level wins …; no tier at or below skips the heal but still stamps + logs") asserts THREE arms on `resolveRegenerateExpression`:
- **Arm A** — exact hit: level 8, synthetic `{7, 8}` → tier-8 formula rolls. (Mechanism completeness.)
- **Arm B** — downward fallback: level 8, synthetic `{6, 7}` → **tier 7** (`'4d8 + 15'`) rolls. **This is the upcast resolution shape**: for the REAL single-tier disk row `{7}`, a slot-8/9 cast takes the identical path (`levels.filter(l => l <= slot).pop()` → 7) and resolves the UNSCALED base — book-faithful.
- **Arm C** — every tier ABOVE the slot (level 5, `{7}`) → expression undefined → heal skipped, stamps + expiration + ability_use still written (the below-legality-floor corrupt face; RAW forbids casting below spell level, so this is not a legal-cast face).
The file's kill matrix (:461-495) owns the mechanism (M3 kills the filter-direction flip via Arms B/C) and documents the exact-tier early return as observationally EQUIVALENT to the fallback. **The pin pins the unscaled resolution for partial ladders → book-functional (face-(c) logic) → STAYS.** No alignment owed.

## 6. RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | #1219 family + disk lane: regenerateHandler.apply + .sp096 + .active + regenerateService + helpers-regenerate + spellCastService.heal | 6 | 47 | **0** |
| 2 | face-(c) pins: spellCastService.healingEdgeCases (:507 two-arm) + aoeSpells (:388 Goodberry) | 2 | 7 | **0** |
| 3 | #1221 + #1223 landed families: massCureWoundsHandler(+confirm) · massHealingWordHandler(+confirm) · massHealHandler · massHealUtils.sign-stamp · prayerOfHealingHandler · auraOfVitalityHandler · massCureWoundsService · massHealingWordService · prayerOfHealingService(+results) | 12 | 200 | **0** |
| — | **COMBINED** | **20** | **254** | **0** |

- **Lint:** not applicable — no source bytes edited (close-as-record). The three fence files' current bytes are prior passes' landed/uncommitted work, lint-verified by their own passes.
- **Fence:** ZERO files edited by this pass. In-flight lanes #1226 (psionicStrike/telekineticShove/class-feature-handlers) + #1227 (buildResultMessage/spellBreaker) — zero contact. `public/data` read-only census; campaign data untouched; git read-only throughout (status/diff inspection only).
- **No timers added; no game-state writes; no fallbacks introduced** (census-only).

## 7. Follow-ons (report, don't touch)

| Discovery | Triage |
|---|---|
| **UI-layer fact (informational):** the app's upcast selector arms ONLY for multi-key ladders (`computeIsUpcastable` SpellDetailPopup.jsx:130-139 · `isUpcastable` useSpellUpcastFlow.js:55-64), so a RAW-legal Regenerate upcast (slot 8/9) is not producible through the production UI — `buildUpcastLevels` returns one row (level 7); the separate upcast-modal stamper (`handleUpcastConfirm` — the only `level: upcastLevel` writer) is production-dead because its sole arming point `gateUpcast` has zero production callers (wired via CharSpells.jsx:205 → SpellTargetPopups.jsx:55-60, never armed). Mechanically moot: a non-scaling spell's upcast is identical to its base cast, and the engine faces resolve 8/9 correctly if a stamped row ever arrives (this census). No dispatch. | **Informational — no dispatch** |
| **Queue-evidence shorthand corrected:** S205's "execution/index.js generic heal arm … serves Regenerate {7}" — the generic arm never serves Regenerate (handleRegenerate name-gate intercept at execution/index.js:403, executable proof spellCastService.heal.test.js:324-356); the serving face is helpers.js (as #1223's own follow-on table stated). Recorded so future censuses don't re-merge the two. | **Recorded — no dispatch** |
| #1219's "No twin" label was inaccurate at current bytes (an adjacent read exists in helpers.js, pinned-intentional) — census-corrected by #1223, implications resolved here (§3): stranded NOTHING; the correction was a label error, not a behavior gap. | **Closed by this record** |
| S205's open question ("does the lane owe alignment to #1219's modal-lane refusal, or is its pin the correct book-faithful stance?") — ANSWERED: the pin IS the correct stance (face-(c) logic); alignment would regress legal upcasts to zero-initial-heal casts. | **Closed by this record** |

## Bottom line

- **S205 CLOSED — close-as-record with the full trace.** A disk-cast Regenerate resolves at ALL legal slots: 7 exact-hits `'4d8 + 15'` on both serving faces; 8/9 resolve UNSCALED `'4d8 + 15'` via the disk face's pinned highestBelow (book-faithful — Regenerate does not scale); the modal face is structurally blind to 8/9 (keys the row level) so #1219's refusal legs can never meet a legal upcast; the generic arm never serves Regenerate (name-gate intercept) and its face-(c) logic is correct for the population it does serve.
- **The helpers.js :256 pin pins the unscaled resolution → book-functional → STAYS.** #1219's retirement stranded nothing; its "No twin" claim was a label inaccuracy #1223 corrected, resolved here.
- **Zero bytes edited · 20 control files / 254 tests green · fences held · campaign data untouched · git read-only.**
