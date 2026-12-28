// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Main lane: steady-state wild magic surge behaviour — roll-mode modals, autoSurge
// bypass, once-per-turn latch, and use-marking/consumption happy paths.
// CLA-389 gate-vs-chooser orderings (armed flag/passive meeting a gate MISS, the
// lv14 controlledChaos affirmative pin) live in wildMagicSurgeHandler.cla389-gate.test.js
// and are deliberately NOT re-pinned here.
//
// SHAPES (2026-11-27 trim; 2026-12-13 tighten; 2026-12-19 FENCE-S ADDENDUM;
// 2026-12-25 trim): every popup/modal is pinned FULL-SHAPE (toEqual, so an added/
// renamed payload key is a failure) UNLESS a sibling or an earlier test here already
// pins the SAME return statement byte-for-byte — the roll-lane return (the nat-20
// test) and the gate-miss return (the CLA-389 gate sibling) — in which case the
// dependent lanes assert mode/roll plus the commit census instead. Every handler
// makes an EXACT ORDERED COMMIT CENSUS (`setRuntimeValue.mock.calls` toEqual) plus
// an EXACT log-row census (no objectContaining slack). Date.now is frozen so
// recorded surge rows carry a pin-able timestamp. Consolidations: autoSurge's
// latch+gate bypass is ONE composite test (chooser face, then plain-roll face —
// the cumulative census proves neither branch ever marks surgeUsedRound); the
// tamed-selected null faces and the Feats-of-Chaos consume faces are it.each rows
// (the corrupt face keeps its own loud-refusal pin — the old fold pinned a
// fail-open consume: NaN skipped the spend but still deactivated + reported
// consumed). The empty-table default is pinned ONCE for both surge modals instead
// of once per lane. The double-roll PASSIVE arming lane and the gate-MISS cells
// are the gate sibling's; not restated here.
//
// LATCH PINS (Class C #478 family extension): markOncePerTurn runs through a
// PASSTHROUGH spy (the real latch stays intact — the ordered commit censuses
// still pin the exact key + payload via setRuntimeValue, and the real
// checkOncePerTurn refusal lane is untouched). Every burn face pins call args
// + toHaveBeenCalledTimes(1); every refusal/bypass face pins
// not.toHaveBeenCalled(). The two source burn sites are MUTUALLY EXCLUSIVE —
// the doubleRoll branch returns before the plain-roll site, so ONE commit
// burns the latch EXACTLY once (no double-burn).
import {
    handle,
    handleTamedSurge,
    onTamedSurgeSelected,
    handleFeatsOfChaos,
    onSurgeSelected,
    onFeatsOfChaosConsume,
} from './wildMagicSurgeHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(async () => ({ round: 1, activeCreatureName: 'TestSorcerer' })),
}));

// Canonical dice lane mock (fix#169 recipe): the nat-20 surge gate die arrives
// via rollD20 and the d100 surge-table dice via rollDie — mockDice is now an
// exact-face seed pin; the old shared-Math.random rigs (one raw value driving
// both dice through floor algebra) are retired.
vi.mock('../../../dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
    rollDie: vi.fn(),
}));

// Family-doctrine latch pins (Class C #478 shape): spy markOncePerTurn so the
// commit faces can pin call args + the double-burn count WITHOUT replacing the
// real latch — the passthrough keeps the ordered commit-census pins (exact
// latch key + payload via setRuntimeValue) and the real checkOncePerTurn
// refusal lane intact (partial-mock idiom, same shape as
// bonusActionChoiceHandler.test.js).
vi.mock('../../common/oncePerTurn.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        markOncePerTurn: vi.fn(actual.markOncePerTurn),
    };
});

import * as diceRoller from '../../../dice/diceRoller.js';
import * as oncePerTurn from '../../common/oncePerTurn.js';

const NOW = 1700000000000;

const surgeTable = [
    { min: 1, max: 50, effect: 'Surge effect A' },
    { min: 51, max: 100, effect: 'Surge effect B' },
];

