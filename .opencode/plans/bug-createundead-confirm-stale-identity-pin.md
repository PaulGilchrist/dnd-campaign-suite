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
