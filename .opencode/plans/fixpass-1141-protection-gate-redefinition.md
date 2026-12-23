# fixpass #1141 — S78: Protection-lane book-true gate redefinition (OWNER-RULED #10→(b))

**Executor:** leaf (fixpass #1141, REMOTE). **Date:** 2026-12-22.
**Queue line:** test-maintain-bugs.md:88 (S78). **Ruling:** test-maintain-gated.md item-10 block + FINAL RULINGS stamp (#10→(b)).
**Fence:** reactionDebuffHandler.js + tests · rules-fightingStyles.js + tests · automationInfoBuilder/reaction.js (:155-area tail only) · public/data/2024/feats.json (Protection row ONLY, markers-only) · this plan file. All fences respected — the other files in `git diff --stat` belong to the in-flight #1137/#1138/#1139/#1140 lanes (verified untouched by this pass).

---

## 1. Multi-source book verification (MANDATORY, web — recorded per the dispatch)

### 2014 Protection fighting style (PHB 2014, Fighter class feature)
> "When a creature you can see attacks a target other than you that is within 5 feet of you, you can use your reaction to impose disadvantage on the attack roll. You must be wielding a shield."

Cites (5 independent):
- dnd5e.wikidot.com/fighter (Fighter → Fighting Style → Protection (PHB))
- roll20.net/compendium/dnd5e/Fighting%20Style%20-%20Protection
- farreachco.com/dnd/5e/srd/features/fighter-fighting-style-protection
- pocketdm.com.br/classes/fighter/fighting-styles
- brandesstoddard.com/2016/03/dd-5e-the-protection-fighting-style/ (+ r/dndnext, giantitp.com, rpg.stackexchange.com/questions/159674 as forum corroborations)

### 2024 Protection feat (PHB 2024 — "Fighting Style Feat", Prerequisite: Fighting Style Feature)
> "When a creature you can see attacks a target other than you that is within 5 feet of you, you can take a Reaction to interpose your Shield if you're holding one. You impose Disadvantage on the triggering attack roll and all other attack rolls against the target until the start of your next turn if you remain within 5 feet of the target."

Cites (4 independent):
- dnd2024.wikidot.com/feat:protection (fetched verbatim; "Source: Player's Handbook"; tag `fightingstylefeat`)
- aideedd.org/feat/protection ("Protection Fighting Style Feat (Prerequisite: Fighting Style Feature) …")
- enworld.org/threads/did-protection-fighting-style-just-become-shield-wall-for-warrior-types.707067/
- onyx5e.com/en/reference/feats/protection/

### 2024 "fighting style" vs feat — resolution
The 2024 rules have NO separate Protection fighting-style class-feature text: the 2024 class feature "Fighting Style" grants **a Fighting Style feat of your choice** (app's own 2024/classes.json:4509-4510 Fighter row: "You have honed your martial prowess and gain a Fighting Style feat of your choice"; dnd2024.wikidot.com `fightingstylefeat` tag list = Blind Fighting/Defense/Dueling/GWF/Interception/Pack/Prone/**Protection**/Thrown Weapon/Two Weapon/Unarmed). The app's 2024 synth description (rules-fightingStyles.js applyFightingStyleReactions2024) matches the 2024 PHB **feat** text VERBATIM — book-true, unchanged by this pass (description bytes untouched; only the `range` field + provenance comment were added).

### The book trigger (both editions) — the bug's basis, confirmed
"**attacks a target other than you that is within 5 feet of you**" — the 5-foot condition attaches to the **ATTACKED ALLY's proximity to the holder**. The attacker's distance is NOT part of the trigger. The pre-pass gate measured holder↔ATTACKER — wrong in BOTH directions (distant attacker → nearby ally: no trigger [book-wrong]; nearby attacker → distant ally: trigger [book-wrong, inverted]). Dispatch bug description CONFIRMED against multi-source book text.

---

## 2. Feature enumeration (what routes through the face — feature-correctness decision)

`handleAttacksVsAlly` is reached ONLY via `EFFECT_ROUTES['disadvantage_on_attacks_vs_ally']` (reactionDebuffHandler.js:1050-area). Census of EVERY producer of that effect (grep `disadvantage_on_attacks_vs_ally` repo-wide):

| Producer | Kind | Range authorship pre-pass | Book semantics |
|---|---|---|---|
| Protection fighting style — 5e synth (rules-fightingStyles.js applyFightingStyleReactions5e) | code-built reaction row | NONE (rode the `: 5` leg) | ally-proximity trigger (2014 PHB) |
| Protection fighting style — 2024 synth (applyFightingStyleReactions2024) | code-built reaction row | NONE (rode the `: 5` leg) | ally-proximity trigger (2024 PHB feat text) |
| 2024 Protection feat benefit "Shield Interposition" (2024/feats.json:2365-area) | disk row → collector → press lane | NONE (rode the `: 5` leg; builder tail never press-reachable — §6 F6) | ally-proximity trigger (2024 PHB) |

**All three share IDENTICAL book-true semantics** (same trigger sentence, same 5-ft ally-proximity condition) → the redefinition is feature-correct blanket for this face; **no divergence split needed**.

Sibling faces in the same file (NOT shared with handleAttacksVsAlly — byte-identical controls):
- `handleWardingFlare` (effect `disadvantage_on_attack_roll` — Warding Flare 2024): trigger semantics DIFFER and are **attacker-distance** (2024: "when a creature that you can see within 30 feet of yourself makes an attack roll") — its `wardingFlareRangeGate` measures holder↔ATTACKER, which is BOOK-TRUE for that feature. Untouched; #1122's landed authorship ('30 ft') intact. The old shared-gate confusion could not occur — Warding Flare never routed through handleAttacksVsAlly.
- `handleTeleportAndSlow` (effect `teleport_and_slow` — Branches of the Tree): untouched.
- `handleBardicRoll` (DEFAULT_EFFECT_ROUTE — Cutting Words 5e/2024): untouched (its `bardicRangeRefusal` `|| 60` tail is the bardic lane's own face — out of the ruling's named pair, left as-is).

Full `reaction_debuff` census (builder consumers): Cutting Words 5e (classes.json:1478, '60 ft') · Cutting Words 2024 (2024/classes.json:2034, '60 ft') · Warding Flare 2024 (2024/classes.json:2879, '30 ft' — #1122) · Branches of the Tree (2024/classes.json:1070, '30 ft') · Protection feat (feats.json — #1141 authors '5 ft'). **Every healthy producer authors range post-pass** → both retired tails are corrupt-only.

---

## 3. Verify-first re-derivation (drifted cites — read what IS)

- Handler gate: was reactionDebuffHandler.js:612 (`auto.range ? parseInt(...) || 5 : 5` + `isWithinRange(playerName, lastAttackerName, rangeFt)`) — #1115/#1122/#1125 landed around it; re-derived at current bytes (:603-656 pre-edit).
- Builder tail: automationInfoBuilder/reaction.js:155 (`range: auto.range || '60_ft'`) — confirmed at current bytes (:140-160 handler).
- Synth: rules-fightingStyles.js :43/:72 per #1125 — re-derived: 5e synth automation :43-51, 2024 synth :72-80 (pre-edit).
- feats.json Protection row: #1125 identified feats.json[47] 'Shield Interposition' — re-derived at :2360-2373 (benefit name 'Shield Interposition', feat name 'Protection', type 'Fighting Style Feat').
- #1122 Warding Flare authorship: 2024/classes.json:2879 row authors `range: "30 ft"` — confirmed present (control intact).
- Attack record carries the ally identity: `findLastAttack` → `{ attackEvent: { rollType, d20, bonus, targetName, … }, attackerName, … }` — `attackEvent.targetName` = the attacked ALLY, `playerName` = holder. **No upstream plumbing needed** (dispatch VERIFY-FIRST clause satisfied).

---

## 4. Implementation (ruling order: author rows → redefine gate → retire BOTH fallbacks together)

### Step 1 — AUTHOR the range on the rows
1. **rules-fightingStyles.js** — both Protection synths gain `range: '5_ft'` (after `trigger`, mirroring the file's Interception sibling key order + value idiom) with a provenance comment + book cite each. Descriptions BYTE-IDENTICAL.
2. **public/data/2024/feats.json** — Protection feat benefit automation gains `"range": "5 ft"` (disk idiom: space form, matching Cutting Words `'60 ft'` / Warding Flare `'30 ft'`). Markers-only, +1 insertion. COLD DISK verified first: `lsof -nP -iTCP:80 -sTCP:LISTEN` → exit 1 (no listener). JSON VALID (node JSON.parse). Diff:
   ```diff
   @@ -2364,6 +2364,7 @@
            "automation": {
              "type": "reaction_debuff",
              "trigger": "creature_attacks_ally_within_5ft_while_holding_shield",
   +          "range": "5 ft",
              "effect": "disadvantage_on_attacks_vs_ally",
              "duration": "until_start_of_next_turn",
              "requiresShield": true,
   ```
   String-form note (pin [3]): synth `'5_ft'` vs disk `'5 ft'` — the file's own dual idiom (synth Interception `'5_ft'` vs disk `'60 ft'`); `rangeToFeet` normalizes both (`_`→space) → both paths parse to **5** (AGREEMENT at the value level, which is what the gate measures).

### Step 2 — REDEFINE the gate (reactionDebuffHandler.js)
- New file-local resolver `resolveAttacksVsAllyRangeFeet(auto)` (mirrors `resolveTeleportRangeFeet` #1125 discipline: typeof-string + non-blank → real `rangeToFeet` → positive-finite finiteness; Infinity 'sight' faces refuse; out-of-line per the §45 hoist precedent).
- `handleAttacksVsAlly`: validate-first guard placed AFTER the preamble gate (trigger-existence first — the branches/wardingFlare placement law) and BEFORE the position/range channels. Corrupt face: loud `console.error` + `logFeatureRefusal(reason: 'range_missing')` (the branches/wardingFlare corrupt-range token REUSED — same face semantics) + popup "…carries no usable range. Nothing was spent." — PRE-SPEND (the spend lands in `handle()` only after a non-refused route return), zero writes.
- **The gate pair flips: `isWithinRange(playerName, defenderName, rangeFt)`** — holder↔ATTACKED-ALLY (the book's pair). Attacker distance is no longer part of the trigger. Refusal face/copy flip to the ALLY (`${defenderName} is out of range.` — row `why` + popup; fleet token 'out_of_range' REUSED). The `resolveMapPositions` 3-arg precheck stays (family idiom — wardingFlare/bardic share it; its `targetPos` leg is the holder's-combat-target proxy, inherited, not this lane's to redefine).
- `lastAttackerName` retained for its remaining consumer (`handleDisadvantageDebuff` attackerName — the triggering-roll simulation, which is attacker-side by design).

### Step 3 — RETIRE BOTH fabricated fallbacks (entangled pair, retired together, AFTER step 1+2)
1. **Handler `: 5` leg** — DELETED (replaced by the validate-first guard above).
2. **Builder `auto.range || '60_ft'`** (automationInfoBuilder/reaction.js reaction_debuff) — DELETED → the file's landed searing/beguiling idiom: `typeof string + non-blank` validation, declared rides verbatim (corrupt-but-declared strings ride to the handler's parse guard — builder seam guards absence, handler guards parseability), missing/falsy/non-string → honest `null` + console-only loudness (refusalLog.js:7-8 — the builder seam never writes refusal rows). Census comment records every healthy producer's authorship.

---

## 5. Continuation clause + visibility findings

### 2024 continuation clause: "You impose Disadvantage on the triggering attack roll and all other attack rolls against the target until the start of your next turn if you remain within 5 feet of the target."

| Clause part | Status today | Evidence |
|---|---|---|
| Disadvantage on the TRIGGERING attack roll | **ENCODED** ✓ | `handleDisadvantageDebuff` second-d20 simulation + HIT→MISS damage reversal (pinned: attacksVsAlly success leg, seed face 8) |
| ALL OTHER attack rolls against the target | **ENCODED** ✓ | `protection` te on the defender → conditionEffects.js:382 `bumpCount(effects, 'targetDisadvantageCount')` → forcedMode disadvantage on attacks against the target (consumer pinned: conditionEffectsCompute.test.js:160 `protection: { targetDisadvantageCount: 1 }`) |
| "until the start of your next turn" | duration STAMP present (`duration: 'until_start_of_next_turn'` on the te, upsert-table-pinned) but **NO enforcement clock** — the te never auto-expires. No generic sweeper consumes the duration text (only `expireWildMagicSurgeEffects` expires by duration string). The proven mechanism exists in-file: the wardingFlare sibling's `addExpiration({ rounds: undefined, expireOnCreatureName: playerName })` creature-anchored clock — BUT it fires at `currentRound > appliedRound` = the start of the holder's **next-ROUND** turn, strictly one turn late when the holder's turn comes later in the SAME round as the trigger. A strict same-round "start of your next turn" needs a turn-start watcher mechanism that does not exist for te durations. | §5.1 below |
| "if you remain within 5 feet of the target" | **NOT ENCODED** — no movement-watcher mechanism exists app-wide (no "while within X ft of target" seam for te grants). | feature-scale → owner |

**→ Both missing parts go to the OWNER SHORT-LIST (hard gates 3+4: semantics question — which seam enforces "start of your next turn"; feature-scale build — the movement condition).** The encoded parts are pinned (below). NOT built in this pass — the ruling's three implementation steps are the bounded deliverables; the continuation clause was "verify within scope" and the verification's missing legs are mechanism decisions, not bounded fixes.

### Visibility clause: "a creature you CAN SEE"
The app has NO per-creature visibility model for reaction triggers. `lineOfSightGate.js` is an enforcement-mode wall/door gate for RANGED attacks/casts (master switch `enforcement.lineOfSight`, default OFF) — not the holder's perception of the attacker. Warding Flare carries the SAME "you can see" clause and #1122 did not model it either (family-consistent). **→ REPORTED as an accepted limitation; NO visibility model fabricated (feature-scale → owner, per the dispatch).**

---

## 6. Follow-ons (triaged per the charter at filing time)

- **F1 — `auto.duration || 'until_start_of_next_turn'` tail (reactionDebuffHandler.js:690)** — **Class A (no-fallback guard)**, auto-dispatch material. The THIRD fallback tail in the same lane, NOT named by the ruling (which named exactly the two entangled range fallbacks) — left as-is for scope discipline. All three healthy producers declare `duration` → corrupt-only. Census + guard per the landed idiom at its turn.
- **F2 — continuation-clause duration clock (missing enforcement)** — **OWNER SHORT-LIST** (semantics: the creature-anchored clock's next-ROUND seam vs the book's next-TURN; whether to add the approximate clock or build a same-round watcher). Evidence in §5.
- **F3 — continuation-clause movement condition ("remain within 5 feet")** — **OWNER SHORT-LIST** (feature-scale: no movement-watcher mechanism exists). Evidence in §5.
- **F4 — visibility clause ("you can see")** — **accepted limitation, REPORT** (no mechanism; fabricating one = feature-scale). Warding Flare shares the clause (family-consistent).
- **F5 — builder `'protection'`-type tail (automationInfoBuilder/reaction.js:401 `range: auto.range || '5_ft'`)** — **Class A census candidate** (likely dead/inert): NO disk row carries automation `"type": "protection"` (grep-verified; the synths' automation type is `reaction_debuff`), so the 'protection' builder handler is test-only (pinned by protection.test.js #954). Out of the :155-area fence — census at its turn.
- **F6 — #1125 §5 [h] press-lane claim CORRECTED (informational)** — the gated.md record claimed the builder `'60_ft'` tail "gates the live feat press at 60 ft" via appendDynamicReactions. Lane trace (verify-first this pass): the feat press reads the **RAW** feats.json automation — `findProcessedAttackRider` (rules.js:121-131) matches ONLY `type === 'attack_rider'`, so the featEntry in `playerStats.reactions` keeps the raw automation, and `appendDynamicReactions` (CharReactions.jsx:91) SKIPS the builder row on the name collision ('Shield Interposition' present in both). **Both press lanes (synth + feat) rode the handler's `: 5` leg pre-pass; the builder tail was never press-reachable for this feat.** The retirement is still correct (the tail fabricated on the collector/display face AND masked corrupt rows from the handler guard — the #1111 masker lesson), but the "retiring [h] alone flips the feat lane 60→5 ft" entanglement concern was moot. No action — the ruling's deliverables are complete; recorded so future passes don't re-derive the false claim.

---

## 7. Pin flips (old → new, with evidence)

| Pin | Old | New | Evidence |
|---|---|---|---|
| attacksVsAlly.test.js fixture | attacker 'Goblin' === defender 'Goblin' (name collision MASKED the pair) | attacker 'Orc' (never measured) vs ally 'Goblin' (measured face) | the collision made every range pin pair-blind; the split makes a stale attacker-pair call ('Paladin','Orc',30) fail |
| attacksVsAlly.test.js SUCCESS_DESCRIPTION | 'Attacker: Goblin' | 'Attacker: Orc' | heal-reversal face stays 'Goblin' (defender) |
| attacksVsAlly refusal leg | 'attacker out of the 30_ft range' | 'the attacked ally out of the 30_ft range' | refused face = the ALLY (book-true); copy 'Goblin is out of range.' unchanged string, flipped semantics |
| attacksVsAlly range pins (×2 legs) | `toHaveBeenCalledWith('Paladin','Goblin',30)` + "checked against the ATTACKER" comment | EXACT-call census `mock.calls).toEqual([['Paladin','Goblin',30]])` + book-pair comments (pins [1]/[2]) | one call, the ally pair; the attacker never measured |
| attacksVsAlly NEW corrupt-range it.each (3 legs) | — | missing/blank/unparseable → console.error + 'range_missing' row + zero commits (pin [6]) | the retired `: 5` tail's absence pinned |
| attacksVsAlly beforeEach | bare `rangeToFeet: vi.fn()` | faithful scalar-band parse installed | the resolver parses via rangeToFeet; a bare vi.fn() would silently refuse every healthy leg |
| reaction.test.js BARE.reaction_debuff | `range: '60_ft'` | `range: null` | the retired tail's bare face = honest absence |
| reaction.test.js NEW dedicated test | — | declared verbatim+silent / missing+''+blank+non-string loud+null / corrupt-string verbatim / '60_ft' gone from every corrupt shape | the searing/beguiling idiom |
| rules-playerStats-fightingStyles-feats.test.js (×2) | Protection automation toMatchObject without range | + `range: '5_ft'` (both rulesets) | the synth's authorship pinned (pin [3] synth leg) |
| automationService.collection.test.js | bare 'Vicious Hit' reaction_debuff probe | + `range: '5_ft'` | post-retirement the bare probe would console.error; routing is range-blind (catalog pins type+name only) |

---

## 8. RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | reactionDebuffHandler.attacksVsAlly.test.js (post-migration) | 1 | 12 | 0 |
| 2 | src/services/automation/handlers/reactions/ (FULL family — all reactionDebuffHandler lanes incl. wardingFlare + disadvantage byte-identity controls, interception, etc.) | 27 | 517 | 0 |
| 3 | automationInfoBuilder/reaction.test.js + rules-playerStats-fightingStyles-feats.test.js + automationService.collection.test.js | 3 | 26 | 0 |
| 4 | feats.json census batch 1: classifyBucket.2024-audit · featRangeService · nameUtils · featFinder · featValidation.origin-feat-disk · getPreSelectedSpells · rulesetSwitchPreview · featBuffService.computeAllFeatBuffs.resilient · featureCategories2024 · automationCollector.grappler · **earlyReturns-generic (canary)** | 11 | 197 | 0 |
| 5 | feats.json census batch 2: featFinder.miss-log-dedupe · skillValidation-choice-sources · toolValidation.limits · toolValidation.parsing · restRules-constants.ft035-fey-touched · restRules-shortRest.ft046-inspiring-leader · featBuffService.computeFeatBuffs.5e · healingHandler.battleMedic · kitStabilizeHandler.diskRows | 9 | 118 | 0 |
| 6 | CharReactions.rendering.test.jsx (appendDynamicReactions host lane) | 1 | 4 | 0 |

- **Census total: 20 files / 315 tests — green, ZERO stale pins** (the edit adds one field to one row; no name/count/shape census consumes that field).
- **lint:** `npm run lint` — clean (zero warnings, `--max-warnings 0`).
- **no-timers guard:** `node .opencode/plans/no-timers-guard.mjs` — OK (53 sites, all benign UI categories; no new timers).
- Full suite NOT run (orchestrator checkpoint sweep — per the leaf clause).

## 9. Acceptance pins — disposition

- **[1] distant attacker → nearby ally TRIGGERS** ✓ pinned (upsert custom-duration leg: exact-call census proves the ally pair measured, attacker never; in-range answer proceeds).
- **[2] nearby attacker → distant ally NO trigger** ✓ pinned (out_of_range refusal leg: the ally's out-of-range answer alone refuses; attacker distance irrelevant).
- **[3] fighting-style + feat paths AGREE on range** ✓ both author 5 feet (synth '5_ft' pinned both rulesets; feat row '5 ft' authored — disk is the pin, diff §4); rangeToFeet normalizes both to 5.
- **[4] continuation clause book-true** — PARTIAL by necessity: encoded legs pinned (triggering-roll sim + te upsert + duration stamp + te consumer); the two missing legs (duration clock seam semantics, movement condition) are mechanism/feature decisions → **owner short-list F2/F3** (§5). Not satisfiable within scope; reported, not faked.
- **[5] byte-identity controls** ✓ Warding Flare + every other reaction_debuff feature unchanged — run 2 (27 files/517) green incl. the #1122 pins; the 'Hexing Retort' builder full-custom leg green.
- **[6] corrupt range-less row refuses loudly, zero fabricated writes** ✓ pinned (new 3-leg it.each: console.error + 'range_missing' row + zero te/spend/dice/heal).

## 10. Data-edit discipline record

- Targeted exact-string edit (unique trigger anchor grep-verified), markers-only (+1 insertion), JSON VALID, COLD DISK (lsof exit 1 pre-edit), exact diff in §4, book cite per authored field (2024 PHB Protection feat — §1).
- Post-edit census: every feats.json-consuming test file in the tree enumerated by grep and run scoped (§8 runs 4-5) — green, no migration needed.
