# fixpass #1216 — S134: Addle explicit constant + spellThief fabrication-blessing pin flip

**Queue line:** `.opencode/plans/test-maintain-bugs.md:25` (S134 — item 26 self-adjudicated).
**Disposition executed:** the #1166 §4 / §6.4 owner-short-list entries — the spellThief `|| 'INT'`
flip ("if the owner rules the no-fallback law applies: flip the :382 pin with old→new evidence +
guard both sites per the landed idiom") and the openHandTechnique `:283` load-bearing tail
("semantics: should addled carry save-backed condition meta at all?") — both NOW RULED by the
SESSION 35 SELF-ADJUDICATION PASS (item 26): STR becomes an explicit authored constant [no
laundering tail; honest record of the app-mechanics choice]; the spellThief pin flips + guards
per B5-13. Governance: charter Class A (no-fallback law, B5-13) + the #1168/#1184
fabrication-blessing-flip precedent (strongest form, honest record) + the W13=A refusal-row
header distinction (player-facing row-corrupt refusals get the refusal row — S94a precedent) +
the #1166 §2.3 raw-record fixture discipline. LEAF EXECUTOR: no subagents, git read-only,
scoped vitest only, campaign data untouched, full suite NOT run.

---

## 1. FACE 1 — Addle STR explicit constant

### 1.1 Census (verify-first at current bytes)

| Face | Current bytes | Verdict |
|---|---|---|
| `openHandTechniqueHandler.js` STR tail | `applyOpenHandEffect`'s `option.noOpportunityAttacks` branch: `ability: saveType \|\| 'STR'` (the #1166-era :330, post-#1166 the lane's LAST surviving STR tail — :61 and :278 were retired there) | **CONFIRMED — the laundering tail. LANDED (§1.2).** |
| `OpenHandTechniqueModal.jsx` | NO STR value face — :160 `'Push 15 ft away (STR save)'` is display copy for the Push option (whose disk row AUTHORS saveType STR); the modal consumes no saveType value anywhere | **CONSUMED — absent, nothing to fix.** |
| `targetEffectDefinitions.js` addled face | NO `'addled'` entry exists (grep: zero matches) — the Addled CONDITION is stamped via `conditionSaveService.addCondition` with an inline conditionDef, not the te registry; the te ROW's `effect: 'addled'` key is a rider marker consumed by opportunityTrigger/conditionEffectsCompute; `'no_reactions'` IS registered (:344 — the #1026 landed key) | **CONSUMED — absent, nothing to fix.** |
| Disk rows (read-only census) | BOTH editions' Addle option (`public/data/classes.json` + `2024/classes.json`) authors NO saveType — book-true (#1166 §6.1: 2014 "can't take reactions" / 2024 "can't make Opportunity Attacks"; neither grants a save). public/data READ-ONLY for this dispatch | **No data edit — the rows are book-true; the constant is an APP-mechanics record, not a book claim.** |

