# bug-hidden-badge-removal-leaks-stealth-advantage-marker

### Summary
The GM badge-× removal door for the 2014 `hidden` state removes the hidden te row but LEAVES the Hide grant's `{name:'Hide', effect:'advantage_on_stealth'}` marker buff in the character bucket. Because the marker's effect key is read by `CharSheet.conditionEffects` as the Blessing-of-the-Trickster stealth-advantage boolean, the character keeps Advantage on Dexterity (Stealth) checks after the GM manually ended the hidden state — a designed grant benefit (the 2024 Hide popup promises "advantage on Dexterity (Stealth) checks" as part of the grant) outliving the state it belongs to, with no badge anywhere for the GM to remove it manually.

### Steps to reproduce
1. In test-campaign, spawn a monster so the board has a hostile observer (QMS → 1× Goblin, Passive Perception 9).
2. Open FixtureFighter5e's sheet (5e Fighter — the 2014 Hide lane) and click the `Hide` base action. On a successful Stealth check (rig: `globalThis.__forceNextD20(20)`; live roll d20 20 +2 = 22): popup "Hide successful! … hidden from Goblin (PP 9) …", wire state gains BOTH the `hidden` te row (`targetEffects: [{target:'FixtureFighter5e', effect:'hidden', observers:['Goblin'], duration:null}]`) AND the marker buff (`FixtureFighter5e.activeBuffs: [{name:'Hide', effect:'advantage_on_stealth'}]`). The card renders a "Hidden" badge (fa-user-ninja, effect-buff).
3. On the Initiative board, click the Hidden badge's × ("Remove effect" title) — the GM manual-removal door.
4. Census: `targetEffects` is now null (te row removed — correct), but `FixtureFighter5e.activeBuffs` STILL holds `[{name:'Hide', effect:'advantage_on_stealth'}]` (marker LEAKED). A `condition | removed | Hidden` log row is written for the te removal.
5. Player-visible consequence: roll any Stealth ability check on the sheet (click the `Stealth (+2)` skill). The roll popup shows TWO d20s and the chip "Adv (conditions)" — live-proven `rolls: [9, 1] → 9` with the advantage label, versus the control leg below.
6. CONTROL (causation): strip the leaked marker via `PATCH /api/campaigns/test-campaign/FixtureFighter5e {value:{activeBuffs:[]}}`, reload, roll Stealth again → single d20 (`d20 6 → 6`), NO "Adv (conditions)" chip. The leaked marker is the sole cause of the stale advantage.

### Expected behavior
The GM manual-removal door ends the Hide grant completely: removing the Hidden state should also strip the grant's marker buff (name+effect identity `{name:'Hide', effect:'advantage_on_stealth'}` — leaving any DIFFERENT advantage_on_stealth row such as Blessing of the Trickster untouched), exactly as the event-driven reveal seams already do. `hiddenRevealService.removeHiddenState` removes BOTH legs together (te rows + marker + Hide-granted Invisible condition) on attack/cast/damage — the manual door should not be weaker than the automatic ones.

### Actual behavior
Badge × removes only the te row; the marker persists in `activeBuffs` indefinitely (it carries no clock and renders NO badge on the sheet or card — the GM has no manual door to strip it). While it persists, `CharSheet.conditionEffects.applyAttackAdvantageBuffs` reads the effect key → `abilityCheckAdvantage = true` + `abilityCheckAdvantageSkill = 'Stealth'` → every Stealth check on the sheet rolls with Advantage ("Adv (conditions)"), and the Hide lane's own roll context (`useCharActionsBaseActions.js:112 stealthAdvantageApplies`) applies it to the next Hide roll too. The marker only self-cleans when the character's next attack/cast/damage fires a reveal seam — which can be never.

