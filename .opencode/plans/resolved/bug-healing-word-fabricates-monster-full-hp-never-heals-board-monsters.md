# bug-healing-word-fabricates-monster-full-hp-never-heals-board-monsters

Filed by explore run AO, 2026-12-04, HEAD `0225c47c6`. Companion/sibling of the FIXED `bug-heal-spells-never-heal-board-monsters` (`300e39c24`) — that fix converted spellCast's shared `resolveTargetHpBounds`, but **Healing Word does not ride the shared resolver**: it has its own service with the same family of gap, and its face is LOUDER in the ledger (it writes a false `hp_change` row) and SILENT in the console (zero errors).

## Summary

Healing Word cast at a wounded board monster can never heal it: the lane resolves the target's **maxHp from its combatSummary row** but its **currentHp ONLY from the runtime `currentHitPoints` bucket — falling back to `maxHp` when absent** — and a board monster gets no runtime HP bucket from any production lane (the exact `300e39c24` doctrine). The wounded monster is therefore fabricated at full HP, the heal clamps to 0, the spell slot is still paid, and the chronicle writes a FALSE `hp_change` row (`cur:11, delta:0`, "Wolf: no HP change (11/11 HP)") while the board card honestly shows 3/11. The result popup lies to the player: "**Wolf is already at full HP**". Zero console errors — the fabrication passes silently.

## Steps to reproduce

Start from a fresh session in `test-campaign` (localhost), campaign-selected:

1. Encounters view → search `Wolf` → tick `input.monster-checkbox[aria-label="Select Wolf"]` → `Join Encounter` (auto-navigates to Initiative; Wolf joins 11/11, `type:'npc'`, no runtime `Wolf` bucket).
2. Thin the Wolf WITHOUT touching any runtime bucket (so it stays a pure production-shape monster): `POST /api/campaigns/test-campaign/combatSummary` with the cloned `{value:cs}` and `Wolf.currentHp = 3`. Verify `GET /change-data` → `combatSummary.creatures[Wolf].currentHp === 3` and top-level `Wolf` bucket ABSENT.
3. Open FixtureLandDruid's sheet → `.attacks` grid → click the `Healing Word` row → SpellDetailPopup (ladder renders) → Level 1 default → `Cast Spell` → radio picker `.secondary-target-list` → tick `input[aria-label="Select Wolf"]` → `Cast Healing Word`.
4. Observe the result popup + ledger, e.g. `GET /log` and `GET /change-data`.
5. **CONTROL (same session, same board state):** `POST /FixtureLandDruid {value:{spell_slots_level_1:4}}` (scoped PATCH), then cast `Cure Wounds` at the same 3/11 Wolf the same way (radio picker, `Cast Cure Wounds`).
6. Repeat step 3 for a second Healing Word cast to confirm determinism.

## Expected behavior

Monster law is its own combatSummary row (CLA-303, the law `300e39c24` just implemented in the shared resolver): the row carries `currentHp:3, maxHp:11`, so the heal must land (up to `2d4+MOD`, clamped), the `hp_change` row must match the board, and the popup must state the applied amount — exactly what the CONTROL Cure Wounds cast does.

## Actual behavior

- Popup: `Healing Word — 8 2d4 + 3: 3, 2 — Wolf is already at full HP` (raw roll shown, nothing applied). **2/2 reproduced in one session.**
- Ledger: canonical `spell` row (`FixtureLandDruid — Spell: Healing Word`, `targetName: Wolf`) + `hp_change` row **`delta:0, currentHp:11, maxHp:11`, desc `Wolf: no HP change (11/11 HP)`** — the board actually read 3/11 before and after (cs never written). The row is a fabrication, not a no-op truth.
- Slot paid anyway: `spell_slots_level_1` stepped 2→1→0 across the two casts (pay-at-confirm, by design for committed casts — but the cast is dead-on-arrival for ANY board monster, so every such cast is a wasted slot).
- Console: **ZERO errors/warnings** (4 messages total, all info) — no `Skipping heal`-style belt at all (unlike the pre-fix Cure Wounds face which at least logged a `console.error`).
- CONTROL: Cure Wounds at the same 3/11 Wolf healed honestly (`13 2d8 + 3: 8, 2 — 8 healing applied to Wolf`, board → 11/11) — isolating the defect to the Healing Word transport, not the board state, the picker, or the shared resolver.

## Likely location

Confident (code reading matches the witnessed row bytes exactly):

