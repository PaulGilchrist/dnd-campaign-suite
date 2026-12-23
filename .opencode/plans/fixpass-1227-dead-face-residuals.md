# fixpass#1227 — S204 dead-face residual batch (Class E trace + no-legacy hygiene)

**Date:** 2026-12-23 · **Queue line:** S204 (.opencode/plans/test-maintain-bugs.md) — [#1225 follow-ons 1+2]
**Faces:** (a) buildResultMessage.js sibling branches `disadvantage_next_attack` / `no_reactions` · (b) spellSectionUtils.spellBreaker.test.js inert `spellLevel: 1` fixture field + stale line-cites
**Method:** verify-first at CURRENT bytes (working tree incl. #1225/#1223/#1226 uncommitted edits); content-grep exhaustive; 100%-sure bar per face. Leaf executor — no subagents. Git read-only. Fence honored: exactly 2 files edited.

---

## Face (a) — buildResultMessage.js:12-13 sibling branches → **100% DEAD → DELETED**

### Caller census at current bytes (repo-wide `buildResultMessage` grep: src = 8 hits, server = 0)

| Site | Kind | Status |
|---|---|---|
| buildResultMessage.js:1 | definition | the face module |
| openHandTechniqueHandler.js:5 import + :248 call | **production caller 1** | the OHT save-path popup |
| telekineticThrustHandler.js:5 import + :264 call | **production caller 2** | the thrust save-path popup |
| openHandTechniqueHandler.test.js:6 | comment ("buildResultMessage copy internals") | no call |
| psionicStrikeHandler.thrustRestGate.test.js:61-62 | `vi.mock` returning `'result'` | no real call |
| barrel re-export / dynamic `import()` sweep (`export \* from`, `import(`) | ZERO hits | no hidden surface |

**NO third production caller appeared since #1225 proved the set = 2.** No dedicated test file exists for buildResultMessage.js (glob `**/buildResultMessage*test*` = empty — re-verified). `getEffectDescription` is module-private (NOT exported — the file exports only `buildResultMessage`; full 15-line file read).

### Trace table — caller × branch-value reachability (`disadvantage_next_attack` / `no_reactions`)

**Caller 1 — openHandTechniqueHandler.js:248.** `chosenOption = options.find(o => o.name === selectedOptionName)` from `auto.options || action.options` (:72-73). The `effect === 'addled'` branch (:172-213) ends in an UNCONDITIONAL `return` (:203-212) before the save path — `addled` can never reach :248 (re-verified at current bytes; #1225's structural finding intact).

| Option-value producer | Effects authored | `disadvantage_next_attack`/`no_reactions` reachable at :248? |
|---|---|---|
| 5e disk row — public/data/classes.json:7003-7019 | Addle `addled` (saveless) / Push `push_15ft` STR / Topple `prone` DEX — ONLY | **NO** |
| 2024 disk row — public/data/2024/classes.json:6793-6809 | SAME fixed set (Addle/Push/Topple) — ONLY | **NO** |
| Test fixtures — openHandTechniqueHandler.test.js (:100-101, :126, :250, :303, :331, :358, :377, :388, :407 `custom_effect`, :426, :446, :528, :554-556 `addled`, :584, :673) + .addled.test.js (:107, :149, :178, :195, :223, :280 `disarm`, :320) | prone / push_15ft / addled / custom_effect / disarm ONLY — zero `disadvantage_next_attack`, zero `no_reactions` as an OPTION effect | **NO** |
| Refusal-test fixtures (:481-482: push_15ft/prone without saveType) | refused at the :87 guard — never reach :248 | **NO** |
| Campaign data — public/campaigns/** grep `open_hand_technique\|telekinetic_thrust` | ZERO rows | **NO** |
| Monster data — public/data/monsters.json grep | ZERO rows | **NO** |

**Caller 2 — telekineticThrustHandler.js:264.** `chosenOption = options[0]` from `auto.options || []` (:166-167); the ONLY production call site of `applyTelekineticThrust` is the handler's own handle() (:141 — repo-wide call-site grep: 12 test hits + the internal :141, no external production caller; psionicStrikeHandler.js:214 is a comment-only mention).

| Option-value producer | Effects authored | Reachable at :264? |
|---|---|---|
| 2024 disk row — public/data/2024/classes.json:5634-5640 | the ONLY option: `prone_and_push` (Prone + Push 10ft, value 10) | **NO** |
| 5e data | ZERO `telekinetic_thrust` rows (public/data/classes.json grep) | n/a |
| Test fixtures — telekineticThrustHandler.test.js (:75, :427 `prone_and_push`; :349 `custom_effect`) + psionicStrikeHandler.test.js:193 (`prone_and_push` chain fixture) | prone_and_push / custom_effect ONLY | **NO** |
| Campaign data / monsters.json | ZERO rows | **NO** |

**False-producer lanes checked and excluded (te-ROW write lanes — never feed `option.effect` at either call site):**
- openHandTechniqueHandler.js:309-321 — the 5e Addle `no_reactions` rider is a targetEffects-BUCKET ROW write (`writeTargetEffectsBucket`, :323), not an option field; the bucket never flows back into buildResultMessage.
- `disadvantage_next_attack` live te-key lanes (weaponMasteryHandler.js:21 Sap, reactionDebuffHandler.js:880/:1123, giantAncestryTraits.js:187, ConditionEffectBadges.jsx:137 tooltip, TacticalMasterModal/WeaponMasteryModal Sap fixtures) — each writes its OWN description copy/te row; none constructs the `option` argument of either caller.
- Copy-string pin sweep: `no_reactions` branch copy "can't take Reactions until the start of your next turn" = ZERO hits outside the branch itself; `disadvantage_next_attack` branch copy `${option.name} — target has Disadvantage on its next attack roll` = ZERO hits outside the branch (every other "Disadvantage on its next attack roll" hit is a DIFFERENT source string, cited above).

### Verdict (a): **100% DEAD → DELETE** (Class E outcome)
Both branches are producerless from the only two production callers by construction (fixed disk option sets + early-return addled branch + `options[0]` single-option thrust row), with zero test/campaign/monster producers and zero pins. The `option.name` fallback (:14→now :12) remains LIVE and pinned (unknown-effect fixtures `custom_effect` at openHandTechniqueHandler.test.js:399-417 and telekineticThrustHandler.test.js:349) — untouched.

### Deletion (a)
- `src/services/automation/common/buildResultMessage.js` — removed the `disadvantage_next_attack` and `no_reactions` branch lines from module-private `getEffectDescription`. **Why:** unreachable from both production callers at current bytes (trace table above); zero pins blessed them (nothing to flip — re-verified: no dedicated test file, no copy-string assertion anywhere); behavior-neutral at every reachable call (both effects never match `option.effect`). `push_15ft`/`prone` branches kept — LIVE (authored by both disk rows, pinned by the OHT/thrust suites).
- **Pins deleted: NONE — no pin existed** (re-verified per the 100% bar: glob for a dedicated test file = empty; the only module references are the two handler imports, one comment, one vi.mock).

---

## Face (b) — spellSectionUtils.spellBreaker.test.js hygiene → **CLEANED (test-intent-preserving)**

File was clean in git status before this pass (no concurrent-lane edits). All assertions stayed; only the mirrored-removed-shape field and stale cites changed.

### Edits
| Site (pre-edit) | Change | Why |
|---|---|---|
| :41 `spellLevel: 1,` in SPELL_BREAKER fixture | **REMOVED** | Mirrors the stamp #1225 deleted from automationCollector.js — the field has ZERO readers (zero production, zero test assertions; #1225's trace table). No-legacy law: fixtures stop mirroring removed shapes. Removal also makes the fixture's own "Collector-faithful stamped shape" comment TRUE (the collector's push at :91-98 stamps exactly the six remaining fields). The purity snapshot (:118, now :117) round-trips the fixture itself — content-independent, green. |
| :7 `automationCollector.js:51-59` | → `:88-100` | Current spell_breaker collect entry (verified: `matches` :89, push object :91-98, entry closes :100). Matches #1225's landed follow-on-2 mapping. |
| :8 + :37 `classes.json 2024 :13366-13385` (×2) | → `:13308-13328` | Current Abjurer lv10 Spell Breaker disk row (verified at current bytes). |
| :36 `automationCollector.js:54-59` | → `:88-100` | Same mapping as :7 (#1225 mapped both cites to the current entry). |
| :87 `automationCollector.js:58` | → `:95` | The `bonusActionSpells: auto.bonusActionSpells \|\| []` default line, verified at current bytes. |

### Cites verified ACCURATE at current bytes — left untouched
- :3 `spellSectionUtils.js:101-106` — isSpellBreakerBonusActionSpell is exactly there.
- :14 `CharSpells.Rendering.test.jsx:278` — the `describe('time column')` block is exactly at :278 (file lives at src/components/char-sheet/char-spells/; the cite carries no path, only file:line — accurate).
- :21 `spellSectionUtils.js ... getRuntimeValue (:1)` — the sole runtime import is at :1.
- :88 `utils :105` — the `|| []` guard is exactly at spellSectionUtils.js:105.
- :111 `CLA-322 docstring law (:98-99)` — the casting_time-untouched law sentence sits at :98-99.
- Path-only cites (:13, :15, :16-17) carry no line numbers — nothing to align.

---

## RAW verification numbers

- **vitest (single scoped run, 6 files):** `Test Files 6 passed (6)` · `Tests 96 passed (96)` · 0 failed · vitest v5.1.2 · 798ms. Files: spellSectionUtils.spellBreaker.test.js (face b — green with the fixture field removed) · openHandTechniqueHandler.test.js + openHandTechniqueHandler.addled.test.js (caller-1 controls; the addled suite proves the addled lane's own copy is untouched) · telekineticThrustHandler.test.js (caller-2 control — #1226-in-flight file, ran GREEN, no attribution ambiguity) · psionicStrikeHandler.thrustRestGate.test.js (mock control) · OpenHandTechniqueModal.test.jsx (label-copy control).
- **eslint:** `npx eslint src/services/automation/common/buildResultMessage.js src/services/ui/spellSectionUtils.spellBreaker.test.js --max-warnings 0` → exit 0 (LINT_CLEAN).
- **Fence:** exactly 2 files edited (1 source + 1 test). No test file pinning the deleted branches existed (re-verified), so the fence's third slot was unclaimed. git status confirmed none of the in-flight #1223 (massHealSpellFactory/prayerOfHealingService) or #1226 (psionicStrikeHandler/telekineticShoveHandler/class-feature-handlers) files appear in this pass's diff; reads of those lanes were read-only at current bytes. Campaign data untouched (code-only lane; public/data + public/campaigns read-only census).

## Follow-ons (report, don't touch)

1. **None from this pass.** S204 is fully consumed: face (a) deleted, face (b) cleaned. #1225's follow-on list is now closed (its follow-on 3 — the #1215 record correction — is a records-only item, not code).
2. **Informational — the `option.name` fallback in getEffectDescription is the module's only remaining branch and is LIVE** (pinned by the `custom_effect` unknown-effect fixtures at openHandTechniqueHandler.test.js:399-417 and telekineticThrustHandler.test.js:349). Any future buildResultMessage work must keep it.
3. **Informational — the deleted branch copy strings have zero repo footprint**, so no UI copy audit is needed; the S196 OpenHandTechniqueModal hardcoded-label item (from #1225's notes) is unrelated copy in a different file and remains queued as-is.
