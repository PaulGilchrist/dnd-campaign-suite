# fixpass #1172 — S102: the hardcoded Aura-of-Purity book copy, cross-surface

**Lane:** LOCAL. **Queue line:** `test-maintain-bugs.md:71` (S102, surfaced by #1162 follow-on [3]).
**Scope (fence):** MAY TOUCH `CreatureTargetPopups.jsx` + `ConditionEffectBadges.jsx` + `targetEffectDefinitions.js` + co-located tests + this plan file. #1170/#1171 in-flight lanes untouched; `auraOfPurityHandler.js`/`circleOfPowerHandler.js` untouched (#1162/#1129/#1139 landed); the `auraMaxTargets` CAP at CreatureTargetPopups.jsx:40 untouched (owner item 25(a) — text faces only).
**Laws honored:** JS/ESM; no backward-compat; no silent fallbacks; no game timers; server-first; Class D copy-vs-value honesty; reuse the S19/#1162 idioms (no parallel systems).

## Leaf-executor discipline
No subagents spawned. Git read-only (the one commit touching my files this pass is the ORCHESTRATOR's checkpoint — see "GIT RACE" below). No full-suite run (scoped vitest only; orchestrator owns the checkpoint sweep — baseline #154 GREEN 4083/40,518/0). Per-surface hard-gate valves applied: surface [1] + [3] completed; surface [2] STOP+REPORT (semantics ambiguity).

---

## The row (READ-ONLY census, current bytes)

`public/data/2024/spells.json` index `aura-of-purity` (:779-825) — the ONLY Aura of Purity row (2024-only; #1162 census holds at current bytes):
- `description` (:783) — the book-sourced 2024 text: "…you and your allies have Resistance to Poison damage and Advantage on saving throws to avoid or end effects that include the Blinded, Charmed, Deafened, Frightened, Paralyzed, Poisoned, or Stunned condition."
- `automation.resistanceTypes: ['poison']` (:812-814), `automation.saveAdvantageConditions: [blinded, charmed, deafened, frightened, paralyzed, poisoned, stunned]` (:815-823) — BOTH faces row-authored, lowercase.
- `automation.auraRange: 30` (:811) + `area_of_effect: {shape: 'emanation', size: '30-foot'}` (:803-806).
- NO `maxTargets` authorship (#1162 face [2] holds).

**Book cites (multi-source, this pass):**
- 2024 PHB — dnd2024.wikidot.com/spell:aura-of-purity (FETCHED this pass): "Source: Player's Handbook — Level 4 Abjuration (Cleric, Paladin) … Concentration, up to 10 minutes … An aura radiates from you in a 30-foot Emanation … Resistance to Poison damage and Advantage on saving throws to avoid or end effects that include the Blinded, Charmed, Deafened, Frightened, Paralyzed, Poisoned, or Stunned condition." — byte-matches the disk row's description field.
- aidedd.org/spell/aura-of-purity (2nd independent 2024 source): identical text.
- 2014 PHB p.216 (for the record — the app ships NO 5e row): NOW multi-source verified (dnd-wiki.org pointer "PHB (5e), Cleric+Paladin, Self (30-foot radius)" + 5efeats/worldanvil/arcaneeye/dnddata mirrors agreeing): "Purifying energy radiates from you in an aura with a 30-foot radius … can't become diseased, has resistance to poison damage, and has advantage on saving throws against effects that cause any of the following conditions: blinded, charmed, deafened, frightened, paralyzed, poisoned, and stunned." — DIFFERS from 2024 (adds disease immunity; "cause" vs "avoid or end" framing). This UPGRADES #1162 observation [4] (the 2014 text was "UNVERIFIED" there) — the 5e completeness gap is real and now cite-backed; data stays read-only (S59 territory, owner ruling required).

---

## SURFACE [1] — CreatureTargetPopups.jsx:130 (picker description) — INTERPOLATE (LANDED)

**Verify-first:**
- FEED: the `CreatureSelectionModal` `description` prop — the pre-commit picker copy on the Spells-tab cast lane.
- DATA PATH: `guard = h.pendingAuraOfPurity` = `getPending('auraOfPurity')` (pendingStates.js:41) = `makePending('auraOfPurity', spell, {range, creatureTargets})` (spellGates.js:1139) → **the pending carries the CAST ROW ITSELF** (`spell` — makePending :115-121; gate refuses corrupt rows BEFORE arming, :111-114). The row's `automation.resistanceTypes`/`saveAdvantageConditions` are reachable at `guard.spell.automation` — ROW-AUTHORED + interpolatable, the same single-row shape as #1162 face [3] (not the cross-store shape of surface [2]).
- IDIOM: the ASLAN-1 precedent in THIS FILE (:53-65 — exported lazy description fn, validate-first, console.error LOUD + drop the sentence, never a fabricated fallback) + `renderCreaturePopup`'s existing lazy-description support (:23 `typeof spec.description === 'function' ? spec.description(spec.guard) : …`, guard-checked at :14 BEFORE the call → idle-safe by construction).
- PINS: grep-verified NO test pinned the picker description string (CharSpells.Popups.targetSelection.test.jsx:386 pins routing title/confirm/skip only) → nothing to flip; new pins ADDED (below).

**Landed fix (CreatureTargetPopups.jsx):**
- New exported `auraOfPurityPopupDescription(spell)` (:67-101, census comment included): validates both faces with the SAME predicate as the handler's apply-lane resolvers (Array + non-empty + all non-blank strings — the handler's resolvers are module-local and the handler is fenced, so the predicate is mirrored, documented in the comment); values VERBATIM (S19 — no re-capitalization; the row authors lowercase); joins per the log idiom (`.join(' and ')` / `.join(', ')` — #1162 face [3], no new helper); phrasing mirrors the face-[3] landed popup ("Advantage on saving throws against X conditions" — cross-surface Class D consistency for the same row faces).
- Data hole (either face missing/empty/non-string): loud console.error naming both faces + the corrupt payload, effects sentence DROPPED, base framing kept (ASLAN-1 shape). The handler's post-confirm apply lane loudly refuses the same corrupt row anyway — the picker never fabricates.
- Renderer rewired: `description: (guard) => auraOfPurityPopupDescription(guard.spell)` (:166). **`maxTargets: auraMaxTargets` UNTOUCHED** (owner item 25(a)).
- KEPT-STATIC framing (census in the component): "up to 5" = the app picker cap (no disk authorship, no book count — #1162 face [2]); "within 30 feet" = book-true 2024 PHB 30-foot Emanation, row's `auraRange: 30` + `area_of_effect` 30-foot byte-match (honest today; auraRange interpolation is outside S102's census scope → follow-on [5]).
- Production-row healthy render (byte-identity control): "Choose up to 5 willing creatures within 30 feet. Each target gains resistance to poison damage and Advantage on saving throws against blinded, charmed, deafened, frightened, paralyzed, poisoned, stunned conditions."

## SURFACE [2] — ConditionEffectBadges.jsx:557 (badge tooltip) — STOP + REPORT (HARD GATE — semantics ambiguity). ZERO code change.

**Verify-first (the data path census that decides it):**
- FEED: the hover tooltip of the per-creature `aura_of_purity` badge (initiative tracker).
- The badge's SOURCE ROW (the te) carries **NO faces**: the handler registers `registerTargetEffect(campaignName, targetName, 'aura_of_purity', casterName)` — `source` only (auraOfPurityHandler.js:119; registry `fields: ['source']`).
- The faces live in **TWO SIBLING INSTANCE STORES**, each with its own lifecycle:
  1. `resistanceTypes` on the target's **buff row** (`activeBuffs[].resistanceTypes` — handler :114; consumed by applyDamage.addBuffResistances).
  2. `saveAdvantageConditions` in the **runtime key** `auraOfPuritySaveAdvantageConditions` (handler :121-126; consumed by conditionSaveService:76 behind `isAuraOfPurityActive`).
- **The stores DIVERGE BY DESIGN**: the GM manual-add lane (#905, createEffectAdderHandlers.js:363-383) writes the buff with hardcoded `resistanceTypes: ['Poison']` and **deliberately does NOT write the conditions key** — "a manual-add enforces the resistance leg but NOT the condition save-advantage list" (:356-360).
- **The te OUTLIVES BOTH STORES**: concentration loss runs `clearAuraOfPurityBuffs` (concentrationService.js:297-311) which clears the buff AND the key but leaves the te — and NO lane deletes an `aura_of_purity` te on expiry (grep-verified: zero `removeTargetEffectsByEffect('aura_of_purity'` writers; the sibling cleaners `clearProtectionFromPoison` :321-331 / `clearFaerieFire` :333+ DO remove their te). The badge (`findDirect(ctx, 'aura_of_purity')`) therefore persists after the effect is gone.
- Why interpolation is a semantics fork, not a mechanical join: any threaded tooltip must rule (a) what it claims for a MANUAL-ADD aura (resistance leg only — honest per #905, but a copy change from today's full claim), (b) what it claims when the buff/key are cleared but the te persists (both legs dead — the badge would claim nothing, or go stale), (c) which store wins if they diverge. None derivable from an existing ruling → hard gate (3) "semantics questions (what a field means / how lanes route)". #1162 follow-on [3] pre-flagged this surface ("interpolation needs new threading — not a byte-identical instance … verify before extending") — the verify surfaced the fork.
- **The current hardcoded tooltip is ALREADY a Class D lie in two reachable states** (reported, not fixed — both are outside this fence):
  1. MANUAL-ADD aura: the tooltip claims "Advantage on saves vs [7 conditions]" — the conditions leg is NOT enforced for manual-adds (#905 documented).
  2. POST-CONCENTRATION-LOSS aura: the te persists (no cleaner), the tooltip claims BOTH legs after enforcement is gone (stale-te family — see follow-on [2]).
- KEEP-WITH-EVIDENCE was also considered and REJECTED: the constant is not fully book-true across lanes (state 1 above), so a "census-match keep" stamp would itself be a false claim. REPORT is the only honest verdict.
- PINS: ConditionEffectBadges.auras.test.jsx pins registry label/icon/cls bytes + badge presence — NOT the tooltip string → nothing to flip (and nothing changed to break).

**Report to owner:** the aura_of_purity badge tooltip needs a display-semantics ruling before it can follow the data: (a) lane-aware copy (manual-add = resistance-only) vs (b) fix the stale-te lifecycle FIRST (then the tooltip's absence story simplifies) vs (c) accept the static definitional copy with a documented lane caveat. The stale-te lifecycle itself (follow-on [2]) is a prerequisite-shaped sibling decision.

## SURFACE [3] — targetEffectDefinitions.js:711 (te registry description) — KEEP-WITH-EVIDENCE (LANDED; census comment only).

**Verify-first:**
- FEED: the registry description renders SOLELY in the GM manual-add UI (EffectAdder.jsx:313 `title` + :337 `.ea-config-desc` + :135 search haystack) — a static catalog of what the effect KEY means, not a per-instance claim.
- CONTRACT: the #820 golden-once registry (label/description/icon/group/cls/fields per effect key; AGENTS.md: "The GM's manual-add UI (EffectAdder.jsx) reads solely from this registry"). `fields: ['source']` — **the registry cannot carry per-row faces** (the #905 manual-add census says exactly this: "the GM tool's registry entry has fields ['source'] only"). Interpolating would convert a static lookup into a per-instance render — a contract change (task fence: "do not alter the registry's contract").
- DEFINITIONAL + BOOK-TRUE (multi-source, above): the claim "Resistance to Poison damage, Advantage on saving throws against Blinded, Charmed, Deafened, Frightened, Paralyzed, Poisoned, or Stunned condition." is the faithful compression of the 2024 PHB text (wikidot + aidedd + the row's own description field) — the "against" compression mirrors the #1162 face-[3] landed popup phrasing. The app's ONLY Aura of Purity source is the 2024 row (no 5e row ships), so no edition qualifier is needed (contrast barkskin :727-731, where the runtime resolves per ruleset and the registry names BOTH editions — the aura runtime has no such divergence).
- **Landed action:** census comment above the entry (:709-722, the barkskin in-array-comment precedent). ZERO behavior change. Pins untouched: the golden census (targetEffectDefinitions.test.js:98) pins shape only (description is NOT in the CENSUS tuple); the description pins are non-empty + shape (:196-199) — both pass unchanged; no aura_of_purity copy-guard phrase exists (grep-verified).

---

## Pin handling (strongest-form)

- **Surface [1] (interpolated face):** no pre-existing pin blessed the hardcode (grep: the description string existed only in the component) → nothing to flip. NEW pins added (CreatureTargetPopups.aura-of-purity-copy.test.jsx, 7 tests): disk-anchor bytes (:812-823 faces), production-row **byte-identity control** (exact `toBe`), variant-row fabrication-blessing flip shape (`['poison','psychic']` + `['blinded','charmed']` → copy follows the data; `not.toMatch` the retired title-case list), data-hole loudest-refusal (6 shapes → console.error + base-only, `times(6)`), and the ASLAN-1 lazy-wiring contract (idle render zero-error / armed healthy renders exact copy / armed corrupt fires once with the real spellName).
- **Surface [2] (reported face):** no pin on the tooltip; zero code change → pins untouched by construction.
- **Surface [3] (kept face):** census comment only — pins untouched (golden census + non-empty description pins pass unchanged).
- **#1162's landed pins** (auraOfPurityHandler.test.js — the flipped fabrication-blessing pin + the production-row `toBe` + the #1131 Class A refusal pins) ran UNMODIFIED as controls: green. circleOfPowerHandler.test.js (fenced twin) green. earlyReturns-generic.test.js canary green.

---

## GIT RACE (orchestrator incident — flagged, not repaired by me)

Mid-pass, the orchestrator's checkpoint commit **`bd8017f6b` "Test bug fix"** (21:44:53 -0500, between my run 5 and the final lint) swept the shared working tree:
- **Taken (safe):** my tracked edits — CreatureTargetPopups.jsx (38 lines; `git show` diff byte-verified: the new fn + the lazy rewire, cap untouched) and targetEffectDefinitions.js (14 lines — the census comment). Also #1162's previously-uncommitted handler work (auraOfPurityHandler.js/.test.js) + ~20 plan files.
- **Lost:** my UNTRACKED new test file `CreatureTargetPopups.aura-of-purity-copy.test.jsx` — present on disk at 21:43:25 (vitest ran it: 7 tests), absent from disk + git + stash (~21:45; `git stash list` empty, repo-wide `find` empty). Mechanism not investigable (git read-only for me) — most likely an untracked-file clean during the checkpoint.
- **Action taken:** restored the file byte-identically from context (within my fence — co-located test) and re-ran the FULL scoped sweep + lint (runs 6 + lint-2 below — all green). **The file is untracked again — the orchestrator must include it in the next checkpoint** (it is the pin set for the surface-[1] interpolation).

---

## RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed |
|---|---|---|---|---|
| 1 | NEW aura-of-purity-copy (7) + animal-shapes-copy (4) + idle-render (3) — the component family | 3 | 14 | 0 |
| 2 | CharSpells.Popups.targetSelection (picker routing) + targetEffectDefinitions (golden census) + ConditionEffectBadges.auras + auraOfPurityHandler (#1162 control) + earlyReturns-generic (canary) | 5 | 283 | 0 |
| 3 | ward-cue + recast-disclosure + CharSpells.Popups.creatureSelection (wiring) + spellGates.host-audit (raw-source audit of the edited file) | 4 | 16 | 0 |
| 4 | CharConditions.condition-saves (aura conditions consumer) + circleOfPowerHandler (fenced twin control) | 2 | 36 | 0 |
| 5 | ConditionEffectBadges.save-lapsed-advisory (registry consumer) | 1 | 4 | 0 |
| 6 | **POST-RESTORE combined sweep** — all 15 files above in one run (after the git-race restore) | 15 | 353 | 0 |

- Run 6 = exact union of runs 1-5 (14+283+16+36+4 = 353; 3+5+4+2+1 = 15 files) — no overlap, no regression from the restore.
- **Lint:** `npm run lint` → **exit 0, zero errors/warnings** — run after the source edits AND again after the test-file restore (the restored file is new since lint-1). No foreign transients from #1170/#1171 (repo-wide lint clean).
- Full suite NOT run (leaf-executor clause; orchestrator owns the checkpoint sweep — baseline #154 GREEN 4083/40,518/0). NOTE for the sweep: the new test file adds 7 tests (40,518 → 40,525 expected) and 1 file (4083 → 4084 expected) IF the orchestrator's sweep counts it — it was untracked at checkpoint time; see GIT RACE.

---

## Follow-ons triaged per the Defect Class Charter

1. **Surface [2] — badge tooltip display semantics → OWNER SHORT-LIST (semantics, hard gate 3).** Not auto-dispatchable: the faces live in two sibling stores that diverge by lane (#905 manual-add) and are cleaned independently of the te; the tooltip's claim per divergence/absence/stale state is an owner ruling (lane-aware copy vs fix-lifecycle-first vs static-with-caveat). Includes the two already-reachable Class D lies (manual-add conditions overclaim; post-concentration-loss stale claim) — both resolve with the same ruling. File: ConditionEffectBadges.jsx:557.
2. **Stale-te lifecycle family → NEW BUG LINE (proposed: owner short-list).** `clearAuraOfPurityBuffs` (concentrationService.js:297-311) clears buff+key but leaves the `aura_of_purity` te; NO expiry lane removes it (grep-verified zero writers) — while sibling cleaners (`clearProtectionFromPoison`, `clearFaerieFire`) DO `removeTargetEffectsByEffect`. Result: the badge persists after concentration loss claiming two dead enforcement legs. Not Class A-E as filed (a lifecycle bug discovered during S102 verify, not a follow-on of a landed fix); the manual-add te (no clock at all, #905) makes "when should the badge die" a semantics call → owner short-list. Fix touches concentrationService.js (outside this fence).
3. **Stale comment — createEffectAdderHandlers.js:352-354 → OBSERVATION (comment-honesty; file outside every current fence).** The #905 comment justifies the manual-add's hardcoded `resistanceTypes: ['Poison']` as "the cast lane's `auto.resistanceTypes || ['Poison']`" — that fallback tail was RETIRED by #1131 (the handler now refuses corrupt rows; grep: no `|| ['Poison']` survives in auraOfPurityHandler.js). The comment describes a dead code shape. The hardcoded `['Poison']` DATA itself is a documented #905 decision (manual-add has no row to source) — not a defect; only the comment is stale. Dispatch when that file's lane opens (not auto: no charter class covers comment-only honesty; orchestrator may fold into any touch of the file).
4. **2014 PHB text NOW multi-source verified → S59 observation update.** #1162 observation [4] logged the 2014 text as "UNVERIFIED and conflicting"; this pass verified it across dnd-wiki + 4 independent mirrors (PHB p216; "can't become diseased" + "effects that cause" framing; Cleric+Paladin per dnd-wiki). The 5e dataset completeness gap (no Aura of Purity row) is real and cite-backed. DATA stays read-only — owner ruling + cold-disk migration if a 5e row is ever added (S59 territory).
5. **auraRange face (picker "within 30 feet") → OBSERVATION / Class C candidate.** The row authors `auraRange: 30`; the picker framing keeps it static (honest today — byte-match; outside S102's census scope per #1162 follow-on [3]'s named copy). A variant row with a different auraRange would make the framing lie — same "honest today, lies for variants" shape as face [3], one face further. Orchestrator may queue as a Class C extension when a slot opens; NOT dispatched here (scope discipline — the dispatch named resistanceTypes/saveAdvantageConditions only).

---

## Net change summary
- `CreatureTargetPopups.jsx`: surface [1] interpolation — new exported `auraOfPurityPopupDescription` (validate-first + console.error + drop-sentence on data hole) + lazy rewire of the Aura of Purity renderer. `auraMaxTargets` cap UNTOUCHED (owner 25(a)). (Committed by the orchestrator's checkpoint — byte-verified.)
- `targetEffectDefinitions.js`: surface [3] KEEP-WITH-EVIDENCE census comment (:709-722). Zero behavior change. (Committed by the orchestrator's checkpoint.)
- `CreatureTargetPopups.aura-of-purity-copy.test.jsx`: NEW — 7 pins (disk anchor / byte-identity control / variant flip / data hole / lazy wiring ×3). **UNTRACKED (git-race casualty, restored) — include in the next checkpoint.**
- `ConditionEffectBadges.jsx`: ZERO change (surface [2] REPORT).
- No data edits. No fence violations. No subagents. Git untouched by me (the one commit is the orchestrator's).