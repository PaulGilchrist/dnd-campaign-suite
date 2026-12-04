# bug-5e-forcecage-stamps-2024-concentration-envelope

## Summary

A Forcecage cast by a character whose `rules` field is `'5e'` persists the **2024 concentration envelope** — the targetEffects row carries `duration:'concentration', concentration:true` and the caster’s combatSummary row gets a real `concentration` bookkeeping object — even though the 5e disk row (`public/data/spells.json` Forcecage: `'1 hour'`, `concentration:false`, SRD non-concentrated) and the shipped #1365 branch law in `forcecageService.js` mandate that **5e casts write ZERO concentration**. The clock lane is honest (r600/`until:'rest'` both times); only the concentration branch selects wrong.

## Steps to reproduce

Start from a fresh dev pair and a fresh browser (both cold — the face reproduced 2/2 under cold conditions).

1. In `test-campaign`, prepare the sanctioned rules-flip rig (fixture owned by QA): edit `public/campaigns/test-campaign/AberrantSorcerer.json` COLD: `rules:"5e"`, `race:{"name":"Human","subrace":{"name":""}}` (the 5e `races.json` has no Orc row and the 5e reader hard-throws `Missing array: race.traits` — see Notes), `class.subclass:{"name":"Draconic"}` (the 2024 `Aberrant Sorcery` name 5e-throw-bounces `Missing object: class.subclass` — see Notes), `spells[]` += `"Forcecage"`, `inventory.backpack` += `{"name":"Ruby Dust (1,500 gp)","quantity":1}`, `inventory.magicItems:[]`. Restart the pair (server caches char files), activate `battle-arena` (`PUT /api/campaigns/test-campaign/maps/battle-arena/activate`).
2. Open the app, enter `test-campaign`, select **AberrantSorcerer**. The sheet mounts as `Human, Sorcerer (draconic), Level 20` — 5e render (the Forcecage detail popup honestly shows `Level: 7`, `Range: 100 feet`, `Duration: 1 hour` — no concentration word; helper copy carries `(2024: Concentration, up to 1 hour)`).
3. Cast **Forcecage** → area helper (`[data-testid=area-center-select]`) → center the cube on **FeyRanger** → `Cast Forcecage (1)`.
4. GET `/api/campaigns/test-campaign/change-data`.
5. Repeat the cast centering on **EvasiveFighter** (second cage) and re-GET.

## Expected behavior

Per `forcecageService.js` #1365 (branch `playerStats?.rules === '2024'`, disk canon `public/data/spells.json:4352-4354`) and `forcecageHandler.js` FACET 3 (“5e casts write ZERO concentration — no addConcentration, te concentration absent”):

- te row: `{target, effect:'forcecage', source, dc, saveAbility:'CHA', duration:'1 hour'}` with **no** `concentration` field.
- The caster’s combatSummary row `concentration` stays null (no `addConcentration`).

## Actual behavior

Both cages land the 2024 shape:

```json
{"target":"FeyRanger","effect":"forcecage","source":"AberrantSorcerer","dc":14,"saveAbility":"CHA","duration":"concentration","concentration":true}
{"target":"EvasiveFighter","effect":"forcecage","source":"AberrantSorcerer","dc":14,"saveAbility":"CHA","duration":"concentration","concentration":true}
```

and the caster’s board row gained real concentration bookkeeping:

```json
AS combatSummary row concentration: {"id":"e61aa725-…","spell":"Forcecage","dc":14,"target":null}
```

Everything else about the commit is honest: `material_consumed` + exactly ONE `spell` + ONE `condition` row per cage, slot7 paid 2→1→0, twin `{remove_target_effect, forcecage}` r600/`until:'rest'` clocks. Control: the 5e sheet’s own detail popup + helper render the 5e row correctly (`Duration: 1 hour`), and the served bytes (`GET …/AberrantSorcerer.json`) say `rules:"5e"` — so the execution lane’s `playerStats.rules` is what disagrees with everything around it.

## Reachability caveat (READ FIRST)

No lv13+ native-5e caster exists in the roster, so the repro rides a 2024-built fixture flipped to `rules:"5e"` (sanctioned rig class). The flip itself does NOT mount-break a 5e sheet unless the race/subclass names are absent from the 5e data (Orc/Aberrant-Sorcery DO hard-break it — app-refusal is by-design-strict but see Notes). If the fix run can repro on a native 5e caster (or by reading the lane), escalate; if the defect proves flip-specific (some stale `rules` resolution inside the client cast lane), the finding still stands as the shipped-lane contradiction it is: the app displays, serves, and persists 5e while executing 2024 semantics for the same cast.

## Likely location

- `src/services/rules/features/forcecageService.js:19` — `const is2024Host = playerStats?.rules === '2024'` evaluated TRUE despite disk+served+sheet all saying 5e. The producer of `playerStats` for this lane is `spellCastService/execution/triggerSpells.js` → whatever rules resolution its caller passes; suspect the cast-row/metaCtx or a module-level stats cache keyed by name that survived the sheet’s 5e re-render, or the runtime char-mirror bucket feeding `rules` (note: AS change-data bucket has NO `rules` key — a mirror merge could silently default/rehydrate differently than disk).
- GUESS-level, not confident. The unit pins (`forcecageService.test.js` #1365 branch-per-ruleset incl. rules-absent→5e) do not cover the live client lane — start by instrumenting what `playerStats.rules` actually is inside `triggerForcecage` during a live 5e cast.

## Suggested fix

First investigation step: add a temporary log/console in `forcecageService.js` and live-cast under the repro rig to capture `playerStats.rules` at commit. If rules is `'2024'` there, trace its producer (`triggerSpells.js` caller chain; compare against `rulesFactory.js:27` `playerSummary.rules || '5e'`). If rules is `'5e'` yet the 2024 branch still stamps, the envelope producer is a DIFFERENT lane (e.g. the area-helper modal commit path bypassing `triggerForcecage` and re-stamping from its own queued action built pre-flip) — grep the `.sp-overlay` Forcecage commit dispatch for its action-construction site. The fix should make the te+concentration branch read the same authoritative rules the sheet render + popup already read correctly.

## Notes (rig hazards discovered, each a strict-throw chain, all rig-side not filed)

- 5e `races.json` has NO Orc row; a 5e sheet whose char race is Orc dies at `raceTraits.js:11` (`Missing array: race.traits`) because `rules.js:452` REPLACES `playerStats.race` with the data lookup — disk `race.traits` cannot rescue it.
- 2024-only subclass names (`Aberrant Sorcery`) 5e-throw-bounce at `rules-proficiencies.js` (`Missing object: class.subclass`).
- After one commit, the app’s own character-mirror write re-persisted `inventory.magicItems:null` over a patched `[]`, so every SUBSEQUENT 5e remount throws `Missing array: inventory.magicItems` (`rules-magicItems.js:14`) — the app persists a value its own reader refuses. Sheet unmounts after commit (Forcecage result popup never visible; verify commits server-side).

## Severity

**Data integrity risk** — the persisted te + board-row concentration objects encode false rules semantics for a 5e cage (a subsequent concentration-cast SHOULD break it per 2024 but MUST NOT per 5e RAW; sweep/break lanes will act on the wrong shape). Not rated broken-feature because the cage itself (trap, clocks, material, rows) lands correctly.
