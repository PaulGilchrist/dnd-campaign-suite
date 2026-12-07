# bug-aov-free-recast-refuses-thin-bucket-target-picker-promised

## Summary
The Aura of Vitality **free-recast** lane (aura-active, `auraOfVitalityHandler.applyAuraOfVitality`) refuses to heal a PLAYER target whose runtime bucket carries `currentHitPoints` WITHOUT `hitPoints` — even though the picker honestly arms that target with the row-max fallback face (`Select HexWarlock, 20 of 103 HP`) and the combatSummary row exists with `maxHp:103`. The refusal log copy additionally claims “no runtime row or combatSummary row”, which is factually false — the lane’s own console belt prints `creature.maxHp=103`. The PAID activation lane (generic spellCastService execution, which adds a roster-snapshot fallback) heals the same thin-bucket target fine, so the picker-vs-commit contradiction is specific to the free-recast handler.

## Steps to reproduce
1. In `test-campaign`, mount Initiative; ensure a 2024 Paladin with `Aura of Vitality` (fixture `ElderPaladin`, cold `spells:["Aura of Vitality"]` grant).
2. Create a thin-current bucket for a roster PC (the app-documented legitimate shape — `liveTargetHp.js:39-41` “thin {currentHitPoints} buckets must tolerate a missing max”): `POST /api/campaigns/test-campaign/HexWarlock` body `{"value":{"currentHitPoints":20}}` (single key, no `hitPoints`).
3. On the caster’s sheet, cast Aura of Vitality (paid activation) on any wounded target — it succeeds; concentration + te rows active.
4. Cast Aura of Vitality AGAIN (free recast, latch not yet used this round) and pick `HexWarlock` in the `.sp-modal` picker — the radio honestly reads `Select HexWarlock, 20 of 103 HP` and the CTA arms.
5. Press `Cast Aura of Vitality`.

## Expected behavior
The heal commits (clamped to `103-20`) via the documented bucket-current + row-max FALLBACK law the picker itself used, exactly as the paid activation lane does for the same target shape (control leg, witnessed same session: `AberrantSorcerer` thin bucket healed 30→39 through the paid/generic lane).

## Actual behavior
Zero healing; exactly one refusal row instead:
`automation | Aura of Vitality refused: could not resolve HexWarlock's Hit Points maximum (no runtime row or combatSummary row) — aura still active, no additional spell slot expended. No healing.`
Console belt (proves the copy is a lie): `[auraOfVitality] Cannot determine maxHp for HexWarlock (creature.maxHp=103, hitPoints=null)`.
Additionally the just-won once-per-round FREE latch claim is consumed by the refusal (`_auraOfVitalityFree_usedRound` stays stamped for the round), so the party silently loses the round’s free use on a refusal that healed nothing — a second attempt the same round falls to the paid lane.

## Likely location
Confident: `src/services/automation/handlers/buffs/auraOfVitalityHandler.js` `targetHpValues()` (:51-57) — the player branch reads ONLY the runtime bucket (`getRuntimeValue(targetName,'hitPoints')`) with no `?? creature.maxHp` fallback, unlike its display-side twin `resolveLiveTargetHp` (`src/services/automation/handlers/healing/liveTargetHp.js:42-52`, `maxHp: bucketMaxHp ?? creature.maxHp`). The refusal copy in `unresolvedHpRefusal` (:71-96) hardcodes “(no runtime row or combatSummary row)” regardless of which source actually resolved. The claim-before-commit ordering in `spellPreparationService.js` (d3ee765f4 latch work) burns the free use when the handler later refuses.

## Suggested fix
Port the documented mirror law into the handler: player branch `maxHp: getRuntimeValue(targetName,'hitPoints') ?? creature.maxHp` (row fallback only, current stays bucket-first with row fallback per the same law). Make the refusal copy name the actually-missing source (the belt already has both values). Consider releasing/demoting the round latch when the free commit lane refuses before any write (or state in the refusal copy that the free use was consumed) — the latch-burn-on-refusal may merit an owner expectation call. Add a thin-bucket leg to `auraOfVitalityHandler.test.js` mirroring `resolveLiveTargetHp`’s pinned faces.

## Severity
Minor UX issue / honesty defect leaning to broken-feature on a documented data shape: no data corruption (fail-closed, no phantom heal), but the picker promises an arm-able target the commit lane refuses, the refusal row states the opposite of what the belt proves, and the free use is silently burned.
