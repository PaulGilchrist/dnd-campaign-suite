# fixpass #1274 — 2014 Signature Spell grant completion (S242)

**Date:** 2026-12-23 · **Line:** S242 [#1217 RE-ADJUDICATED] · **Fixpass:** #1274
**Verdict: LANDED — both halves together (no half-grant).** Data: markers-only automation
block on the 2014 Wizard lv20 capstone row (`public/data/classes.json`). Code: 5e-lane
always-prepared reader in `spellCalc.js` mirroring `spellCalc2024.js:739`. Pins: 1
behavioral falsifier pin + 3 disk-law pins; 3 mutants killed; 2024 controls byte-identical.
**Fence honored:** edits ONLY in `spellCalc.js` + the 2014 Wizard Signature Spell data row
(`public/data/classes.json`) + their test files (`spellCalc.test.js`,
`spellCalc-advanced.test.js`). In-flight lanes untouched: #1273 (rider lanes + spell data
rows — disjoint: this pass touches NO spell data row and no execution/automation handler;
the classes.json wizard row is class data) and #1275 (castNoSpellAttack metamagic gate —
disjoint: no shared file). No subagents (leaf executor). Git read-only. Campaign data:
none touched. Cold-disk probe FIRST: `curl --max-time 2 :80` → `000` (no server) — data
edit safe.

---

## §1 — Book verification (fresh this pass; #1217 §2 corroborates)

**2014 (2014 PHB p.115 / SRD 5.1, Wizard level 20 — "Signature Spell(s)"), fetched live
this pass from dnd5e.info (5e SRD):**

> "When you reach 20th level, you gain mastery over two powerful spells and can cast them
> with little effort. Choose two 3rd-level wizard spells in your spellbook as your signature
> spells. You always have these spells prepared, they don't count against the number of
> spells you have prepared, and you can cast each of them once at 3rd level without
> expending a spell slot. When you do so, you can't do so again until you finish a short or
> long rest. If you want to cast either spell at a higher level, you must expend a spell
> slot as normal."

Mirrors agreeing verbatim (search-fetched this pass): farreachco.com/dnd/5e/srd/features/
signature-spell · 5esrd.com/database/class/wizard · roll20.net/compendium/dnd5e/Signature
Spells · foundryvtt/dnd5e GitHub source yml (`rules: '2014'`, `requirements: Wizard 20`) ·
dnd5e.wikidot.com/wizard · archivist.gg/library/5e/classes/wizard · musedungeon.com
(benefit decomposition: always-prepared + not-counted / one free lv3 cast each / recharge
short-or-long-rest / slots still castable). #1217 §2 had verified the same text same-day
against six additional sources; the disk row's description matches ALL of the above
verbatim (flavor + upcast sentences included).

**The THREE book-true mechanic faces (grant decomposition):**
1. **Always prepared, not counted** — "You always have these spells prepared, they don't
   count against the number of spells you have prepared."
2. **One free 3rd-level cast of each per short/long rest** — "you can cast each of them
   once at 3rd level without expending a spell slot. When you do so, you can't do so again
   until you finish a short or long rest."
3. **Upcast-via-slot** — "If you want to cast either spell at a higher level, you must
   expend a spell slot as normal."

2024 PHB lv20 text is substantively identical (#1217 §2; re-cited by the SRD 5.2 PDF search
hit this pass) — the editions differ only in wording, never in the grant faces.

---

## §2 — Census at current bytes (verify-first; #1217 premise NOT stale)

### The data-row gap (confirmed at current bytes)

- `public/data/classes.json` — 2014 Wizard (class index 11), level-20 row, feature
  **"Signature Spell" (singular)** at :13402-13407 (pre-edit bytes): description
  book-true verbatim, **NO automation block**. Grep at current bytes: `signature_spells`
  appears in `public/data/2024/classes.json` (:13230) only — zero hits in the 2014 file.