- `src/services/rules/features/healingWordService.js`
  - `resolveTargetHp` (~:54-57): `const maxHp = combatSummary.creatures.find(c => c.name === targetName)?.maxHp || playerStats.hitPoints || 0;` — the board row IS consulted for maxHp (=11 witnessed),
  - `resolveCurrentHp` (:47-51): `getRuntimeValue(targetName, 'currentHitPoints', campaignName)` → absent for monsters → `return ... : maxHp` — the full-HP fabrication (`cur:11` witnessed);
  - `:128-131`: `actualHeal = Math.min(healAmount, maxHp - currentHp)` → 0; `:133` skips the cs write (`actualHeal > 0` false) — board frozen; `:139 logHealingWordEntry` is UNCONDITIONAL → the false `hp_change` row; the returned `healAmount:0` feeds `buildHealingWordPopup` → `DiceRollResult.jsx:566` renders "is already at full HP".
- Lane producer: `useSimpleSpellHandlers.js:246 runHealingWord` (SIMPLE_SPELL_SPECS entry `:393`, UNflagged — never reaches `runGenericHealPath`). The `useComplexSpellHandlers.js:48 handleHealingWordConfirm` twin shares the same service call (shadowed per the §773 ledger note but same hazard).
- The `300e39c24` fix (which added the combatSummary tier-3 + refusal face to spellCast `execution/index.js`) never touched this service; its commit title ("Sheet healing spells never heal board monsters") describes this lane's residual exactly.

## Suggested fix

First check: the row's OWN `currentHp` must be consulted before the `?? maxHp` full-HP arm — mirror the shipped tier law from `execution/index.js` (fix #3 wording: "currentHp falls back to the row's currentHp before the `?? maxHp` full-HP arm"). Minimal change in `resolveTargetHp`/`resolveCurrentHp`: for a non-player target (`creature.type !== 'player'`), `currentHp = getRuntimeValue(...) ?? parse-or-null(row.currentHp)` and when BOTH max and current are unresolvable, adopt the shipped post-payment refusal idiom (`healing_word_refused` row + honest paid popup, `featureSlug`/`refusalLog.js`) instead of fabricating — the same conversion family `0225c47c6` just landed for Aura of Vitality. Better: delegate the bounds resolution to the now-fixed shared `resolveTargetHpBounds` (single source of truth; no-legacy). Pin with a monster-board-row test mirroring the new `index.genericHealMonsterBoardRow.test.js` (410 lines) — and audit the private-twin `resolveCurrentHp` pattern the module's own comment names (`handlePlainDamage.js` ~:396, `automation/handlers/healing/healingHandler.js` ~:170) plus Mass Heal (`runHeal`) for the same fabrication.

## Severity

**Data integrity risk** (plus broken feature): a committed cast that cannot ever work for board monsters still pays the slot AND writes a chronicle row asserting the target is at `11/11 HP` when the board says `3/11` — the log is campaign truth for players and the AI recap lane. It is strictly worse in ledger-honesty than the already-fixed Cure Wounds face (which at least wrote NO row and logged a console error).

## Resolution

