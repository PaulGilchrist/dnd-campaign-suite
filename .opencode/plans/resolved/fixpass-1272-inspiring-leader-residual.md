# fixpass#1272 — S231: Inspiring Leader lane residual census — face (a) includesSelf marker [Class B authoring] + face (b) 30-ft range gate [bounded fix]

**Date:** 2026-12-23 · **Fixpass:** #1272 · **Queue line:** S231 (`.opencode/plans/test-maintain-bugs.md`)
**Verdict:** FACE (A) CONSUMED-DESCRIPTIVE + MISSING → **Class B marker-only authoring executed** (book-verified; committed at HEAD via the owner's concurrent batch `d7bb78695`). FACE (B) UNENFORCED + machinery EXISTS → **BOUNDED FIX executed** — `isWithinRange`/`rangeToFeet` REUSED (never invented), confirm-time per-target gate on the `confirmVitalityOfTheTree` in-file precedent.
**Fence honored:** edited ONLY `src/services/automation/handlers/buffs/tempHpBuffHandler.js` + its two lane test files (`tempHpBuffHandler.multiTargetAlly.test.js`, `tempHpBuffHandler.multiTargetAlly.5eBuffExpression.test.js`) + `public/data/feats.json` (markers-only, cold-disk). NEVER touched: #1269's tempTeleport lane, #1271's CoM lane/rows, any campaign data, the queue file, any other data row or lane. Git read-only (no commit/checkout/stash). Full suite NOT run (scoped verification).

---

## 1. Face (a) — the 5e row's `includesSelf` marker

### 1.1 Census — who reads `includesSelf` (content-grep at current bytes, 2026-12-23)

Repo-wide grep (`includesSelf`, all `*.js/*.jsx/*.json`) — **exactly 7 hits**, all accounted:

| Site | Role |
|---|---|
| `public/data/2024/feats.json:1609` | AUTHORING — the 2024 IL row authors `includesSelf: true` |
| `src/services/combat/automation/automationInfoBuilder/temp.js:79` | **THE ONLY READER** — `includesSelf: !!auto.includesSelf` in the `temp_hp_buff` info-builder arm (descriptive passthrough into the info row) |
| `automationInfoBuilder/temp.test.js:103,237,248` | test fixtures for the builder |
| `tempHpBuffHandler.multiTargetAlly.test.js:61,80` | lane test fixtures (mirror the 2024 disk shape) |

- **The lane itself consumes NOTHING:** `handleMultiTargetAllyTempHp` (:187), `confirmBolsteringPerformance` (:290) and the modal (`CreatureSelectionModal` via `CharSpecialActionsModals.jsx:418-431`) never read the marker. The caster's self-grant is STRUCTURAL: the modal lists all combat creatures (the caster included — `combatSummary.creatures`), and confirm's merged latch write grants the caster when selected (`grantedTargets.includes(playerName)` → replace-if-larger).
- **The builder's output field has ZERO downstream readers:** no component, no handler, no server code reads the info row's `includesSelf` (the repo-wide grep above is exhaustive). The marker is behaviorally inert END-TO-END; its one reader is the descriptive info lane (`featName`/`description` threading for this exact feat is live — FT-046).

### 1.2 Book verification (cites, fetched live 2026-12-23)

**2014 (5e) — PHB p.167, "Inspiring Leader"** — mirrors fetched live this fixpass:
- `dnd5e.wikidot.com/feat:inspiring-leader`: "You can spend 10 minutes inspiring your companions… choose up to six friendly creatures **(which can include yourself)** within 30 feet of you who can see or hear you and who can understand you. Each creature can gain temporary hit points equal to your level + your Charisma modifier."
- `aidedd.org/dnd/dons.php?vo=inspiring-leader`: identical text verbatim.
- Plus: the 5e disk row's OWN description field carries the same text verbatim (`public/data/feats.json:335`), and fixpass-1262 §2 lists further mirrors (Internet Archive full PHB text, Roll20 compendium, assortedmeeples, pocketdm, tabletopcleric, explorednd, musedungeon, caverns-and-creatures).

→ **The 2014 feat DOES include the caster among the targets** — "(which can include yourself)".

**2024 — PHB 2024, "Inspiring Leader" (Bolstering Performance)** — mirror fetched live:
- `dnd2024.wikidot.com/feat:inspiring-leader`: "…choose up to six allies **(which can include yourself)** within 30 feet of yourself who witness the performance." — the SAME self-inclusion grant; the 2024 disk row authors the marker for it.

### 1.3 Verdict + authoring

Queue rule: "INERT [no consumer] → record; **consumed + missing → Class B authoring**." The census found a REAL reader (the info-builder passthrough — the "no consumer" premise does NOT hold), and the 5e row was missing the marker while the book text (in the row's own description!) and the 2024 sibling both grant/author it → **Class B (charter: objective, unambiguous, book text known → markers-only fix), executed under the standing data-authorization.**

- **Cold-disk probe (per method):** `curl --max-time 2 http://localhost:80/api/campaigns` → **`000` (SERVER DOWN)** — cold-disk OK.
- **Markers-only edit:** `"includesSelf": true` added to the 5e IL row's automation block, immediately after `"targets": 6` — mirroring the 2024 sibling's authorship position. NO other byte touched.
- **JSON validity:** `node -e "JSON.parse(...)"` → **JSON VALID**.
- **Exact diff:** one line added —
  ```diff
  @@ public/data/feats.json (5e inspiring-leader automation) @@
         "buffExpression": "level + CHA modifier",
         "range": "30 ft",
         "targets": 6,
  +    "includesSelf": true,
         "action": "action",
         "casting_time": "1 action",
         "multiTargetAlly": true
  ```
- **Concurrent-commit provenance (recorded):** the owner's batch commit `d7bb78695` ("Test bug fix", 2026-12-23 08:04:05) landed THE SAME MINUTE as this edit and swept it into HEAD. `git show d7bb78695 -- public/data/feats.json` shows EXACTLY the one-line marker addition above; the worktree file is hash-identical to HEAD (`215f643ad2f010bec15217911d84f3d9b0e78d24`) and `git status` reports feats.json CLEAN. The data half of face (a) is therefore COMMITTED at HEAD; the worktree carries no data diff.
- **Behavioral impact: ZERO** (no behavioral consumers — the only effect is the info row's field flipping false→true for the 5e row, which nothing reads). Marker accuracy, not behavior.

---

## 2. Face (b) — the unenforced 30-foot range

### 2.1 Census (at current bytes, pre-fix)

- **Lane enforcement: NONE.** `handleMultiTargetAllyTempHp` built `creatureTargets` from ALL `combatSummary.creatures` (no range/position filter); `confirmBolsteringPerformance` granted EVERY selected target. Both disk rows author `range: "30 ft"` (5e `feats.json:344`, 2024 `2024/feats.json:1607`) — the lane ignored it. (The file already imported `isWithinRange`/`rangeToFeet` at :11-12 — for the VitalityOfTheTree lane.)
- **Book:** "within 30 feet of you" (2014, §1.2) / "within 30 feet of yourself" (2024, §1.2) — the constraint is book-granted in BOTH rulesets.
- **Machinery: EXISTS, and is already in this file.** `isWithinRange` (`rangeCheck.js:14` — "Universal range check — single source of truth. ALL range checks in the codebase must go through this function") + `rangeToFeet` (`rangeValidation.js:53`). In-file enforcement precedent: `confirmVitalityOfTheTree` (:659 `rangeToFeet(auto.healingRange || '10 ft')`, :674 per-target `isWithinRange`, refusal log row + `continue`); its test file mocks `isWithinRange` default-true (`tempHpBuffHandler.vitalityOfTheTree.test.js:30-36,57`). Mechanism contracts relied on: no active map / gridless → `true`; unplaced token on a positioned map → `false` ("no phantom adjacency"); `null` distance → "always in range" (`rangeCheck.js:11,17-25,32`).
- **Blast radius: IL-exclusive.** `multiTargetAlly: true` exists on EXACTLY the two IL disk rows (grep of `public/data/**`) — `handleMultiTargetAllyTempHp` has no other dispatch. Sole production consumer of `confirmBolsteringPerformance`: `CharSpecialActions.jsx:404` (UI confirm).

Queue rule: "**bounded fix if the machinery exists** [REUSE it — never invent]" → machinery exists → **BOUNDED FIX executed.**

### 2.2 The fix (shipped — `tempHpBuffHandler.js`)

- **New file-local helper `resolveInspiringLeaderInRangeTargets(action, playerStats, campaignName, finalTargets)` (:249-288)** — the confirm-time gate, on the VitalityOfTheTree precedent:
  - per non-caster target: `isWithinRange(playerName, targetName, rangeToFeet(auto.range))`;
  - out-of-range → `inspiring_leader_refused` log row (the lane's OWN refusal row family — same shape as the latch refusal at :195-202; description idiom copied from the VitalityOfTheTree refusal: "…refused — X is not within 30 feet.") + skip;
  - **caster EXEMPT** — self-distance is 0, so the caster trivially satisfies the feat's own range face ("which can include yourself"); routing the caster through the map's unplaced-token contract would refuse the caster's OWN book-granted grant;
  - **null range face** (absent/unparseable) → `rangeFt === null` → the mechanism's OWN documented "null means always in range" contract — never a fabricated figure (B5-13). Both IL rows author "30 ft", so the null leg is contract-passthrough, not a live path.
- **`confirmBolsteringPerformance` (:290-363):** latch stamp, per-target `temp_hp` grant rows, and the summary popup now consume the **GRANTED slice**. A NON-EMPTY selection fully refused → honest `"No targets granted."` popup (VitalityOfTheTree zero-granted precedent) and **latch NOT stamped** — the feat is RAW only once it actually inspires (a fully-refused selection grants nothing and spends nothing). An EMPTY selection keeps the pre-existing "no targets selected" summary shape (existing pins untouched).
- **Enforcement point = CONFIRM, not handle:** the picker lists all combat creatures (VitalityOfTheTree precedent — its picker also lists all, confirm refuses); range is re-checked against LIVE map state at confirm (tokens may move between open and confirm — the lane's own "re-gate at confirm" doctrine); the handle side carries no position data to filter on (adding one would be NEW machinery — refused).
- **Complexity ratchet:** the inline gate pushed `confirmBolsteringPerformance` to complexity 17 (max 15 — lint warning) → extracted the gate into the helper (the file's own idiom: `resolveInspiringLeaderTempHp`, `mantleUsesGate`) → **lint CLEAN**. Pure code-move; pins re-verified green + mutant re-verified on the helper shape (§4).

---

## 3. Pins (strongest form per action; nothing deleted-to-pass)

### Added — `tempHpBuffHandler.multiTargetAlly.test.js` (4 pins, new describe "confirmBolsteringPerformance — 30-ft range gate (fixpass#1272)")
1. **"refuses an out-of-range ally"** — `isWithinRange` → false: refusal row asserted (`type: 'automation'`, `automationType: 'inspiring_leader_refused'`, `characterName`, exact description "…refused — Ally1 is not within 30 feet."), `"Bolstering Performance: No targets granted."` popup, **zero runtime writes** (no tempHp, latch NOT stamped), AND the wiring face: `toHaveBeenCalledWith('HeroesFeastBard', 'Ally1', 30)` — the row's authored "30 ft" through the **REAL `rangeToFeet` parser** (the mock factory deliberately omits a `rangeToFeet` stub so the real parser is under test; `isDistanceInRange` rides the factory only to satisfy the real `rangeValidation` import).
2. **"grants the in-range allies only"** — mixed face (Ally1 in, Ally2 out): `setTempHp` calls = `['Ally1']` only; `temp_hp` grant rows over granted ONLY (refused target gets no row); latch stamped; summary "1 creature (Ally1)" and NOT containing "Ally2".
3. **"exempts the caster"** — caster-only confirm: `isWithinRange` **never called** (self-distance 0 — book face), latch + merged tempHp write still land.
4. **"null contract passthrough"** — row WITHOUT a range face: `isWithinRange` called with **`null`**, never a fabricated figure (kills a `rangeToFeet(auto.range) || 30`-style B5-13 mutant).

Mock setup: `vi.mock('../../../rules/combat/rangeCheck.js')` factory `{ isWithinRange, isDistanceInRange }`; local `resetMocks` adds `isWithinRange.mockClear().mockReset().mockResolvedValue(true)` (the vitality-file pattern) — existing pins run on the default-true contract and pass UNEDITED.

### Extended — `tempHpBuffHandler.multiTargetAlly.5eBuffExpression.test.js` (face-a data pin)
5. The disk-row census pin now also asserts `expect(ilRow.automation.includesSelf).toBe(true)` (+ title extended; existing assertions byte-kept) — the marker is pinned against the DISK row through the real finder.

### Kept (controls, unedited, passing)
- All #1262 pins: the 5e falsifier ("refuses loudly when the row carries NO readable expression…"), the two flipped refusal pins, the source-proving pin (#3), the FT-046 chosen-ability pins, the real-engine amount pin (22 NOT 25), the latch pins, the clamp table, the log-family pins, the empty-selection pins.
- `tempHpBuffHandler.vitalityOfTheTree.test.js` (the range-mechanism sibling), `…bareLaneDiskRows.test.js`, `…bolsteringTreats/mantleOfInspiration/handle` files, `restRules-shortRest.ft046-inspiring-leader.test.js`, `CharSpecialActions.handlers/modalsInline` (lane UI wiring), `automationInfoBuilder/temp.test.js` (the marker's consumer lane), `rules-helpers.ft046-featname-threading.test.js`.

---

## 4. Mutant evidence (all reverted; pins re-green after each revert)

| Mutant | Shape | Result |
|---|---|---|
| **A — gate DELETED** (inline shape: `grantedTargets = finalTargets.slice()`) | pre-#1272 confirm | `Test Files 1 failed \| 1 passed (2) · Tests 3 failed \| 30 passed (33)` — ×refuses-an-out-of-range-ally · ×grants-the-in-range-allies-only · ×null-contract-passthrough. Caster-exemption pin green (vacuous — expected). 5e file green (handle-side untouched — expected). |
| **A2 — gate DELETED** (helper shape: helper call replaced) | same, post-extraction | `Tests 3 failed \| 27 passed (30)` — the SAME three falsifiers reddened on the shipped helper shape. |
| **B — caster NOT exempt** (exemption branch deleted; caster range-checked) | naive gate | `Tests 1 failed \| 29 passed (30)` — ×exempts-the-caster only (the `not.toHaveBeenCalled` discriminator). |
| **C — data marker DELETED** (face-a: `includesSelf` removed from the disk row, temp) | corrupt row | `Tests 1 failed \| 2 passed (3)` — ×census pin (the `includesSelf` assertion). Restored → hash-identical to HEAD, green. |

Every falsifier is load-bearing on the shipped bytes; no test deleted.

---

## 5. RAW vitest numbers

| Run | Scope | Result |
|---|---|---|
| Affected (post-fix, shipped) | `multiTargetAlly.test.js` + `…5eBuffExpression.test.js` | **Test Files 2 passed (2) · Tests 33 passed (33)** · 416ms |
| Mutant A (inline gate deleted) | same two files | **Test Files 1 failed \| 1 passed (2) · Tests 3 failed \| 30 passed (33)** |
| Mutant A2 (helper-shape gate deleted) | `multiTargetAlly.test.js` | **Tests 3 failed \| 27 passed (30)** |
| Mutant B (caster checked) | `multiTargetAlly.test.js` | **Tests 1 failed \| 29 passed (30)** |
| Mutant C (data marker deleted) | `…5eBuffExpression.test.js` | **Tests 1 failed \| 2 passed (3)** |
| Controls (shipped) | `src/services/automation/handlers/buffs/` (ALL — tempHpBuffHandler family + condition/aura/holyAura/stoneSkin lanes) + `restRules-shortRest.ft046-inspiring-leader` + `CharSpecialActions.handlers` + `CharSpecialActions.modalsInline` + `automationInfoBuilder/temp.test.js` + `rules-helpers.ft046-featname-threading` | **Test Files 51 passed (51) · Tests 815 passed (815)** · 3.22s |
| Lint | the 3 touched files, `--max-warnings 0` | **CLEAN** (post-extraction; the inline-gate iteration carried 1 complexity warning at 17>15 — resolved by the helper extraction, not by loosening the rule) |

Worktree final state: `M tempHpBuffHandler.js` (+79/−9 region), `M multiTargetAlly.test.js` (+104), `M …5eBuffExpression.test.js` (+10/−2); `public/data/feats.json` CLEAN vs HEAD (marker committed at `d7bb78695`).

---

## 6. Follow-ons (triaged per the Defect Class Charter)

1. **CLOSED-AS-RECORD (per queue, not re-adjudicated):** the 2024 row's `tempHpExpression: "level + Math.max(CHA modifier, WIS modifier)"` approximation and the pinned `(playerStats.level || 1)` idiom — fixpass-1262 §8.2/§8.4 observations stand; this fixpass touched neither.
2. **(Informational — owner short-list candidate, NOT auto)** Picker-level range filtering: the gate is confirm-time (VitalityOfTheTree-identical UX — picker lists all, confirm refuses out-of-range). Filtering the `CreatureSelectionModal` list by range would need position data threaded into the modal payload (new machinery) → feature-scale if the owner wants it; the confirm-time enforcement already makes the book constraint binding.
3. **(Informational — Class B data candidate, out of this queue line's fence)** The 5e row authors `casting_time: "1 action"` / `action: "action"` while the 2014 book text describes a 10-MINUTE ritual (the row's own description preserves that text); the 2024 sibling authors `casting_time: "passive"`. Casting-time-face consistency is a separate data call — not adjudicated here (fence: range face + includesSelf marker only).
4. **(Record — provenance)** The face-(a) marker reached HEAD via the owner's concurrent batch commit `d7bb78695` (08:04:05), landing the same minute as this fixpass's markers-only edit; the worktree edit was byte-identical to HEAD. No action needed; recorded so the commit's provenance is not mistaken for a second authoring pass.
5. **(Record)** `isWithinRange`'s unplaced-token contract (`false` once a map tracks positions) applies to every non-caster target in this gate — the same contract the VitalityOfTheTree gate and the attack/spell lanes already live under. No lane-specific divergence; no new semantics invented.