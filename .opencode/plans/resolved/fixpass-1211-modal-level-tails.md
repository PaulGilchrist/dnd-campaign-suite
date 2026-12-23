# fixpass #1211 — S186 resolveGatedSpellLevel `|| 0` upstream tails (Class A)

**Queue line:** S186 — resolveGatedSpellLevel || 0 upstream tail [#1209 follow-on]
(Class A): the modal's resolveGatedSpellLevel carries its own `|| 0` tail upstream
that can still mint a fabricated 0 BEFORE #1209's helper guard — a laundered 0
passes the helper's `Number.isInteger` predicate as an authored cantrip.

**VERDICT: FIXED.** Verify-first at current bytes: all four tails were present
(`MonsterCardModal.jsx:1963-1970`, read at landing time). Retired per B5-13 —
corrupt values now flow through UNMODIFIED to the #1209 helper guard, which
refuses them loudly; authored values (including the legitimate cantrip 0) pass
unchanged. #1209's helper pins, #1207's boundary pins and #1203's s121 pins pass
byte-identical as controls. Nothing deleted; the queue-line census is §1.

---

## 1. Census — every tail, its consumers, per-face verdict

**The function (pre-fix, `MonsterCardModal.jsx:1963-1970`):**
```js
async function resolveGatedSpellLevel(lastAttack) {
  if (!lastAttack) return 0;                                                     // T1
  if (lastAttack.spellLevel != null) return Number(lastAttack.spellLevel) || 0;  // T2
  if (lastAttack.overchannelSpellLevel != null) return Number(lastAttack.overchannelSpellLevel) || 0; // T3
  if (lastAttack.isCantrip === true) return 0;                                    // A1
  const spell = await findMonsterSpell(lastAttack.attackName);
  return spell?.level || 0;                                                       // T4
}
```

**Consumer census (content-grep at current bytes):** `resolveGatedSpellLevel` has
exactly ONE consumer — the Counterspell press lane: `MonsterCardModal.jsx:3228`
(`deps: { resolveSpellLevel: resolveGatedSpellLevel, ... }` in `handleGatedReaction`)
→ `MonsterCardHelpers.js:3101` (`deps.resolveSpellLevel || helper default`) →
`:3120` (`resolveLevel(lastAttack)`) → `:3121` (`resolveCounterspellCheck`) →
the #1209 guard (`:1743`) → outcome → latch/spend/stamp/log (`:3136-3157`) +
`buildCounterspellMessage` (`:3488` — a DISPLAY face derived from the GUARDED
outcome, not a tail consumer). The function was not exported pre-fix; no other
call sites exist. `findMonsterSpell` (T4's lookup helper) has other consumers
(cast lane `:944`, utility `:3121`/`:3137`) but those call it DIRECTLY — this
fix does not touch `findMonsterSpell`, so those faces are untouched.

**Per-tail input-shape census (current bytes → verdict):**

- **T1 — `!lastAttack → 0` (:1964).** null/undefined record → fabricated 0
  (cantrip → auto-counter). Production reachability: LATENT — the trigger gate
  refuses a falsy record first (`counterspellGate` :1687 →
  `counterspellTriggerSatisfied` :1682 → `isSpellOriginLastAttack` :1670
  `if (!lastAttack) return false` → reason `trigger`, before `resolveLevel`
  at :3120 runs). Verdict: **RETIRE** — flow `null` through → the guard refuses
  (defense-in-depth; no laundering shape left in the boundary).
- **T2 — `Number(lastAttack.spellLevel) || 0` (:1965).** The `!= null` leg is a
  FACE SELECTOR (null/undefined absence falls to the next face — kept). Faces:
  `0`→0 and `3`→3 honest (identity); `2.5`/`-1`/`Infinity` flow raw (the guard
  refuses — honest); BUT `'Fireball'`→NaN→**0**, `'3'`→**3** (string laundered
  into a passing integer — #1209's guard refuses raw `'3'`, the modal launders
  it past), `''`→`Number('')`=0→**0**, `true`→**1** (bool laundered to a level-1
  check face), `false`→**0**, `[]`→**0**, `{}`→NaN→**0**, `NaN`→**0**. Producer
  census: NO production lastAttack writer stamps `spellLevel` —
  `storeCampaignLastAttack` (attackPostProcessing.js:139, via
  `LAST_ATTACK_CONTEXT_DEFAULTS` :94-122) stamps `isCantrip`/`overchannelSpellLevel`
  but not `spellLevel`; `buildSaveLastAttackEntry` (handleNpcSaveDamage.js:658)
  and `buildAoeLastAttackData` (handleAoeDamage.js:100) stamp neither. The face
  is corrupt-row-only (client-writable shared runtime store) or test fixtures.
  Verdict: **RETIRE** — raw pass-through. The `Number()` coercion retires WITH
  the tail: `Number('')`=0 is itself value-fabricating (the exact S186 shape).
- **T3 — `Number(lastAttack.overchannelSpellLevel) || 0` (:1966).** Same shape
  as T2. Producer: the attack lane stamps `context?.overchannelSpellLevel || null`
  (attackPostProcessing.js:107) — number or null; null falls through the
  `!= null` leg; corrupt stamps launder exactly as T2. Verdict: **RETIRE** —
  raw pass-through.
- **A1 — `isCantrip === true → 0` (:1967).** The honest AUTHORED face: the
  engine's cantrip detection stamps the flag (useConfirmableFlow.js:240
  `pending.spell?.level === 0`; savePath.js:253 `spell.baseLevel === 0 ||
  spell.level === 0`); strict `=== true` — false/null/undefined/'true' fall
  through to the lookup. 0 = the honest authored cantrip level. Verdict:
  **KEEP** (authored face, not a tail).
- **T4 — `spell?.level || 0` (:1969).** Spell found: `level` is data-verified
  numeric 0-9 in BOTH rulesets (5e spells.json: 343 entries, 27 cantrips; 2024:
  all numeric) → `3`→3 honest; `0`→`0 || 0`→0 honest identity. Spell NOT found
  (null — attackName missing, or name in neither ruleset's data) →
  `undefined || 0` → **0 fabricated**. This is the LIVE production face: the
  save-lane row (`buildSaveLastAttackEntry`) and AOE-lane row
  (`buildAoeLastAttackData`) stamp NO `attackName` — every such PC cast against
  a Counterspell monster currently auto-counters regardless of true level (a
  9th-level spell laundered as a cantrip). Verdict: **RETIRE** the `|| 0` leg —
  return `spell?.level` (undefined on miss → the guard refuses; the authored
  level passes through).

**Per-face verdicts summary:** T1/T2/T3/T4 — all RETIRE (every tail launders
into the SAME face: the Counterspell guard; the sole consumer — no display-only
face, no rules-defined default face exists upstream of the guard). A1 — KEEP
(authored cantrip face).

## 2. Fix (one hunk, `MonsterCardModal.jsx` only)

The four tails deleted (not patched); the boundary now passes values through:
```js
export async function resolveGatedSpellLevel(lastAttack) {
  if (!lastAttack) return null;
  if (lastAttack.spellLevel != null) return lastAttack.spellLevel;
  if (lastAttack.overchannelSpellLevel != null) return lastAttack.overchannelSpellLevel;
  if (lastAttack.isCantrip === true) return 0;
  const spell = await findMonsterSpell(lastAttack.attackName);
  return spell?.level;
}
```
Plus a Class A comment block (the file's #1209/#1174 idiom) and `export` +
`react-refresh/only-export-components` disable for direct pins — the file's
established idiom (~30 exported test-pinnable helpers; `monsterSpellcastingAbility`/
`Mod` from #1203 are the immediate precedent). The `!= null` face-selectors and
the A1 authored face are byte-kept. Priority order unchanged (spellLevel stamp >
overchannel stamp > isCantrip flag > lookup) — only the laundering retired.

**Behavior change (charter-mandated, honest):** a corrupt/missing level that
previously minted a fabricated 0 → auto-counter now reaches the #1209 guard →
`level_corrupt` refusal (loud console.error + `counterspell_refused` audit row +
zero writes, no roll, no spend). Authored cantrip 0 (stamped / flagged / looked
up) passes unchanged → auto-counter. The helper guard is out of fence and
untouched (`MonsterCardHelpers.js` not edited).

## 3. Pins (added — nothing deleted, nothing flipped)

New file `MonsterCardModal.s186-level-tails.test.jsx` (30 tests; s121 harness
shape, but MonsterCardHelpers is REAL — the pins run the real resolver + the
real #1209 guard; only the module graph's IO seams are mocked):

1. **Boundary falsifier (16 rows, it.each)** — corrupt faces pass through
   UNMODIFIED, never a fabricated 0: null/undefined records → `null`; garbage/
   empty-string/bool/NaN/array `spellLevel` stamps → raw; `2.5`/`-1`/`Infinity`
   → raw; garbage/bool/empty `overchannelSpellLevel` → raw; failed lookup →
   `undefined`; missing `attackName` (save/AOE shape) → `undefined`. Every row
   also asserts `not.toBe(0)` — the no-fabrication leg. Mutant: restore any
   `|| 0` → the laundered rows mint 0 → redden.
2. **Authored faces pass unchanged (6 tests)** — stamped 0/3/4; overchannel 5;
   `isCantrip` flag → 0; precedence (stamp > flag > lookup, 3 sub-rows); 5e
   lookup hits (cantrip 0 + Fireball 3); the 2024 ruleset leg resolves on a 5e
   miss.
3. **End-to-end lane falsifier (3 rows)** — the REAL `resolveMonsterGatedReaction`
   with the REAL `resolveGatedSpellLevel` as `deps.resolveSpellLevel` (exactly
   the :3228 wiring; no fixture laundering between — the S49/#1166[a]
   discipline): garbage `spellLevel` stamp / corrupt `overchannelSpellLevel` /
   failed lookup → `ok:false` + /level is unreadable/ + rollD20 never called +
   zero `setRuntimeValue` + no uses key + no latch + exactly one
   `counterspell_refused` row /level_corrupt/ + the guard's console.error fired
   once with payload `{ spellLevel: <the corrupt face> }` (ties the boundary
   output to the guard input). Mutant: restore any tail → the row auto-counters
   → redden.
4. **Controls (3 tests)** — the authored cantrip 0 via the `isCantrip` flag
   AUTO-counters (spend `{counterspell:1}` + latch + `counterspellResolved`
   stamp + /auto-countered/ row, no roll); a stamped `0` auto-counters
   identically; an authored 4th-level still CHECKS (d20 10 + WIS 4 = 14 vs DC
   14 → countered — #1207's boundary intact through the modal lane).
5. **Full-fidelity press lane (2 tests)** — render + click, NO resolver mock
   (the real :3228 wiring carries the real boundary): a corrupt stamped level
   through an actual Counterspell press refuses loudly (zero spend/latch, guard
   console.error, `counterspell_refused` row); the authored cantrip press still
   auto-counters (spend/latch/stamp/auto-countered row).

**Controls — byte-identical, run, all pass:** #1209's helper pins + #1207's
boundary pins (`MonsterCardHelpers.gated-reaction.test.js` — 64 tests, untouched)
and #1203's s121 pins (`MonsterCardModal.s121-spellcasting-mod.test.jsx` — 15
tests, untouched); the Counterspell lane suites ma0300/ma0305/ma0314/ma1120 +
usage (19 tests — they ride the helper default/mocks, never the modal, and stay
green).

## 4. RAW vitest numbers

```
npx vitest run src/components/encounter/MonsterCardModal.s186-level-tails.test.jsx
 Test Files  1 passed (1)
      Tests  30 passed (30)
   Duration  907ms  [transform 32%, environment 26%, import 26%, tests 11%, setup 5%]

npx vitest run src/components/encounter/MonsterCardHelpers.gated-reaction.test.js \
               src/components/encounter/MonsterCardModal.s121-spellcasting-mod.test.jsx
 Test Files  2 passed (2)
      Tests  79 passed (79)
   Duration  787ms  [64 gated-reaction (#1209 + #1207 pins) + 15 s121 (#1203 pins)]

npx vitest run src/components/encounter/MonsterCardHelpers.ma0300-arcanaloth-counterspell.test.js \
               src/components/encounter/MonsterCardHelpers.ma0305-arch-hag-counterspell.test.js \
               src/components/encounter/MonsterCardHelpers.ma0314-archmage-counterspell.test.js \
               src/components/encounter/MonsterCardHelpers.ma1120-mage-counterspell.test.js \
               src/components/encounter/MonsterCardHelpers.usage.test.js
 Test Files  5 passed (5)
      Tests  19 passed (19)
   Duration  899ms

npx eslint src/components/encounter/MonsterCardModal.jsx \
           src/components/encounter/MonsterCardModal.s186-level-tails.test.jsx --max-warnings 0
  → LINT_CLEAN (0 errors, 0 warnings)
```

Combined: 128 tests green across the 8-file Counterspell-lane scope (30 new +
98 controls). Scoped only, per discipline — no full suite. No timers added (no
game-state timers; the no-timers guard untouched). No data file edited. No
campaign data touched (code-only lane; test-campaign not needed).

## 5. Follow-ons (report — not touched)

1. **[INFORMATIONAL — producer lanes, out of fence]** T4's LIVE face: the
   save-lane row (`buildSaveLastAttackEntry`, handleNpcSaveDamage.js:658) and
   the AOE-lane row (`buildAoeLastAttackData`, handleAoeDamage.js:100) stamp no
   `attackName` — post-fix, a PC save/AOE spell pressed against a Counterspell
   monster REFUSES loudly (`level_corrupt`) instead of auto-countering. That is
   the charter-honest behavior (absence ≠ cantrip), but if the owner wants
   save/AOE Casts to resolve their TRUE level for Counterspell, the fix is
   PRODUCER-side (stamp the level on those lastAttack rows) — a producer-lane
   change, not a modal-lane change. Report only.
2. **[INFORMATIONAL — out of fence]** The helper-default resolver
   (`MonsterCardHelpers.js:3101` `Number(la?.spellLevel ?? la?.overchannelSpellLevel ?? 0)`)
   still carries its own `Number(...)` + `?? 0` laundering — #1209's landed
   territory, out of this fence. Production never rides it (the modal always
   injects `resolveSpellLevel`); only direct helper-lane test callers do. If the
   charter wants the default retired too, that is a separate Class A intake.
3. **[INFORMATIONAL — adjacent faces, NOT this queue line]** `spellLevel || N`-
   shaped coercion tails exist elsewhere (automationCollector.js:94
   `auto.spellLevel || 1`; useSpellMetamagicGates.js:103/120/380 `spell.level || 0`;
   useConfirmableFlow.js:340 `pending.spellLevel || 0`). None sits upstream of
   the #1209 guard — different faces, different lanes; listed only so the
   orchestrator's Class C family-extension intake can adjudicate them if the
   owner opens one. Not proposed here.

## Files touched (fence audit)

- `src/components/encounter/MonsterCardModal.jsx` — the `resolveGatedSpellLevel`
  hunk ONLY (tails retired + comment + export). The file's other uncommitted
  hunks (#1203 s121 derivation/refusal face, etc.) are other passes' work,
  untouched.
- `src/components/encounter/MonsterCardModal.s186-level-tails.test.jsx` — NEW
  (30 pins; 5 blocks above). No existing test file modified or deleted.
- `MonsterCardHelpers.js` NEVER edited (the #1209 guard is out of fence).
  In-flight lanes untouched (#1208 imprisonment/automationInfoBuilder, #1210
  confirm-payloads). Git read-only throughout (no commit/checkout/stash).