### Likely location
CONFIRMED (code-read + live-proven): the te-badge removal lane in `src/components/initiative/ConditionEffectBadges.jsx` (`removeAction: 'target_effect'` → the `removeTargetEffect` filter at ~:45 that keeps only the te-row write via `writeTargetEffectsBucket`) has no coupling to the Hide marker. The reveal-seam side (`src/services/combat/conditions/hiddenRevealService.js` `removeHiddenState`, legs 1+2) shows the intended complete removal. The marker's identity constants are restated per the S311 idiom in `hideCheckService.js` (`withHideStealthMarker`), `buffHandler.js:707-709` (`HIDE_MARKER_NAME/EFFECT`), and `invisibilityShared.js:19` — any fix should key on NAME+EFFECT, never the bare effect key (a Blessing-of-the-Trickster row shares the effect key).

### Family face — 2024 condition-badge door CONFIRMED (same session)
The 2024 Hide grant is the Invisible CONDITION + marker (no te row). Live-proven: AasimarTest hides (force 20 → `activeConditions:["invisible"]` + marker; card shows the "Invisible" badge), then the Invisible badge's × removes the condition (`activeConditions: []` + `condition | removed | Invisible` log row) — but `activeBuffs` STILL holds `[{name:'Hide', effect:'advantage_on_stealth'}]`. SAME LEAK, second removal door: the condition-removal lane (`ConditionEffectBadges` condition-badge removeAction) has no Hide-marker coupling either. Both manual doors (te-badge × and condition-badge ×) leak the grant marker; only the event-driven reveal seams remove it completely.

### Suggested fix
Cover BOTH removal doors: (1) the te-removal lane — when the removed row is `effect === 'hidden'` with `source === 'Hide'`, also strip the `{name:'Hide', effect:'advantage_on_stealth'}` buff row from the creature's `activeBuffs` (same name+effect identity `hiddenRevealService` uses; preserve any other advantage_on_stealth rows such as Blessing of the Trickster); (2) the condition-removal lane — when the removed condition is `invisible` AND the creature carries the Hide marker, strip the marker too (a spell-Granted invisibility carries no Hide marker and must be untouched — the name+effect identity is the gate). Reuse/extend `removeHiddenState` rather than forking the filter logic.

### Severity
Broken feature (minor mechanics) — the GM's manual adjudication does not fully land: a player silently retains a mechanical benefit (Advantage on Stealth checks) that was part of a state the GM just removed. Not data-corruption level (the marker is change-data, sweeps cleanly, and self-heals at the next reveal seam), but it is a state-hygiene defect on a GM-facing door with a proven player-visible effect.

## Resolution

**FIXED 2026-12-30 (fixer lane).**

### What was actually wrong (vs the original diagnosis)
The te-badge half of the diagnosis was CONFIRMED as filed: `ConditionEffectBadges.jsx` `REMOVE_HANDLERS.target_effect` evicted the hidden te row with no Hide-marker coupling. The condition-badge half was MISLOCATED: the 2024 Invisible condition badge × is NOT in `ConditionEffectBadges` — its `REMOVE_HANDLERS.condition` arm (the only `removeAction: 'condition'` consumer) is DEAD CODE (no badge anywhere builds `removeAction: 'condition'` / `removeKey`; grepped repo-wide). The real door is `CreatureCard.jsx` `ConditionBadgeRow` → `onBreakCondition` → `Initiative.jsx:1298` → `handleAutoBreakCondition` (`createAutoBreakConditionHandler.js`), which calls `conditionSaveService.removeCondition` and logs `condition | broken | Invisible` — no marker coupling either. The leak mechanism itself (marker persists in `activeBuffs`, `CharSheet.conditionEffects` reads the bare effect key → stale "Adv (conditions)") was exactly as filed, on both doors.

