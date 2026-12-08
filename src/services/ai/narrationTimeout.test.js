// The shared narration budget (backlog 2026-12-08 run BU) — the ONE formula
// both halves of the two-sided timeout law derive from: the campaign's
// configured model timeout (aiConfig.timeoutMs — a canonical aiConfig field
// per server/validation/keyValidators.js) clamped to the narration cap. The
// cap value mirrors the server bound it replaced (NARRATION_TIMEOUT_MS was
// 20_000 in server/services/ai/index.js before the shared module); pinning
// the number here is what keeps client and server honest to one budget.
import { describe, it, expect } from 'vitest';
import { NARRATION_TIMEOUT_MS, narrationTimeoutMs } from './narrationTimeout.js';

describe('narrationTimeoutMs — the shared narration budget', () => {
    it('the cap is the server bound it mirrors (20 s)', () => {
        expect(NARRATION_TIMEOUT_MS).toBe(20_000);
    });

    it('an absent config or absent timeoutMs rides the cap (server parity)', () => {
        expect(narrationTimeoutMs(undefined)).toBe(NARRATION_TIMEOUT_MS);
        expect(narrationTimeoutMs(null)).toBe(NARRATION_TIMEOUT_MS);
        expect(narrationTimeoutMs({ mode: 'suggest' })).toBe(NARRATION_TIMEOUT_MS);
    });

    it('a configured timeoutMs within the cap IS the client budget', () => {
        expect(narrationTimeoutMs({ timeoutMs: 8000 })).toBe(8000);
        // The old blind 4000 default is dead: a 6000 ms campaign budget is
        // honored, never clamped down to 4000.
        expect(narrationTimeoutMs({ timeoutMs: 6000 })).toBe(6000);
    });

    it('a configured timeoutMs over the cap clamps to the cap', () => {
        expect(narrationTimeoutMs({ timeoutMs: 30_000 })).toBe(NARRATION_TIMEOUT_MS);
        expect(narrationTimeoutMs({ timeoutMs: 20_001 })).toBe(NARRATION_TIMEOUT_MS);
    });

    it('invalid timeoutMs values (zero/negative/non-finite) ride the cap', () => {
        for (const bad of [0, -5, '8000', NaN, Infinity, null]) {
            expect(narrationTimeoutMs({ timeoutMs: bad })).toBe(NARRATION_TIMEOUT_MS);
        }
    });
});
