# Fixpass #1206 — S126: the 2024 'Stone Skin' automation-type fix (mirror of #1143's 5e treatment)

**Status: LANDED** (queue line S126, item 16 self-adjudication: "match the 5e's
duration-only typeless treatment [#1143's landed shape — same spell, same
handler]"). Leaf executor; git read-only; no subagents; scoped vitest only;
campaign data never touched. Standing owner data-authorization
(test-maintain-gated.md:45, 2026-12-22): "DATA CHANGES ARE PRE-AUTHORIZED WHEN
INVESTIGATION REPORTS THEM NEEDED" — this census + book report report it needed
(the S126 line itself + #1143's follow-on F2 + the twin-divergence evidence).

## 1. #1143 precedent cite

`.opencode/plans/resolved/fixpass-1143-stoneskin-gatekey-routing.md` (LANDED,
owner ruling 2026-12-22 #1→(a)):
- **The landed 5e treatment** (§4): the 5e 'Stoneskin' row's automation gained
  a MINIMAL `{duration: 'Up to 1 hour'}` block — **duration-only, TYPELESS** —
  markers-only, cold-disk, JSON-valid. Per-field evidence (§4 table): `type`
  omitted because "the handler NEVER reads the row's type through the only
  production dispatch (the lane hardcodes `type:'protection_from_energy'`; the
  handler's :113 read is of the SYNTHESIZED type)"; `damageTypes` omitted
  (lane hardcodes B/P/S); `target`/`casting_time` omitted (lane hardcodes
  target; casting_time rides the TOP-LEVEL field via makePending).
- **The falsifier** (§5 + pin 5): with no dispatch type, `handleGenericAutomation`'s
  gate (`spell.automation?.type && …`) DECLINES the row → even the no-target
  fall-through can NEVER reach `protectionFromEnergyHandler` → the
  consumer-less `protectionFromEnergy_target_selection` popup is
  structurally unreachable. Pinned as `automation.type` undefined +
  `Object.keys(automation) === ['duration']`.
- **#1143 follow-on F2** (§8) — THE defect S126 closes: "the 2024 'Stone Skin'
  row's fall-through carries a live PFE dispatch key … the 2024 row's
  automation `type:'protection_from_energy'` is a REGISTERED type — on the …
  no-target fall-through it WOULD dispatch to protectionFromEnergyHandler → the
  consumer-less dead-end popup. This is TODAY's 2024 behavior … changing its
  row's type is a lane-routing semantics call = hard gate (3), never auto."
  The item-16 self-adjudication ruled exactly that call: mirror the 5e.
- **The stale-face migration precedent** (§6): #1143's own landing migrated a
  stale pin (host-audit.test.js) when its data change invalidated it — the
  discipline this pass applied to the handler census comment + the generic
  census pin (§5 below).
- Handler/lane side: **#1143 made ZERO changes to stoneSkinHandler.js or
  useCustomHandlers.js** — the mirror likewise needs zero behavior changes.

## 2. Census (at CURRENT bytes, verify-first)

### The two faces

| | 5e `public/data/spells.json` (index 300, #1143-fixed shape — verified) | 2024 `public/data/2024/spells.json` (index 333 — PRE-fix) |
|---|---|---|
| name | `"Stoneskin"` (one word) | `"Stone Skin"` (two words) |
| top-level duration | `"Up to 1 hour"`, `concentration: true` | `"Concentration, up to 1 hour"`, `concentration: true` |
| automation | `{"duration": "Up to 1 hour"}` — **duration-only, typeless** | `{"type": "protection_from_energy", "damageTypes": ["Bludgeoning","Piercing","Slashing"], "target": "willing_creature", "duration": "Concentration, up to 1 hour", "casting_time": "1 action"}` |

The 2024 row carried a FULL typed block; the 5e twin carries duration-only.
The divergence IS the defect: the row-level `type` is a live generic-lane
dispatch key on 2024 and absent on 5e.

### The type-consumption trace (what the shared handler/lane do with the type)

| Consumer | Reads of the 2024 row's automation | Delta from the mirror |
|---|---|---|
| `gateStoneSkin` (spellGates.js:136-146) | NOTHING — reads top-level `range` + creature targets; routing is NAME-keyed (`'stoneskin'` via normalizeGateKey) | NONE — routing byte-identical (pin 2 green) |
| `handleStoneSkinConfirm` (useCustomHandlers.js:331-387 — the ONLY production dispatch) | `pending.spell.automation?.duration` ONLY (:377) — synthesizes `{type:'protection_from_energy', damageTypes:['Bludgeoning','Piercing','Slashing'], duration: <row byte>, target:'willing_creature'}` as LANE CONSTANTS | NONE — the duration byte survives verbatim |
| `applyStoneSkin` (stoneSkinHandler.js:99-177) | Receives the SYNTHESIZED automation; validates duration (:109) + damageTypes (:116) off it; `auto.type` (:172) popup payload = the synthesized token | NONE — handler input shape unchanged |
| `handleGenericAutomation` (triggerSpells.js:513-515 — the fall-through lane) | `spell.automation?.type` → HANDLER_MAP dispatch — **THE ONLY consumer of the row-level type** | **THE FIX**: type gone → the gate DECLINES the row (same as the 5e twin + the Symbol/Conjure-Volley typeless precedents) → the consumer-less PFE dead-end popup (#1143 F2) is unreachable from a 2024 cast |
| `SERVICE_HANDLED_SPELLS` (triggerSpells.js:42-71) | no stone-skin entry — the fall-through dispatch was purely type-keyed | NONE |
| `useSpellMetamagicGates.js` name/type checks | no stone-skin check (warding bond/maze/shapechange/mass-suggestion only) | NONE |
| `docs/automations-manifest.json` | hand-maintained per-TYPE coverage doc; ZERO entries for Stone Skin or protection_from_energy (grep-verified) | NONE — no manifest staleness |
| `subclassSpellIntegrity.test.js` | name resolution only (name/index untouched) | NONE |
| arm-reachability census SHIELDED_ROWS (earlyReturns-noDamage.arm-reachability.census.test.js:407-412) | Regenerate + Otto's Dance ONLY — Stone Skin out of scope | NONE |
| Test fixtures reading the row | routing test (duration pin — survives); complex-handlers.test.js:105-107 (gates the REAL 2024 disk row, asserts pending/dispatch only — green). ALL other Stone Skin test fixtures are self-constructed (stoneSkinHandler.test.js `makeAction`, useCustomHandlers.stoneSkin.test.js `makeSpell`, confirm-payloads `POPUP_CASES`) | pin migration only (§5) |

**Dead-field proof** (per #1143 §4's per-field evidence, re-derived at current
bytes): the removed `type`/`damageTypes`/`target`/`casting_time` faces were
read by NOBODY through any production lane except the generic fall-through
dispatch (the defect). The block's `casting_time: '1 action'` additionally
contradicted BOTH the book ("Action") AND the row's own top-level
`casting_time: 'Action'` — a dead, wrong copy; casting_time rides the
top-level field via makePending.

## 3. Book cite (web-verified 2026-12-23 — the book governs)

**2024 Stone Skin, SRD 5.2.1 (official WotC SRD transcription, srd.cards —
fetched) + dndx.dev SRD-2024 compendium + escapade.gg + arbento.com (all
agree):**
- Level **4**, school **Transmutation** (2024; the 2014 twin was Abjuration —
  the row's `school: "Transmutation"` is book-true)
- Casting Time: **Action** · Range: Touch · V, S, M (diamond dust worth 100+ GP, consumed)
- **Duration: "Concentration, up to 1 hour"** — the row's top-level duration
  AND the surviving automation.duration byte, verbatim book text
- Effect: "Until the spell ends, one willing creature you touch has Resistance
  to Bludgeoning, Piercing, and Slashing damage." — the trio the confirm lane
  stamps as a constant is book-true; the spell's BOOK effect is unchanged by
  the mirror.
- Classes: Druid, Ranger, Sorcerer, Wizard — row matches.

**The typeless treatment vs the book:** the book says NOTHING about an
automation `type` (app-internal concept). Removing the dead `type` face does
not alter what the spell does at the table — the gate → confirm → handler lane
stamps the identical book-true effect. The duration/type TREATMENT matches the
printed spell: the surviving `duration` byte is the printed duration string,
and `clauseDurationClock` parses it to {rounds: 600, until: 'rest'} (the
handler G2 comment :143-146; concentrationBackstopDrainMatrix pin green —
the byte is unchanged, so the clock is unchanged).

## 4. The fix, per face

### Face 1 — `public/data/2024/spells.json` (the data alignment; markers-only)

Cold-disk discipline honored: `lsof -nP -iTCP:80 -sTCP:LISTEN` → **NO listener
BEFORE the edit** (probe exit 1). Markers-only exact-string edit (1
replacement); JSON validity re-verified after (`json.load` OK; the row's
automation keys === `['duration']`). Exact diff:

```diff
         "automation": {
-            "type": "protection_from_energy",
-            "damageTypes": [
-                "Bludgeoning",
-                "Piercing",
-                "Slashing"
-            ],
-            "target": "willing_creature",
-            "duration": "Concentration, up to 1 hour",
-            "casting_time": "1 action"
+            "duration": "Concentration, up to 1 hour"
         }
```

The surviving byte mirrors the row's OWN top-level book-true duration string —
the #1143 discipline verbatim (5e: automation.duration === top-level 'Up to 1
hour'; 2024: automation.duration === top-level 'Concentration, up to 1 hour').

**Concurrent-tree note (NOT #1206):** the same file carries ANOTHER agent's
uncommitted hunk at :837 (`"casting_time": "Action"` added to the 2024 Aura of
Vitality row — the #1187 casting-time lane). Verified via `git diff`: #1206's
edit is the Stone Skin hunk ONLY; the :837 hunk was neither made nor touched
here. Recorded so the orchestrator does not misattribute it.

### Face 2 — `stoneSkinHandler.js` (comment-only census migration; ZERO behavior change)

The #1153 census comment (:27-31) claimed "Census at current bytes: the 2024
'Stone Skin' disk row authors damageTypes […] on its automation" — FALSE at
current bytes post-mirror. Migrated to "BOTH disk rows carry DURATION-ONLY
automation — the 5e 'Stoneskin' block is {duration} (#1143) and the 2024 'Stone
Skin' block mirrors that same shape (#1206…)". The validator's rationale (the
lane always stamps the trio → the retired `||` tail was corrupt-only) is
preserved verbatim. Precedent: #1143's own stale-face migration (its §6
host-audit migration). The #1089 comment (:13-16, "the 2024 row authors
'Concentration, up to 1 hour'") remains TRUE — untouched. useCustomHandlers.js
comments remain TRUE — untouched (and out of fence anyway).

### Face 3 — `spellGates.stoneskin-routing.test.js` (the strongest-form pin)

Pin 2 (the 2024 byte-identical control) EXTENDED with the #1143 pin-5 falsifier
re-run against the 2024 face:

```js
expect(STONESKIN_2024.automation.type).toBeUndefined();
expect(Object.keys(STONESKIN_2024.automation)).toEqual(['duration']);
```

— the same-spell twin now behaves as the 5e row does (duration-only typeless),
and the PFE dead-end is unreachable from the 2024 fall-through by construction.
Header records S126/#1206; `@maintained-by-ai` stamp bumped. Zero deletions.

### Face 4 — `earlyReturns-generic.test.js` (the census pin migration)

The generic full-file census ("routes EVERY disk row of BOTH rulesets exactly
per its disk bytes") counted the 2024 Stone Skin row as CONSUMED (it carried a
registered type). Post-mirror the row has no type → counted in NEITHER bucket
(the file's own Symbol precedent :305-308: "a row with no automation.type is
counted in neither bucket"). Migration: `consumed: 79 → 78` for 2024;
DECLINED_2024 UNCHANGED (the declined screen gates on having a type); 5e
consumed stays 45; `castCount` assertion unaffected (row count unchanged).
A precedent-style comment paragraph documents the data change, citing #1143's
shape + the F2 closure.

**Fence interpretation (recorded):** the dispatch fence lists "their test
files [only the faces #1143's mirror requires]". This census pin is EXACTLY a
face #1143's mirror requires: it consumes the edited row's disk bytes
generically, the file's own FIVE precedents (#1120/#1135/#1145/#1176/#1179)
legislate "fixtures move WITH the data change, never left as
regression-protectors of the old disk shape", the AGENTS.md no-legacy law
mandates it, and the dispatch requires affected tests to PASS. It is NOT an
in-flight lane (#1203 MonsterCardModal / #1205 Slumber untouched).

## 5. Pins flipped / added

| Pin | Action | Evidence |
|---|---|---|
| routing test pin 2 (2024 control) | **ADDED 2 assertions** (falsifier re-run: type undefined + keys === ['duration']) | #1143 pin-5 shape, same-spell twin control |
| earlyReturns-generic 2024 consumed census | **FLIPPED 79 → 78** (stale-pin migration, NOT a delete-to-pass) | Symbol precedent in-file; five migration precedents cited in the new comment paragraph |
| earlyReturns-generic DECLINED_2024 | **UNCHANGED** (verified — the declined screen gates on having a type) | the file's own :305-308 mechanics |
| stoneSkinHandler.js census comment | **MIGRATED** (comment-only) | #1143 stale-face precedent |
| All other pins | ZERO flipped, ZERO deleted | every control green on first or post-migration run |

**Zero behavior-code changes** — the handler diff is comment-only; the
confirm lane, gate, and handler code are byte-identical (the #1143 shape:
"stoneSkinHandler.js: ZERO changes. useCustomHandlers.js: ZERO changes.").

## 6. RAW vitest numbers (every run) + lint

| # | Scope | Files | Tests | Result |
|---|---|---|---|---|
| 1 | MINIMAL AFFECTED SET: spellGates.stoneskin-routing (edited) + stoneSkinHandler + useCustomHandlers.stoneSkin + complex-handlers (gates the REAL 2024 disk row) | 4 | **33 passed (33)** | GREEN |
| 2 | #1143 CONTROLS pt1: spellGates.host-audit + confirm-payloads + protectionFromEnergyHandler (PFE control) + triggerSpells (generic truth table) + earlyReturns-generic | 5 | 63 passed, 2 failed (65) | host-audit / PFE / triggerSpells GREEN; earlyReturns-generic FAILED ("2024 consumed census: expected 78 to be 79" — the stale pin, migrated at §4 Face 4); confirm-payloads FAILED ("Resistance lv0 … expected null to be 'target'" — PRE-EXISTING in-flight, §7 F1) |
| 3 | RE-RUN post-migration: earlyReturns-generic + confirm-payloads | 2 | 38 passed, 1 failed (39) | earlyReturns-generic **GREEN** (consumed=78, declined unchanged, zero violations); confirm-payloads — ONLY the in-flight Resistance lv0 face (its Stone Skin row passes) |
| 4 | CONTROLS pt2: concentrationBackstopDrainMatrix (Stoneskin 600-round pin) + subclassSpellIntegrity + materialComponents + material-refused + handler-guards + arm-reachability census + triggerSpells.metaCtx | 7 | **50 passed (50)** | GREEN |
| 5 | CANARIES (#1143 runs 5+6): noformula-utility + noformula-modals + noformula-services (all-rows automation scans) + CharSummary-BuffResistances + CharSummary-ResistanceTypes (buff display) | 5 | **68 passed (68)** | GREEN |

**`npx eslint <3 edited JS files> --max-warnings 0`: exit 0, zero warnings.**
**`node .opencode/plans/no-timers-guard.mjs`: OK** (53 timer sites, all benign
UI categories — zero timer code added).

Data-discipline evidence: cold-disk probe BEFORE the edit (no :80 listener);
JSON validity re-verified after; markers-only exact-string edit (1
replacement); exact diff at §4 Face 1; the data-consuming census scan =
§2's consumption trace + runs 4+5 above; the file's concurrent hunk
identified + excluded (§4).

## 7. Follow-ons (REPORT, don't touch)

- **F1 — confirm-payloads.test.js "Resistance lv0" failure — PRE-EXISTING
  in-flight, NOT #1206's (owner: the in-flight Resistance/S116 lane).**
  Proof of non-attribution: (a) confirm-payloads.test.js reads NO disk
  (grep-verified: no 2024/spells.json import; `renderWithSpell` :172-190
  builds a SYNTHETIC spell); (b) #1206's code diff is comment-only — comments
  cannot alter behavior; (c) the failure mechanism is the tree-modified
  (in-flight, uncommitted) `spellGates.js` S116 hunk — `gateResistance` now
  runs a 2024-only `resolveGateChooserDamageTypes` validate-first BEFORE the
  target face and refuses via `refuseMissingGateChooserDamageTypes(…,
  'Resistance')` when `automation.damageTypes` is missing; the synthetic
  Resistance fixture carries no automation → the gate refuses →
  `resistanceStage` stays null. The fixture needs the 2024 11-type menu on its
  synthetic spell — that migration belongs to the S116 lane owner (its own
  test file useTwoStageHandlers.resistance.test.js is already modified in the
  tree). Out of #1206's fence — reported only.
- **F2 — useCustomHandlers.stoneSkin.test.js:83 stale comment (pre-existing,
  informational):** "Stone Skin is 2024-data-only — no 5e spells.json row" —
  stale SINCE #1143 landed the 5e row (#1143 did not update this file; the
  fixture is synthetic so nothing breaks). Cosmetic; the file is not a face
  #1206's mirror requires — left byte-identical.
- **F3 — routing test pin-5 comment cites triggerSpells.js:509 (pre-existing
  line drift, informational):** the gate is at :515 at current bytes (the
  file shifted in the #1153 era). #1206's NEW comment cites :515 (verified).
  Pin 5's old cite left untouched (not a mirror-required face).
- **F4 — concurrent same-file hunk (informational, §4 Face 1):** the :837
  `casting_time: "Action"` addition (2024 Aura of Vitality, #1187 lane) is
  another agent's uncommitted work in the SAME file — not #1206's, not
  touched, not reverted.
- **F5 — #1143 F2 CLOSED by this pass:** the 2024 fall-through's live PFE
  dispatch key is gone; the 2024 lane is immune by construction exactly as
  the 5e lane is (pinned at §4 Face 3). The orchestrator may mark #1143's F2
  consumed.
