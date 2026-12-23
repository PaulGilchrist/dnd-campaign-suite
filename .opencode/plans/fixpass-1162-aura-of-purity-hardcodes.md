# fixpass #1162 — S69: the auraOfPurity handler hardcode family

**Lane:** LOCAL. **Queue line:** `test-maintain-bugs.md:79` (S69, surfaced by #1131 §5.4).
**Scope (fence):** MAY TOUCH `auraOfPurityHandler.js` + co-located test + this plan file ONLY.
`public/data/spells.json` + `2024/spells.json` READ-ONLY (census). #1160/#1161 in-flight lanes untouched.
**Laws honored:** JS/ESM; no backward-compat; no silent fallbacks; no game timers; server-first; Class D copy-vs-value honesty; reuse landed idioms (no parallel systems).

## Leaf-executor discipline
No subagents spawned. Git read-only. No full-suite run (scoped vitest only; orchestrator owns the checkpoint sweep — baseline #154 GREEN 4083/40,518/0). Per-face hard-gate valves applied: face [2] + face [4] STOP+REPORT (semantics forks); faces [1]/[3] completed.

---

## The row (READ-ONLY census)

`public/data/2024/spells.json` index `aura-of-purity` (lines 779-825) is the **ONLY** Aura of Purity row —
`public/data/spells.json` (5e) has **no** Aura of Purity row (grep-confirmed: only arcanists-magic-aura /
holy-aura / etc.). The handler comment ("the spell is 2024-only — no 5e row exists") is accurate as an
APP-DATA claim. The row authors:

- top-level `duration: "Concentration, up to 10 minutes"` (:791), `concentration: true` (:792), `level: 4` (:794), `school: "Abjuration"` (:797), classes Cleric+Paladin.
- `automation: { type: 'aura_of_purity', duration: 'Concentration, up to 10 minutes' (:810), auraRange: 30, resistanceTypes: ['poison'] (:812-814), saveAdvantageConditions: [blinded, charmed, deafened, frightened, paralyzed, poisoned, stunned] (:815-823) }`.
- The row's own `description` field (:783) carries the book text: "Level 4 Abjuration (Cleric, Paladin) … Duration: Concentration, up to 10 minutes … you and your allies have Resistance to Poison damage and Advantage on saving throws to avoid or end effects that include the Blinded, Charmed, Deafened, Frightened, Paralyzed, Poisoned, or Stunned condition."

**Book cites (face [1] verify-first):**
- 2024 PHB — dnd2024.wikidot.com/spell:aura-of-purity: "Source: Player's Handbook — Level 4 Abjuration (Cleric, Paladin)". Matches the row's level/school/classes.
- The row's `description` field is the book-sourced 2024 text (duration "Concentration, up to 10 minutes" + the 7-condition list + poison resistance) — byte-consistent with the automation block.
- 2014: a 5e.tools reference ("PHB'14 p216") + a differing-description snippet (thievesguild "Purifying energy radiates…") surfaced but are UNVERIFIED and conflict with each other; the app ships no 5e row either way. Logged as an observation (below), not acted on (data is read-only this pass).

---

## FACE [1] — buff-row hardcoded `duration: 'Concentration, up to 10 minutes'`

**Verdict: KEEP-WITH-EVIDENCE (census-match). No behavior change; census comment added at the buff stamp.**

Census (the valve's decider — "the census decides thread-vs-keep-with-evidence"):
- Aura of Purity is **2024-only** (single row). The hardcode matches the disk **byte-identically** at BOTH authorship sites: top-level `duration` (:791) AND `automation.duration` (:810) both = `'Concentration, up to 10 minutes'`. So the hardcode === disk on EVERY (one) row.
- The field is **display-only**: the aura's expiry is concentration-based (`addExpiration({ …, rounds: undefined, expireOnCreatureName: casterName })` — handler :128-130) and the caster's concentration is added via `addConcentration` (a DC, not a duration). The buff-row `duration` string drives NO clock, so the valve's referenced threading idioms (`zoneDurationRounds`/`clauseDuration` — clock converters) do not apply.
- **Landed twin precedent:** `circleOfPowerHandler.js:80` (#1129 lane) keeps the identical `duration: 'Concentration, up to 10 minutes'` hardcode; the task records #1129 intentionally left that handler unchanged per the #1092 INERT precedent, and #1139's family census did NOT include auraOfPurityHandler. The family precedent is to keep.
- Threading `auto.duration` would be behavior-identical on the healthy row (auto.duration === hardcode) but would add a validate-first guard + post-spend console-only refusal for a display-only field — machinery with no mechanical benefit. The valve explicitly authorizes keep-with-evidence on a census match; honored.

**Action:** census comment added above the buff stamp (handler :104-111). Zero behavior change.

---

## FACE [2] — handle()'s hardcoded `maxTargets: 5` picker cap

**Verdict: STOP + REPORT (HARD GATE — genuine semantics fork: which value, who owns it). No code change.**

Convention census (the valve's first branch — "if a bounded app-wide convention exists → align/guard per it"):
- **No bounded app-wide maxTargets convention exists.** Each spell/handler owns its cap from its own source: bless/bane `Math.max(3, 3 + (slotLevel - 1))` (book-derived: blessHandler.js:103 / baneHandler.js:73); massHealHandler `auto?.maxTargets || 10`; aidHandler `auto.maxTargets || 3`; zealousPresenceHandler `auto.targets || 10`; bulwarkOfForce `Math.max(1, intMod)`; animalFriendship `slotLevel`; windWalk a LOUD disk-default ("up to ten"). There is no single value/owner to align to.
- **The disk authors NO maxTargets** on the aura_of_purity automation (census above) — so it is not a disk-authorship face.
- **The book gives NO target count** — Aura of Purity is a 30-ft Emanation, "you and your allies" (no cap). The `5` is a pure app UI-picker choice.

Why it is a semantics fork (not an align/guard):
- **The LIVE picker cap is OUTSIDE this fence:** `CreatureTargetPopups.jsx:40` `const auraMaxTargets = () => 5;` — a component constant shared by the auraOfPurity (:130) AND circleOfPower (:131) pickers. It does NOT read `flow.maxTargets` (unlike `flowMaxTargets` used by Bless/Hold Monster). Changing/owning the cap value is a component-lane decision, not a handler-lane one.
- **The handler's `handle()` `maxTargets: 5` is NOT the live cap.** The live Aura of Purity cast lane bypasses `handle()` entirely: `spellGates.js:1133 gateAuraOfPurity` arms the pending directly from the spell row (`cfSetPending('auraOfPurity', makePending('auraOfPurity', spell, { range, creatureTargets }))` — :1139); the confirm lane calls the APPLY fn directly (`useSimpleSpellHandlers.js:454` `run: applySpell(() => applyAuraOfPurityEffect, p => ({ automation: p.spell.automation }))` — the #1092 bare-disk forward); and the generic `automation_info` renderer (`CharSheet.modals.jsx:60-61`) renders only `popupHtml.description` — it does NOT render `creatureTargets`/`maxTargets` as a picker. So `handle()`'s `maxTargets: 5` popup is a dead echo of the live `auraMaxTargets` constant (it is registered in `HANDLER_MAP['aura_of_purity']` — automation/index.js:506 — reachable only via `executeHandler`, which the spell-cast lane does not use for this spell).
- **Already logged as owner-discretion:** the queue STATUS line (`test-maintain-bugs.md:15`) lists "the maxTargets aura cap" among observations "NOT dispatch-queued — fidelity-pass / owner-discretion items."

**Report to owner:** the aura picker cap `5` is an app choice (no book count, no disk authorship, no app-wide convention); the live owner of the value is `auraMaxTargets` in CreatureTargetPopups.jsx (outside this pass's fence); the handler's `maxTargets: 5` is a redundant/dead echo. Any decision to change the cap value (or to retire the dead handler echo) is an owner call. The handler `maxTargets: 5` is pinned by `auraOfPurityHandler.test.js:99` (left UNMODIFIED — deleting/aligning it without an owner ruling on the fork would be over-reach).

---

## FACE [3] — final-popup hardcoded book condition list

**Verdict: INTERPOLATE (Class D copy-honesty, S19/S20 precedent). LANDED.**

Census:
- The final popup (handler, pre-fix :153) hardcoded "resistance to **Poison** damage and Advantage on saving throws against **Blinded, Charmed, Deafened, Frightened, Paralyzed, Poisoned, and Stunned** conditions" — a hardcoded book list, NOT the row's authored faces.
- The row authors `resistanceTypes: ['poison']` + `saveAdvantageConditions: [7 lowercase conditions]`. The **log row already interpolated** these faces (`resistanceDesc`/`saveAdvDesc`, handler :142-143); the popup did NOT — a copy-vs-value divergence inside the same handler.
- **The hardcode is "honest today, lies for variants"** (the S20 guardianOfFaith shape): accurate for the production 2024 row (same 7 conditions, modulo title-vs-lower case), but a VARIANT row would make it claim effects the spell does not grant. The existing test fixture (`resistanceTypes: ['Poison','Psychic']`, `saveAdvantageConditions: ['blinded','charmed']`) is exactly such a variant — and the old pin `toContain('resistance to Poison damage')` PASSED while the popup silently dropped "Psychic" + claimed 5 extra conditions: a **fabrication-blessing pin**.
- **Bounded mapping EXISTS** (the row authors both faces) → interpolate, do not report.

Landed fix (handler :155-173):
- The popup `description` now interpolates the VALIDATED row faces **verbatim** ("copy follows the data", S19/S20): `${resistanceTypes.join(' and ')}` + `${saveAdvantageConditions.join(', ')}`.
- Joins mirror the log row's own idiom (`.join(' and ')` / `.join(', ')`) — no parallel system, no new helper (the stoneSkin `formatResistanceTypes` Oxford join is module-local/unexported; `Intl.ListFormat` is unused repo-wide; the log's plain-join idiom in THIS file is the closest landed precedent and keeps log+popup consistent).
- Values used **verbatim, no re-capitalization** (the S19 `resolveAutomationDamageType` shape — searingVengeanceHandler interpolates `damageType` as-authored). The row authors lowercase → the popup copy is lowercase/row-faithful.

Pin handling (strongest-form):
- **Flipped** the fabrication-blessing pin: `toContain('resistance to Poison damage')` → `toContain('resistance to Poison and Psychic damage')`; strengthened `toContain('Advantage on saving throws')` → `toContain('Advantage on saving throws against blinded, charmed conditions')` (test :157-168).
- **Added** a production-row strongest-form pin (`toBe` exact string): the exact 2024 disk row faces interpolate to the book-true sentence "1 target(s) gained resistance to poison damage and Advantage on saving throws against blinded, charmed, deafened, frightened, paralyzed, poisoned, stunned conditions from Aura of Purity." (test, new `it`).
- The #1131 Class A refusal pins (test :267-310) are UNMODIFIED and pass.

---

## FACE [4] — `concentrationBonus || 0`

**Verdict: REPORT (HARD GATE — load-bearing coercion on a never-authored field + semantics fork on the DC source). No code change.**

Census (corrupt-only vs load-bearing):
- `playerStats.concentrationBonus` is **NEVER authored in production** — a repo-wide grep (`src`/`server`/`public`, excluding tests) finds ZERO writers; the only assignments are test fixtures (`auraOfPurityHandler.test.js:59`, `circleOfPowerHandler.test.js:64`, `auraOfLifeHandler.test.js:59`, `auraOfVitalityHandler.test.js:71`).
- Therefore the `|| 0` is **LOAD-BEARING on EVERY cast** (not corrupt-only): the field is always `undefined` → `10 + Math.floor(undefined || 0)` → the concentration **DC** is always 10. (Note: the 4th arg of `addConcentration` is a **DC**, not a duration — concentrationService.js:98 `function addConcentration(combatSummary, creatureName, spellName, dc, target = null)`.)
- **It is a 4-handler family formula**, 3 members OUTSIDE this fence: `auraOfPurityHandler.js:133`, `auraOfLifeHandler.js:122`, `auraOfVitalityHandler.js:319`, `circleOfPowerHandler.js:99` (all `10 + Math.floor(playerStats.concentrationBonus || 0)`).
- **Family pin treats the 10-default as intentional:** `auraOfLifeHandler.test.js:250-262` "derives the concentration DC from the caster bonus, defaulting to 10" pins `undefined → 10`. (Charter Class A excludes pinned-intentional contracts → report.)
- **Guarding is NOT viable:** a validate-first refusal on a missing `concentrationBonus` would refuse EVERY production cast (the field is always absent) — breaking the spell. The honest absence/refusal idiom cannot apply to a field that is legitimately never populated.
- **The correct DC source is a semantics fork:** the canonical spell-save-DC is `playerStats.spellAbilities.saveDc` (8 + ability + PB — spellCalc2024.js:86-90), used by most other `addConcentration` callers; the book concentration-check DC is max(10, half-damage-taken). Whether an aura buff's concentration entry should be flat 10, the caster's spellSaveDc, or something else is a rules-semantics decision spanning 4 handlers (3 fenced). Changing auraOfPurity in isolation would diverge from its 3 siblings (a parallel system) or break the spell.

**Report to owner:** the aura-family concentration DC formula `10 + concentrationBonus || 0` reads a field that is never authored (DC is always 10 in production); the family + the auraOfLife test pin the 10-default as intentional; the correct DC source is an owner semantics call. Class: **owner short-list (semantics — "what a field means / how lanes route")**.

---

## RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | `auraOfPurityHandler.test.js` (the family + the #1131 Class A pins in-lane) | 1 | 18 | 0 |
| 2 | `CharConditions.condition-saves.test.jsx` + `ConditionEffectBadges.auras.test.jsx` + `earlyReturns-generic.test.js` (canary) + `circleOfPowerHandler.test.js` (fenced twin control) | 4 | 45 | 0 |
| 3 | `auraOfLifeHandler.test.js` + `auraOfVitalityHandler.test.js` (aura-family siblings, face [4] formula shared) | 2 | 44 | 0 |

- Run 1 was 17 tests pre-pass → 18 now (+1 = the new production-row `toBe` pin). No pin regressed.
- **Lint:** `npm run lint` → **exit 0, zero errors/warnings** (the lone `grep -c "error\|warning"` hit is the `--max-warnings` flag in the echoed command line). No foreign transients from #1160/#1161 (repo-wide lint clean).
- Full suite NOT run (leaf-executor clause; orchestrator owns the checkpoint sweep — baseline #154 GREEN 4083/40,518/0).

---

## Follow-ons triaged per the Defect Class Charter

1. **FACE [2] — aura picker cap `5` → OWNER SHORT-LIST (semantics).** Which value / who owns it: the live cap is `auraMaxTargets = () => 5` (CreatureTargetPopups.jsx:40, outside this fence, shared with circleOfPower); the disk authors no maxTargets; the book gives no count; the handler's `handle()` `maxTargets: 5` is a dead echo. Already logged owner-discretion in the queue STATUS line. Not auto-dispatchable (hard gate: semantics + shared-lane).
2. **FACE [4] — aura-family concentration DC → OWNER SHORT-LIST (semantics).** `concentrationBonus` never authored (DC always 10); 4-handler family (3 fenced); auraOfLife pins the 10-default; the correct DC source (flat 10 / spellSaveDc / book max(10, half-damage)) is an owner rules call. Not auto-dispatchable (hard gate: semantics; guarding would break every cast).
3. **Class C family extension — hardcoded Aura-of-Purity book copy on OTHER surfaces (outside this fence).** The same book copy ("resistance to Poison … Blinded, Charmed, … Stunned") is hardcoded on: `CreatureTargetPopups.jsx:130` (picker description), `ConditionEffectBadges.jsx:557` (badge tooltip), `targetEffectDefinitions.js:711` (te registry description). These are the IDENTICAL concept as face [3] but with DIFFERENT plumbing (the picker/te surfaces do not currently carry the row's faces, so interpolation needs new threading — not a byte-identical instance). Triaged Class C **candidate**; the orchestrator dispatches when a slot opens + the fence allows, verifying each surface's data path first. The te registry (:711) is a STATIC definition (arguably correct as-is) — verify before extending.
4. **Observation — 5e data completeness (S59-adjacent).** The app's 5e `spells.json` has no Aura of Purity row; an unverified 2014 PHB reference (5e.tools "PHB'14 p216") surfaced with a conflicting description. IF a book-true 2014 row exists, the 5e dataset has a completeness gap analogous to S59 (Circle of Power). DATA is read-only this pass; needs owner ruling + book-cite verification + cold-disk migration. Logged, not acted on.
5. **Family note — circleOfPowerHandler twin.** The fenced twin (#1129/#1139) shares the face [2] `maxTargets: 5` (:57), face [1] duration hardcode (:80), and face [4] `concentrationBonus || 0` (:99). The face [2]/[4] owner reports apply family-wide; face [3] interpolation is aura-of-purity-specific (circleOfPower's popup :120 does not hardcode a condition list).

---

## Net change summary
- `auraOfPurityHandler.js`: face [3] popup interpolation (the only behavior change) + face [1] census comment. Faces [2]/[4] untouched (REPORT).
- `auraOfPurityHandler.test.js`: fabrication-blessing pin flipped strongest-form + new production-row `toBe` pin. #1131 pins unmodified.
- No data edits. No fence violations. No subagents. Git untouched.