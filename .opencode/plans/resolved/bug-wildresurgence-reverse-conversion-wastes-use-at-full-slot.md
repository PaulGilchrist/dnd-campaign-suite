# bug: Wild Resurgence reverse conversion burns a Wild Shape use + the once-per-Long-Rest latch when level 1 slots are already full, and logs a false "regain" row

## Summary
On a Circle of the Land druid's sheet, `Wild Resurgence → Wild Shape → Spell Slot` conversion is offered and applied even when the character's level 1 spell slots are at max. The slot update is clamped (`Math.min`), so nothing is regained, yet a Wild Shape use AND the once-per-Long-Rest latch are consumed — and the campaign log affirmatively claims the slot was regained.

## Steps to reproduce
1. In test-campaign (dev pair, localhost), mount the `FixtureLandDruid` sheet (2024 Druid / Circle of the Land, level 20; fresh change-data so `wildShapeUses` defaults to max 4 and `spell_slots_level_1` is 4/4).
2. In the Special Actions section, click the clickable `Wild Resurgence:` row. The sheet renders the inline `ResourcePoolModal` (root `.resource-pool-overlay`, header "Wild Resurgence").
3. Observe the "Wild Shape → Spell Slot" section offers an ENABLED button `Convert 1 Wild Shape → Level 1 Slot` with no full-slot warning (the sibling "Spell Slot → Wild Shape" section by contrast shows the honest blocked line "You have 4 Wild Shape uses remaining. Use must be 0 to convert.").
4. Click it.
5. `GET /api/campaigns/test-campaign/FixtureLandDruid`.

## Expected behavior
A "regain a level 1 spell slot" conversion that regains nothing (slot at max) should be refused or at minimum blocked/warned — mirroring the vacancy awareness the same modal already applies to its other sections (forward conversion disables zero-vacancy slot rows; Archdruid rows disable on `currentSlots[lvl] === 0`). No Wild Shape use and no once-per-Long-Rest latch should be spent, and no log row should be written.

## Actual behavior
Live census after the click (2026-12-02, HEAD `37fcf8477`):
- Bucket: `wildShapeUses` 4 → **3**, `spell_slots_level_1` **stays 4** (clamped by `Math.min(maxSlots[1], currentSlots[1] + 1)` — the resource was silently forfeited), `wildResurgenceReversedThisRest: true` (the ONCE PER LONG REST budget is also burned).
- Log: +1 `ability_use` row `FixtureLandDruid expended one use of Wild Shape to regain a level 1 spell slot.` — the "regain" never happened; the audit row misrepresents the outcome.
- No warning face, no confirm, zero console errors.

## Likely location
Confident (source-confirmed, matches the live census exactly): `src/components/char-sheet/modals/ResourcePoolModal.jsx`
- `:168-169` — `revPrereqsMet = revHasConversion && currentWS > 0 && !revUsedThisRest` — no slot-vacancy term, so the button at `:125-127` renders enabled at full slots.
- `:198` — `spell_slots_level_1: Math.min(maxSlots[1], currentSlots[1] + 1)` clamps the dead gain away while `:197` (`wildShapeUses: currentWS - 1`) and `:199` (`[REV_USED_KEY]: true`) still spend, then `:202-208` writes the `ability_use` row unconditionally.
Same-lane sibling with a parallel vacancy-semantics flaw (not live-ridden, no Archdruid face on the tested row): `archdruidCanConvert` at `:213` gates the Wild-Shape→slot (regain-direction) rows on `currentSlots[archdruidTargetLevel] > 0` — i.e. it blocks when the slot is EMPTY and allows the same full-slot waste when `currentSlots === maxSlots`; the vacancy comparison is inverted for the regain direction.

## Suggested fix
Add vacancy to the reverse gate, e.g. `revPrereqsMet = revHasConversion && currentWS > 0 && !revUsedThisRest && currentSlots[1] < maxSlots[1]`, and extend the section's blocked copy set with an honest line like "Your level 1 spell slots are already full." (mirrors `:26-28` forward blocked copy). For the Archdruid section, the regain-row vacancy check should be `currentSlots[archdruidTargetLevel] < maxSlots[archdruidTargetLevel]`. A belt leg in `handleReverse` (early-return + refusal popup when there is no vacancy) protects any future caller. Add a co-located test pin: full-slot click writes ZERO bucket keys and ZERO log rows (the sibling sections' zero-write refusal pattern is the template).

## Severity
Data integrity risk — silently destroys a scarce game resource (Wild Shape use + the once-per-Long-Rest latch) for zero gain and records a false outcome in the shared campaign log the GM adjudicates from.

## Resolution
FIXED 2026-12-02 (fix run, live-verified on test-campaign at the current HEAD).