FIXED 2026-12-04 (fix run, HEAD `0225c47c6` era). The "Likely location" diagnosis was CONFIRMED exact: `healingWordService.js` kept its own HP-bounds resolver outside the `300e39c24` shared fix — `maxHp` came from the combatSummary row, but current HP came ONLY from the runtime `currentHitPoints` bucket with a `: maxHp` full-HP fallback, and no production lane stamps a runtime HP bucket for board monsters (CLA-303: the monster's own cs row is its HP law). Every Healing Word at a board monster therefore fabricated it at full HP, clamped the heal to 0, kept the slot paid, and wrote the false `hp_change` row.

### What changed

- `src/services/rules/features/healingWordService.js` — `resolveCurrentHp` + `resolveTargetHp` replaced by a mirror of the shipped tier law (`execution/index.js` `resolveTargetHpBounds`, and the `healService.js:76` sibling): a `parseHp` parse-or-null helper (#1393 family) plus tier order — max: the target's OWN board-row `maxHp` → caster hitPoints → 0; current: the runtime `currentHitPoints` bucket first, then for NON-player rows the board row's own `currentHp` BEFORE the `?? maxHp` full-HP arm. Player rows keep the `maxHp` fallback so a select-baked 1/1 skeleton row is never adopted for a PC (differential preserved with the shared resolver, which fetches the board row only for non-player targets). The unconditional `hp_change` log stays — post-fix the row is HONEST (the full-HP zero-delta face is the owner-accepted boundary face from run AO's Cure-Wounds control). No refusal face added: the picker/attacker-target lanes only ever hand board names, so the unresolvable-max case cannot arise on this lane (the row fallback is the caster's own HP, matching pre-fix semantics for off-board names).
- `src/services/rules/features/healingWordService.test.js` — new `describe('triggerHealingWord — monster board-row law')` block (6 pins): wounded `type:'npc'` row with ABSENT runtime bucket heals from the row (the reported face: 3/11 + 5 = honest `delta:5 cur:8 max:11`); clamp at the row's missing HP (9/11, roll 8 → 2); full-HP row = honest zero row (no fabrication needed); runtime bucket beats a stale row for a monster; player-type rows NEVER adopt the board row (1/1 skeleton trap → zero heal, not 142 phantom HP); blank/non-numeric row `currentHp` falls to the maxHp arm, never a fabricated value. The 'runtime store is canonical' it.each migrated in-place: 'stored empty string means full' (a legacy-shape pin) becomes 'stored blank falls to the board row currentHp' per the new law, with the expected logged HP parameterized.
- Both cast lanes (`useSimpleSpellHandlers.js runHealingWord` + `useComplexSpellHandlers.js handleHealingWordConfirm`) and the spellCast execution twin ride the fixed service — one fix covers all three callers. Dual-ruleset: the service is shared between 5e/2024 disk rows (the test pins both ladder shapes) — no per-ruleset twin needs a separate change.

### Audit of the named private twins / siblings (bug file's "Better:" list)

- `healService.js` (Mass Heal `runHeal`): already row-law-correct (`!isPlayer → creature.currentHp ?? maxHp`) — CLEAN.
- `resolveCurrentHp` in `src/hooks/combat/handlers/handlePlainDamage.js:454` (the bug file's stale path `automation/handlers/damage/`): non-player branch is `target.currentHp` — no fabrication arm — CLEAN.
- `src/services/automation/handlers/healing/healingHandler.js` (stale path in bug file): heals flow through `applyHealingDirectly` (the `modifyHitPoints` choke point that carries the row law) and `resolveLiveTargetHp(row)` — CLEAN.
- Delegation to the shared `resolveTargetHpBounds` was NOT done: it lives inside `execution/index.js`, which already imports this service (import cycle), and the service needs no snapshot tier (its targets are board names only). The in-module mirror keeps the docblock-cited tier law byte-consistent without a new abstraction.

### Verification

- **Live repro (pre-fix, exact face):** EB-joined Wolf (11/11, `type:'npc'`, no runtime bucket) thinned to 3 via scoped cs PATCH (Wolf bucket GET-verified ABSENT) → FixtureLandDruid Healing Word lv1 radio-picker commit → popup `2d4 + 3 … Wolf is already at full HP`, ledger FALSE `hp_change {delta:0, cur:11, max:11}` while board read 3/11, slot1 4→3. 1/1 reproduced.
- **Live re-verify (post-fix, fresh reload):** same board shape (3/11, no bucket) → same picker commit → popup `2d4 + 3: 1, 2 — 6 healing applied to Wolf`, honest `hp_change {delta:6, cur:9, max:11}` MATCHING the board (cs Wolf 3→9), slot paid by design. **Determinism + clamp leg:** re-thinned to 4/11, second cast → `4, 2 → 7 healing applied` (roll 9 clamped at missing 7), board → 11/11, row `{delta:7, cur:11, max:11}`. **Boundary face:** third cast at full 11/11 → honest `is already at full HP` + zero-delta row `cur:11 max:11` matching the board. One canonical `spell` row per commit; ZERO console errors/warnings since fresh nav.
- Closeout: CLOSED-TAB admin clears GET-verified `cd {}` + `log []`, store files ABSENT on disk, `git status --porcelain public/` EMPTY, dev pair killed, :80+:5173 DARK.
- **Tests:** `npx vitest run src/services/rules/features/healingWordService.test.js` 32/32; lane-consumer set (spellCastService.heal, charm-heal, one-cast-row, confirm-payloads, cla086, execution-post-cast, index.genericHealMonsterBoardRow, index.genericHealFortified, healingEdgeCases, noformula-utility) 109/109; full touched folders `src/services/rules/features` 107 files / 1354 tests GREEN and `src/hooks/combat` 261 files / 1949 tests GREEN.
- **Lint:** `npm run lint` zero warnings.
