# fixpass #1198 — S178: Power Word Stun 5e edition gate (the ungated else branch)

**Lane:** LOCAL leaf executor. **Queue line:** `test-maintain-bugs.md` S178 (#1191 follow-on 3, Class C — self-adjudicated from owner-candidate: per-edition book text + the #1046 fleshToStone edition-split precedent settle it).
**Fence (edit scope):** `powerWordStunHandler.js` + `powerWordStunHandler.handle.test.js` ONLY. In-flight lanes untouched (#1194 spellMastery/signatureSpells/Savant; #1196 auraOfVitality/clearExpirationEffects). The #1191 ADJUDICATED-INERT anchor (`applyPowerWordSpeedZero`'s `addExpiration` caster-anchor clock) is OFF-LIMITS — **NOT touched** (content byte-identical; its line numbers shifted :66-68 → :67-69 solely because of the +1-line `is2024` import). No data edits (code-only lane; `public/data/**` read-only census). No subagents. Git read-only (log/show/diff/grep).

## Leaf-executor discipline

VERIFY-FIRST at current bytes: content-grep confirmed the ungated else branch existed at census (`powerWordStunHandler.js:130-138` pre-fix) — work was real, not invented. SCOPED verification only (each affected file + the sibling PW control). Campaign data untouched.

---

## 1. Book cites per edition (web-verified FIRST, per dispatch)

### 5e (2014, SRD 5.1) — disk row `public/data/spells.json` "power-word-stun" (byte-matches)

> "You speak a word of power that can overwhelm the mind of one creature you can see within range, leaving it dumbfounded. **If the target has 150 hit points or fewer, it is stunned. Otherwise, the spell has no effect.**<br/><br/>The stunned target must make a constitution saving throw at the end of each of its turns. On a successful save, this stunning effect ends."

Web sources (all verbatim-agreeing): dnd5e.info (5e SRD) · 5e.d20srd.org/srd/spells/powerWordStun.htm · 5thsrd.org · dndbeyond.com/spells/2211 · dnd5e.fandom.com · corkdnd.com (SRD 5e-2014) · play5e.net 2014 section.
**Bands:** ≤150 → stunned (end-of-turn CON repeat save ends it). **>150 → "the spell has no effect" — Speed 0 does not exist anywhere in the 5e text.**

### 2024 (SRD 5.2) — disk row `public/data/2024/spells.json` "power-word-stun" (byte-matches, `<p>`-wrapped)

> "You overwhelm the mind of one creature you can see within range. **If the target has 150 Hit Points or fewer, it has the Stunned condition. Otherwise, its Speed is 0 until the start of your next turn.**<p>The Stunned target makes a Constitution saving throw at the end of each of its turns, ending the condition on itself on a success.</p>"

Web sources: play5e.net 2024 section ("2024 version from the SRD 5.2", verbatim) · dndbeyond (the #1191 census cite, re-confirmed).
**Bands:** ≤150 → Stunned (end-of-turn CON repeat). **>150 → Speed 0 until the start of the caster's next turn** (the #1191-adjudicated anchor IS this book boundary).

### Edition delta (the defect)

≤150 band: edition-IDENTICAL (stun + end-of-turn CON repeat). >150 band: 5e = NOTHING; 2024 = Speed-0 anchor. The handler's else branch applied the 2024 face to BOTH.

---

## 2. Census trace (at current bytes, pre-fix)

- **Handler `:130-138` (pre-fix):** `if (targetCurrentHp !== null && targetCurrentHp <= 150)` → `applyPowerWordStun` (edition-agnostic, correct); **ungated `else`** → `applyPowerWordSpeedZero` for EVERY non-≤150 outcome — HP >150 **and** HP unknown/null — regardless of caster edition.
- **What a 5e caster received in the no-effect band (pre-fix trace):** `speed_zero` condition write (`setRuntimeValue` activeConditions), `addTargetResult` counterspell-ledger row, the `addExpiration` caster-anchor clock (the anchor, off-limits), a `condition/applied` "Speed 0" log row, and a popup claiming "Speed is 0 until the start of your next turn". Zero 5e-book basis — the 5e text's only non-stun outcome is "no effect".
- **Test file `:13-15` (pre-fix header) admitted the divergence:** "Unified across BOTH rulesets (5e's 'no effect' text is not implemented). Unknown HP ... falls to the speed_zero branch — pinned behavior, not a rules claim."
- **`makePlayerStats()` (pre-fix `:82-84`) had NO `rules` field** → every pre-fix test ran as a 5e caster under `is2024`'s '5e' fallback → the >150 pins literally blessed the divergent 5e face.
- **#1046 precedent shape (mirrored):** `fleshToStoneHandler.js:10` (`import { is2024 } from '../../../rules/rules-helpers.js'`), `:46-56` book-verify comment block, `:253-257` (`const speedZeroOnSuccess = is2024(playerStats)` + "the caster's edition IS the spell's edition" rationale), `:73-82` (the 5e no-effect face: `ability_use` log row + popup, zero state writes). Test idiom: `fleshToStoneHandler.test.js:66-77` `makePlayerStats(rules)` with `...(rules ? { rules } : {})`.
- **Dead-code trace (Class E, in-fence):** `actionsTaken` — grep at current bytes: exactly 3 occurrences, all in `handle` (`:128` declaration, `:133`/`:137` pushes); NEVER read — `handle`'s return object references only `description`. Function-local, so no external reader is possible. 100%-sure dead.

---

## 3. Fix (landed)

### `powerWordStunHandler.js`

1. `import { is2024 } from '../../../rules/rules-helpers.js';` — identical path/shape to `fleshToStoneHandler.js:10` (grouped with the other `../../../rules/*` imports).
2. **`applyPowerWordNoEffect({ targetName, casterName, action, campaignName, targetCurrentHp })`** — the 5e face: ZERO writes (no condition, no expiration, no `addTargetResult` ledger row — nothing applied → nothing to roll back); one `ability_use` cast row; returns the popup string `${target} has ${hpLabel}. ${action.name} has no effect.` where `hpLabel` = `"N HP (more than 150)"` or `"unknown HP"` (honest per-input band label; the 2024 face's own copy is untouched).
3. **`applyPowerWordOver150({ ..., speedZeroFace })`** — the >150 band dispatcher: `speedZeroFace` true → `applyPowerWordSpeedZero` (2024, byte-identical incl. the anchor); false → `applyPowerWordNoEffect` (5e). Extracted because the complexity ratchet (max 15) rejected the inline `else if (is2024(...))` chain at 16 — the extraction mirrors #1046's own shape (`handleConstructAutoSuccess` takes the edition face as a parameter), and `handle` keeps its ORIGINAL if/else branch shape.
4. **`handle`'s chain:** ≤150 → `applyPowerWordStun` (edition-agnostic, comment updated to cite both texts); else → `await applyPowerWordOver150({ ..., speedZeroFace: is2024(playerStats) })`. The edition is the caster's rules field (explicit-wins, defaults '5e' — `rules-helpers.js:7-15`); the spell row dispatches from the caster's ruleset list, so the caster's edition IS the spell's edition (#1046 rationale, `fleshToStoneHandler.js:253-256`).
5. **Book-verify comment block** above the chain (#1198 cite, both editions' texts, the disk rows, the divergence statement) — #1046 comment shape.
6. **B2-3 comment clause added:** the 5e no-effect band's honest row is the `ability_use` cast entry (the existing "per-band condition-applied entry + ledger" sentence now names the no-effect exception).
7. **Dead `actionsTaken` local DELETED** (Class E, 100%-sure trace above; AGENTS.md code-simplicity "remove dead code when refactoring"; the variable sat inside the exact if/else being restructured, and leaving pushes-to-never-read in a 3-way chain would be knowingly-dead code). ZERO behavior change — provable: local, never read, tests cannot observe it.

### Unknown-HP semantics (recorded adjudication, derivable from the book text)

The 5e text has EXACTLY two outcomes (≤150 → stunned; otherwise → no effect). An unknown-HP target cannot be proven ≤150, so the stun band cannot fire and the only book-honest 5e face is **no effect** — any other face would fabricate an effect absent from both 5e bands. 2024: unknown HP → "Otherwise" → **Speed 0** (the pre-split pinned routing behavior, preserved — 2024 is byte-identical per dispatch). No hard-gate question: the 5e text is exhaustive.

---

## 4. The log-face choice + why

**Choice:** the 5e no-effect band writes ONE `ability_use` row (characterName = caster, abilityName = spell, description = `${target} has ${hpLabel}. ${action.name} has no effect.`) + the popup. No `condition` row, no `save_result` row, no `addTargetResult` ledger row.

**Why:**
1. **#1046 idiom:** `fleshToStoneHandler.js:73-82` — the 5e no-effect face (construct path) writes exactly an `ability_use` row + popup with zero state writes. Same class, same face.
2. **The spell WAS cast:** slot spent, counterspellable — the pre-branch `storeSpellLastAttack` cast ledger (`handle` :132-138, untouched, shared with 2024 per the byte-identical law) already records the cast. A popup-only face would leave the campaign log with no record of an 8th-level slot spent for nothing; the `ability_use` row is the honest cast record.
3. **B2-3 honesty:** no save is rolled at cast in either edition → no `save_result`; nothing applied → no condition row and no rollback ledger row. The B2-3 comment now names this band's exception explicitly.

---

## 5. Pins flipped / added (zero tests deleted; 11 → 13)

### Flipped (strongest form — the pins that blessed the divergent 5e face)

1. **">150 HP (Speed 0)" describe → "2024 target with more than 150 HP (Speed 0)":** all 3 tests' casters `makePlayerStats()` → `makePlayerStats('2024')`. Every pin INSIDE is unchanged and still exact — including the **#1191 anchor pin** (`addExpiration` exact-object `{ rounds: undefined, expireOnCreatureName: casterName, ... }`, still passing: the anchor is byte-untouched).
2. **Unknown-HP routing pin (was a 5e caster receiving speed_zero):** flipped to the 5e no-effect branch — `setRuntimeValue`/`addExpiration` `not.toHaveBeenCalled()` + popup claims `unknown HP` / `no effect`. The pre-split speed_zero routing pin is PRESERVED on the new 2024 twin (not deleted — re-homed to the edition where the pinned face is legal).
3. **Test header:** stale "Unified across BOTH rulesets (5e's 'no effect' text is not implemented)" sentence corrected (comments must not lie post-fix — #1191 discipline); `:11-12` handler cite → `:12-13` (the +1 import shift); #1198 migration note appended.

### Added (edition-coverage pins, both directions)

4. **New describe "5e target with more than 150 HP (no effect)":** zero `setRuntimeValue` / zero `addExpiration` / zero `addTargetResult` calls; `storeSpellLastAttack` STILL called (cast-ledger survival documented); zero `save_result` rows AND zero `condition` rows (filter-all form); one `ability_use` row (type/characterName/abilityName exact-objectContaining); popup contains `no effect` + `300 HP` + `more than 150`.
5. **New 2024 unknown-HP twin** in the HP-lookup describe (see flip #2).
6. **`makePlayerStats(rules)` parameterized** (#1046 idiom, `fleshToStoneHandler.test.js:66-77` shape) — the mechanism that makes both directions pinnable.

**Untouched:** the ≤150 Stunned describe (edition-agnostic — both texts stun; no duplicate 2024 twin added, per the file's 2026-12-11 consolidation law), guard paths, log-failure resilience, the anchor, and `powerWordStunService.test.js` (vi.mock's `executeHandler` — exercises no handler branch; ran as control).

---

## 6. RAW verification numbers (every run)

| Run | Scope | Files | Tests | Failed | Result |
|---|---|---|---|---|---|
| 1 | affected: `powerWordStunHandler.handle.test.js` (inline-else iteration) | 1 | 13 | 0 | pass (lint FAIL at this point — see below) |
| 2 | control: `powerWordStunService.test.js` (sibling PW lane) | 1 | 21 | 0 | pass |
| 3 | affected: `powerWordStunHandler.handle.test.js` (helper-extracted iteration) | 1 | 13 | 0 | pass |
| 4 | FINAL affected: `powerWordStunHandler.handle.test.js` | 1 | **13** | **0** | **pass** |
| 5 | FINAL control: `powerWordStunService.test.js` | 1 | **21** | **0** | **pass** |

- **Lint (final):** `npx eslint src/services/automation/handlers/spells/powerWordStunHandler.js src/services/automation/handlers/spells/powerWordStunHandler.handle.test.js --max-warnings 0` → **exit 0, zero errors/warnings.**
- **Lint (intermediate, recorded honestly):** run A (inline else): `handle` complexity **17** > 15 → exit 1. Run B (no-effect helper extracted, else-if chain kept): complexity **16** → exit 1. Final (band dispatcher `applyPowerWordOver150` extracted, `handle` back to its original if/else shape): exit 0. The ratchet forced the #1046 extraction shape — no suppression, no rule config touched.
- **Controls:** the #1191 anchor pin lives inside the 2024 >150 test (exact-object `addExpiration` pin — passing, anchor byte-untouched). Sibling PW lane = `powerWordStunService.test.js` (21/21, twice). No other test lane executes this handler's branches (grep census: all other `powerWordStun` mentions vi.mock the service or cite it in comments).
- Full suite NOT run (leaf-executor SCOPED clause; the orchestrator owns the checkpoint sweep). Sweep delta if counted: file count +0, test count **+2** (11 → 13).
- Timer guard: not run — the diff adds ZERO timers (no `setTimeout`/`setInterval`/`Date.now` beyond the pre-existing log timestamps); `node .opencode/plans/no-timers-guard.mjs` belongs to the orchestrator's sweep.

---

## 7. Follow-ons (REPORTED, not touched)

1. **Comment-cite line drift (cosmetic, outside fence):** the +1-line `is2024` import shifts every handler line by 1. External comment cites to `powerWordStunHandler.js` line numbers now drift +1: `ottosDanceHandler.js:341` (cites `:28`, now `:29`), `mazeHandler.js:133` (same), `powerWordStunService.test.js:18-19` (cites `:123`/`:128`, now `:124`/`:129`). All are comment pointers, not load-bearing (no code reads them); the in-fence cite (test header `:11-12` → `:12-13`) WAS updated. A future comment-hygiene pass can refresh the external ones.
2. **`applyPowerWordOver150` naming/shape review (informational):** the dispatcher exists primarily for the complexity ratchet; if the ratchet budget ever rises, the inline `else if (is2024(...))` chain is the simpler shape. No action.
3. **The 2024 face's unknown-HP popup copy says "(more than 150)" for unknown HP** (`applyPowerWordSpeedZero` return string, pre-existing, pinned) — strictly the app cannot KNOW it's more than 150. Pre-existing 2024 copy, out of this dispatch's mandate (2024 byte-identical law); the NEW 5e face uses the honest `"unknown HP"` label with no band claim. Owner lane if the copy ever changes.
4. **`actionsTaken` deletion is recorded here as the Class E trace** (3-occurrence grep, never-read local) — if the orchestrator's charter triage wants the deletion logged as its own Class E item, the evidence is in section 3.7; it shipped inside this fence because the dead local sat inside the restructured if/else.

---

## Net change summary

- `src/services/automation/handlers/spells/powerWordStunHandler.js` (+57/-8ish): `is2024` import · `applyPowerWordNoEffect` (5e face) · `applyPowerWordOver150` (band dispatcher, #1046 extraction shape) · the >150 band gated by `speedZeroFace: is2024(playerStats)` · book-verify comment block · B2-3 clause · dead `actionsTaken` deleted. The ≤150 band and the anchor are behaviorally and (anchor) byte-untouched.
- `src/services/automation/handlers/spells/powerWordStunHandler.handle.test.js` (+113/-28ish): 3 caster flips to 2024 · 1 pin flipped (unknown-HP → 5e no-effect) + 1 preserved on a 2024 twin · 1 new describe (5e no-effect, zero-write strongest form) · `makePlayerStats(rules)` parameterized · header corrected + migration note. Zero tests deleted.
- No data edits. No fence violations. No in-flight-lane touches (#1194/#1196 files untouched). No subagents. Git read-only.