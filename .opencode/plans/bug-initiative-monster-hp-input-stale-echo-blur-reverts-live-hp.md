# Mounted Initiative card: monster HP input never re-syncs to echoed combatSummary writes — a bare focus+blur commits the stale value back

## Summary

On a mounted Initiative tab, a combatSummary write arriving from OUTSIDE that tab (another client, or any external writer) IS adopted — the HP bar width, damage floater, hit-flash, and `creature-defeated` styling all update live — but the monster card's uncontrolled `current HP` input keeps the pre-write value (the card element is keyed `${name}-${runtimeStateTick}` and the combatSummary adoption lane never bumps the tick). The stale input is not just a display lie: `handleCreatureHpChange` computes its delta from React state, so **clicking into the stale input and tabbing out with ZERO typing commits the stale number over the live server truth** and mints a bogus `hp_change` "GM HP override" audit row.

## Steps to reproduce

Starting state: test-campaign, fresh boot, GM tab on `http://localhost:5173`, campaign selected, Initiative view mounted with at least one monster (e.g. `+ Monster` → QMS → `Select Ogre` → `Spawn 1× Ogre`).

1. From outside the tab (curl, or a second tab), patch the monster's HP:
   `curl -X PATCH http://localhost/api/campaigns/test-campaign/combatSummary -H 'Content-Type: application/json' -d '{"value":{"creatures":[{"name":"Ogre","currentHp":35}]}}'`
2. WITHOUT reloading, read the Ogre card: `document.querySelector('input[aria-label="Ogre current HP"]').value` → shows the OLD value (e.g. `20`/`68` era value), while the `.hp-bar-fill` width already shows the NEW percentage (live witness: bar `width: 29.41%` = 20/68 after a 50→20 patch, input still `50`; `creature-defeated` class lands live on the Goblin row).
3. Click into the stale HP input and press `Tab` (no typing, no editing).
4. `GET /api/campaigns/test-campaign/combatSummary` → Ogre `currentHp` has REVERTED to the stale displayed value (live witness: server 35 → input displayed 20 → focus+blur → server back to 20).
5. `GET /api/campaigns/test-campaign/log` → a fabricated row: `hp_change | Ogre takes 15 damage from GM HP override (20/68 HP) — Bloodied` (a negative delta also runs the Hypnotic Pattern break lane via `delta < 0`).

Control legs (all honest, which localizes the fault): the same echoed write DOES live-update the HP bar, floater, and defeated styling; a PLAYER row self-heals because the victim-bucket echo falls into the generic character branch that calls `setRuntimeStateTick(t => t + 1)` — the tick-keyed remount re-syncs EVERY uncontrolled input on the board (witnessed: Ogre input snapped 20-correct the instant an unrelated `PATCH /:c/AasimarTest {gold}` echo bumped the tick); reload/re-entry shows server truth.

## Expected behavior

An adopted combatSummary echo makes the monster HP (and max HP) inputs display the new value immediately — the card never shows a number the board itself has moved past, and a no-op focus+blur never writes.

## Actual behavior

The echoed board updates state (bar/floater/class) but the uncontrolled `defaultValue` inputs keep the stale DOM value until some unrelated character-bucket echo bumps `runtimeStateTick` and remounts the cards. During that window the card visibly contradicts itself (bar 29% vs input `50/68`), and a stray click+blur commits the stale value as a manual GM override (delta computed from state truth, `delta !== 0`, so the write and audit row fire).

## Likely location

Confident from observation + code read:

- `src/components/initiative/Initiative.jsx:1203` — card `key={`${creature.name}-${runtimeStateTick}`}`; the cs adoption path never bumps the tick.
- `src/components/initiative/CreatureHp.jsx` — `CurrentHpInput`/`MaxHpInput` are uncontrolled (`defaultValue`), keyed only by the `hpPending` settle flag, so prop changes never re-sync a mounted input.
- `src/components/initiative/sseHandlers.js` `handleCombatSummaryChange` — adopts the board (sort, cache, `setCombatSummaryG`) without a tick bump; the generic character-key branch right below it DOES tick.
- `src/components/initiative/createCreatureHandlers.js:255` `handleCreatureHpChange` — `oldHp` comes from React state, `newValue` from the DOM; no guard that the DOM value ever equaled the pre-blur prop (no dirty check).

## Suggested fix

Start at the adoption seam: either bump `setRuntimeStateTick` in `handleCombatSummaryChange` (cheap, remounts the board per echo — consistent with existing tick semantics), or make the monster rows value-keyed the way the settle-gate already does (`key={hpPending ? … : …}` could fold in the committed HP, e.g. remount on external value change), or convert `CurrentHpInput` to a controlled input while keeping the local-edit behavior. Belt: in `handleCreatureHpChange`, skip the commit when the blurred DOM value equals the INPUT's own mount-time/default value (i.e. no user edit happened) — but the display fix is the root.

## Severity

Data integrity risk — a live monster's HP can be silently rolled back to a stale number by a no-op interaction, and the rollback mints a fabricated `hp_change` GM-override audit row (and can trip damage-side break lanes like Hypnotic Pattern).