**Load-bearing analysis (the #1166 §6.4 finding, re-verified):** `applyOpenHandEffect` is
module-private with exactly TWO call sites — the addled face (passes NO saveType pre-fix; its
disk option carries `noOpportunityAttacks: true` → the branch launders undefined → 'STR' into
`activeConditionMeta.addled = { dc, ability: 'STR' }`) and the save face (passes the
validate-first-proven `optionSaveType` — the S100[e] guard at the option-resolution point
refuses a save-bearing option without one, so this caller ALWAYS carries it). The tail was
therefore load-bearing ONLY on the addled caller's healthy path — the semantics question the
item-26 self-adjudication answered: **keep the STR meta stamp, author it explicitly.**
Consumer chain verified: `stampConditionMeta` stores `ability` (conditionSaveService.js:155-164,
omits falsy faces); `rollConditionSave` → `getCreatureSaveBonus` reads `condition.ability` (:71).

### 1.2 The fix (LANDED)

1. **Module-level explicit authored constant** (openHandTechniqueHandler.js, post-imports):
   `const ADDLED_META_SAVE_ABILITY = 'STR';` with the full ruling-record comment — the book
   carries NO save for Addle in either ruleset; the app's condition lane stamps
   activeConditionMeta and the condition-save consumer reads meta.ability; the app's recorded
   mechanics choice is STR; authored explicitly, NEVER laundered from an absent option field.
2. **The addled caller passes it explicitly**:
   `applyOpenHandEffect({ ..., grantsNoReactions, saveType: ADDLED_META_SAVE_ABILITY })` — the
   choice is recorded AT THE POINT OF USE with its own comment.
3. **The branch consumes BARE** `ability: saveType` — the `|| 'STR'` tail is retired. Both
   callers now pass an explicit value: addled → the constant; save face → the proven
   optionSaveType. **Byte-identical on every reachable healthy face** (disk Addle: old
   `undefined || 'STR'` → 'STR'; new: constant 'STR'. Synthetic save-bearing noOpportunityAttacks
   option: old tail passthrough; new: proven value — identical). A future caller passing neither
   would flow honest absence to stampConditionMeta (omits falsy faces) — no fabrication direction.
4. **Comment truthfulness**: the #1166 prone-branch dead-tail comment's "addled face (:173, no
   saveType…)" claim updated (the addled face now passes the constant; effect 'addled' can never
   be 'prone' — the dead-tail reasoning is unchanged); the stale line-number cites de-referenced
   (face names, not lines).

## 2. FACE 2 — spellThief fabrication-blessing pin flip + guard

### 2.1 Census (verify-first at current bytes)

