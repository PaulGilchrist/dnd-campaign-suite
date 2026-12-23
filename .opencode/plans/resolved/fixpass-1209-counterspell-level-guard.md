# fixpass #1209 — S184 resolveCounterspellCheck spellLevel coercion guard (Class A)

**Queue line:** S184 — resolveCounterspellCheck level-coercion guard [#1207 follow-on, §6]
(Class A): the pre-existing `Number(spellLevel) || 0` coercion in the same function
launders a corrupt/missing spell level to cantrip-auto [level 0 → ≤3 → auto-counter per
the boundary #1207 just fixed] — a B5-13 value-fabrication tail with game-value reach.

**VERDICT: FIXED.** Verify-first at current bytes: the coercion was present
(`MonsterCardHelpers.js:1732`). Guard landed per B5-13 (validate-first + loud
console.error + honest refusal); #1207's boundary pins and #1203's lane pins pass as
controls, byte-identical. Nothing deleted.

---

## 1. Census — the laundering path + its game-value reach

**The coercion (pre-fix, `MonsterCardHelpers.js:1731-1740`):**
```js
export function resolveCounterspellCheck({ spellLevel, abilityMod, rollD20 }) {
  const level = Number(spellLevel) || 0;      // ← the laundering tail
  if (level <= 3) return { auto: true, countered: true, spellLevel: level };
  ...
}
```

**The laundering path, traced end-to-end at current bytes:**

1. `resolveMonsterCounterspell` (:3080, now :3084) resolves the triggering cast's
   level via `resolveLevel` — the helper default
   `(la) => Number(la?.spellLevel ?? la?.overchannelSpellLevel ?? 0)` (:3087). A
   garbage stamped level (`spellLevel: 'Fireball'`) → `Number('Fireball')` → **NaN**;
   `??` never catches NaN (it fires only on null/undefined), so NaN rides through.
   (The production modal resolver `resolveGatedSpellLevel` — MonsterCardModal.jsx:1963,
   out of fence — launders garbage to 0 at ITS `|| 0` tail instead; either way a corrupt
   stamp arrives at the pure check as NaN or a fabricated 0. The helper-default path
   delivers NaN, the sharper falsifier.)
2. `resolveCounterspellCheck` receives NaN → `Number(NaN) || 0` → **0** → `0 <= 3` →
   `{ auto: true, countered: true }` — the #1207 boundary classifies cantrip-auto.
3. The resolver then runs its FULL spend sequence on the laundered outcome:
   latch write (:3108 `setRV latchKey`), uses spend (:3109 — 1 of the monster's 2/Day
   Counterspell consumed), lastAttack stamp (:3114 `counterspellResolved: true,
   counterspellCheckFailed: false`), "auto-countered" log row (:3121-3128),
   `{ ok: true, countered: true }` return.

**Game-value reach:** a corrupt/missing spell level produced the MOST favorable
outcome — the target spell auto-fails with NO roll, the monster spends a Counterspell
use on a guaranteed win, and the cast is stamped resolved (cannot be re-countered
later, pass or fail). Absence-of-data silently minted a game value (cantrip level 0).
This is the #1174 round-latch laundering shape (`Number(currentRound) || 0` → 0 →
latch skip) transposed onto the level face — same B5-13 value-fabrication class, same
file, same resolver.

**Corrupt faces reachable at the function door:** `undefined` (missing → NaN via the
caller's `Number(undefined)`), `null` (`Number(null)` → 0 — a fabricated cantrip),
NaN (garbage stamp via the caller's `Number('...')`), numeric strings, non-integers
(2.5), negatives, Infinity. **Healthy faces (census — all unaffected):** every
`resolveSpellLevel` producer returns a number — the helper default, the modal's
`resolveGatedSpellLevel` (Number(...) || 0 / spell?.level || 0), and the test mocks
(`Number(la?.spellLevel ?? 0)` in gated-reaction.test.js:189; `(la?.isCantrip ? 0 : 3)`
in ma0300:67 / ma0314:67; ma0305/ma1120 use the helper default with no spellLevel
stamp → 0). The sibling lane suites exercise only `spellLevel: 0` (cantrip auto). The
pure-check pins pass 0/2/3/4. All are non-negative integers → pass the guard.

## 2. The refusal-face choice + why

**Chosen face: guard inside `resolveCounterspellCheck` (where the coercion lives)
returning the lane's `{ ok: false, reason, message }` refusal marker; the resolver
rides its PRE-EXISTING `counterspell_refused` transport — loud console.error + audit
row + `{ ok: false, message }` return, BEFORE any write.**

Why this face (the three candidates considered):

1. **#1203's `refuseMonsterCounterspellNoCastingFace` shape (press-level popup +
   audit row + resolver never runs)** — NOT replicable here: the casting-face guard
   fires at the chip press because the face is known from the monster row BEFORE the
   resolver runs. The spell LEVEL is only known INSIDE the resolver (the async
   `resolveLevel` leg). The helper lane has no popup transport of its own; its refusal
   transport is the audit row (every gate refusal — trigger/countered/round/round_corrupt/
   uses — returns `{ ok: false, message }` and logs `counterspell_refused`; the modal
   surfaces only `result?.popupHtml`, MonsterCardModal.jsx:3232, so gate refusals are
   audit-row-only too). The level_corrupt refusal therefore mirrors #1203's substance
   (loud console.error + `counterspell_refused` audit row + zero spend + no roll) at
   the resolver-internal level where the corruption is actually detected. The
   corrupted-level face refuses the counter: no auto-counter, no check — the reaction
   does not fire on a corrupt input, exactly as the queue line requires.
2. **Throw** — rejected: the lane's refusal idiom is return-markers, not exceptions;
   a throw would bypass the resolver's audit-row transport.
3. **Validate in the resolver before calling the pure check** — rejected: the queue
   line pins the guard to the coercion's own function; the pure function is exported
   and pinned directly, so guarding it there makes EVERY caller honest (the resolver
   is its only production caller today — census: one call site, :3107).

**Validation predicate:** `!Number.isInteger(spellLevel) || spellLevel < 0`.
`Number.isInteger` is the strongest single leg — it is false for every non-number
(null, undefined, strings incl. numeric `'3'`), for NaN/Infinity, and for non-integers
(2.5); the non-negative leg excludes -1. Level 0 (cantrip) is an AUTHORED value and
passes; absence/null/strings are corruption, not values. No `Number()` coercion
survives in the function — the guard consumes the raw input, so there is no tail left
to launder (B5-13-clean; the `const level = Number(spellLevel) || 0` line is deleted,
not patched).

## 3. Fix (two hunks, `MonsterCardHelpers.js` only)

**Hunk 1 — `resolveCounterspellCheck` (:1731):** the `Number(spellLevel) || 0` tail
deleted; validate-first guard first in the body —
```js
if (!Number.isInteger(spellLevel) || spellLevel < 0) {
  console.error('[MA-0013] Counterspell — corrupt spell level (not a non-negative integer); refusing the counter, zero writes (never launder):', { spellLevel });
  return { ok: false, reason: 'level_corrupt', message: 'Counterspell: the triggering spell\'s level is unreadable — nothing rolled, nothing spent.' };
}
```
(reason token `level_corrupt` mirrors the #1174 `round_corrupt` token; message mirrors
the round-corrupt copy "— nothing rolled, nothing spent."; console.error prefix mirrors
the #1174 guard's `[MA-0013] Counterspell — corrupt …; refusing …, zero writes (never
launder):` shape). Healthy path unchanged: `spellLevel <= 3` auto / ≥4 check, now
consuming the guarded integer directly (no coercion). The #1207 boundary + its comment
are byte-untouched.

**Hunk 2 — `resolveMonsterCounterspell` (:3121-3135):** refusal branch between the
check call and the FIRST write (latch/spend/stamp all sit after it):
```js
if (outcome.ok === false) {
  await log(campaignName, { type: 'automation', characterName: monsterName,
    automationType: 'counterspell_refused', name: 'Counterspell',
    description: `Counterspell refused (${outcome.reason}): ${outcome.message}`,
    timestamp: Date.now() });
  return { ok: false, message: outcome.message };
}
```
Identical row shape + description format + return to the gate-refusal transport
immediately above it (:3099-3108) — one family, one transport. Zero writes on refusal
(no `setRV` precedes the branch).

## 4. Pins (added — nothing deleted, nothing flipped)

`MonsterCardHelpers.gated-reaction.test.js`, mirroring the #1174 S107 corrupt-face
idiom (it.each + console.error spy in try/finally + exact console.error assertion):

1. **Pure-function falsifier (8 rows)** — 'resolveCounterspellCheck — corrupt spell
   level (%s) refuses level_corrupt, never rolls, loud console.error':
   `undefined (missing) / null / NaN / non-numeric string 'Fireball' / numeric string
   '3' / non-integer 2.5 / negative -1 / Infinity` → each asserts `ok:false`,
   `reason:'level_corrupt'`, exact message, `auto`/`countered` UNDEFINED (no
   auto-counter, no check — the reaction does not fire), rollD20 spy NOT called, and
   console.error fired exactly once with the exact prefix + `{ spellLevel }` payload.
   Mutant: restore `|| 0` → every row auto-counters → reddens.
2. **Resolver-level falsifier (end-to-end)** — 'corrupt stamped spell level refuses
   before any write — zero spend, no roll, counterspell_refused row': a garbage stamp
   (`spellLevel: 'Fireball'`) launders to NaN at the test mock's `Number(...)` (the
   same laundering the helper default does in production) → the guard refuses:
   `result.ok === false`, message matches /level is unreadable/, rollD20 NOT called,
   `setRuntimeValue` NOT called, `campaignWrites` empty, no uses key, no latch key,
   exactly one log row — `counterspell_refused` / `Counterspell` / characterName
   cultist / description matching /level_corrupt/ — and console.error fired once.
   Mutant: remove the branch → the resolver proceeds to auto-counter, spends, stamps
   → reddens.

**Controls — byte-identical, all pass:** #1207's boundary pins (level-3 auto with
roll-spy never called; level-4 hit 14≥14 / miss 13<14; resolver-level level-0/3 auto +
level-4 check outcomes) untouched and green; #1203's s121 lane pins (15 tests, the
mod-face refusal + derivation falsifiers) green; usage.test.js (buildCounterspellMessage
At-Will tail) green; ma0300/ma0305/ma0314/ma1120 lane suites green (all exercise
`spellLevel: 0` healthy faces).

## 5. RAW vitest numbers

```
npx vitest run src/components/encounter/MonsterCardHelpers.gated-reaction.test.js
 Test Files  1 passed (1)
      Tests  64 passed (64)
   Duration  873ms
   [55 pre-existing (#1207 census) + 9 new: 8 corrupt-level rows + 1 resolver falsifier]

npx vitest run <usage> <s121-spellcasting-mod> <ma0300-arcanaloth> \
               <ma0305-arch-hag> <ma0314-archmage> <ma1120-mage>
 Test Files  6 passed (6)
      Tests  34 passed (34)
   Duration  1.10s

npx eslint src/components/encounter/MonsterCardHelpers.js \
           src/components/encounter/MonsterCardHelpers.gated-reaction.test.js --max-warnings 0
  → LINT_CLEAN (0 errors, 0 warnings)
```

Combined with the primary file: 98 tests green across the 7-file Counterspell-lane
scope (#1207's 89 + this pass's 9). Scoped only, per discipline — no full suite. No
timers added (no-timers guard untouched). No data file edited. No campaign data
touched (code-only lane; test-campaign not needed).

## 6. Follow-ons (report — not touched)

1. **[INFORMATIONAL — out of fence, modal lane]** The production modal resolver
   `resolveGatedSpellLevel` (MonsterCardModal.jsx:1963-1970) carries its OWN
   B5-13 tails on the same level face: `Number(lastAttack.spellLevel) || 0` (:1965),
   `Number(lastAttack.overchannelSpellLevel) || 0` (:1966), and `spell?.level || 0`
   (:1969) — a garbage stamp launders to 0 = cantrip AT THE MODAL, before the helper
   guard ever sees it (the helper guard then receives a healthy-looking 0 and cannot
   distinguish it from an authored cantrip). Post-#1209 the helper lane refuses every
   corrupt face that REACHES it, but the modal's tails can still mint a fabricated 0
   upstream. Candidate for the no-fallback charter's Class A intake in the modal lane
   (fence: MonsterCardModal.jsx — not touched here).
2. **[CLOSED by this record]** #1207 §6 item 1 — the `Number(spellLevel) || 0`
   laundering tail — FIXED here (S184). The reason token `level_corrupt` + the
   resolver-internal refusal transport are the lane's landed idiom for it.
3. **[NOT a follow-on — adjudicated]** The `Number(abilityMod) || 0` tail in the same
   function (:1736 region): #1203's record adjudicated the mod face at the modal level
   (`monsterSpellcastingMod` returns null-or-finite; the press guard refuses null
   BEFORE the resolver), so the resolver only ever receives a finite number and the
   tail is identity there (0→0). Unreachable laundering — left as-is per #1203's
   adjudication; no new work proposed.

## Files touched (fence audit)

- `src/components/encounter/MonsterCardHelpers.js` — the guard in
  `resolveCounterspellCheck` + the resolver's pre-write refusal branch (Counterspell
  region only; the file's other uncommitted hunks — #1195 Animal Spirit, #1184
  Parry/Shield/Split/EA/Portent guards, etc. — are other passes' work, untouched).
- `src/components/encounter/MonsterCardHelpers.gated-reaction.test.js` — 2 new pin
  blocks (8-row pure falsifier + 1 resolver falsifier); no existing pin modified or
  deleted.
- No other file edited. In-flight lanes (#1206 Stone Skin data/handler, #1208
  imprisonment/automationInfoBuilder) untouched. Git read-only throughout.
