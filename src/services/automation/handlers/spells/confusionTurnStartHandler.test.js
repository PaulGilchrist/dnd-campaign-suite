// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * confusion turn-start lane — confusionTurnStartHandler.js (the trio seam map
 * lives in confusionHandler.saveResults.test.js header).
 *
 * LIVE coverage: handleConfusionTurnStart — the d10 confusion behavior table.
 * Wiring: turnStartEffects.js TURN_START_HANDLERS 'confusion_turn_start' →
 * applyConfusionTurnStart → handleConfusionTurnStart. Every other consumer
 * suite (turnStartEffects.*.test.js, expirations_*.test.js) vi.mocks this
 * module with a handleConfusionTurnStart stub, so THIS file is the only
 * mutation-killing coverage of the table — a () => {} mutant survives all
 * other suites. Full-file deletion: NOT permitted.
 *
 * CONSUMED INPUT: the te written by the confusion save-failure lane
 * (confusionHandler.saveResults.test.js): identity match target+effect, dc
 * read through (never recomputed). The te's removal ('remove_target_effect')
 * is what ends this lane's fire.
 *
 * Fixed per owner ruling (test-maintain-gated.md, SESSION 25): the wrapper
 * applyConfusionTurnStart's duplicate re-log of type 'condition'/action
 * 'turn_start_behavior' was DROPPED — this handler's log is the surviving
 * single face (pinned by the exactly-once test below). The wrapper lane
 * (expirations_additional.test.js) now pins the wrapper's log-silence.
 *
 * Rules note: 4-band d10 table (1=move_random, 2-6=do_nothing,
 * 7-8=attack_random, 9-10=choose) + d4 direction sub-table (1=N,2=E,3=S,4=W),
 * pinned at every d10 band boundary + all four d4 directions. Turn-based only:
 * nothing here is a clock.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { handleConfusionTurnStart } from './confusionTurnStartHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../services/ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';
const TARGET = 'Goblin';

// The te shape #1889's failure path writes — consumed here (identity + dc).
// 4.3 re-model: the producer's conditions stamp is now incapacitated+speed_zero
// (the roller reads identity + dc only; the stamp rides for lineage honesty).
function makeConfusionEffect(overrides = {}) {
    return {
        target: TARGET,
        effect: 'confusion',
        source: 'TestCaster',
        dc: 13,
        duration: 'concentration',
        conditions: ['incapacitated', 'speed_zero'],
        ...overrides,
    };
}

// Deterministic dice queue: floor(f*10)+1 === n with ≥0.001 margin from the
// next integer, so float noise cannot flip a band boundary.
const d10Fraction = (n) => (n - 1) / 10 + 1e-4;
const d4Fraction = (d) => (d - 1) / 4 + 1e-4;

let rollSpy = null;
function mockRolls(values) {
    let i = 0;
    rollSpy = vi.spyOn(Math, 'random').mockImplementation(() => values[i++] ?? 0.999);
}
afterEach(() => {
    rollSpy?.mockRestore();
    rollSpy = null;
});

// Key-router for getRuntimeValue so each test targets exactly one read.
function mockRuntime(map) {
    getRuntimeValue.mockImplementation((scope, key) => (key in map ? map[key] : undefined));
}

// ── LIVE lane: handleConfusionTurnStart ────────────────────────

