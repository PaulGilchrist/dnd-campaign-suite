# Sheet healing spells never heal board monsters — slot paid, cast row logged, heal silently skipped (console-only)

## Summary
Casting a `heal_at_slot_level` spell (e.g. Cure Wounds) from a character sheet at an Encounter-Builder-joined monster commits the cast — the spell slot is paid and the canonical `type:'spell'` row is written — but the heal is silently skipped with a console-only `console.error`. The player sees zero in-game feedback (no popup, no log row, no HP movement). Root: the picker-targeted heal lane builds a NAME-ONLY target and the HP-bounds resolver only reads runtime `hitPoints` buckets and the PC roster snapshot, neither of which monsters ever populate — even though the resolver's own docblock states "monster law is its own row maxHp".

## Steps to reproduce
1. In `test-campaign` (localhost, GM), join a **Wolf** via Encounter Builder (search `Wolf`, `input.monster-checkbox[aria-label="Select Wolf"]`, `Join Encounter`).
2. Make **FixtureLandDruid** the active character (2024 Druid lv20; natively knows Cure Wounds — zero rig).
3. On the sheet's Spells band, thin the wolf first so a heal has headroom: whole-array `POST /api/campaigns/test-campaign/combatSummary` with the cloned board and Wolf `currentHp:5` (this is the canonical monster-HP store — the same write the GM card and prior runs' kill/heal rigs use).
4. Click the `Cure Wounds` row (`.clickable`) → detail popup → `Cast Spell` → radio picker (`input[aria-label="Select Wolf"]`) → tick Wolf → `Cast Cure Wounds`.
5. Observe: Wolf stays at 5/11 HP; no result popup mounts (picker just closes); no `hp_change` log row; `spell_slots_level_1` is paid (2→1); exactly one `type:'spell'` row is written. Browser console shows:
   `[spellCast] Skipping heal of Wolf: unresolved target maxHp (runtime 'hitPoints'=null, own snapshot absent). No clamp, no write, no log, no latch.`
6. CONTROL (same tab, same cast): stamp the wolf a runtime snapshot the lane CAN read — `POST /api/campaigns/test-campaign/Wolf {"value":{"hitPoints":11,"currentHitPoints":5}}` — then repeat step 4. This time the cast is fully honest: popup `6 healing applied to Wolf` (`2d8 + 3: 7, 1`, clamped to headroom), `hp_change` row `{delta:6, currentHp:11, maxHp:11, note:'Cure Wounds'}`, cs row 5→11, slot paid 1→0.

Witnessed live 2026-12-04 (explore run AN, HEAD f51f603ea): step 4-5 refused face 1/1, control honest face 1/1; Wolf cs row carried the real `maxHp:11` throughout both legs.

## Expected behavior
Per the law comment in `resolveTargetHpBounds` (`execution/index.js:503`): "monster law is its own row maxHp" — a monster target's own combatSummary row (`maxHp:11, currentHp:5` was live on the board the whole time) is its snapshot, so the heal should clamp and land against it (control-face behavior). At minimum the cast must not pay a slot + write a cast row for an effect that did nothing, and the loud-skip must surface in-game (a refusal popup / automation row), not just the console.

## Actual behavior
- Heal: zero writes, zero log, zero popup (verified: `.sp-overlay`/`.popup-modal` census null after commit; `GET /log` delta = the `spell` row only).
- Slot 1 2→1 paid; canonical `spell` row logged — the chronicle says a Cure Wounds landed when nothing healed (ledger honesty risk).
- The only disclosure is the console.error line above — invisible to players.
- Console error text (exact): `[spellCast] Skipping heal of Wolf: unresolved target maxHp (runtime 'hitPoints'=null, own snapshot absent). No clamp, no write, no log, no latch.`

## Likely location
Confident (code read matches the live byte-for-byte):
- `src/services/rules/spells/spellCastService/execution/index.js:614` — `runGenericHealPath` builds `const explicitTarget = metaCtx?.targetName ? { name: metaCtx.targetName } : null;` — the combatSummary row (which HAS `maxHp`/`currentHp`) is never attached.
- `src/services/rules/spells/spellCastService/execution/index.js:507-525` — `resolveTargetHpBounds` resolves maxHp ONLY from (1) `getRuntimeValue(target.name,'hitPoints')` (PC runtime bucket; never stamped for monsters — monster HP truth is the cs row), then (2) `characters` PC-roster snapshot (monsters aren't in it) — the claimed monster branch ("monster law is its own row maxHp", comment :503) has no implementation.
- The unit pin `index.genericHealFortified.test.js` (fix#126 loud-skip) pins the rosterless-skip MECHANICS with `characters:[]` deliberately removing the snapshot — it never pins a monster WITH a resolvable cs row, so the gap hides under a green suite.
Blast radius: every `heal_at_slot_level` spell cast through a targetName picker at a `type:'npc'` board row (Cure Wounds, Healing Word, Mass Cure Wounds, …) plus summoned/merged creatures — none of them get `hitPoints` runtime buckets by any production lane. Sibling heal chokepoints (`applyHealingToTarget` feature-modal lane) DO clamp at the cs target max, so the write side is already correct.

## Suggested fix
First check: in `runGenericHealPath`, when `metaCtx.targetName` matches a combatSummary creature row (fetch via the already-used `getCombatContext(campaignName)`), pass the row (or at least `{name, maxHp, currentHp}`) into the bounds chain. Then in `resolveTargetHpBounds`, add the third precedence the comment already promises: for a non-player target, fall back to `target.maxHp` (the own cs row) BEFORE the loud-skip — the fix#126 anti-pattern was substituting the CASTER's ceiling; reading the TARGET's own board row is exactly the target-owned law. Keep the loud-skip as the final resort, but additionally give it an in-game face (refusal popup + `<slug>_refused` automation row, the `gateMageArmor`/AF-refusal idiom) so a paid-but-dead cast can never be silent again — or refuse the cast BEFORE payment when bounds are unresolvable. Extend `index.genericHealFortified.test.js` with a monster-with-cs-row positive pin (currently missing).

## Severity
Broken feature — healing is a core combat lane and it is 100% inert against every board monster (EB-joined, quick-spawned, or summoned), while the economy (slot) and the chronicle (spell row) still commit. Data integrity risk secondary: the log records casts that produced no effect.
