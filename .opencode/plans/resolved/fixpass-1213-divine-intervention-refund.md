# Fixpass #1213 — S135: Divine Intervention refund ordering

LEAF EXECUTOR record, 2026-12-23. Queue source: `.opencode/plans/test-maintain-bugs.md:26`
(S135 — "the refusals-charge-nothing doctrine [#1096/S29 + #1119] — a corrupt-row refusal
must not lose a use").

**VERDICT: NO DEFECT AT CURRENT BYTES — VERIFY-FIRST STOP. The ordering is already correct:
every corrupt-row refusal face in the DI lane validates BEFORE the charge, with ZERO writes;
the charge lands after all refusal validation. The task's falsifier ("the charge lands
BEFORE the refusal validation") is FALSIFIED. ZERO code edits, ZERO test edits, ZERO pins
flipped — the strongest-form falsifier + healthy-cast controls the task demands already
exist and pass (RAW numbers in §5).**

## 1. Precedent cite

- **The named precedent records are ABSENT from disk**: no `.opencode/plans/resolved/fixpass-1096*.md`
  and no `fixpass-1119*.md` (glob-verified); `git log --all --grep` for 1096/1119/S29 finds no
  record commits (the program squashes into "Test bug fix" checkpoints). The doctrine was
  therefore re-established from its LANDED CODE + TESTS + the surviving record cites:
- **#1096 (refusals-charge-nothing, the charge-gating shape)** — landed in
  `attackRiderHandler.js:443-472` + pinned in
  `attackRiderHandler.no-target-no-charge.test.js` ("#21 law (refusals do not charge) … the
  latch burn and the Sneak-dice cost spend ride a REAL commitment only"; refusal → no latch,
  no spend, no row; committed control byte-identical). The file's own header (:2-19) is the
  doctrine's clearest surviving statement: "ledger #21's ratified law 'REFUSALS DO NOT CHARGE'".
- **#1119 (post-spend refusal doctrine)** — surviving cites in
  `.opencode/plans/resolved/fixpass-1157-w13a-postspend-reshape.md:1-11` ("pre-SPEND picker
  refusals carry the W13=A row; POST-spend lanes stay CONSOLE-ONLY — a 'Nothing spent.' claim
  after the slot is paid is a FALSE claim") + `fixpass-1168-choosertails-family.md:13`
  (reference shape: `stoneSkinHandler.js:74-84` — console.error + honest popup, NO spend
  claim, NO logFeatureRefusal).
- **Design I (#1007/#1021, resolution-marked)** — `test-maintain-gated.md:97` (ledger #21:
  "the owner's ruled behavior ('refusals do NOT charge') = RAW … a data-hole committed
  nothing → charges nothing — same RAW principle"); landed shape in `CharReactions.jsx:805-814`
  (`chargeIfResolved` — charge ONLY on the handler-stamped `resolved: true`; "a refusal (or a
  data hole) never stamps the marker, so nothing charges for it").
- **#1096 doctrine control run green at current bytes**: 6/6 (§5).

## 2. Census — the ordering trace at current bytes

Method: content-grep `DivineIntervention|divine_intervention|divineIntervention` +
`divineInterventionUses` across `src/` (the spend key's writer census is the closed proof —
a charge can only exist where the key is written).

**The spend key `divineInterventionUses` has EXACTLY TWO writers in `src/` (non-test):**

1. `divineInterventionHandler.js:114` — the confirm-face charge (the ONLY cast-lane spend).
2. `restRules-longRest.js:350` — the guarded long-rest Wish-cooldown refund
   (`resetWishCooldown` :342-352 — `wishCooldown == null || !(Number(wishCooldown) > 0)`
   returns early; not a refusal face; unrelated to S135).

**Face-by-face ordering (every face that could lose a use):**

| # | Face | File:lines | Ordering at current bytes | Verdict |
|---|------|-----------|---------------------------|---------|
| 1 | Press → entry guard (corrupt uses bucket) | `divineInterventionHandler.js:10-11` read → `:25-35` guard → modal/popup | Guard runs BEFORE anything; refusal = loud `console.error` + defect-naming popup + **ZERO writes** (no modal, no spell-list load). NO charge exists on this face at all. | ✓ compliant |
| 2 | Press → exhaustion guard | `:37-51` | Popup, zero writes. | ✓ compliant |
| 3 | Modal cancel/dismiss | `DivineInterventionModal.jsx:148` (onClose) → `useCharActionsAutomation.js:596` clear | `onSpellSelected` never invoked → no charge. Picker-lane idiom honored (cancel leaves the use unspent). | ✓ compliant |
| 4 | Confirm → corrupt-bucket guard | `divineInterventionHandler.js:82-83` read → `:94-97` guard | Refusal = `console.error` + `return null` + **ZERO writes** — runs BEFORE the charge at `:114`. NaN cannot sail past `<= 0` into the spend. | ✓ compliant |
| 5 | Confirm → exhaustion guard | `:99` | `return null`, zero writes, before the charge. | ✓ compliant |
| 6 | Confirm → CHARGE | `:105-112` Wish-cooldown write → `:114` uses decrement | Lands AFTER every refusal validation above. Healthy cast charges — the control. | ✓ correct ordering |
| 7 | Dispatch/router | `automationRouter.js:202` (`routeCtPassiveBonusOrAction`) → `useCharActionsAutomation.js:410` modal-open | Routing + modal-open only; no charge anywhere in the dispatch path. | ✓ compliant |

**The task's falsifier — "Press → charge? → validate → refuse?" — is FALSIFIED at current
bytes.** The charge is not at press; it is at confirm, and every validation/refusal face
(:25 entry, :94/:99 confirm) precedes it. A corrupt-row refusal at any in-lane face charges
nothing and loses no use.

### The one post-charge refusal face — analyzed, NOT a lane ordering defect, NOT fixable in-fence

The only face where a refusal COULD lose the use is downstream of the charge:
`handleDivineInterventionCast` (`useCharActionsAutomation.js:595-632`) charges inside
`onSpellSelected` (:600) BEFORE `executeSpellCast` (:609). A corrupt SPELL-row guard refusal
inside the cast (e.g. `guardianOfFaithHandler.js:218-229` — missing finite level; the
#1169-reshaped duration/damageTypes/tempHp guards) fires after the charge with no refund path.
This is #1169's F-2 observation (`.opencode/plans/resolved/fixpass-1169-inline-guard-family.md:252-263`).
It is NOT the S135 defect, for three reasons:

1. **It is the shared pay-early cast-lane ordering, not a DI ordering choice.** Every cast
   lane pays before `executeSpellCast` ("Slot already paid upstream (pay-early law)" —
   `execution/index.js:1096`). The program's SETTLED treatment of this exact face is the
   #1119/S98 POST-SPEND doctrine, stated verbatim in landed code at
   `guardianOfFaithHandler.js:208-213`: "the Divine Intervention lane pays
   divineInterventionUses before executeSpellCast too, so the W13=A refusal row's 'Nothing
   spent.' tail would be a FALSE claim here" → loud console.error + honest popup + ZERO spell
   writes. The spend stays; the CLAIM is honest. That is the #1119 landed shape applied to
   this face — it does not refund.
2. **A refund is not implementable without inventing a mechanism (forbidden).** The refusal
   face and the success face are INDISTINGUISHABLE at the hook's `.then(healResult)` seam:
   both surface as `{automationPopup: {type:'popup', payload:{...}}}` (triggerSpells.js:522-525
   wraps every handler result identically; `runPostCastTriggersMerged` :1002-1006 returns the
   lane value). Keying a refund on the refusal's description text ("refused: … zero writes")
   would be a fabricated mechanism; a `refused: true` resolution marker would be a fleet-wide
   guard change across every spell handler — outside this fence ("NEVER edit any other file")
   and feature-scale.
3. **F-2 itself deferred the refund semantics** as "a semantics question → owner short-list
   candidate" (#1169 :260-263). S135's self-adjudication applied the refusals-charge-nothing
   doctrine; the doctrine's landed shapes (#1096 commitment-gating at the lane's own charge
   point; #1119 post-spend honesty for refusals the lane cannot undo) are BOTH already fully
   applied to this lane at current bytes. There is no landed refund mechanism to mirror —
   mirroring a non-existent mechanism would be invention.

## 3. Fix

**NONE — the ordering is already correct.** Per the binding constraint ("VERIFY-FIRST at
current bytes … If the ordering is already correct [the refusal charges nothing] → report,
don't invent work"): zero source edits, zero test edits. The lane already embodies:

- #1096's shape: the charge rides the validated commitment (both guards precede it);
- #1119's shape: the corrupt-bucket refusal faces are loud console.error + honest popup/null
  with zero writes — and the "Nothing was spent." popup copy at `:32` is TRUE (the spend is
  provably after the guard);
- Design I's RAW: a data-hole (corrupt bucket) that commits nothing charges nothing.

## 4. Pins flipped/added

**NONE.** The strongest-form pin set the task demands already exists in
`divineInterventionHandler.test.js` at current bytes (verified by read, all green in §5):

- **Falsifier (entry face)** `:92-124` — it.each ×4 corrupt buckets ('abc', {}, NaN,
  Infinity) → defect-naming popup (exact bytes) + `console.error` exact +
  `expect(loadSpells).not.toHaveBeenCalled()` + `expect(setRuntimeValue).not.toHaveBeenCalled()`
  — zero writes IS the exact use-count-unconsumed assertion (the mocked store can only change
  via setRuntimeValue).
- **Falsifier (confirm face)** `:226-246` — it.each ×4 → `return null` + exact console.error
  + `expect(setRuntimeValue).not.toHaveBeenCalled()`.
- **Healthy-cast charge controls** `:248-256` (numeric-string '2' → decrements EXACTLY 1 —
  finiteness-not-typeof), `:258-273` (2 → 1 + full `spell_selected` shape), `:275-288` (Wish
  branch → cooldown 4 + uses −1), `:290-306` (upgradeTo non-Wish → 0, NO cooldown write).
- Exhaustion refusals `:60-73` / `:204-218`; fallback-to-tracked `:126-143`.

No pin gap, no falsifier missing, no control missing. Nothing to flip, nothing to add.

## 5. RAW vitest numbers (scoped — never the full suite)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | `src/services/automation/handlers/class-cleric-paladin/divineInterventionHandler.test.js` (the lane — falsifiers + controls) | 1 | 19 | 0 |
| 2 | `src/components/char-sheet/useCharActionsAutomation.test.divine-intervention.js` (hook-lane control — close-modal-first, null-abort, popup template) | 1 | 6 | 0 |
| 3 | `src/services/automation/handlers/combat/attackRiderHandler.no-target-no-charge.test.js` (#1096 doctrine control — the precedent's landed shape alive at current bytes) | 1 | 6 | 0 |

`npx eslint src/services/automation/handlers/class-cleric-paladin/divineInterventionHandler.js
src/components/char-sheet/useCharActionsAutomation.js --max-warnings 0` → **CLEAN, exit 0**
(no edits made; run as lane-cleanliness evidence).

Vitest 5.1.2. Runs 1-3 all green; no red pins introduced or observed.

## 6. Follow-ons (report, don't touch)

1. **F-2 downstream-refusal refund remains an OPEN product/semantics question (owner-scale,
   NOT dispatchable in this class).** The corrupt-SPELL-row guard refusals downstream of the
   DI charge (execution/index.js pay-early lane) keep the spend per the landed #1119/S98
   post-spend doctrine (honest claim, zero spell writes). A refund would require a fleet-wide
   resolution-marker mechanism (every cast-lane guard stamps a refusal marker the hook can
   key on) — feature-scale, outside any single-lane fence, and explicitly deferred by #1169
   F-2 as an owner short-list semantics question. If the owner ever rules "the DI use bounces
   on a downstream corrupt-row refusal," the mechanism must be designed fleet-wide first —
   do NOT patch the DI hook alone.
2. **The named precedent record files (fixpass-1096*.md, fixpass-1119*.md) are absent from
   `resolved/`** — the doctrine survives only via landed code/tests + the citing records
   (#1157/:1-11, #1168/:13, #1169/:252-263, gated.md ledger #21). Informational for the
   orchestrator's record-keeping; no action taken (plan-file edits are outside this fence).

## 7. Fences honored

TOUCHED (exactly): this record file (task-mandated). ZERO source files, ZERO test files,
ZERO plan files other than this record. In-flight lanes untouched (#1211 resolveGatedSpellLevel
modal files, #1212 ShieldBashChoiceModal + shield bash lane — never read-for-edit, never
edited). Git read-only throughout (log/grep/show only). No campaign data touched (code-only
lane; test-campaign not needed). No timers, no state, no data edits — nothing to guard.
