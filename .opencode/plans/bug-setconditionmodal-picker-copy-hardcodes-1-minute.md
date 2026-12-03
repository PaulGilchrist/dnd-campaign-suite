# Bug: SetConditionModal picker hardcodes "for 1 minute" — Necrotic Shroud actually lands a 2-round (until end of next turn) condition

## Summary

The Necrotic Shroud target picker tells the player "Each must make a CHA saving throw (DC 17) or become Frightened **for 1 minute**", but the feature's own authored duration is "until the end of your next turn" — the registered expiry clock is `expiryRounds: 2` with no sweep marker. The 1-minute clause is hardcoded JSX, not derived from the payload, so any set_condition lane whose duration is not 1 minute gets a dishonest duration in the pre-commit copy (and the app's own `public/data/2024/races.json` says "…or have the Frightened condition until the end of your next turn").

## Steps to reproduce

1. In `test-campaign`, on `AasimarTest`'s sheet (Aasimar race rig per playbook §11), open `Celestial Revelation:` → **Necrotic Shroud** → Transform.
2. Read the picker description: `Select creatures within 10 feet. Each must make a CHA saving throw (DC 17) or become Frightened for 1 minute.` + `Targets selected: 0/14 (max 3)`.
3. Commit on one target (e.g. Disciplined_Monk), force a failed save (`globalThis.__forceNextD20(2)` per playbook — the seam covers save d20s too), Done through the cards.
4. `GET /api/campaigns/test-campaign/AasimarTest` → `pendingExpirations` carries the victim's condition clock: `{target:'Disciplined_Monk', effects:[{type:'frightened', condition:'frightened'}], appliedRound:1, expiryRounds:2}` — 2 rounds (sub-minute, no marker), NOT 10 rounds. The target's `activeConditionMeta.frightened` has no 1-minute claim either.

## Expected behavior

Picker copy must render the payload's real duration: `conditionHandler.js` already threads `durationRounds` (and `expirationUntil`) into the `setCondition` modal payload, and the unit suite pins `until_end_of_next_turn → durationRounds 2` (`conditionHandler-necroticShroud.test.js`). The copy should say "until the end of your next turn" (or an equivalent round-derived phrase), matching `races.json` and the applied clock.

## Actual behavior

`src/components/char-sheet/modals/shared/SetConditionModal.jsx:254`:

```jsx
<p>Select creatures within {rangeFeet} feet. Each must make a <strong>{saveType}</strong> saving throw (DC {saveDc}) or become <strong>{conditionLabel}</strong> for 1 minute.</p>
```

The `for 1 minute` segment is unconditional text. Live-witnessed on the first-ever Necrotic Shroud picker descent (2026-12-03): copy says 1 minute, the registered clock says 2 rounds, the book + races.json say until end of next turn.

## Likely location

Confident: `SetConditionModal.jsx:254` (the component receives `durationRounds` as a prop at `:16` but never uses it in the description; only `saveType/saveDc/conditionLabel/rangeFeet` are interpolated). Sibling AreaEffect modals interpolate authored copy correctly — check whether other consumers of `AreaEffectTargetModalBase` have the same literal (the default `featureName='Abjure Foes'` at `:16` IS a 1-minute feature, so the hardcode probably grew from that single carrier).

## Severity

Minor UX issue — enforcement is honest (the 2-round clock lands correctly); the pre-commit rules copy misstates the duration by 5× on the Shroud lane, which misinforms tactical choice. Per project rules the displayed duration must derive from the authored data, not a literal.

## Suggested fix

Derive the duration segment from `durationRounds` (or better, thread the authored duration WORD from the automation — e.g. a `durationDisplay` prop from `conditionHandler`, which already parses `until_end_of_next_turn`): `durationRounds == null → 'for 1 minute'` only when the payload duration really is 1 minute; `until_end_of_next_turn → 'until the end of your next turn'`. Pin with a unit test asserting the Shroud payload renders the end-of-next-turn phrase.

## Likely secondary note (same ride, do NOT over-charge)

The picker caps targets at 3 (conditionHandler default `maxTargets = chaMod`, `conditionHandler.js:51`) while the Shroud's disk description declares an unbounded emanation ("Creatures other than your allies within 10 feet of you must…", shape `emanation_10_ft`). The CR handler dispatches a hardcoded `set_condition` automation that omits `maxTargets`, inheriting the Abjure-Foes-nerfed cap. Flagging for owner interpretation; the copy bug above is the confirmed one.
