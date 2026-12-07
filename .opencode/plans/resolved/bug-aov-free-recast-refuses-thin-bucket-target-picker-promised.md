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

## Resolution
**FIXED (2026-12-07).** Diagnosis confirmed against the real code: `targetHpValues()` in `auraOfVitalityHandler.js` resolved a player's `maxHp` from `getRuntimeValue(targetName, 'hitPoints')` with NO combatSummary-row fallback, while the picker's display-side twin `resolveLiveTargetHp` (`liveTargetHp.js`) arms the same row as `bucketMaxHp ?? creature.maxHp`. A thin `{currentHitPoints}` bucket therefore armed honestly in the picker and was refused at commit. The refusal copy in `unresolvedHpRefusal` also hardcoded "(no runtime row or combatSummary row)" regardless of which source was actually missing.

**Repro (live, test-campaign, before the fix):** cold-granted `ElderPaladin.spells=["Aura of Vitality"]` (temp surgery, restored byte-exact after); paid activation on CelestialWarlock succeeded (control leg); advanced to round 2 with the aura active + latch open and did a FREE recast on HexWarlock whose bucket was thinned to `{currentHitPoints:27}` (no `hitPoints`). Picker showed `HexWarlock 27/103 HP (26%)`, CTA armed; commit wrote exactly one row: `automation | Aura of Vitality refused: could not resolve HexWarlock's Hit Points maximum (no runtime row or combatSummary row) — aura still active, no additional spell slot expended. No healing.` while the console belt printed `[auraOfVitality] Cannot determine maxHp for HexWarlock (creature.maxHp=103, hitPoints=null)`, and `_auraOfVitalityFree_usedRound` stayed stamped `{round:2}` — the round's free use burned for zero healing. (One earlier attempt had healed because the enter-seam party-stats seed had transiently hydrated the client store's `hitPoints=103`; thinning the bucket from the page so the SSE echo replaced the mirror made the refusal deterministic — a useful repro nuance.)

**Fix** (`src/services/automation/handlers/buffs/auraOfVitalityHandler.js`):
1. `targetHpValues()` player branch: `maxHp: getRuntimeValue(targetName,'hitPoints') ?? creature.maxHp` — the documented bucket-first + row-fallback mirror law, so the commit lane can never contradict the chooser. `currentHp` deliberately stays bucket-only: the max-only bucket direction is suppressed by the twin's interleave guard and never armed by the picker, so the commit lane keeps failing closed there (the suggested fix's "current with row fallback too" was NOT adopted — porting the guard would have changed the existing `unresolved_target_current_hp` refusal identity for no picker-parity gain). Monster branch unchanged (CLA-303).
2. Refusal-copy honesty: new `missingSourceClause(bucketValue, rowValue)` names only the source(s) that genuinely lack a usable value ("no runtime row", "no combatSummary row", or both). Both refusal call sites pass the actual bucket + row values; the console belt is unchanged. The suggested free-latch release/demotion was NOT implemented — the maxHp fallback removes the picker-promised refusal, and the cross-tab-claim (`d3ee765f4` server-side `claimOncePerRoundLatch`) would need release plumbing on the remaining true data-hole refusals; noted for an owner call if those should also refund the round's free use.
3. Shared by both rulesets (single `auraOfVitalityHandler`, no 2024 twin); the generic paid lane (`spellCastService/execution`) already had its own row/snapshot tiers and was untouched.

**Regression tests** (`auraOfVitalityHandler.test.js`, +4): thin-`{currentHitPoints}` bucket heals at row-max (roll 10 → 10, hp_change 30/103); big roll clamps at row-max headroom (roll 90 → 83, currentHp 103/103); free-recast face commits zero-slot with no refusal row; max-only bucket refusal copy now says "(no runtime row)" only — the combatSummary row is never misclaimed.

**Verification:**
- `npx vitest run src/services/automation/handlers/buffs src/services/automation/handlers/healing` → 957 passed; `src/hooks/combat/useSpellMetamagicFlow` + the two `spellPreparationService` AoV latch/free-cast test files → 614 passed; `npm run lint` → clean (zero warnings); `no-timers-guard` → OK.
- Live re-verify (test-campaign, dev pair, same rig): round-3/4 FREE recasts on the thin-bucket HexWarlock (bucket confirmed `hitPoints:null` in the live client store at commit via an in-page import census) committed honestly — `hp_change | HexWarlock heals 11 HP (45/103 HP)` + ability_use trio, slot frozen (free), zero refusal rows, zero console errors. Adjacent sanity: full-bucket CelestialWarlock still heals via bucket-max (`heals 10 HP (57/103)`), bucket-first precedence intact.
- Hygiene exit: ElderPaladin byte-exact restore (`6e4341e4242234fd9178a9cc3a3171c7`, 15-char aggregate `1cfe02e92f9d1cbdf7c5450c840d910f`), admin clears GET-verified change-data `{}` + log `[]`, `public/campaigns/test-campaign/data/` back to the 10 baseline files, `git status --porcelain public/ data/` empty, dev pair killed by PID, :80/:5173 dark.

**Files changed:** `src/services/automation/handlers/buffs/auraOfVitalityHandler.js`, `src/services/automation/handlers/buffs/auraOfVitalityHandler.test.js`.
