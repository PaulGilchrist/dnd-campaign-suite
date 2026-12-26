// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// The shared narration budget (backlog 2026-12-08 run BU) — the ONE formula
// both halves of the two-sided timeout law derive from: the campaign's
// configured model timeout (aiConfig.timeoutMs — a canonical aiConfig field
// per server/validation/keyValidators.js) clamped to the narration cap. The
// cap value mirrors the server bound it replaced (NARRATION_TIMEOUT_MS was
// 20_000 in server/services/ai/index.js before the shared module); pinning
// the number here is what keeps client and server honest to one budget —
// every other test (and the server + aiClient) reads the constant, so only
// this pin catches a silent budget change. The wiring into a real fetch abort
// is proven in aiClient.narration-timeout.test.js.
import { describe, it, expect } from 'vitest';
import { NARRATION_TIMEOUT_MS, narrationTimeoutMs } from './narrationTimeout.js';

describe('narrationTimeoutMs — the shared narration budget', () => {
    it('the cap is the server bound it mirrors (20 s)', () => {
        expect(NARRATION_TIMEOUT_MS).toBe(20_000);
    });

    it('a missing or invalid timeoutMs rides the cap (server parity)', () => {
        // Absent config, absent field, and every invalid value take the SAME
        // fallback branch: the cap. A string budget is never coerced.
        const badConfigs = [
            undefined,
            null,
            { mode: 'suggest' },
            { timeoutMs: 0 },
            { timeoutMs: -5 },
            { timeoutMs: '8000' },
            { timeoutMs: NaN },
            { timeoutMs: Infinity },
            { timeoutMs: null },
        ];
        for (const bad of badConfigs) {
            expect(narrationTimeoutMs(bad)).toBe(NARRATION_TIMEOUT_MS);
        }
    });

    it('a configured timeoutMs within the cap IS the client budget', () => {
        // The old blind 4000 default is dead: a 6000 ms campaign budget is
        // honored, never clamped down to 4000.
        expect(narrationTimeoutMs({ timeoutMs: 6000 })).toBe(6000);
    });

    it('a configured timeoutMs over the cap clamps to the cap', () => {
        expect(narrationTimeoutMs({ timeoutMs: NARRATION_TIMEOUT_MS + 1 })).toBe(NARRATION_TIMEOUT_MS);
    });
});
