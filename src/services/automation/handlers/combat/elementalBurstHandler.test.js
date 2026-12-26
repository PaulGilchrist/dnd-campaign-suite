// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — deterministic: handler is a pure FP-gate (stored FP →
// _trackedResources → maxFP fallback, < 2 blocks, else deduct 2 + open modal + dispatch).
// All deps mocked at module boundary; modal internals owned by ElementalBurstModal.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handle } from './elementalBurstHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';

// ── Mocks ────────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const mapName = 'TestMap';

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestSorcerer',
        level: 6,
        class: {
            class_levels: [
                { level: 1, focus_points: 2 },
                { level: 6, focus_points: 6 },
            ],
        },
        ...overrides,
    };
}

function makeAction() {
    return {
        name: 'Elemental Burst',
        automation: { type: 'elemental_burst' },
    };
}

// Key-router over runtime — focusPoints is the handler's only read.
function mockFP(fp) {
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
        if (key === 'focusPoints') return fp;
        return undefined;
    });
}

let dispatchSpy;

beforeEach(() => {
    vi.clearAllMocks();
    dispatchSpy = vi.spyOn(window, 'dispatchEvent');
});

afterEach(() => {
    dispatchSpy.mockRestore();
});

// ── Tests ────────────────────────────────────────────────────────

describe('elementalBurstHandler', () => {
    describe('insufficient FP — blocked popup, no side effects', () => {
        it('blocks at stored FP 0 with full popup contract and never writes FP or dispatches', async () => {
            mockFP(0);

            const action = makeAction();
            const result = await handle(action, makePlayerStats(), campaignName, mapName);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Elemental Burst',
                    description: 'Elemental Burst: Not enough Focus Points remaining. 2 required.',
                    automation: { type: 'elemental_burst' },
                },
            });
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(dispatchSpy).not.toHaveBeenCalled();
        });

        it('blocks when the ladder bottoms out at maxFP 0 — stored FP null, no tracked resources, and no class level matches playerStats.level', async () => {
            mockFP(null);

            const ps = makePlayerStats({
                level: 3,
                class: { class_levels: [{ level: 1, focus_points: 2 }] },
            });

            const action = makeAction();
            const result = await handle(action, ps, campaignName, mapName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Not enough Focus Points');
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        });

        // NaN-GATE family PART 2(1) (fixpass⚠#360): a non-numeric focusPoints
        // bucket coerces to NaN through Number(), and `NaN < 2` is FALSE —
        // pre-fix a corrupt bucket sailed the gate and the spend wrote NaN−2.
        // The guard refuses with the leg's own popup: loud console.error, ZERO
        // writes, no dispatch. Finiteness, not typeof: 'abc' is the realistic
        // string face, the NaN literal kills a typeof-only rewrite (typeof NaN
        // is 'number'), Infinity kills an isNaN-only rewrite. (`{}` is omitted
        // — Number({}) is the same NaN path as 'abc'.) The finite-face leg —
        // a numeric-string bucket still deducts — is pinned by the
        // 'coerces a string-stored FP before deducting' ladder row below.
        it.each([
            ['a non-numeric string', 'abc'],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses loudly with zero writes when focusPoints is %s — NaN would sail past `< 2` into the spend', async (_label, fp) => {
            mockFP(fp);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const action = makeAction();

                const result = await handle(action, makePlayerStats(), campaignName, mapName);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Elemental Burst',
                        description: 'Elemental Burst: Not enough Focus Points remaining. 2 required.',
                        automation: action.automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[elementalBurst] Refusing Focus Point spend — stored focusPoints is not a finite number:',
                    'TestSorcerer',
                );
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(dispatchSpy).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('sufficient FP — modal contract and deduction', () => {
        it('at the FP = 2 boundary: reads the canonical key, deducts to 0, dispatches focus-points-updated, and opens the modal with the full payload', async () => {
            mockFP(2);

            const action = makeAction();
            const ps = makePlayerStats();
            const result = await handle(action, ps, campaignName, mapName);

            expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(
                'TestSorcerer',
                'focusPoints',
                campaignName,
            );
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestSorcerer',
                'focusPoints',
                0,
                campaignName,
            );
            expect(dispatchSpy).toHaveBeenCalledTimes(1);
            expect(dispatchSpy).toHaveBeenCalledWith(
                expect.objectContaining({ type: 'focus-points-updated' }),
            );
            expect(result).toEqual({
                type: 'modal',
                modalName: 'elementalBurst',
                payload: {
                    action,
                    playerStats: ps,
                    campaignName,
                    mapName,
                },
            });
        });

        // The currentFP ladder — stored → _trackedResources.current → maxFP —
        // including the finite coercion face and level-matched maxFP
        // resolution (table style: handOfUltimateMercyHandler.test.js, same
        // chain). A wrong read key would fall through to maxFP and miss the
        // expected remaining, so the canonical-key contract stays pinned here.
        it.each([
            ['prefers stored FP over _trackedResources (3, not 100)', { fp: 3, tracked: { focusPoints: { current: 100 } } }, 1],
            ['coerces a string-stored FP before deducting (8 → 6)', { fp: '8' }, 6],
            ['prefers _trackedResources.current over maxFP when stored FP is absent (3, not 6)', { tracked: { focusPoints: { current: 3 } } }, 1],
            ['falls back to maxFP (6) when stored FP and _trackedResources are both absent', {}, 4],
            ['resolves maxFP from the class_levels entry matching playerStats.level (level 1 → 2 FP)', { level: 1 }, 0],
        ])('spend ladder: %s', async (_label, { fp, tracked, level = 6 }, expectedRemaining) => {
            mockFP(fp);

            const ps = makePlayerStats({ level, _trackedResources: tracked });

            const action = makeAction();
            const result = await handle(action, ps, campaignName, mapName);

            expect(result.type).toBe('modal');
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'TestSorcerer',
                'focusPoints',
                expectedRemaining,
                campaignName,
            );
        });
    });
});