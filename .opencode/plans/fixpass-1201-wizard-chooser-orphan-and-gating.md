# fixpass #1201 — wizard-chooser orphan-export trace (S180) + Signature Spells class-gating book-verify (S164)

**Date:** 2026-12-23 · **Lane:** class-wizard chooser files · **Fence honored:** edits ONLY in
`signatureSpellsHandler.js` + `SavantHandler.js` + their two test files. `spellMasteryHandler.js`
READ-ONLY control (untouched). No subagents spawned (leaf executor). Git read-only (no commits —
owner commits). Campaign data untouched (code-only lane; `public/data` read-only census only).

**Diff-stat caveat (same convention as #1194 §5):** `git diff --stat` against HEAD shows
4 files / +99 / −176 — the deletion side ALSO carries #1194's builder retirement (HEAD predates
it). This pass's net on the working tree as-dispatched: source −46 orphan lines / +10 helper
lines; tests = header rewrites + fixture migration + 3 added pins + 2 flipped pins, zero deleted.

---

## Per-half verdicts

| Half | Item | Verdict |
|---|---|---|
| HALF 1 | S180 `onSignatureSpellsCast` (signatureSpellsHandler.js) | **DEAD at the 100% bar → EXPORT DELETED.** Zero pins died with it (its test block was already removed in the 2026-10-15 suite trim — verified at current bytes + git history). |
| HALF 1 | S180 `onSavantLevelUp` (SavantHandler.js) | **DEAD at the 100% bar → EXPORT DELETED.** Zero pins died with it (same story; corroborated by docs/automations-manifest.json:2389). |
| HALF 2 | S164 Signature Spells chooser universe | **CLASS-GATED IN THE BOOK → sibling filter mirrored [Class C family extension].** The chooser now offers wizard level-3 spells only, via the SavantHandler idiom. Owner short-list NOT required — the book answers the question (BOOK > DATA > CODE); the two wizard siblings are the precedent. |

Both halves shipped independently; neither blocked the other.

---

## §1 — The 100%-bar trace table [S180]

Method: repo-wide ripgrep from the project root (covers `src/`, `server/`, `public/`, `docs/`,
`.opencode/`; honors .gitignore — `dist/` is build output of `src/` and cannot add callers), plus
targeted greps for every dynamic-access surface an ES-module named export could be reached through.

### `onSignatureSpellsCast` (was signatureSpellsHandler.js:122-162)

| Surface | Check | Result |
|---|---|---|
| Repo-wide name grep | `onSignatureSpellsCast` | **4 hits, ALL non-callers:** plan queue line (test-maintain-bugs.md:69) · #1194 record (fixpass-1194:193) · test-header advisory (comment) · the source definition itself. **Zero import/call sites.** |
| Production importers of the module | grep `signatureSpellsHandler` in src/ | Exactly 2: `automation/index.js:167` imports **`handle` only** (registered `signature_spells: handleSignatureSpells` at :485 — a static function reference, no name construction) · `CharSpecialActions.jsx:17` imports **`onSignatureSpellsSelected` only** (called at :640). |
| Test importers / mock factories | signatureSpellsHandler.test.js:25 · CharSpecialActions.modalMocks.jsx:302-304 | Both import/factory **`onSignatureSpellsSelected` only** — no reference to the dead export anywhere in tests. |
| Namespace / re-export | `import * as` / `export * from` the module | **Zero** (repo grep). |
| Dynamic import / bracket access | `import('...signatureSpells...')` · `[\`on${...}\`]`-style construction | **Zero.** A constructed lookup would still require the literal name (or its fragments) to appear somewhere for an exact-key hit — none exists. |
| The real cast lane (advisory corroboration) | `SignatureSpells_` used-key grep | The live flow is: `spellPreparationService.js` :333-335 / :836-838 / :938-948 stamp `SignatureSpells_<spell>_used` · `restRules-shortRest.js:286-289` + `restRules-longRest.js:385-388` re-arm · `spellCalc2024.js:739` reads the selection. **None imports or calls the export** — the advisory's claim holds at current bytes. |
| Test-block history | `git log -S onSignatureSpellsCast -- <test file>` | Added in `68cb5418d Add tests`; removed in the test-cleanup series (`2bd440b2e`, `d79ef96b9`, `6987e8dab`, `e316cb5b6`, `8385e677e`). Current test file imports only `handle, onSignatureSpellsSelected` — **zero pins existed at deletion time.** |

