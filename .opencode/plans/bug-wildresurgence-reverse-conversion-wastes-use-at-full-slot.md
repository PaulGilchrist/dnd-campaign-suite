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
