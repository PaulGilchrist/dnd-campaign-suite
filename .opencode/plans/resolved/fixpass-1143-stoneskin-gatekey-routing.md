# Fixpass #1143 — S71: the 5e 'Stoneskin' gate-key normalization + routing wire

**Status: LANDED** (owner ruling 2026-12-22, SESSION 35 short-list #1→(a); the gate-key
faces owner-fenced in #1110/#1131 SANCTIONED by this ruling). Leaf executor; git
read-only; no subagents; scoped vitest only; campaign data never touched.

## 1. Verify-first findings (at CURRENT bytes)

### The gate-matching shape (`src/hooks/combat/spellGates.js`)
- `tryGateSpell(spellName, …)` (:1319 pre-change) normalized with
  `(spellName || '').toLowerCase()` and did an EXACT lookup in `spellGateMap`
  (:1232, 63 keys, multi-word keys written WITH spaces: `'stone skin'`,
  `'warding bond'`, …). No whitespace normalization existed.
- `gateStoneSkin` (:136) arms pending `'stoneSkin'` → `pendingStates.js:25`
  → `handleStoneSkinConfirm` (useCustomHandlers.js:331) → `applyStoneSkinHandler`
  (the ONLY production dispatch — re-confirmed: the barrel export at
  automation/index.js:106/:634 has exactly one production caller, :366).
- The caller is the sole gate entry: useSpellMetamagicGates.js:479
  `tryGateSpell(spell.name, …)` — the raw disk row name.
- `getGateSpellNames()` (:1306) — sole consumer: spellGates.host-audit.test.js
  (dynamic probe; key-shape agnostic except the fixture conditioning — migrated
  below with evidence).

### The disk rows
- **5e** `public/data/spells.json` index 298: `"name": "Stoneskin"` (ONE word,
  2014 PHB book-true), top-level `"duration": "Up to 1 hour"`,
  `"concentration": true`, `"level": 4`, `"range": "Touch"`, material
  "Diamond dust worth 100 gp, which the spell consumes." — and **NO automation
  block**. → normalized `'stoneskin'` matched NO gate key (the map held
  `'stone skin'`), so the cast fell past the gate to the generic lane: the LIVE
  broken lane (#1089 §"DATA gap" — confirmed still true at dispatch).
- **2024** `public/data/2024/spells.json` index 333: `"name": "Stone Skin"`
  (two words, book-true), automation
  `{type:'protection_from_energy', damageTypes:[B,P,S], target:'willing_creature',
  duration:'Concentration, up to 1 hour', casting_time:'1 action'}` — matched the
  `'stone skin'` key and works.

### The handler's consumption census (stoneSkinHandler.js — ZERO changes made)
- `resolveStoneSkinDuration` (:21-24) + `refuseMissingStoneSkinDuration`
  (:29-45) + guard (:57-58) — #1089's landed validate-first duration guard.
- `auto.damageTypes` read at :59 with the `|| ['Bludgeoning','Piercing','Slashing']`
  tail — **S26's OPEN line, FENCED OUT; left byte-identical**. NO COLLISION with
  this pass: the authored block deliberately does NOT carry damageTypes (see §4),
  and the confirm lane hardcodes B/P/S anyway, so the :59 fallback is
  production-unreachable either way.
- `auto.type` read at :113 — popup payload `automationType` ONLY (the
  automation_info renderer reads name+description only — #1115 census).
- The confirm lane (useCustomHandlers.js:374, S13/#1089 landed shape) synthesizes
  `{type:'protection_from_energy', damageTypes:[B,P,S], duration:
  pending.spell.automation?.duration, target:'willing_creature'}` — the row's
  automation is read for **`duration` ONLY**. useCustomHandlers.js: **ZERO changes
  needed** (S13's threading works as-is once the row carries the block).

### The generic lane (the #1089 mis-route analysis, re-verified)
- `handleGenericAutomation` (triggerSpells.js:507-523): gate condition
  `spell.automation?.type && …` → `executeHandler` → `resolveHandler` →
  `HANDLER_MAP[auto.type]` (automation/index.js:313/:694). `protection_from_energy:
  handleProtectionFromEnergy` IS registered (:588). Unknown type → handler null →
  silent no-op.
- The PFE dead-end popup `protectionFromEnergy_target_selection` is produced at
  protectionFromEnergyHandler.js:116 and has **ZERO UI consumers** (grep: only
  its own test references it) — #1089's dead-end claim CONFIRMED at current bytes.
- The name-keyed `handleProtectionFromEnergy` (triggerSpells.js:606-617) matches
  only `'protection from energy'` — never 'stoneskin'.

## 2. The normalization decision + why

**Chosen shape: whitespace-collapsed canonical gate keys** — `normalizeGateKey`
(`(name || '').toLowerCase().replace(/\s+/g, '')`) used by `tryGateSpell` on the
lookup side; every `spellGateMap` key rewritten in the same collapsed form
(39 multi-word keys; `'stone skin'` → `'stoneskin'`). ONE canonical key per gate,
ONE canonical matching rule on both sides.

Why this shape (the dispatch listed three candidates):
- **vs an explicit second `'stoneskin'` key**: an alias pair (`'stone skin'` +
  `'stoneskin'` → one gate) is exactly the "dual-key tolerance" the dispatch LAWS
  forbid ("one canonical matching shape — no dual-key tolerance layers beyond the
  ruling's normalization") and the no-legacy law ("no alias/effect-name
  tolerance"). The ruling's operative words are "NORMALIZE the gate-key matching" —
  a second key patches one instance; normalization fixes the matching rule.
- **vs a lookup table**: a resolution table is the most tolerance-shaped option
  (two-stage resolution) — rejected on the same law. (Note: the MATERIAL lane
  landed its own `DISK_CANONICAL_NAME_ALIASES = {'Stoneskin':'Stone Skin'}` at
  materialComponents.js:55 — a different lane/concept [registry-row resolution],
  landed, tested, OUT of fence, examined-and-excluded here.)
- 2024 keeps routing BYTE-IDENTICALLY: `'Stone Skin'` → `'stoneskin'` → the same
  `gateStoneSkin` → same pending key `'stoneSkin'` → same confirm lane → same
  handler. The behavior delta of the collapse is EXACTLY the bug: a scripted
  delta-check over both datasets proved 'Stoneskin' is the ONLY row in either
  dataset whose gate match changes under the collapse, and zero collisions exist
  across all 63 keys (script output in §7).

Drift safety: the host-audit probe enumerates `getGateSpellNames()` dynamically —
a future key written with spaces would arm zero pendings under its own probe name
and fail the probe-integrity pin (caught by the existing suite).

## 3. Book cites (multi-source web verification, 2026-12-22)

**DISPATCH BOOK-TEXT CORRECTION** (the dispatch's cite was wrong on two points;
the disk row was already book-true — verified, not assumed):
- Dispatch said "Concentration, up to 1 minute" — **WRONG**. The 2014 PHB/SRD
  Stoneskin duration is **"Concentration, up to 1 hour"**:
  - dnd5e.info (SRD 5.1 transcription) — dnd5e.info/spellcasting/spell/stoneskin
  - rpgstack.com — "Duration: Concentration, up to 1 hour; Concentration: Yes"
  - dnd-wiki.org SRD5:Stoneskin — "Duration: Concentration, up to 1 hour"
  - dungeonlib.com (2014 database) — "up to 1 hour"
  - dnd-5e.fandom.com — "up to 1 hour"
- Dispatch said "non-adamantine" — **WRONG**. The 2014 text is "resistance to
  **nonmagical** bludgeoning, piercing, and slashing damage" (same sources; the
  disk description byte already matches).
- Level 4 / Abjuration / 1 action / Touch / V,S,M (diamond dust 100 gp, consumed)
  / Druid, Ranger, Sorcerer, Wizard — disk row matches.

**Duration law compliance**: the block authors the book duration STRING — never a
round count. `'Up to 1 hour'` mirrors the row's OWN top-level book-true duration
string (the 5e dataset convention: concentration is encoded by the row's
`concentration: true` field, not the duration string; the Barkskin 5e precedent
authors `automation.duration: 'Up to 1 hour'` against its own top-level
`'Up to 1 hour'`). `clauseDurationClock('Up to 1 hour')` →
`{rounds: 600, until: 'rest'}` (zoneDurationClock.js:85-91; the handler's G2
comment names this exact conversion; concentrationBackstopDrainMatrix.test.js:110
pins the Stoneskin family at 600 rounds — green). The dispatch's "('1 minute' →
10 rounds until:'combat' ladder)" was illustrative; Stoneskin is hour-scale →
600/'rest', consistent with the 2024 twin.

## 4. The block (authored) + per-field consumption evidence

`public/data/spells.json` — markers-only insertion after the Stoneskin row's
`subclasses` (Barkskin position precedent), JSON VALID, cold-disk verified
(`lsof -nP -iTCP:80 -sTCP:LISTEN` → no listener BEFORE the edit):

```diff
         "subclasses": [
             "Land"
-        ]
+        ],
+        "automation": {
+            "duration": "Up to 1 hour"
+        }
     },
     {
         "index": "storm-of-vengeance",
```

**Per-field consumption evidence (pin [5] — no dead fields):**

| Field | Consumed by | Evidence |
|---|---|---|
| `duration: 'Up to 1 hour'` | stoneSkinHandler via the confirm lane | useCustomHandlers.js:374 threads `pending.spell.automation?.duration` → stoneSkinHandler.js:57 guard → buff row `duration` (:68) + `clauseDurationClock` backstop clock (:91-93) |
| (no `type`) | — | The handler NEVER reads the row's type through the only production dispatch (the lane hardcodes `type:'protection_from_energy'` at :374; the handler's :113 read is of the SYNTHESIZED type). A `'stone_skin'` token would be the ONLY automation type in either dataset with no HANDLER_MAP entry, no manifest entry (manifest FENCED — cannot be documented), and a lookup MISS — a field nobody reads. Omitted per the dispatch rule. |
| (no `damageTypes`) | — | The lane hardcodes B/P/S (:374); the row's copy would never be read; authoring it would also collide with S26's fenced :59 face. Omitted. |
| (no `target`/`casting_time`/`range`) | — | Lane hardcodes target; casting_time rides the row's TOP-LEVEL field via makePending (:119); range rides the top-level field via the gate. Block copies would be dead. Omitted. |

The block is deliberately MINIMAL: `{duration}` only — the single byte the handler
consumes. The generic lane's type gate (`spell.automation?.type`,
triggerSpells.js:509) DECLINES the row exactly as it declines today's
automation-less row → the no-target fall-through behavior is BYTE-IDENTICAL to
pre-change.

## 5. PFE dead-end resolution proof (pin [4])

After the wire, NO path from a 5e Stoneskin cast reaches
`protectionFromEnergyHandler` → the consumer-less
`protectionFromEnergy_target_selection` popup:
1. **Primary route** — board has creatures (the app-wide law): `'stoneskin'`
   matches the gate → `handled:true` → gateMetamagic stops; the generic lane
   never sees the row. Pinned: routing test pin 1 (`handled===true`,
   `pendingKey==='stoneSkin'`).
2. **No-target fall-through** (empty board, structurally near-unreachable):
   `handled:false` → `handleGenericAutomation`'s gate requires
   `spell.automation?.type` — the authored block has NONE → DECLINES (same as the
   pre-change automation-less row) → no handler dispatch of any kind. Pinned:
   routing test pin 5 (`STONESKIN_5E.automation.type` undefined;
   `Object.keys(...) === ['duration']`).
3. **Name-keyed PFE handler** (triggerSpells.js:607) matches only
   `'protection from energy'` — `'stoneskin'` never matches; the PFE gate key
   `'protectionfromenergy'` ≠ `'stoneskin'` (pinned by the routing test's
   pendingKey assertion).
4. Controls run green: protectionFromEnergyHandler.test.js (the dead-end
   producer's own suite), earlyReturns-generic.test.js (cross-lane canary),
   triggerSpells.test.js (the generic gate truth table).

## 6. Files changed + pin set (old→new evidence)

| File | Change |
|---|---|
| `src/hooks/combat/spellGates.js` | +`normalizeGateKey` helper (+origin comment); 39 map keys rewritten collapsed (`'stone skin'`→`'stoneskin'` etc.); `tryGateSpell` lookup switched to the helper. +102/−44 region incl. comments. |
| `public/data/spells.json` | Stoneskin row +automation `{duration:'Up to 1 hour'}` (markers-only, +4/−1). |
| `src/hooks/combat/spellGates.stoneskin-routing.test.js` | NEW — 6 pins (below). |
| `src/hooks/combat/spellGates.host-audit.test.js` | STALE-PIN MIGRATION (+8/−8 region): `probeSpell` fixture conditioning compared display names (`'protection from energy'`/`'magic missile'`); the probe passes the gate KEY as the probe name, and the keys are now collapsed — comparisons moved to the collapsed forms (`'protectionfromenergy'`/`'magicmissile'`) with a comment. The disk-row lookups (MM_DAMAGE/PFE_DAMAGE_TYPES) stay on display names (unchanged). Evidence: the probe threw `[spellDamage] Magic Missile: no damage_at_slot_level row for slot level 1` under the new keys (gateMagicMissile's loud throw by design) — reproduced, then migrated; suite green after. |

**stoneSkinHandler.js: ZERO changes. useCustomHandlers.js: ZERO changes.** (The
wiring genuinely did not require handler/lane-side changes — #1089's landed
guards + S13's landed threading consume the new block as-is.)

### The pin set (spellGates.stoneskin-routing.test.js — 6 pins)
1. **5e canonical routing** [pin 1]: `tryGateSpell('Stoneskin', …)` with the REAL
   5e disk row → `handled:true`, pending key `'stoneSkin'`, `pending.spell` is the
   disk row (identity), `pending.spell.automation.duration === 'Up to 1 hour'`
   (the exact byte the confirm lane threads). End-to-end chain completion:
   disk row → gate (this pin) → confirm-lane threading (landed pin
   useCustomHandlers.stoneSkin.test.js:169-176) → handler application + guard
   (landed pins stoneSkinHandler.test.js).
2. **2024 control** [pin 2]: `tryGateSpell('Stone Skin', …)` with the REAL 2024
   row → same key `'stoneSkin'`, duration `'Concentration, up to 1 hour'`
   (byte-identical lane).
3. **Normalization, not allowlist**: `'stoneskin'` / `'STONE SKIN'` /
   `'Stone  Skin'` all route identically (the rule is the collapse).
4. **Corrupt row refuses loudly** [pin 3]: 5e row minus range → #1110 gate face:
   `handled:true` (refused, never fall-through), ZERO pending, refusal popup +
   `range_missing` audit row (no-fallback law; the handler-side duration refusal
   is #1089's landed pin).
5. **PFE dead-end unreachable** [pin 4]: gate handles the cast + the block
   carries no dispatch type (`automation.type` undefined; keys exactly
   `['duration']` — also pin [5]'s no-dead-fields shape proof).
6. **Empty board declines honestly**: `handled:false`, zero pending (the
   fall-through shape is unchanged).

## 7. RAW vitest numbers (every run) + lint

| # | Scope | Files | Tests | Result |
|---|---|---|---|---|
| 1 | spellGates family (12) + stoneSkinHandler + useCustomHandlers.stoneSkin + complex-handlers + confirm-payloads — FIRST run, pre-migration | 12 (1 failed suite) | 76 passed, 5 skipped (81) | host-audit FAILED — stale-pin (`[spellDamage] Magic Missile: no damage_at_slot_level row for slot level 1` — the probe passed collapsed keys, fixture conditioning compared display names). Reproduced, migrated, re-run. |
| 2 | routing test + host-audit (post-migration) | 2 | 11 passed | GREEN |
| 3 | spellGates family (13 incl. new) + stoneSkinHandler + useCustomHandlers.stoneSkin + complex-handlers + confirm-payloads | 16 | 141 passed | GREEN |
| 4 | earlyReturns-generic (canary) + materialComponents + subclassSpellIntegrity + concentrationBackstopDrainMatrix + material-refused + protectionFromEnergyHandler (PFE control) + triggerSpells + triggerSpells.metaCtx + handler-guards | 9 | 66 passed | GREEN |
| 5 | noformula-utility + noformula-modals + noformula-services + earlyReturns-noDamage.arm-reachability.census | 4 | 68 passed | GREEN |
| 6 | routing-consumer lanes: useSpellMetamagicGates* + useSpellMetamagicFlow* (61 files) + CharSummary-BuffResistances + CharSummary-ResistanceTypes | 63 | 482 passed | GREEN |

**`npm run lint`: CLEAN** (exit 0, zero warnings — full run).

Data-discipline evidence: cold-disk check BEFORE the edit (no :80 listener);
JSON validity re-verified after (`json.load` OK); markers-only exact-string
edit; exact diff in §4; the 5e-spells.json census scan (grep of the test tree:
~150 importers, overwhelmingly per-spell service tests on unrelated rows — the
row-touching/census consumers are runs 4+5+6 above; no global automation-shape
integrity test exists [the arm-reachability census's "every row carries
automation.type" comment is scoped to its SHIELDED_ROWS set, green]).

Normalization delta-check (script): 63 map keys, collapse collisions = NONE;
rows GAINING a gate match under collapse = `['Stoneskin']` (5e) / `[]` (2024) —
the behavior delta is exactly the bug fix.

## 8. Follow-ons (triaged per the charter at filing time)

- **F1 — dispatch book-text correction (INFORMATIONAL, no action)**: the dispatch
  cited "Concentration, up to 1 minute" + "non-adamantine"; multi-source web
  verification (§3) proves "Concentration, up to 1 hour" + "nonmagical". The disk
  row was ALREADY book-true on both points — nothing to correct in data or code.
  Recorded so the orchestrator does not re-file the wrong cite.
- **F2 — the 2024 'Stone Skin' row's fall-through carries a live PFE dispatch key
  (OWNER SHORT-LIST, low priority, hard gate (3) semantics)**: the 2024 row's
  automation `type:'protection_from_energy'` is a REGISTERED type — on the
  (structurally near-unreachable, board-always-has-creatures law) no-target
  fall-through it WOULD dispatch to protectionFromEnergyHandler → the
  consumer-less dead-end popup. This is TODAY's 2024 behavior, left
  BYTE-IDENTICAL per pin [2] (the 2024 lane is the control; changing its row's
  type is a lane-routing semantics call = hard gate (3), never auto). The 5e lane
  is now immune by construction (§5). Informational unless the owner wants the
  2024 row's fall-through shape revisited.
- **F3 — S26 collision check (REPORT, no action)**: stoneSkinHandler.js:59
  damageTypes fallback FENCED (S26's open line) — NOT touched. NO collision: the
  authored block carries no damageTypes (the lane hardcodes B/P/S at
  useCustomHandlers.js:374), so S26's census scope is unaffected.
- **F4 — examined-and-excluded**: the material lane's
  `DISK_CANONICAL_NAME_ALIASES = {'Stoneskin':'Stone Skin'}`
  (materialComponents.js:55) — a different lane/concept (registry-row
  resolution), landed, tested (materialComponents.test.js:125 green), out of
  fence; the gate-lane normalization does not subsume or replace it.
  `useSpellMetamagicGates.js:221` (`lower === 'warding bond'`) — a separate
  name-check lane (warding-bond, 2024-only spell), not the gate-map lookup;
  unaffected.