**Verdict: 100% dead → deleted** (Class E). The export's entire body (selection check, used-key
check, stamp write, popup) duplicated logic the live lanes own; nothing referenced it.

### `onSavantLevelUp` (was SavantHandler.js:95-140)

| Surface | Check | Result |
|---|---|---|
| Repo-wide name grep | `onSavantLevelUp` | **5 hits, ALL non-callers:** docs/automations-manifest.json:2389 (the corroborating advisory itself: "DEAD-LANE advisory: onSavantLevelUp zero callers [auto-grant never fires]") · plan queue line · #1194 record (:194) · test-header advisory (comment) · the source definition. **Zero import/call sites.** |
| Production importers of the module | grep `SavantHandler` in src/ | Exactly 2: `automation/index.js:273` imports **`handle` only** (wrapped by `makeSavantHandler` :293-296 for the four schools — static function references) · `CharSpecialActions.jsx:19` imports **`onSavantSelected` only** (called at :664). |
| Test importers / mock factories | SavantHandler.test.js:10 · automation/index.test.js:41-43 · CharSpecialActions.modalMocks.jsx:310-312 | All import/factory **`handle` / `onSavantSelected` only** — no reference to the dead export. |
| Namespace / re-export / dynamic | same greps as above | **Zero** on every surface. |
| Advisory corroboration (read-only claim) | spellCalc2024.js grep | :726-729 only **READ** the four `_School_Savant_selection` keys via `addRuntimeSelectionSpells` — no dispatch, no call. Holds at current bytes. |
| Test-block history | `git log -S onSavantLevelUp -- <test file>` | Added in `5ae51ea73 Wizard Savant`; removed in the same cleanup series. Current test file imports only `handle, onSavantSelected` — **zero pins existed at deletion time.** |

**Verdict: 100% dead → deleted** (Class E).

---

## §2 — Book cites + verdict [S164]

### Census at current bytes (pre-fix)

- `signatureSpellsHandler.js` offered **ALL level-3 spells regardless of class** at BOTH universe
  sites (`allSpells.filter(s => s.level === 3)` — the no-selection branch and the already-selected
  branch). Filing premise confirmed.
- Controls (READ-ONLY): `spellMasteryHandler.js` filters `isWizardSpell` (classes lowercase-equals
  'wizard') + level 1-2 + casting-time Action. `SavantHandler.js` filters school + level 0-2 +
  `s.classes?.includes('Wizard')`. The two wizard siblings gate the class; signatureSpells did not.
- Data shape: `classes` exists on **every** level-3 row in both rulesets (5e: 43 lv3 rows, 0
  missing; 2024: 51 lv3 rows, 0 missing). Wizard-class casing is **uniformly `'Wizard'`** across
  ALL rows of both files. Non-wizard lv3 rows the old chooser wrongly offered: **15 (5e) / 20
  (2024)** — e.g. `Beacon of Hope [Cleric]`, `Call Lightning [Druid]`, 2024 `Aura of Vitality
  [Cleric,Druid,Paladin]`.
- Grant surface: automation type `signature_spells` exists in exactly ONE disk row —
  `public/data/2024/classes.json:13226-13234`, **Wizard level 20**. (The 2014 row
  `public/data/classes.json:13403-13406`, "Signature Spell" singular, carries NO automation block.)
  The chooser is reachable only by Wizard characters in either ruleset's data.

