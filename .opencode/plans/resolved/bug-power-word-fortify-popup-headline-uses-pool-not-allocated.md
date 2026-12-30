# bug-power-word-fortify-popup-headline-uses-pool-not-allocated

### Summary
The Power Word Fortify commit popup headlines `${totalTempHp} temp HP distributed` — where `totalTempHp` is the POOL (the rolled 120), not the allocated total. When the caster divides less than the pool (the picker explicitly allows partial allocation), the popup claims the full pool was distributed while its own breakdown immediately shows smaller amounts — self-contradicting user-facing copy.

### Steps to reproduce
1. In test-campaign, open HeroesFeastBard's sheet (2024 Bard 20, holds Power Word Fortify natively — it renders from his disk spell list).
2. Spell table → `Power Word Fortify` → detail popup → "Cast Spell". The distribution picker opens: "Pool: 120 HP / Allocated: 0 / 120 / Remaining: 120" with a checkbox row per board creature.
3. Select AasimarTest + AberrantSorcerer (checkboxes) → per-row number inputs appear → set 30 and 20 (tracker: "Allocated: 50 / 120, Remaining: 70").
4. Click "Fortify (2)".
5. Read the popup: **"Power Word Fortify: 120 temp HP distributed — AasimarTest: 30, AberrantSorcerer: 20."** — the headline says 120 distributed; the breakdown (and the wire) show 50 went out. The unallocated 70 is silently lost (instantaneous spell — fine), but the copy claims the whole pool was distributed.
6. Control contrast within the same handler: the over-allocation refusal copy (`pool_exceeded`) DOES use the allocated figure correctly — "allocated N temp HP exceeds the pool of M".

### Expected behavior
The "distributed" headline should carry the ALLOCATED total (50), or be rephrased so the pool and the distribution are not conflated — e.g. "Power Word Fortify: 50 temp HP distributed (pool 120) — AasimarTest: 30, AberrantSorcerer: 20." The app's own log-family honesty laws (W-LOGFAMILY / B3-5 sign-stamp family) govern exactly this class of row-vs-effect mismatch; the popup is the user-facing twin of the log row.

### Actual behavior
Live-proven twice in one session: cast 1 allocated 50 (popup "120 temp HP distributed — AasimarTest: 30, AberrantSorcerer: 20"); cast 2 allocated 60 (popup "120 temp HP distributed — AasimarTest: 10, AberrantSorcerer: 50"). The dedicated `temp_hp` log rows are HONEST throughout ("HeroesFeastBard grants 30 temporary hit points to AasimarTest from Power Word Fortify (pool rolled 120 + ((7 - 7) * 5))" — amount:30, one row per recipient, `tempHp` bucket 30/20 then 30/50 after the no-stack max() rule). The defect is confined to the popup headline.

### Likely location
CONFIRMED (code-read + live-proven): `src/services/automation/handlers/buffs/powerWordFortifyHandler.js:235` — `description: \`${POWER_WORD_FORTIFY_NAME}: ${totalTempHp} temp HP distributed — ${breakdown || 'none'}.\`` where `totalTempHp = roll.total` (the pool, :83) is threaded into `confirmPowerWordFortify` (:171). The allocated total already exists in scope (`totalAllocated`, used by the `pool_exceeded` belt at :189-198).

### Suggested fix
Swap the headline variable: use `totalAllocated` for the "distributed" claim (keep the pool visible as parenthetical context, e.g. `${totalAllocated} temp HP distributed (pool ${totalTempHp})`). SECONDARY FACET (fixer's discretion — the row family is owner-ratified W-LOGFAMILY territory, so do NOT change the row shape without a ruling): in the no-stack case the popup/rows report the DISTRIBUTED amount while the bucket keeps the higher existing value (live-witnessed: second cast distributed 10 to AasimarTest who kept 30 — popup said "AasimarTest: 10", bucket stayed 30; the max() rule itself is book-correct). If the copy is touched anyway, a "(keeps higher 30)" style note for the no-stack face would close the last copy-vs-effect gap.

### Severity
Minor UX / honesty issue — the log rows, buckets, and picker tracker are all honest; only the commit popup's headline number misrepresents the effect, and it contradicts its own breakdown line. No state or resource is affected.

## Resolution

**FIXED 2026-12-30.** The original diagnosis was CONFIRMED as filed: `powerWordFortifyHandler.js:235` headlined `${totalTempHp}` (the rolled pool) in the "distributed" claim while the breakdown showed the allocated amounts. Live-repro exact before the fix: cast allocated 50/120 → popup "Power Word Fortify: 120 temp HP distributed — AasimarTest: 30, AberrantSorcerer: 20."

### Files changed
- `src/services/automation/handlers/buffs/powerWordFortifyHandler.js` — popup copy only (row shape UNTOUCHED, W-LOGFAMILY territory):
  1. Headline now carries the DISTRIBUTED total (sum of the grants the breakdown actually shows) with the pool as parenthetical context: `${distributedTotal} temp HP distributed (pool ${totalTempHp})` — mirroring the `pool_exceeded` refusal copy's "allocated N … pool M" convention. (`distributedTotal` sums `results`, so it is honest even for the defensively-skipped ≤0 grant entries that `totalAllocated` would have counted.)
  2. SECONDARY FACET closed (fixer's discretion, copy-only): `setTempHp`'s return value (the bucket's actual post-max() value) now appends ` (keeps higher N)` to a breakdown entry when the no-stack rule keeps a higher existing value.
- `src/services/automation/handlers/buffs/powerWordFortifyHandler.test.js` — two existing pins updated to the new copy (happy path + empty distribution).
- `src/services/automation/handlers/buffs/powerWordFortifyHandler.popupHeadline.test.js` (NEW) — 5 regression tests: partial-allocation headline (the exact bug: asserts NOT "120 temp HP distributed" and pins "50 temp HP distributed (pool 120) — …"), full-pool honest case, no-stack "(keeps higher 30)" face, temp_hp row-shape pin (W-LOGFAMILY unchanged), over-allocation refusal control contrast.

### Dual-ruleset check
Power Word Fortify exists ONLY in the 2024 data (`public/data/2024/spells.json`); the handler is a single shared module — one fix covers both rulesets. No 5e sibling needed.

### Verification
- `npx vitest run` new + existing handler test files: 25/25 pass. Whole `handlers/buffs/` folder: EXIT 0. `npm run lint`: zero warnings.
- Live re-verification in test-campaign (Playwright, HeroesFeastBard sheet → Power Word Fortify → Cast Spell → AasimarTest 30 + AberrantSorcerer 20 → Fortify (2)): popup now reads **"Power Word Fortify: 50 temp HP distributed (pool 120) — AasimarTest: 30, AberrantSorcerer: 20."**
- No-stack face live-verified (second cast, AasimarTest 10 / AberrantSorcerer 50, bucket held 30): **"Power Word Fortify: 60 temp HP distributed (pool 120) — AasimarTest: 10 (keeps higher 30), AberrantSorcerer: 50."**
- Log rows honest throughout (3 casts: temp_hp rows 30/20, 30/20, 10/50; W-LOGFAMILY shape unchanged); console errors only the documented AI_OFF narrate 403 gate.
- Lane-scoped cleanup done via scoped PATCHes: AasimarTest.tempHp→0, AberrantSorcerer.tempHp→0, HeroesFeastBard.spell_slots_level_7→2 (entry value). Residue for the orchestrator's final Admin clears: 9 log rows from the 3 verification casts (3 `spell` + 6 `temp_hp`), the select-baked 13-PC `combatSummary` board (normal campaign-select bake), and the two zeroed `tempHp` keys.
