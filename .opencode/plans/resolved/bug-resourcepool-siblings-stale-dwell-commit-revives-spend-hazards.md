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

## Resolution
FIXED 2026-12-03 (fix run). The census diagnosis was correct — both siblings were
verified LIVE before touching code, on the dev pair under `CAMPAIGN_LOCK` in
test-campaign:

- `WildCompanionModal` (FixtureLandDruid sheet `Wild Companion:` row): seeded
  `spell_slots_level_1:2` → ENABLED `Expend Level 1 Slot`; mid-dwell
  `PATCH … {"spell_slots_level_1":0}`; the face never re-anchored (still `2 / 4`,
  enabled, 1.5 s after the echo) and the press committed stale arithmetic:
  slot resurrected `0 → 1`, `_Wild_Companion_freeCast` stamped, false
  `ability_use` row "expended a level 1 spell slot". Wild Shape leg identical:
  mid-dwell drain `wildShapeUses → 0`, press resurrected `0 → 1` on top of the
  still-pending grant (a second spend for zero extra gain) + second false row.
- `MoonlightStepResourceModal`: mounted via ONE sanctioned TEMP cold-disk rig
  (`FixtureLandDruid.json class.subclass.name` `Circle of the Land`→`Circle of
  the Moon`, single occurrence, backup `/tmp/FixtureLandDruid.json.bak-rpsib`;
  no roster character is Circle of the Moon). Summary tracker `Restore Uses` →
  modal (uses 0/3, slot2 `2 / 3` ENABLED); mid-dwell `PATCH …
  {"spell_slots_level_2":0}` → face frozen `2 / 3` enabled; press committed
  `spell_slots_level_2 → 1` (resurrected spent slot) + `moonlightStepUses 0 → 1`
  + false row "expended a level 2 spell slot to restore 1 use (1/3)".

**Fix (port of the `12decd2f8` ResourcePoolModal pattern to both siblings):**
- `src/components/char-sheet/modals/WildCompanionModal.jsx` — module-level
  `readCurrentSlots`/`computeCurrentWildShape` helpers shared by render face and
  commit re-read (single source of truth); `addStorageChangeListener(name, …)`
  echo subscription + `setStoreTick` so the dwelling face re-anchors live (radio
  disabled, honest `.resource-pool-blocked` copy); `handleSpellSlot`/
  `handleWildShape` re-read the live buckets at press time and refuse-before-
  spend (zero writes, zero log, modal stays open, tick flips the honest face),
  committing from LIVE values (`liveSlots[selectedLevel] - 1`, `liveWS - 1`).
- `src/components/char-sheet/modals/MoonlightStepResourceModal.jsx` — same
  shape: `readCurrentSlots` + `computeCurrentMoonlightUses` (the display-clamp
  law moved into the helper so render and commit clamp identically), echo
  subscription + tick, `handleConvert` refuses when the selected slot was
  externally drained and restores uses from the LIVE count (a fresher
  mid-dwell-restored pool is never stomped down).
- No latch/grant gate added for `_Wild_Companion_freeCast`: the grant write is a
  constant idempotent overwrite (`['Find Familiar']`), so it carries no stale-
  arithmetic surface; adding a pending-grant refusal would be new product
  behavior beyond the parent pattern.
- Dual-ruleset: both features are 2024-only on disk (`Wild Companion` and
  `Moonlight Step` appear only in `public/data/2024/classes.json`), and each
  modal is a single ruleset-agnostic component — no 5e twin module exists to
  fix.
- Test mock factories in the two existing sibling test files gained the
  `addStorageChangeListener` stub (same 3-line addition `12decd2f8` made to the
  parent's tests).

**Tests:** NEW `WildCompanionModal.stale-dwell-commit.test.jsx` (6 cases) and
`MoonlightStepResourceModal.stale-dwell-commit.test.jsx` (5 cases), mirroring
`ResourcePoolModal.stale-dwell-commit.test.jsx` conventions: echo-adoption
re-anchor with zero writes, refuse-before-spend on externally drained slot /
drained uses (zero writes, zero log, stays open on the honest face), and live-
value commits (stomp guards on both the slot arm and the uses arm).

**Verification:** `npx vitest run` on both new files 11/11 green; folder run
`src/components/char-sheet/modals` 274 files/2213 tests green; wider
`src/components/char-sheet` 650 files/5591 tests green; `npm run lint` zero
warnings. LIVE re-verification (post-fix build): each repro step re-run — mid-
dwell drain now re-anchors the face live (WildCompanion slot row `0 / 4` +
disabled button; blocked copy "You have no Wild Shape uses remaining." mounts
unprompted; MoonlightStep hint flips to `Current uses: 2/3` + slot row `0 / 3`
disabled), the forced press is inert with the bucket frozen at the external
value and zero new log rows, and happy-path spends commit honestly (slot 2→1 +
grant + one row; Wild Shape 2→1 + one row; Moonlight conversion slot 2→1 with
uses restored from the LIVE 2 to 3 and one honest row). Zero app console
errors/warnings post-fix. Exit: fixture restored byte-exact
`e4f00d7c3633b4650b93e22641e5b46d` (browser closed), Admin clears left change-
data `{}` + log `[]` with both disk store files absent, dev pair stopped,
zero campaign-lock denials.
