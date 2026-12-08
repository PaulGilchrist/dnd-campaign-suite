# Bug: fresh-boot thin-bucket player silently loses all monster damage

## Summary
A player character whose runtime bucket is the app's documented fresh-boot thin max-only shape (`{hitPoints: <max>}`, no `currentHitPoints`) — which is exactly what the enter seam bakes for the AUTO-MOUNTED sheet character — absorbs any monster hit with ZERO effect: the attack row and `✓ HIT` popup commit, pressing `Done` closes the popup, but no damage row, no `hp_change` row, no HP change in bucket or combatSummary, and no visible refusal. The only signal is one console red (`[applyDamage] currentHitPoints not found for "<name>"`). The auto-mounted first character is the most likely early-round victim at any cold table start.

## Steps to reproduce
1. Cold-boot the dev pair; open `http://localhost:5173`, select **test-campaign** (fresh admin-cleared state).
2. Note the enter bake: `GET /api/campaigns/test-campaign/change-data` shows the auto-mounted `AasimarTest` bucket as `{"hitPoints":143,...}` — NO `currentHitPoints` key (the map's documented select-seam face).
3. Go to Initiative, `+ Monster` → spawn 1× Goblin (board 16 creatures).
4. On the Goblin card set target to `AasimarTest`; click the Goblin avatar → stat-block modal; click a `+4` weapon chip (`__forceNextD20(20)` makes the crit deterministic but any hit works).
5. Popup shows `✓ HIT (24 vs AC 12)`; press `Done`.

### Observed (bug face)
- Popup and card close; **nothing else happens**. Console carries one red:
  `[applyDamage] currentHitPoints not found for "AasimarTest" {...}` (thrown at `applyDamage.js:501`, logged at `:493`).
- `change-data` census: `AasimarTest` bucket unchanged (still no `currentHitPoints`), `combatSummary` row still `currentHp:143`.
- `GET /log` tail: the `roll|attack` row (committed at chip press) is the LAST row — the `roll|damage` + `hp_change` trio never commits (they commit at Done, which threw).

### Control legs (same session, proving the lane itself works)
- `PATCH/POST` giving `AasimarTest` a bucket WITH `currentHitPoints:143` → repeat the exact attack: damage lands (`roll|damage` + `hp_change delta:-14 (129/143 HP)`), bucket 143→129, initiative card and spoken narration honest.
- Same attack against `CelestialWarlock` and `FixtureFighter5e` (full-mirror buckets from the turn-start/first-write census bake `df491af6d`) → lands cleanly.
- Deterministic re-forge: `POST /:c/AasimarTest {value:{hitPoints:143,pendingExpirations:[]}}` (the exact thin shape) → next attack fails identically 2/2.

## Expected behavior
A committed HIT on a board-listed player must either (a) apply damage with a fallback anchor — the combatSummary row carries REAL HP at bake (`currentHp:143`, the real-HP rebake law) and the bucket's `hitPoints` key mirrors max — exactly the row-max fallback family already adopted for the AoV free-recast lane (`bug-aov-free-recast-refuses-thin-bucket-target-picker-promised.md`, fixed by `2feea79d2`), or (b) refuse visibly (named toast/strip: this character's HP has not been initialized this session) while the adjudication stays honest. Silence + lost damage is neither.

## Actual behavior
Zero state, zero rows, zero feedback; the Log permanently shows an attack + hit with no consequence for that exchange (the board lies). The spoken-narration lane is honestly silent because there is genuinely no `hp_change` row — this is an engine/data-integrity bug, not a narration bug.

## Likely location
- Throw site (confident): `src/services/rules/combat/applyDamage.js` `applyPlayerHpDamage` :489–501 — `getRuntimeValue(name,'currentHitPoints')` with NO fallback; unit test `applyDamage.test.js:331` pins the throw itself ("throws when runtime currentHitPoints is missing for a player target, before any log fires") so the fix must either migrate that pin or add the fallback upstream.
- Producer of the hole (best guess): the select/enter seam thin max-only bucket bake for the auto-mounted character (`src/App.jsx` enter-seam / `src/hooks/runtime/useRuntimeState.js` `markCharBucketServerPresence` — since `df491af6d` the presence-mark skips the full-mirror creation census when a bucket already exists, and the thin mount-seed exists). Other PCs self-heal via the turn-start/full-mirror bake; the thin-bucket character has a bucket that "exists" but lacks HP truth.
- Caller that swallows the rejection (guess): the MonsterCardModal damage-commit path (`handleAttack`/staged-popup Done handler in `src/components/initiative/`) — no catch-face observed.

## Suggested fix
First choice: in `applyPlayerHpDamage`, when `currentHitPoints` is null, fall back to the combatSummary row `currentHp` (or bucket `hitPoints` when the row max matches), seed it into the bucket, and continue — mirroring `resolveLiveTargetHp`'s documented row-max fallback and the `2feea79d2` precedent; migrate `applyDamage.test.js:331` accordingly (no dual-branch, cold law). Alternative: make the enter seam bake `currentHitPoints` alongside `hitPoints` for auto-mounted characters so the thin shape never faces combat. Investigation: read the Done-press caller to see where the thrown error goes (should at minimum toast, if the throw stays).

## Severity
Data integrity risk — a fully adjudicated crit in round 1 of every cold session can evaporate without a trace for the most-likely-targeted character; the campaign log permanently records a hit that never happened mechanically.