| Face | Current bytes | Verdict |
|---|---|---|
| `spellThiefHandler.js:172` | `const saveType = auto.saveType \|\| 'INT';` — consumed by createSaveListener, the ability_use description, resolveThiefSaveOutcome descriptions | **CONFIRMED — LANDED (§2.2).** |
| `spellThiefHandler.js:246` | `logThiefSave`'s `saveType: auto.saveType \|\| 'INT'` — the SECOND fabrication site; `auto` was its ONLY use of the parameter | **CONFIRMED — LANDED (§2.2).** |
| The pin | `spellThiefHandler.test.js:382` — it.each row `['missing automation.saveType defaulting to INT', {}, 'INT']` (the #1166 §4 report; run2#1749 fix-then-pin lineage) | **CONFIRMED — FLIPPED (§2.3).** |
| Disk (read-only census) | Sole row `public/data/2024/classes.json:9936-9947` (Spell Thief — 2024-ONLY feature; 5e classes.json grep: ZERO hits) AUTHORS `saveType: "INT"` → the tail was **corrupt-only** | No data edit. |
| Consumers | automation/index.js:456 dispatcher (passes the disk row — healthy, byte-identical) · postCastRiderService (INERT lane, pinned — never calls handle) · restRules-longRest (recharge only) · automationInfoBuilder (SEPARATE lane — follow-on F1, report only) | Census clean. |

**Census discovery — the old pin was DOUBLY dishonest:** its `{}` fixture NEVER exercised the
tail. `makeAction`'s default automation AUTHORS `saveType: 'INT'` and `...overrides.automation`
with `{}` keeps it — the fixture launders the absence (the EXACT #1166 §2.3 raw-record lesson:
the honest missing face must ride the RAW record shape). The pin's LABEL blessed the fabrication
contract; its FIXTURE never even tested it. The flipped pin rides the raw shape (`delete
action.automation.saveType`).

### 2.2 The fix (LANDED — B5-13 validate-first + loud console.error + honest refusal, zero writes)

1. **Guard at the tail's position** (before ALL consumption and ALL state writes — verified:
   `buildSaveDc` is pure/no-write; the first write downstream is createSaveListener; the uses
   spend is far below): `if (!auto.saveType)` → `console.error('[spellThiefHandler] Refusing —
   automation row carries no saveType (never fabricate):', action)` + the file's OWN `refuse()`
   fleet idiom (logFeatureRefusal row + popup). W13=A player-facing row-corrupt refusal (S94a
   precedent — a corrupt AUTHORED row met by a player-facing press gets the refusal row; the
   contrast is the file's NaN-GATE store-hole face, which stays console-only). Reason token
   `saveType_missing`; popup `Spell Thief — the automation row defines no saving throw.`; row
   description `Spell Thief refused: the automation row defines no saving throw. Nothing spent.`
   ZERO state writes: no save listener, no use row, no spend, no block/stolen keys.
2. **Bare read**: `const saveType = auto.saveType;` — the lane's ONE derivation, validate-first-proven.
3. **Second site retired by threading, not duplication**: `logThiefSave` now takes the proven
   `saveType` (the `auto` param — whose only use was the tail — is gone); the roll row consumes
   `saveType` bare. Single source of truth (AGENTS.md: derive once); module-private with the one
   call site downstream of the guard (grep-verified).

### 2.3 The pin flip (strongest form — old→new evidence)

- **OLD (retired):** it.each row `['missing automation.saveType defaulting to INT', {}, 'INT']`
  — blessed the fabricated INT default; fixture never exercised the tail (§2.1).
- **NEW:** `it('refuses loudly with zero writes when the automation row carries no saveType')` —
  RAW record shape (`delete action.automation.saveType`), then: exact refusal popup toEqual ·
  console.error exactly once with the defect-naming message + the action · the fleet refusal row
  (`refusalLog('saveType_missing', …)`) as the ONLY addEntry call · `setRuntimeValue` /
  `createSaveListener` / `rollbackSpellEffects` NOT called. Mutant-proven (§3, M1).
- **KEPT (unedited assertions):** the WIS interpolation case (the run2#1749 lane's real purpose —
  a valid non-INT row drives every description) converted from it.each row to a standalone `it`,
  assertions byte-identical. The file header records the flip lineage.

## 3. RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| # | Run | Files | Tests | Failed | Notes |
|---|---|---|---|---|---|
| 1 | FIRST scoped — spellThief + addled + openHand handler + modal | 4 | 102 | 0 | Green on first run — the flip + strengthening were surgical; no first-run failure evidence needed |
| M1 | MUTANT 1 — spellThiefHandler.test.js with the `\|\| 'INT'` tail RESTORED | 1 | 47 | **1** | The flipped pin REDDENS ('refuses loudly…' ×) — pin strength proven; reverted, residue-grep clean |
| M2 | MUTANT 2 — addled caller without `saveType: ADDLED_META_SAVE_ABILITY` | 1 | 7 | **1** | The strengthened real-disk pin REDDENS (ability undefined ≠ 'STR') — constant locked; reverted, residue-grep clean |
| 2 | FINAL — run 1 + useModalHandlers control | 5 | 108 | 0 | 47 (spellThief) + 7 (addled) + 54 (controls) = 108 |
| 3 | Controls alone — openHand handler + modal + useModalHandlers | 3 | 54 | 0 | Green UNEDITED (openHandTechniqueHandler.test.js: ZERO edits) |

**Controls honored:** #1026's landed Addle pins (the 5e two-row write + the 2014 copy + the
falsy-rules default — addled suite tests 1–3) ran green UNEDITED · the openHandTechnique test
lane (S100[e] corrupt-option refusals · immunity-gate family · error handling) ran green UNEDITED ·
the spellThief suite's other 46 tests (censuses · trigger-gate refusals · NaN-GATE · bookkeeping ·
consumer keys) green UNEDITED · useModalHandlers (mocks the handler — import-graph control).
**Zero tests deleted-to-pass** (the blessing row was FLIPPED into the stronger refusal pin).

**Lint:** `npx eslint <4 edited files> --max-warnings 0` → CLEAN (exit 0).
**No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 sites, all benign).

## 4. Pins summary

