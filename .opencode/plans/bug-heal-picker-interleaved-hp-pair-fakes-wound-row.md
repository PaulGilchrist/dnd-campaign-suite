# Heal picker row fabricates a stale "1 of 143 HP" wound pair when bucket max and skeleton-row current interleave

## Summary
On the Cure Wounds target picker (liveHp + fullHpCue lane), a candidate whose runtime bucket holds `hitPoints` (max) but NOT `currentHitPoints` renders a mixed-source HP pair: `current` falls back to the campaign-select-baked 1/1 skeleton combatSummary row while `max` resolves bucket-first to the true max. The picker then shows a full-HP character as nearly dead (e.g. `AasimarTest, 1 of 143 HP (1%)`), the `At full HP` vacancy cue is suppressed, and a commit against that row pays the slot and heals 0 — the exact zero-gain surprise the cue was shipped to prevent. The existing `hasHpValues` guard only rejects the current>max interleave direction; the current<max interleave (stale skeleton current + real bucket max) passes it and renders.

## Steps to reproduce
1. Fresh server boot (change-data `{}`), open http://localhost:5173, select `test-campaign` (mounts AasimarTest sheet).
2. Go to Initiative, click `+ Monster`, search `Goblin`, press `Spawn 1× Goblin` (mounts the select-baked board; all 15 player cs rows sit at `1/1` until stats hydrate server-side).
3. Open FixtureLandDruid's sheet, click `Cure Wounds` (the `Open spell details to cast` cell) → `Cast Spell`.
4. Census the picker rows (`.sp-overlay .secondary-target-row input[aria-label]`).
   - OBSERVED: `Select AasimarTest, 1 of 143 HP` renders with NO `At full HP` cue, while AasimarTest's sheet shows `Hit Points: 143/143` and its bucket (GET `/api/campaigns/test-campaign/AasimarTest`) holds ONLY `{ "AasimarTest": { "hitPoints": 143 } }` — no `currentHitPoints`.
   - Control on the same run: a hand-seeded thin bucket `{hitPoints:224}` for ElderPaladin (wildcard `POST /:c/ElderPaladin`) likewise rendered `Select ElderPaladin, 1 of 224 HP` (first open) even though the character is untouched at full HP.
5. Select AasimarTest → `Cast Cure Wounds`.
   - OBSERVED: slot pays (`spell_slots_level_1` 4→3, GET-verified), roll lands (14), and the popup discloses `AasimarTest is already at full HP` — the commit lane's truth contradicts the pre-commit row the cue law says it can never contradict. The `hp_change` log row honestly reads `AasimarTest: no HP change (143/143 HP)` (`delta: 0`), but the slot is spent.

## Expected behavior
Per the `SecondaryTargetModal.jsx` mount-snapshot law (backlog rec #176 comment block): when the two halves of an HP pair come from different truths, NO HP fact renders — the chip, percent lane, and aria HP segment are skipped. A full-HP character must never render a fabricated wound percentage, and the `At full HP` vacancy cue (which "can never contradict the post-commit disclosure") must either show honestly or the pair must not render at all.

## Actual behavior
`resolveLiveTargetHp` mixes sources per-half: `currentHp = bucket.currentHitPoints ?? row.currentHp (skeleton 1)`, `maxHp = bucket.hitPoints (143)`. `hasHpValues` only rejects `current > max`; the mixed pair `1 of 143` passes and paints `1/143 HP (1%)` with the cue suppressed. Commit then honestly refuses (`already at full HP`) — slot paid, zero healed. Witnessed live 2026-12-04 with two different characters (AasimarTest naturally, ElderPaladin via seeded thin bucket); the natural face reproduces whenever the sheet-mount bucket seed writes max-only before `currentHitPoints` lands, or when a scoped PATCH thins a bucket.

## Likely location
Confident on the mechanism, guessing on the exact seeding lane:
- `src/services/automation/handlers/healing/liveTargetHp.js` — `resolveLiveTargetHp` resolves each half independently (bucket-first per key), which is precisely the per-source mixing the modal comment warns about; `reanchorTargetsToLiveBoard` inherits it.
- `src/components/char-sheet/modals/shared/SecondaryTargetModal.jsx` — `hasHpValues` guard rejects only `current > max`; it cannot tell a stale skeleton `current=1` apart from a genuinely wounded 1.
- Upstream contributor: the campaign-select re-seed that bakes player cs rows at `1/1` (App.jsx re-seed law, cited in the modal comment) and whichever sheet-mount lane writes `hitPoints` into the bucket without `currentHitPoints` (GET showed AasimarTest bucket `{hitPoints:143}` only, right after its sheet mounted and displayed 143/143).

## Suggested fix
Make the pair all-or-nothing per truth source in `resolveLiveTargetHp`: if `bucket.hitPoints` is present but `bucket.currentHitPoints` is absent, do NOT fall back to the row for `current` (the row half is exactly the stale artifact the guard exists for) — return the row's pair as-is, or a null half, so `hasHpValues`/cue logic skip or use the row's internally-consistent pair. Alternative/complement: the bucket seed that writes `hitPoints` should write `currentHitPoints` in the same batch write (single-source bake), so a max-only bucket can never exist. Check the campaign-select/character-mount seed lane that produces `{hitPoints}`-only buckets first (`grep` for writes of `hitPoints` without a paired `currentHitPoints` — e.g. `CharSheet.jsx`/`CharActionModals.jsx` seeding).

## Severity
Data integrity risk (minor-broken-feature boundary): no stored value corrupts (the commit lane is honest), but the UI fabricates a wound state, suppresses the shipped vacancy cue, and silently lures the GM into paying a spell slot for a guaranteed 0 heal — the exact hazard the 2026-12-04 cue improve shipped to close.