(Fence path notes: the Hide identity constants live at `src/services/combat/conditions/hideCheckService.js` and `src/services/automation/handlers/buffs/invisibilityShared.js` — the dispatch's `rules/features/` and `combat/conditions/` paths for those two were stale; no edits were needed in either — the fix REUSES their identity contract, it does not restate it.)

### The fix
One shared removal precedent, mirrored by both manual doors (the bug file's "manual door should not be weaker than the automatic ones"):
- `src/services/combat/conditions/hiddenRevealService.js` — leg 2's marker filter extracted verbatim into `stripHideMarkerBuff` (the seams' `removeHiddenState` now calls it — byte-identical behavior, pinned by the existing seam tests); TWO new exports: `removeHideStealthMarker` (positive-marker gated on the `{name:'Hide', effect:'advantage_on_stealth'}` NAME+EFFECT identity — never the bare key, so a Blessing-of-the-Trickster row survives; spell-Granted invisibility carries no marker and is untouched; honest boolean return) and `creatureHasHideGrantHiddenTe` (the grant's OWN hidden te — `effect:'hidden'` + `source:'Hide'` as stamped by `hideCheckService.writeHiddenState`).
- `src/components/initiative/ConditionEffectBadges.jsx` (te-badge × door) — the `target_effect` arm now reads the source gate BEFORE evicting the bucket and strips the marker in the same press when the removed row is the Hide grant's own (`endsHideGrant`). A GM EffectAdder manual hidden te (different source) evicts the row but leaves the grant alone. The audit row (`target-effect-removed | Hidden`) is unchanged — one row per press.
- `src/components/initiative/createAutoBreakConditionHandler.js` (condition-badge × door) — when the broken condition is `invisible`, `removeHideStealthMarker(subjectName, campaignName)` runs after `removeCondition` — subject = the CLA-360 remapped HOLDER (never the synthetic Second Turn row). Non-invisible conditions and marker-less spell invisibility are byte-untouched.

### Files changed / added
- `src/services/combat/conditions/hiddenRevealService.js` (shared removal precedent + 2 exports)
- `src/components/initiative/ConditionEffectBadges.jsx` (te-badge door coupling)
- `src/components/initiative/createAutoBreakConditionHandler.js` (condition-badge door coupling — the real door; see mislocation note above)
- NEW `src/components/initiative/ConditionEffectBadges.hidden-grant-removal.test.jsx` (door 1: grant te + marker evicted in one press, Blessing survives, audit row once; non-Hide-source te leaves the marker)
- NEW `src/components/initiative/createAutoBreakConditionHandler.hide-marker.test.js` (door 2: marker stripped with the condition, Blessing survives; spell invisibility zero writes; non-invisible untouched; ST-row remap holds for the marker)

### Verification
- **Pre-fix live repro (test-campaign, Goblin PP 9 observer):** 2014 — FF5e Hide (force d20 20 → 22) → te `{effect:'hidden',source:'Hide',observers:['Goblin']}` + marker; × on the Hidden badge → `targetEffects:null` BUT `activeBuffs:[{name:'Hide',effect:'advantage_on_stealth'}]` LEAKED; Stealth roll popup "d20 5, 14 → 14 +2 → 16 Advantage" + "Adv (conditions)" chip (player-visible). 2024 — AasimarTest Hide → `activeConditions:["invisible"]` + marker; × on the Invisible badge → condition gone, marker LEAKED.
- **Post-fix live re-verify (same steps, fresh page load):** door 1 — × → `targetEffects:null` AND `activeBuffs:[]`; Stealth roll single d20 ("d20 12 +2 → 14"), NO "Adv (conditions)" chip (the bug file's control leg, now the default face). Door 2 — × → `activeConditions:[]` AND `activeBuffs:[]`. Both doors' existing log rows unchanged (`target-effect-removed | Hidden` / `broken | Invisible`).
- **Adjacent flow (shared code touched):** the automatic attack-roll reveal seam still removes BOTH legs completely — FF5e hidden + armed-target Longsword commit → `condition | removed | Hidden | "Hidden ends (made an attack roll)"` + `targetEffects:null` + `activeBuffs:[]` (attack cancelled pre-damage; Goblin untouched 7/7).
- **Tests:** 2 new files 6/6 pass; `src/services/combat/conditions/` 26 files / 775 tests pass (all seam pins against the extracted strip); `src/components/initiative/` 162 files / 1026 tests pass. `npm run lint` exit 0, zero warnings.

### Observation left for the orchestrator (not fixed here — out of scope)
`ConditionEffectBadges.jsx` `REMOVE_HANDLERS.condition` (`removeConditionByKey` via `badge.removeKey`) is dead code — no producer builds `removeAction: 'condition'`. Class E candidate (verify-trace at the 100%-sure bar → delete + honest pin handling) if a future dispatch wants it.
