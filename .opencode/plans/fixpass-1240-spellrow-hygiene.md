# fixpass #1240 — S213: spell-row data hygiene batch (Class C family extension + Class B completeness/verify)

**Executor:** LOCAL subagent, fixpass #1240 (LEAF — no subagents, git read-only, scoped vitest only, campaign data untouched, full suite NOT run). **Date:** 2026-12-23.
**Queue line:** `.opencode/plans/test-maintain-bugs.md` S213 — the three spell-data-row faces (#1233 follow-on 3 + #1233 follow-on 4 + #1237 follow-on 4).
**Predecessor records read at current bytes:** `.opencode/plans/fixpass-1233-savedc-family.md` (face (a)'s canonical shape — the saveDc:'ability'→'spell_save_dc' flip + the fabricated-saveAbility removal, 21-of-22; follow-ons 3+4) + `.opencode/plans/fixpass-1237-spellcalc-residuals.md` (follow-on 4 — the Light-classes census byproduct).
**Fence honored (edit ONLY):** `public/data/spells.json` + `public/data/2024/spells.json` + `public/data/2024/classes.json` (the named rows) + the two test files pinning the forcecage rows. In-flight lanes UNTOUCHED: races.json ×2 + CharActions.jsx + savePrompt.js (#1238), conditionEffects.js (#1239) — verified via git status (all show foreign modifications; zero contact from this pass).

---

## COLD-DISK GATE (pre-edit, binding)

`curl -sf --max-time 2 http://localhost:80/` → **HTTP 000, connection refused (no listener)** — cold-disk verified BEFORE any data edit. All three data faces proceeded.

---

## [FACE (a)] inert-saveAbility removals — **LANDED: Class C family extension of #1233's adjudicated shape (3 removals, markers-only)**

### Current-bytes census (re-grepped per the dispatch's warning — the queue's "21-of-22" cite is STALE, pre-#1233)

Repo-wide walk of `public/data/**` (spells ×2, classes ×2, races ×2, feats ×2, maneuvers): **40 rows carry `saveDc:'spell_save_dc'`** (15 in 5e spells + 22 in 2024 spells + 3 in 2024 classes + 0 elsewhere); **exactly 3 outliers carry `saveAbility`** — and they are EXACTLY the three rows the queue names:

| Row | File:line (pre-edit) | Shape | classes (the row's own) |
|---|---|---|---|
| Counterspell (reaction_counterspell) | public/data/spells.json:2346 | `saveDc:'spell_save_dc', saveType:'CON', saveAbility:'CHA'` | Sorcerer, Warlock, Wizard |
| Counterspell (reaction_counterspell) | public/data/2024/spells.json:3107 | identical | Sorcerer, Warlock, Wizard |
| Mass Fear option (Stalker's Flurry lv11, attack_rider options[1]) | public/data/2024/classes.json:8884 | `saveType:'WIS', saveDc:'spell_save_dc', saveAbility:'WIS'` | Gloom Stalker ranger feature |

After removal: **40-of-40 `spell_save_dc` rows carry NO saveAbility** — the canonical shape #1233 established is now the whole family. No other identical instance exists anywhere in `public/data/**` (the Class C family is COMPLETE with this batch).

### Inertness verification — the consumer census at current bytes (every read site traced)

1. **`buildSaveDc` (savePrompt.js:36-59)** — the resolution lane #1233 established: `saveAbility` is read ONLY in the `saveDc:'ability'` branch (:42 `auto.saveAbility || 'CON'`). The `spell_save_dc` branch (:48-55) reads `playerStats.spellAbilities.saveDc` (fallback :52-54: `8 + spellMod + prof` with a HARDCODED `'CHA'` modifier fallback at :53 — a literal in the branch, NOT a read of `auto.saveAbility`). **Inert on all three rows.** (savePrompt.js is the #1238 in-flight lane — READ-ONLY here, cited at current bytes.)
2. **Counterspell — `counterSpellHandler.js`** never reads `saveAbility` (grep: zero hits; saveType hardcoded 'CON' at :142/:203/:223 — pinned as-is by its own test header; `buildSaveDc(auto, playerStats)` at :138). The only other reader: **`automationInfoBuilder/reaction.js:352`** (`saveAbility: auto.saveAbility || 'CHA'`) — the fallback IS 'CHA', so even if that builder consumes the disk row, the emitted value is byte-identical pre/post removal; its `saveBonus` (:343/:353) hardcodes Charisma independently of saveAbility. **Value-identical → inert.**
3. **Mass Fear — full trace:** `attackRiderHandler.js:985-995` delegates `option.effect === 'mass_fear'` to `resolveMassFear` at the TOP of `applyRiderEffect` — BEFORE `buildRiderEffect` (:1054, which stamps `option.saveAbility` at :690) and `handleRiderSave` (:1064, which passes it at :846) → **both stamp sites unreachable for this option**. The sole reader is `massFearHandler.js:61` (`saveAbility: option.saveAbility || 'WIS'` fed to `buildSaveDc` — inert per trace 1; fallback value 'WIS' == the disk value anyway) — and `buildMassFearConfig`'s return (:71) carries NO saveAbility; the handler's log/prompt rows (:157-186, :204-209) never mention it. `createSaveListener`/`buildPromptPayload` (savePrompt.js:61-96, :263-280) never read `saveAbility`. **No component or step reads `option.saveAbility`** (grep across components/ + combat/steps/: zero non-test hits; versatileTricksterHandler's `tripOption.saveAbility` reads are the VT row, a different feature). **Inert.**

### Book rationale (the #1233 shape, per face)

- **Counterspell ×2:** `saveAbility:'CHA'` fabricates a fixed DC-ability claim on a `spell_save_dc` row — the book's general rule (PHB'14 p.205 / PHB'24: spell save DC = 8 + the CASTER's spellcasting-ability modifier + proficiency bonus; #1233's 4+ source verification stands) grants no fixed ability, and CHA fits only 2 of the row's own 3 classes (Sorcerer/Warlock CHA; **Wizard INT**). The row's `saveType:'CON'` (the book's target save — "the creature makes a Constitution saving throw", 2024 text on disk at :3075) STAYS.
- **Mass Fear:** same shape on the feature lane — a fixed `saveAbility` on a `spell_save_dc` row is inert + contradicts the token's meaning. The row's `saveType:'WIS'` (its own description: "Wisdom save or be Frightened") STAYS. Class C: the identical instance of the shape #1233 adjudicated for the spell rows; the queue dispatched it by name.

### Behavior: ZERO change

All three fields are inert on every live read path (traces 1-3); the two fallback values that would apply post-removal are byte-identical to the removed values ('CHA'→'CHA' at reaction.js:352; 'WIS'→'WIS' at massFearHandler.js:61 — and neither fallback is even reached on the `spell_save_dc` branch). Data-truth alignment only.

---

## [FACE (b)] forcecage `saveType:'CHA'` completeness authoring — **LANDED: Class B data-truth authoring (2 additions, markers-only)**

### Book verification — RE-CITED this pass (fresh fetches, not memory)

- **2014** — dnd5e.wikidot.com/spell:forcecage (FETCHED this pass; "Source: Player's Handbook", 7th-level evocation): "A creature inside the cage can't leave it by nonmagical means. If the creature tries to use teleportation or interplanar travel to leave the cage, **it must first make a Charisma saving throw**. On a success, the creature can use that magic to exit the cage. On a failure, the creature can't exit the cage and wastes the use of the spell or effect." — matches #1233's cite verbatim (whose 7-source 2014 census stands: DDB Basic Rules 2014 p.243 + Thieves Guild "Save: Charisma" + thedragonstable + RollQuest + PlaneFoundry + Silvarian's Notes + spiralworlds).
- **2024** — dnd2024.wikidot.com/spell:forcecage (FETCHED this pass; "Source: Player's Handbook", Level 7 Evocation (Bard, Warlock, Wizard)): "...If the creature tries to use teleportation or interplanar travel to leave, **it must first make a Charisma saving throw**..." — matches #1233's face-4 cite.
- **Internal cross-check:** the app's own description text carries the book text on both rows — 5e spells.json:4679 (post-edit; :4680 pre-edit) "...it must first make a charisma saving throw..."; 2024 :5861 (post-edit; :5862 pre-edit) "...it must first make a Charisma saving throw...".

### The live lane hardcodes CHA (verified at current bytes) + the block is consumer-dead

- `forcecageHandler.js:235` — `adjudicateForcecageCageSave` → `createSaveListener(..., { saveType: 'CHA', saveDc: cage.dc, ... })` (the teleport-attempt gate save).
- `forcecageHandler.js:370` — `imprisonTarget` te stamp: `saveAbility: 'CHA'` on the forcecage targetEffect.
- The 2024 row's TOP-LEVEL `dc: { dc_type: 'CHA', dc_success: 'none' }` (2024/spells.json:5889-5892 post-edit; :5890-5893 pre-edit) already names CHA; the 5e row carries no top-level dc field — the automation block is its only save-type surface.
- **Consumer-dead verified:** `forcecageService.js:26-38` (read at current bytes) synthesizes the envelope entirely from hardcoded literals (`saveDc:'ability'` + `saveAbility:'CHA'` + per-edition diskRow + `range: spell.range`) — **`spell.automation` is never read from disk**; the generic arm is unreachable (the name-keyed chain arm `handleForcecage` intercepts — #1233's census). The authored field has ZERO consumers — pure data completeness.

### Authoring

`"saveType": "CHA"` added to both forcecage automation blocks, placed after `saveDc` (the saveDc/saveType adjacency idiom the Counterspell rows use). The data now names the book's target save AND matches the live lane's hardcode AND the 2024 row's own dc block. #1233's follow-on 4 reserved exactly this: "Adding `saveType:'CHA'` to the (consumer-dead) blocks would be data-completeness authoring."

---

## [FACE (c)] Light-classes book-verify — **KEEP-WITH-EVIDENCE: both rows are BOOK-TRUE within the app's class scope; ZERO edits**

### The app's rows (current bytes)

- 5e `public/data/spells.json:6595-6600`: `classes: ["Bard", "Cleric", "Sorcerer", "Wizard"]` (+ `subclasses: ["Lore"]` — see observation below).
- 2024 `public/data/2024/spells.json:8178-8183`: `classes: ["Bard", "Cleric", "Sorcerer", "Wizard"]`.

### Book verification — multiple authoritative mirrors each edition

**2014 PHB — Light list = Bard, Cleric, Sorcerer, Wizard (+ Artificer from TCE 2020):**
1. **The official WotC 2015 spell-lists PDF** (DnD_SpellLists_1.0.pdf, wizards.com — the canonical PHB'14 class-list compilation): Bard cantrips include Light; **Cleric cantrips: "Guidance, Light, Mending, Resistance, Sacred Flame, Spare the Dying, Thaumaturgy"** — Cleric IS on the 2014 list.
2. **5etools** (light-phb, PHB'14 p255): classes tagged per source — `bard_phb`, `cleric_phb`, `sorcerer_phb`, `wizard_phb` (the four PHB'14 base classes) + `artificer_tce` (the TCE addition).
3. dnd5e.wikidot.com/spell:light: "Spell Lists. Artificer, Bard, Cleric, Sorcerer, Wizard."
4. dnd5e.info (SRD 5.1): "Class(es): Bard, Cleric, Sorcerer, Wizard" (the SRD excludes Artificer).
5. Corroborating mirrors (all four + Artificer): DungeonLib (2014), 5e-spellbook.app, Pocket DM, DND Toolkit, rpgstack, Arcana Labs.

**2024 PHB — Light list = Bard, Cleric, Sorcerer, Wizard (+ Artificer):**
1. dnd2024.wikidot.com/spell:light (SRD 5.2.1, "Source: Player's Handbook"): "Evocation Cantrip (Artificer, Bard, Cleric, Sorcerer, Wizard)".
2. dnd-wiki.org Light (5e24), citing **PHB 5e24 p.292** (ISBN 9780786969821): "Casters: Artificer, Bard, Cleric, Sorcerer, Wizard".
3. Silvarian's Notes (SRD 5.2.1): Bard, Cleric, Sorcerer, Wizard. d20s.com (SRD 5.2.1 p.144): same four. DungeonLib 2024 / 5e-spellbook.app 2024 / dicewilldecide: the five (with Artificer).
4. Loreify (PHB 2024 review): "keeps Light as an evocation cantrip for Bards, Clerics, Sorcerers, and Wizards." play5e.net + dd2024.fr: the four.

**The app-scope ruling:** `grep -c "Artificer"` → **ZERO in BOTH classes.json files** — the app does not model the Artificer class in either ruleset. Within the app's class scope, the complete book list for Light in BOTH editions is exactly **Bard, Cleric, Sorcerer, Wizard** — byte-identical to both app rows. **ALIGNED — no edit, no pin handling.**

**Honest note:** the executor's prior memory ("Light is not on the 2014 Cleric list") was WRONG — the official WotC PDF + 5etools' per-source tags settle it. The dispatch's book-verify-first discipline (not memory) is what caught this; recorded so no future pass "fixes" the Cleric entry on a memory hunch.

### Observation (recorded, NOT actioned — outside the queue's named face)

The 5e Light row carries `subclasses: ["Lore"]`. 5etools shows many more XPHB/XGE-era subclass granters for Light (Arcana Cleric, Lore Bard, Divine Soul Sorcerer, Eldritch Knight Fighter, Evoker Wizard, Light-domain Cleric, ...); the app's single "Lore" tag matches no clean book list. The spell-row `subclasses` field's semantics + consumer lane are unadjudicated and OUTSIDE this queue line's named face (the classes list) — filed as follow-on 3, not touched (markers-only discipline).

---

## Exact diffs (all hunks — markers-only; snapshot-diff-verified, zero stray bytes)

Pre-edit snapshots of all 5 edited files taken to `/private/var/folders/.../T/opencode/fixpass-1240-snap/` (the tree carries #1233's landed-uncommitted hunks + foreign in-flight state — the snapshot diffs isolate EXACTLY this pass's changes).

```diff
--- a/public/data/spells.json (5e)
@@ Counterspell (:2346)
             "saveDc": "spell_save_dc",
             "saveType": "CON",
-            "saveAbility": "CHA",
             "range": "60 ft",
@@ Forcecage (:4707)
         "automation": {
             "type": "forcecage",
             "saveDc": "spell_save_dc",
+            "saveType": "CHA",
             "duration": "1 hour",

--- a/public/data/2024/spells.json
@@ Counterspell (:3107)  — identical hunk to the 5e twin
@@ Forcecage (:5896)
         "automation": {
             "type": "forcecage",
             "saveDc": "spell_save_dc",
+            "saveType": "CHA",
             "duration": "Concentration, up to 1 hour",

--- a/public/data/2024/classes.json
@@ Mass Fear option (:8884)
                   "saveType": "WIS",
                   "saveDc": "spell_save_dc",
-                  "saveAbility": "WIS",
                   "condition": "frightened",

--- a/src/services/rules/features/forcecageService.test.js  (pin — REQUIRED: toEqual is exact-match)
@@ describe title (:109)
-    describe('disk canon — ... the saveDc face is the book-true caster-DC token (S138 #1233)', () => {
+    describe('disk canon — ... the saveDc face is the book-true caster-DC token (S138 #1233); the saveType face is the book CHA target save, consumer-dead (S213 #1240)', () => {
@@ disk-canon pin (:131-138 pre-edit)
             // ... so the old `toEqual(AUTO)` full-equality no
             // longer describes the disk row.
+            // S213 #1240 face (b): the disk rows now author saveType 'CHA' — the
+            // book's target save ("must first make a Charisma saving throw", both
+            // editions) + the live lane's hardcode (forcecageHandler.js:235 save
+            // listener + :370 te stamp). The block stays consumer-dead (the
+            // service synthesizes the envelope — forcecageService.js:30-42 never
+            // reads spell.automation); the SERVICE envelope carries NO saveType
+            // (aligning it = the same filed owner follow-on as the saveDc face).
             expect(fc.automation).toEqual({
                 type: 'forcecage',
                 saveDc: 'spell_save_dc',
+                saveType: 'CHA',
                 duration: expectAuto.duration,
                 ...

--- a/src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.forcecage-envelope.test.js  (COMMENT/TITLE TRUTHFULNESS ONLY — assertions byte-identical; #1233 pin-#3 precedent)
@@ ENVELOPE_ROWS comment registry (:157 pre-edit)
   // byte — that is the face this file's bug-pin owns.
+  // S213 #1240 face (b) adds a THIRD divergent face: the disk rows now author
+  // saveType 'CHA' (the book's target save — "must first make a Charisma saving
+  // throw", both editions; the live lane hardcodes it at forcecageHandler.js
+  // :235 save listener + :370 te stamp) while the SERVICE envelope carries no
+  // saveType field at all (the disk block stays consumer-dead; service
+  // alignment = the same filed owner follow-on as the saveDc face).
@@ it() title (:177 pre-edit)
-    ... (edition fields mirror disk; the saveDc face diverged at S138 #1233 — see the ENVELOPE_ROWS comment)`, async () => {
+    ... (edition fields mirror disk; the saveDc face diverged at S138 #1233 and the saveType face at S213 #1240 — see the ENVELOPE_ROWS comment)`, async () => {
```

The disk-canon `toEqual` update was REQUIRED (exact-match equality — the old pin would redden on the new disk bytes); it is the pin strengthening the strongest form, never delete-a-test-to-pass. The envelope test's `toMatchObject` disk precondition (:143-144, duration/concentration) and its ENVELOPE_ROWS service literals (:162-172) are unaffected — assertions byte-identical.

## JSON-validity proofs (after the edits)

`JSON.parse` clean on all three files; top-level row counts UNCHANGED (edits are field-level only):
- `public/data/spells.json` — VALID, 343 rows; Counterspell automation = `{type, casting_time, saveDc:'spell_save_dc', saveType:'CON', range, dc_type, dc_success, status_effects}` (no saveAbility); Forcecage automation = `{type, saveDc:'spell_save_dc', saveType:'CHA', duration:'1 hour', concentration:false, ruleset:'5e', range:'100 feet'}`.
- `public/data/2024/spells.json` — VALID, 394 rows; Counterspell/Forcecage shapes as above (2024 duration/concentration/ruleset preserved).
- `public/data/2024/classes.json` — VALID, 12 classes; Mass Fear option = `{name, effect:'mass_fear', saveType:'WIS', saveDc:'spell_save_dc', condition:'frightened', duration:'until_start_of_next_turn', range:'10_ft'}` (no saveAbility).
- `git diff public/data/2024/classes.json` = exactly 1 deletion line (the file was clean pre-edit); both spells.json diffs = the 4 hunks above + the pre-existing foreign hunks (#1233's 4 + #1187 aura-of-vitality :837 + #1206 Stone Skin :12600 — untouched, distinct from mine).

## Pins flipped/added

| # | File | Action |
|---|---|---|
| 1 | forcecageService.test.js disk-canon | **UPDATED** — `toEqual` + `saveType:'CHA'`; describe title + S213 comment block record the authoring (book cite + the :235/:370 hardcodes + consumer-dead status). The `saveAbility` toBeUndefined pin (:123) stays TRUE (nothing re-added it). Mutant-redundant: the toEqual now pins every disk field including the new one. |
| 2 | useAreaEffectHandlers.forcecage-envelope.test.js | **TITLE/COMMENT TRUTHFULNESS ONLY** — the divergence registry records the saveType face; assertions byte-identical; ran green (4 tests in batch 1). |
| — | Counterspell ×2 + Mass Fear removals | **NO existing pin covered the removed faces** (verified by grep: signatureUpcastPayment.test.js:99-103 reads the disk 2024 Counterspell row but pins `level` only; counterSpellHandler ×4 / massFearHandler ×3 / attackRiderHandler / stalkersFlurry lanes are ALL synthetic fixtures; massFearHandler.saveResults.test.js's classes.json mentions are comments). The removals are therefore unpinned — a repo-wide census pin is filed as follow-on 1 (no natural existing home: counterSpellHandler.test.js does not import spells.json; spells5eSrdAudit is 5e-SRD-scoped; bolting disk imports onto the synthetic lanes would change their character). |
| — | savePrompt.test.js:98 (the CON-default pin) | **KEPT UNEDITED, NOT RUN** — savePrompt.js is the #1238 in-flight lane; its test file was deliberately excluded from this pass's runs to avoid conflating #1238's in-flight state with this pass's results. The inertness claim cites savePrompt.js at the bytes read this pass (buildSaveDc:36-59). |

## VERIFICATION — RAW NUMBERS PER RUN (scoped only; the full suite was NOT run)

| # | Batch | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | Affected pins + disk census/audit controls: forcecageService + forcecage-envelope + fleshToStoneService (#1233 landed pins) + classifyBucket.2024-audit (#1187 lineage — byte-exact casting_time census over BOTH edited spells files) + spells5eSrdAudit (class-list audit) + signatureUpcastPayment (reads the disk 2024 Counterspell row) | 6 | 93 | **0** |
| 2 | Lane controls: counterSpellHandler ×4 + massFearHandler ×3 + attackRiderHandler + stalkersFlurry | 9 | 147 | **0** |
| 3 | #1187/#1206 row pins: earlyReturns-generic | 1 | 5 | **0** |
| 4 | FINAL consolidated — all 16 affected + control files in one run | 16 | **245** | **0** |

- **Lint:** `npx eslint src/services/rules/features/forcecageService.test.js src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.forcecage-envelope.test.js --max-warnings 0` → **CLEAN (exit 0)**.
- **No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → OK (53 timer sites, all benign — unchanged; zero code touched).
- **Files changed (exactly 5 — all in-fence):** `public/data/spells.json` (2 hunks) · `public/data/2024/spells.json` (2 hunks) · `public/data/2024/classes.json` (1 hunk) · `src/services/rules/features/forcecageService.test.js` (pin update) · `src/hooks/combat/useSpellMetamagicFlow/useAreaEffectHandlers.forcecage-envelope.test.js` (comment/title truthfulness).
- **Fence honored:** forcecageService.js / forcecageHandler.js / massFearHandler.js / attackRiderHandler.js / savePrompt.js / automationInfoBuilder ×N: ZERO edits (read-only traces); in-flight lanes (#1238: races.json ×2 + CharActions.jsx + savePrompt.js · #1239: conditionEffects.js) UNTOUCHED; `public/campaigns/**` never touched; git READ-ONLY (status/diff only); no subagents spawned.

## GIT STATE NOTE (for the orchestrator's checkpoint)

The working tree carries 192 modified files from the in-flight passes — none touched by this pass. `public/data/2024/classes.json` was CLEAN pre-edit → its diff is now exactly my 1-line deletion. Both spells.json files carry, IN ADDITION to my 4 hunks: #1233's 4 landed-uncommitted hunks (flesh-to-stone ×2 + forcecage saveDc ×2) + the foreign #1187 (aura-of-vitality :837) / #1206 (Stone Skin :12600) hunks — snapshot-diff-verified distinct from mine. Both forcecage test files carry #1233's landed-uncommitted pin work + my updates on top.

---

## FOLLOW-ONS (triaged at filing per the Defect Class Charter — REPORT, don't touch)

1. **[Observation — strongest-form candidate, future data-audit pass] the spell_save_dc census pin:** a pin locking "NO `saveAbility` on any `saveDc:'spell_save_dc'` row across `public/data/**`" (40-of-40 canonical as of this pass) would guard the whole family against re-fabrication. No natural existing home (the Counterspell/Mass Fear consumer lanes are synthetic-fixture files; spells5eSrdAudit.test.js is 5e-SRD-scoped) — a new small data-audit test file is the clean shape; out of this pass's fence ("any test pinning them" reads as editing existing pinning tests, not authoring new lanes).
2. **[Owner lane — #1233 follow-on 2 STANDS, now covering the saveType face] the forcecage service-literal alignment:** forcecageService.js:32-38's envelope hardcodes the pre-S117 `saveDc:'ability'` + `saveAbility:'CHA'` shape AND carries no saveType, while the disk rows now carry `spell_save_dc` + `saveType:'CHA'` (the handler's resolveForcecageDc override keeps the player lane book-true). Aligning the service literal (+ retiring the override) changes the null-`spellAbilities.saveDc` fallback shape → behavior change, owner call. Both pin sites (forcecageService.test.js AUTO comment + the envelope test registry) now record ALL THREE divergent faces.
3. **[Observation — unadjudicated data face] the 5e Light row's `subclasses: ["Lore"]`** (spells.json:6601-6603): 5etools shows the XPHB/XGE-era Light subclass granters are many more (Arcana Cleric, Lore Bard, Divine Soul Sorcerer, Eldritch Knight, Evoker Wizard, Light-domain Cleric, ...); the app's single "Lore" tag matches no clean book list, but the spell-row `subclasses` field's semantics + consumer lane are unadjudicated and outside S213's named face (the classes list). Data-lane candidate if the owner wants the field audited.
4. **[Informational — citation drift, #1237 follow-on 5 precedent] stale data-line cites in source comments** (all outside the fence — massFearHandler.js:80 + massFearHandler.saveResults.test.js:229 cite "2024/classes.json:8932" for the Mass Fear row; forcecageService.js:18-19 cites "spells.json:4618-4619 / 2024:5859-5860" for the duration/concentration bytes; forcecageService.test.js:18-19 cites "spells.json:4352-4354 / 2024:5866-5868"). Current bytes (post-edit): the Mass Fear option is 2024/classes.json:8879-8887; the forcecage top-level duration/concentration pairs are spells.json:4689-4690 / 2024:5871-5872 (the automation-block pairs are :4708-4709 / :5897-5898 post-edit, shifted +1 by the saveType insertion). Pre-existing drift (this pass's 1-line removals shifted the Mass Fear cite by −1); shapes intact, no action.
5. **[Unchanged from #1233 — untouched here] follow-on 1 (the races.json CON-default migration → savePrompt guard) + follow-on 5 (CharActions badge DC divergence):** both ride the #1238 in-flight lane; zero contact this pass.

---

## SUMMARY OF OUTCOMES

- **FACE (a): LANDED — Class C family extension, 3 removals.** The repo-wide `spell_save_dc`+`saveAbility` census found EXACTLY the three queue-named outliers (Counterspell ×2 CHA + Mass Fear WIS) — the family is now 40-of-40 canonical. Inertness proven at every read site (buildSaveDc's spell_save_dc branch never reads it; counterSpellHandler never reads it; the reaction.js info-builder fallback is 'CHA' — value-identical; the mass_fear delegation precedes both attackRiderHandler stamp sites and massFearHandler's sole read feeds only the inert branch; no component/step reads option.saveAbility). Zero behavior change.
- **FACE (b): LANDED — Class B completeness authoring, 2 additions.** `saveType:'CHA'` authored on both forcecage automation blocks — book-verified (fresh 2014 + 2024 wikidot fetches re-citing "must first make a Charisma saving throw" + the app's own description text), matching the live lane's hardcodes (forcecageHandler.js:235 + :370) and the 2024 row's own dc block; the block is consumer-dead (forcecageService synthesizes — verified at current bytes). The forcecage disk-canon pin updated (required — exact-match toEqual); the envelope test's divergence registry extended (comment/title only).
- **FACE (c): KEEP-WITH-EVIDENCE — both Light rows BOOK-TRUE, zero edits.** 2014 PHB list = Bard, Cleric, Sorcerer, Wizard (the official WotC 2015 PDF settles the Cleric question — Light IS on the 2014 Cleric cantrip list; 5etools per-source tags agree; Artificer is a TCE addition) and 2024 PHB list = the same four (+ Artificer); the app models NO Artificer in either ruleset (zero grep hits in both classes.json) → the app's "Bard,Cleric,Sorcerer,Wizard" is the complete book-true list in both editions. The executor's prior contrary memory was falsified by the books — recorded.
- **RAW: 4 scoped runs — final 16 files / 245 tests / 0 failed · lint clean (2 files, --max-warnings 0) · no-timers OK · all 3 JSONs valid (343/394/12 rows unchanged) · 5 in-fence files changed · zero tests deleted-to-pass · cold-disk verified pre-edit.**