| Pin | File | Action |
|---|---|---|
| `['missing automation.saveType defaulting to INT', {}, 'INT']` | spellThiefHandler.test.js | **FLIPPED** → strongest-form loud-refusal pin (raw-record shape; exact popup + console.error + refusal-row-only + zero writes) |
| real-disk Addle 5e producer pin | openHandTechniqueHandler.addled.test.js | **STRENGTHENED** — `ability: 'STR'` added to the objectContaining (the constant's value pinned at the consumer boundary; mutant-proven M2) |
| WIS interpolation case | spellThiefHandler.test.js | **KEPT** (it.each row → standalone it; assertions byte-identical) |
| save-face noOpportunityAttacks pin (`ability: 'STR'` full-equality) | openHandTechniqueHandler.addled.test.js | **KEPT UNEDITED** — the proven-saveType passthrough is byte-identical |

## 5. Follow-ons (REPORT, don't touch)

1. **automationInfoBuilder/spell.js:134/:139** — `saveType: auto.saveType || 'INT'` +
   `saveAbility: auto.saveAbility || 'INT'`: the SAME fabrication shape in the INFO-BUILDER lane
   (the display envelope CharReactions wraps as the executable `.automation`). SEPARATE lane +
   file (shared builder across many types; DIRTY in the working tree — an in-flight pass owns it);
   the builder lane carries its own pinned defaults (spell.test.js:435 pins `saveType: ''` →
   BARE). #1166 scoped face [c] to the handler only. **Class A census-first candidate for that
   lane's owner** — the #1216 guard + flip shape is the ready precedent.
2. **savePrompt.js:42 `auto.saveAbility || 'CON'` + :65 `config.saveType || 'CON'`** — the CON
   fallback family the dispatch EXPLICITLY reserved for **S138 face (c)** ("#1216's flip is the
   precedent a sibling queue line will cite for its CON-fallback guard"). The precedent is now
   banked in this record: validate-first guard at the consumption point · fleet refusal idiom ·
   strongest-form pin flip on the RAW record shape (the #1166 §2.3 delete-the-key discipline —
   fixtures with defaulting helpers launder absence). NOT touched (outside the fence).
3. **OpenHandTechniqueModal.jsx:162** — the chooser label hardcodes the 2024 copy for BOTH
   rulesets (under-reports the now-live 5e reaction denial) — the #1026 filed follow-on; a
   different face with its own disposition. Untouched.
4. **buildResultMessage.js:12** — dead-code candidate (Class E) — the #1026 filed follow-on.
   Untouched.
5. **executeActionManeuvers.js `|| 'WIS'`** — BATCH 4 owner-ruling STAY (pinned-intentional,
   #1166 §5). Informational — an existing ruling covers it; no dispatch.

## 6. Bottom line

- **FACE 1 VERDICT: FIXED.** The lane's last surviving STR laundering tail (the
  noOpportunityAttacks branch's `saveType || 'STR'`) is RETIRED; STR is now an explicit authored
  constant (`ADDLED_META_SAVE_ABILITY`) with the honest app-mechanics record (book carries no
  Addle save; the app's condition-save lane reads meta.ability; the choice is the app's). The
  addled caller passes it explicitly; the branch consumes bare; byte-identical on every reachable
  healthy face; the constant's value is pinned at the consumer boundary (mutant-proven).
- **FACE 2 VERDICT: FIXED.** Both `|| 'INT'` fabrication sites retired — ONE validate-first
  guard (loud console.error + fleet refusal row + popup, ZERO writes) at the single derivation
  point, the proven value threaded to the roll log. The fabrication-blessing pin is flipped to
  the strongest form on the RAW record shape; the census caught that the old fixture never even
  exercised the tail (the test-utils default laundered the absence — the #1166 §2.3 lesson,
  now applied).
- **Fence honored:** exactly 4 files edited (openHandTechniqueHandler.js + its addled test ·
  spellThiefHandler.js + its test) — git-diff-verified; openHandTechniqueHandler.test.js ZERO
  edits (ran as control); in-flight lanes (#1214/#1215: automationCollector, useSpellMetamagic-
  Gates, useConfirmableFlow, lastAttack producer) UNTOUCHED; automationInfoBuilder (dirty,
  other lane) UNTOUCHED; public/data + campaign data UNTOUCHED; git read-only; mutants reverted
  (residue-grep clean).
- **RAW: 5 scoped runs — final 5 files / 108 tests / 0 failed · both mutants red as designed ·
  lint clean (4 files, --max-warnings 0) · no-timers OK · zero tests deleted-to-pass.**
