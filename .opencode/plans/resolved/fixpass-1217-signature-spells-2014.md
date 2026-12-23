# fixpass #1217 — Signature Spells 2014-lane census (S181)

**Date:** 2026-12-23 · **Lane:** S181 census + bounded fix · **Fixpass:** #1217
**Fence honored:** edits ONLY in `signatureSpellsHandler.js` + `signatureSpellsHandler.test.js`.
No data edits (verdict branch = STOP+REPORT — see §3). IN-FLIGHT lanes untouched (#1215
automationCollector/useSpellMetamagicGates/useConfirmableFlow; #1216 openHandTechnique/spellThief).
No subagents (leaf executor). Git read-only (diff/show only; owner commits). No campaign data touched.
Cold-disk probe NOT needed (no data authoring performed).

**Diff-stat caveat (same convention as #1201 §preamble):** `git diff --stat` against HEAD shows the
two fence files carrying #1201's UNCOMMITTED landed work (HEAD predates it) + this pass. This pass's
net: handler +22 lines (the guard block), tests +~45 lines (2 guard pins + 1 mock addition), zero
deletions, zero flips.

---

## §1 — CENSUS at current bytes

### The 2014 wizard row (`public/data/classes.json`)

- Level-20 row :13397-13425; feature **"Signature Spell" (singular)** :13402-13407.
- Description (:13406) matches the 2014 SRD/PHB text VERBATIM — flavor sentence
  ("You gain mastery over two powerful spells…"), the choice, always-prepared, the
  once-per-short/long-rest free cast, and the upcast-via-slot sentence all present (§2 cites).
- **NO automation block** — confirmed at current bytes.
- **Same-file inconsistency:** the level-18 sibling "Spell Mastery" (:13346-13356) DOES carry an
  automation block (`spell_mastery` + casting_time/action). The 2014 data implements interactive
  automation for the sibling capstone but not for this one — evidence the missing block is an
  omission, not a design statement.
- The singular feature name matches the SRD's own table rendering ("Signature Spell" in the dnd5e.info
  level table; the feature-section header is plural "Signature Spells") — NOT a defect, no action.

### The 2024 wizard row (`public/data/2024/classes.json`) — control

- Level-20 row :13221-13255; feature "Signature Spells" (plural) with automation
  `{ type: 'signature_spells', casting_time: 'passive', action: 'action' }` :13230-13234. The ONLY
  disk row carrying the `signature_spells` automation type (#1201 census re-confirmed).

### What consumes a wizard's signature-spell SELECTION (complete map, content-grep verified)

`SignatureSpells_selection` readers repo-wide:

| Consumer | Lane | Ruleset-gated? |
|---|---|---|
| `spellCalc2024.js:739` → `addRuntimeSelectionSpells` :59-66 → `addAlwaysPrepared` :34-38 | **2024 ONLY** — pushes `{name, prepared:'Always'}` rows | Yes (2024 calc module) |
| `spellCalc.js` (5e calc) | **NO reader** — grep for `SignatureSpells`/selection reads: zero hits (the :282 "wizard selection lane" comment is the race-trait grant lane) | — |
| `spellPreparationService.js:333-338` `masteryOrSavantFreeCast` | shared (both rulesets) — free-cast authorization + used-gate | No |
| `spellPreparationService.js:836-851` | shared — stamps `SignatureSpells_<spell>_used` + ability_use log on the free cast | No |
| `spellPreparationService.js:945-953` `restoreSignatureLatch` (#1512) | shared — cancelled-cast latch restore | No |
| `restRules-shortRest.js:281-293` + `restRules-longRest.js:385` | re-arm used keys — **gated** by `playerStats.automation.specialActions.some(a => a.type === 'signature_spells')` | effectively |
| `signatureSpellsHandler.js:17/:56/:96/:141` | the chooser lane itself (read/display/clear/write) | — |

### The 5e-lane unreachability chain (why the 2014 selection does NOTHING today)

1. `automationCollector.js:158-159`: `features.forEach(feature => { if (!feature?.automation) return …` —
   a feature without an automation block never enters ANY bucket (specialActions included).
2. ⇒ a 5e-ruleset wizard's `playerStats.automation.specialActions` NEVER contains `signature_spells`.
3. ⇒ `CharSpecialActions` never renders the feature button → `handle()` unreachable → the chooser
   never opens → `SignatureSpells_selection` is never written through the UI.
4. ⇒ the rest re-arm gate (specialActions membership) never fires; the shared free-cast/latch sites
   never see a selection. The 2014 feature is **informational only** (the row still displays on the sheet).

### Corroboration — the calc-lane reader pattern matches per-edition grant wording

`spellCalc2024.js:710-720` reads `SpellMastery_level1/2` to stamp Always rows for the 2024 lane
(2024 Spell Mastery text: "you always have them prepared"); `spellCalc.js` reads NEITHER (2014 Spell
Mastery text: "…without expending a spell slot **when you have them prepared**" — no always-prepared
grant, so no reader is needed). The readers exactly track the book's per-edition wording.
**Signature Spells is the opposite case:** BOTH editions grant "You always have these spells prepared"
— yet the 5e calc has no reader for it. The gap is specific and real.

### Validation faces (accept-any-name census)

- **The modal (production UI face) is TIGHT:** `SignatureSpellsModal.jsx:52-77` — two `<select>`s
  populated ONLY from `level3Options` (the #1201-gated wizard level-3 universe) + a placeholder;
  Confirm disabled unless two DIFFERENT options are chosen (:81). Production host
  `CharSpecialActions.jsx:638-649` passes the modal's select-state values straight to
  `onSignatureSpellsSelected`. **No UI path can produce an out-of-universe name.**
- **The handler's write seam was NOT tight (pre-fix):** `onSignatureSpellsSelected` validated only
  presence + distinctness (:107-116) — ANY two distinct names were written to
  `SignatureSpells_selection`. Live face: a **stale store selection** (spells.json data drift — a
  chosen spell removed/re-classed after selection) re-opens through `handle()`'s already-selected
  branch, the modal's React select-state holds the stale names (DOM shows the placeholder), and
  Confirm silently RE-LAUDERS them back into state. Also reachable by any programmatic caller
  (the export is imported by tests; a future modal refactor to free text would make it live).
- **Direct runtime-store writes:** architectural — every game-state key is client-writable by the
  server-first design (players write their own character keys; no per-key gate). NOT closable at the
  handler (the writer bypasses it); the consumption seams own that question (§5 follow-on 2).
  Downstream consequence if out-of-universe names reach the store: `addAlwaysPrepared`
  (spellCalc2024.js:34-38) pushes ANY name with zero catalog validation into the 2024 lane's spell
  list — noted, out of fence.

---

## §2 — Book cites (web-verified this pass)

**2014 (2014 PHB p.115 / 5e SRD, Wizard level 20 — "Signature Spell(s)"):**

> "When you reach 20th level, you gain mastery over two powerful spells and can cast them with
> little effort. Choose two 3rd-level wizard spells in your spellbook as your signature spells. You
> always have these spells prepared, they don't count against the number of spells you have prepared,
> and you can cast each of them once at 3rd level without expending a spell slot. When you do so,
> you can't do so again until you finish a short or long rest. If you want to cast either spell at a
> higher level, you must expend a spell slot as normal."

Sources agreeing (the disk row's description matches ALL of these verbatim, flavor + upcast sentences
included): dnd5e.info/classes/wizard (5e SRD) · farreachco.com SRD "Signature Spell" ·
rpg.stackexchange.com/questions/142325 (quoting D&D Beyond) · rules.omnisgm.com srd-5.1 ·
tableforge.gg 2014 wizard guide · musedungeon.com "Signature Spells".

**2024 (2024 PHB, Wizard level 20):** "Choose two level 3 spells in your spellbook as your signature
spells. You always have these spells prepared, and you can cast each of them once at level 3 without
expending a spell slot. When you do so, you can't cast them in this way again until you finish a
Short or Long Rest. To cast either spell at a higher level, you must expend a spell slot." — sources:
dnd2024.wikidot.com/wizard:main · rollquest.io · dndden.com 2024 sheet · talewrite.app ·
tableforge.gg 2024 guide. (The app's 2024 row matches — #1201 verified; re-confirmed in passing.)

**Feature existence in 2014 (artifact check):** CONFIRMED — the dndbeyond.com article "2024 Wizard vs.
2014 Wizard: What's New" states a feature not covered there "means it is unchanged from the 2014
Wizard, or only saw very minor changes", naming Signature Spells; the 2014 level tables
(dnd5e.info/OmnisGM/TableForge) all list it at level 20. The row is NOT an artifact.

**Grant decomposition (the census question — does the feature grant more than the choice?):** YES.
The choice is the mechanism; the book grants (a) always-prepared, not counting against the prepared
limit; (b) one free 3rd-level cast of each per short/long rest, no slot; (c) upcasting costs a slot.
Both editions identical in substance.

---

## §3 — VERDICT

**Branch 2 — a book-granted grant is MISSING in the 2014/5e lane → code work needed → STOP + REPORT
[feature-scale boundary]. No data edit made.**

- Branch 1 (CLOSE-AS-RECORD) is DISPROVEN on both premises: the selection is NOT consumed by the 5e
  lane (no `spellCalc.js` reader; chooser unreachable), and the choice is NOT the whole grant (the
  book grants always-prepared + free cast).
- Branch 3 (artifact) is DISPROVEN: the feature exists in the 2014 books (§2).
- The missing automation block is NOT a wrong-data case (the row's text is book-true) — it is a
  missing-grant case whose completion needs BOTH halves:
  - **(a) data:** the automation block on `classes.json:13402-13407` (markers-only, cold disk), AND
  - **(b) code:** a 5e-lane always-prepared reader in `spellCalc.js` mirroring
    `spellCalc2024.js:739` + `addRuntimeSelectionSpells`.
- **(a) alone would ship a HALF-GRANT** — chooser reachable ✓, free-cast stamp ✓ + latch restore ✓ +
  rest re-arm ✓ (all shared/specialActions-gated faces fire), but always-prepared ✗ — a 5e wizard's
  chosen pair would silently never become "always prepared, don't count against your number", the
  exact silent-partial-grant outcome the Data Authority + no-fallback laws forbid leaving unreported.
  Therefore NO data edit this pass (the dispatch's data-fix branch requires a CLEAN data authoring;
  this is not one).
- **(b) is outside the fence** (`spellCalc.js` not editable here) and is feature-scale → STOP +
  report. Owner adjudication requested (§5 follow-on 1).

### Accept-any-name face — GUARDED (B5-13 shape, in-fence)

The handler's write seam accepted out-of-universe names (census §1). Guard landed in
`onSignatureSpellsSelected` (:118-139): after the clear/distinctness checks and BEFORE the write,
validate both names against `loadWizardLevel3Options(playerStats.rules)` (the character's OWN
ruleset universe — correct for both lanes); any miss → loud `console.error` naming the offenders +
honest refusal popup ("Signature spells must be level 3 wizard spells from your spellbook. The
selection was not saved.") + **zero writes**. The modal face needed no change (dropdown-tight —
evidence in §1). The direct-store-write face is architectural and NOT closable here (§5 follow-on 2).

---

## §4 — Fix + pins

**Fix (code, in-fence):** `signatureSpellsHandler.js` — the validate-first universe guard above.
No other source touched. No data touched.

**Pins (`signatureSpellsHandler.test.js`):**
- **2 pins ADDED** — `wizard level-3 universe guard (#1217/S181)` describe: (1) a level-3
  NON-wizard name in slot 2 (`Call Lightning` [Druid], the fixture's exclusion control) → refusal
  popup + `setRuntimeValue` NOT called + `console.error` containing the name; (2) a catalog-absent
  name in slot 1 (`Power Word Kill`) → same triple. Slot-position coverage both sides.
- **0 flipped, 0 deleted.** The in-universe save test ("saves two different spells…") is the
  unchanged control — its assertions stand verbatim; it gained one mock line
  (`loadSpells.mockResolvedValue(level3SpellData)`) because the guard now reads the universe (the
  Fireball+Counterspell pair is disk-true in-universe, so behavior is identical).
- The clear-path and distinctness-rejection it.each tests run BEFORE the guard — untouched and
  passing unchanged (they also pin that the guard never intercepts clear/reject).

---

## §5 — RAW vitest numbers (scoped verification only — never the full suite)

```
npx vitest run src/services/automation/handlers/class-wizard/signatureSpellsHandler.test.js
  Test Files  1 passed (1)
       Tests  24 passed (24)
    Duration  421ms

npx vitest run src/components/char-sheet/CharSpecialActions.signatureSpellsPopup.test.jsx \
  src/components/char-sheet/CharSpecialActions.modalOnClose.arcane.test.jsx \
  src/components/char-sheet/modals/arcane/SignatureSpellsModal.test.jsx \
  src/services/automation/index.test.js                              [CONTROLS]
  Test Files  4 passed (4)
       Tests  69 passed (69)
    Duration  845ms

npx eslint signatureSpellsHandler.js signatureSpellsHandler.test.js --max-warnings 0  →  LINT-CLEAN
node .opencode/plans/no-timers-guard.mjs  →  OK (53 timer sites, unchanged; the guard adds no timer)
```

Controls cover: the modal-confirm host suite asserting the real handler's call args (mocked module —
unaffected by the guard, verified by modalMocks.jsx:302-304), the modal component's latch/dispatch
pins, and the automation dispatch registry (`handle` lane). #1201's landed gating pins
(wizard-class-gated universe describe) run green inside the 24.

---

## §6 — Follow-ons (report, don't touch)

1. **2014-lane grant completion — OWNER ADJUDICATION (the STOP+REPORT item).** To make the 5e lane
   book-complete: (a) data — markers-only automation block on `public/data/classes.json:13402-13407`
   (cold disk, standing authorization) AND (b) code — a 5e-lane always-prepared reader in
   `spellCalc.js` mirroring `spellCalc2024.js:739`. BOTH must land together; (a) alone ships the
   half-grant documented in §3 (explicitly not recommended). Alternative owner ruling: keep the 5e
   lane informational (the row displays; the feature simply has no mechanics) — that is a
   book-contradicting design call, so it belongs to the owner, not to a fixpass.
2. **Consumption-seam validation (architectural, out of fence).** `addAlwaysPrepared`
   (spellCalc2024.js:34-38) pushes any selected name with zero catalog validation, and the
   server-first store lets any client write any character key by design — so a direct store write can
   inject out-of-universe names into the 2024 lane's spell list. This is the UNIVERSAL store
   property (HP/AC/every key behave the same), not signature-spells-specific; if the owner wants
   consumption-seam validation it belongs in `spellCalc2024.js` / `spellPreparationService.js`.
   The handler guard (this pass) closes the only app-code write seam.
3. **Source-quality note (2024 lane, informational).** theroleplayersguild.com's 2024 wizard guide
   describes Signature Spells as "once-per-rest level 5 casting" — contradicted by the 2024 PHB text
   quoted by five other sources ("level 3"). The app's 2024 row says level 3 (correct). No action;
   recorded so a future census isn't misled by that source.
4. **In-flight lane note.** `automationCollector.js` (:158-159 gate) was READ-ONLY this pass
   (#1215 lane) — the census cites it; no edit.
