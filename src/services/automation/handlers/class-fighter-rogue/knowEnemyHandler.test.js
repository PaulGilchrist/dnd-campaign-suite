// @maintained-by-ai 2026-10-15
// Know Your Enemy (CLA-286): popup composition, superiority-dice accounting
// (knowEnemy owns uses_max reading on the maneuver-attack lane), round-keyed
// relentless latch, and target→IRV display glue. IRV schema resolution itself
// is covered canonically in monsterIrvUtils.test.js — only the display glue
// is tested here. Popup strings use toContain tolerance; full-string pins for
// the shared no-dice warning live in combatSuperiorityUtils.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './knowEnemyHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { getMonsterData } = await import('../../../../services/npcs/monsterUtils.js');
const { getCombatContext, getTargetFromAttacker } = await import('../../../../services/rules/combat/damageUtils.js');
const { addEntry } = await import('../../../ui/logService.js');
const { evaluateAutoExpression } = await import('../../../combat/automation/automationService.js');
const { rollExpression } = await import('../../../../services/dice/diceRoller.js');
const { getCurrentCombatRound } = await import('../../../../services/encounters/combatData.js');

beforeEach(() => {
    vi.clearAllMocks();
});

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestFighter',
        level: 5,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Know Enemy',
        automation: {
            type: 'know_enemy',
            uses_max: 4,
            range: '30 ft',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerWithRelentless() {
    return makePlayerStats({
        automation: {
            passives: [
                { type: 'passive_rule', effect: 'relentless' },
            ],
        },
    });
}

describe('knowEnemyHandler', () => {
    describe('superiority dice checks', () => {
        it('returns error popup when no superiority dice remaining', async () => {
            getRuntimeValue.mockReturnValue(0);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Know Enemy');
            expect(result.payload.description).toContain('No Superiority Dice remaining');
            expect(result.payload.automation).toEqual(makeAction().automation);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        // ── Corrupt superiority-dice bucket (validate-first, NaN-GATE family face) ───
        // fixpass#18 idiom (revivificationHandler run2#1831 precedent): `Number()`
        // coercion turns a non-numeric bucket into NaN, `NaN <= 0` is FALSE — pre-fix
        // the gate PASSED and spendSuperiorityOrRelentless wrote NaN into the
        // runtime store (both the relentless and plain-decrement legs).
        // Validate-first: loud console.error, the exhaustion popup, ZERO writes, no
        // refusal-log row (a corrupt store is NOT a W13 row). Finite faces untouched.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses loudly with zero writes when superiorityDice is %s', async (_label, corrupt) => {
            getRuntimeValue.mockReturnValue(corrupt);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Know Enemy',
                        description: 'Know Enemy: No Superiority Dice remaining. Recharges on a Short or Long Rest.',
                        automation: makeAction().automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[knowEnemyHandler] Refusing Superiority Dice spend — bucket is not a finite number (corrupt stored bucket or corrupt uses_max):',
                    'TestFighter', { usesKey: 'superiorityDice', storedUses: corrupt, defaultMax: 4 },
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(rollExpression).not.toHaveBeenCalled();
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
                // The guard short-circuits before the combat-context read.
                expect(getCombatContext).not.toHaveBeenCalled();
                // A corrupt store is NOT a W13 refusal row — no campaign-log row.
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // Digest #25 absent-stored DIVERGENT face (SESSION 29 wave-77 ruling):
        // the it.each above corrupts the STORED bucket (the two-operand
        // presence form's first operand is TRUE there). Here the stored bucket
        // is ABSENT (first operand FALSE) — the corrupt defaultMax leg
        // (auto.uses_max || 4, raw unwrapped — 'abc' survives the `||`) flows
        // into currentUses the same way → not finite → `NaN/'abc' <= 0` FALSE
        // → the gate would PASS → spendSuperiorityOrRelentless would write NaN
        // into the runtime store. The single-operand guard validates the
        // resolved counter REGARDLESS of stored presence.
        it('corrupt uses_max + ABSENT stored bucket refuses loudly with zero writes (wave-77 absent-stored ruling, digest #25)', async () => {
            getRuntimeValue.mockReturnValue(null); // stored ABSENT
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    makeAction({ automation: { uses_max: 'abc' } }),
                    makePlayerStats(),
                    'test-campaign',
                    null,
                );

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Know Enemy',
                        description: 'Know Enemy: No Superiority Dice remaining. Recharges on a Short or Long Rest.',
                        automation: makeAction({ automation: { uses_max: 'abc' } }).automation,
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[knowEnemyHandler] Refusing Superiority Dice spend — bucket is not a finite number (corrupt stored bucket or corrupt uses_max):',
                    'TestFighter', { usesKey: 'superiorityDice', storedUses: null, defaultMax: 'abc' },
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(rollExpression).not.toHaveBeenCalled();
                expect(evaluateAutoExpression).not.toHaveBeenCalled();
                // The guard short-circuits before the combat-context read.
                expect(getCombatContext).not.toHaveBeenCalled();
                // A corrupt pool is NOT a W13 refusal row — no campaign-log row.
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('finite coercion faces are untouched: a numeric-string bucket still decrements by one, silently', async () => {
            // The guard checks FINITENESS, not typeof — '1' coerces finite and must
            // ride the historical path exactly (no over-refusal).
            getRuntimeValue.mockReturnValue('1');
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

                expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 0, 'test-campaign');
                expect(consoleErrorSpy).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('proceeds when 1 superiority die available', async () => {
            getRuntimeValue.mockReturnValue(1);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Know Enemy');
            expect(result.payload.description).toContain('Expend 1 Superiority Die');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                0,
                'test-campaign'
            );
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestFighter',
                abilityName: 'Know Enemy',
            }));
        });

        it('uses uses_max from action when stored value is null', async () => {
            getRuntimeValue.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Expend 1 Superiority Die');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                3,
                'test-campaign'
            );
        });

        it('uses custom uses_max when stored value is null', async () => {
            getRuntimeValue.mockReturnValue(null);

            await handle(
                makeAction({ automation: { uses_max: 6 } }),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                5,
                'test-campaign'
            );
        });

        it('defaults uses_max to 4 and range to 30 ft when automation omits them', async () => {
            getRuntimeValue.mockReturnValue(null);
            getCombatContext.mockResolvedValue(null);

            const result = await handle(
                { name: 'Know Enemy', automation: { type: 'know_enemy' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                3,
                'test-campaign'
            );
            expect(result.payload.description).toContain('Range: 30 ft');
        });
    });

    describe('target lookup and IRV display glue', () => {
        it('looks up monster data for combat target and renders IRV lines (2024 damage_* schema)', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue({});
            getTargetFromAttacker.mockReturnValue({ name: 'Adult Blue Dracolich' });
            // Real monsters.json 2024-batch shape (only 118/605 monsters use damage_* keys)
            getMonsterData.mockResolvedValue({
                name: 'Adult Blue Dracolich',
                damage_immunities: ['lightning', 'poison'],
                damage_resistances: ['necrotic'],
                damage_vulnerabilities: [],
                condition_immunities: ['charmed', 'exhaustion', 'frightened', 'paralyzed', 'poisoned'],
                resistances: null,
                vulnerabilities: null,
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', 'test-map');

            expect(getMonsterData).toHaveBeenCalledWith('Adult Blue Dracolich', null);
            expect(result.payload.description).toContain('Target: Adult Blue Dracolich');
            expect(result.payload.description).toContain('Immunities: lightning, poison');
            expect(result.payload.description).toContain('Resistances: necrotic');
            expect(result.payload.description).toContain('Condition Immunities: charmed, exhaustion, frightened, paralyzed, poisoned');
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestFighter',
                abilityName: 'Know Enemy',
                description: expect.stringContaining('Know Your Enemy used by TestFighter against Adult Blue Dracolich'),
            }));
        });

        it('handles target not in combat', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.payload.description).toContain('Target: None (not in combat)');
            expect(result.payload.description).toContain('No monster data found for target');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                2,
                'test-campaign'
            );
        });

        it('handles combat context existing but no target found', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue({});
            getTargetFromAttacker.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.payload.description).toContain('Target: None (not in combat)');
            expect(result.payload.description).toContain('No monster data found for target');
        });

        it('handles monster data lookup returning null', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue({});
            getTargetFromAttacker.mockReturnValue({ name: 'PlayerCharacter' });
            getMonsterData.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', 'test-map');

            expect(result.payload.description).toContain('No monster data found for target');
            expect(result.payload.description).toContain('player character');
        });

        it('handles monster with no IRV data', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue({});
            getTargetFromAttacker.mockReturnValue({ name: 'Human' });
            getMonsterData.mockResolvedValue({
                name: 'Human',
                damage_immunities: [],
                damage_resistances: [],
                damage_vulnerabilities: [],
                condition_immunities: [],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', 'test-map');

            expect(result.payload.description).toContain(
                'No immunities, resistances, vulnerabilities, or condition immunities.'
            );
        });

        it('handles combat context error and still expends dice', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockRejectedValueOnce(new Error('fail'));

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.payload.description).toContain('Target: None (not in combat)');
            expect(result.payload.description).toContain('No monster data found for target');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                2,
                'test-campaign'
            );
        });

        it('handles monster data lookup rejection', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue({});
            getTargetFromAttacker.mockReturnValue({ name: 'MysteryCreature' });
            getMonsterData.mockRejectedValueOnce(new Error('not found'));

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', 'test-map');

            expect(result.payload.description).toContain('Target: MysteryCreature');
            expect(result.payload.description).toContain('No monster data found for target');
            expect(result.payload.description).toContain('player character');
        });

        it('uses custom range when provided', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue(null);

            const result = await handle(
                makeAction({ automation: { range: '60 ft' } }),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.payload.description).toContain('Range: 60 ft');
        });

        it('handles playerStats without automation property', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), { name: 'TestFighter' }, 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Expend 1 Superiority Die');
        });
    });

    describe('edge cases', () => {
        it('throws when automation is null', async () => {
            await expect(
                handle({ name: 'Know Enemy', automation: null }, makePlayerStats(), 'test-campaign', null)
            ).rejects.toThrow();
        });

        it('handles addEntry rejection gracefully', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue(null);
            addEntry.mockRejectedValueOnce(new Error('log failed'));

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.name).toBe('Know Enemy');
        });
    });

    describe('relentless feature', () => {
        it('does not use relentless when superiority dice are available', async () => {
            getRuntimeValue
                .mockReturnValueOnce(1)
                .mockReturnValueOnce(null);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Expend 1 Superiority Die');
            expect(result.payload.description).not.toContain('Relentless');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                0,
                'test-campaign'
            );
            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                'TestFighter',
                'relentlessUsedRound',
                expect.any(Object),
                'test-campaign'
            );
        });

        it('detects relentless passive when latch is empty and arms the latch', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)   // superiorityDice
                .mockReturnValueOnce(null); // relentlessUsedRound — never used
            getCurrentCombatRound.mockReturnValue(3);
            evaluateAutoExpression.mockReturnValue(4);
            rollExpression.mockReturnValue({ total: 4, rolls: [4] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Expend 1 Superiority Die');
            expect(result.payload.description).toContain('Rolled d4 for 4');
            expect(result.payload.description).toContain('(Relentless)');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'relentlessUsedRound',
                { round: 3, activeCreature: 'TestFighter' },
                'test-campaign'
            );
            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                expect.any(Number),
                'test-campaign'
            );
        });

        it('does not allow relentless more than once per round', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)  // superiorityDice
                .mockReturnValueOnce({ round: 3, activeCreature: 'TestFighter' }); // relentlessUsedRound — already spent this round
            getCurrentCombatRound.mockReturnValue(3);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No Superiority Dice remaining');
            expect(result.payload.description).not.toContain('Relentless');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('allows relentless in a new round and re-arms at the new round', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)  // superiorityDice
                .mockReturnValueOnce({ round: 2, activeCreature: 'TestFighter' }); // relentlessUsedRound — latched last round
            getCurrentCombatRound.mockReturnValue(5);
            evaluateAutoExpression.mockReturnValue(4);
            rollExpression.mockReturnValue({ total: 4, rolls: [4] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Rolled d4 for 4');
            expect(result.payload.description).toContain('(Relentless)');
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'relentlessUsedRound',
                { round: 5, activeCreature: 'TestFighter' },
                'test-campaign'
            );
            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                expect.any(Number),
                'test-campaign'
            );
        });

        it('uses dieExpression from action when available for relentless', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)
                .mockReturnValueOnce(null);
            getCurrentCombatRound.mockReturnValue(1);
            evaluateAutoExpression.mockReturnValue(4);
            rollExpression.mockReturnValue({ total: 3, rolls: [3] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(
                makeAction({ automation: { dieExpression: '1d4' } }),
                makePlayerWithRelentless(),
                'test-campaign',
                null
            );

            expect(evaluateAutoExpression).toHaveBeenCalledWith('1d4', expect.any(Object));
            expect(rollExpression).toHaveBeenCalledWith('1d4');
            // #29 (owner ruling 2026-12-20 W-LOGFAMILY): die-size slot = the
            // actual die (d4 — the evaluated face), value slot = the roll (3).
            // The pre-fix bytes put the roll value in BOTH slots ("Rolled d3 for 3").
            expect(result.payload.description).toContain('Rolled d4 for 3');
            // The LOG copy site rides the same law (the campaign-log twin of the
            // popup face — previously unpinned): "free d4 die", never "free d3 die".
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                description: expect.stringContaining('(Relentless - free d4 die)'),
            }));
        });

        it('falls back to superiority_die when no dieExpression for relentless', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)
                .mockReturnValueOnce(null);
            getCurrentCombatRound.mockReturnValue(1);
            evaluateAutoExpression.mockReturnValue(4);
            rollExpression.mockReturnValue({ total: 2, rolls: [2] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(evaluateAutoExpression).toHaveBeenCalledWith('superiority_die', expect.any(Object));
            expect(rollExpression).toHaveBeenCalledWith('1d4');
            // #29: die-size slot = the actual die (d4 — the resolved
            // 'superiority_die' face), value slot = the roll (2).
            expect(result.payload.description).toContain('Rolled d4 for 2');
        });

        // No-fallback law (B5-13 family / charter Class A — A14 roll-tail residual
        // wave, the A13 combatSuperiorityUtils rollManeuverDie guard (the IDENTICAL
        // `1d<face>` + `|| dieSize` shape) + the A8 rollProtectiveFieldDie guard as
        // template): this pin previously asserted the fabrication tail — a null
        // roll made `relentlessRoll?.total || superiorityDieSize` substitute the
        // die size (4) as the roll value, and the fabricated value paid the popup +
        // campaign log ("Rolled d4 for 4" claiming a roll that never happened). The
        // tail is gone: the roll IS attempted — its RESULT is what gets refused —
        // and the helper returns null BEFORE the latch write; handle()'s
        // defect-naming popup is the terminal surface: zero writes, no log row.
        it('refuses when the relentless die roll returns no result — loud error, roll attempted, zero writes', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)
                .mockReturnValueOnce(null);
            getCurrentCombatRound.mockReturnValue(1);
            evaluateAutoExpression.mockReturnValue(4);
            rollExpression.mockReturnValue(null);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[knowEnemyHandler] relentless die roll returned no valid result — refusing to fabricate a roll value:',
                    4,
                    null,
                );
                // Attempted-roll discrimination: the roll WAS attempted — its
                // result is what gets refused.
                expect(rollExpression).toHaveBeenCalledWith('1d4');
                // The defect-naming refusal popup — never a fabricated "Rolled d4 for 4".
                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.name).toBe('Know Enemy');
                expect(result.payload.description).toContain('could not be used');
                expect(result.payload.description).toContain('Nothing was spent');
                expect(result.payload.description).not.toContain('Rolled');
                // Zero writes: no latch stamp, no bucket decrement, no log row.
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
                // The refusal lands before the combat-context read.
                expect(getCombatContext).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // Data-derived corrupt-face producibility (A14 trace): an authored
        // `dieExpression` rides evaluateAutoExpression verbatim (a dice-notation
        // string like '2d8' is returned unevaluated — as is garbage, after its
        // warn), and `1d2d8` fails the parse contract's integer-sides
        // requirement → a null roll. The roll is attempted ON the corrupt face;
        // its null result is refused — the die face never pays.
        it('refuses when an authored dieExpression produces an unparseable roll face', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)
                .mockReturnValueOnce(null);
            getCurrentCombatRound.mockReturnValue(1);
            evaluateAutoExpression.mockReturnValue('2d8');
            rollExpression.mockReturnValue(null);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    makeAction({ automation: { dieExpression: '2d8' } }),
                    makePlayerWithRelentless(),
                    'test-campaign',
                    null
                );

                expect(evaluateAutoExpression).toHaveBeenCalledWith('2d8', expect.any(Object));
                expect(rollExpression).toHaveBeenCalledWith('1d2d8');
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[knowEnemyHandler] relentless die roll returned no valid result — refusing to fabricate a roll value:',
                    '2d8',
                    null,
                );
                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('could not be used');
                expect(result.payload.description).not.toContain('Rolled');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });
});
