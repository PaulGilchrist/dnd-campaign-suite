// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 10:58:59
// CLA-066 Create Thrall temp-HP lane. Deterministic handler composition: feature-marker
// detection (including the flat 2024 majors/subclass shapes), keyword expression math
// (canonical: warlock level + CHA modifier), aberration companion lookup, and this
// handler's own popup/log copy. tempHpService is intentionally REAL so replace-if-larger
// wiring on the canonical 'tempHp' runtime key is pinned end-to-end here; the buffs-lane
// tempHpBuffHandler cluster owns the generic popup copy. No game timers (turn-based only).
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './createThrallTempHpHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

const campaignName = 'test-campaign';

function makeAction(overrides = {}) {
    const { name: actionName, ...automationOverrides } = overrides;
    return {
        name: actionName || 'Create Thrall',
        automation: { type: 'create_thrall', ...automationOverrides },
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestWarlock',
        level: 14,
        class: {
            class_levels: [{ features: [{ name: 'Create Thrall' }] }],
        },
        abilities: [
            { name: 'Strength', bonus: 4 },
            { name: 'Dexterity', bonus: 3 },
            { name: 'Constitution', bonus: 5 },
            { name: 'Intelligence', bonus: 2 },
            { name: 'Wisdom', bonus: 3 },
            { name: 'Charisma', bonus: 5 },
        ],
        ...overrides,
    };
}

// Combat with one Aberrant Spirit companion and no existing temp HP.
function stubCompanionContext(name = 'Aberrant Spirit') {
    damageUtils.getCombatContext.mockResolvedValue({
        creatures: [{ name }],
    });
    runtimeState.getRuntimeValue.mockReturnValue(0);
}

