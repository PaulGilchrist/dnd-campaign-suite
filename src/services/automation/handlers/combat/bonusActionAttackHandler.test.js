// bonus_action_attack lane: handle() routing (polearm trigger OR weaponRequirement
// gate entry, uses economy, Battle Magic row-shape guard, disengage effect), the
// weapon-name refusal branch (isPolearmWeapon → false, full-string pin), the
// attack_roll leg shapes (Pole Strike / War Priest / Battle Magic), and the
// once-per-Attack identity lockout (lastAttack.damageName || attackName extraction).
// The FT-102 fresh-turn-gate conjunction branch lives in bonusActionAttackHandler
// .ft102-turn-gate.test.js; the automationInfoPopup payload shape lives in
// src/services/shared/popupResponse.test.js.
// @maintained-by-ai 2026-10-15: 2026-10-15 — deterministic: every dependency (runtime store,
// lastAttack, polearm util, combat context, popup, log) is module-mocked; the
// handler is a pure dispatch/refusal ledger that needs no churn when the app changes.
// @schema-version: 1
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './bonusActionAttackHandler.js';

// ── Mocks ──────────────────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../common/polearmUtils.js', () => ({
    isPolearmWeapon: vi.fn(),
}));

vi.mock('../../../combat/baseCombatActions.js', () => ({
    MELEE_REACH_FEET: 5,
}));

vi.mock('../../../shared/popupResponse.js', () => ({
    automationInfoPopup: vi.fn((action) => ({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: action.automation?.type,
            description: action.description || '',
            automation: action.automation,
        },
    })),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

// Owner-rider B4-7 (2026-12-20): the disengage leg's state-rider seams are
// mocked AT THE SEAM (the #839 base-click rig idiom) — the leg's contract is
// "append the self no_opportunity_attacks te row + single expiry clock"; the
// bucket/clock mechanics live in their own modules' tests. Kept inert for the
// non-disengage legs (they never reach these seams).
vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectsBucket.js', () => ({
    writeTargetEffectsBucket: vi.fn(),
}));

// ── Re-imports after mocking ───────────────────────────────────

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { isPolearmWeapon } from '../../common/polearmUtils.js';
import { MELEE_REACH_FEET } from '../../../combat/baseCombatActions.js';
import { automationInfoPopup } from '../../../shared/popupResponse.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js';

// ── Constants ──────────────────────────────────────────────────

const CAMPAIGN_NAME = 'TestCampaign';

// ── Helpers ────────────────────────────────────────────────────

function makeAction(overrides = {}) {
    return {
        name: 'Bonus Action Attack',
        description: 'Make a bonus action attack.',
        automation: {
            type: 'bonus_action_attack',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestHero',
        proficiency: 3,
        inventory: { equipped: [] },
        attacks: [
            { name: 'Unarmed Strike', weaponType: 'unarmed', hitBonus: 2, damage: '1d4-1', damageType: 'Bludgeoning', range: 5, properties: [] },
        ],
        ...overrides,
    };
}

function mockUses(value) {
    getRuntimeValue.mockImplementation((_name, key) => (key === 'warPriestUses' ? value : null));
}

function armCombat(targetName = 'Goblin') {
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'TestHero', targetName }, { name: targetName }], round: 1 });
    getTargetFromAttacker.mockImplementation((cs, attackerName) => cs?.creatures?.find(c => c.name === cs?.creatures?.find(x => x.name === attackerName)?.targetName) || null);
}

// FT-102: arms the fresh-turn gate inputs (latch round + fresh cs round);
// preserves any uses-key mock via previous implementation.
function armCombatPole(round = 1) {
    getCombatContext.mockResolvedValue({ round });
    const prev = getRuntimeValue.getMockImplementation() || (() => null);
    // B5-1: the CLA-143 arm marker is the canonical { round, activeCreature } record.
    getRuntimeValue.mockImplementation((name, key) => (key === '_attackActionTakenRound' ? { round, activeCreature: 'TestHero' } : prev(name, key)));
}

// ── Tests ──────────────────────────────────────────────────────