### Book text (web-verified, multi-source per edition)

- **2014 (2014 PHB p.115 / 5e SRD):** "Choose two **3rd-level wizard spells** in your spellbook as
  your signature spells. You always have these spells prepared, they don't count against the number
  of spells you have prepared, and you can cast each of them once at 3rd level without expending a
  spell slot…" — **explicit class gate** ("wizard spells"). Sources agreeing verbatim:
  dndcampaignplanner.com/srd · dndncc.wikidot.com/wizard · tavernsong.app/srd/2014 ·
  wyrmworkspublishing.com · farreachco.com.
- **2024 (2024 PHB, Wizard level 20):** "Choose two level 3 spells **in your spellbook** as your
  signature spells. You always have these spells prepared, and you can cast each of them once at
  level 3 without expending a spell slot. When you do so, you can't cast them in this way again
  until you finish a Short or Long Rest…" — restricted via "your spellbook", the Wizard's own
  class-resource book; the feature is a Wizard class feature in both editions. rpgbot.net 2024
  guide: "Identical to the 2014 version." Sources agreeing: roll20.net compendium ·
  dnd2024.wikidot.com · aiedd.org/en/wizard-2024 · dndden.com.
- **App-data alignment (read-only check):** both disk rows match their edition's book text
  verbatim (the 2014 row even carries the "mastery over two powerful spells" flavor line). No data
  edit needed; Data Authority untouched.

### Verdict

**Class-gated in the book → mirror the sibling filter [Class C family extension].** Not
book-silent: 2014 is explicit ("wizard spells"); 2024 restricts through the spellbook (a
Wizard-exclusive resource) — either way the universe is the Wizard's own level-3 spells, which is
exactly what the siblings' `classes` filter expresses in this app's data model. The owner
short-list was NOT required (the book answers; the siblings are the landed precedent).

**Implementation (minimal, sibling idiom):** one module-level helper in signatureSpellsHandler.js —

```js
async function loadWizardLevel3Options(rules) {
    const allSpells = await loadSpells(rules || '2024');
    return allSpells.filter(s => s.level === 3 && s.classes?.includes('Wizard'));
}
```

— the SavantHandler `classes?.includes('Wizard')` idiom (closest sibling; disk casing uniform),
called by BOTH universe sites (the previously duplicated load+filter pair collapsed — the repo's
no-duplication rule; the `rules || '2024'` ruleset-default contract is preserved byte-identical and
stays pinned by the existing ruleset it.each). Multi-class rows listing Wizard (e.g. `Animate Dead
[Cleric,Wizard]`, `Blink [Sorcerer,Wizard]`) are included — same semantics as both siblings.
`onSignatureSpellsSelected`'s accept-any-name validation is pre-existing and out of S164 scope
(the modal now only offers gated options) — reported below, not touched.

---

## §3 — Pins handled

**Signature Spells test file (signatureSpellsHandler.test.js):**
- **2 pins FLIPPED** (strongest form — exact-array equality, never deleted): both
  `level3Options` pins (no-selection branch + already-selected branch) flipped from
  `['Fireball','Counterspell','Haste']` to `['Fireball','Counterspell','Haste','Animate Dead']` —
  the array equality simultaneously proves Call Lightning's EXCLUSION and Animate Dead's INCLUSION.