describe('createThrallTempHpHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('feature detection', () => {
        // Each entry supplies the marker under test in its RAW storage location;
        // every other marker list is empty so detection can only succeed via that shape.
        const emptyClass = { class_levels: [{ features: [] }] };

        it.each([
            ['class.class_levels feature name', {
                class: { class_levels: [{ features: [{ name: 'Create Thrall' }] }] },
            }],
            ['subclass.class_levels feature name', {
                class: {
                    ...emptyClass,
                    subclass: { class_levels: [{ features: [{ name: 'Create Thrall' }] }] },
                },
            }],
            ['flat subclass.features (CLA-066)', {
                class: {
                    ...emptyClass,
                    subclass: { name: 'The Great Old', features: [{ name: 'Create Thrall' }] },
                },
            }],
            ['flat class.major.features (CLA-066)', {
                class: {
                    ...emptyClass,
                    major: { features: [{ name: 'Create Thrall' }] },
                },
            }],
            ['automation.specialActions type marker', {
                class: emptyClass,
                automation: { specialActions: [{ type: 'create_thrall' }] },
            }],
            ['automation.passives effect marker', {
                class: emptyClass,
                automation: { passives: [{ effect: 'create_thrall_temp_hp' }] },
            }],
            ['marker object type in class list', {
                class: { class_levels: [{ features: [{ type: 'create_thrall' }] }] },
            }],
            ['marker object effect in class list', {
                class: { class_levels: [{ features: [{ effect: 'create_thrall_temp_hp' }] }] },
            }],
        ])('detects the feature via %s', async (_label, statsOverrides) => {
            stubCompanionContext();

            const result = await handle(makeAction(), makePlayerStats(statsOverrides), campaignName);

            expect(result.type).toBe('popup');
        });

        it.each([
            ['empty feature lists', {
                class: {
                    class_levels: [{ features: [] }],
                    subclass: { class_levels: [{ features: [] }] },
                },
            }],
            ['no class structure', {}],
        ])('should return null when %s', async (_label, statsOverrides) => {
            const result = await handle(
                makeAction(),
                { name: 'TestWarlock', ...statsOverrides },
                campaignName
            );

            expect(result).toBeNull();
            // Detection short-circuits before combat context resolution.
            expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        });
    });

    describe('temp HP expression evaluation', () => {
        it('should evaluate the default expression as warlock level + CHA modifier', async () => {
            stubCompanionContext();

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            // lv14 + CHA 5 = 19 (CLA-066: no (level-1)/2 fold)
            expect(result.payload.description).toBe(
                'Create Thrall: Aberrant Spirit gains 19 Temporary Hit Points.'
            );
        });

        it.each([
            ['warlock level', 'warlock level + CHA modifier'],
            ['warlock_level underscore', 'warlock_level + CHA modifier'],
            ['bare level', 'level + CHA modifier'],
            ['lowercase charisma modifier', 'warlock level + charisma modifier'],
        ])('should evaluate expression with "%s" keyword variant', async (_label, expression) => {
            stubCompanionContext();

            const result = await handle(
                makeAction({ tempHpExpression: expression }),
                makePlayerStats(),
                campaignName
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('19 Temporary Hit Points');
        });

        it.each([
            ['literal negative', '-5', undefined],
            ['negative via substituted CHA modifier', 'warlock level + CHA modifier',
                { abilities: [{ name: 'Charisma', bonus: -20 }] }],
        ])('should clamp to zero and return null for %s', async (_label, expression, statsOverrides) => {
            const result = await handle(
                makeAction({ tempHpExpression: expression }),
                makePlayerStats(statsOverrides),
                campaignName
            );

            expect(result).toBeNull();
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
        });

        // Class A (modifier-laundering family) regression: the retired `|| 0`
        // tail LAUNDERED a missing/corrupt Charisma row into a fabricated
        // "level + 0" temp-HP grant. The feature gate IS the presence proof,
        // so a non-finite CHA is CORRUPT — validate-first refuses LOUDLY
        // before combat-context resolution (zero writes, no row — the same
        // null contract the corrupt-expression faces below ride). Rules-true
        // 0/negative CHA is finite and folds through (the -20 clamp face above
        // pins the negative leg; the 0 face below pins the pass-through).
        it.each([
            ['missing Charisma row', [{ name: 'Strength', bonus: 4 }], undefined],
            ['Charisma row without bonus', [{ name: 'Charisma' }], { name: 'Charisma' }],
            ['non-numeric Charisma bonus', [{ name: 'Charisma', bonus: 'abc' }], { name: 'Charisma', bonus: 'abc' }],
        ])('refuses with %s: loud console.error, zero writes, no grant', async (_label, abilities, expectedRow) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    makeAction(),
                    makePlayerStats({ abilities }),
                    campaignName
                );

                expect(errSpy).toHaveBeenCalledWith(
                    '[createThrallTempHp] Refusing Create Thrall temp-HP grant — the Charisma bonus is missing or corrupt (corrupt character row; never fabricate). Raw Charisma row:',
                    'TestWarlock',
                    expectedRow,
                );
                expect(result).toBeNull();
                // The refusal lands before combat-context resolution — zero writes.
                expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(logService.addEntry).not.toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });

        it('folds a rules-true 0 Charisma modifier unchanged — grant = warlock level + 0', async () => {
            stubCompanionContext();

            const result = await handle(
                makeAction(),
                makePlayerStats({ abilities: [{ name: 'Charisma', bonus: 0 }] }),
                campaignName
            );

            expect(result.type).toBe('popup');
            // lv14 + CHA 0 = 14 — the finite 0 folds byte-identically.
            expect(result.payload.description).toBe('Create Thrall: Aberrant Spirit gains 14 Temporary Hit Points.');
        });

        // Arithmetic-arm twin of the roll-arm refusal below (A14 roll-tail
        // residual wave, the A13 catch-arm guard as template): a corrupt result
        // face EVALUATES without throwing — NaN (0 / 0), a quoted string, or
        // Infinity (1e999, which the old typeof/!isNaN gate ACCEPTED and the
        // caller wrote straight into the runtime store via setTempHpOnKey) —
        // and the old bare `return 0` FABRICATED a silent zero out of the
        // defect. Number.isFinite refuses every face LOUDLY now (finiteness,
        // not typeof — the family idiom): zero writes, no roll. The roll is
        // NEVER attempted on this arm (the expression evaluated) — its RESULT
        // is what gets refused.
        it.each([
            ['NaN', '0 / 0', NaN],
            ['a quoted-string result', "'10'", '10'],
            ['an Infinity result', '1e999', Infinity],
        ])('should refuse loudly when the expression evaluates to %s — no silent zero, no store write', async (_label, expression, resultFace) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    makeAction({ tempHpExpression: expression }),
                    makePlayerStats(),
                    campaignName
                );

                expect(errSpy).toHaveBeenCalledWith(
                    '[createThrallTempHp] temp HP expression evaluated to a non-finite value — refusing to fabricate a value:',
                    expression, resultFace,
                );
                // Arithmetic-arm discrimination: the expression EVALUATED, so
                // the catch-arm roll is never attempted on this face.
                expect(diceRoller.rollExpression).not.toHaveBeenCalled();
                expect(result).toBeNull();
                // The refusal lands before combat-context resolution — zero writes.
                expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(logService.addEntry).not.toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });

        it('should fall back to diceRoller when expression syntax is invalid', async () => {
            stubCompanionContext();
            diceRoller.rollExpression.mockReturnValue({ total: 7 });

            const result = await handle(
                makeAction({ tempHpExpression: 'this is not valid JS' }),
                makePlayerStats(),
                campaignName
            );

            expect(diceRoller.rollExpression).toHaveBeenCalledWith('this is not valid JS');
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Create Thrall: Aberrant Spirit gains 7 Temporary Hit Points.'
            );
        });

        // No-fallback law (B5-13 family / charter Class A — A13 roll-tail wave,
        // the A8 protectiveFieldHandler/psionicStrikeHandler roll-tail guards as
        // template): the lane previously fabricated a 0 temp-HP value out of a
        // defect (the `|| 0` roll tail) — a silent no-op that hid the corrupt
        // expression. The tail is gone: a null roll refuses LOUDLY (console.error
        // names the expression + the roll face) and the handler grants nothing.
        // The roll IS attempted — its RESULT is what gets refused.
        it('should refuse when the expression is neither evaluable arithmetic nor rollable', async () => {
            diceRoller.rollExpression.mockReturnValue(null);
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(
                    makeAction({ tempHpExpression: 'this is not valid JS' }),
                    makePlayerStats(),
                    campaignName
                );

                expect(errSpy).toHaveBeenCalledWith(
                    '[createThrallTempHp] temp HP expression is neither evaluable arithmetic nor rollable — refusing to fabricate a value:',
                    'this is not valid JS', null,
                );
                expect(diceRoller.rollExpression).toHaveBeenCalledWith('this is not valid JS');
                expect(result).toBeNull();
                // The refusal lands before combat-context resolution — zero writes.
                expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(logService.addEntry).not.toHaveBeenCalled();
            } finally {
                errSpy.mockRestore();
            }
        });
    });

    describe('combat context resolution', () => {
        it.each([
            ['no combat context available', null],
            ['no companion matching aberration found', { creatures: [{ name: 'Goblin' }, { name: 'Skeleton' }] }],
            ['creatures with null or undefined names', { creatures: [{ name: null }, { name: undefined }, { name: 'Goblin' }] }],
        ])('should return null when %s', async (_label, context) => {
            damageUtils.getCombatContext.mockResolvedValue(context);
            runtimeState.getRuntimeValue.mockReturnValue(0);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result).toBeNull();
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
        });

        it('should find companion by case-insensitive "aberration" substring', async () => {
            // Uppercase input: 'ABERRATION' matches neither 'Aberrant Spirit'
            // nor 'Aberration' verbatim, so only the toLowerCase() arm can
            // find it — the fixture must NOT be pre-lowercased or the arm is
            // untested.
            stubCompanionContext('MY ABERRATION FRIEND');

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('MY ABERRATION FRIEND');
        });
    });

    describe('temp HP application', () => {
        it('should apply temp HP and return popup when companion found', async () => {
            stubCompanionContext('Aberrant Spirit Companion');

            const result = await handle(
                makeAction({ tempHpExpression: '10' }),
                makePlayerStats(),
                campaignName
            );

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Create Thrall',
                    description: 'Create Thrall: Aberrant Spirit Companion gains 10 Temporary Hit Points.',
                    automation: { type: 'create_thrall', tempHpExpression: '10' },
                },
            });
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Aberrant Spirit Companion',
                'tempHp',
                10,
                campaignName
            );
        });

        it('should keep higher existing temp HP and stay quiet (no popup, no log)', async () => {
            stubCompanionContext();
            runtimeState.getRuntimeValue.mockReturnValue(5);

            const result = await handle(
                makeAction({ tempHpExpression: '3' }),
                makePlayerStats(),
                campaignName
            );

            expect(result).toBeNull();
            expect(logService.addEntry).not.toHaveBeenCalled();
            // replace-if-larger via real tempHpService: re-stamps 5, never accumulates
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                'Aberrant Spirit',
                'tempHp',
                5,
                campaignName
            );
        });

        // (No separate "exceeds existing" test: the grant path above already
        // covers the finalAmount > existing branch — writes the new value and
        // pops up — and the accumulation bug is caught HERE: a summing
        // implementation would write 8 instead of re-stamping 5.)
    });

    describe('logging', () => {
        // #7 (owner ruling 2026-12-20 W-LOGFAMILY): the companion temp-HP
        // grant rides the dedicated temp_hp row class — canonical stamps
        // targetName/amount/sourceName (temp HP is neither the heal hp_change
        // family nor a bare ability_use). sourceName/description thread the
        // action name, default or custom.
        it.each([
            ['default action name', 'Create Thrall'],
            ['custom action name', 'Custom Thrall'],
        ])('should add campaign log entry with correct details for the %s', async (_label, featureName) => {
            stubCompanionContext('Aberration Companion');

            await handle(
                makeAction({ name: featureName, tempHpExpression: '5' }),
                makePlayerStats(),
                campaignName
            );

            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'temp_hp',
                targetName: 'Aberration Companion',
                amount: 5,
                sourceName: featureName,
                description: `${featureName}: Aberration Companion gains 5 Temporary Hit Points.`,
                timestamp: expect.any(Number),
            }));
        });
    });
});
