# Fixpass #1218 — S193 spellLevel sibling-tail family completion (Class C batch)

**Queue line:** S193 — spellLevel sibling-tail family completion [#1215 follow-ons 2+3+4+5] (Class C family batch, proven shape = #1215's refuseCorruptSkipPending guard)
**Date:** 2026-12-23 · **Fixpass:** #1218 · **Executor:** leaf subagent (no delegation) · **Git:** read-only
**Method:** verify-first content-grep at current bytes → per-face census (tail · N · consumers · game-value reach · arm-site stamps) → per-face verdict → guards ONLY for proven fabrications, reusing #1215's guard shape (validate-first `== null` + loud console.error + honest refusal before writes + tail retired behind the guard + healthy lane byte-identical).

## Locate (verify-first at current bytes)

| Named face | Exact path | Tail at current bytes |
|---|---|---|
| (a) two-stage siblings | `src/hooks/combat/useSpellMetamagicFlow/useTwoStageHandlers.js` | :113/:155/:187/:194/:220/:277/:324/:366 — 8× `pending.spellLevel \|\| 0` PRESENT |
| (a) custom siblings | `src/hooks/combat/useSpellMetamagicFlow/useCustomHandlers.js` | :62/:94/:151/:171/:212/:244/:276/:321/:355/:404/:408/:439/:467 — 13 faces PRESENT (7 row + 4 description + 1 rollback + 1 sentinel) |
| (a) simple siblings | `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js` | :281/:361/:374 — 3 faces PRESENT |
| (a) multi-target siblings | `src/hooks/combat/useSpellMetamagicFlow/useMultiTargetHandler.js` | :17/:43 — 2 faces PRESENT |
| (a) attack-metamagic siblings | `src/hooks/combat/useActionSpellMetamagic.js` | :169/:171/:178 (castNoSpellAttack, UNGUARDED) + :208/:261/:330 + :391/:394/:404 (all behind landed #1080 guards) |
| (b) faerieFire extras | `src/hooks/combat/spellGates.js` | :449 `spellLevel: spell.level \|\| 1` PRESENT |
| (c) adjacent `spell.level \|\| 0` | `src/hooks/combat/useSpellMetamagicGates.js` | :103/:120 (PW modal cast rows) + :380 (multiTarget arm) PRESENT |
| (d) landed #1080 guard | `src/hooks/combat/useSpellMetamagicGates.js` | :401-427 queueSorceryMetamagic guard PRESENT, UNPINNED (the #1215-noted gap) |

## Arm-site census (the #1215 method, applied to every face)

Every production arm site for the (a) family's pendings stamps a NUMERIC spellLevel:

- **makePending lanes** (spellGateHelpers.js:100-121): validate-first `spell.level == null` → console.error + **THROW** (landed #1080), then stamps `spellLevel: spell.level`. Gates: wardingBond/PfP/stoneSkin :106/:130/:142, greaterRestoration :370, enhanceAbility :488, barkskin :500, passWithoutTrace :633, PFEG :808, resistance :850, revivify :1085. Extras overrides: holyAura `spellLevel: 8` (literal — see follow-on 2), faerieFire `spell.level || 1` (face b).
- **RAW arms** (no makePending): multiTarget (useSpellMetamagicGates:377 — face c-380, UNGUARDED pre-fix), metamagic (:418 — guarded by the landed #1080 guard :409-412), magicMissile (spellGates:885 — **already guarded** :879-882, #1080 family; its pending carries no spellLevel at all). truePolymorph's path-spread (useComplexSpellHandlers:169) spreads a makePending'd pending — numeric preserved.
- **Production spell rows** into gateMetamagic: the sole entry threads the sheet spellbook row (CharActions/CharBonusActions/CharReactions — `playerStats.spellAbilities.spells` disk clones); ALL 735 disk rows author a level (both rulesets — #1110 census at spellGates.js:21; disk spot-check this pass: Faerie Fire lv1, Holy Aura lv8, Power Word Kill/Heal lv9).
- **Production `slotConsumed` stamps** (paid-leg gates): exactly 3 — useConfirmableFlow:299 (generic confirm), useTwoStageHandlers:68 (EA confirm), useCustomHandlers:144 (stoneSkin confirm). Everything else in the tree is test fixtures. Consequence: the two-stage/custom skip paid-legs are production-dead today (confirm clears the pending before/while paying) and test-rig reachable — the #1215 belt framing applies verbatim ("the skip-lane belt for any future arm path").
- **`attack.spellLevel` has ZERO production producers** (content-grep: the only stamper in the tree is the test fixture `useActionSpellMetamagic.test-utils.js:26 makeAttack`). Production attack rows spread the spellbook row (`level`, never `spellLevel`) — resolveActionSpellRow (CharActions.jsx:68) / buildBonusSpellAttackItem (CharBonusActions.jsx:342). The upcast picker rides `upcastLevel` (SpellDetailPopup:602), never `attack.spellLevel`.

## PER-FACE VERDICT TABLE

N = the value the tail launders missing/NaN faces into. "Reach" = does the laundered N reach game state (slot ledger / cast row / audit row / gate).

| # | Site | Tail | N | Consumers of the laundered value | Game-value reach | Arm-site stamps | Verdict |
|---|---|---|---|---|---|---|---|
| 1 | useTwoStageHandlers.js:113 (resistance 2014 save_bonus confirm row) | `pending.spellLevel \|\| 0` | 0 | addEntry type:'spell' cast row (chronicle) | LOG/chronicle | makePending :850 — numeric (resistance is a cantrip: legal 0 flows through `== null` and `\|\| 0` alike) | **CORRUPT-ONLY → GUARD** (save_bonus branch, before the clear) |
| 2 | useTwoStageHandlers.js:155 (resistance 2024 type-select confirm row) | same | 0 | cast row | LOG | same | **CORRUPT-ONLY → GUARD** (after the save_bonus misfire check) |
| 3 | useTwoStageHandlers.js:187 (resistance skip rollback) | same | 0 | rollbackSpellSlot → `spell_slots_level_0` +1 / free-cast resource | **SLOT LEDGER** | same; paid leg behind the slotConsumed gate (:185 — resistance never pays in production; rig-reachable) | **CORRUPT-ONLY → GUARD** (#1215 paid-leg placement) |
| 4 | useTwoStageHandlers.js:194 (resistance skip row) | same | 0 | cast row | LOG | same | **CORRUPT-ONLY → GUARD** (same seam as #3) |
| 5 | useTwoStageHandlers.js:220 (PFEG type-select confirm row) | same | 0 | cast row | LOG | makePending :808 — numeric | **CORRUPT-ONLY → GUARD** (before the clear) |
| 6 | useTwoStageHandlers.js:277 (PFEG skip row) | same | 0 | cast row | LOG | same; paid leg (:264 gate — PFEG's pay block never stamps slotConsumed → production-dead, rig-reachable) | **CORRUPT-ONLY → GUARD** (row wrapped; the unconditional dismiss still runs — dismiss-without-money-writes) |
| 7 | useTwoStageHandlers.js:324 (EA confirm row) | same | 0 | cast row | LOG | makePending :488 — numeric | **CORRUPT-ONLY → GUARD** (after the no-target park, before the clear) |
| 8 | useTwoStageHandlers.js:366 (EA skip rollback) | same | 0 | rollbackSpellSlot → ledger | **SLOT LEDGER** | same; paid leg (:365 gate — EA stamps slotConsumed only at confirm :68, and confirm clears the pending → production-dead, rig-reachable) | **CORRUPT-ONLY → GUARD** (#1215 paid-leg placement) |
| 9 | useCustomHandlers.js:62/:94/:151/:439 (PfP/barkskin/stoneSkin/wardingBond ability_use descriptions) | `(modifiedSpell.level) \|\| pending.spellLevel \|\| 0` | 0 | addEntry ability_use description (audit) | LOG/audit | makePending-armed; the mid-chain `\|\| pending.spellLevel` is a sound resolution (paid level preferred, pending level fallback); the terminal `\|\| 0` fires only if BOTH are nullish — pending.spellLevel is numeric → terminal unreachable behind the confirm guard | **RETIRED terminal `\|\| 0`** (4×) behind the 5 confirm-entry guards; mid-chain kept |
| 10 | useCustomHandlers.js:171 (barkskin confirm row) | `pending.spellLevel \|\| 0` | 0 | cast row | LOG | makePending :500 — numeric | **CORRUPT-ONLY → GUARD** (entry, before the clear) |
| 11 | useCustomHandlers.js:212 (passWithoutTrace confirm row) | same | 0 | cast row | LOG | makePending :633 — numeric | **CORRUPT-ONLY → GUARD** |
| 12 | useCustomHandlers.js:244 (PwT share trigger `{ slotLevel: pending.spellLevel \|\| 0 }`) | same | 0 | triggerPrimalCompanionSpellShare metaCtx.slotLevel | none fabricated — the 0 is the service's DOCUMENTED sentinel | primalCompanionSpellShareService.js:50-58: "`\|\|` (not `??`) keeps the useCustomHandlers.js 'slotLevel: pending.spellLevel \|\| 0' sentinel falling through to spell.level" + #1396 loud console.error+throw backstop (:55-58); behaviorally inert either way (the service's `\|\|` treats 0 and nullish identically → spell.level) | **KEEP-WITH-EVIDENCE** — pinned-intentional contract (Class A exclusion); reported |
| 13 | useCustomHandlers.js:276 (PfP confirm row) | `pending.spellLevel \|\| 0` | 0 | cast row | LOG | makePending :130 — numeric | **CORRUPT-ONLY → GUARD** |
| 14 | useCustomHandlers.js:321 (PfP skip row) | same | 0 | cast row | LOG | same; paid leg (:310 gate — SP-095 pays at confirm; production-dead, rig-reachable) | **CORRUPT-ONLY → GUARD** (row wrapped; dismiss still runs) |
| 15 | useCustomHandlers.js:355 (stoneSkin confirm row) | same | 0 | cast row | LOG | makePending :142 — numeric | **CORRUPT-ONLY → GUARD** (after the no-target park, BEFORE the Diamond Dust leg — the guard also protects the consumeMaterial disk write) |
| 16 | useCustomHandlers.js:404 (stoneSkin skip row) | same | 0 | cast row | LOG | same; paid leg (:396 gate — rig-reachable) | **CORRUPT-ONLY → GUARD** (pair wrapped) |
| 17 | useCustomHandlers.js:408 (stoneSkin skip rollback) | same | 0 | rollbackSpellSlot → ledger | **SLOT LEDGER** | same | **CORRUPT-ONLY → GUARD** (same seam as #16) |
| 18 | useCustomHandlers.js:467 (wardingBond confirm row) | `pending.spellLevel \|\| 0` | 0 | cast row | LOG | makePending :106 — numeric | **CORRUPT-ONLY → GUARD** (after the no-target park, before the clear) |
| 19 | useSimpleSpellHandlers.js:281 (runRevivify refusal rollback) | `pending.spellLevel \|\| 0` | 0 | rollbackSpellSlot → `spell_slots_level_0` +1 (revivify is NOT free-cast; the `available >= 0` admission credits from nothing) | **SLOT LEDGER** | makePending :1085 — numeric; the generic confirm guard (refuseCorruptConfirmPending) checks metaCtx.slotLevel+spellLevel — a pending with slotLevel set + spellLevel nullish would pass THAT guard but launders here; un-armable via makePending (belt) | **CORRUPT-ONLY → GUARD** (refund wrapped; castRefused + popup legs unchanged — the refusal itself stands) |
| 20 | useSimpleSpellHandlers.js:361 (greaterRestoration no-effect slotKey) | `spell_slots_level_${pending.spellLevel \|\| 0}` | 0 | getRuntimeValue/setRuntimeValue slot credit (greaterRestoration IS free-cast → incrementFreeCastResource at level 0) | **SLOT LEDGER** | makePending :370 — numeric; paid leg behind the slotConsumed gate (:360) | **CORRUPT-ONLY → GUARD** (#1215 paid-leg placement — dismiss already ran) |
| 21 | useSimpleSpellHandlers.js:374 (greaterRestoration no-effect row) | `pending.spellLevel \|\| 0` | 0 | cast row | LOG | same | **CORRUPT-ONLY → GUARD** (same seam as #20) |
| 22 | useMultiTargetHandler.js:17 (confirm row) | `pending.spellLevel \|\| 0` | 0 | cast row | LOG | pending RAW-armed at useSpellMetamagicGates:377 (face c-23 — now guarded → numeric guaranteed); belt per #1215 precedent | **CORRUPT-ONLY → GUARD** (belt, before the clear) |
| 23 | useMultiTargetHandler.js:43 (skip row) | same | 0 | cast row | LOG | same | **CORRUPT-ONLY → GUARD** (belt) |
| 24 | useActionSpellMetamagic.js:169/:171/:178 (castNoSpellAttack ×3) | `attack.spellLevel \|\| 0` | 0 | isFreeCastAuthorized(level) + prepareSpellCast(level → cantrip branch: skips payment AND concentration) + executeSpellCast(level → damage ladder) | would-be YES — **but see verdict** | **ZERO production producers stamp `attack.spellLevel`** (grep-proven; only the test fixture makeAttack). The tail fires on EVERY production row reaching the lane — not corrupt-only. The lane's door (CharBonusActions:312 saveDc attacks-list rows → resolveSpellDamage → `!spell` branch) is wired + tested; a #1215-style guard would refuse every legitimate row (automationCollector precedent: "a guard would refuse the only legitimate row") | **REPORT — owner short-list** (semantics/design question, hard gates 3/4: what level SHOULD a no-spellbook feature attack cast at? Level 0 = the cantrip/free-feature shape the lane produces today; changing it is a behavior change not derivable from an existing ruling). NO EDIT. |
| 25 | useActionSpellMetamagic.js:208/:261/:330 (`attack.spellLevel \|\| spell.level` ×3) | resolution chain | — | cast sizing | — | landed #1080 guards precede each (:204/:257/:326 — `attack.spellLevel == null && spell.level == null` → loud refusal); attack.spellLevel is test-fixture-only in production → spell.level is the effective, guarded face | **CONSUMED** — report. |
| 26 | useActionSpellMetamagic.js:391/:394/:404 (`spell.level \|\| 0` ×3, queueSpellAttackMetamagic) | same | 0 | pending spellLevel / psionicCost / confirm executeSpellCast level | — | landed :372 guard (`spell.level == null` → refusal) precedes all three; post-guard `\|\| 0` is inert (0→0 identical; NaN unreachable from disk); the :364-371 comment documents the coverage | **CONSUMED** — report. Observation: the comment says "retired" while the bytes retain the inert post-guard tails — Class E dead-stamp cleanup candidate (follow-on 3). |
| 27 | spellGates.js:449 (faerieFire extras override) | `spellLevel: spell.level \|\| 1` | 1 | overrides makePending's base stamp → pending.spellLevel → generic confirm cast row (paidSpellLevel) + generic skip refund resolution | LOG row + refund key — **but zero healthy function**: Faerie Fire is lv1 on disk in BOTH rulesets (verified), so the override was byte-identical to the validated base stamp on every healthy row; makePending's `== null` validation THROWS on nullish before the extras spread → the only reachable fire launders a corrupt level-0/NaN row to a fabricated 1. The lane's downstream service already refuses a missing level loudly (faerieFireService slotFor — pinned faerieFireService.test.js:136-138). #1110 law: "the row is the sole author — no lane may author ANY face (a book-true default is still a fabrication)" | **PROVEN FABRICATION → RETIRE the override** (the validated base stamp stands; healthy byte-identical; a corrupt level-0 row would honestly stamp 0 = the row's truth). NO guard: no honest validate-first condition exists beyond makePending's already-landed throw — a `=== 0` refusal would hardcode the book level into the gate (data-authority violation) → follow-on 4 (owner). |
| 28 | useSpellMetamagicGates.js:380 (multiTarget arm) | `spellLevel: spell.level \|\| 0` | 0 | pending.spellLevel → useMultiTargetHandler rows + display props | LOG (via pending) | RAW arm — no makePending validation; production rows are disk-cloned spellbook rows (all author level) → corrupt-only | **CORRUPT-ONLY → GUARD at handleMultiTargetGate top** (validate-first `spell.level == null` → console.error → `return true` — refuse before modal/arm, no pending, zero writes; mirrors the queueSorceryMetamagic landed twin in the same file) + **RETIRED tail** |
| 29 | useSpellMetamagicGates.js:103/:120 (Power Word modal cast rows ×2) | `spell.level \|\| 0` | 0 | addEntry type:'spell' rows (confirm + skip faces of the modal) | LOG | same RAW class; PW rows are lv9 on disk (verified) → corrupt-only; the modal opens ONLY from handleMultiTargetGate's PW branch (:391) → covered by face #28's guard | **CORRUPT-ONLY → RETIRE both tails** behind the #28 guard |

## Fixes (shipped)

**Production (6 files):**

1. **useTwoStageHandlers.js** — module-level `refuseCorruptPendingSpellLevel(pending, seam)` (validate-first `pending.spellLevel == null` — a legal level 0, i.e. Resistance's own cantrip pending, flows through; loud console.error naming the defect + the corrupt pending; honest refusal) — #1215's refuseCorruptSkipPending shape. 7 call sites: resistance save_bonus branch, resistance type-select (after the misfire check), resistance skip (after the slotConsumed gate), PFEG type-select (before the clear), PFEG skip (row wrapped — dismiss still runs), EA confirm (after the no-target park, before the clear), EA skip (after the slotConsumed gate). 8 tails retired → bare `pending.spellLevel`.
2. **useCustomHandlers.js** — same helper (docblock names the :244 sentinel exclusion). 7 call sites: 5 confirm entries (barkskin/PwT/PfP before the clear; stoneSkin after the no-target park and BEFORE the Diamond Dust leg; wardingBond after the no-target park) + 2 skip paid legs (PfP/stoneSkin — row/refund wrapped, dismiss still runs). 7 row tails + 4 description terminal `|| 0` retired; the :244 sentinel KEPT (keep-with-evidence).
3. **useSimpleSpellHandlers.js** — same helper. 2 call sites: runRevivify refusal refund (wrapped — castRefused + popup legs unchanged), refundGreaterRestorationNoEffects (after the slotConsumed gate — #1215 paid-leg placement). 3 tails retired.
4. **useMultiTargetHandler.js** — same helper. 2 call sites (confirm + skip, before the clear). 2 tails retired.
5. **useSpellMetamagicGates.js** — validate-first guard at handleMultiTargetGate top (first statement — a corrupt row refuses regardless of targets; `return true` = refused at the gate's door, the queueSorceryMetamagic family shape). 3 tails retired (:103/:120/:380 → bare `spell.level`).
6. **spellGates.js** — gateFaerieFire: the `spellLevel: spell.level || 1` extras override DELETED (retirement comment in place, family idiom). The #1188/#1206 landed gate faces are byte-untouched (diff audited — the only spellGates hunk this pass is gateFaerieFire).

**Behavior proof (healthy lane byte-identical):** every guard passes for every reachable pending (numeric spellLevel — makePending-validated or arm-guarded; a legal level 0 flows through `== null` — pinned by the resistance cantrip fixtures `spellLevel: 0` and spellConfirm's Word of Radiance lv0 row, both green). Every retired tail was terminal for numeric pendings (`N || 0` = N for all numeric N ≥ 0), so rows/refunds resolve to the same values as before.

## The bonus pins (d — the landed #1080 metamagic guard, useSpellMetamagicGates:401-427)

`useSpellMetamagicFlow.gate-sorcerer.test.js` — the file that owns the Sorcerer branch of gateMetamagic (its header says so) and already pins the guard's two healthy faces (level default :176-188; metaCtx.slotLevel precedence :191-200). New describe "Sorcerer gate: corrupt-row slot-level guard" completes the family:

1. **Corrupt refusal (strongest form):** a row with all three guarded faces nullish (`{ name: 'Fireball', casting_time }` — no level, no baseLevel, no metaCtx.slotLevel) → console.error pinned with BOTH family message fragments ('refusing the sorcery metamagic picker' + 'slot level is missing'), `pendingMetamagic` null (refusal-before-cfSetPending proof), onExecute never called.
2. **Third-face sufficiency:** a baseLevel-only row (no level) passes the guard → `pendingMetamagic.spellLevel` resolves to baseLevel (3) — the one of the three guarded faces no existing pin covered.

The family idiom (#1215 follow-on 4: "the family idiom pins console messages everywhere else") is satisfied — the console message is now pinned.

## Pins flipped / added

- **Flipped: NONE.** Census found no test pinning the laundering: every fixture in the affected lanes arms a NUMERIC spellLevel (verified by grepping `spellLevel` across the lane test files — resistance's `spellLevel: 0` fixtures are the legal cantrip face, untouched by `== null`; spellConfirm's Word of Radiance lv0 roster row likewise). Nothing deleted.
- **Added: 12** across 6 test files (2 new):
  - `useSpellMetamagicFlow.spellConfirm.test.js` (+1): corrupt row (no level) refuses the multi-target lane LOUDLY at the gate — no pending, no row (the face-#28 arm guard, host-level).
  - `useSpellMetamagicFlow.gate-sorcerer.test.js` (+2): the bonus pins above.
  - `useSpellMetamagicFlow/useTwoStageHandlers.resistance.test.js` (+2): type-select refuses LOUDLY (zero writes, pending stays armed, stage stays 'target'); skip paid-leg refuses the refund pair LOUDLY (no rollback, no row; the dismiss still runs — dismiss-without-money-writes).
  - `useSpellMetamagicFlow/useCustomHandlers.stoneSkin.test.js` (+2): confirm refuses LOUDLY before the dust leg (no consumeMaterial, no slot writes, pending armed); skip paid-leg refuses the refund pair LOUDLY (no row, no rollback, dismiss still runs). + the `rollbackSpellSlot` import (the file's mock existed; the assertion import was missing).
  - `useSpellMetamagicFlow/useSimpleSpellHandlers.corrupt-pending.test.js` (NEW, +2): runRevivify refusal refund refuses LOUDLY (zero ledger writes; castRefused + popup legs unchanged); refundGreaterRestorationNoEffects paid-leg refuses LOUDLY (no free-cast credit, no row; dismiss still runs). Pure-factory harness (the bless-bane-sp011 recipe — alias for the rules-of-hooks lint).
  - `useSpellMetamagicFlow/useMultiTargetHandler.test.js` (NEW, +3): healthy confirm control (retired-tail byte-identity — roster row at the pending level, metaCtx threading, clears); confirm + skip corrupt belt refusals (no row, no execute, pending stays armed).

## RAW vitest numbers

```
Wave 1 (new pins + directly-edited lanes):
  npx vitest run useMultiTargetHandler, useSimpleSpellHandlers.corrupt-pending,
                 useTwoStageHandlers.resistance, useCustomHandlers.stoneSkin,
                 useSpellMetamagicFlow.gate-sorcerer, useSpellMetamagicFlow.spellConfirm
  → Test Files 6 passed (6) · Tests 49 passed (49) · Duration 866ms

Wave 2a (two-stage/custom/simple/revivify/special-paths/confirmable-flow controls):
  22 files (useTwoStageHandlers.{protectionFromEnergy,enhanceAbility,enhanceAbility.pay},
  useCustomHandlers.{barkskin,passWithoutTrace,protectionFromPoison,wardingBond},
  useSimpleSpellHandlers.{one-cast-row,bless-bane-sp011,confirm-targets-sweep,
  cla033-rider-stamps,animalFriendship,foresight-sp052,auraOfVitality-cast-log,
  cla107-hex-ability}, revivifyRefusal, special-paths{,.rollback,.animal-polymorph},
  useConfirmableFlow.{skip-paid-gate,double-press,unpaid-confirm})
  → Test Files 22 passed (22) · Tests 192 passed (192) · Duration 1.41s

Wave 2b (spellGates×12 + useSpellMetamagicGates×11 + #1080 lanes + confirmable-flow×2):
  → Test Files 27 passed (27) · Tests 166 passed (166) · Duration 1.51s

Wave 2c (host-flow lanes): 21 files → 161 passed · 1.42s;
  + metamagic-handler.psionic (subfolder) + complex-handlers.spells: 2 files → 20 passed · 531ms

Final controls (useActionSpellMetamagic.skip, sp075-magicMissile-upcast,
  cla086-upcast-slot, sp127-aid-upcast-slot): 4 files → 12 passed · 796ms

Post-lint-fix re-verify: useSimpleSpellHandlers.corrupt-pending → 1 file → 2 passed · 686ms

eslint (12 files: 6 production + 6 test) --max-warnings 0 → LINT_CLEAN (exit 0)
  (one iteration: rules-of-hooks on the new factory harness — fixed with the
  bless-bane alias recipe; re-verified clean + green)
```

Scoped per discipline — full suite NOT run. Controls confirmed green: #1215's landed guard pins (skip-paid-gate :102-153 + the corrupt belt pin), the skip-paid-gate lane, #1188's gate pins (spellGates.* suite incl. stoneskin-routing/wardingBond/mageArmor/hex), #1080's lanes (useActionSpellMetamagic ×3 + makePending's guard untouched), the PW modal pins (powerWordSlots/powerWordKillSlots/powerWordSkipLatch). No timers added (no-timers guard untouched). No data file edited (public/data read-only census only — Faerie Fire lv1 / Holy Aura lv8 / PW lv9 verified in both rulesets). No campaign data touched (code-only lane; test-campaign not needed). Git read-only throughout.

## Follow-ons (report — DON'T touch)

1. **castNoSpellAttack semantics question → OWNER SHORT-LIST (hard gates 3/4).** useActionSpellMetamagic.js:169/:171/:178 — `attack.spellLevel` has ZERO production producers (the tail fires on every row reaching the lane; a guard would refuse every legitimate row — the automationCollector exclusion). The lane casts no-spellbook feature attacks (wired door: CharBonusActions:312 saveDc attacks-list rows; tested) at level 0 = cantrip branch (free, no payment, no concentration; character-level damage ladder via execution/index.js:75). Is that the intended shape for feature attacks, or should the row's own `level` face (when present) size the cast? A behavior change not derivable from an existing ruling — owner call. NOT this batch.
2. **holyAura `spellLevel: 8` literal override (spellGates.js:433).** Lane-authored duplicate of the row's level (disk lv8 both rulesets — verified) — the same fabrication class as the retired faerieFire override on corrupt shapes (a level-0 row would launder to 8), but it is a literal (not a `|| N` tail) and not a named queue face. #1110-law candidate for the same retirement — orchestrator/owner call. NOT touched.
3. **Class E dead-stamp candidate: useActionSpellMetamagic.js:391/:394/:404.** The :364-371 comment claims the three `spell.level || 0` tails are "retired" while the bytes retain them — inert behind the :372 guard (0→0 identical; NaN unreachable from disk). Verify-trace at the 100%-sure bar then DELETE (Class E). NOT this batch (the queue's named faces there are the `attack.spellLevel || …` set).
4. **Level-0 non-cantrip row semantics (faerieFire follow-on).** Post-retirement, a corrupt level-0 row for a non-cantrip spell would honestly stamp 0 (the row is the author) and ride the cantrip branch (free cast). If such a row ever appears on disk it is a Class B data error (book: Faerie Fire lv1) — fix the JSON, not the code. An app-level refusal of level-0 non-cantrip rows would hardcode book levels into gates (data-authority violation) — semantics question if the owner wants one. NOT this batch.
5. **Fixture-hygiene observation (discovered during the census, out of fence).** useSimpleSpellHandlers.bless-bane-sp011.test.js:42 mocks `'../../useConfirmableFlow.js'` — an unresolvable path from the test's directory (useConfirmableFlow.js is at `../`); the mock is a latent non-match, harmless there only because rollbackSpellSlot is never asserted in that file. The new corrupt-pending file uses the resolved path (`../useConfirmableFlow.js`) and a real import. Cleanup candidate for a fixture pass.
6. **Adjacent faces classified, not guarded (census-completeness):** useComplexSpellHandlers.js:203 (`pending.spellLevel || pending.spell.level` — resolution chain behind the landed :195-198 guard — CONSUMED); :253 (`spell.level || 1` — inert behind the spellGates:879 MM gate guard — CONSUMED); component display props reading `pending.spellLevel || 0` (CharActionSpellPopups:108, SpellTargetPopups:65/:77/:91, CharBonusActions:84, CharReactions:1555 — display-only, zero game-state reach; fed by guarded/validated arms — reported, not adjudicated).
7. **In-flight lanes untouched per fence:** #1216 (openHandTechnique + spellThief), #1217 (signatureSpellsHandler + classes.json), #1219 (regenerate ladder — the runRegenerate spec in useSimpleSpellHandlers is byte-untouched; this pass's edits there are the helper + runRevivify + refundGreaterRestorationNoEffects only). The pre-existing working-tree modifications from concurrent passes (MonsterCardHelpers, ConditionEffectBadges, handleAoeDamage, etc.) are not this pass's work and were not touched.

## Files touched (fence audit)

- `src/hooks/combat/useSpellMetamagicFlow/useTwoStageHandlers.js` — helper + 7 guards + 8 tail retirements.
- `src/hooks/combat/useSpellMetamagicFlow/useCustomHandlers.js` — helper + 7 guards + 11 tail retirements (sentinel kept).
- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js` — helper + 2 guards + 3 tail retirements.
- `src/hooks/combat/useSpellMetamagicFlow/useMultiTargetHandler.js` — helper + 2 guards + 2 tail retirements.
- `src/hooks/combat/useSpellMetamagicGates.js` — handleMultiTargetGate guard + 3 tail retirements.
- `src/hooks/combat/spellGates.js` — gateFaerieFire override retirement ONLY (the #1188/#1206 landed faces byte-identical — diff audited).
- `src/hooks/combat/useSpellMetamagicFlow/useMultiTargetHandler.test.js` (NEW) — 3 pins.
- `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.corrupt-pending.test.js` (NEW) — 2 pins.
- `src/hooks/combat/useSpellMetamagicFlow/useTwoStageHandlers.resistance.test.js` — +2 pins.
- `src/hooks/combat/useSpellMetamagicFlow/useCustomHandlers.stoneSkin.test.js` — +2 pins + 1 import.
- `src/hooks/combat/useSpellMetamagicFlow.gate-sorcerer.test.js` — +2 bonus pins.
- `src/hooks/combat/useSpellMetamagicFlow.spellConfirm.test.js` — +1 arm-guard pin.
- No other file edited. `.opencode/plans/test-maintain-bugs.md` / `test-maintain-gated.md` queue-line updates are the orchestrator's lane, not touched here.