// @maintained-by-ai 2026-10-15
// Know Your Enemy (CLA-286): popup composition, superiority-dice accounting
// (knowEnemy owns uses_max reading on the maneuver-attack lane), round-keyed
// relentless latch, and target→IRV display glue. IRV schema resolution itself
// is covered canonically in monsterIrvUtils.test.js — only the display glue
// is tested here. Popup strings use toContain tolerance; full-string pins for
// the shared no-dice warning live in combatSuperiorityUtils.test.js.
// S272 (2026-12-23): the 2024 free face is the BOOK's constant d8 — "roll 1d8"
// (2024/classes.json lv15 row + book mirrors), never the superiority-die pool
// size (d10 lv10 / d12 lv18). Pinned strongest-form: exact '1d8' roll
// assertion + the expression path NOT consulted.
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

function makePlayerWithRelentless(overrides = {}) {
    return makePlayerStats({
        automation: {
            passives: [
                { type: 'passive_rule', effect: 'relentless' },
            ],
        },
        ...overrides,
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
            // S262 (refusal-row family closure): the genuine dice-exhaustion
            // gate now carries the fleet W13=A row (token 'no_dice_remaining'
            // REUSED) before the unchanged popup. Flip the old not-called pin
            // to the exact row. (The corrupt-bucket guard above stays
            // console-only — a corrupt store is NOT a refusal row.)
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'know_enemy_refused',
                reason: 'no_dice_remaining',
                characterName: 'TestFighter',
                abilityName: 'Know Enemy',
                description: 'Know Enemy refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
                timestamp: expect.any(Number),
            });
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
            rollExpression.mockReturnValue({ total: 4, rolls: [4] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Expend 1 Superiority Die');
            // S272: the free face is the BOOK's constant d8 — never the pool die.
            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(result.payload.description).toContain('Rolled d8 for 4');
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
            // S262 (refusal-row family closure): a Relentless holder who already
            // spent the free d8 this round and has 0 pool dice is a genuine
            // exhaustion denial — the gate now carries the fleet W13=A row
            // (token 'no_dice_remaining' REUSED). Flip the old not-called pin.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'know_enemy_refused',
                reason: 'no_dice_remaining',
                characterName: 'TestFighter',
                abilityName: 'Know Enemy',
                description: 'Know Enemy refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        // ── S261 ruleset split: the free-d8 latch is the 2024 face ONLY ─────
        // A 5e Battle Master's Relentless is the 2014 initiative-time pool
        // regain (useInitiativeEffects regainRelentlessDie), never a free roll
        // at press: at 0 dice the exhaustion gate REFUSES — no free-d8 rescue,
        // no latch stamp, zero writes (the S262 refusal row rides the gate).
        it('refuses a 5e character at 0 dice — no free-d8 rescue, zero writes (S261)', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)  // superiorityDice
                .mockReturnValueOnce(null); // relentlessUsedRound — never used
            getCurrentCombatRound.mockReturnValue(3);

            const result = await handle(makeAction(), makePlayerWithRelentless({ rules: '5e' }), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No Superiority Dice remaining');
            expect(result.payload.description).not.toContain('Relentless');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'know_enemy_refused',
                reason: 'no_dice_remaining',
                characterName: 'TestFighter',
                abilityName: 'Know Enemy',
                description: 'Know Enemy refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        it('a stale latch stamp cannot rescue a 5e character at 0 dice (S261)', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)  // superiorityDice
                .mockReturnValueOnce({ round: 2, activeCreature: 'TestFighter' }); // stale stamp — grants a 2024 free roll
            getCurrentCombatRound.mockReturnValue(3);

            const result = await handle(makeAction(), makePlayerWithRelentless({ rules: '5e' }), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No Superiority Dice remaining');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
        });

        it('allows relentless in a new round and re-arms at the new round', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)  // superiorityDice
                .mockReturnValueOnce({ round: 2, activeCreature: 'TestFighter' }); // relentlessUsedRound — latched last round
            getCurrentCombatRound.mockReturnValue(5);
            rollExpression.mockReturnValue({ total: 4, rolls: [4] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            // S272: the re-armed free use is the constant d8 face.
            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(result.payload.description).toContain('Rolled d8 for 4');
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

        // S272 (CLA-286 family alignment): the free face is the BOOK's constant
        // d8 — an authored `dieExpression` NEVER rides it (the canonical
        // combatSuperiorityUtils free branch ignores the maneuver's face the
        // same way). Strongest form: author a face and pin the roll still goes
        // '1d8' — the expression path is not consulted at all.
        it('free face ignores an authored dieExpression — the constant d8 governs (S272)', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)
                .mockReturnValueOnce(null);
            getCurrentCombatRound.mockReturnValue(1);
            rollExpression.mockReturnValue({ total: 3, rolls: [3] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(
                makeAction({ automation: { dieExpression: '1d4' } }),
                makePlayerWithRelentless(),
                'test-campaign',
                null
            );

            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(rollExpression).not.toHaveBeenCalledWith('1d4');
            // The face is a constant literal — the data-derived expression path
            // stays uncalled (evaluateAutoExpression is not even imported).
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            // #29 (owner ruling 2026-12-20 W-LOGFAMILY): die-size slot = the
            // actual die (d8 — the constant face), value slot = the roll (3).
            expect(result.payload.description).toContain('Rolled d8 for 3');
            // The LOG copy site rides the same law: "free d8 die", never "free d4 die".
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                description: expect.stringContaining('(Relentless - free d8 die)'),
            }));
        });

        // S272: with no authored dieExpression the free face is STILL the
        // constant d8 — the 'superiority_die' pool token is never consulted
        // (the pre-S272 bytes resolved the pool face here: d10 at lv10+).
        it('free face is the constant d8 with no dieExpression — the pool token is never consulted (S272)', async () => {
            getRuntimeValue
                .mockReturnValueOnce(0)
                .mockReturnValueOnce(null);
            getCurrentCombatRound.mockReturnValue(1);
            rollExpression.mockReturnValue({ total: 2, rolls: [2] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            // #29: die-size slot = the actual die (d8 — the constant face),
            // value slot = the roll (2).
            expect(result.payload.description).toContain('Rolled d8 for 2');
        });

        // S272 B7 honest-pin record (the canonical's own precedent, verbatim
        // shape: combatSuperiorityUtils.test.js "no mock-only pin of dead code
        // remains"): the two pre-fix pins below were DELETED WITH the guard
        // they pinned. They asserted the A14-wave validate-first refusal on a
        // DATA-derived face (the pool token / an authored dieExpression could
        // hand rollExpression an unparseable face → null → loud refusal, zero
        // writes). The free face is now the constant literal '1d8', and
        // diceRoller's parse contract always resolves it ({count:1, sides:8} —
        // the d0/junk null class is unreachable), so rollExpression('1d8') can
        // never return null and the guard + null-refusal leg + the caller's
        // `spend == null` popup were dead on this face (the canonical's own
        // B7 note: "the formula is the constant literal '1d8' — always
        // parseable … A13's guard applies to the DATA-derived face … only").
        // The A13/A14 guard law still governs DATA-derived faces — and this
        // handler's PAID leg rolls no die at all (Know Your Enemy expends the
        // die, it never adds its value). The strongest-form replacement pins
        // ride in the two S272 tests above: the exact '1d8' roll assertion +
        // the expression path NOT consulted (authored AND absent faces).
    });
});