**What was actually wrong** (matched the black-box diagnosis exactly):
`ResourcePoolModal.jsx` gated the reverse (regain-direction) conversion on
`revPrereqsMet = revHasConversion && currentWS > 0 && !revUsedThisRest` — no
slot-vacancy term — while `handleReverse` clamped the dead gain with
`Math.min(maxSlots[1], currentSlots[1] + 1)` yet still spent `wildShapeUses`,
stamped the once-per-Long-Rest latch, and logged the `ability_use` row
unconditionally. The parallel Archdruid flaw was confirmed too: its regain rows
and button gated on emptiness (`currentSlots[lvl] === 0` / `> 0`) — inverted for
the regain direction, so full-level rows were offered (same silent waste) and
fully-expended levels (0 / max — the prime conversion target) were blocked.

**Changes:**
- `src/components/char-sheet/modals/ResourcePoolModal.jsx`
  - Added `revSlotsFull = currentSlots[1] >= maxSlots[1]` and folded it into
    `revPrereqsMet` (the existing `if (!revPrereqsMet) return` in `handleReverse`
    is then the belt, mirroring `handleForward`'s `canForward` guard pattern).
  - `ReverseConversionSection` now takes `revUsedThisRest`/`revSlotsFull` and
    shows honest blocked copy "Your level 1 spell slots are already full."
    (mirrors the forward section's blocked-copy ladder).
  - Archdruid vacancy fix: rows dim/disable on `currentSlots[lvl] >= maxSlots[lvl]`
    (was `=== 0`) and `archdruidCanConvert` gates on
    `currentSlots[archdruidTargetLevel] < maxSlots[archdruidTargetLevel]`
    (was `> 0`). `Math.min` clamps kept as harmless backstops.
  - Rule-data check: `public/data/2024/classes.json` (Wild Resurgence
    lv5 + Nature Magician lv20, Circle of the Land) is the only producer;
    5e `classes.json` has no `reverseConversion` — shared component, no dual
    implementation to mirror. No data change needed (the rules allow the
    regain; only the UI gate was wrong).
- `src/components/char-sheet/modals/ResourcePoolModal.test.jsx` — two stale pins
  replaced: the "capped refill at max still spends" reverse leg and the Archdruid
  plural case that converted 2 uses into a full (1/1, clamped to no-op) level-4
  slot now pin the honest faces (zero-write refusal; plural case reworked to a
  vacancy rig, max 2 / runtime 1 → genuine gain to 2).
- `src/components/char-sheet/modals/ResourcePoolModal.full-slot-refusal.test.jsx`
  (NEW) — regression pin: full-slot refusal writes ZERO bucket keys + ZERO log
  rows + no close, on both the explicit-4/4 face and the live-repro face (fresh
  bucket, runtime null defaults current to max); vacancy conversion still pays
  correctly; Archdruid full-level row disabled + forced-click zero-write;
  Archdruid fully-expended level (0 / max) enabled and converts.

**Verification:**
- Live repro BEFORE fix (test-campaign, FixtureLandDruid, fresh change-data):
  click at 4/4 burned `wildShapeUses` 4→3, slot stayed 4, latch true, +1 false
  "regain" log row — census matched the bug file exactly.
- Live re-verification AFTER fix (Admin-cleared baseline, reloaded tab):
  the reverse section renders "Your level 1 spell slots are already full." with
  NO Convert button; Cancel wrote nothing (bucket GET null, log 0 rows).
  Seeded `spell_slots_level_1: 3` (vacancy) → button enabled → click landed
  `spell_slots_level_1: 4`, `wildShapeUses: 4→3`, latch true, ONE honest
  `ability_use` row. Forward conversion sanity (seeded `wildShapeUses: 0`):
  table renders, "Expend Level 1 Slot" spent slot 4→3, gained use 0→1, stamped
  `wildResurgenceFwdUsedRound: 1`, honest log row. Zero console errors/warnings.
  Archdruid face is unit-pinned only (no Archdruid fixture on the roster — the
  bug file itself noted this face is not sheet-reachable on the tested row).
- Tests: `ResourcePoolModal.full-slot-refusal.test.jsx` +
  `ResourcePoolModal.test.jsx` 19/19 green; full touched folder
  `src/components/char-sheet/modals/` 269 files / 2179 tests green; `npm run lint`
  EXIT 0 (zero warnings).
- Exit hygiene: Admin panel cleared change-data + campaign log (in-app confirm
  modals), browser closed, post-close GETs `{}` / `[]`, store files ABSENT,
  FixtureLandDruid.json md5 `e4f00d7c…` byte-exact vs registry pin; `git status`
  shows only the three files above.
