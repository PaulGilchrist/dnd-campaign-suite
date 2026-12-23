# fixpass #1259 — S140: 5e Paladin Channel Divinity charges (Class A guard + Class B data verification)

**Date:** 2026-12-23 · **Queue item:** S140 (test-maintain-bugs.md:24) · **Executor:** leaf subagent (no delegation)
**Scope:** book-verify the 2014 CD table → census → author/verify the 5e per-level charges → retire the default-2 fallback (B5-13) → pins strongest-form.
**Fence honored:** edited ONLY the 5e Paladin data row's verification (no edit needed — see §3), the channel-divinity charge-lane handler files, and their test files. NEVER touched: damageRollback/animalFriendship/dominate lanes (#1256), spell data rows / 2024-spells.json / 2024-classes.json (#1257), the queue file, any campaign data.

---

## 1. Book verification (cites)

**Question:** at what level does a 2014 Paladin gain Channel Divinity, and what are its USES at each level?

### 2014 (PHB / SRD 5.1) — DEFINITIVE

- **D&D Beyond "Basic Rules (2014)" — Chapter 3: Classes (official WotC mirror),**
  `https://www.dndbeyond.com/sources/dnd/basic-rules-2014/classes`, Paladin section:
  > "#### Channel Divinity — Your oath allows you to channel divine energy to fuel magical effects. Each Channel Divinity option provided by your oath explains how to use it. When you use your Channel Divinity, you choose which option to use. **You must then finish a short or long rest to use your Channel Divinity again.** Some Channel Divinity effects require saving throws. When you use such an effect from this class, the DC equals your paladin spell save DC."

  The 2014 Paladin table carries **NO Channel Divinity column and no uses scaling** — contrast the same page's Cleric table, which DOES scale: "Channel Divinity (1/rest)" @L2, "(2/rest)" @L6, "(3/rest)" @L18, plus the Cleric text "Beginning at 6th level, you can use your Channel Divinity twice between rests, and beginning at 18th level, you can use it three times between rests." The Cleric ladder is Cleric-text-driven and does NOT transfer to the Paladin row.

- **Loreify — Paladin 5e Class Guide** (SRD 5.1 / 5.2.1-grounded), `https://loreify.ai/guides/classes/paladin`:
  > "**Channel Divinity** comes from your oath at level 3, **once per short or long rest**."
  Comparison table (2014 | 2024): "Channel Divinity | From your oath, **once per rest** | Class feature, **2 uses (3 at level 11)**, regain one on a short rest".
  2024 Paladin table Channel Divinity column: — @L1-2, **2** @L3-10, **3** @L11-20.

- **superpowersgenerator.com — Paladin Oath Powers:** "In the 2014 rules, it is used **once** and then requires a **short or long rest** before it can be used again. The 2024 revision uses 2 uses, [at] 3rd level…"

**Verdict 2014:** Channel Divinity arrives at **3rd level** (Sacred Oath), **1 use**, regained on a **short or long rest**, **no level scaling**. Levels 1-2 are granted **none**.

### 2024 (mirror base) — verified