describe('bonusActionAttackHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(automationInfoPopup).mockClear();
    });

    describe('handle', () => {
        describe('basic case (no special triggers/effects)', () => {
            it('should delegate the terminal popup path to automationInfoPopup(action)', async () => {
                // popupResponse.test.js owns the popup payload shape — this pins
                // ONLY that handle() returns automationInfoPopup's result verbatim.
                const sentinel = { type: 'popup', payload: { sentinel: true } };
                automationInfoPopup.mockReturnValueOnce(sentinel);
                const action = makeAction();

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(automationInfoPopup).toHaveBeenCalledWith(action);
                expect(result).toBe(sentinel);
            });
        });

        describe('uses tracking', () => {
            it('should refuse with recharge text and log a refusal when uses exhausted', async () => {
                const action = makeAction({ automation: { usesMax: 3, resourceKey: 'warPriestUses' } });
                mockUses(0);

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe('Bonus Action Attack has no uses remaining. Recharges on a Long Rest.');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    automationType: 'bonus_action_attack_refused',
                }));
            });

            // NaN-GATE family PART 2(3) (fixpass⚠#361 remainder): a non-numeric
            // uses bucket coerces to NaN through Number(), and `NaN <= 0` is
            // FALSE — pre-fix a corrupt bucket sailed the gate and the dispatched
            // leg (resolvePoleStrikeLeg :96-97 / resolveWarPriestLeg :161-163,
            // the ONLY spend sites, reached solely via this handle()→dispatchLeg
            // chain) wrote NaN−1. The guard refuses with the gate's own popup:
            // loud console.error, ZERO writes, NO refusal-log row (contrast the
            // exhaustion test above, which logs one). Finiteness, not typeof.
            it.each([
                ['a non-numeric string', 'abc'],
                ['an object', {}],
                ['a literal NaN', NaN],
                ['an infinite number', Infinity],
            ])('refuses loudly with zero writes when warPriestUses is %s', async (_label, uses) => {
                const action = makeAction({ automation: { type: 'bonus_action_attack', usesMax: 3, resourceKey: 'warPriestUses' } });
                mockUses(uses);
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
                try {
                    const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);
                    expect(result).toEqual({
                        type: 'popup',
                        payload: {
                            type: 'automation_info',
                            name: 'Bonus Action Attack',
                            automationType: 'bonus_action_attack',
                            description: 'Bonus Action Attack has no uses remaining. Recharges on a Long Rest.',
                            automation: action.automation,
                        },
                    });
                    expect(consoleErrorSpy).toHaveBeenCalledWith(
                        '[bonusActionAttackHandler] Refusing uses spend — stored uses bucket is not a finite number:',
                        'TestHero',
                        'warPriestUses',
                    );
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                    expect(addEntry).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });

            it('finite coercion faces are untouched: a numeric-string uses bucket still spends exactly 1', async () => {
                const action = makeAction({ automation: { usesMax: 3, resourceKey: 'warPriestUses' } });
                mockUses('2');
                armCombat();

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                // '2' coerces finite → the leg spends down to 1 (guard checks finiteness, not typeof).
                expect(result.type).toBe('attack_roll');
                expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'warPriestUses', 1, CAMPAIGN_NAME);
            });

            it('should decrement uses and return attack_roll', async () => {
                const action = makeAction({ automation: { usesMax: 3, resourceKey: 'warPriestUses' } });
                mockUses(2);
                armCombat();

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('attack_roll');
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'TestHero',
                    'warPriestUses',
                    1,
                    CAMPAIGN_NAME,
                );
            });

            it('should spend the custom resourceKey from data, not the default', async () => {
                // feats.json Polearm Master row ships resourceKey: "polearmMaster".
                const action = makeAction({ automation: { usesMax: 1, resourceKey: 'polearmMaster' } });
                getRuntimeValue.mockImplementation((_name, key) => (key === 'polearmMaster' ? 1 : null));
                armCombat();

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('attack_roll');
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'TestHero',
                    'polearmMaster',
                    0,
                    CAMPAIGN_NAME,
                );
                expect(setRuntimeValue).not.toHaveBeenCalledWith(
                    'TestHero',
                    'warPriestUses',
                    expect.anything(),
                    CAMPAIGN_NAME,
                );
            });

            it('should skip use tracking when usesMax is not positive', async () => {
                const action = makeAction({ automation: { usesMax: 0 } });
                mockUses(0);

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(setRuntimeValue).not.toHaveBeenCalled();
            });

            it('should decrement float values correctly', async () => {
                const action = makeAction({ automation: { usesMax: 3, resourceKey: 'warPriestUses' } });
                mockUses(2.5);
                armCombat();

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('attack_roll');
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'TestHero',
                    'warPriestUses',
                    1.5,
                    CAMPAIGN_NAME,
                );
            });

            it('should default to usesMax when getRuntimeValue returns null or undefined', async () => {
                const action = makeAction({ automation: { usesMax: 2, resourceKey: 'warPriestUses' } });
                mockUses(null);
                armCombat();

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('attack_roll');
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'TestHero',
                    'warPriestUses',
                    1,
                    CAMPAIGN_NAME,
                );
            });

            // #17 W-RESKEY (owner ruling 2026-12-20): the `|| 'warPriestUses'`
            // fallback is RETIRED — the uses-bearing disk row (War Priest)
            // DECLARES its key. A row WITH a uses economy but WITHOUT a
            // declared key is a data defect: validate-first LOUD refusal,
            // ZERO writes, no refusal-log row (developer guard — NOT a
            // uses-exhausted row), never a fabricated key.
            it('refuses loudly with zero writes when a uses row declares no resourceKey', async () => {
                const action = makeAction({ automation: { usesMax: 3 } });
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
                try {
                    const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                    expect(result.type).toBe('popup');
                    expect(result.payload.description).toBe('Bonus Action Attack could not be used — its automation declares no resource key. Nothing was spent.');
                    expect(consoleErrorSpy).toHaveBeenCalledWith(
                        '[bonusActionAttackHandler] Refusing uses spend — automation declares no resourceKey but the row carries a uses economy:',
                        'TestHero',
                        'Bonus Action Attack',
                    );
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                    // Developer guard — NOT a uses-exhausted row: no refusal log.
                    expect(addEntry).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });

            it('validate-first: the missing-key refusal precedes the polearm weapon gate', async () => {
                // A polearm-trigger row WITH a uses economy but no declared key
                // must refuse on the missing key BEFORE any weapon lookup runs
                // (zero gate execution, zero writes) — the guard sits above the
                // checkPolearmRequirement branch in handle().
                const action = makeAction({
                    name: 'Pole Strike',
                    automation: { trigger: 'after_attack_action_with_polearm', usesMax: 2 },
                });
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
                try {
                    const result = await handle(
                        action,
                        makePlayerStats({ inventory: { equipped: ['Quarterstaff'] } }),
                        CAMPAIGN_NAME, 'map', [],
                    );

                    expect(result.type).toBe('popup');
                    expect(result.payload.description).toBe('Pole Strike could not be used — its automation declares no resource key. Nothing was spent.');
                    expect(isPolearmWeapon).not.toHaveBeenCalled();
                    expect(findLastAttack).not.toHaveBeenCalled();
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                    expect(addEntry).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });

            it('no over-refusal: a uses-less row with no declared key is NOT refused (no economy, no key read)', async () => {
                // The guard is scoped to the uses economy (!usesKey && usesMax > 0):
                // Pole Strike / Battle Magic / disengage rows carry no uses and
                // never read the key — they keep their existing faces (the
                // usesMax-0 skip test above pins the dispatch; this pins guard silence).
                const action = makeAction({ automation: { usesMax: 0 } });
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
                try {
                    const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                    expect(result.type).toBe('popup');
                    expect(consoleErrorSpy).not.toHaveBeenCalled();
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });
        });

        describe('CLA-382 War Priest (uses_expression, no trigger)', () => {
            // Post-#17-W-RESKEY production shape: the War Priest disk row
            // (2024/classes.json) DECLARES resourceKey — the handler's
            // 'warPriestUses' fallback is retired.
            const warPriestAction = () => makeAction({
                name: 'War Priest',
                automation: {
                    type: 'bonus_action_attack',
                    action: 'bonus_action',
                    uses_expression: 'WIS modifier_min_1',
                    resourceKey: 'warPriestUses',
                    recharge: 'short_rest',
                    casting_time: '1 bonus action',
                },
            });

            const wisCleric = (wisBonus) => makePlayerStats({
                abilities: [{ name: 'Wisdom', bonus: wisBonus }, { name: 'Strength', bonus: -1 }],
            });

            it('should resolve usesMax from uses_expression and spend one use with an attack_roll', async () => {
                armCombat('Thug 1');
                mockUses(null); // fresh: null → usesMax

                const result = await handle(warPriestAction(), wisCleric(4), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('attack_roll');
                expect(result.payload.attack.type).toBe('Bonus Action');
                expect(result.payload.attack.hitBonus).toBe(2);
                expect(result.payload.attack.damage).toBe('1d4-1');
                expect(result.payload.attack.damageType).toBe('Bludgeoning');
                expect(result.payload.attack.autoDamageFormula).toBe('1d4-1');
                expect(result.payload.attack.name).toContain('War Priest');
                expect(result.payload.attack.name).toContain('Unarmed Strike');
                expect(result.payload.targetName).toBe('Thug 1');
                expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'warPriestUses', 3, CAMPAIGN_NAME);
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    type: 'ability_use',
                    abilityName: 'War Priest',
                }));
            });

            it('should honour WIS negative floor of 1 in uses_expression', async () => {
                armCombat('Thug 1');
                mockUses(1);

                const result = await handle(warPriestAction(), wisCleric(-2), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('attack_roll');
                expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'warPriestUses', 0, CAMPAIGN_NAME);
            });

            it('should refuse with war_priest_refused log at 0 uses, spending nothing', async () => {
                mockUses(0);

                const result = await handle(warPriestAction(), wisCleric(4), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe('War Priest has no uses remaining. Recharges on a Short Rest.');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    type: 'automation',
                    automationType: 'war_priest_refused',
                }));
            });

            it('should fall back to Unarmed Strike when no equipped weapon rows', async () => {
                armCombat('Thug 1');
                mockUses(2);

                const result = await handle(warPriestAction(), wisCleric(4), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('attack_roll');
                expect(result.payload.attack.name).toBe('War Priest (Unarmed Strike)');
                expect(result.payload.attack.autoDamageName).toBe('War Priest (Unarmed Strike)');
            });

            it('should prefer equipped melee weapon over ranged (ranged row may sit first)', async () => {
                armCombat('Thug 1');
                mockUses(2);
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Shortbow', weaponType: 'ranged', hitBonus: 5, damage: '1d6+2', damageType: 'Piercing', range: 80, properties: [] },
                        { name: 'Scimitar', weaponType: 'melee', hitBonus: 5, damage: '1d6+2', damageType: 'Slashing', range: 5, properties: [] },
                    ],
                });

                const result = await handle(warPriestAction(), stats, CAMPAIGN_NAME, 'map', []);

                expect(result.payload.attack.name).toBe('War Priest (Scimitar)');
                expect(result.payload.attack.damageType).toBe('Slashing');
            });

            it('should not pick a Loading ranged weapon and fall back to Unarmed Strike', async () => {
                armCombat('Thug 1');
                mockUses(2);
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Heavy Crossbow', weaponType: 'ranged', hitBonus: 5, damage: '1d10+2', damageType: 'Piercing', range: 100, properties: ['Heavy', 'Loading'] },
                        { name: 'Unarmed Strike', weaponType: 'unarmed', hitBonus: 2, damage: '1d4-1', damageType: 'Bludgeoning', range: 5, properties: [] },
                    ],
                });

                const result = await handle(warPriestAction(), stats, CAMPAIGN_NAME, 'map', []);

                expect(result.payload.attack.name).toBe('War Priest (Unarmed Strike)');
            });

            it('should refuse without spending when no target is armed', async () => {
                mockUses(2);
                getCombatContext.mockResolvedValue({ creatures: [{ name: 'TestHero', targetName: null }], round: 1 });
                getTargetFromAttacker.mockReturnValue(null);

                const result = await handle(warPriestAction(), wisCleric(4), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('No target selected');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    automationType: 'war_priest_refused',
                }));
            });

            it('should refuse without spending when no attack rows exist', async () => {
                armCombat('Thug 1');
                mockUses(2);

                const result = await handle(warPriestAction(), makePlayerStats({ attacks: [] }), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('No usable weapon');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    automationType: 'war_priest_refused',
                }));
            });

            // No-fallback law (charter Class A — fixpass#1045 family sweep):
            // the `|| 'Bludgeoning'` face is retired — a weapon row missing
            // damageType is corrupt (every builder row carries the face; the
            // weapon-less face is the refusal above): loud refusal, ZERO
            // writes (the uses decrement never runs), no refusal-log row.
            it('refuses loudly with zero writes when the weapon row carries no damageType (Class A #1045)', async () => {
                armCombat('Thug 1');
                mockUses(2);
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Scimitar', weaponType: 'melee', hitBonus: 5, damage: '1d6+2', range: 5, properties: [] },
                    ],
                });
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                try {
                    const result = await handle(warPriestAction(), stats, CAMPAIGN_NAME, 'map', []);

                    expect(result.type).toBe('popup');
                    expect(result.payload.description).toBe('War Priest could not be used — its weapon row carries no damage type. Nothing was spent.');
                    expect(consoleErrorSpy).toHaveBeenCalledWith(
                        '[bonusActionAttackHandler] Refusing — weapon row carries no damageType (a fabricated damage type is forbidden):',
                        'TestHero',
                        stats.attacks[0],
                    );
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                    // Developer guard — NOT a uses-exhausted/weapon-less row: no refusal log.
                    expect(addEntry).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });

            // No-fallback law (charter Class A — fixpass#1052, the #1045
            // follow-on #2 sibling faces): the `hitBonus ?? (proficiency || 0)`
            // / `range ?? MELEE_REACH_FEET` tails are retired — a weapon row
            // missing hitBonus or range is corrupt (every builder row carries
            // both): loud refusal, ZERO writes (the uses decrement never runs),
            // no refusal-log row.
            it('refuses loudly with zero writes when the weapon row carries no hitBonus (Class A #1052)', async () => {
                armCombat('Thug 1');
                mockUses(2);
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Scimitar', weaponType: 'melee', damage: '1d6+2', damageType: 'Slashing', range: 5, properties: [] },
                    ],
                });
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                try {
                    const result = await handle(warPriestAction(), stats, CAMPAIGN_NAME, 'map', []);

                    expect(result.type).toBe('popup');
                    expect(result.payload.description).toBe('War Priest could not be used — its weapon row carries no usable hit bonus or range. Nothing was spent.');
                    expect(consoleErrorSpy).toHaveBeenCalledWith(
                        '[bonusActionAttackHandler] Refusing — weapon row carries no usable hitBonus/range (a fabricated to-hit or range is forbidden):',
                        'TestHero',
                        stats.attacks[0],
                    );
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                    expect(addEntry).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });

            it('refuses loudly with zero writes when the weapon row carries no range (Class A #1052)', async () => {
                armCombat('Thug 1');
                mockUses(2);
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Scimitar', weaponType: 'melee', hitBonus: 5, damage: '1d6+2', damageType: 'Slashing', properties: [] },
                    ],
                });
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                try {
                    const result = await handle(warPriestAction(), stats, CAMPAIGN_NAME, 'map', []);

                    expect(result.type).toBe('popup');
                    expect(result.payload.description).toBe('War Priest could not be used — its weapon row carries no usable hit bonus or range. Nothing was spent.');
                    expect(consoleErrorSpy).toHaveBeenCalledWith(
                        '[bonusActionAttackHandler] Refusing — weapon row carries no usable hitBonus/range (a fabricated to-hit or range is forbidden):',
                        'TestHero',
                        stats.attacks[0],
                    );
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                    expect(addEntry).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });
        });

        describe('CLA-399 Battle Magic (weaponAttack:true, no uses)', () => {
            const battleMagicAction = () => makeAction({
                name: 'Battle Magic',
                automation: {
                    type: 'bonus_action_attack',
                    trigger: 'after_casting_action_spell',
                    action: 'bonus_action',
                    weaponAttack: true,
                    casting_time: '1 bonus action',
                },
            });

            it('should emit attack_roll with normal weapon hitBonus/damage and log ability_use', async () => {
                armCombat('Bandit 1');
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Rapier', weaponType: 'melee', hitBonus: 9, damage: '1d8+4', damageType: 'Piercing', range: 5, properties: [] },
                    ],
                });

                const result = await handle(battleMagicAction(), stats, CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('attack_roll');
                expect(result.payload.attack.type).toBe('Bonus Action');
                expect(result.payload.attack.hitBonus).toBe(9);
                expect(result.payload.attack.damage).toBe('1d8+4');
                expect(result.payload.attack.damageType).toBe('Piercing');
                expect(result.payload.attack.autoDamageFormula).toBe('1d8+4');
                expect(result.payload.attack.name).toContain('Battle Magic');
                expect(result.payload.attack.name).toContain('Rapier');
                expect(result.payload.targetName).toBe('Bandit 1');
                expect(automationInfoPopup).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    type: 'ability_use',
                    abilityName: 'Battle Magic',
                }));
            });

            it('should spend NO uses (no uses economy fabricated)', async () => {
                armCombat('Bandit 1');
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Rapier', weaponType: 'melee', hitBonus: 9, damage: '1d8+4', damageType: 'Piercing', range: 5, properties: [] },
                    ],
                });

                await handle(battleMagicAction(), stats, CAMPAIGN_NAME, 'map', []);

                expect(setRuntimeValue).not.toHaveBeenCalled();
            });

            it('should refuse with battle_magic_refused log when no target armed', async () => {
                getCombatContext.mockResolvedValue({ creatures: [{ name: 'TestHero', targetName: null }], round: 1 });
                getTargetFromAttacker.mockReturnValue(null);
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Rapier', weaponType: 'melee', hitBonus: 9, damage: '1d8+4', damageType: 'Piercing', range: 5, properties: [] },
                    ],
                });

                const result = await handle(battleMagicAction(), stats, CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('No target selected');
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    type: 'automation',
                    automationType: 'battle_magic_refused',
                }));
            });

            it('should refuse with battle_magic_refused log when no usable weapon', async () => {
                armCombat('Bandit 1');
                const result = await handle(battleMagicAction(), makePlayerStats({ attacks: [] }), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toContain('No usable weapon');
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    type: 'automation',
                    automationType: 'battle_magic_refused',
                }));
            });

            // No-fallback law (charter Class A — fixpass#1045 family sweep):
            // the same retired `|| 'Bludgeoning'` face as the War Priest leg —
            // a corrupt weapon row refuses loudly BEFORE the ability_use log
            // (zero writes, no refusal-log row).
            it('refuses loudly when the weapon row carries no damageType (Class A #1045)', async () => {
                armCombat('Bandit 1');
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Rapier', weaponType: 'melee', hitBonus: 9, damage: '1d8+4', range: 5, properties: [] },
                    ],
                });
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                try {
                    const result = await handle(battleMagicAction(), stats, CAMPAIGN_NAME, 'map', []);

                    expect(result.type).toBe('popup');
                    expect(result.payload.description).toBe('Battle Magic could not be used — its weapon row carries no damage type. No attack made.');
                    expect(consoleErrorSpy).toHaveBeenCalledWith(
                        '[bonusActionAttackHandler] Refusing — weapon row carries no damageType (a fabricated damage type is forbidden):',
                        'TestHero',
                        stats.attacks[0],
                    );
                    // Zero writes: no ability_use log, no refusal log, no spend.
                    expect(addEntry).not.toHaveBeenCalled();
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });

            // No-fallback law (charter Class A — fixpass#1052, the #1045
            // follow-on #2 sibling faces): the same retired hitBonus/range
            // tails as the War Priest leg — a corrupt weapon row refuses loudly
            // BEFORE the ability_use log (zero writes, no refusal-log row).
            it('refuses loudly with zero writes when the weapon row carries no hitBonus (Class A #1052)', async () => {
                armCombat('Bandit 1');
                const stats = makePlayerStats({
                    attacks: [
                        { name: 'Rapier', weaponType: 'melee', damage: '1d8+4', damageType: 'Piercing', range: 5, properties: [] },
                    ],
                });
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                try {
                    const result = await handle(battleMagicAction(), stats, CAMPAIGN_NAME, 'map', []);

                    expect(result.type).toBe('popup');
                    expect(result.payload.description).toBe('Battle Magic could not be used — its weapon row carries no usable hit bonus or range. No attack made.');
                    expect(consoleErrorSpy).toHaveBeenCalledWith(
                        '[bonusActionAttackHandler] Refusing — weapon row carries no usable hitBonus/range (a fabricated to-hit or range is forbidden):',
                        'TestHero',
                        stats.attacks[0],
                    );
                    expect(addEntry).not.toHaveBeenCalled();
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });

            it('should fall back to Unarmed Strike when no equipped weapon rows', async () => {
                armCombat('Bandit 1');
                const result = await handle(battleMagicAction(), makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('attack_roll');
                expect(result.payload.attack.name).toBe('Battle Magic (Unarmed Strike)');
            });

            it('should keep a weaponAttack row with a different trigger on the popup path', async () => {
                armCombat('Bandit 1');
                const action = makeAction({
                    name: 'Other Weapon Attack',
                    automation: {
                        type: 'bonus_action_attack',
                        trigger: 'some_other_trigger',
                        action: 'bonus_action',
                        weaponAttack: true,
                    },
                });

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(automationInfoPopup).toHaveBeenCalledWith(action);
            });

            it('should keep a weaponAttack row with extraDamageExpression on the popup path', async () => {
                armCombat('Bandit 1');
                const action = makeAction({
                    name: 'Rider Weapon Attack',
                    automation: {
                        type: 'bonus_action_attack',
                        trigger: 'after_casting_action_spell',
                        action: 'bonus_action',
                        weaponAttack: true,
                        extraDamageExpression: '1d4',
                    },
                });

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(automationInfoPopup).toHaveBeenCalledWith(action);
            });
        });

        describe('polearm trigger validation', () => {
            it('should reject when isPolearmWeapon returns false', async () => {
                isPolearmWeapon.mockResolvedValue(false);
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero', bonus: 5 }, targetName: 'Goblin' });
                const action = makeAction({ automation: { trigger: 'after_attack_action_with_polearm' } });

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe(
                    'Bonus Action Attack requires you to be holding a Quarterstaff, Spear, or a weapon with the Heavy and Reach properties.',
                );
                expect(findLastAttack).toHaveBeenCalledWith(CAMPAIGN_NAME);
                expect(isPolearmWeapon).toHaveBeenCalled();
                // Refusal popup is handler-composed, not delegated to popupResponse.
                expect(automationInfoPopup).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    type: 'automation',
                    automationType: 'bonus_action_attack_refused',
                }));
            });

            // Once-per-Attack identity: once Pole Strike resolves, lastAttack
            // carries attackName 'Pole Strike' — not a polearm — so a second
            // click stays locked out even with a fully armed fresh-turn latch.
            // Pins the lastAttack.damageName || lastAttack.attackName extraction
            // feeding isPolearmWeapon (the only lane pinning it).
            it('should lock out a second Pole Strike when lastAttack is the resolved Pole Strike itself', async () => {
                armCombatPole();
                findLastAttack.mockResolvedValue({
                    attackEvent: { rollType: 'attack', attackerName: 'TestHero', attackName: 'Pole Strike', bonus: 5 },
                    targetName: 'Goblin',
                });
                isPolearmWeapon.mockResolvedValue(false);
                const action = makeAction({
                    automation: { trigger: 'after_attack_action_with_polearm' },
                    name: 'Pole Strike',
                });

                const result = await handle(action, makePlayerStats({ inventory: { equipped: ['Quarterstaff'] } }), CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe(
                    'Pole Strike requires you to be holding a Quarterstaff, Spear, or a weapon with the Heavy and Reach properties.',
                );
                // Extraction pin: the gate checks the resolved attack's weapon id.
                expect(isPolearmWeapon).toHaveBeenCalledWith('Pole Strike');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    type: 'automation',
                    automationType: 'pole_strike_refused',
                }));
            });

            it('refuses a non-attack record at the #803 rollType gate — zero spend', async () => {
                // The save lane stamps attackerName + attackName, so WITHOUT the
                // rollType gate a save record could reach the weapon check. The
                // #803 fold short-circuits: a non-attack record is never "the
                // triggering polearm attack" — refused before the weapon lookup.
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'save', attackerName: 'TestHero', attackName: 'Pike', bonus: 8 }, targetName: 'Dragon' });
                const action = makeAction({
                    automation: { trigger: 'after_attack_action_with_polearm', damage: '1d4' },
                    name: 'Pole Strike',
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Pike'] } });

                const result = await handle(action, stats, CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe(
                    'Pole Strike requires you to be holding a Quarterstaff, Spear, or a weapon with the Heavy and Reach properties.',
                );
                // The rollType fold short-circuits BEFORE the weapon lookup.
                expect(isPolearmWeapon).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
                    type: 'automation',
                    automationType: 'pole_strike_refused',
                }));
            });
        });

        describe('polearm trigger attack_roll path', () => {
            // FT-102: the fresh-turn gate reads _attackActionTakenRound (player)
            // + round from a fresh getCombatContext + lastAttack.attackerName.
            // Arm all three so the attack_roll path stays reachable.
            beforeEach(() => {
                armCombatPole();
            });

            it('should return attack_roll with Quarterstaff and explicit damage', async () => {
                isPolearmWeapon.mockResolvedValue(true);
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero', bonus: 7 }, targetName: 'Goblin' });
                const action = makeAction({
                    automation: {
                        trigger: 'after_attack_action_with_polearm',
                        damage: '1d4',
                        damageType: 'Bludgeoning',
                    },
                    name: 'Pole Strike',
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Quarterstaff'] }, proficiency: 2 });
                const allEquipment = [{ name: 'Quarterstaff', properties: [] }];

                const result = await handle(action, stats, CAMPAIGN_NAME, 'map', allEquipment);

                expect(result.type).toBe('attack_roll');
                expect(result.payload.attack.name).toBe('Pole Strike');
                expect(result.payload.attack.type).toBe('Bonus Action');
                expect(result.payload.attack.hitBonus).toBe(7);
                expect(result.payload.attack.damage).toBe('1d4');
                expect(result.payload.attack.damageType).toBe('Bludgeoning');
                expect(result.payload.attack.autoDamageFormula).toBe('1d4');
                expect(result.payload.attack.autoDamageName).toBe('Pole Strike');
                expect(result.payload.attack.range).toBe(MELEE_REACH_FEET);
                expect(result.payload.targetName).toBe('Goblin');
                expect(result.payload.sourceName).toBe('Pole Strike');
            });

            // No-fallback law (charter Class A — fixpass#1045 family sweep):
            // this test PREVIOUSLY pinned the `|| '1d4'` / `|| 'Bludgeoning'`
            // fabrication ("using default damage") — flipped to the refusal
            // behavior (strongest form). The production Pole Strike row
            // (2024/feats.json) DECLARES damage + damageType; a row missing
            // them is corrupt and refuses loudly with ZERO writes (the uses
            // decrement never runs).
            it('refuses a polearm row that declares no damage — never fabricates 1d4/Bludgeoning (Class A #1045)', async () => {
                isPolearmWeapon.mockResolvedValue(true);
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero', bonus: 5 }, targetName: 'Orc' });
                const action = makeAction({
                    automation: { trigger: 'after_attack_action_with_polearm' },
                    name: 'Polearm Master',
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Spear'] } });
                const allEquipment = [{ name: 'Spear', properties: [] }];
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                try {
                    const result = await handle(action, stats, CAMPAIGN_NAME, 'map', allEquipment);

                    expect(result.type).toBe('popup');
                    expect(result.payload.description).toBe('Polearm Master could not be used — its automation declares no usable damage. Nothing was spent.');
                    expect(consoleErrorSpy).toHaveBeenCalledWith(
                        '[bonusActionAttackHandler] Refusing Pole Strike leg — automation row declares no usable damage formula/damageType (a fabricated dice or damage type is forbidden):',
                        'TestHero',
                        'Polearm Master',
                        action.automation,
                    );
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });

            // No-fallback law (charter Class A — fixpass#1052, the #1045
            // follow-on #2 sibling face): the `?? (playerStats.proficiency || 0)`
            // tail on the last-attack bonus is retired — the gate proves the
            // stamp is this player's polearm ATTACK, and every attack stamp
            // carries `bonus`; a stamp missing it is corrupt (raw proficiency
            // without the ability modifier, or 0, is a fabricated to-hit).
            // Uses-bearing row: the refusal must land BEFORE the spend.
            it('refuses loudly with zero writes when the last attack stamp carries no bonus (Class A #1052)', async () => {
                isPolearmWeapon.mockResolvedValue(true);
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero' }, targetName: 'Goblin' });
                const action = makeAction({
                    automation: {
                        trigger: 'after_attack_action_with_polearm',
                        usesMax: 3,
                        resourceKey: 'polearmMaster',
                        damage: '1d4',
                        damageType: 'Bludgeoning',
                    },
                    name: 'Pole Strike',
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Spear'] } });
                const allEquipment = [{ name: 'Spear', properties: [] }];
                const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                try {
                    const result = await handle(action, stats, CAMPAIGN_NAME, 'map', allEquipment);

                    expect(result.type).toBe('popup');
                    expect(result.payload.description).toBe('Pole Strike could not be used — its triggering attack carries no usable bonus. Nothing was spent.');
                    expect(consoleErrorSpy).toHaveBeenCalledWith(
                        '[bonusActionAttackHandler] Refusing Pole Strike leg — last attack stamp carries no finite bonus (a fabricated to-hit is forbidden):',
                        'TestHero',
                        { rollType: 'attack', attackerName: 'TestHero' },
                    );
                    // Zero writes: the uses decrement never runs.
                    expect(setRuntimeValue).not.toHaveBeenCalled();
                } finally {
                    consoleErrorSpy.mockRestore();
                }
            });

            it('should return attack_roll with Heavy + Reach weapon', async () => {
                isPolearmWeapon.mockResolvedValue(true);
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero', bonus: 6 }, targetName: 'Troll' });
                const action = makeAction({
                    automation: {
                        trigger: 'after_attack_action_with_polearm',
                        extraDamageExpression: '1d4',
                        // Class A #1045: the row declares the damageType face
                        // the validate-first guard requires (the
                        // extraDamageExpression declared-field read stays pinned).
                        damageType: 'Bludgeoning',
                    },
                    name: 'Polearm Master',
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Glaive'] } });
                const allEquipment = [{ name: 'Glaive', properties: ['Heavy', 'Reach', 'Two-Handed'] }];

                const result = await handle(action, stats, CAMPAIGN_NAME, 'map', allEquipment);

                expect(result.type).toBe('attack_roll');
                expect(result.payload.attack.hitBonus).toBe(6);
                expect(result.payload.attack.autoDamageFormula).toBe('1d4');
            });

            it('should fall back to action name "Pole Strike" when action has no name', async () => {
                isPolearmWeapon.mockResolvedValue(true);
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero', bonus: 5 }, targetName: 'Goblin' });
                const action = makeAction({
                    automation: {
                        trigger: 'after_attack_action_with_polearm',
                        // Class A #1045: production row shape — the leg's
                        // validate-first guard requires the declared damage faces.
                        damage: '1d4',
                        damageType: 'Bludgeoning',
                    },
                    name: undefined,
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Halberd'] } });
                const allEquipment = [{ name: 'Halberd', properties: ['Heavy', 'Reach', 'Two-Handed'] }];

                const result = await handle(action, stats, CAMPAIGN_NAME, 'map', allEquipment);

                expect(result.type).toBe('attack_roll');
                expect(result.payload.attack.name).toBe('Pole Strike');
                expect(result.payload.attack.autoDamageName).toBe('Pole Strike');
            });

            it('should prefer damage over extraDamageExpression', async () => {
                isPolearmWeapon.mockResolvedValue(true);
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero', bonus: 5 }, targetName: 'Goblin' });
                const action = makeAction({
                    automation: {
                        trigger: 'after_attack_action_with_polearm',
                        damage: '2d6',
                        extraDamageExpression: '1d4',
                        // Class A #1045: the row declares the damageType face
                        // the validate-first guard requires.
                        damageType: 'Bludgeoning',
                    },
                    name: 'Pole Strike',
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Halberd'] } });
                const allEquipment = [{ name: 'Halberd', properties: ['Heavy', 'Reach', 'Two-Handed'] }];

                const result = await handle(action, stats, CAMPAIGN_NAME, 'map', allEquipment);

                expect(result.payload.attack.autoDamageFormula).toBe('2d6');
            });
        });

        describe('weaponRequirement trigger', () => {
            // handle() routes into the polearm gate via `isPolearm ||
            // weaponRequirement === 'quarterstaff_spear_heavy_reach'`. With the
            // trigger present the OR short-circuits, so this row ships the
            // weaponRequirement operand ALONE — the only pin that the second
            // operand routes into checkPolearmRequirement before dispatch.
            it('should run the polearm gate via weaponRequirement alone (no trigger)', async () => {
                isPolearmWeapon.mockResolvedValue(true);
                getCombatContext.mockResolvedValue({ round: 1 });
                getRuntimeValue.mockImplementation((_name, key) => (key === '_attackActionTakenRound' ? { round: 1, activeCreature: 'TestHero' } : null));
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero', attackName: 'Pike', bonus: 8 }, targetName: 'Dragon' });
                const action = makeAction({
                    automation: {
                        weaponRequirement: 'quarterstaff_spear_heavy_reach',
                        damage: '1d4',
                        damageType: 'Bludgeoning',
                    },
                    name: 'Pole Strike',
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Pike'] }, proficiency: 3 });
                const allEquipment = [{ name: 'Pike', properties: ['Heavy', 'Reach', 'Two-Handed'] }];

                const result = await handle(action, stats, CAMPAIGN_NAME, 'map', allEquipment);

                // Gate ran (findLastAttack + isPolearmWeapon on the lastAttack weapon id)…
                expect(findLastAttack).toHaveBeenCalledWith(CAMPAIGN_NAME);
                expect(isPolearmWeapon).toHaveBeenCalledWith('Pike');
                // …and with no trigger, dispatch terminates on the info popup
                // (no attack_roll fabricated for a trigger-less row).
                expect(result.type).toBe('popup');
                expect(automationInfoPopup).toHaveBeenCalledWith(action);
                expect(setRuntimeValue).not.toHaveBeenCalled();
            });
        });

        describe('combined trigger + uses tracking', () => {
            it('should validate polearm, decrement uses, then return attack_roll', async () => {
                isPolearmWeapon.mockResolvedValue(true);
                getCombatContext.mockResolvedValue({ round: 2 });
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero', bonus: 5 }, targetName: 'Goblin' });
                // B5-1: the CLA-143 arm marker is the canonical { round, activeCreature }
                // record; every OTHER key keeps the blanket 2 this test relied on.
                getRuntimeValue.mockImplementation((name, key) => (key === '_attackActionTakenRound' ? { round: 2, activeCreature: 'TestHero' } : 2));
                const action = makeAction({
                    automation: {
                        trigger: 'after_attack_action_with_polearm',
                        usesMax: 3,
                        resourceKey: 'warPriestUses',
                        damage: '1d4',
                        damageType: 'Bludgeoning',
                    },
                    name: 'War Priest Strike',
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Quarterstaff'] } });
                const allEquipment = [{ name: 'Quarterstaff', properties: [] }];

                const result = await handle(action, stats, CAMPAIGN_NAME, 'map', allEquipment);

                expect(result.type).toBe('attack_roll');
                expect(result.payload.attack.name).toBe('War Priest Strike');
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'TestHero',
                    'warPriestUses',
                    1,
                    CAMPAIGN_NAME,
                );
            });

            it('should return popup when polearm valid but uses exhausted', async () => {
                isPolearmWeapon.mockResolvedValue(true);
                getCombatContext.mockResolvedValue({ round: 1 });
                findLastAttack.mockResolvedValue({ attackEvent: { rollType: 'attack', attackerName: 'TestHero', bonus: 5 }, targetName: 'Goblin' });
                // FT-102: latch armed this round; uses exhausted — gate passes,
                // uses check pays the pinned refusal message.
                getRuntimeValue.mockImplementation((name, key) => (key === '_attackActionTakenRound' ? { round: 1, activeCreature: 'TestHero' } : 0));
                const action = makeAction({
                    automation: {
                        trigger: 'after_attack_action_with_polearm',
                        usesMax: 1,
                        resourceKey: 'warPriestUses',
                    },
                    name: 'War Priest Strike',
                });
                const stats = makePlayerStats({ inventory: { equipped: ['Quarterstaff'] } });

                const result = await handle(action, stats, CAMPAIGN_NAME, 'map', []);

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe(
                    'War Priest Strike has no uses remaining. Recharges on a Long Rest.',
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
            });
        });

        describe('disengage_end_grappled effect', () => {
            it('should remove grappled condition and show disengage message', async () => {
                getRuntimeValue.mockImplementation((name, key) => {
                    if (key === 'activeConditions') return ['grappled', 'fatigued'];
                    return null;
                });
                const action = makeAction({ automation: { effect: 'disengage_end_grappled' } });

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.payload.description).toBe(
                    'You take the Disengage action and the Grappled condition ends on you.',
                );
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'TestHero',
                    'activeConditions',
                    ['fatigued'],
                    CAMPAIGN_NAME,
                );
            });

            it('should not modify conditions if player is not grappled', async () => {
                getRuntimeValue.mockImplementation((name, key) => {
                    if (key === 'activeConditions') return ['fatigued'];
                    return null;
                });
                const action = makeAction({ automation: { effect: 'disengage_end_grappled' } });

                const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(result.payload.description).toBe(
                    'You take the Disengage action and the Grappled condition ends on you.',
                );
                // Census extension (owner ruling 2026-12-19): the leg ALWAYS
                // stamps the Disengage event (see the stamp pin below) — the
                // pin's intent is zero CONDITION rewrite, so filter the
                // activeConditions writes.
                const conditionWrites = setRuntimeValue.mock.calls.filter(
                    call => call[1] === 'activeConditions',
                );
                expect(conditionWrites).toHaveLength(0);
            });

            it('stamps the campaign lastDisengageAction event alongside the condition write (owner ruling 2026-12-19)', async () => {
                getRuntimeValue.mockImplementation((name, key) => {
                    if (key === 'activeConditions') return ['grappled'];
                    return null;
                });
                const action = makeAction({ name: 'Escape Artist', automation: { effect: 'disengage_end_grappled' } });

                await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                // The event — the 2024 Sentinel Guardian disjunct's own read
                // path (common/disengageEvent.js; real combatData cache is
                // cold → round 1). sourceName = the producing feat's row name.
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'campaign', 'lastDisengageAction',
                    expect.objectContaining({ creatureName: 'TestHero', sourceName: 'Escape Artist', round: 1 }),
                    CAMPAIGN_NAME,
                );
                // Alongside, never replacing: the Grappled removal still lands.
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'TestHero', 'activeConditions', [], CAMPAIGN_NAME,
                );
            });

            it('realizes the declared noOpportunityAttacks:true — writes the self no_opportunity_attacks te + expiry clock alongside the event (owner ruling B4-7, 2026-12-20)', async () => {
                getRuntimeValue.mockImplementation((name, key) => {
                    if (key === 'activeConditions') return ['grappled'];
                    return null;
                });
                // The production row shape carries the declared field (2024
                // feats.json — Boon Of Speed → Escape Artist, the only
                // disengage_end_grappled row); the leg realizes it via the #839
                // base-click rider shape — byte-mirror of the verified
                // bonusActionChoiceHandler.grantDisengage lane.
                const action = makeAction({
                    name: 'Escape Artist',
                    automation: { effect: 'disengage_end_grappled', noOpportunityAttacks: true },
                });

                await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                // Face 1 — the canonical self-target te row appended through
                // the canonical bucket seam (the rig's getter returns null →
                // the bucket starts empty).
                expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN_NAME);
                expect(writeTargetEffectsBucket).toHaveBeenCalledWith([
                    { target: 'TestHero', source: 'Escape Artist', effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
                ], CAMPAIGN_NAME);
                // Face 2 — the single until-start-of-next-turn expiry clock
                // (round-seam channel — the lifetime follows the duration
                // policy, no game timers).
                expect(addExpiration).toHaveBeenCalledWith({
                    attackerName: 'TestHero',
                    targetName: 'TestHero',
                    effects: [{ type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: 'Escape Artist', target: 'TestHero' }],
                    campaignName: CAMPAIGN_NAME,
                    rounds: undefined,
                    expireOnCreatureName: 'TestHero',
                });
                // Alongside, never replacing: the Grappled removal + event stamp
                // still land (pinned above).
                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'TestHero', 'activeConditions', [], CAMPAIGN_NAME,
                );
            });

            it('should handle case-insensitive grappled matching', async () => {
                getRuntimeValue.mockImplementation((name, key) => {
                    if (key === 'activeConditions') return ['Grappled', 'FATIGUED'];
                    return null;
                });
                const action = makeAction({ automation: { effect: 'disengage_end_grappled' } });

                await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'map', []);

                expect(setRuntimeValue).toHaveBeenCalledWith(
                    'TestHero',
                    'activeConditions',
                    ['FATIGUED'],
                    CAMPAIGN_NAME,
                );
            });
        });
    });
});
