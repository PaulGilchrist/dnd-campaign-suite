# fixpass #1255 — S151 Precision Attack dead miss-rider lane [PP103/#333]

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md` S151 · **Method:** book-verify-first, verify-at-current-bytes, leaf executor (no subagents)

## VERDICT (valve outcome)

**CLOSED CONSUMED/STALE — the revive ALREADY LANDED. Zero source edits.**

The S151 line's "doubly dead" premise was TRUE at the PP-audit's bytes (#333) but is FALSE at current bytes. The line was adjudicated out-of-band of the queue: the **owner ruled PP103 = REVIVE on 2026-12-17**, the fix landed in `b054e94b7` (2026-12-19, "Test bug fix" batch), and two follow-on owner rulings hardened it further (#763 2026-12-19 Q3 — mode-selected die + converted-hit record rewrite; #788 2026-12-19 :1104 — hook-lane twin extraction). The S151 queue line (uncommitted — `git log -S "S151"` finds NO commit carrying it; it exists only in the working-tree diff, added AFTER the fix landed) describes the pre-fix state. Both valve branches are inapplicable at current bytes:
- **Revive** — already done, by the owner's own ruling; re-doing it would be a no-op.
- **Retire** — the feature is book-granted in BOTH rulesets the app models and is now user-visible-and-functional; retiring a working book-granted feature would be a regression.

Precedent shape: the S154 disposition ("CLOSED keep-with-evidence … zero edits", gated.md:42) and the S146/S154 census-consumed pattern.

## 1. Book verification [cites]

**Precision Attack is a Battle Master maneuver — book-granted in both rulesets.** It is NOT homebrew and not an app invention.

**2014 PHB (5e ruleset)** — "When you make a weapon attack roll against a creature, you can expend one superiority die to add it to the roll. You can use this maneuver before or after making the attack roll, but before any effects of the attack are applied."
Cites (multiple authoritative mirrors, fetched 2026-12-23):
- archive.org full-text PHB: https://archive.org/stream/dungeon-masters-guide/Player%27s%20Handbook_djvu.txt ("Precision Attack. When you make a weapon attack roll against a creature, you can expend one superiority die to add it to the roll…")
- D&D Beyond forums mirror: https://www.dndbeyond.com/forums/dungeons-dragons-discussion/homebrew-house-rules/157550-adding-combat-superiority-to-base-fighter-class
- Calaméo PHB OCR mirror: https://www.calameo.com/books/0046234632c19720a945c
- 2014 mechanic note: usable BEFORE or AFTER the roll — the canonical use is the post-roll miss→hit conversion; it is not miss-only in 2014.

**2024 PHB** — "When you miss with an attack roll, you can expend one Superiority Die, roll that die, and add it to the attack roll, potentially causing the attack to hit."
Cites (multiple mirrors, fetched 2026-12-23):
- 2024 compendium: https://fumble.krystianpinczak.com/compendium/optionalfeatures/precision-attack ("Player's Handbook (2024). feature type Maneuver")
- dnd2024 wikidot: https://dnd2024.wikidot.com/fighter:battle-master
- aidedd.org fighter-2024: https://aidedd.org/public/en/fighter-2024
- rpg.stackexchange RAW quote: https://rpg.stackexchange.com/a/216512
- github dnd2024 mirror: https://github.com/yoonmoonsick/dnd2024
- 2024 mechanic: MISS-triggered conversion — expend a Superiority Die, add to the (missed) attack roll, potentially hit. This is the miss-rider the app models.

## 2. App-data census

| Ruleset | Row | Shape | Book-match |
|---|---|---|---|
| 2024 | `public/data/2024/maneuvers.json:132-138` | structured row: `trigger: 'attack_roll_miss'`, `effect: 'attack_roll_bonus'`, `dieExpression: 'superiority_die'`, `actionType: 'attack_rider'`; description "When you miss with an attack roll, you can expend one Superiority Die, roll the die, and add it to the attack roll, potentially turning the miss into a hit." | ✓ matches the 2024 book mechanic exactly (trigger + effect + die). Minor wording variance vs the book sentence ("roll the die" / "turning the miss into a hit" vs "roll that die" / "causing the attack to hit") — semantically identical, no data-authority defect. |
| 5e (2014) | `public/data/classes.json:6013` (Battle Master → level-3 Combat Superiority feature `details` HTML) + automation block `:6016-6033` (`combat_superiority`, `dieExpression: 'superiority_die'`, `uses_max: 4`, `recharge: 'short_rest'`) | the 2014 Precision Attack text is carried VERBATIM in the feature details ("…before or after making the attack roll, but before any effects of the attack are applied.") | ✓ book-true text. |

**5e data gap (census context, NOT S151's work):** `public/data/maneuvers.json` does NOT exist (`ls` verified; glob finds only the 2024 file). `loadManeuvers('5e')` → 404 → `[]`; `findManeuver(name, '5e')` → null → not-found popup (`combatSuperiorityUtils.js:143` + the documented state at `:209-210`: "the 5e lane ships no maneuvers.json (findManeuver → null → not-found popup)"). Selection validation filters every 5e pick against the empty list (`dispatchers.js:150-154` → "No valid maneuvers selected."). So the 5e Battle Master cannot resolve ANY maneuver row through the automation lane — a data-completeness gap adjacent to S153 (battleMaster convergence), recorded as follow-on F2 below. The revive in question (S151) is meaningful for the 2024 ruleset, which carries the structured row.

Manifest: `docs/automations-manifest.json` entry `MN-014` (Precision Attack, type maneuver) — the manifest carries the maneuver under the MN-014 fix id.

## 3. Lane census [ship-state + dead-pieces re-verification at current bytes]

### 3a. The lane's ship state at current bytes — FULLY WIRED, user-visible, functional

The PP103 ruling's shape (b) — **popup-inline miss offer** — is the live lane, end-to-end:

1. **Offer computation** — `src/hooks/combat/useLoggedDiceRollAttack.js:241-254` `computeAvailableMissManeuvers`: gates on `rollType === 'attack' && ctx.hit === false && !isCrit && !isAutoMiss`; warms the maneuver cache; queries `getAttackRiderOptionsByContext(..., 'miss')`; filters to `effect === 'attack_roll_bonus'` (the Precision Attack family); stamped onto the popup data via `missManeuverField` (`:443`, `:638`). The query layer owns the known-maneuver + dice-remaining gates (no pool → no offer).
2. **Popup surface** — `src/components/char-sheet/DiceRollResult.jsx:729-737`: the offer button renders on the miss popup when `availableMissManeuvers` is stamped; `superiorityDieAdded` is the one-conversion-per-popup latch. Conversion arithmetic display at `:456-465` (tri-state verdict copy — the verdict clause rides a flipped computedHit only).
3. **Commit seam** — `DiceRollResult.handlers.js:363-370` `handleMissManeuver` (NO client-side roll — the ruling's parity law) → `onMissManeuver` prop → `src/components/common/AttackResultPopup.jsx:222` → `:170-172` → `resolveMissManeuverStandalone`.
4. **Adjudication** — `src/components/char-sheet/useAttackDamageResolution.js:881-919` `resolveMissManeuverStandalone`: entry guards (the step's own miss idiom `hit===false && isCrit!==true && isAutoMiss!==true` + `effect==='attack_roll_bonus'` with a LOUD refusal for other effects, `:883-886`) → `handlePrecisionAttackMiss` (`:736-825`): MN-014 die-spend log flush; PP103/PP102 die-state gate (`precisionMissDieValue` `:671-674` — fired popup result, not refused, finite die > 0; loud refusal otherwise `:748-752`); #33b popup-dice gate (`resolvePopupDiceOrigins` `:710-719` — mode-selected face per #763 owner ruling 2026-12-19 Q3; loud refusal `:755-759`); PP103 authoritative-AC verdict (`effectiveAc ?? targetAc`, null-AC tri-state `:775-776`); stash flip + popup update + ledger entry; `persistConvertedAttackHit` on a flipped conversion (`:915-917`, #763 follow-on 1 — the stale hit:false records fixed so after-hit riders don't deny a converted hit). A standing miss stays a miss; a flipped popup commits damage through its own Done button (the Stroke of Luck / Boon of Combat Prowess precedent).
5. **Hook-lane twin** — the pipeline rider modal on a miss popup: `attackRollRiders.js:34-46` miss branch (isMiss:true prompt stamp) → `AttackRiderManeuverPrompt` (miss-mode header, `src/components/char-sheet/modals/AttackRiderManeuverPrompt.jsx:4-91`) → `handleAttackRiderManeuverUse` re-gate `useAttackDamageResolution.js:1385` (`hit===false && isCrit!==true && isAutoMiss!==true && effect==='attack_roll_bonus'`) → `resolveHookLanePrecisionConversion` (`:848-860`, #788 extraction) — same adjudication + record rewrite + explicit resume under the `conversion.hit === true` gate.
6. **Manual modal lane** — `src/hooks/combat/useCombatSuperiorityModal.js:133-174` `handlePrecisionAttack`: re-resolves from `lastAttackRoll` (d20/targetAc legs keep unknown AC away from raw >=, PP39), updates both records, logs the ledger entry, rolls damage on a hit via `rollPrecisionAttackDamage` with the Class A damageType guard (`:105-108` — loud refusal, zero fabricated writes).

### 3b. The "doubly dead" claims re-verified at current bytes — BOTH FALSE/CONSUMED

- **"No pipeline-on-miss"** — the PP103 ruling explicitly ADDRESSED this: shape (b) is the popup-inline offer BECAUSE "the pipeline never runs on a miss; the miss stays a miss" (`useAttackDamageResolution.js:864-865`). The Done-press auto-damage commit is gated `if (e.detail.hit === false) return;` (`src/hooks/combat/useLoggedDiceRoll.js:39`) — every production pipeline entry (sheet `CharActions.jsx:305-308`, reactions `CharReactions.jsx:742-745`, special actions `CharSpecialActions.jsx:736`) flows through that gate. The miss lane is NOT the pipeline; it is the popup-inline offer + adjudication — shipped and wired (3a items 1-4). The `attackRollRiders.js:34-46` miss branch remains as a step-chain contract (unit-pinned, `attackRollRiders.test.js:155-186` — 'miss' routing + isMiss:true bytes); its hook-lane consumer is re-gated and live (3a item 5).
- **"No isMiss producer"** — two parts: (i) the popup-level `isMiss` dependency is RETIRED — the re-gate reads the popup's own adjudicated fields (`hit`/`isCrit`/`isAutoMiss`), never `popupHtmlData?.isMiss`; the old unsatisfiable gate `if (popupHtmlData?.isMiss && ...)` (at `b054e94b7^:712`) is gone. (ii) The prompt-payload `isMiss` stamp EXISTS at `attackRollRiders.js:38` (`isMiss: true` on the miss-channel prompt + modal props), consumed by `AttackRiderManeuverPrompt` (header/instruction text) and threaded via `CharActionModals.SecondaryModals.jsx:527`. Verified at current bytes: NO producer stamps `isMiss` on the popupHtml — and the lane no longer needs one.
- **"The false :652 comment rides the fate"** — CONSUMED. The lane's only false comment (verified: `git grep isMiss` at `b054e94b7^` over non-test src returns EXACTLY ONE comment hit — `useAttackDamageResolution.js:704` "…ctx.popupHtml (rolls/bonus/targetAc/isCrit/isMiss)" — the false `isMiss` tail, block at `:700-711`) was replaced by the PP103 landing with the honest correction comment now at `useAttackDamageResolution.js:1361-1384`, which explicitly retracts the false tail ("PP103 correction (owner ruling 2026-12-17 — REVIVE): this comment's old tail claimed the popup carries `isMiss` — FALSE: NO producer ever stamped it") and documents the re-gate. The current comment's claims re-verified true at current bytes (no popup isMiss producer; the only isMiss write rides the prompt payload, consumed by prompt text). Note: the audit's ":652" line-cite reflects the audit-time tree; at the last pre-fix bytes (`b054e94b7^`) the false comment sat at :700-711 — line drift across the SESSION-26 landing wave; the false COMMENT itself is unambiguously fixed.

### 3c. Feature user-visibility status

NOT the #26 wrong-UX class: the shipped surface (miss-popup offer button) DOES something real when pressed — the executor rolls + expends the real superiority die through the canonical lane, the conversion adjudicates on the popup's own dice vs its authoritative AC, the popup updates in place with honest arithmetic, and a flipped popup commits damage via Done. The pre-fix wrong-UX state (pressable surface, dead lane) ended with `b054e94b7`.

## 4. Timeline (git-verified)

| When | Event | Evidence |
|---|---|---|
| 2026-08-12 | rider step miss branch predates the module split | `git log -S "isMiss: true" -- attackRollRiders.js` → `33a8ba4f9` (the split); pre-split origin `89f898769` (2026-07-18) |
| 2026-10-08 | MN-014 fix: trigger inversion (offered on hits, never on miss) | `2b3baa6af` + `bug-precision-attack-trigger-inverted-never-on-miss.md` (deleted in that commit) |
| 2026-10-23 | run2#307 gate fix (popupHtmlData carrier) — carries the false isMiss tail | `d7a8a5364` |
| ~Dec 2026 | PP-audit #333: lane doubly dead at audit bytes (gate `popupHtmlData?.isMiss` unsatisfiable + pipeline never runs on miss) | `b054e94b7^:712` (the unsatisfiable gate) + `:700-711` (the false comment) |
| 2026-12-17 | **owner ruling PP103 = REVIVE** | `4bdcb6d42` / `82072a159` (first PP103 refs in history) |
| 2026-12-19 | **fix landed**: re-gate + shape (b) popup-inline offer + adjudication + test tiers | `b054e94b7` (stat: useAttackDamageResolution.js +181, DiceRollResult.missManeuver.test.jsx +98 new, useAttackDamageResolution.missManeuver.test.js +220 new, useLoggedDiceRollAttack.js +49, mn014 test rework) |
| 2026-12-19 | follow-ons: #763 Q3 (mode-selected die + record rewrite), #788 :1104 (hook-lane twin) | in-code ruling cites `useAttackDamageResolution.js:693` / `:827` / `:903` |
| post-fix (uncommitted) | S151 queue line filed (stale — describes pre-fix state) | `git log -S "S151"` → NO commit; working-tree diff only |

## 5. Fix / retire / plan

**Zero source edits.** No file in the fence was touched; no pins changed. The verdict is a census-consumed close: the line's work was already adjudicated (owner PP103) and landed (`b054e94b7` + #763/#788 follow-ons), and the lane is verified functional at current bytes with its full test tier green.

The queue-line prune (consume S151 count-guarded, content-locate — NEVER trust the line key) belongs to the orchestrator's plan-file lane, outside this fixpass's edit fence. Recommended disposition text: "S151 → CLOSED CONSUMED — the PP103 owner ruling (2026-12-17 REVIVE) landed in b054e94b7 (2026-12-19) + follow-ons #763/#788; lane verified functional at current bytes at fixpass #1255 (book-verified both rulesets; 123/123 tests green); zero edits."

## 6. Pins

No pins touched (zero-edit verdict). The lane's pin inventory at current bytes — all PASSING, all pinning the POST-revive shape (no legacy-shape pins survive; the pre-fix pins were migrated by `b054e94b7` itself):
- `useAttackDamageResolution.missManeuver.test.js` — the standalone seam (entry guards, loud refusals, conversion arithmetic, record rewrite, refusal preservation).
- `DiceRollResult.missManeuver.test.jsx` — the popup surface (offer render, commit-through, latch-off after conversion).
- `useCombatSuperiorityModal.precision-attack.test.js` — the manual modal lane (re-resolve, damage-on-hit, still-miss popup).
- `attackRollRiders.test.js:155-186` — the step's hit/miss channel routing + isMiss:true bytes.
- `useAttackDamageResolution.mn014.test.js` — the hook-lane precision branch (fabricated-face refusals, AC-known/unknown faces).
- `combatSuperiorityQueries.mn014.test.js` / `.mn018.test.js` — the trigger router (Precision Attack offered on MISS only, never on hits).
- `useLoggedDiceRollAttack.test.js` — the `computeAvailableMissManeuvers` offer tier (b054e94b7 +116 lines).

Honest pin handling: none required — nothing was deleted or flipped.

## 7. RAW vitest numbers

Scoped run at current bytes (the lane's full test tier, 2026-12-23):

```
npx vitest run \
  src/components/char-sheet/useAttackDamageResolution.missManeuver.test.js \
  src/components/char-sheet/DiceRollResult.missManeuver.test.jsx \
  src/hooks/combat/useCombatSuperiorityModal.precision-attack.test.js \
  src/services/combat/steps/attackRollRiders.test.js \
  src/components/char-sheet/useAttackDamageResolution.mn014.test.js \
  src/services/automation/handlers/class-fighter-rogue/combatSuperiorityQueries.mn014.test.js \
  src/hooks/combat/useLoggedDiceRollAttack.test.js \
  src/components/char-sheet/useAttackDamageResolution.maneuvers.test.js

 Test Files  8 passed (8)
      Tests  123 passed (123)
   Duration  810ms
