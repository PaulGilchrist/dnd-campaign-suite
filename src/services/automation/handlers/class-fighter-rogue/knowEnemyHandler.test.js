// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Know Your Enemy (CLA-286): popup composition, superiority-dice accounting
// (this handler owns uses_max reading on the maneuver-attack lane), the
// validate-first corrupt-bucket guard (fixpass#18 NaN-GATE family, incl. the
// wave-77 absent-stored face), the round-keyed Relentless free-d8 latch
// (2024 face ONLY — S261 ruleset split), and target→IRV display glue.
// IRV schema resolution is covered canonically in monsterIrvUtils.test.js;
// the shared refusal-row shape is pinned in refusalLog.test.js — one full-
// string instance rides the exhaustion-gate test below.
// S272: the 2024 free face is the BOOK's constant d8 — "roll 1d8"
// (2024/classes.json lv15 row), never the superiority-die pool size.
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

// Real merge: the trailing spread must not clobber the merged automation
// defaults (a previous shape shadowed the merge with the raw override).
function makeAction(overrides = {}) {
    const { automation: automationOverrides = {}, ...rest } = overrides;
    return {
        name: 'Know Enemy',
        automation: {
            type: 'know_enemy',
            uses_max: 4,
            range: '30 ft',
            ...automationOverrides,
        },
        ...rest,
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
    describe('superiority-dice gate', () => {
        it('refuses with the exhaustion popup and the full W13=A refusal row when no dice remain', async () => {
            getRuntimeValue.mockReturnValue(0);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Know Enemy');
            expect(result.payload.description).toContain('No Superiority Dice remaining');
            expect(result.payload.automation).toEqual(makeAction().automation);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // The one full-string refusal-row instance: the row shape is pinned
            // canonically in refusalLog.test.js; this handler's W13=A row
            // (token 'no_dice_remaining' REUSED, fleet dice-exhaustion canon)
            // rides the gate before the unchanged popup.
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

        // Validate-first corrupt-bucket guard (fixpass#18 NaN-GATE family):
        // a non-finite bucket coerces through Number() and `NaN <= 0` is
        // FALSE — pre-fix the gate PASSED and spendSuperiorityOrRelentless
        // wrote NaN into the runtime store. Now: loud console.error, the
        // exhaustion popup, ZERO writes, no refusal row (a corrupt store is
        // NOT a W13 row). 'abc' covers the string→NaN coercion face,
        // Infinity the non-finite face; finite faces are untouched (below).
        it.each([
            ['a non-numeric string', 'abc'],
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

        // Wave-77 absent-stored face (digest #25): the corrupt value rides the
        // DEFAULT leg — stored bucket ABSENT, so `auto.uses_max || 4` (raw
        // unwrapped) flows into currentUses. The single-operand guard validates
        // the resolved counter regardless of stored presence.
        it('refuses loudly when a corrupt uses_max flows through an ABSENT stored bucket', async () => {
            getRuntimeValue.mockReturnValue(null); // stored ABSENT
            const action = makeAction({ automation: { uses_max: 'abc' } });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(action, makePlayerStats(), 'test-campaign', null);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Know Enemy',
                        description: 'Know Enemy: No Superiority Dice remaining. Recharges on a Short or Long Rest.',
                        automation: action.automation,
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
                expect(getCombatContext).not.toHaveBeenCalled();
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('spends one and logs the use from a numeric-string bucket — finite coercion never trips the guard', async () => {
            // The guard checks FINITENESS, not typeof: '1' coerces finite and
            // must ride the historical path exactly (no over-refusal).
            getRuntimeValue.mockReturnValue('1');
            getCombatContext.mockResolvedValue(null);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('Expend 1 Superiority Die');
                expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 0, 'test-campaign');
                expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                    type: 'ability_use',
                    characterName: 'TestFighter',
                    abilityName: 'Know Enemy',
                }));
                expect(consoleErrorSpy).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        it('honors a custom uses_max and a custom range when the stored bucket is absent', async () => {
            getRuntimeValue.mockReturnValue(null);
            getCombatContext.mockResolvedValue(null);

            const result = await handle(
                makeAction({ automation: { uses_max: 6, range: '60 ft' } }),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 5, 'test-campaign');
            expect(result.payload.description).toContain('Range: 60 ft');
        });

        it('defaults uses_max to 4 and range to 30 ft when the automation omits them', async () => {
            getRuntimeValue.mockReturnValue(null);
            getCombatContext.mockResolvedValue(null);

            const result = await handle(
                { name: 'Know Enemy', automation: { type: 'know_enemy' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');
            expect(result.payload.description).toContain('Range: 30 ft');
        });
    });

    describe('target lookup and IRV display glue', () => {
        it('renders IRV lines from the 2024 damage_* monster schema and logs the use', async () => {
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

        // Any unresolvable target converges on the same honest popup — and the
        // die is STILL spent (the information is lost, not the resource).
        it.each([
            ['no combat context exists', () => { getCombatContext.mockResolvedValue(null); }],
            ['the attacker is not in the combat context', () => {
                getCombatContext.mockResolvedValue({});
                getTargetFromAttacker.mockReturnValue(null);
            }],
            ['the combat context lookup fails', () => { getCombatContext.mockRejectedValueOnce(new Error('fail')); }],
        ])('shows "None (not in combat)" and still spends the die when %s', async (_label, setup) => {
            getRuntimeValue.mockReturnValue(3);
            setup();

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

            expect(result.payload.description).toContain('Target: None (not in combat)');
            expect(result.payload.description).toContain('No monster data found for target');
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 2, 'test-campaign');
        });

        it.each([
            ['monster data lookup returns null', () => { getMonsterData.mockResolvedValue(null); }],
            ['monster data lookup fails', () => { getMonsterData.mockRejectedValueOnce(new Error('not found')); }],
        ])('names the target and shows the player-character hint when %s', async (_label, setup) => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue({});
            getTargetFromAttacker.mockReturnValue({ name: 'MysteryCreature' });
            setup();

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', 'test-map');

            expect(result.payload.description).toContain('Target: MysteryCreature');
            expect(result.payload.description).toContain('No monster data found for target');
            expect(result.payload.description).toContain('player character');
        });

        it('shows the empty-IRV line when the monster has no immunities, resistances, or vulnerabilities', async () => {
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

        it('handles playerStats without an automation property', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), { name: 'TestFighter' }, 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Expend 1 Superiority Die');
        });
    });

    describe('malformed input and log failure', () => {
        it('throws when automation is null', async () => {
            await expect(
                handle({ name: 'Know Enemy', automation: null }, makePlayerStats(), 'test-campaign', null)
            ).rejects.toThrow();
        });

        it('returns the popup even when the campaign log write rejects', async () => {
            getRuntimeValue.mockReturnValue(3);
            getCombatContext.mockResolvedValue(null);
            addEntry.mockRejectedValueOnce(new Error('log failed'));
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeAction(), makePlayerStats(), 'test-campaign', null);

                expect(result.type).toBe('popup');
                expect(result.payload.name).toBe('Know Enemy');
                // The log rejection is swallowed loudly, never fatal to the popup.
                expect(consoleErrorSpy).toHaveBeenCalledWith('[knowEnemyHandler:log-error]', expect.any(Error));
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });
    });

    describe('relentless free-d8 latch (2024 face only)', () => {
        it('spends a pool die instead of the free roll when dice remain, and never stamps the latch', async () => {
            getRuntimeValue
                .mockReturnValueOnce(1)   // superiorityDice
                .mockReturnValueOnce(null); // relentlessUsedRound — never read past the latch check
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Expend 1 Superiority Die');
            expect(result.payload.description).not.toContain('Relentless');
            expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 0, 'test-campaign');
            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                'TestFighter',
                'relentlessUsedRound',
                expect.any(Object),
                'test-campaign'
            );
        });

        it.each([
            ['an empty latch arms it at the current round', null, 3],
            ['a last-round latch re-arms in a new round', { round: 2, activeCreature: 'TestFighter' }, 5],
        ])('rolls the free d8 and stamps the latch: %s', async (_label, storedStamp, round) => {
            getRuntimeValue
                .mockReturnValueOnce(0)          // superiorityDice
                .mockReturnValueOnce(storedStamp); // relentlessUsedRound
            getCurrentCombatRound.mockReturnValue(round);
            rollExpression.mockReturnValue({ total: 4, rolls: [4] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(makeAction(), makePlayerWithRelentless(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            // S272: the free face is the BOOK's constant d8.
            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(result.payload.description).toContain('Rolled d8 for 4');
            expect(result.payload.description).toContain('(Relentless)');
            // W11(a): canonical { round, activeCreature } stamp at the CURRENT round.
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter',
                'relentlessUsedRound',
                { round, activeCreature: 'TestFighter' },
                'test-campaign'
            );
            expect(setRuntimeValue).not.toHaveBeenCalledWith(
                'TestFighter',
                'superiorityDice',
                expect.any(Number),
                'test-campaign'
            );
        });

        // S261 ruleset split: the free-d8 latch is the 2024 face ONLY. A 5e
        // Battle Master's Relentless is the 2014 initiative-time pool regain
        // (useInitiativeEffects regainRelentlessDie), never a free roll at
        // press. Every refusal below: exhaustion popup, zero writes, no roll,
        // and the W13=A refusal row (full-string instance pinned in the
        // exhaustion-gate test; row shape canonical in refusalLog.test.js).
        it.each([
            ['a 2024 holder already spent the free d8 this round',
                { round: 3, activeCreature: 'TestFighter' }, 3, undefined],
            ['a 5e holder with an empty latch', null, 3, '5e'],
            ['a 5e holder whose stale stamp would grant a 2024 free roll',
                { round: 2, activeCreature: 'TestFighter' }, 3, '5e'],
        ])('refuses at 0 dice — %s', async (_label, storedStamp, round, rules) => {
            getRuntimeValue
                .mockReturnValueOnce(0)
                .mockReturnValueOnce(storedStamp);
            getCurrentCombatRound.mockReturnValue(round);

            const playerStats = rules
                ? makePlayerWithRelentless({ rules })
                : makePlayerWithRelentless();
            const result = await handle(makeAction(), playerStats, 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No Superiority Dice remaining');
            expect(result.payload.description).not.toContain('Relentless');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(rollExpression).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'know_enemy_refused',
                reason: 'no_dice_remaining',
                characterName: 'TestFighter',
                abilityName: 'Know Enemy',
            }));
        });

        // S272 strongest form: the constant d8 governs whether a dieExpression
        // is authored ('1d4' must NEVER ride) or absent (the pre-S272 bytes
        // resolved the superiority-die POOL face here — d10 at lv10+). The
        // face is a constant literal, so the data-derived expression path is
        // never consulted (evaluateAutoExpression not even imported by the
        // free leg); rollExpression is called exactly once, always '1d8'.
        it.each([
            ['an authored dieExpression is ignored', { dieExpression: '1d4' }],
            ['no dieExpression falls back to the constant face', {}],
        ])('the free face is the constant d8 with %s (S272)', async (_label, automationOverrides) => {
            getRuntimeValue
                .mockReturnValueOnce(0)
                .mockReturnValueOnce(null);
            getCurrentCombatRound.mockReturnValue(1);
            rollExpression.mockReturnValue({ total: 3, rolls: [3] });
            getCombatContext.mockResolvedValue(null);

            const result = await handle(
                makeAction({ automation: automationOverrides }),
                makePlayerWithRelentless(),
                'test-campaign',
                null
            );

            expect(rollExpression).toHaveBeenCalledTimes(1);
            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
            // #29 (owner ruling 2026-12-20 W-LOGFAMILY): die-size slot = the
            // actual die (d8), value slot = the roll (3).
            expect(result.payload.description).toContain('Rolled d8 for 3');
            // The LOG copy site rides the same law: "free d8 die", never "free d4 die".
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                description: expect.stringContaining('(Relentless - free d8 die)'),
            }));
        });
    });
});