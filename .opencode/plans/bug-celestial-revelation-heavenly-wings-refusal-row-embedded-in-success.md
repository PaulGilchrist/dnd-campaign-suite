# Bug: Celestial Revelation — Heavenly Wings commit logs a false "refused" row and its success popup embeds the refusal text

## Summary

Every successful Celestial Revelation → **Heavenly Wings** commit writes a spurious `automation/heavenly_wings_refused` chronicle row ("AasimarTest attempted Heavenly Wings but it has been used and cannot be used again until a Long Rest.") immediately BEFORE the honest `ability_use` "Heavenly Wings used" row, and the confirmation popup embeds the same false sentence: `Transforming into Heavenly Wings. Heavenly Wings has been used and cannot be used again until a Long Rest.. The transformation lasts for 1 minute or until you end it.` (note the `..` join artifact). The transformation itself lands (buff + clock + uses spent), so the audit trail and the user-facing copy both dishonestly claim a refusal that never happened.

## Steps to reproduce

1. In `test-campaign`, with a clean change-data store (no `_celestialRevelationUses` / `activeBuffs` keys), open `AasimarTest`'s sheet. (If the sheet lacks the `Celestial Revelation:` row, apply the sanctioned cold-disk race rig — `race.name` `Orc`→`Aasimar`, single occurrence ~line 63, playbook §11 — reload + re-select; the row auto-derives, witness = Resistances line re-renders `Necrotic, Radiant`.)
2. Click the `Celestial Revelation:` feature row → chooser (`.sp-overlay .sp-modal`, radios `input[name=celestialRevelationOption]`) opens with Heavenly Wings / Inner Radiance / Necrotic Shroud.
3. Select **Heavenly Wings**, press **Transform**.
4. Observe the result popup (it mounts in the `.sp-overlay` shell, NOT `.popup-modal`): the description reads
   `Transforming into Heavenly Wings. Heavenly Wings has been used and cannot be used again until a Long Rest.. The transformation lasts for 1 minute or until you end it.`
5. `GET /api/campaigns/test-campaign/log?limit=50`: for EACH such commit there are TWO rows, in order:
   - `automation` / `automationType: heavenly_wings_refused` — `AasimarTest attempted Heavenly Wings but it has been used and cannot be used again until a Long Rest.`
   - `ability_use` — `Heavenly Wings used`
6. Reproduced 2/2 (fresh drain between commits via whole-bucket POST omitting the CR keys). Control faces: **Inner Radiance** (run AC, 2026-12-02) commits with exactly ONE `ability_use` row and honest copy — the false row is specific to the Heavenly Wings leg (the only option that dispatches `handleBuff`).

Console: zero app errors/warnings on the lane (the only 404s in my session were harness `deleteRuntimeKey` probe artifacts on nested keys, not app traffic).

## Expected behavior

A successful Heavenly Wings commit shows only its honest description ("Two spectral wings sprout from your back. You gain a Fly Speed equal to your Speed." per `TRANSFORMATION_EFFECTS`) and writes exactly one `ability_use` row — matching the Inner Radiance precedent. No `*_refused` row should ever be written for a commit that succeeded.

## Actual behavior

As above: one false `heavenly_wings_refused` row + one honest `ability_use` row per commit; success popup carries the refusal sentence instead of the RAW feature description; the buffHandler-side activation bookkeeping (the `heavenlyWingsUsed` once-per-LR flag, `applyLongRestFlightActivation` at `buffHandler.js:333-347`) never runs, so the CLA-096 flag exists only in the code path that is gated out.

## Likely location

Confident, code-walked:

- `src/services/automation/handlers/class-sorcerer/celestialRevelationHandler.js` — `confirmCelestialRevelation` line 162 calls `toggleBuff(name, 'Heavenly Wings', …)` FIRST, then line 174 `applyHeavenlyWings` dispatches `handleBuff` with `{name:'Heavenly Wings', automation:{type:'temp_buff', effect:'fly_speed_equals_walk_speed', duration:'1_minute', recharge:'long_rest'}}`.
- `src/services/automation/handlers/buffs/buffHandler.js` — that dispatch matches `isLongRestFlightBuff` (line 34) and has no `EFFECT_DELEGATES` entry, so `checkBuffGates:164` → `buildLongRestRechargePopup` (268-298) evaluates `buffActive===true` (toggleBuff just added it) and `used===false` (flag never stamped): neither `return null` clause (277/278) matches, so it falls through to the refusal popup + the `attempted … but it has been used` row (288-296).
- `celestialRevelationHandler.js:95-97` pushes the refusal payload's description into `popupDescriptions`, and `:192-194` uses `popupDescriptions.join('. ') + '.'` INSTEAD of `effectConfig.description` whenever that array is non-empty — producing the embedded sentence and the `..`.

## Suggested fix

Make ONE owner of the Heavenly Wings buff. Options, in order of cleanliness:

1. Drop `confirmCelestialRevelation`'s own `toggleBuff` on the Heavenly Wings path and let `applyHeavenlyWings`' `handleBuff` activation own the buff (it correctly stamps the used flag, registers its own duration clock, and logs an honest activation row) — verify the CR `addExpiration` 10-round `until:'combat'` clock does not double up with buffHandler's own clock (dedupe to one).
2. Or reorder: dispatch `applyHeavenlyWings` BEFORE `toggleBuff` and only push descriptions into the popup when the sub-result is NOT a refusal (`buffResult.payload.type !== 'automation_info'` refusal discriminator or a structured error shape), so a refusal copy can never be laundered into a success popup.

Also harden `buildLongRestRechargePopup`: the `buffActive && !used` shape is currently the refusal branch; for a long-rest flight buff that is the never-activated-but-already-present state — consider routing it through the retract/toggle-off leg like the `buffActive && used` CLA-096 case, or returning an honest "already active" face, never an "attempted … refused" row.

Fix must add chronicle-honesty pins: one `ability_use` row + zero `*_refused` rows per Heavenly Wings commit; popup copy carries the RAW description.

## Severity

Data integrity risk — every Heavenly Wings commit appends a FALSE refusal row to the append-only campaign log (which also feeds AI-memory/recap consumers), and the success face tells the player the feature is spent when it just activated. No HP/slot corruption, but the audit trail is dishonest on a shipped, roster-reachable path.
