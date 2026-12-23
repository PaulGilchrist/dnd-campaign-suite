# Fixpass #1187 — 2024 Aura of Vitality casting_time authoring (S163)

**Date:** 2026-12-22 · **Leaf executor** (no subagents) · **Status: LANDED**
**Queue line:** S163 — 2024 Aura of Vitality silent-row casting_time authoring [#1183 follow-on 2]
**Authorization:** ✅ Standing owner authorization, 2026-12-22 (test-maintain program) — recorded in `.opencode/plans/test-maintain-gated.md` line 43, owner verbatim: *"you have permission on a data change if that is what they report is needed."* S163's dispatch reports this authoring as needed (Class B book-text data correction under the STANDING data-authorization — no per-item owner ruling required).

## 1. Book cite (web source + value)

**Book value: Casting Time: Action** — Player's Handbook (2024), p. 244, Level 3 Abjuration (Cleric, Druid, Paladin). Multi-source web-verified (no single-source assumption):

| Source | Cited value | Page cite |
|---|---|---|
| Roll20 Compendium (Player's Handbook 2024) | "Casting Time: Action" | PH 2024 |
| The Thieves Guild | "Casting Time: 1 action" | Player's Handbook (2024), page 244 |
| DnD Lounge | "Casting Time: Action" | Player's Handbook 2024, pg. 244 |
| dnd2024.wikidot.com | "Casting Time: Action" | Player's Handbook (2024) |
| DumbDecision DTTTRPG Library | "Casting Time 1 action" | Player's Handbook (2024), p. 244 |

Cross-edition note (book governs — verified, not assumed): the **2014** spell healed as a **Bonus Action**; the **2024** rules changed the healing to happen on aura creation + at the start of each turn with **no Bonus Action** (school also changed Evocation → Abjuration). The 2024 disk row's own embedded description text already reads "Casting Time: Action" — the authored field now matches the row's own prose and the book.

**Dialect decision:** the 2024 census header states "title case is the 2024 dialect"; sibling rows carry `"casting_time": "Action"` (e.g. Acid Splash `spells.json:17`) and place the field between `concentration` and `level`. Authored value: `"Action"` at that exact position. NOT the 5e lowercase `'1 action'` dialect.

## 2. The exact diff

Cold-disk discipline honored: probe of :80 BEFORE editing (twice — at intake and again immediately pre-edit) → `http=000`, `curl_exit=7` (connection refused) both times. Server DOWN → window open.

```diff
diff --git a/public/data/2024/spells.json b/public/data/2024/spells.json
index d9d67bba8..aa317781e 100644
--- a/public/data/2024/spells.json
+++ b/public/data/2024/spells.json
@@ -837,6 +837,7 @@
         "ritual": false,
         "duration": "Concentration, up to 1 minute",
         "concentration": true,
+        "casting_time": "Action",
         "level": 3,
         "attack_type": null,
         "damage": null,
diff --git a/src/services/combat/automation/classifyBucket.2024-audit.test.js b/src/services/combat/automation/classifyBucket.2024-audit.test.js
index b3d03030b..8665b805e 100644
--- a/src/services/combat/automation/classifyBucket.2024-audit.test.js
+++ b/src/services/combat/automation/classifyBucket.2024-audit.test.js
@@ -67,7 +67,11 @@ const CASTING_GOLDEN_2024 = [
     ['8 hours', 'action'],
     ['12 hours', 'action'],
     ['24 hours', 'action'],
-    [null, 'action'],                    // missing casting_time (Aura of Vitality) — authored-data gap, reported 2026-10-19
+    // 2026-12-22 (fixpass #1187): the sole null-casting_time row on this disk
+    // (2024 Aura of Vitality — the known S59 silent row) authored casting_time
+    // 'Action' (2024 PHB p.244, multi-source web-verified). The null dialect no
+    // longer exists on disk, so it leaves the byte-exact census — the fixture
+    // moves WITH the data change (no-legacy law).
 ];
 const CASTING_GOLDEN_5E = [
     ['1 action', 'action'],
```

Two files only, both inside the fence:
- `public/data/2024/spells.json` — **one added line**, markers-only, no reformatting, no other field touched. This was the SOLE silent row: pre-edit node census of all 394 rows found exactly 1 row missing `casting_time` (aura-of-vitality).
- `src/services/combat/automation/classifyBucket.2024-audit.test.js` — the byte-exact casting_time census pin that explicitly registered this row's `null` dialect (`[null, 'action'] // missing casting_time (Aura of Vitality)`). No-legacy law: the fixture moves WITH the data change; the null dialect no longer exists on disk, so it leaves the golden set. The audit-trail comment records the migration.

**No code edited.** The #1183 guard (`signatureSpellsHandler.js:36-38`) is landed and correct — it stays as the honest reporter for any FUTURE silent row.

## 3. JSON-validity proof

```
$ node -e "JSON.parse(readFileSync('public/data/2024/spells.json')) ..."
JSON.parse: OK, rows: 394
aura-of-vitality casting_time: "Action"
key order: concentration,casting_time,level,attack_type   ← sibling dialect position
rows still missing casting_time: 0
```

## 4. Consuming-census result

**Who reads this row's `casting_time` (post-fix behavior):**

| Consumer | Face | Post-fix behavior |
|---|---|---|
| `signatureSpellsHandler.js:36-38` (#1183 guard, chooser tail) | reads `s.casting_time` for the level-3 universe | **GOES SILENT** — proven below. optionDetails now carries `casting_time: 'Action'` instead of `undefined` |
| Generic spell display lanes — `SpellDetails.jsx:6`, `SpellListItem.jsx:18`, `WizardStepSpells.jsx:561`, `RitualMasterModal.jsx:97` (all conditional `spell.casting_time && …`) | display | row now renders "Casting: Action" instead of hiding the line — honest display, no fabrication |
| `classifyBucket` (routing census lane) | bucket classification | `'Action'` → `'action'` bucket (same bucket as the old safe-default, now honest instead of defaulted); census pin migrated in the same change |
| `earlyReturns-generic.test.js` routing census | counts automation BLOCKS per file | **INVISIBLE** — the row already carried its `automation` block; adding a sibling display field adds no automation row (2024 consumed stays 79; no pin migration needed) |
| `spellPreparationService.auraOfVitalityFreeRecastLatch.test.js:57-58` (drift-throw guard on THIS row) | pins level/concentration/automation.type/healExpression only | **UNAFFECTED** — casting_time is not in its pin set; verified passing without edits |
| Guard-behavior tests (`SavantHandler`, `beaconOfHopeHandler`, `baneService`, `blessService`, `passWithoutTrace`, `signatureSpellsHandler.test.js`) | synthetic silent-row fixtures, NOT disk | **UNAFFECTED** — the guards' loud-honest-absence behavior remains pinned and passing |

**Guard-goes-silent proof (exact #1183 loop replicated against the real disk):**

```
level-3 universe size: 51
guard console.error firings on real disk: 0
Aura of Vitality in level-3 universe: yes | casting_time: "Action"
```

Zero firings across the entire 51-row level-3 universe — every 2024 Signature Spells open is now silent-faced for this row; the #1183 guard remains armed for any future silent row.

## 5. RAW vitest numbers

```
$ npx vitest run src/services/combat/automation/classifyBucket.2024-audit.test.js \
    src/services/automation/handlers/class-wizard/signatureSpellsHandler.test.js \
    src/services/rules/spells/spellPreparationService.auraOfVitalityFreeRecastLatch.test.js

 RUN  v5.1.2 /Users/paulgilchrist/Source/dnd-campaign-suite

 Test Files  3 passed (3)
      Tests  64 passed (64)
   Start at  23:54:14
   Duration  469ms (environment 67%, setup 12%, tests 10%, transform 7%, import 4%, worker 1%)
```

Scoped verification per dispatch: the signatureSpells lane + the data-completeness pins that read this row (classifyBucket casting_time census — migrated; aov-latch disk drift guard — untouched, passing). ESLint not applicable (no `.js`/`.jsx` source edited — the only JS edit is a test-file census fixture).

## 6. Follow-ons

1. **Stale-comment cleanup (comment-only, OUT of this fence — orchestrator dispatch):** two comments still describe the disk row as casting_time-silent as CURRENT state:
   - `src/services/automation/handlers/class-wizard/signatureSpellsHandler.js:26-28` ("the 2024 spells.json Aura of Vitality row (level 3) is casting_time-silent (the known S59 observation)") — the guard CODE is correct and stays; only the comment's present-tense disk claim is stale.
   - `src/services/automation/handlers/class-wizard/signatureSpellsHandler.test.js:93-96` (same S59 claim in the test's context comment; the synthetic Silent Row test itself remains valid and passing).
   Not edited here: the fence barred code edits, and these are contextual comments, not disk-shape pins.
2. **Queue bookkeeping (orchestrator):** S163 in `.opencode/plans/test-maintain-bugs.md` can be marked LANDED by this record; the #1176-census "S59 silent row" observation is now closed on disk (0 silent rows remain in `public/data/2024/spells.json`).
3. No data-authority escalation needed: the edit matched the book on first verify; no dual-reading, no compat branch, no campaign data touched (this is `public/data/**` rule data, not `public/campaigns/**`).
