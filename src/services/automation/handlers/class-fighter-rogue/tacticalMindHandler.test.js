// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic contract tests for tacticalMindHandler: mocked runtime store +
// log service, RNG pinned via mockRandom. Stable unless the handler's refusal
// strings, +1d10 bonus formula, or Second Wind spend semantics change.
//
// Coverage map — one test matrix per behavioral class:
//   1. refusals it.each: EVERY refuse face pins the full popup + the
//      tactical_mind_refused log row + zero writes.
//   2. success it.each: popup math, one-use spend, ability_use log row,
//      rollType 'check'|'skill', stored vs unseeded (book-pool) uses.
//   3. addEntry rejection: the spend survives a log failure.
// computeSecondWindMax's ruleset branching itself is pinned in
// src/services/rules/trackedResources.secondWind.test.js — the absorption case
// below only proves the handler DELEGATES to it (a fabricated default would
// spend the wrong count or refuse). The CharSheet UI twin
// (CharSheet.handlers.handleTacticalMind, success/fail-gated spend) is a
// separate function tested in CharSheet.handlers4.test.jsx.
import { handle } from './tacticalMindHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

beforeEach(() => {
    vi.clearAllMocks();
});

const mockRandom = (value) => vi.spyOn(Math, 'random').mockReturnValue((value - 1) / 10);

const makeAction = (overrides = {}) => ({
    name: 'Tactical Mind',
    automation: {
        type: 'tactical_mind',
        trigger: 'failed_ability_check',
        target: 'ability_check',
        bonusExpression: '1d10',
        resourceCost: 'second_wind',
        casting_time: 'passive',
        ...overrides,
    },
});

// No class.name — computeSecondWindMax grants this character NOTHING, so the
// stored-uses success cases never consult the book pool, and the unseeded
// refusal case below is fail-closed for it.
const makePlayerStats = (overrides = {}) => ({
    name: 'TestFighter',
    level: 2,
    class: {
        class_levels: [{ level: 2, second_wind: 2 }],
    },
    ...overrides,
});

const mockCheck = (overrides = {}) => ({
    rollType: 'check',
    attackerName: 'TestFighter',
    d20: 8,
    bonus: 3,
    checkName: 'Insight',
    ...overrides,
});

// The handler routes refusals through the fleet logFeatureRefusal idiom (W13=A,
// fixpass#684 reclassification): one tactical_mind_refused automation row with a
// machine reason token, framed "<feature> refused: <why> Nothing spent." Pin the
// popup AND the row bytes at every refusal site.
const expectRefusal = (result, popup, machineReason, why) => {
    expect(result).toEqual({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Tactical Mind',
            description: popup,
            automation: makeAction().automation,
        },
    });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledWith('test-campaign', {
        type: 'automation',
        automationType: 'tactical_mind_refused',
        reason: machineReason,
        characterName: 'TestFighter',
        abilityName: 'Tactical Mind',
        description: `Tactical Mind refused: ${why} Nothing spent.`,
        timestamp: expect.any(Number),
    });
};

// Shared refusal byte-triples for the matrix below.
const NO_RECENT_CHECK = {
    popup: 'No recent ability check found for TestFighter. This feature can only be used shortly after an ability check.',
    reason: 'no_recent_check',
    why: 'no recent ability check found. This feature can only be used shortly after an ability check.',
};
const NATURAL_20 = {
    popup: 'Tactical Mind: Natural 20 — no bonus needed.',
    reason: 'natural_20_no_bonus',
    why: 'natural 20 — no bonus needed.',
};
const NO_USES = {
    popup: 'Tactical Mind: No Second Wind uses remaining.',
    reason: 'no_uses_remaining',
    why: 'no Second Wind uses remaining (recharges on a Short or Long Rest).',
};