- **Fixture migrated disk-true** (the #1197/#1199 idiom — migrated, not rewritten): the three
  existing rows gained their real 2024 `classes` values from `public/data/2024/spells.json`
  (Fireball `[Sorcerer,Wizard]` · Counterspell `[Sorcerer,Warlock,Wizard]` · Haste
  `[Sorcerer,Wizard]`); two new disk-true control rows added — `Animate Dead [Cleric,Wizard]`
  (multi-class-includes-Wizard inclusion control) and `Call Lightning [Druid]` (level-3 non-wizard
  exclusion control). Without the migration the new filter would have emptied the fixture universe.
- **3 pins ADDED** — new `wizard class-gated universe (#1201/S164)` describe: (1) excludes a
  level-3 spell whose classes lack Wizard; (2) includes a multi-class level-3 spell listing
  Wizard; (3) the honest empty-universe refusal — when NO level-3 row is a wizard spell the handler
  returns the existing `'No level 3 spells available.'` popup (not a modal with empty options).
- **Zero tests deleted.**

**Savant test file (SavantHandler.test.js):** header advisory rewritten to the LANDED record.
**Zero pin changes** — `onSavantLevelUp` had no test at deletion time (block removed in the
2026-10-15 trim; verified by git history + current-byte import list).

**Honest-pin record for the two deleted exports (Class E discipline):** NEITHER export had any
pinning test when deleted — `onSignatureSpellsCast`'s block was removed in `68cb5418d`→cleanup
series and `onSavantLevelUp`'s in the same series; both current test files import only the live
exports. **Zero pins died with the deletions**; the test headers now carry the landed record so the
advisories are not re-filed.

---

## §4 — RAW vitest numbers

Scoped verification only (per discipline — never the full suite):

```
npx vitest run signatureSpellsHandler.test.js SavantHandler.test.js
  Test Files  2 passed (2)
       Tests  35 passed (35)
    Duration  406ms

npx vitest run spellMasteryHandler.test.js automation/index.test.js \
  CharSpecialActions.signatureSpellsPopup.test.jsx \
  CharSpecialActions.modalOnClose.arcane.test.jsx beaconOfHopeHandler.test.js   [CONTROLS]
  Test Files  5 passed (5)
       Tests  77 passed (77)
    Duration  796ms

npx eslint <4 affected files> --max-warnings 0  →  LINT CLEAN
```

Controls covered: the spellMastery sibling chooser lane · the Savant dispatch lane
(automation/index.test.js) · both CharSpecialActions consumer suites that import the live handler
exports · #1183's beaconOfHope site-4 pins. Post-delete content-grep: the only remaining mentions
of the two deleted names in `src/` are the two new record comments in the test headers.

---

## §5 — Follow-ons (report, don't touch)

1. **docs/automations-manifest.json:2389** — the Savant entry still carries the stale
   "DEAD-LANE advisory: onSavantLevelUp zero callers [auto-grant never fires]" text after the
   export deletion. Manifest is outside this fence; the owner/manifest lane may retire the clause.
   (No manifest entry mentions `onSignatureSpellsCast` — repo grep confirmed.)
2. **spellPreparationService.signatureUpcastPayment.test.js:37** — its comment cites
   "signatureSpellsHandler.js:116" for the latch bytes; this pass's helper (+10 top lines, −2 at
   the branch sites) shifted the cited region ~+9 lines. Cosmetic cite drift — the #1198 precedent
   classes this as CLOSED-AS-RECORD/harmless to the content-grep discipline; the file is outside
   the fence.
3. **2014 data asymmetry (informational, data-authority lane):** the 2014 "Signature Spell" row
   (classes.json:13403) carries NO automation block, so 5e-ruleset characters never reach the
   chooser — only the 2024 row (with `signature_spells`) does. A data-completeness question for
   the data queue; `public/data` edits require owner authorization + cold disk, so it is NOT
   touched here.
4. **`onSignatureSpellsSelected` accepts any two distinct names** (no level-3/wizard validation of
   the submitted pair) — pre-existing; out of S164's chooser-universe scope; the modal now only
   offers gated options. Reported only.
5. **No casting-time follow-on:** the verified book texts for BOTH editions carry no casting-time
   restriction on Signature Spells (the "1 action" clause does not appear in either edition's
   text — checked across all cited sources), and neither disk row authors one. Nothing to mirror
   from spellMastery's Action filter on this point.