- Sibling inconsistency (the omission evidence, #1217 §1 re-confirmed): the level-18
  "Spell Mastery" row (:13346-13356) DOES carry
  `automation: { type: 'spell_mastery', casting_time: 'passive', action: 'action' }`.
- The 2024 control row (`public/data/2024/classes.json` :13221-13255): "Signature Spells"
  (plural) carries `automation: { type: 'signature_spells', casting_time: 'passive',
  action: 'action' }` — the marker shape this pass mirrors.

### The 2024 mirror template (the shape being mirrored)

- `spellCalc2024.js:739` — `addRuntimeSelectionSpells(spellAbilities, playerStats.name,
  'SignatureSpells_selection', campaignName)` inside `applyAutomationSpellGrants`.
- `addRuntimeSelectionSpells` (:59-66): `getRuntimeValue` read → `if (!selection) return`
  → `Array.isArray` guard → per-name `addAlwaysPrepared`.
- `addAlwaysPrepared` (:34-38): **push-if-absent** `{ name, prepared: 'Always' }` — a
  no-op on an existing row. Correct THERE because 2024 wizard bag rows default to
  `'Prepared'` (:925-928 `spell.prepared = isWizard ? 'Prepared' : 'Always'`), so an
  in-book signature spell is already prepared.
- Control pin: `spellCalc2024-runtime.test.js:93-128` ("adds Savant and Signature school
  selections from runtime state, deduped across keys") — byte-identical this pass.

### The 5e-lane gap (why the grant was inert)

- `spellCalc.js` (5e calc): **zero** `SignatureSpells`/selection reads at current bytes
  (grep exit 1). 5e wizard bag rows default to `prepared: ''` (:105) — an unprepared,
  toggle-limited row; nothing ever stamped the chosen pair.
- The chooser was unreachable: no automation block → `automationCollector` gate
  (`if (!feature?.automation) return`) → feature never entered ANY bucket →
  `specialActions` membership absent → `CharSpecialActions` button never rendered →
  `SignatureSpells_selection` never written through the UI → the shared free-cast/latch/
  re-arm faces (all selection-keyed) never saw a selection. (#1217 §1 chain re-verified.)

### The shared faces already wired (ruleset-agnostic — fire once a selection exists)

Content-grep verified at current bytes in `spellPreparationService.js`:
- **Free-cast authorization:** `masteryOrSavantFreeCast` (:327) — signature branch (:333-339):
  selection includes spell && `spellLevel === 3` && used-latch fresh → authorized; consumed
  via `FREE_CAST_CHECKS` (:534).
- **Used stamp + log:** (:836-851) — stamps `SignatureSpells_<spell>_used` + one
  `ability_use` log row, only when the free cast fires (level 3).
- **Latch restore:** `restoreSignatureLatch` (:945-953, #1512 — level-ungated).
- **Upcast face:** the free-cast gate denies `spellLevel !== 3` → higher levels fall
  through to normal slot payment (`consumeUpcastSlot`) — the book's "as normal" is the
  DEFAULT path; no code needed.
- **Rest re-arm:** `restRules-shortRest.js:281-293` + `restRules-longRest.js:385` — gated
  by `specialActions.some(a => a.type === 'signature_spells')` → fires for 5e wizards ONLY
  once the data marker lands.
- **Chooser dispatch chain:** `automationInfoBuilder/spell.js:208` (signature_spells
  builder) → `automationRouter.js:269/:281` (`pushTo('specialActions')`) →
  `automationService.js:19` (INTERACTIVE_HANDLER_TYPES) → `index.js:485`
  (`handleSignatureSpells`) → `signatureSpellsHandler.js` (chooser, #1217 universe guard).
- **Store write shape:** `signatureSpellsHandler.js:141` —
  `setRuntimeValue(playerName, 'SignatureSpells_selection', [spell1, spell2], campaignName, true)`.

### Real-bytes routing proof (this pass, through the REAL collector)

A scratch vitest run (created, run, DELETED — tree ends identical) fed the NEW disk row
through `collectAutomationFromFeatures`: output exactly ONE row in `specialActions` —
`{ type: 'signature_spells', name: 'Signature Spell', action: 'action', casting_time:
'passive', hasAutomation: true }` — actions/bonusActions/passives/reactions all empty.
The marker → chooser/re-arm-gate chain is proven at real bytes, not just fixture bytes.

---

## §3 — Data authoring (exact diff — markers-only, cold disk)

`public/data/classes.json` — the 2014 Wizard lv20 "Signature Spell" feature row. The
description text is UNCHANGED (the diff's `-`/`+` description pair differs only by the
syntactically-required trailing comma); the addition is the automation block, byte-shaped
exactly like the 2024 row and the 2014 Spell Mastery sibling:

```diff
@@ -13404,7 +13404,12 @@
             "name": "Signature Spell",
             "level": 20,
             "prerequisites": [],
-            "description": "You gain mastery over two powerful spells and can cast them with little effort. Choose two 3rd-level wizard spells in your spellbook as your signature spells. You always have these spells prepared, they don't count against the number of spells you have prepared, and you can cast each of them once at 3rd level without expending a spell slot. When you do so, you can't do so again until you finish a short or long rest. If you want to cast either spell at a higher level, you must expend a spell slot as normal."
+            "description": "You gain mastery over two powerful spells and can cast them with little effort. Choose two 3rd-level wizard spells in your spellbook as your signature spells. You always have these spells prepared, they don't count against the number of spells you have prepared, and you can cast each of them once at 3rd level without expending a spell slot. When you do so, you can't do so again until you finish a short or long rest. If you want to cast either spell at a higher level, you must expend a spell slot as normal.",
+            "automation": {
+              "type": "signature_spells",
+              "casting_time": "passive",
+              "action": "action"
+            }
           }
         ],
```

JSON validity re-verified after every touch (`python3 json.load` → VALID; final state
re-validated post-mutant-restore). Sibling Spell Mastery automation intact (asserted).
No other row, file, or campaign data touched.

---

## §4 — The spellCalc.js reader (the bounded mirror)

New `addSignatureSpellSelections(spellAbilities, playerStats)` in
`src/services/rules/core/spellCalc.js`, placed with the always-prepared grant family
(after `addArcanumSpells`), called in `getSpellAbilities` between `addContextualSpellLists`
and `applyClassPreparedRule` — i.e. after bag construction (so in-book rows get stamped),
before the thief lists (mirroring the 2024 order :739 signature → :756 thief), before
`finalizeSpellList` (so the `'Always'` stamp survives the catalog remap, which preserves
`spell.prepared` for level > 0 rows, :558→:584 post-edit):

```js
function addSignatureSpellSelections(spellAbilities, playerStats) {
    const selection = getRuntimeValue(playerStats.name, 'SignatureSpells_selection');
    if (!selection) return;
    const chosen = Array.isArray(selection) ? selection : [];
    for (const spellName of chosen) {
        stampAlwaysPrepared(spellAbilities, spellName);
    }
}
```

**Mirror fidelity (what is identical to :739, and the one bounded difference):**
- SAME store key (`SignatureSpells_selection`), SAME null/`!selection` guard, SAME
  `Array.isArray` guard, SAME per-name grant loop. The read is UNGATED — mirroring :739
  exactly (the fix#348(c) presence-gate covers the Spell Mastery keys only; the Savant and
  Signature reads in the 2024 lane are ungated, and this pass mirrors that landed shape).
- DIFFERENT grant primitive, necessarily: the 2024 `addAlwaysPrepared` is push-if-absent
  because 2024 wizard bag rows default to `'Prepared'`; 5e wizard bag rows default to `''`
  (:105) — so the 5e reader uses the 5e lane's OWN existing primitive `stampAlwaysPrepared`
  (:39, the #1140 race/feat-lane stamp-or-push): existing row → stamped `'Always'`; absent
  → pushed `{ name, prepared: 'Always' }` (no per-row ability stamp — a wizard's signature
  spells cast with the container's Intelligence; the honest unstamped path). **This is a
  bounded mirror, not an open-ended build**: same resolution path (runtime-store selection
  → always-prepared row), the lane's own primitive for the stamp step. Mutant 2 (§5) proves
  the literal push-if-absent mirror would ship the half-grant (in-book spell stays `''`).
- Argument shape: 2-arg `getRuntimeValue(characterKey, propertyName)` — the REAL function
  signature (`useRuntimeState.js:141`) and this file's own convention (the Spell Thief
  reads at :522/:532 pass 2 args; the 2024 lane's 3rd `campaignName` arg is ignored by the
  function and `getSpellAbilities(allSpells, playerStats)` has no playerSummary to source
  one from).
- No counter bump: mirrors the 2024 shape + `stampAlwaysPrepared` (the row IS the canonical
  record — #1268 comment). Unobservable for the only legitimate holder (the 2014 wizard
  disk container carries no `spells_known`); pinned anyway (truthy-counter arm).

**Book-face completion after this change (all three faces live in the 5e lane):**
1. Always-prepared + not-counted: the reader stamps `'Always'` — `CharSheet.jsx:484-485`
   counts only `'Prepared'` rows against `maxPreparedSpells` (so the pair does NOT count),
   and `'Always'` rows are untoggleable + castable (`CharSpells.jsx:124`).
2. Free cast: marker → `specialActions` → chooser reachable → selection written → shared
   `masteryOrSavantFreeCast` authorizes the lv3 slotless cast with the once-per-rest latch;
   stamp + log + latch-restore + rest re-arm all selection/specialActions-gated → fire.
3. Upcast: shared gate denies `level !== 3` → normal slot payment ("as normal" = default).

---

## §5 — Pins + mutant evidence (strongest form; nothing deleted)

### Pins ADDED (4; 0 flipped, 0 deleted)

**`spellCalc-advanced.test.js`** (the runtime-store family file — owns the thief store
branches; new `it` after the Spell Thief tests):
- *"Signature Spells selection stamps always-prepared rows in the 5e lane (#1274/S242 —
  mirror of spellCalc2024.js:739)"* — disk-true fixture universe (Fireball + Lightning
  Bolt are 3rd-level wizard spells on disk `spells.json`; Fire Bolt cantrip). Arm 1
  (falsifier): chooser pair `['Fireball', 'Lightning Bolt']` → in-book Fireball row
  STAMPED `'Always'` (single row, deduped) + absent Lightning Bolt pushed
  catalog-expanded (`{ prepared: 'Always', level: 3 }`) + `spells_known` stays 3 (truthy
  counter — no fabrication). Arm 2 (falsifying pair): store cleared → granted row reverts
  away, in-book row returns to bag default `''` (never a stale `'Always'`).

**`spellCalc.test.js`** (the disk-idioom file; new tail describe + header lane-map line):
- *"S242 disk law — 2014 Wizard Signature Spell capstone row"* (3 `it`s):
  1. marker bytes `toEqual { type: 'signature_spells', casting_time: 'passive', action:
     'action' }` (the 2024 row's bytes);
  2. UNIQUENESS: a full scan of the 2014 classes data finds exactly one
     `signature_spells` carrier — `['Wizard lv20']` (dead-twin guard, mirroring the
     `signatureUpcastPayment.test.js` drift idiom);
  3. the description carries all FIVE book clause fragments covering the three benefit
     faces (always-prepared / not-counted / free-lv3-cast / short-or-long-rest /
     upcast-pays-slot) — 2014 PHB p.115 / SRD 5.1.

### Mutants (3; ALL KILLED; every mutant reverted — final tree verified)

| Mutant | Change | Killing evidence |
|---|---|---|
| M1 | Drop the `addSignatureSpellSelections(...)` call from `getSpellAbilities` | advanced pin FAILED: `AssertionError: expected '' to be 'Always'` (1 failed \| 6 passed) — the call is load-bearing |
| M2 | Replace `stampAlwaysPrepared` with the literal 2024 push-if-absent shape (no stamp) | advanced pin FAILED: `expected '' to be 'Always'` (1 failed \| 6 passed) — the in-book stamp arm kills the naive mirror; the bounded 5e-primitive mirror is REQUIRED (the 2024 no-op shape would ship the half-grant) |
| M3 | Remove the data automation block from classes.json | BOTH disk-law pins FAILED: `expected undefined to deeply equal { type: 'signature_spells', …}` + `expected [] to deeply equal [ 'Wizard lv20' ]` (2 failed \| 34 passed); the description-clause pin correctly still passed (text unchanged) |

### Controls (named lanes; all GREEN, byte-untouched)

- **spellCalc 2024 lane:** `spellCalc2024-runtime.test.js` (the :739 mirror control —
  byte-identical; `git status` shows NO modification to any 2024 file) +
  `spellCalc2024.test.js` — pass.
- **#1032 subrace-grant lane:** `spellCalc.tieflingInfernalLegacy.test.js` + the #1032
  describes inside `spellCalc.test.js` — pass.
- **Wizard class lane:** `signatureSpellsHandler.test.js` (chooser + #1217 universe guard)
  + `automationInfoBuilder/spell.test.js` (signature_spells builder) — pass.
- **Shared free-cast/upcast faces (the capstone's payment ledger):**
  `spellPreparationService.signatureUpcastPayment.test.js` (lv3-free vs lv4+/lv9-paid
  matrix — the upcast face; its 2024-file drift guard scans `classes2024` only, unaffected
  by the 2014 edit) + `spellPreparationService.isFreeCastAuthorized.test.js` +
  `spellPreparationService.spellMasteryPayment.test.js` — pass.
- `node .opencode/plans/no-timers-guard.mjs` → OK (53 timer sites, unchanged — this pass
  adds no timer).

---

## §6 — RAW vitest numbers (scoped verification only — never the full suite)

```
# My lane (post-fix):
npx vitest run src/services/rules/core/spellCalc-advanced.test.js src/services/rules/core/spellCalc.test.js
  Test Files  2 passed (2)
       Tests  43 passed (43)
    Duration  662ms

# Controls batch (8 files — 2024 lane / #1032 / Wizard class / shared faces):
npx vitest run src/services/rules/core/spellCalc.tieflingInfernalLegacy.test.js \
  src/services/rules/core/spellCalc2024-runtime.test.js \
  src/services/rules/core/spellCalc2024.test.js \
  src/services/automation/handlers/class-wizard/signatureSpellsHandler.test.js \
  src/services/combat/automation/automationInfoBuilder/spell.test.js \
  src/services/rules/spells/spellPreparationService.signatureUpcastPayment.test.js \
  src/services/rules/spells/spellPreparationService.isFreeCastAuthorized.test.js \
  src/services/rules/spells/spellPreparationService.spellMasteryPayment.test.js
  Test Files  8 passed (8)
       Tests  84 passed (84)
    Duration  500ms

# FINAL combined run (all 10 files, post-mutant-restore):
npx vitest run <all 10 above>
  Test Files  10 passed (10)
       Tests  127 passed (127)
    Duration  562ms

# Mutant runs (each reverted):
  M1: Test Files 1 failed | passed-6 ... → Tests 1 failed | 6 passed (7)   [advanced file]
  M2: Tests 1 failed | 6 passed (7)   [advanced file]
  M3: Tests 2 failed | 34 passed (36) [spellCalc.test.js]

# Lint (fence files, zero warnings):
npx eslint src/services/rules/core/spellCalc.js src/services/rules/core/spellCalc.test.js \
  src/services/rules/core/spellCalc-advanced.test.js --max-warnings 0  →  LINT-CLEAN

# Timers guard:
node .opencode/plans/no-timers-guard.mjs  →  OK (53 timer sites, unchanged)

# Real-bytes collector census (scratch test — created, run, deleted; tree identical):
  Test Files 1 passed (1) / Tests 1 passed (1)
```

Diff-stat at finish (fence files only): `public/data/classes.json` +6/-1 ·
`spellCalc.js` +27 · `spellCalc.test.js` +52 · `spellCalc-advanced.test.js` +41.

---

## §7 — Follow-ons (report, don't touch)

1. **Consumption-seam validation (carried from #1217 §6.2 — still open, owner-call).**
   Both lanes' selection readers (`spellCalc2024.js:739` ungated; this pass's
   `addSignatureSpellSelections` mirroring it) push ANY selected name into the spell list
   with zero catalog validation; the server-first store lets any client write any character
   key by design. This is the UNIVERSAL store property (every key behaves the same), not
   signature-spells-specific. The handler-side write seam is guarded (#1217); the
   consumption seam is not closable in a calc lane without a ruling. If the owner wants
   feature-presence gating on the selection reads (the fix#348(c) Spell-Mastery idiom), it
   is a semantics question touching BOTH lanes — owner short-list class, not auto.
2. **Counter-parity note (informational).** The 5e sibling always-prepared primitives
   (subclass/passive/arcanum/thief) bump `spells_known` on push when truthy; this reader
   does not (mirrors the 2024 :739 shape + `stampAlwaysPrepared`; the row is the canonical
   record). Unobservable for the only legitimate holder (the 2014 wizard disk container has
   no `spells_known`); pinned in the truthy-counter arm so any future change is a visible
   flip, not a silent drift.
3. **No further work on S242.** The grant is complete: all three book faces live in the
   5e lane, the 2024 lane is byte-identical, and the line's "BOTH landing together"
   requirement is satisfied by this single change.