- Loreify 2024 table (above): CD is a class feature at L3 with **2 uses, 3 at L11**; "You regain one use on a short rest and all of them on a long rest."
- **App mirror rows verified against it:** `public/data/2024/classes.json` Paladin authors `channel_divinity`: L1: 0, L2: 0, L3-10: 2, L11-20: 3 — exact match, and it **authors 0s at the ungranted levels** (the mirror shape S140 names). (The 2024 file is an in-flight #1257 lane — read-only here, no edits.)

### Queue-premise correction (STALE)

S140's premise — "5e classes.json authors NO channel_divinity_charges at any level" — is **stale**. `git blame` shows the authoring landed in commit **257351466 (2026-12-15)** ("Test bug fix"); the current bytes author the book-true ladder (§3). The queue entry was never closed after that authoring. The book-verify in this pass confirms the existing authoring is correct, so the **data half required NO edit** — the live defect was the code's default-2 fallback (Class A half), which this pass retired.

---

## 2. Census (consumers + the fallback face)

### Data authorship (current bytes, both files parse OK)

| Ruleset | Row | Field | L1 | L2 | L3-10 | L11-17 | L18-20 | Book-true? |
|---|---|---|---|---|---|---|---|---|
| 5e | classes.json Paladin | `class_specific.channel_divinity_charges` | 0 | 0 | 1 | 1 | 1 | ✓ (1/rest from L3, flat) |
| 5e | classes.json Cleric | same | 0 | 1 | 1 | 2 | 3 | ✓ (1/rest@L2, 2/rest@L6, 3/rest@L18 — Basic Rules text) |
| 2024 | 2024/classes.json Paladin | `channel_divinity` (top-level) | 0 | 0 | 2 | 2 | 3 | ✓ (Loreify 2024 table) |
| 2024 | 2024/classes.json Cleric | `channel_divinity` | 0 | 2 | 2 | 3 | 4 | (not adjudicated here — #1257 lane) |

The 5e Paladin L3 feature text in data matches the Basic Rules text verbatim, and its automation block (`recharge_short_rest: 1_use`, `recharge_long_rest: all`) is behaviorally identical to "short or long rest" for a flat-1 pool.

### Charge-lane consumers (non-test) and the default-2 faces

The default-2 fallback lived as the identical one-liner
`classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges ?? 2`
in **11 faces across 10 files**:

| # | File | Face | Status this pass |
|---|---|---|---|
| 1 | `handlers/healing/healingPoolHandler.js:12` | `resolveChannelDivinityCharges` — **SHARED resolver** (imported by HealingPoolModal.jsx:465, inspiringSmiteHandler.js:107, radianceOfDawnHandler.js:46/306) | **RETIRED** (guard) |
| 2 | `handlers/class-cleric-paladin/sacredWeaponHandler.js:16` | `getMaxCharges` | **RETIRED** |
| 3 | `handlers/spells/spellCastHandler.js:161` | `resolveChannelDivinityMaxCharges` | **RETIRED** |
| 4 | `handlers/buffs/conditionHandler.js:143` | private local resolver | **RETIRED** |
| 5-6 | `handlers/class-cleric-paladin/vowOfEnmityHandler.js:12, :89` | handle() + confirm lane | **RETIRED** (×2) |
| 7 | `handlers/class-cleric-paladin/peerlessAthleteHandler.js:30` | inline | **RETIRED** |
| 8 | `handlers/class-cleric-paladin/holyNimbusHandler.js:110` | inline | **RETIRED** |
| 9 | `handlers/combat/autoRerollHandler.js:183` | `consumeChannelDivinity` | **RETIRED** |
| 10 | `handlers/combat/combatStanceHandler.js:294` | `consumeChannelDivinityCharge` | **RETIRED** |
| 11 | `handlers/combat/saveAttackHandler.js:156` | inline | **BLOCKED** — file modified in worktree by the in-flight #1256 save-lane family; untouched (fence collision) |

**Excluded (reported, not edited):**
- `handlers/class-cleric-paladin/divineSparkHandler.js:19` — `?? fallbackSparkChargesByLevel(playerStats.level || 1)` is a **pinned intentional contract (CLA-092**, file comment: "fallback table mirrors public/data/2024/classes.json Cleric channel_divinity … used only when the character carries no class_levels entry for the current level"). Charter: pinned intentional contracts are EXCLUDED — reported for owner ratification/retirement (follow-on #2).
- `services/character/classRules.js:99, :129` and `classRules2024.js:271, :292` — `|| 0` faces. Fail-CLOSED (absent → max 0 → refusal), a different instance class from the fail-open default-2; B5-13 lists `||0` as forbidden, so these are Class A follow-on candidates (follow-on #3). Not the adjudicated default-2 family; left untouched.
- `automationInfoBuilder/temp.js:170` `|| 'channel_divinity'` — display-label default, not a charge-read face; out of lane.

---

## 3. Authoring diff

**NONE — no data edit was required.** The 5e Paladin row already authors the book-true ladder at current bytes (committed 257351466, 2026-12-15; book-verified §1):

```
L1: channel_divinity_charges 0   L2: 0   L3-L20: 1   (flat — no upgrade text at any level)
```

with `0` authored at the ungranted levels — mirroring the 2024 rows' shape, exactly as S140 prescribed.

**Cold-disk:** `curl --max-time 2` probe of `http://localhost:80/api/campaigns` → **000 (server DOWN)** at both the start and the end of the pass. No server was up; no migration was needed (no data edit). **JSON validity:** both `public/data/classes.json` and `public/data/2024/classes.json` parse OK (`JSON.parse` census).

---

## 4. The guard (B5-13 retirement of the default-2 fallback)

Every retired face now runs **validate-first**:

```js
const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges;
// B5-13 no-fallback guard (fixpass#1259): the retired `?? 2` default
// FABRICATED 2 Channel Divinity uses on any row that authors none — levels
// the book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd)
// received a fake grant. Absent authorship is a corrupt row, not a grant:
// loud console.error + honest refusal (max 0 → the exhaustion gate refuses
// with no_channel_divinity_charges, zero writes). Never fabricate.
if (authoredCharges == null) {
    console.error('[<lane>] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level);
    return 0; // (or maxCharges = 0 in resolver shapes that also carry the stored leg)
}
```

- **Honest refusal, zero writes:** max 0 flows into each lane's EXISTING exhaustion gate, which refuses with the W13=A `no_channel_divinity_charges` refusal row + popup before any spend write — the same canonical path an authored-0 level (5e Paladin L1-2, 2024 Cleric L1) already uses. One canonical path; the fabrication is gone.
- **House voice:** matches the established B5-13 canon (`[mistyWandererHandler]`/`[celestialResilienceHandler]` "Refusing … corrupt row, zero writes (never fabricate)" idiom).
- **Complexity ratchet (#295 law):** the five inline-face files (vowOfEnmity ×2, peerlessAthlete, holyNimbus, autoReroll, combatStance) got the guard extracted into a small per-file `resolveMaxChannelDivinityCharges(playerStats)` helper — new complexity lands in a trivial function, `handle()` loses a statement. Lint confirms zero warnings.
- **Stale comments updated in the same change** (8 citations of the retired leg across healingPoolHandler, spellCastHandler, conditionHandler, holyNimbusHandler, vowOfEnmityHandler, inspiringSmiteHandler, radianceOfDawnHandler, sacredWeaponHandler ×2): "(class data ?? class_specific ?? 2)" → "(authored charges, guarded to 0 when absent — fixpass#1259)". The NaN-GATE reasoning still holds (the default leg remains provably finite).
- Post-fix scan: **zero** `?? 2` charge faces remain in non-test source except the BLOCKED saveAttackHandler.js:156.

---

## 5. Pins flipped / added (strongest form)

### Flipped — old pins that encoded the fabrication (rewritten, never deleted)

| File | Old pin | New pin |
|---|---|---|
| `healingPoolHandler.test.js` | "no class data at all floors max at **2**" → {2,2} | → {0,0} "never a fabricated 2 (B5-13, fixpass#1259)" + new console.error falsifier |
| `spellCastHandler.resourceCost.test.js` | Q2: "class_specific + **terminal 2** fire only on TRUE absence" (case: missing class → write 1) | class_specific leg only; terminal-2 case → dedicated falsifier (refusal popup + console.error + zero writes + W13=A row); Q2 header comment updated |
| `peerlessAthleteHandler.test.js` | "defaults to **2** max charges when the class level provides none" → write 1 | dedicated falsifier (refusal + console.error + zero writes + W13=A row) |
| `vowOfEnmityHandler.listeners.test.js` | "level undefined with empty class_levels → **terminal default maxCharges 2**" (full activation + spend census) | "refuses loudly with zero writes, never a fabricated 2" (refusal popup + console.error + zero writes + W13=A row) |
| `conditionHandler.test.js` | case "'missing class data', null, **2**" | dedicated falsifier (same shape) |

### Added — per-level falsifiers (absent authorship → loud refusal, never a silent 2)

Five new falsifier tests (conditionHandler, spellCastHandler.resourceCost, peerlessAthleteHandler, healingPoolHandler, vowOfEnmity.listeners): each asserts the refusal popup, `console.error` with the guard's exact message/name/level, **zero writes**, and the W13=A `no_channel_divinity_charges` refusal row.

### Fixtures completed — disk-shaped authorship (intent preserved, never weakened)

Eleven test fixtures had been riding the fabricated default-2 (missing/level-less class rows). Each now authors what disk data authors (`channel_divinity: 2` at the matched level — the exact value the old default fabricated, so every value-dependent assertion stays intact): conditionHandler.test.js (level fields + L5 author), vowOfEnmityHandler.test.js / .applyTargetChoice / .listeners (L7), autoRerollHandler.miscPaths.test.js (L1), combatStanceHandler.test.js (L5 + class added), HealingPoolModal.dice.test.jsx (basePlayerStats L3), spellCastHandler.specialCases.test.js / .multiSpell.test.js (L10), spellCastHandler.resourceCost.test.js War God's Blessing (L10 author — the "2024 disk shape" control).

### Controls (existing, all passing — untouched)

- **Data-level 5e falsifier:** `classRules.test.js` reads the REAL disk — Paladin ladder L1:0, L2:0, L3:1, L20:1 ("maxChannelDivinity reads the authored disk ladder"), with the book rationale comment (2026-12-15 fix); Cleric ladder L6:2 / L18:3 verbatim.
- **Data-level 2024 mirror control:** `classRules2024.test.js` reads the REAL 2024 disk — Paladin `channel_divinity` verbatim at L3: 2, L11: 3.
- **Authored-0 RESPECTED (?? not ||):** spellCastHandler.resourceCost.test.js, vowOfEnmityHandler.test.js, peerlessAthleteHandler.test.js, healingPoolHandler.test.js (disk-shaped 2024 Cleric L1 / 5e Cleric L1 / Paladin L1-2).
- **Authored-leg pins:** level-matched find() idiom (5 over 7 at array position 3), class_specific fallback for TRUE absence (3), stored-charges-win-over-max, authored channel_divinity: 3 (War God) → spend to 1.

---

## 6. RAW vitest numbers

Scoped runs only (per dispatch — never the full suite):

**Run 1** — after the 9 handler edits, before any test fixes (19 files):
```
 Test Files  8 failed | 11 passed (19)
      Tests  28 failed | 326 passed (354)
```

**Run 2** — after the first test-fix batch (34 files):
```
 Test Files  3 failed | 31 passed (34)
      Tests  11 failed | 484 passed (495)
```
(remaining 11 = the three sibling-lane fixtures still riding the default-2: vowOfEnmity.listeners ×2, spellCastHandler.specialCases ×8, spellCastHandler.multiSpell ×1)

**Run 3 — FINAL** — full scoped set (34 files: every edited face's suite + siblings + shared-resolver consumers + modal lanes):
```
 Test Files  34 passed (34)
      Tests  495 passed (495)
```

**Controls** — data-level pins (classRules.test.js + classRules2024.test.js):
```
 Test Files  2 passed (2)
      Tests  220 passed (220)
```

**ESLint** — all 23 edited source+test files, `--max-warnings 0`: **exit 0** (zero warnings; complexity ratchet intact via helper extraction).

---

## 7. Follow-ons (triaged at filing, per the Defect Class Charter)

1. **saveAttackHandler.js:156 — the 11th `?? 2` face (Class C, identical instance).** BLOCKED this pass: the file is modified in the worktree by the in-flight #1256 save-lane family (fence collision — "concurrent work items need DISJOINT fences"). Dispatch the identical guard shape the moment that lane lands; its `saveAttackHandler.handle.test.js` / `.spend-on-confirm.test.js` fixtures will need the same disk-shaped authoring.
2. **divineSparkHandler.js:19 — CLA-092 pinned contract (owner short-list).** `?? fallbackSparkChargesByLevel(playerStats.level || 1)` fabricates a 2024-Cleric-shaped table (lv2-5: 2, lv6-17: 3, lv18-20: 4) + defaults level to 1 when the character carries no class_levels entry. It is a PINNED intentional contract (file comment), so the charter EXCLUDES it from auto-dispatch — reported for owner ratification or retirement. Note its shape diverges from the retired constant-2 default (table, not constant).
3. **`|| 0` faces — classRules.js:99/129, classRules2024.js:271/292 (Class A candidate).** Fail-CLOSED (absent → max 0, silent — no console.error). B5-13 lists `||0` among forbidden fallbacks, but these are a different instance class from the fail-open default-2 (they deny, not grant) and feeding the UI badge lane; a behavior change there is not derivable from the S140 ruling → owner/orchestrator triage.
4. **Queue hygiene (orchestrator).** S140's premise is stale ("authors NO channel_divinity_charges") — the data half landed in 257351466 (2026-12-15) and was book-verified correct this pass; the queue entry can close against this record. The queue file is outside this pass's fence and was NOT edited.
5. **Informational — 5e Cleric row verified, not edited.** The Basic Rules Cleric text ("twice between rests" @L6, "three times" @L18) confirms the app's 5e Cleric ladder (1/2/3) is book-true; noted as a control only.

---

## Files edited (23)

**Handlers (11):** healingPoolHandler.js, sacredWeaponHandler.js, spellCastHandler.js, conditionHandler.js, vowOfEnmityHandler.js, peerlessAthleteHandler.js, holyNimbusHandler.js, autoRerollHandler.js, combatStanceHandler.js (guards) + inspiringSmiteHandler.js, radianceOfDawnHandler.js (comment-only, shared-resolver consumers).
**Tests (12):** conditionHandler.test.js, healingPoolHandler.test.js, spellCastHandler.resourceCost.test.js, spellCastHandler.specialCases.test.js, spellCastHandler.multiSpell.test.js, peerlessAthleteHandler.test.js, vowOfEnmityHandler.test.js, vowOfEnmityHandler.listeners.test.js, vowOfEnmityHandler.applyTargetChoice.test.js, autoRerollHandler.miscPaths.test.js, combatStanceHandler.test.js, HealingPoolModal.dice.test.jsx.
**Data:** NONE (verified book-true, no edit — §3).