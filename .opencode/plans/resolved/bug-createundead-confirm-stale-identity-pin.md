# bug: createUndeadHandler.confirm.test.js pins a mutate-in-place identity that te-drain normalization retired (test-only red lane)

## Summary

`createUndeadHandler.confirm.test.js:331` asserts `expect(setRuntimeValue.mock.calls[0][2]).toBe(liveEffects)` — object IDENTITY between the array handed to `setRuntimeValue` and the runtime-read array the test seeded. Since `99488b198` (improve te-drain-writer-parity, 2026-12-01), `writeTargetEffectsBucket` normalizes rows at the write seam with SHALLOW COPIES (`target`-missing + non-empty `targetName` ⇒ gains `target`, callers never mutated), so the written array is a genuinely different object that serializes byte-identically. The in-place-mutation premise the pin encodes is DEAD; the test is the stale artifact, not the handler.

## Steps to reproduce

1. Clean working tree at HEAD (or any tree — unrelated to concurrent changes).
2. `npx vitest run src/services/automation/handlers/spells/createUndeadHandler.confirm.test.js`
3. Actual: 1 failed | 11 passed — `AssertionError: expected [...] to be [...]` with "Received: serializes to the same string / Compared values have no visual difference."
4. It fails ISOLATED (not a parallel flake) — this is the sole red in an otherwise 3680/3681-file full `npm run test:run` (census 2026-12-01, improve queue-counter-pending-only run).

## Expected behavior

The pin should assert CONTENT equality (`toEqual`/`toStrictEqual`), matching the post-`99488b198` law that the write-seam normalizer copies rows and callers are never mutated. (If any product code still RELIED on identity, that reliance would be the bug — none identified; the handler's own `toEqual` assertion at line 325 passes.)

## Likely location

Confident (isolated repro + diff of `99488b198`): `src/services/automation/handlers/spells/createUndeadHandler.confirm.test.js:329-331` (test comment on line 329 still claims "handler mutates the runtime-read array in place"). Fix is test-only: replace `toBe(liveEffects)` with `toEqual(liveEffects)` and correct the comment; alternatively pin the NORMALIZED content explicitly to also lock the shallow-copy law.

## Provenance

Caught live 2026-12-01 during the e2e-improve run for queue-counter-pending-only (full-suite exit census; isolated re-probe per the isolate-before-chase rule; import-chain census confirmed no relation to the touched `savePromptUtils`/prompt-modal files). Baseline red lane refreshed in `docs/test-setup-playbook.md` §2 at the same time.

## Resolution

FIXED 2026-12-01 (test-only, as diagnosed — the original guess held).

**What was actually wrong:** exactly the stale pin, no product defect. Verified against the real code: the handler (`createUndeadHandler.js:159-179`) pushes summoned rows onto the runtime-read array and hands it to `writeTargetEffectsBucket`, whose write seam POSTs `rows.map(normalizeTeRow)` (`targetEffectsBucket.js:107`) — `.map` always produces a NEW array (target-bearing rows pass through as the same row references, never mutated), so identity with `liveEffects` is structurally impossible since `99488b198`. No consumer relies on the identity: the handler never reads back the written value, and the row-level shallow-copy semantics are already pinned at the writer itself (`targetEffectsBucket.test.js:75-82`).

**Change (test file only, 10+/4−):** `src/services/automation/handlers/spells/createUndeadHandler.confirm.test.js`
- Line ~331: replaced `toBe(liveEffects)` with an explicit **normalized-content pin** — `toEqual([{target:'Ghoul 1',…},{target:'Ghoul 2',…}])` — matching the sibling convention (`createUndeadHandler.confirm.storage.test.js:234-243`, `blessService.test.js:274`, `passWithoutTraceService.test.js:339` all pin exact written content). This is the regression lock: written bucket must equal the live rows in content, identity not required.
- Corrected the stale in-place-mutation comment at the pin, and the header line that still claimed the lane owns "in-place write identity".

**Verification:**
- Before: `npx vitest run …confirm.test.js` → 1 failed | 11 passed (assertion at :331, "serializes to the same string") — exact census face reproduced isolated.
- After: same command → 12/12 passed; folder run `npx vitest run src/services/automation/handlers/spells/` → 141 files / 2158 tests all passed (no unrelated reds); `npm run lint` → zero warnings, exit 0.
- `git status --porcelain` shows only the test file modified — no product code touched. No browser ride (test-only, no app symptom); nothing written to test-campaign.

**Playbook note for the orchestrator:** §2 baseline red lane (sole red `createUndeadHandler.confirm.test.js:331`) can be retired from `docs/test-setup-playbook.md` once this lands — full suite should now be 3681/3681 files.