describe('tacticalMindHandler.handle', () => {
    // Seven refuse faces, one contract each: refuse, log, write nothing.
    // • no-check trio — the recency guard's two conditions fail independently
    //   (wrong rollType / other character's roll) and together (no roll at all;
    //   the null face also pins the optional-chaining read).
    // • natural 20 — a crit needs no +1d10.
    // • CLA-352 stored-exhausted pair — a STORED zero/negative is never a
    //   phantom refill: `??` must not fire on stored 0 (kills `|| max`), and
    //   the guard is `> 0` (0 kills `>= 0`; -1 kills `!== 0`).
    // • unseeded + no book pool — fail-closed when computeSecondWindMax grants
    //   nothing (non-Fighter class shape): no fabricated pool, zero writes.
    describe('refusals — popup + tactical_mind_refused row, zero writes', () => {
        it.each([
            {
                label: 'the last roll was an attack, not an ability check',
                lastAttack: { rollType: 'attack', attackerName: 'TestFighter', d20: 15, bonus: 3, targetAc: 15, hit: true },
                storedUses: undefined,
                ...NO_RECENT_CHECK,
            },
            {
                label: 'lastAttack is null',
                lastAttack: null,
                storedUses: undefined,
                ...NO_RECENT_CHECK,
            },
            {
                label: 'the last check belonged to another character',
                lastAttack: { rollType: 'check', attackerName: 'Goblin', d20: 15, bonus: 2, checkName: 'Stealth' },
                storedUses: undefined,
                ...NO_RECENT_CHECK,
            },
            {
                label: 'the check rolled a natural 20',
                lastAttack: mockCheck({ d20: 20 }),
                storedUses: undefined,
                ...NATURAL_20,
            },
            {
                label: 'secondWindUses is stored 0 (exhausted)',
                lastAttack: mockCheck({ d20: 8 }),
                storedUses: 0,
                ...NO_USES,
            },
            {
                label: 'secondWindUses is stored -1 (never a phantom refill)',
                lastAttack: mockCheck({ d20: 8 }),
                storedUses: -1,
                ...NO_USES,
            },
            {
                label: 'the bucket is unseeded and the character has no Fighter book pool',
                lastAttack: mockCheck({ d20: 8 }),
                storedUses: null,
                ...NO_USES,
            },
        ])('refuses when $label', async ({ lastAttack, storedUses, popup, reason, why }) => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'campaign' && key === 'lastAttack') return lastAttack;
                if (name === 'TestFighter' && key === 'secondWindUses') return storedUses;
                return undefined;
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expectRefusal(result, popup, reason, why);
        });
    });

    describe('successful application', () => {
        // S285 absorption face (darkOnesLuck twin — CharSheet.handlers'
        // handleDarkOnesLuck reads `storedUses ?? maxUses`): an UNSEEDED bucket
        // is a legitimate mid-session-add state (#1317) and absorbs the
        // BOOK-GRANTED pool. The real store returns null for absent keys
        // (useRuntimeState getRuntimeValue), so storedUses: null is the
        // production shape. The 2024 disk ladder grants 2 at level 2 → the
        // spend is pool − 1 = 1; a hardcoded/fabricated default would spend a
        // different count or refuse instead.
        const fighter2024 = {
            ...makePlayerStats(),
            rules: '2024',
            class: { name: 'Fighter', class_levels: [{ level: 2, second_wind: 2 }] },
        };

        it.each([
            { label: 'two uses remain', rollType: 'check', checkName: 'Insight', stats: makePlayerStats(), storedUses: 2, spent: 1, d20: 5, d10: 7 },
            { label: 'only the last use remains', rollType: 'check', checkName: 'Insight', stats: makePlayerStats(), storedUses: 1, spent: 0, d20: 8, d10: 1 },
            { label: 'the roll type is "skill" (accepted like "check")', rollType: 'skill', checkName: 'Athletics', stats: makePlayerStats(), storedUses: 2, spent: 1, d20: 12, d10: 10 },
            { label: 'the bucket is unseeded and the 2024 book pool is 2', rollType: 'check', checkName: 'Insight', stats: fighter2024, storedUses: null, spent: 1, d20: 8, d10: 7 },
        ])('returns the modified-total popup, spends one use and logs the ability_use row when $label', async ({ rollType, checkName, stats, storedUses, spent, d20, d10 }) => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'campaign' && key === 'lastAttack') return mockCheck({ rollType, checkName, d20 });
                if (name === 'TestFighter' && key === 'secondWindUses') return storedUses;
                return undefined;
            });
            const randomSpy = mockRandom(d10);

            const result = await handle(makeAction(), stats, 'test-campaign', null);

            const originalTotal = d20 + 3;
            const modifiedTotal = originalTotal + d10;
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Tactical Mind',
                    description: `<b>Tactical Mind</b><br/>${checkName}: d20(${d20}) + 3 = ${originalTotal} → +1d10(${d10}) = <b>${modifiedTotal}</b>`,
                    automation: makeAction().automation,
                },
            });
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'secondWindUses', spent, 'test-campaign');
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'ability_use',
                characterName: 'TestFighter',
                abilityName: 'Tactical Mind',
                description: `TestFighter used Tactical Mind: +${d10} to ${checkName} (d20 ${d20} + 3 = ${originalTotal} → ${modifiedTotal}). Second Wind use expended; if the check still fails the GM restores the use.`,
                d10Roll: d10,
                timestamp: expect.any(Number),
            });

            randomSpy.mockRestore();
        });

        it('still spends the use and returns the popup when addEntry rejects', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'campaign' && key === 'lastAttack') return mockCheck({ d20: 5 });
                if (name === 'TestFighter' && key === 'secondWindUses') return 2;
                return undefined;
            });
            const testError = new Error('log failed');
            addEntry.mockRejectedValueOnce(testError);
            const randomSpy = mockRandom(7);
            const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'secondWindUses', 1, 'test-campaign');
            expect(consoleSpy).toHaveBeenCalledWith('[tacticalMind] Error:', testError);

            randomSpy.mockRestore();
            consoleSpy.mockRestore();
        });
    });
});
