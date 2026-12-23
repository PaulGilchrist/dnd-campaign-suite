# fixpass #1231 — S200: 2024 Aura of Vitality ladder-completeness — BOOK-VERIFY CENSUS

**Date:** 2026-12-23 · **Queue line:** `.opencode/plans/test-maintain-bugs.md` S200 ([#1221 follow-on 2]) · **Executor:** LEAF (no subagents; git read-only; scoped tests only; campaign data untouched; in-flight lanes #1229/#1230 untouched; `public/data` READ-ONLY this pass — zero edits landed)

**The question (verbatim from the queue):** should the 2024 AoV row carry a 3-9 upcast ladder? [#1221: rung '3'='2d6' + the authored healExpression '2d6'; rung-less slots resolve through the authored healExpression [value-neutral]; if the physical 2024 PHB scales above 3rd, upcast casts under-heal = a book violation.]

---

## VERDICT (first, per the task's summary order)

**THE BOOK DOES NOT SCALE → CLOSE-AS-RECORD.** The 2024 PHB's Aura of Vitality carries NO upcast clause — the current row shape (single rung `{'3': '2d6'}` + `healExpression '2d6'` + no `higher_level` field) is book-true. The unscaled resolution IS correct per the face-(c) doctrine (#1223): a legal upcast (slots 4-9) resolves to the unscaled 2d6 effect, which is exactly what the engine already does via the row's authored `healExpression` (value-neutral; #1221-verified). **Zero data edits owed; zero pin updates owed.** The Class B authoring branch is NOT triggered (its precondition — "book scales" — is falsified). No STOP/owner material: the sources do not conflict; they agree uniformly, with a control proving the mirror class renders upcast clauses when they exist.

---

## 1. Book verification — 2024 text (the row in question)

### Positive sources (4 independent mirrors, all agreeing — full text quoted)

**[S1] Roll20 Compendium — Player's Handbook (2024)** (WotC-licensed product content; `https://roll20.net/compendium/dnd5e/Spells:Aura%20of%20Vitality?expansion=32231`) — fetched in full this pass. The entry renders in TWO formats (rich + structured data), both fetched:

> *Level 3 Abjuration (Cleric, Druid, Paladin)* — **Casting Time:** Action — **Range:** Self — **Components:** V — **Duration:** Concentration, up to 1 minute
> "An aura radiates from you in a 30-foot Emanation for the duration. When you create the aura and at the start of each of your turns while it persists, you can restore 2d6 Hit Points to one creature in it."

NO "At Higher Levels" clause and NO "Using a Higher-Level Spell Slot" clause in EITHER render (the structured render lists only: level/school, casting time, range, components, duration, classes, description). Source line: "Player's Handbook (2024)".

**Control (same compendium, same expansion — proves the mirror class RENDERS upcast clauses when they exist):** Cure Wounds 2024 (`https://roll20.net/compendium/dnd5e/Spells:Cure%20Wounds?expansion=32231`), fetched this pass, shows its clause in both renders:

> "***Using a Higher-Level Spell Slot.*** The healing increases by 2d8 for each spell slot level above 1." (rich render)
> "At Higher Levels: Using a Higher-Level Spell Slot. The healing increases by 2d8 for each spell slot level above 1." (structured render)

⇒ The Roll20 2024 compendium data DOES carry upcast clauses for 2024 spells that have them; its silence on AoV is meaningful, not a render gap. NOTE: the 2024 PHB renamed the clause to **"Using a Higher-Level Spell Slot"** — BOTH phrases were searched across every mirror below; neither appears on any AoV 2024 text.

**[S2] dnd2024.wikidot.com** (dedicated 2024-content mirror; `https://dnd2024.wikidot.com/spell:aura-of-vitality`) — fetched in full this pass. Source line "Player's Handbook"; full header + body identical to [S1] verbatim; page ends at the description (tags follow) — NO upcast clause anywhere on the page.

**[S3] 5e-spellbook.app** (`https://5e-spellbook.app/spells/aura-of-vitality`; footer: "Includes D&D SRD data under CC-BY-4.0") — fetched in full this pass. "2024 Rules" section: "Level & School: 3rd-level abjuration … Duration: Concentration, 1 minute … Classes: Cleric, Druid, Paladin … Source: Player's Handbook (2024)" + the identical description text; NO upcast clause. Its 2024-vs-2014 diff note mentions ONLY the action-economy change ("It no longer takes a bonus action to heal…") and the school change (evocation → abjuration) — no upcast change noted in either direction.

**[S4] The app's own 2024 row** (`public/data/2024/spells.json` index [22], current bytes): `description[0]` is VERBATIM the [S1]/[S2]/[S3] book text (the data author's transcription) — including the absence of any upcast clause. The row's authored shape is a faithful transcription of a non-scaling book.

### Negative / structural checks

- **Official SRD 5.2.1** (WotC's official 2024/5.5e SRD, CC-BY-4.0; `https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf`, published 2025-05-01) — DOWNLOADED + extracted (`pdftotext -layout`, 24,074 lines) this pass: **Aura of Vitality is NOT in the SRD at all.** The SRD is a curated subset (its own FAQ: exclusions "based on brand identity protection, licensing strategy, and intellectual property rights"; the FAQ's "Added 20 Spells" list includes Aura of Life but not Aura of Vitality). Extraction verified sound (Aura of Life, Aura of Protection, Cure Wounds all present). **Absence from the SRD is NOT evidence about the full PHB** — recorded as non-probative, not counted for either side.
- **2024 PHB errata:** searched — no errata adding (or removing) an upcast clause on Aura of Vitality found. (SRD 5.2.1's FAQ states it "includes all second-printing errata as of its release" — but AoV is absent from the SRD, so that is non-probative here too.)
- **D&D Beyond:** individual spell pages are scraper-gated (served an interstitial; the `/spells/2333-aura-of-vitality` [2014 Legacy] + `/spells/2618891-aura-of-vitality` [2024] IDs were found via the Paladin class page but the descriptions could not be extracted). The Paladin class page (`https://www.dndbeyond.com/spells/class/4-paladin`, fetched via curl) lists BOTH entries — "Aura of Vitality **Legacy** … Evocation • V · 1 Action · 1 Minute · Self (30 ft.) · Healing" (2014) and "Aura of Vitality … Abjuration • V · 1 Action · 1 Minute · Self (30 ft.) · Healing" (2024) — consistent with the mirrors; no upcast text visible in the class-page rows.
- **#1221's "noise" re-checked:** no clean source found this pass claiming the 2024 AoV scales. The only upcast-scaling claims surfaced by the searches were homebrew/variant-rule content (the exact noise class #1221 flagged) — e.g. facebook fb-answers snippets and giantitp build threads. No official-text source contradicts [S1]-[S4].

### 2024 verdict basis

Four independent sources — including one with a render-control proving upcast clauses appear when they exist — agree the 2024 text has NO upcast clause. Zero clean sources claim otherwise. **The 2024 book does not scale Aura of Vitality.** Not "undecidable": there is no genuine source conflict.

---

## 2. Book verification — 2014 text (CONTEXT ONLY — the row is 2024-only; no 5e twin exists)

### 2014 base text (3 mirrors, all agreeing)

- **[T1] dnd5e.wikidot.com** (`https://dnd5e.wikidot.com/spell:aura-of-volitity` — correct URL `…/spell:aura-of-vitality`), fetched in full: "Source: Player's Handbook"; *3rd-level evocation*; "Healing energy radiates from you in an aura with a 30-foot radius. Until the spell ends, the aura moves with you, centered on you. You can use a bonus action to cause one creature in the aura (including you) to regain 2d6 hit points." — **no upcast clause shown.** Class tags: paladin (core) + cleric-expanded / druid-expanded.
- **[T2] SRD-format spell CSV** (`wjsutton/games_night_viz` `dnd-spells.csv`, downloaded this pass): row `Aura of Vitality,"Cleric, Druid, Paladin",3,Evocation,…` with the IDENTICAL base text and NO upcast clause. **Decisive detail:** this dataset embeds "At Higher Levels" text INLINE in the description column for **123 other spells** (grep-counted this pass) — its silence on AoV is data-level, not a format gap.
- **[T3] etrnityttrpg.com** (`https://www.eternityttrpg.com/aura-of-vitality`), fetched: identical base text, no upcast clause. (Fan site with sloppy attributions — e.g. it claims "only Paladins … through the Player's Handbook" while also listing Xanathar's/Tasha's subclass access; treated as a weak corroborator only.)
- **DDB Paladin class page** [above]: the 2014 AoV carries the "Legacy" marker (Evocation, 3rd, Concentration, V, 1 Action, 1 Minute, Self 30 ft.) — confirms 2014-era existence + school.

### Correction to #1221's record (honesty flag)

#1221's book-verify table stated: "2014 PHB scaled (+1d6/slot above 3rd) but ships no row here." **That claim could NOT be reproduced from ANY clean source in this pass** — no 2014 mirror found ([T1]/[T2]/[T3] + the SRD 5.1 PDF, downloaded + extracted this pass: AoV absent) shows an upcast clause on AoV. #1221's own record concedes its 2024 web sources were "noise"; the 2014 scaling claim appears to be from that same unverified pass. **Recorded as an unverifiable claim, NOT relied on.** It is INFORMATIONAL ONLY: the ruling is 2024-only (no 5e twin exists — verified at current bytes, §3), and the 2014 source attribution itself is murky (wikidot says "Player's Handbook"; SRD 5.1 — whose spell subset is curated by different criteria — omits it; DDB marks it Legacy). **If the app ever adds a 5e AoV row, that row needs its own fresh book-verify pass — do NOT author it from #1221's claim or from this record's [T1]-[T3].**

---

## 3. Row census (current bytes — content-verified, never memory)

**`public/data/2024/spells.json` index [22]** (`"index": "aura-of-vitality"`, file line 827):

| Field | Current bytes | Note |
|---|---|---|
| `level` | 3 | |
| `school` | "Abjuration" | matches the 2024 book ([S1]-[S3]) |
| `classes` | [Cleric, Druid, Paladin] | matches [S1]/[S2] |
| `duration` / `concentration` | "Concentration, up to 1 minute" / true | |
| `area_of_effect` | {shape: "emanation", size: "30-foot"} | |
| `heal_at_slot_level` | `{"3": "2d6"}` | single rung at the spell's own level — the book-true shape for a non-scaling spell |
| `automation` | {type: "aura_of_vitality", healExpression: "2d6", range: "30-foot emanation"} | |
| `higher_level` | **ABSENT** (`'higher_level' in row` → false) | #1221 census context: the 2024 format carries `higher_level` on only 2/394 rows (Blindness/Deafness, Magic Missile) — the field IS used when recorded, so absence = the data author's recorded position (non-scaling), not a format gap |
| `description[0]` | verbatim [S1]/[S2]/[S3] book text | no upcast clause |
| `casting_time` | "Action" | **added to THIS row by the landed #1187 work (S163)** — see working-tree note below; orthogonal to the ladder question |

**No 5e twin:** `public/data/spells.json` contains NO aura-of-vitality row (node-verified this pass) — confirms #1221's "2024-only" census.

**Live-lane forward (current bytes):** `src/hooks/combat/useSpellMetamagicFlow/useSimpleSpellHandlers.js:512` — the auraOfVitality spec forwards `spellSlotLevel: p.metaCtx?.slotLevel || p.spellLevel` (the PAID slot). A rung-less slot (4-9) therefore resolves through the row's AUTHORED `healExpression` ('2d6') — value-neutral, and book-faithful against a non-scaling book (the face-(c) doctrine: legal upcast → unscaled effect).

**Engine face (current bytes, #1221-landed):** `src/services/automation/handlers/buffs/auraOfVitalityHandler.js:59-107` `resolveHealExpression` — exact-key read first (`:92`); no rung → authored `healExpression` (`:103-107`); neither → loud #1077-fu1 refusal (`:72`, `:104`). Book-INDEPENDENT for both readings (#1221) — the verdict decides DATA only, and the data verdict is "no change."

**JSON validity:** `public/data/2024/spells.json` parses VALID at current bytes (node `JSON.parse`, this pass).

**Working-tree state (honesty record):** `public/data/2024/spells.json` carries TWO uncommitted hunks vs HEAD from PRIOR passes — (1) `@@ -837,6 +837,7 @@` adds `"casting_time": "Action"` to the AoV row (line-range analysis + HEAD-vs-current `sed` comparison attribute this hunk to the AoV row; the hunk's own context lines do not contain the spell name, so a naive `git diff | grep aura` returns 0 — recorded to prevent mis-reading); attributed to the LANDED #1187 work (`.opencode/plans/fixpass-1187-aura-of-vitality-casting-time.md`, S163; subsequently recorded as pre-existing by #1194/#1199/#1202/#1206). (2) `@@ -12601,15 +12602,7 @@` simplifies a `protection_from_energy` automation block (different row). **Neither hunk touches any ladder field** (`heal_at_slot_level` / `healExpression` / `higher_level`); **zero bytes edited by THIS pass** (the file was READ-ONLY census; `git status` before/after identical — the ` M` state pre-exists this pass).

**Cold-disk discipline:** MOOT — the verdict owes ZERO writes, so no authoring was attempted. Probe recorded for completeness anyway: `curl --max-time 2 http://localhost:80/` → HTTP 000 (connection refused) — no server running; the cold-disk condition would have been satisfied had authoring been owed.

---

## 4. Authoring diff

**NONE — the Class B authoring branch is NOT triggered.** Its precondition ("the physical 2024 PHB scales above 3rd") is falsified by §1. The standing data-authorization (2026-12-22, test-maintain-gated.md) authorizes Class B data corrections WHERE THE BOOK + CENSUS REPORT THEM NEEDED; here the book reports the row needs NOTHING — the current shape IS the book-true shape. Markers-only/cold-disk/JSON-validity requirements are vacuously satisfied (zero edits).

---

## 5. RAW vitest numbers (scoped runs only — the full suite was NOT run per the fence)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | **The AoV lanes** — #1221's landed AoV pins + the live-lane spec seam: `auraOfVitalityHandler.test.js` (the #1221 exact-key/healExpression/refusal pins) + `useSimpleSpellHandlers.auraOfVitality-cast-log.test.js` | 2 | **36** | **0** |
| 2 | **The heal-ladder family controls** (#1221's landed set): `massHealHandler` · `massCureWoundsHandler` (+`.confirm`) · `massHealingWordHandler` (+`.confirm`) · `massHealUtils.sign-stamp` · `prayerOfHealingHandler` | 7 | **98** | **0** |

- **Lint:** N/A — ZERO code files edited this pass (only this record `.md` written; no `.js`/`.jsx`/`.json` byte touched).
- **Mutants:** N/A — mutant evidence is meaningless on a zero-edit pass (no restoration target exists).
- **No-timers guard:** N/A — no code touched.
- **Fence:** `public/data/2024/spells.json` READ-ONLY (the ` M` working-tree state pre-exists this pass — §3); zero test files edited (the verdict requires NO pin update — the landed pins already pin the book-faithful shape and ran green unedited); in-flight lanes #1229 (telekineticShoveHandler / automationInfoBuilder / combatSuperiorityUtils / conditionEffects) + #1230 (OpenHandTechniqueModal) — zero contact; campaign data untouched; git read-only throughout.

---

## 6. Follow-ons (report, don't touch)

| Discovery | Triage |
|---|---|
| **#1221's "2014 PHB scaled (+1d6/slot above 3rd)" claim is unverifiable** — no clean 2014 source found shows an upcast clause on AoV (§2); the SRD-format CSV embeds clauses for 123 other spells and omits it for AoV. If a 5e AoV row is ever authored, it needs a fresh book-verify pass (the 2014 source attribution itself is murky: wikidot "PHB" vs SRD 5.1 omission vs DDB "Legacy"). | **Informational — no dispatch** (the row is 2024-only; no 5e twin exists) |
| S200 is RESOLVED: close-as-record. The #1221 owner short-list line ("2024 Aura of Vitality row ladder completeness") and the #1223 carry-forward line are both CONSUMED by this record — no further owner action owed. | **Queue closure — orchestrator marks S200 resolved** |

## Bottom line

- **S200 CLOSED — CLOSE-AS-RECORD.** The 2024 PHB does NOT scale Aura of Vitality (4 agreeing mirrors incl. a licensed-compendium render-control; no errata; SRD absence non-probative). The row's current shape — single rung `{'3': '2d6'}` + `healExpression '2d6'` + no `higher_level` — is book-true; the unscaled upcast resolution is the face-(c)-correct behavior and is already what the engine does (value-neutral, #1221-verified).
- **ZERO edits** (data + code + pins): the Class B authoring branch's precondition is falsified; the landed pins pin the book-faithful shape and ran green unedited.
- **RAW: 2 scoped runs — 9 files / 134 tests / 0 failed · fences held · campaign data untouched · git read-only.**