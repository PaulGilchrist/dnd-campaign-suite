# bug-resourcepool-siblings-stale-dwell-commit-revives-spend-hazards

## Summary
The stale-dwell fix `12decd2f8` (for `bug-resourcepoolmodal-stale-dwell-commit-revives-full-slot-burn`, now in resolved/) was scoped to `ResourcePoolModal` only. Its two sibling resource-pool modals — `MoonlightStepResourceModal` and `WildCompanionModal` — retain the exact same hazard shape: all pool/slot reads are non-reactive `getRuntimeValue` calls computed once per render, and every commit handler writes arithmetic derived from that render closure with no commit-time re-read and no echo adoption. A mid-dwell external write to the same bucket (rest seam, another tab, any store writer) makes the next press commit stale arithmetic: wrong spend amounts, zero-gain spends, or lost fresher values stomped by the batch write. Code-confirmed by census; the identical shape was LIVE-PROVEN on the parent modal in run AC (2026-12-02): stale `PATCH spell_slots_level_1` mid-dwell → enabled button committed a burned use + latch for zero gain with a false log row.

## Steps to reproduce (parent face — proof of mechanism; siblings are byte-shape identical)
1. In test-campaign, seed a vacancy: `POST /api/campaigns/test-campaign/FixtureLandDruid` `{"value":{"spell_slots_level_1":3}}` (max 4).
2. Open FixtureLandDruid's sheet → `Wild Resurgence:` → confirm the ENABLED convert affordance.
3. Mid-dwell: `PATCH /api/campaigns/test-campaign/FixtureLandDruid` `{"value":{"spell_slots_level_1":4}}`; wait ~1 s for the echo.
4. Press the still-enabled convert affordance; GET the bucket + log.
5. Sibling legs: mount `WildCompanionModal` (druid sheet `Wild Companion:` feature) or `MoonlightStepResourceModal` (Druid summary tracker `Restore Uses` button) and repeat steps 3-4 against `spell_slots_level_N` / `wildShapeUses` / `moonlightStepUses` while the modal dwells — e.g. externally spend the selected slot to 0, then press `handleSpellSlot`'s button: the commit writes `stale N - 1` (e.g. 2) over the live 0, resurrecting a spent slot and over-spending by one.

## Expected behavior
Every converter commits from LIVE values: re-read `spell_slots_level_*` / `wildShapeUses` / `moonlightStepUses` / latch keys at press time (the `gateMonkHealCommit` precedent), refuse-before-spend with zero writes/zero log when the predicate no longer holds, and (per the parent fix) adopt mid-dwell echoes so the face re-anchors live.

## Actual behavior
`WildCompanionModal.jsx` — `currentSlots` (:19-26) and `currentWS` (:29-32) are render-closure reads; `handleSpellSlot` (:42-58) gates on the closure `slotHasAvailable` then `setRuntimeBatch`-writes `currentSlots[selectedLevel] - 1`; `handleWildShape` (:50+) the same for `currentWS`. `MoonlightStepResourceModal.jsx` — identical pattern at :27 and :35. `git grep` confirms zero `useRuntimeValue`/`addStorageChangeListener`/commit-time re-read usage in both files. Post-`12decd2f8` the parent modal carries both guards; the siblings carry neither.

## Likely location
Confident (census, not guess): `src/components/char-sheet/modals/WildCompanionModal.jsx`, `src/components/char-sheet/modals/MoonlightStepResourceModal.jsx`. The reference implementation to mirror is `src/components/char-sheet/modals/ResourcePoolModal.jsx` as of `12decd2f8` (commit-time live re-reads + refuse-before-spend guards + `addStorageChangeListener` echo adoption).

## Suggested fix
Port the `12decd2f8` pattern to both siblings: re-read the exact keys each handler writes (`spell_slots_level_<selected>`, `wildShapeUses`, `moonlightStepUses`, `_Wild_Companion_freeCast` gate inputs) at commit time, re-run the availability predicate against live values, refuse with zero-write/zero-log on failure, and subscribe the modal faces to the bucket echo so the affordances re-anchor mid-dwell. Add sibling-pair tests mirroring `ResourcePoolModal.stale-dwell-commit.test.jsx`.

## Severity
Data integrity risk — confirmed-identical code shape to a live-proven resource-burn/audit-lie defect; the bucket arithmetic is a whole-bucket batch write, so a stale commit can also stomp fresher external values (restore phantom slots).