describe('handleConfusionTurnStart (live lane)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('reads the campaign te store with the exact store key and writes no runtime state', async () => {
        mockRuntime({ targetEffects: [makeConfusionEffect()] });

        await handleConfusionTurnStart(TARGET, campaignName);

        expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
        // Pure reader + logger: ending the effect is the save lane's
        // remove_target_effect job, never this function's.
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('returns null with no side effects when targetEffects is missing', async () => {
        mockRuntime({ targetEffects: undefined });

        const result = await handleConfusionTurnStart(TARGET, campaignName);

        expect(result).toBeNull();
        expect(addEntry).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('ignores effects with a mismatched target or effect key', async () => {
        mockRuntime({
            targetEffects: [
                makeConfusionEffect({ target: 'Orc' }),
                makeConfusionEffect({ effect: 'fear' }),
            ],
        });

        const result = await handleConfusionTurnStart(TARGET, campaignName);

        expect(result).toBeNull();
        expect(addEntry).not.toHaveBeenCalled();
    });

    // Module's own d10 band table at every band boundary (1|2, 2|6, 7|8, 9|10):
    // full own-composition behaviorText + behavior key + echoed roll value.
    // Interior rows 3-5 ride the same do_nothing branch as 2 — no mutant can
    // separate them, so the boundaries carry the pin.
    it.each([
        [1, 'move_random', 'Rolled 1: Goblin moves randomly to the north. No action taken.'],
        [2, 'do_nothing', 'Rolled 2: Goblin does nothing (no movement or actions).'],
        [6, 'do_nothing', 'Rolled 6: Goblin does nothing (no movement or actions).'],
        [7, 'attack_random', 'Rolled 7: Goblin takes the Attack action against a random creature within reach.'],
        [8, 'attack_random', 'Rolled 8: Goblin takes the Attack action against a random creature within reach.'],
        [9, 'choose', 'Rolled 9: Goblin chooses its own behavior.'],
        [10, 'choose', 'Rolled 10: Goblin chooses its own behavior.'],
    ])('d10=%i → behavior %s, exact text', async (roll, behavior, text) => {
        mockRuntime({ targetEffects: [makeConfusionEffect()] });
        mockRolls([d10Fraction(roll), d4Fraction(1)]);

        const result = await handleConfusionTurnStart(TARGET, campaignName);

        expect(result).toEqual({
            behavior,
            d10Roll: roll,
            dc: 13,
            behaviorText: text,
        });
    });

    // d4 direction sub-table, only reachable on d10=1.
    it.each([
        [1, 'north'],
        [2, 'east'],
        [3, 'south'],
        [4, 'west'],
    ])('d10=1, d4=%i moves %s', async (d4, dir) => {
        mockRuntime({ targetEffects: [makeConfusionEffect()] });
        mockRolls([d10Fraction(1), d4Fraction(d4)]);

        const result = await handleConfusionTurnStart(TARGET, campaignName);

        expect(result.behaviorText).toBe(
            `Rolled 1: ${TARGET} moves randomly to the ${dir}. No action taken.`
        );
    });

    it('reports the consumed te dc unchanged (no recomputation)', async () => {
        mockRuntime({ targetEffects: [makeConfusionEffect({ dc: 17 })] });
        mockRolls([d10Fraction(8)]);

        const result = await handleConfusionTurnStart(TARGET, campaignName);

        expect(result.dc).toBe(17);
    });

    it('logs the behavior exactly once with the exact own-composition entry', async () => {
        mockRuntime({ targetEffects: [makeConfusionEffect()] });
        mockRolls([d10Fraction(8)]);

        await handleConfusionTurnStart(TARGET, campaignName);

        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'condition',
            action: 'turn_start_behavior',
            characterName: TARGET,
            condition: 'Confused',
            reason: 'Confusion spell turn-start effect',
            note: 'Rolled 8: Goblin takes the Attack action against a random creature within reach.',
            timestamp: expect.any(Number),
        });
    });

    it('still returns the behavior object when addEntry rejects', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        mockRuntime({ targetEffects: [makeConfusionEffect()] });
        mockRolls([d10Fraction(3)]);
        addEntry.mockRejectedValueOnce(new Error('Log error'));

        const result = await handleConfusionTurnStart(TARGET, campaignName);

        expect(result.behavior).toBe('do_nothing');
        expect(result.d10Roll).toBe(3);
        expect(consoleSpy).toHaveBeenCalled();
        consoleSpy.mockRestore();
    });
});