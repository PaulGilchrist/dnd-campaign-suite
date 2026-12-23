# fixpass#1267 — S143 kit_stabilize dispatch-payload gap

**Date:** 2026-12-23 · **Lane:** kit_stabilize (5e Healer feat benefit-1) · **Queue line:** S143 [PP134/#363]

## VERDICT: STALE — the gap was fixed by fixpass#677 (owner ruling 2026-12-18, landed `b054e94b7` 2026-12-19). The S143 line was converted from the PP audit's PRE-#677 bytes. This pass adds the click-payload falsifier pin (mutant-verified) + the correction record. Zero production-code edits; zero data edits.

---

## 1. Census [the gap + the PP67 ratified drop]

### The lane at current bytes (content-grep verified)

Click → dispatch → handler chain:

1. **Disk row** — `public/data/feats.json` Healer feat `automation[1]`: `{type: 'kit_stabilize', healExpression: '1', description: "When you use a healer's kit to stabilize a dying creature, that creature also regains 1 hit point.", requiresHealersKit: true, action: 'action', casting_time: '1 action'}`.
2. **Builder** — `src/services/combat/automation/automationInfoBuilder/healing.js:94-104` (`healingHandlers.kit_stabilize`): envelope carries `healExpression: auto.healExpression || ''` + `description: auto.description || ''` + display name "Healer's Kit Stabilize".
3. **Collector** — `automationCollector.js:166-169`: `buildAttackInfo` → `routeAutomation` → `kit_stabilize` unlisted in ROUTES → `pushTo('specialActions')` default fallback (the `info` envelope is the row).
4. **Surface merge** — `src/services/rules/rules-helpers.js:27` `mergeAutomationSpecialActions`: click row = `{name: sa.name, description: sa.description || '', automation: sa, featName, hasAutomation: true}` — the envelope becomes `row.automation`.
5. **Click** — `CharSpecialActions.jsx:876-909` `handleAutomationClick` → `executeHandler(action, …)`; row clickable via `isInteractiveAutomation` (`automationService.js:119` — `kit_stabilize` ∈ INTERACTIVE_HANDLER_TYPES, PP133 R1/F2).
6. **Registry** — `src/services/automation/index.js:560` `HANDLER_MAP.kit_stabilize = handleKitStabilize`; `executeHandler` (:693) requires `action.automation` ✓ (the envelope).
7. **Handler** — `kitStabilizeHandler.js:62-66` `resolveKitHealAmount`: STRICT requirement — `typeof auto.healExpression !== 'string'` → NaN → loud `console.error` + `null` BEFORE the stamp (zero writes; :112-116).

**At current bytes the envelope satisfies the handler's strict requirement:** `envelope.healExpression = '1'` (from disk) → `evaluateAutoExpression('1') = 1` (pinned, diskRows test) → finite → success path WITH writes (stamp + 1 HP + act row + SSE audit + popup). **The claimed silent no-op does not exist at current bytes.**

### The PP67 ratified drop — refuted by the record

The S143 line's fix-shape constraint — "the envelope stays dropped per PP67's ratified drop" — is **contradicted by the #677 owner ruling recorded in the code** (`healing.js:81-93`, verbatim):

> "fixpass#677 ruling (owner 2026-12-18): healExpression + description UN-DROPPED. The old 'DROPPED' framing was fixpass#299's implementation choice frozen by two pins — **NO recorded ruling ever ratified the drop (PP67 ratified the surface lane only)**, and the drop made the kit click a silent no-op: the handler's resolveKitHealAmount read the missing healExpression → NaN → loud console.error + null before the stamp. Shape-law: a heal-amount feature's envelope transports its heal expression (the bonus_healing precedent PP67 itself cited); un-dropping does NOT overturn PP67 — the surface lane is unchanged."

Timeline (git-verified):

- **fixpass#299** — implementation choice: the builder envelope drops `healExpression` + `description` (frozen by two pins).
- **PP67** — owner ruling: ratifies the SURFACE LANE only (the DISPATCH builder must exist or the collector drops the row). Did NOT ratify the drop.
- **PP133 R1 / fixpass#363** — surfacing: distinct display name "Healer's Kit Stabilize" (display copy, not identity) + INTERACTIVE_HANDLER_TYPES membership → the row renders clickable.
- **fixpass#677 (owner ruling 2026-12-18, landed `b054e94b7` 2026-12-19)** — THE FIX for this exact gap: un-drops `healExpression` + `description` from the envelope (`git show b054e94b7 -- healing.js`); adds `description` to the disk row verbatim from benefits[0] (`git show b054e94b7 -- public/data/feats.json` — "+description" on the kit_stabilize row); pins the builder transport (`healing.test.js:98-125`) + the disk-row census (diskRows test).
- **PP134 audit** (PP collection, consumed at #1200 census) — the S143 line was converted from the audit's PRE-#677 snapshot: EVERY detail of the line matches the pre-#677 state (envelope drops healExpression ✓ pre-`b054e94b7`; success path silent no-op ✓ pre-#677; empty row body ✓ pre-#677 — the disk row had no description field then; "PP67's ratified drop" ✓ refuted by the #677 record).

### Consequence for the line's fix shape

The S143 fix shape ("click-delegate re-resolves the disk row [the envelope stays dropped]") was **preempted by the later #677 owner ruling**: the ratified shape is the envelope TRANSPORTS the heal expression (the bonus_healing precedent PP67 itself cited); no click-delegate re-resolution is needed — the row's `automation` IS the envelope and it carries the expression. Implementing the line's literal fix shape at current bytes would REGRESS the ratified #677 state (re-drop → NaN refusal → the silent no-op returns). The line's pin spec ("PP67 drop invariant [the envelope stays dropped]") is likewise un-honorable at current bytes; the durable invariant is the #677 shape-law (this pass pins it, mutant-verified — §4).

## 2. Fix

**Production-code fix: NONE — the gap is stale (#677 landed it).** Per the verify-first discipline this pass does not invent work the landed ruling already did.

**Pin added (the only edit):** `kitStabilizeHandler.diskRows.test.js` — one falsifier test, "the CLICK payload end-to-end", owning the joint the S143 line claimed broken: the real builder envelope built from the REAL disk row, wrapped by the REAL `mergeAutomationSpecialActions`, dispatched through the REAL `executeHandler` → the real handler → stamp + exactly 1 HP + act row + popup. Chain: disk row → `computeFeatBuffs` → `collectAutomationFromFeatures` (real builder + routing) → `mergeAutomationSpecialActions` → `executeHandler`. Why it is needed: the existing disk-row e2e dispatches the DISK automation directly (skips the builder) and `healing.test.js` pins the builder face alone — NEITHER covers the envelope→handler joint where the S143 defect lived; a builder re-drop would have passed both. The falsifier also pins the two S143 claim faces directly: `clickRow.automation.healExpression === '1'` (the gap face) and `clickRow.description === benefits[0]` verbatim (the row-body copy face).

Fence compliance: the only file edited is a kit-lane test file. `healing.js` was touched ONLY for the mutant (reverted byte-identical — `git diff` empty vs HEAD). No data file touched (the census proved no authoring need — §3), so no cold-disk probe was required. #1266 overlap check: kit_stabilize has NO name-key-gated handler face (the display name is display copy per PP133 R1 — the handler gates on `hasHealersKit` + `isSpareTheDyingTarget`), no triggerSpells.js face, and `index.js:560` is a plain HANDLER_MAP registration, not a gate → NO overlap, nothing deferred.

## 3. Copy-source sub-question verdict: KEEP-WITH-EVIDENCE (zero data edits)

The sub-question — "the empty row-body copy source [disk benefits[0]]" — is resolved at current bytes: the row body is NOT empty. The disk row authors `description` verbatim from benefits[0] (Data-Authority sanctioned by the #677 ruling — `git show b054e94b7 -- public/data/feats.json`); the builder transports it; `rules-helpers.js:27` wraps it into the row; `CharSpecialActions.jsx:1027` renders it under the "Healer's Kit Stabilize:" label.

Book/data face: Stabilize as a Healer's Kit action — the app's data is the authority for the row's authored faces, and the app's row matches the owner-quoted rules text verbatim (`kitStabilizeHandler.js:6-7`, gated-ruling-package item 7): "Stabilize and heal: When you use a healer's kit to stabilize a dying creature, that creature also regains 1 hit point." The handler's semantics mirror the book (Spare the Dying stamp + the +1 HP rider; a 0-HP heal is not a wake). benefits[0] is the correct row-body copy for the Stabilize action; the tend row (benefits[1]) owns the other action. Fence condition for a Healer's Kit data-row edit ("ONLY if the census proves an authoring need") is NOT met → zero data edits, no migration, no cold-disk probe.

## 4. Pins flipped/added

- **ADDED** `kitStabilizeHandler.diskRows.test.js` — "the CLICK payload end-to-end — real builder envelope from the disk row + real surface merge → executeHandler → stamp + exactly 1 HP + act row + popup (S143: the no-op era ended)": the success-path falsifier WITH writes + the honest act row (`abilityName: "Healer's Kit Stabilize"`, "is stabilized and becomes Stable, regaining 1 Hit Point.") + the gap face (`healExpression '1'` rides the envelope) + the copy face (benefits[0] verbatim). Plus the file header scope line + the import additions (`collectAutomationFromFeatures`, `mergeAutomationSpecialActions`, `addEntry`).
- **UNCHANGED (controls, all green):** the #677 transport pins (`healing.test.js:105-139` — envelope transports healExpression + description; default envelope); the disk-row census + disk-row e2e + tend-array pins (diskRows test); the handler refusal-face battery (`kitStabilizeHandler.test.js` — no-kit, healthy/already-Stable/terminal-dead targets, self-default, no-combat-context, unresolvable healExpression, monster dead-to-healing asymmetry, no_healing-blocked honesty); the collector routing fingerprint (`automationCollector.types.test.js:432-483`); the clickable-row render (`CharSpecialActions.uncovered.edge-cases.test.jsx:142`).
- **NOT HONORED (impossible at current bytes):** the line's "PP67 drop invariant [the envelope stays dropped]" — the envelope is intentionally NOT dropped (#677 ratified shape-law). The mutant-verified falsifier is the durable stand-in: it reddens if the envelope ever re-drops the expression.
- No test deleted.

## 5. Mutant evidence

Revert the #677 fix (remove `healExpression: auto.healExpression || ''` from the `kit_stabilize` builder envelope — the fixpass#299-era shape) → run:

- `diskRows.test.js`: **6 tests | 1 FAILED** — the S143 falsifier reddens at `expect(clickRow.automation.healExpression).toBe('1')` (the envelope no longer transports; downstream the handler would refuse NaN → null → zero writes — the silent no-op era returns).
- `healing.test.js`: **31 tests | 2 FAILED** — the #677 transport pins redden in the same joint (corroboration).
- Mutant total: **2 files, 3 failed | 34 passed (37)**.

Restore the #677 bytes → `git diff` on `healing.js` EMPTY (byte-identical to HEAD) → full kit lane green (§6).

## 6. RAW vitest numbers

Scoped runs (never the full suite), current bytes:

| Run | Files | Result |
|---|---|---|
| Pre-edit core lane (`kitStabilizeHandler.test.js` + `diskRows.test.js` + `healing.test.js`) | 3 | **47 passed (47)** |
| Pre-edit controls (`automationCollector.types.test.js` + `CharSpecialActions.uncovered.edge-cases.test.jsx`) | 2 | **65 passed (65)** |
| Post-falsifier, current bytes (all five) | 5 | **113 passed (113)** — kitStabilizeHandler 11 · diskRows 6 (5 + 1 falsifier) · healing 31 · collector.types + edge-cases 65 |
| Mutant run (revert #677 transport) | 2 | **3 failed \| 34 passed (37)** — falsifier ×1 + transport pins ×2 redden |

ESLint: `npx eslint kitStabilizeHandler.diskRows.test.js healing.js --max-warnings 0` → **exit 0, zero warnings** (healing.js linted post-restore as hygiene).

## 7. Follow-ons

1. **Queue bookkeeping (orchestrator):** mark S143 LANDED-as-STALE / CLOSED (the fix landed at #677 / `b054e94b7` 2026-12-19; this pass adds the falsifier + the correction record). The LANDED REGISTER should note #1267 = falsifier-only pass on a stale line.
2. **PP-audit conversion discipline:** S143 was converted into the queue from a PRE-#677 audit snapshot without a current-bytes re-census — every detail of the line (dropped envelope, silent no-op, empty row body, "ratified drop") predates `b054e94b7`. The #1200 stale-era census is the precedent: audit-converted lines should be re-censused at current bytes BEFORE dispatch, and a line whose fix-shape contradicts a later recorded owner ruling (#677 here) must yield to the ruling.
3. **Do NOT re-run the S143 fix shape:** "click-delegate re-resolves the disk row / envelope stays dropped" would regress the ratified #677 state. If a future pass cites S143, this record is the closure evidence.
4. No data follow-on (census proved no authoring need); no #1266 overlap (no name-key-gated kit face — reported per the fence instruction).