```

**8 files / 123 tests / 0 failures.** ESLint not run: zero files edited (zero-edit verdict).

## 8. Follow-ons (charter-triaged at filing)

- **F1 — queue-line prune (orchestrator, plan-file lane):** S151 is stale — consume it count-guarded per the disposition text in §5. NOT auto-dispatch code work; it is a plan-file bookkeeping edit (Cat-4 shape), outside every fixpass fence.
- **F2 — 5e maneuvers.json data gap (Class B census material → owner short-list):** the 5e ruleset ships NO maneuvers.json (`/data/maneuvers.json` absent; `combatSuperiorityUtils.js:209-210` documents the not-found-popup state). The 2014 Battle Master maneuver list exists only as feature-details HTML in `classes.json:6013`. A 5e Battle Master therefore cannot resolve ANY maneuver (Precision Attack included) through the automation lane. The book grants the feature in 2014 too — authoring a 5e maneuvers.json is a data-completeness build (book text is known: the classes.json details carry the 2014 list verbatim), but it is DATA-AUTHORITY territory (owner ruling required before `public/data/**` edits) and adjacent to S153. Recorded; NOT dispatched from this line.
- **F3 — S224 cross-reference (informational):** S224 (#1251 F3/F4, producerless-lane census) cites "the #333 Precision Attack pattern — revive/retire/status-quo" as precedent material. This record answers that pattern: the #333 line resolved as **revive — and the revive had already landed** (owner-ruled, fix-verified, zero edits). S224's own census (the attackRiderOptions lane + speed_reduction twin) is unaffected by this record's scope.
- **F4 — observation, no action:** the `attackRollRiders.js:34-46` miss branch's production reachability via the sheet auto-damage lane is gated (`useLoggedDiceRoll.js:39` hit===false early-return), consistent with the PP103 shape-(b) premise; the branch remains a unit-pinned step-chain contract with a live hook-lane consumer for any flow where the rider modal opens on a miss popup. Not a dead-lane finding (chain assembled + modal host wired at `CharActionModals.SecondaryModals.jsx:527`); if the orchestrator wants a reachability ruling, it rides the S224 census family, not S151.

## Fence compliance

- Edited files: NONE (zero-edit verdict — the revive verdict's fence clause "ONLY on the retire or bounded-revive verdicts" was not triggered; this is a census-consumed close).
- In-flight lanes untouched: d20RollComputation.js / giantAncestryTraits.js / counterSpellHandler.js / MassSuggestionModal.jsx (#1254) — not read-modified, never touched. #1253 read-only trace — unaffected.
- Campaign data: not touched (code-only lane; `public/data/**` read-only census only).
- Git: read-only inspection only (log/show/grep/diff).