// Exact-face seed pins (fix#169 idiom): gate d20 plus one face per requested
// table die. Faces are handed out in order (and repeat after the last one) so
// a two-die chooser lane can prove roll1 and roll2 are SEPARATE rolls.
function mockDice(d20, ...faces) {
    diceRoller.rollD20.mockReturnValue(d20);
    let index = 0;
    diceRoller.rollDie.mockImplementation(() => faces[Math.min(index++, faces.length - 1)]);
}

// Argument-keyed runtime store fake: reads answer only from the seeded keys,
// everything else is null. Re-seeding (never clearing) between calls in a
// composite test keeps the write census cumulative.
function seedRuntime(values = {}) {
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => values[key] ?? null);
}

function makeAction(auto = {}) {
    return {
        name: 'Wild Magic Surge',
        automation: { type: 'wild_magic_surge', ...auto },
    };
}

function makeFoCAction(auto = {}) {
    return {
        name: 'Feats of Chaos',
        automation: { type: 'feats_of_chaos', ...auto },
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestSorcerer',
        ...overrides,
    };
}

describe('wildMagicSurgeHandler', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        vi.clearAllMocks();
        // Frozen clock: the recorded surge rows and log rows carry this stamp.
        vi.spyOn(Date, 'now').mockReturnValue(NOW);
        seedRuntime();
        damageUtils.getCombatContext.mockResolvedValue({ round: 1, activeCreatureName: 'TestSorcerer' });
    });

    describe('handle', () => {
        it('should open roll-mode modal on nat-20 with surge-table passthrough and mark surgeUsedRound', async () => {
            mockDice(20, 51); // gate d20 = 20, table d100 = 51
            const playerStats = makePlayerStats({ wildMagicSurgeTable: surgeTable });

            const result = await handle(makeAction(), playerStats, 'campaign', 'map');

            expect(result).toEqual({
                type: 'modal',
                modalName: 'wildMagicSurge',
                payload: {
                    featureName: 'Wild Magic Surge',
                    surgeTable,
                    campaignName: 'campaign',
                    playerStats,
                    mode: 'roll',
                    roll: 51,
                },
            });
            // The latch mark is the ONLY commit; opening the modal logs no row.
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['TestSorcerer', 'surgeUsedRound', { round: 1, activeCreature: 'TestSorcerer' }, 'campaign'],
            ]);
            expect(logService.addEntry).not.toHaveBeenCalled();
            // Dice census: one gate d20, exactly one d100 table die.
            expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);
            expect(diceRoller.rollDie).toHaveBeenCalledTimes(1);
            expect(diceRoller.rollDie).toHaveBeenCalledWith(100);
            // Latch-count pin (double-burn face): the plain-roll commit burns
            // the once-per-turn latch EXACTLY once (source :136 — the
            // doubleRoll branch's :115 burn returns before this site).
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith('Wild Magic Surge', 'surgeUsedRound', playerStats, 'campaign');
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
        });

        it('should default surgeTable to an empty array on the roll-mode and tamed modals when the sheet carries no table', async () => {
            mockDice(20, 51);
            const playerStats = makePlayerStats();

            const rollMode = await handle(makeAction(), playerStats, 'campaign', 'map');
            const tamed = await handleTamedSurge(makeAction(), playerStats, 'campaign', 'map');

            expect(rollMode.payload.surgeTable).toEqual([]);
            expect(tamed.payload.surgeTable).toEqual([]);
        });

        it('should open controlledChaos chooser on nat-20 with armed double-roll flag, disarm it and mark surgeUsedRound', async () => {
            seedRuntime({ wildMagicDoubleRoll: true });
            mockDice(20, 33, 77); // gate d20 = 20, chooser d100 faces = 33 and 77
            const playerStats = makePlayerStats({ wildMagicSurgeTable: surgeTable });

            const result = await handle(makeAction(), playerStats, 'campaign', 'map');

            expect(result).toEqual({
                type: 'modal',
                modalName: 'wildMagicSurge',
                payload: {
                    featureName: 'Wild Magic Surge',
                    surgeTable,
                    campaignName: 'campaign',
                    playerStats,
                    mode: 'controlledChaos',
                    roll1: 33,
                    roll2: 77,
                },
            });
            // Ordered census: stamp consumed, THEN the latch mark. Nothing else.
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['TestSorcerer', 'wildMagicDoubleRoll', false, 'campaign', true],
                ['TestSorcerer', 'surgeUsedRound', { round: 1, activeCreature: 'TestSorcerer' }, 'campaign'],
            ]);
            expect(diceRoller.rollD20).toHaveBeenCalledTimes(1);
            expect(diceRoller.rollDie).toHaveBeenCalledTimes(2);
            // Latch-count pin (double-burn face): the armed-double-roll commit
            // burns the latch EXACTLY once at the controlledChaos branch
            // (source :115) — the plain-roll site (:136) is unreachable here
            // because this branch returns first.
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith('Wild Magic Surge', 'surgeUsedRound', playerStats, 'campaign');
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
        });

        it('should refuse a second activation once the surge is used this round, logging the refusal (CLA-389)', async () => {
            damageUtils.getCombatContext.mockResolvedValue({ round: 3, activeCreatureName: 'TestSorcerer' });
            seedRuntime({ surgeUsedRound: { round: 3, activeCreature: 'TestSorcerer' } });

            const result = await handle(makeAction(), makePlayerStats(), 'campaign', 'map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Wild Magic Surge',
                    description: 'Wild Magic Surge can only be used once per turn.',
                },
            });
            // W14(a) (fixpass#684): the skip lane's row is reclassified to the
            // fleet refusal class — one wild_magic_surge_refused row, zero game-state
            // writes. Exact log-row census (file idiom — no objectContaining slack),
            // full bytes including the frozen stamp (sibling: the zero-uses
            // exhausted tests' refusal rows).
            expect(logService.addEntry.mock.calls).toEqual([['campaign', {
                type: 'automation',
                automationType: 'wild_magic_surge_refused',
                reason: 'already_used_this_turn',
                characterName: 'TestSorcerer',
                abilityName: 'Wild Magic Surge',
                description: 'Wild Magic Surge refused: already used this turn (once per turn). Nothing spent.',
                timestamp: NOW,
            }]]);
            // refusal short-circuits before any roll or stamp
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
            expect(diceRoller.rollD20).not.toHaveBeenCalled();
            expect(diceRoller.rollDie).not.toHaveBeenCalled();
            // Latch-refusal face (family doctrine): the skip lane never burns.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        it('should bypass the latch and the nat-20 gate under autoSurge — chooser when double-roll is armed, plain roll otherwise — and never mark surgeUsedRound', async () => {
            damageUtils.getCombatContext.mockResolvedValue({ round: 3, activeCreatureName: 'TestSorcerer' });
            // A stamp that WOULD refuse a normal activation, plus gate dice that
            // would normally miss — autoSurge must ignore both and write no latch.
            const latch = { surgeUsedRound: { round: 3, activeCreature: 'TestSorcerer' } };
            seedRuntime({ ...latch, wildMagicDoubleRoll: true });
            mockDice(4, 33, 77); // gate d20 = 4 — autoSurge ignores it; chooser faces 33 and 77
            const playerStats = makePlayerStats({ wildMagicSurgeTable: surgeTable });

            const chooser = await handle(makeAction({ autoSurge: true }), playerStats, 'campaign', 'map');

            // The chooser return is full-shape pinned by the armed-flag test above;
            // this lane only proves autoSurge reaches it past the gate.
            expect(chooser.type).toBe('modal');
            expect(chooser.payload.mode).toBe('controlledChaos');
            expect(chooser.payload.roll1).toBe(33);
            expect(chooser.payload.roll2).toBe(77);
            // The stamp is still consumed; the latch is still left alone.
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['TestSorcerer', 'wildMagicDoubleRoll', false, 'campaign', true],
            ]);

            // Disarm persisted: the second autoSurge cast takes the plain roll lane
            // (the roll-lane return is full-shape pinned by the nat-20 test above).
            seedRuntime({ ...latch });
            mockDice(11, 51);
            const roll = await handle(makeAction({ autoSurge: true }), playerStats, 'campaign', 'map');

            expect(roll.type).toBe('modal');
            expect(roll.payload.mode).toBe('roll');
            expect(roll.payload.roll).toBe(51);
            // Cumulative census: the disarm is STILL the only commit — neither
            // autoSurge branch ever marked surgeUsedRound.
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['TestSorcerer', 'wildMagicDoubleRoll', false, 'campaign', true],
            ]);
            // Latch-bypass face (family doctrine): the !isAutoSurge gates at
            // BOTH burn sites keep the latch untouched on both faces.
            expect(oncePerTurn.markOncePerTurn).not.toHaveBeenCalled();
        });

        it('should bypass the nat-20 gate via roll-on-table rider effect and mark surgeUsedRound', async () => {
            seedRuntime({
                wildMagicSurgeEffects: [{ effect: 'Roll on the surge table at the start of each turn' }],
            });
            mockDice(11, 51); // gate d20 = 11 — gate bypassed by the rider, table d100 = 51
            const playerStats = makePlayerStats({ wildMagicSurgeTable: surgeTable });

            const result = await handle(makeAction(), playerStats, 'campaign', 'map');

            // The roll-lane return is full-shape pinned by the nat-20 test above —
            // this lane only proves the rider BYPASSES the gate and still latches.
            expect(result.type).toBe('modal');
            expect(result.payload.mode).toBe('roll');
            expect(result.payload.roll).toBe(51);
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['TestSorcerer', 'surgeUsedRound', { round: 1, activeCreature: 'TestSorcerer' }, 'campaign'],
            ]);
            expect(diceRoller.rollDie).toHaveBeenCalledTimes(1);
            // Latch-count pin (double-burn face): the rider-gated commit burns
            // the latch EXACTLY once (source :136 — the plain-roll leg).
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledWith('Wild Magic Surge', 'surgeUsedRound', playerStats, 'campaign');
            expect(oncePerTurn.markOncePerTurn).toHaveBeenCalledTimes(1);
        });

        it('should not treat an unrelated active surge effect as the roll-on-table rider', async () => {
            // Near-miss guard: effect bytes that do not name the rider must leave
            // the nat-20 gate in force — a non-surge cast writes nothing at all.
            seedRuntime({ wildMagicSurgeEffects: [{ effect: 'You glow with wild magic' }] });
            mockDice(11);

            const result = await handle(makeAction(), makePlayerStats({ wildMagicSurgeTable: surgeTable }), 'campaign', 'map');

            // The near-miss keeps the plain gate-miss face (full bytes pinned by
            // the CLA-389 gate sibling) — no modal, no table die, no writes.
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('not a 20');
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
            expect(diceRoller.rollDie).not.toHaveBeenCalled();
        });
    });

    describe('handleTamedSurge', () => {
        it('should return the exhausted info popup and write nothing when uses are exhausted', async () => {
            seedRuntime({ tamedSurgeUses: 0 });

            const result = await handleTamedSurge(makeAction(), makePlayerStats(), 'campaign', 'map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Wild Magic Surge',
                    description: 'Wild Magic Surge has no uses remaining. Recharges after a Long Rest.',
                    automation: { type: 'wild_magic_surge' },
                },
            });
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
            // W13=G12c promotion (G11-a list): exactly one refusal row, zero
            // game-state writes. Exact log-row census (file idiom — no
            // objectContaining slack), full bytes including the frozen stamp.
            expect(logService.addEntry.mock.calls).toEqual([['campaign', {
                type: 'automation',
                automationType: 'wild_magic_surge_refused',
                reason: 'no_uses_remaining',
                characterName: 'TestSorcerer',
                abilityName: 'Wild Magic Surge',
                description: 'Wild Magic Surge refused: no uses remaining (recharges after a Long Rest). Nothing spent.',
                timestamp: NOW,
            }]]);
        });

        it('should open the tamedSurge modal with table passthrough, defaulting to one use when none is recorded', async () => {
            // Nothing recorded for tamedSurgeUses: the default is one use, so the
            // chooser opens rather than the exhausted popup.
            seedRuntime();
            const playerStats = makePlayerStats({ wildMagicSurgeTable: surgeTable });

            const result = await handleTamedSurge(makeAction(), playerStats, 'campaign', 'map');

            expect(result).toEqual({
                type: 'modal',
                modalName: 'wildMagicSurge',
                payload: {
                    featureName: 'Wild Magic Surge',
                    surgeTable,
                    campaignName: 'campaign',
                    playerStats,
                    mode: 'tamedSurge',
                },
            });
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
        });

        it('should refuse loudly with zero writes and no refusal row when the stored use count is corrupt (NaN-GATE FENCE S lane 12)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            seedRuntime({ tamedSurgeUses: 'abc' });

            const result = await handleTamedSurge(makeAction(), makePlayerStats(), 'campaign', 'map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Wild Magic Surge',
                    description: 'Wild Magic Surge could not be used — its stored tamedSurgeUses counter is invalid. Nothing was spent.',
                    automation: { type: 'wild_magic_surge' },
                },
            });
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
            // Developer guard: a corrupt store is NOT an exhaustion face — the
            // exhausted face logs a no_uses_remaining row; this face logs nothing.
            expect(logService.addEntry.mock.calls).toEqual([]);
        });
    });

    describe('onTamedSurgeSelected', () => {
        // The two null faces share one contract — return null, zero writes, no
        // log row — and differ ONLY in the developer guard: the corrupt face
        // (FENCE S lane 13) logs loudly, the exhaustion face stays silent.
        describe.each([
            { label: 'exhausted', seed: { tamedSurgeUses: 0 }, expectConsoleError: false },
            { label: 'corrupt', seed: { tamedSurgeUses: 'abc' }, expectConsoleError: true },
        ])('null face: $label uses', ({ seed, expectConsoleError }) => {
            it('should return null and write nothing', async () => {
                const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
                seedRuntime(seed);

                const result = await onTamedSurgeSelected(makeAction(), makePlayerStats(), 'campaign', { effect: 'Test effect' });

                expect(result).toBeNull();
                if (expectConsoleError) {
                    expect(consoleError).toHaveBeenCalledTimes(1);
                } else {
                    expect(consoleError).not.toHaveBeenCalled();
                }
                // Zero writes: no effect append, no counter spend, no log row.
                expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
                expect(logService.addEntry).not.toHaveBeenCalled();
            });
        });

        it('should spend the default one use when nothing is recorded (NaN-GATE FENCE S lane 13 unset pin)', async () => {
            // Fresh creature: the null→1 default flows — the effect appends and
            // the counter writes 0 (the rules-true unset baseline is preserved).
            seedRuntime();

            const result = await onTamedSurgeSelected(makeAction(), makePlayerStats(), 'campaign', { effect: 'Test effect' });

            expect(result.type).toBe('popup');
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['TestSorcerer', 'wildMagicSurgeEffects', [{ roll: 'tamed', effect: 'Test effect', duration: null, timestamp: NOW }], 'campaign', true],
                ['TestSorcerer', 'tamedSurgeUses', 0, 'campaign', true],
            ]);
        });

        it('should append the tamed effect before decrementing uses, log, and fall back to the tamed automation type', async () => {
            const earlier = { roll: 9, effect: 'Earlier surge', duration: null, timestamp: NOW };
            seedRuntime({ tamedSurgeUses: 2, wildMagicSurgeEffects: [earlier] });

            const first = await onTamedSurgeSelected(makeAction(), makePlayerStats(), 'campaign', { effect: 'Chosen tamed effect' });

            expect(first).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Wild Magic Surge',
                    description: '<b>Wild Magic Surge: Tamed Surge!</b><br/><br/>Chosen tamed effect',
                    automation: { type: 'wild_magic_surge' },
                },
            });

            // Second spend reads the state the first wrote (uses 2 → 1, effect
            // appended) and carries a duration plus a null action.automation.
            const chosen = { roll: 'tamed', effect: 'Chosen tamed effect', duration: null, timestamp: NOW };
            seedRuntime({ tamedSurgeUses: 1, wildMagicSurgeEffects: [earlier, chosen] });

            const second = await onTamedSurgeSelected(
                { name: 'Tamed Surge', automation: null },
                makePlayerStats(),
                'campaign',
                { effect: 'Second tamed effect', duration: '1 round' },
            );

            expect(second).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Tamed Surge',
                    description: '<b>Tamed Surge: Tamed Surge!</b><br/><br/>Second tamed effect',
                    automation: { type: 'wild_magic_tamed' },
                },
            });

            // Cumulative ordered census: append-then-decrement, twice.
            const secondRecord = { roll: 'tamed', effect: 'Second tamed effect', duration: '1 round', timestamp: NOW };
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['TestSorcerer', 'wildMagicSurgeEffects', [earlier, chosen], 'campaign', true],
                ['TestSorcerer', 'tamedSurgeUses', 1, 'campaign', true],
                ['TestSorcerer', 'wildMagicSurgeEffects', [earlier, chosen, secondRecord], 'campaign', true],
                ['TestSorcerer', 'tamedSurgeUses', 0, 'campaign', true],
            ]);
            expect(logService.addEntry.mock.calls).toEqual([
                ['campaign', {
                    type: 'ability_use',
                    characterName: 'TestSorcerer',
                    abilityName: 'Wild Magic Surge',
                    description: 'TestSorcerer used Tamed Surge to select: Chosen tamed effect...',
                    timestamp: NOW,
                }],
                ['campaign', {
                    type: 'ability_use',
                    characterName: 'TestSorcerer',
                    abilityName: 'Tamed Surge',
                    description: 'TestSorcerer used Tamed Surge to select: Second tamed effect...',
                    timestamp: NOW,
                }],
            ]);
        });
    });

    describe('onSurgeSelected', () => {
        it('should append the surge effect, log, and pass duration through (null when the entry has none)', async () => {
            const result = await onSurgeSelected(
                'Wild Magic Surge',
                makePlayerStats(),
                'campaign',
                42,
                { min: 41, max: 44, effect: 'First surge effect', duration: '2 rounds' },
            );

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Wild Magic Surge',
                    description: '<b>Wild Magic Surge: SURGE! (Rolled 42)</b><br/><br/>First surge effect',
                    automation: { type: 'wild_magic_surge' },
                },
            });

            // Re-seed as the first write left it, then re-apply the SAME roll with
            // a different effect: the dedup guard is roll AND effect, so this one
            // appends (and a missing duration normalises to null).
            const firstRecord = { roll: 42, effect: 'First surge effect', duration: '2 rounds', timestamp: NOW };
            seedRuntime({ wildMagicSurgeEffects: [firstRecord] });

            const second = await onSurgeSelected(
                'Wild Magic Surge',
                makePlayerStats(),
                'campaign',
                42,
                { min: 41, max: 44, effect: 'Second surge effect' },
            );

            expect(second).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Wild Magic Surge',
                    description: '<b>Wild Magic Surge: SURGE! (Rolled 42)</b><br/><br/>Second surge effect',
                    automation: { type: 'wild_magic_surge' },
                },
            });

            const secondRecord = { roll: 42, effect: 'Second surge effect', duration: null, timestamp: NOW };
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['TestSorcerer', 'wildMagicSurgeEffects', [firstRecord], 'campaign', true],
                ['TestSorcerer', 'wildMagicSurgeEffects', [firstRecord, secondRecord], 'campaign', true],
            ]);
            expect(logService.addEntry.mock.calls).toEqual([
                ['campaign', {
                    type: 'ability_use',
                    characterName: 'TestSorcerer',
                    abilityName: 'Wild Magic Surge',
                    description: 'TestSorcerer triggered Wild Magic Surge (42): First surge effect',
                    timestamp: NOW,
                }],
                ['campaign', {
                    type: 'ability_use',
                    characterName: 'TestSorcerer',
                    abilityName: 'Wild Magic Surge',
                    description: 'TestSorcerer triggered Wild Magic Surge (42): Second surge effect',
                    timestamp: NOW,
                }],
            ]);
        });

        it('should return null and write nothing when the same roll and effect are already applied', async () => {
            seedRuntime({
                wildMagicSurgeEffects: [{ roll: 42, effect: 'Test surge effect', duration: null, timestamp: NOW }],
            });

            const result = await onSurgeSelected(
                'Wild Magic Surge',
                makePlayerStats(),
                'campaign',
                42,
                { min: 41, max: 44, effect: 'Test surge effect' },
            );

            expect(result).toBeNull();
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
            expect(logService.addEntry).not.toHaveBeenCalled();
        });
    });

    describe('handleFeatsOfChaos', () => {
        // W13=A (fixpass#501): the zero-uses popup now writes the fleet refusal
        // row — pin flipped from addEntry-not-called to the file's exact
        // log-row census idiom (sibling: handleTamedSurge's exhausted test).
        it('should return the exhausted info popup and write exactly one refusal row when uses are exhausted', async () => {
            seedRuntime({ featsOfChaosUses: 0 });

            const result = await handleFeatsOfChaos(makeFoCAction(), makePlayerStats(), 'campaign', 'map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Feats of Chaos',
                    description: 'Feats of Chaos has no uses remaining. Must cast Sorcerer spell with spell slot or finish Long Rest to recharge.',
                    automation: { type: 'feats_of_chaos' },
                },
            });
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
            expect(logService.addEntry.mock.calls).toEqual([['campaign', {
                type: 'automation',
                automationType: 'feats_of_chaos_refused',
                reason: 'no_uses_remaining',
                characterName: 'TestSorcerer',
                abilityName: 'Feats of Chaos',
                description: 'Feats of Chaos refused: no uses remaining (recharges by casting a Sorcerer spell with a spell slot or finishing a Long Rest). Nothing spent.',
                timestamp: NOW,
            }]]);
        });

        it('should refuse loudly with zero writes and no refusal row when the stored use count is corrupt (NaN-GATE FENCE S lane 14)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            seedRuntime({ featsOfChaosUses: 'abc' });

            const result = await handleFeatsOfChaos(makeFoCAction(), makePlayerStats(), 'campaign', 'map');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Feats of Chaos',
                    description: 'Feats of Chaos could not be used — its stored featsOfChaosUses counter is invalid. Nothing was spent.',
                    automation: { type: 'feats_of_chaos' },
                },
            });
            expect(consoleError).toHaveBeenCalledTimes(1);
            // Zero writes: no uses spend, no active flag. Developer guard: a
            // corrupt store is NOT an exhaustion face — the exhausted face logs
            // a feats_of_chaos_refused row; this face logs nothing.
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
            expect(logService.addEntry.mock.calls).toEqual([]);
        });

        it('should decrement a recorded use and arm the feature, defaulting to one use when none is recorded', async () => {
            seedRuntime({ featsOfChaosUses: 2 });

            const first = await handleFeatsOfChaos(makeFoCAction(), makePlayerStats(), 'campaign', 'map');

            expect(first).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Feats of Chaos',
                    description: '<b>Advantage on next D20 test.</b><br/>Next Sorcerer spell cast with spell slot will trigger a Wild Magic Surge and recharge this feature.',
                    automation: { type: 'feats_of_chaos' },
                },
            });

            // Fresh sheet (nothing recorded): the default is one use, spent to 0.
            seedRuntime();

            const second = await handleFeatsOfChaos(makeFoCAction(), makePlayerStats(), 'campaign', 'map');

            // The popup is state-independent — same full shape on the default lane.
            expect(second).toEqual(first);

            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([
                ['TestSorcerer', 'featsOfChaosUses', 1, 'campaign', true],
                ['TestSorcerer', 'featsOfChaosActive', true, 'campaign', true],
                ['TestSorcerer', 'featsOfChaosUses', 0, 'campaign', true],
                ['TestSorcerer', 'featsOfChaosActive', true, 'campaign', true],
            ]);
            expect(logService.addEntry.mock.calls).toEqual([
                ['campaign', {
                    type: 'ability_use',
                    characterName: 'TestSorcerer',
                    abilityName: 'Feats of Chaos',
                    description: 'TestSorcerer activated Feats of Chaos: Advantage on next D20 test.',
                    timestamp: NOW,
                }],
                ['campaign', {
                    type: 'ability_use',
                    characterName: 'TestSorcerer',
                    abilityName: 'Feats of Chaos',
                    description: 'TestSorcerer activated Feats of Chaos: Advantage on next D20 test.',
                    timestamp: NOW,
                }],
            ]);
        });
    });

    describe('onFeatsOfChaosConsume', () => {
        describe.each([
            {
                label: 'a recorded use',
                seed: { featsOfChaosUses: 2 },
                expectedWrites: [
                    ['TestSorcerer', 'featsOfChaosUses', 1, 'campaign', true],
                    ['TestSorcerer', 'featsOfChaosActive', false, 'campaign', true],
                ],
            },
            {
                label: 'exhausted',
                seed: { featsOfChaosUses: 0 },
                // 0 fails the `> 0` spend guard, so the only commit is the
                // deactivation — never a negative use count.
                expectedWrites: [
                    ['TestSorcerer', 'featsOfChaosActive', false, 'campaign', true],
                ],
            },
        ])('consume with $label uses', ({ seed, expectedWrites }) => {
            it('should consume the remaining use, deactivate the feature, and log no row', async () => {
                seedRuntime(seed);

                const result = await onFeatsOfChaosConsume(makeAction(), makePlayerStats(), 'campaign', 'map');

                expect(result).toEqual({ featsOfChaosConsumed: true });
                expect(runtimeState.setRuntimeValue.mock.calls).toEqual(expectedWrites);
                // The consume leg is silent — no campaign log row on either face.
                expect(logService.addEntry).not.toHaveBeenCalled();
            });
        });

        // NaN-GATE FENCE-S ADDENDUM (owner ruling 2026-12-19; surfaced by the
        // fixpass#846 census): the garbage-string cell used to pin the FAIL-OPEN
        // consume — NaN failed the `> 0` spend guard (no spend write) but the
        // leg still cleared featsOfChaosActive and returned consumed: the player
        // lost the feature for free and the corrupt value silently survived.
        // The pin flips with the guard: the corrupt face refuses loudly, consumes
        // nothing, and LEAVES the corrupt bucket in place (zero writes — the
        // guard idiom never repairs).
        it('should refuse loudly with zero writes when the stored use count is corrupt — nothing consumed, corrupt value left in place', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            seedRuntime({ featsOfChaosUses: 'not-a-number' });

            const result = await onFeatsOfChaosConsume(makeAction(), makePlayerStats(), 'campaign', 'map');

            expect(result).toEqual({ featsOfChaosConsumed: false });
            expect(consoleError).toHaveBeenCalledTimes(1);
            // Zero writes: no uses spend, no active-flag clear — the feature
            // survives and the corrupt bucket is left for the GM. Developer
            // guard: no log rows on this face.
            expect(runtimeState.setRuntimeValue.mock.calls).toEqual([]);
            expect(logService.addEntry.mock.calls).toEqual([]);
        });
    });
});
