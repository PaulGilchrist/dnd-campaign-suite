# fixpass #1194 — S162: wizard-chooser optionDetails dead-builder trace (Class E verify-trace)

LEAF EXECUTOR record, 2026-12-23. Queue source: `.opencode/plans/test-maintain-bugs.md` S162
(#1183 follow-on 1, orchestrator-triaged Class E = auto-dispatch). Precedent: #1183's record
(`.opencode/plans/fixpass-1183-wizard-chooser-tails.md`) built the picture this trace confirms
at the 100%-sure bar; the Class E charter (AGENTS.md, owner-approved 2026-12-20) governs
verify-trace → DELETE-on-proof + honest pin handling.

**VERDICT (FIRST): FULLY DEAD — all three handlers.** The `optionDetails` modal-payload field
in spellMasteryHandler, signatureSpellsHandler, and SavantHandler has ZERO consumers repo-wide
beyond their own builders + their own pins. DELETED per the dispatch's proven-dead branch.
The WarMagic lane (the field's only real readers) was never touched — it is the control that
proves consumers exist elsewhere, fed by its OWN handlers via different modalNames.

## 0. Fences honored

TOUCHED (exactly 6 files, `git diff --stat` vs HEAD = 24 insertions / 110 deletions):
`spellMasteryHandler.js` · `signatureSpellsHandler.js` · `SavantHandler.js` + their 3 co-located
test files + this plan file. NOT touched: the six anchor-shape producer files (#1191 in-flight),
concentrationService.js (#1193 in-flight), the WarMagic handlers/modals/tests (control lane),
beaconOfHopeHandler.js + test (#1183 site 4, outside fence), saveAttackHandler.js, all other
dirty entries in git status. Campaign data untouched (code-only lane); git read-only
(status/diff inspection only); full suite NOT run (orchestrator owns the checkpoint sweep);
no subagents spawned (leaf).

## 1. The full trace table — every `optionDetails` site in the repo

Method: content-grep `optionDetails` across ALL of `src/` (70 matches, 22 files — every hit
displayed, none truncated) + a repo-wide grep outside `src/` (server/, public/, root) which
found exactly 2 sites (data files). Every hit classified below. Bracket/template dynamic access
is impossible without the literal string appearing — all 70 sites accounted for.

### 1a. Producers — wizard chooser lane (IN SCOPE → DELETED)

| Site (pre-edit lines) | Role | Disposition |
|---|---|---|
| `spellMasteryHandler.js:65-75,86` | builder loop + `optionDetails` payload key (fresh-selection path; the currentLevel1&&2 path never had it) | **DELETED** (builder + key + #1183 census comment replaced by a #1194 retirement comment) |
| `signatureSpellsHandler.js:34-48,58` | builder loop (incl. #1183's casting_time guard) + payload key (no-selection path) | **DELETED** (same) |
| `signatureSpellsHandler.js:97` | `optionDetails: {}` empty key (selectedSpells path) | **DELETED** |
| `SavantHandler.js:37-51,62` | builder loop (incl. #1183's casting_time guard) + payload key | **DELETED** (same) |

### 1b. Producers — other lanes (OUT OF SCOPE → untouched)

| Site | Role | Why out |
|---|---|---|
| `warMagicCantripHandler.js:81-101` | WarMagic builder (bare `casting_time: s.casting_time`) | THE CONTROL — feeds WarMagicCantripModal via modalName `'warMagicCantrip'` (different dispatch entry, different state slot). Never edited (dispatch fence). |
| `warMagicSpellHandler.js:69-89` | WarMagic builder (bare) | Same — modalName `'warMagicSpell'`. Never edited. |
| `automationInfoBuilder/save.js:57,117` | `optionDetails: {}` info-card DEFAULTS (`SAVE_ATTACK_DEFAULTS` via `withAutoDefaults`) for save_attack/elemental_burst | Info-card synthesis lane for data-authored save automations; keyed by automation type — wizard types (spell_mastery/signature_spells/*_savant) never route here; reads `feature.automation`, never a modal payload. |
| `automationInfoBuilder/sorcery.js:17` | Same for warping_implosion (`WARPING_IMPLOSION_DEFAULTS`) | Same. |

### 1c. Readers (OUT OF SCOPE → untouched)

| Site | Reads | Fed by | Why out |
|---|---|---|---|
| `WarMagicSpellModal.jsx:8,93-97` | `optionDetails?.[name]?.level` / `.casting_time` prop | ONLY warMagicSpellHandler's payload (modalName `'warMagicSpell'`) | WarMagic lane — the control. The wizard choosers' modalNames (`'spellMastery'`/`'signatureSpells'`/`'*Savant'`) dispatch to their own state slots → their own modals; a cross-feed is structurally impossible (CharSpecialActions.jsx MODAL_DISPATCH :49-107). |
| `WarMagicCantripModal.jsx:7,90-91` | `optionDetails[name]?.casting_time` prop | ONLY warMagicCantripHandler's payload | Same. |
| `saveAttackHandler.js:64-68` (`applyOptionDetails`) | `auto.optionDetails` where `auto = action.automation` | DATA-AUTHORED automations (see 1d) | DIFFERENT OBJECT GRAPH: reads the action's automation definition; the wizard handlers write `payload.optionDetails` (modal payload) and NEVER touch `action.automation`. Wizard automation types route to the wizard handlers, not saveAttackHandler. |

### 1d. Data files outside src/ (OUT OF SCOPE → untouched)

| Site | Content | Lane |
|---|---|---|
| `public/data/2024/races.json:210` | Draconic Bloodline "Breath Weapon" automation (`save_attack`, `hasOptions: true`, cone/line `optionDetails`) | saveAttackHandler merge-lane INPUT data |
| `public/data/2024/classes.json:11032` | Warping Implosion automation (`hasOptions: true`, `_Warping_Implosion_option`) | Same |

(server/: ZERO hits. No campaign-data hits.)

### 1e. Tests — other lanes (OUT OF SCOPE → untouched)

`warMagicCantripHandler.test.js:207` · `warMagicSpellHandler.test.js:266` ·
`WarMagicCantripModal.test.jsx:17,29,58` · `WarMagicSpellModal.test.jsx:32` (WarMagic control
lane) · `saveAttackHandler.handle.test.js:4,174,182,189` (merge-lane pins) ·
`automationInfoBuilder/save.test.js:53,76,262,271` · `sorcery.test.js:120,205,214` (info-card
lane) · `warpingImplosionHandler.test.js:93` · `index.warpingImplosion.test.js:69` (fixture
automations — the saveAttack-lane input shape, NOT wizard payloads).

### 1f. Tests — the three handlers' own pins (IN SCOPE → handled in §3)

## 2. Payload-lifecycle proof (why the three payloads are dead) + per-handler verdicts

The full path of `payload.optionDetails` from builder to death, verified at current bytes:

1. **Builder** → `{ type: 'modal', modalName, payload: { …, optionDetails, … } }`.
2. **`executeHandler`** (`automation/index.js:693-740`) — PURE PASSTHROUGH (`return result`);
   no result logging, no serialization, no key copying. `makeSavantHandler`
   (`index.js:293-296`) — pure argument adapter (appends `school`), same.
3. **`handleAutomationClick`** (`CharSpecialActions.jsx:884-908`) — reads only
   `result.logEntries` (the three handlers return NONE — zero log calls in all three files),
   `result.type`, `result.modalName`, `result.payload`.
4. **`dispatchModalResult`** (`CharSpecialActions.jsx:101-107`) — exact-match MODAL_DISPATCH
   (`'signatureSpells'`, `'spellMastery'`) + `modalName?.includes('Savant')` →
   `setSignatureSpellsModal/setSpellMasteryModal/setSavantModal(payload)` → local `useState`.
5. **Render** (`CharSpecialActionsModals.jsx:217-237`) — `<Modal payload={state} onConfirm
   onClose />`: the payload rides as ONE prop (no spread into any other consumer — contrast
   WeaponKindMasteryModal's `{...spread}` lane, which is a different modal).
6. **Modal components** (all three READ in full): SpellMasteryModal destructures
   `{ level1Options, level2Options, currentLevel1, currentLevel2 }`; SignatureSpellsModal
   `{ level3Options, selectedSpells }`; SavantModal `{ school, spellOptions, selectedSpells }`.
   NONE reads optionDetails (read-verified + zero grep hits in all three files).
7. **Confirm lane** (`useWizardSpellConfirms`, `CharSpecialActions.jsx:637-682`) — reads only
   `.action` / `.school` from the modal state; `onConfirm` carries `(spell1, spell2)` STRINGS
   from the selects; `onXSelected` writes the spell-NAME runtime values and returns a popup
   (name/description only); modal state → null. **optionDetails dies with the state.**
8. **Log lanes**: no logEntries from the handlers; confirm popups carry no optionDetails;
   zero grep hits in any log-lane file.
9. **Envelope lanes**: zero hits in spellGates.js; the wizard choosers do not ride makePending
   (that is the beaconOfHope picker lane); no payload-key copies anywhere on this path.
10. **Other importers** of the three handlers (grep-verified): `automation/index.js` (handle
    dispatch — passthrough), `CharSpecialActions.jsx` (onXSelected confirms only), test files.
    No direct `handle()` caller outside dispatch reads the payload.

**Verdicts:** spellMasteryHandler — **FULLY DEAD → DELETED**. signatureSpellsHandler —
**FULLY DEAD → DELETED** (both payload sites). SavantHandler — **FULLY DEAD → DELETED**.

Dispatch-acknowledged consequence: **#1183's guards inside the signatureSpells/Savant builders
died with them** — the honest outcome of a proven-dead trace. The guards' loud-logging signal
has no current target rows anyway: #1183's census found 0 missing rows in the wizard L0-2
universe, and #1187's disk fix is RE-VERIFIED at current bytes this pass — the 2024
`Aura of Vitality` row (the sole silent row, level 3) now carries `casting_time: 'Action'`.

## 3. Deletions + pins handled (each pin + why)

### Source deletions (3 files)

- `spellMasteryHandler.js` — builder loop + `optionDetails` payload key + #1183 census comment
  (retired by #1183's own site-1 verdict) → replaced with a 7-line Class E #1194 retirement
  comment (regression guard: the WarMagic siblings DO carry the field; a future agent comparing
  the lanes must not "restore" it).
- `signatureSpellsHandler.js` — builder loop (incl. #1183 guard + census comment) + BOTH payload
  keys (no-selection path `optionDetails,` and selectedSpells path `optionDetails: {},`) →
  retirement comment.
- `SavantHandler.js` — builder loop (incl. #1183 guard + census comment) + payload key →
  retirement comment.
- No orphaned variables: `eligibleSpells`/`level3Spells`/`schoolSpells` all still feed the
  surviving `…Options` maps (eslint no-unused-vars clean confirms).

### Pins handled — spellMasteryHandler.test.js (4)

| Pin | Action | Why |
|---|---|---|
| `optionDetails toBeDefined` + title "…and optionDetails…" (fresh-selection modal test) | assertion + title-fragment DELETED | blessed the dead payload; the test's rest (options + empty current values) is a live contract — kept. |
| `optionDetails toBeUndefined` + title "…and no optionDetails…" (current-selections test) | assertion + title-fragment DELETED | blessed the dead payload's path-dependent shape; post-deletion the assertion is vacuous (undefined on ALL paths); rest (current selections + options) kept. |
| `optionDetails toBeDefined` inside the one-set selection loop | assertion DELETED | same blessing; rest (fresh-selection fallback behavior) kept. |
| whole test "uses fallback values in optionDetails when spell fields are missing" (:180-199) | test DELETED | its ENTIRE subject is the dead builder's output (#1183's bare-passthrough casting_time pin + the range/description/damage fallback blessings). Field-missing-row FILTER coverage survives at the :132-151 filtering test + :153-167 casting-time test. |

### Pins handled — signatureSpellsHandler.test.js (3)

| Pin | Action | Why |
|---|---|---|
| `optionDetails toEqual {Fireball/Counterspell/Haste}` block (modal options test) | block DELETED | blessed the dead payload; rest (level3Options, selectedSpells, action/playerStats/campaignName passthrough) kept. |
| whole #1183 test "omits casting_time loudly for a level-3 row lacking it" (:93-130, Silent Row + console.error spy) + its census comment | test DELETED | subject = #1183's guard + the dead payload; the guard dies with the builder (dispatch-sanctioned); its disk target row is fixed (#1187, re-verified). |
| `optionDetails toEqual({})` (selectedSpells-path modal test) | line DELETED | blessed the dead selectedSpells-path key; rest kept. |

### Pins handled — SavantHandler.test.js (3 + 2 stale comments)

| Pin | Action | Why |
|---|---|---|
| optionDetails assertion block (toBeDefined + Shield toEqual + Object.keys length) + title "…optionDetails…" (full-payload test) | block + title-fragment DELETED | blessed the dead payload; rest (school, spellOptions, selectedSpells, reference passthrough) kept. |
| whole #1183 FLIP test "should omit casting_time loudly when spell data lacks it…" (:193-229, Minimal Spell) + flip comment | test DELETED | same as the signatureSpells guard test. |
| 2 stale fixture comments ("casting_time keeps the … row disk-true so the #1183 guard stays silent…", :104-105 + :159-160) | comments DELETED; the disk-true `casting_time` VALUES kept | the comments documented values that existed ONLY to keep the now-deleted guard silent — stale references to deleted code; the values are harmless realistic fixture data (the Savant filter never reads casting_time). |

Zero pins deleted to pass an unrelated change: every deletion's subject IS the dead payload or
its guard. Zero test files deleted; every surviving test's live assertions intact.

## 4. RAW verification numbers

| # | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | The 3 edited handler test files + 9 controls (WarMagic modal ×2, warMagic handler ×2, beaconOfHopeHandler [#1183 site 4 — untouched face], CharSpecialActions.modalOnClose.arcane + signatureSpellsPopup [confirm-lane faces importing all three handlers], saveAttackHandler.handle [the other optionDetails reader lane], automation/index [savantHandle routing]) | 12 | **228** | **0** |

- Run 1 green on first execution (992ms, vitest 5.1.2). No pin-bug iterations.
- `npx eslint` on all 6 edited files (`--max-warnings 0`): **CLEAN — exit 0, zero warnings.**
- Compliance grep: `optionDetails` in the class-wizard fence dir → 9 matches, ALL census
  comments (the #1183 standard: "only census comments cite the retired tokens"); zero code/pin
  hits; test files → zero hits.
- `no-timers-guard`: N/A — pure deletion + comments; zero timer sites added or moved.
- Full suite NOT run (orchestrator owns the checkpoint sweep; scoped verification per dispatch).

## 5. Follow-ons (report, don't touch)

1. **[Informational — #1183 S119 fully retired] #1183's site 1-3 work is GONE by design**: the
   casting_time tails, the two guards, and the census comments #1183 landed inside the builders
   died with the builders — the dispatch's stated honest outcome. #1183's record remains the
   historical evidence; its §5 follow-on 1 (this dispatch) is now RESOLVED. No behavior
   regression: the payload key had zero consumers (§1-2); the modals' rendered output is
   byte-identical (they never read the field).
2. **[Informational — closed] #1183's follow-on 2 (Aura of Vitality data row)**: resolved by
   #1187 — re-verified at current bytes this pass (2024 row carries `casting_time: 'Action'`).
3. **[Informational — standing, owner discretion] #1183's follow-on 3 (chooser universe
   asymmetry)**: signatureSpellsHandler still offers ALL level-3 spells regardless of class while
   spellMastery/Savant filter by Wizard class. Semantics question — unchanged by this pass.
4. **[Informational — pre-existing dead-lane advisories in the test-file headers, NOT
   re-verified this pass] `onSignatureSpellsCast` (signatureSpellsHandler.test.js:5-8) and
   `onSavantLevelUp` (SavantHandler.test.js:5-8) are each flagged "zero production callers —
   recommend removing the orphan export from the source."** Both sit inside THIS fence's files
   but outside this dispatch's optionDetails scope — untouched here; future Class E dispatch
   candidates if the orchestrator wants them traced.
5. **[Housekeeping note for the orchestrator] the git diff of this pass is against HEAD, which
   predates #1183** — the diff's deletion side shows the pre-#1183 tail shapes; the working-tree
   final state (§3) is the correct net result. The #1183 working-tree changes to these same 6
   files are superseded by this pass for the builder region (the beaconOfHope site-4 guard is
   untouched and remains).
