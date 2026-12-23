# fixpass #1271 — S236 CoM 5e lane verification (#1264's authored row — lane census + book verification)

**Queue line:** S236 (.opencode/plans/test-maintain-bugs.md) — the CoM 5e lane
verification. Evidence base: #1264's F-h + #1266's gate census (row 10: CoM
5e-unreachable — RESOLVED by #1264's authored row) + #1264's authored 5e row.

**VERDICT: CONVERGED — a 5e CoM cast is NOT mis-processed.** The single-model
(2024-model) handler is mechanically book-true for 2014 on EVERY face: targeting
(the one textual divergence) converges through the service's humanoid gate to an
identical observable outcome; save face (WIS/none), rider, duration/concentration,
envelope all identical across both books. The RoE shape does NOT exist for CoM (no
attack face on either row). **ZERO lane-code/data corrections** — but the lane
carried THREE false stale claims + ONE RED pin invalidated by #1264's row authoring
(the file was absent from #1264's scoped batch): 4-file honest-record migration
landed (1 red pin revived by migration + 2 falsifier pins landed + 2 comment
corrections). One feature-sized follow-on (the repeat-save gap — BOTH books carry
it, the app implements neither ruleset) → owner material. **LEAF EXECUTOR** (no
subagents). Git read-only. No data edits (census proved both rows book-true; no
cold-disk edit needed — :80 probe recorded anyway: 000 DOWN).

---

## 1. Lane census — the 5e path trace (current bytes)

### The rows (dumped via node, both files, current bytes)

- **5e row** `public/data/spells.json` index `crown-of-madness` (#1264-authored,
  row count 343→344 confirmed): level 2, Enchantment, `1 action`, 120 feet, V/S,
  `Concentration, up to 1 minute` + concentration:true, `dc: {WIS, none}`,
  `status_effects: ["Charmed"]`, classes Bard/Sorcerer/Warlock/Wizard,
  description = 2014 PHB verbatim (3 `<br/><br/>`-joined paragraphs). No
  higher_level/material/attack_type/damage/area_of_effect (book-true omissions).
- **2024 row** `public/data/2024/spells.json` same index: same envelope +
  2024-shape null paddings (attack_type/damage/material/area_of_effect),
  description = 2024 PHB verbatim (incl. #1264's "Magic action" correction),
  dc WIS/none, status_effects ["Charmed"], NO automation.

### The trace: cast → gate → handler → effect

1. **Hub** `execution/index.js`: no damage formula on either row →
   `runNoDamagePath` (:1240) — the damage-path save lane (:1279 `if
   (spell.dc || fullSpell.dc)`) is NEVER reached, so the rows' `dc` fields render
   the CharActions chip only; the save is armed INSIDE the service lane → no
   double-arm (the #1264 Compelled-Duel precedent, verified structurally here).
2. **Generic decline** `triggerSpells.js:515` — `'crown of madness'` is in
   SERVICE_HANDLED_SPELLS (:48) AND neither row carries `automation` → the generic
   arm declines on BOTH rulesets (5e row: first condition false; 2024 row: set hit).
   Class (a) routing per #1266 §1 — the name gate is the SOLE path.
3. **Name gate** `triggerSpells.js:279-289` `handleCrownOfMadness` (NOTE: the
   dispatch evidence cited :346 — at current bytes :346 is `handleRayOfEnfeeblement`;
   the CoM arm is :279, matching #1264's record). Ruleset-blind
   `spell.name.toLowerCase() === 'crown of madness'` → chain leg
   `index.js:464` `passThrough(await handleCrownOfMadness({...}))` — the popup
   result forwards (unlike RoE's `swallow` at :469).
4. **Service** `crownOfMadnessService.js` — name gate :41 → target resolution :44
   (metaCtx.targetName, else the attacker's initiative-view target, else loud
   console.error + "No target" popup, handler skipped) → `isTargetHumanoid` :49
   (non-Humanoid → "No effect. X is not a Humanoid." popup, ZERO writes, handler
   skipped) → B5-13 slot guard :57 (loud throw on level-less rows) → DC resolve
   :36 → action `{type:'crown_of_madness', saveDc, targetName, advantage}` →
   `executeHandler`.
5. **Handler** `crownOfMadnessHandler.js` (HANDLER_MAP `automation/index.js:540`)
   — `buildSaveDc` → saveConfig `{saveType:'WIS', dcSuccess:'none', condition:
   'charmed'}` (:190-199) → NPC auto-roll (`rollNpcSave`, charm-family seam) vs
   player `createSaveListener` → success: save_result log + popup; failure:
   charmed condition write + `addExpiration` charmed te + clauseDurationClock
   backstop ('Concentration, up to 1 minute' → {rounds:10, until:'combat'}) +
   concentration + condition note + save-fail logs.
6. **status_effects inertness PROVEN** — the 5e row's `status_effects: ["Charmed"]`
   is never read on the cast path: the chain arm always returns `{handled:true}`
   → `runStatusEffectsFallback` (index.js:489) is downstream-unreachable for CoM
   (confirms #1264's "inert" claim; the 5e file's other 4 status_effects rows
   share the convention).
7. **5e reachability RESTORED** — #1266 row 10's "CONVERGED (UNREACHABLE from 5e)"
   state is resolved: the row exists, sits on the 4 class lists, and the gate
   routes it into the same handler the 2024 row rides.

### Census-adjacent reads (no edit — shared files)

- `lookupFullSpell` (index.js:219-238): EXACT-name lookup per ruleset URL; miss →
  `console.error('[spellCast] Spell not found in spells.json:', spell.name)` (:232).
  Post-#1264 a 5e CoM cast's lookup HITS — the fact that broke the stale pin (§3).
- `concentrationBackstopDrainMatrix.test.js:88` — CoM rung pinned (10 rounds,
  combat); both rows' duration strings are byte-identical, so the handler's
  row-independent backstop constant parses identically for either ruleset.
- `targetEffectDefinitions.js:836` `crown_of_madness` te — GM manual-add registry
  entry only (no repeatSave descriptor); the cast lane arms a plain charmed te.

## 2. Book verification — 2014 vs 2024 (cites)

### 2014 (PHB p.158) — wikidot dnd5e verbatim, fetched THIS pass

> "One humanoid of your choice that you can see within range must succeed on a
> Wisdom saving throw or become charmed by you for the duration. While the target
> is charmed in this way, a twisted crown of jagged iron appears on its head, and
> a madness glows in its eyes. // The charmed target must use its action before
> moving on each of its turns to make a melee attack against a creature other than
> itself that you mentally choose. The target can act normally on its turn if you
> choose no creature or if none are within its reach. // On your subsequent turns,
> you must use your action to maintain control over the target, or the spell ends.
> Also, the target can make a Wisdom saving throw at the end of each of its turns.
> On a success, the spell ends." — 2nd-level enchantment; 1 action; 120 feet;
> V, S; Concentration, up to 1 minute; Bard/Sorcerer/Warlock/Wizard; NO At
> Higher Levels section.

**App 5e row description = this text verbatim** (paragraph-joined). Corroborated
by #1264's cite set (same wikidot verbatim).

### 2024 (PHB 2024 p.259) — dnd2024.wikidot verbatim, fetched THIS pass

> "One creature that you can see within range must succeed on a Wisdom saving
> throw or have the Charmed condition for the duration. The creature succeeds
> automatically if it isn't Humanoid. // A spectral crown appears on the Charmed
> target's head, and it must use its action before moving on each of its turns to
> make a melee attack against a creature other than itself that you mentally
> choose. The target can act normally on its turn if you choose no creature or if
> no creature is within its reach. The target repeats the save at the end of each
> of its turns, ending the spell on itself on a success. // On your later turns,
> you must take the Magic action to maintain control of the target, or the spell
> ends." — Level 2 Enchantment (Bard, Sorcerer, Warlock, Wizard); Action; 120
> feet; V, S; Concentration, up to 1 minute.

Mirrors: dnd2024.wikidot (verbatim, fetched) · Fandom D&D Compendium · slimwiki ·
EN World · runerollers (×2 locales) · WorldAnvil 1650601 · tharlas.dk (cites
"Player's Handbook page 259"). **App 2024 row description = this text verbatim**
(incl. #1264's "Magic action" correction).

### Face-by-face convergence table

| Face | 2014 | 2024 | App rows | App lane | VERDICT |
|---|---|---|---|---|---|
| Targeting | "One humanoid of your choice" (target must BE humanoid) | "One creature… succeeds automatically if it isn't Humanoid" | both verbatim ✓ | service `isTargetHumanoid` gate: non-Humanoid → "No effect" popup, zero writes, handler skipped (pinned helpers.test.js:45-76; mutant-B verified) | **CONVERGED** — 2014 invalid-target ⇒ no effect; 2024 auto-success ⇒ no effect; identical observable outcome. #1264 F-h carried as observation — no mechanical divergence exists to fix |
| Save | WIS vs spell DC, no partial | same | dc WIS/none both ✓ | handler saveType 'WIS', dcSuccess 'none' (:190-199; full-object pins :191-196/:246-251; mutant-A verified) | **CONVERGED** |
| DC | caster's spell save DC | same | — | service resolves from caster (:36) | **CONVERGED** (census face); the `|| 8 + (proficiency \|\| 2)` tail is the ruleset-neutral F4 family — see F-1271-b |
| Charm rider | charmed + melee attack vs a creature other than itself the caster mentally chooses, before moving; act normally if no creature/no reach | same mechanics (spectral crown flavor) | both verbatim ✓ | condition note + te registry description match both books' mechanics | **CONVERGED** |
| Repeat save | WIS save at end of each of its turns → success ends spell | same ("repeats the save… ending the spell on itself") | both descriptions carry it ✓ | **implemented in NEITHER ruleset** — no repeatSave descriptor on the charmed te, no turn-end marker, no name-keyed consumer at the turn-end seam (contrast holdMonsterHandler's engaged HOLD_REPEAT_SAVE_MARKER, owner ruling 2026-12-19 Q13 item 1); handler test header (:16-19) documents GM adjudication via note text | **CONVERGED GAP** — both books unimplemented identically ⇒ not a 5e divergence; feature-sized build → owner material (F-1271-a) |
| Maintenance | "use your action" | "take the Magic action" | each row carries its book's text ✓ (#1264 corrected the 2024 wording) | GM-adjudicated — no automation in either edition | **CONVERGED** |
| Duration/conc/backstop | Concentration, up to 1 minute | same | byte-identical strings ✓ | handler backstop constant parses identically for both rows (row-independent); drain-matrix rung pinned | **CONVERGED** |
| attack_type | n/a — pure save spell | n/a | 5e: key absent; 2024: null | no attack face anywhere ⇒ **the RoE shape cannot exist for CoM** | **CONVERGED — no RoE-type exposure** |
| Upcast | none (no At Higher Levels) | none | 5e: no higher_level ✓; handler: no upcast logic; slot guard validates | — | **CONVERGED** |
| Level/school/classes | 2 Enchantment, B/S/W/W | same | both rows ✓ | — | **CONVERGED** |

## 3. Fixes / pins / mutant evidence

### What was wrong at current bytes (the #1264 aftermath)

#1264's scoped batch did NOT include `spellCastService.noformula-services.test.js`
(its list had `noformula-utility` only) — so the lane shipped with a RED pin:

```
FAIL  spellCastService.noformula-services.test.js > 'Crown of Madness' is ABSENT
      from 5e disk yet still routes by name
AssertionError: expected "error" to be called 1 times, but got 0 times  (:448)
```

Root cause: the case built its envelope from the 2024 row and cast it as a 5e
player; pre-#1264 the exact-name 5e lookup MISSED (loud log = the pin's subject);
post-#1264 the lookup HITS → zero errors → the miss-log assertion fails. The case's
premise ("CoM is ABSENT from the 5e disk") was invalidated by #1264's row authoring.

### Fixes landed (4 files — all honest-record; ZERO lane-code/data corrections)

1. **`spellCastService.noformula-services.test.js`** (3 hunks):
   - **Migration** — the dead CoM case → `"Otto's Irresistible Dance"`, the ONLY
     span-arm name ABSENT from the 5e disk by exact name (the 5e row is
     'Irresistible Dance' — the #1266 F5(d) name divergence; disk-wide scan of all
     23 ROSTER span names confirmed exactly one absentee). Real production scenario
     (a 5e character casting the 2024-named Otto's), swallow row (resolves
     undefined), same lookup-miss loud-log law preserved. Never-delete discipline:
     the case's assertions are unchanged — only its exemplar moved (the #1264
     Color-Spray→Entangle precedent).
   - **5e falsifier (ROSTER)** — added `{ spell: 'Crown of Madness', ruleset:
     '5e', trigger: triggerCrownOfMadness, shape: 'target', consume: 'forward' }`
     after the 2024 control row: REAL 5e disk bytes → real hub + real
     handleCrownOfMadness gate → exact 5-tuple → forward contract. The 2024 row is
     the byte-identical control.
   - **Title discriminator** — span-row titles now carry `[${row.ruleset}]` (the
     two CoM rows would otherwise share a title; the idiom mirrors
     earlyReturns-noDamage's `${r.rules ?? '5e'} disk bytes` pattern; the template
     is self-referential only — repo grep confirmed zero external references).
2. **`earlyReturns-noDamage.test.js`** (1 hunk): stale i:19 label "2024-only disk
   row" → "row exists on BOTH disks since #1264 — 2024 bytes are the control"
   (the old label would re-seed the exact #1266 row-10 misconception this lane
   disproves); **5e falsifier (hub level)** — added a 5e CoM diskRows entry: real
   5e bytes → generic declines → CHAIN[19] passThrough intercept, full chain
   census, zero console noise (lookup hits its own row).
3. **`crownOfMadnessHandler.js`** (comment-only, zero behavior change): corrected
   TWO false claims in the G2 backstop comment — "(2024-only spell; 5e disk
   carries no row)" (false post-#1264) and "the repeat-WIS-save lane ends it
   earlier by RAW" (FALSE — CoM arms no repeat-save lane at all; the claim was
   written by analogy to the Hold/Confusion/Tasha's/Compelled-Duel lanes that each
   stamp their own marker/descriptor; CoM's does not). The correction cites the
   contrast (holdMonsterHandler HOLD_REPEAT_SAVE_MARKER + Q13-1) and the handler
   test's own seam map (GM adjudication via note text).
4. **`crownOfMadnessService.helpers.test.js`** (comment-only): "the 5e SRD
   spells.json subset does not carry this spell" → both disk rows author level 2
   (#1264 authored the 5e row). Fixture unchanged (level 2 is disk-canon for both).

### Pins (strongest form per dispatch)

- **5e falsifier** [a 5e cast resolves per the 2014 book face]:
  - routing/contract leg (NEW): ROSTER 5e row + diskRows 5e entry — real 5e bytes
    through the real hub/gate into the CoM arm + service boundary.
  - face leg (existing, green): handler full-object saveConfig pins (WIS/none/
    charmed — the 2014 save face; edition-neutral) + helpers humanoid-gate pins
    (the 2014 targeting enforcement) + cast-line/save-result log-byte pins.
- **2024 control byte-identical**: ROSTER 2024 row + diskRows 2024 entry +
  handler/restore-balance/service/helpers pins — untouched (only the false label
  corrected).
- **#1264's authored-row pins as controls**: #1264 landed NO CoM-specific pin (its
  fence audit: 3 test files, all Color-Spray migrations; the CoM row was consumed
  by whole-file censuses only) — this pass's falsifiers fill that gap. The
  drain-matrix CoM rung + #1264-batch census files ran green as controls.

### Mutant evidence

- **Mutant A (save-face leg, in-fence)** — handler `saveConfig.saveType 'WIS' →
  'INT'`: EXACTLY the 2 save-face pins flipped red ("opens WIS prompt with exact
  args…" :191 + "delegates to rollNpcSave… auto lane" :246), 13/15 green.
  Reverted → 15/15 green.
- **Mutant B (targeting-face leg, in-fence)** — service `isTargetHumanoid`
  comparison bypassed (`return true`): EXACTLY the 2 non-Humanoid refusal pins
  (Wolf/Beast, Oozy/Ooze) flipped red, 14/16 green. Reverted → 16/16 green;
  `git diff --stat` on the service: ZERO (byte-exact revert).
- **Routing leg**: no in-fence routing mutant exists (the gate lives in shared
  `triggerSpells.js`, the hub in shared `index.js` — both outside the fence).
  Evidence instead: (a) the migrated case's LIVE red→green transition — the
  baseline RED proves the errSpy/arm-count assertions bite on routing truth (a
  real-world mutation — #1264's row — flipped them); (b) the REAL-row fabrication
  guards (`diskRow`/`envelopeFor` throw on a missing disk row — the pin cannot be
  satisfied without the authored row); (c) the falsifier rows' assertion sets are
  byte-identical in shape to the proven 2024 control rows (kill matrix M1-M5
  documented in the file headers).

### Never-delete discipline

Zero tests deleted, zero assertions weakened. One test MIGRATED (exemplar moved,
assertions intact), two ADDED, two comments corrected. `git diff --stat` footprint:
handler 17 · helpers.test 4 · noformula-services 21 · earlyReturns-noDamage 3 —
all CoM-scoped; the service file shows ZERO diff (mutant fully reverted).

## 4. RAW vitest numbers (scoped — never the full suite)

**Baseline (pre-edit, 6 affected files):**
```
 Test Files  1 failed | 5 passed (6)
      Tests  1 failed | 126 passed (127)
```
The 1 failure: `'Crown of Madness' is ABSENT from 5e disk yet still routes by
name` — `expected "error" to be called 1 times, but got 0 times` (noformula-services.test.js:448).

**Affected batch (post-edit, final bytes):**
```
 Test Files  6 passed (6)
      Tests  129 passed (129)
   Duration  792ms
```
Files: crownOfMadnessHandler · crownOfMadnessHandler.restore-balance ·
crownOfMadnessService · crownOfMadnessService.helpers · spellCastService.noformula-services
(+1 ROSTER row) · earlyReturns-noDamage (+1 diskRows entry).

**Controls (14 files):**
```
 Test Files  14 passed (14)
      Tests  135 passed (135)
   Duration  901ms
```
- #1263 RoE guard pins: rayOfEnfeeblementHandler.test.js
- #1266 gate-family census pins: earlyReturns-modal · earlyReturns-generic ·
  earlyReturns-noDamage.arm-reachability.census · triggerSpells
- Charm family: charmSpellUtils.aura-immunity · charmPersonHandler ·
  charmMonsterHandler · charmSpellUtils.restore-balance ·
  charmSpellUtils.metamagic-disadvantage · charmPersonService · charmMonsterService · charmImmunity
- #1264 CoM-backstop control: concentrationBackstopDrainMatrix

**ESLint:** `npx eslint` on all 4 edited files `--max-warnings 0` → **exit 0, zero warnings**.

**No-timers guard:** `node .opencode/plans/no-timers-guard.mjs` → **OK (exit 0)** —
53 timer sites, all benign UI categories (this pass adds no timer surface).

**Cold-disk probe (informational — no data edits were needed):**
`curl --max-time 2 :80` → **000 (DOWN)** — recorded; the census proved both rows
book-true, so no data edit (and no cold-disk migration) was executed.

## 5. Follow-ons (report — orchestrator triages at filing per the charter)

- **F-1271-a (OWNER SHORT-LIST — charter hard gate 2, feature-sized): the CoM
  repeat-save gap.** BOTH books carry "the target can make a Wisdom saving throw
  at the end of each of its turns. On a success, the spell ends" (2014) / "The
  target repeats the save at the end of each of its turns, ending the spell on
  itself on a success" (2024). The app implements it in NEITHER ruleset: the
  handler arms the charmed te + backstop clock only — no `repeatSave` descriptor,
  no turn-end marker, no name-keyed consumer at the turn-end seam (verified by
  absence across the full turn-end consumer set: navigationHandlers Sleep/fear/
  weaken/paralysis/B-D/hold/MA-0610-generic/zone lanes + repeatSaveService te
  filter + createRollConditionSaveHandler). Proven shapes exist to extend
  (holdMonsterHandler HOLD_REPEAT_SAVE_MARKER + owner ruling 2026-12-19 Q13 item
  1 #756 B/D template; or the generic repeatSaveService `te.repeatSave` descriptor).
  This is a behavior ADDITION (unimplemented face), not a mis-processing
  correction — and it is edition-convergent (identical gap in both rulesets), so
  it is NOT a 5e-lane fix. Recommendation: owner triage as a feature item; the
  handler comment now tells the truth about the gap in the meantime.
- **F-1271-b (Class A → the F4 family dispatch): two MORE instances of the
  `|| 8 + (playerStats.proficiency || 2)` DC-fallback tail** —
  crownOfMadnessService.js:37 (`resolveCrownSaveDc`) and
  crownOfMadnessHandler.js:73 (`concentrationDc`). #1266 F4 listed the RoE/PWSt/
  Otto's services + the holyAura twins but NOT the CoM pair — this census adds
  them. Ruleset-neutral (not a 5e-lane face — a 2024 cast carries the identical
  tail), and crownOfMadnessService.helpers.test.js:209-237 PINS the fallback tiers
  as current behavior ("8 + default proficiency 2 on minimal stats" → 10) — the
  family dispatch must migrate those pins with the guard, not bypass them.
- **F-1271-c (observation, no action taken):** concentrationBackstopDrainMatrix
  .test.js:88 label "Crown of Madness (2024 row)" — the qualifier is now
  under-informative (both rows carry the identical authored string; the handler's
  backstop is a row-independent constant). NOT edited: a shared ~30-family census
  file, and the label is not false (the 2024 row does carry that string) —
  orchestrator's call whether a future sweep touches it.
- **F-1271-d (record correction to #1264):** #1264 §2 claimed the 5e file carries
  "21 'Concentration, up to' rows"; the actual count at current bytes is **3**
  (Aura of Purity, Circle of Power, Crown of Madness). #1264's adjudication
  (book-verbatim duration format fitting the file's mixed range) is UNAFFECTED —
  the format exists in the file and the book governs. Recorded so no future census
  re-derives the wrong count.
- **F-1271-e (observation, no action):** the 5e CoM row's `status_effects` key sits
  between `dc` and `school`, while the file's other 4 status_effects rows carry it
  at the tail (after `subclasses`). Cosmetic JSON key order — no lane reads key
  order; data fence says edit ONLY if a face needs correction (key order is not a
  rules face). Left as authored by #1264.
- **F-h (carried from #1264, now CLOSED by this census):** the handler's
  ruleset-awareness for the 2014 targeting word — mechanically converged (§2 face
  1: the humanoid gate yields an identical observable outcome in both rulesets,
  pinned + mutant-verified). No action; the observation stands as a code-style note
  only.
- **#1266 row-10 state:** "CoM 5e-unreachable" → **RESOLVED** (row authored #1264;
  lane verified + falsifier-pinned this pass). No new gate-family exposure: the
  CoM arm's routing is ruleset-blind and both rows converge on the same handler.

## 6. Fence audit (files touched — ALL in-fence)

| file | what |
|---|---|
| `src/services/automation/handlers/spells/crownOfMadnessHandler.js` | comment-only correction (2 false claims); zero behavior change |
| `src/services/rules/features/crownOfMadnessService.helpers.test.js` | comment-only correction (5e-absence claim) |
| `src/services/rules/spells/spellCastService.noformula-services.test.js` | red-pin migration (CoM→Otto's) + 5e falsifier ROSTER row + ruleset title discriminator |
| `src/services/rules/spells/spellCastService/execution/earlyReturns-noDamage.test.js` | stale label correction + 5e falsifier diskRows entry |
| `.opencode/plans/fixpass-1271-com-5e-lane.md` | this record |

`crownOfMadnessService.js`: mutant edits FULLY REVERTED (zero diff vs HEAD — git
verified). **NO data files edited** (both rows book-true; no cold-disk migration).
**IN-FLIGHT UNTOUCHED:** #1269 (tempTeleport lane), #1270 (maneuver lane +
2024/maneuvers.json). **LANDED CONTROLS UNTOUCHED:** #1263's RoE guard, #1268's
useSimpleSpellHandlers delete, all shared gate/hub files (triggerSpells.js,
execution/index.js), the drain matrix, spells5eSrdAudit. Campaign data: untouched
(test-campaign not needed — no server interaction; :80 probed 000). Git read-only.
No timers added.