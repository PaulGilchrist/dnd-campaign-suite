# Bug: healing spells (Aura of Vitality, Healing Word) heal dead creatures back to full — dead targets are never gated (monster resurrection bypass)

## Summary
Sheet healing pickers list dead board creatures as fully selectable targets and committing heals them back to life — live-proved on TWO lanes 2026-12-06: Aura of Vitality on a defeated Goblin (`Goblin heals 7 HP (7/7 HP)`, cs currentHp 0→7, free-cast path costing zero slots) and Healing Word on a defeated Ogre (`Ogre heals 8 HP (8/68 HP)`, cs currentHp 0→8). No refusal, no GM confirm, no caveat row, no dead cue in either picker. The app's death law otherwise makes DEAD terminal (death saves, `isDead`, GM-only `Clear death state`, dedicated resurrection lanes like Revivify) — ordinary heals bypassing it is a rules-economy hole, and the fix belongs at the shared healing seam, not one handler.

## Steps to reproduce
1. In `test-campaign`, mount Initiative and spawn two weak monsters (`+ Monster` → Goblin → `Spawn 1× Goblin`; repeat for Ogre), then kill them: scoped `PATCH /api/campaigns/test-campaign/combatSummary {"value":{"creatures":[{"name":"Goblin","currentHp":0},{"name":"Ogre","currentHp":0}]}}`.
2. **AoV leg:** On a sheet with Aura of Vitality active (aura/concentration running — QA rode it via a temp spell grant to ElderPaladin; the lane ships for any caster who knows the spell): click `Aura of Vitality` → `Cast Spell` (free recast path, or paid activation) → in the target picker pick the DEAD radio (`Select Goblin, 0 of 7 HP`) → `Cast Aura of Vitality`.
3. **Healing Word leg (family witness):** On a sheet with Healing Word (QA used FixtureLandDruid, 2024): click `Healing Word` → `Cast Spell` → picker row `Select Ogre` → `Cast Healing Word`.
4. Read `GET /api/campaigns/test-campaign/combatSummary` and the log.

## Expected behavior
A dead creature is not a valid target for healing: the row should render a dead cue (`Down`/`Dead`) and be disabled, or the commit should refuse with a named refusal row (the lane's own `aura_of_vitality_refused` idiom / the HoH full-HP refusal face are in-repo precedents). Healing must not resurrect.

## Actual behavior
Witnessed live 2026-12-06 on HEAD `07a3c28e0`: the radio is present and enabled (`disabled: false`, aria carries no dead disclosure), the CTA is enabled, and the commit lands the trio:
- `hp_change`: `Goblin heals 7 HP (7/7 HP)`
- `ability_use`: `ElderPaladin casts Aura of Vitality on Goblin. Target heals 7 HP (rolled 2d6: 7)...`
- cs row `Goblin.currentHp: 0 → 7` — the monster is back in the fight for free.

Console: zero errors. Picker vacancy cues only cover the full-HP face (`At full HP` on 100% rows in the AoV picker); 0% rows get no cue (the pre-existing `Select EvasiveFighter, 60 of 1 HP (6000%)` comment in SecondaryTargetModal.jsx:23 shows this picker has absorbed HP-boundary weirdness before, never a dead gate). The Healing Word picker rides the same shell WITHOUT `liveHp` — plain `Select <Name>` radios, dead rows included — and committed `hp_change` `Ogre heals 8 HP (8/68 HP)` with cs row `Ogre.currentHp: 0 → 8`, proving the hole is the shared healing/apply lane, not an AoV handler quirk.

Corroborating code census (not second live witness): for PLAYER targets there is no resurrection either way but a worse half-state — `applyHealing.js:38-46` clears `isDead: 0` ONLY for the Spare-the-Dying batch and every other player heal keeps the bucket as-is, so a healed dead PC would gain currentHitPoints while staying flagged `isDead`.

## Likely location
Confident about the seams, guessed about the right boundary:
- Shared healing executor `applyHealingToTarget` (`src/services/rules/combat/applyHealing.js`) — no dead check before crediting HP; both witnessed lanes converge here (`auraOfVitalityHandler.js:173`, Healing Word rider path), which matches the two-lane live face.
- `src/components/char-sheet/char-spells/TargetSpellPopups.jsx:138-151` — the AoV picker builds candidates from `pendingAuraOfVitality.creatureTargets` (the handler's raw cs-name list, `auraOfVitalityHandler.js:24`) re-anchored by `liveTargetHp.js` `reanchorTargetsToLiveBoard` — no dead filter/cue; the Healing Word picker builds its list similarly without HP data at all.
- `src/services/automation/handlers/buffs/auraOfVitalityHandler.js:97-221` — `applyAuraOfVitality` computes `healAmount = min(2d6, maxHp - 0)` = full restore for a corpse row.
The gate belongs at the shared healing seam (server-of-truth leg, covers delegated/other clients and every spell lane at once) AND as a picker cue (inform-only face, per the 2026-12-04 vacancy-cue improve law "the cue informs only; the post-commit disclosure remains the enforcement").

## Suggested fix
Gate at the shared healing seam: refuse to apply healing to a dead target — monster rows: `currentHp <= 0` (defeat predicate per `autoRewardService.isDefeatedNpc` / CreatureCard:619 law); player rows: bucket `isDead` truth — with a named per-lane refusal (the lane's `*_refused` automation-row idiom, e.g. reason `target_down`, zero heals, honest spend clause) rather than a silent no-op, and check the callers that must be exempt (Spare-the-Dying is the sanctioned down-state recovery — `applyHealing.js:38-46` already special-cases its `isDead: 0` batch; Revivify-class lanes restore via their own services). Add a dead cue + disabled radio in the picker lanes (SecondaryTargetModal already renders cue text in aria labels). Pin the gate + exemptions with unit tests and re-verify live on both witnessed lanes.

## Severity
Broken feature / rules-economy integrity: free, ungated resurrection of dead monsters (and a dead-PC half-state) through a 3rd-level concentration heal — bypasses death saves, TPK handling, and the dedicated resurrection lanes.
