// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import useAttackDamageResolution from './useAttackDamageResolution.js';

// Only true externals are mocked (runtime store, combat round, combat context,
// network log, damage application, mastery queries). diceRoller and the whole
// attack damage pipeline run REAL — blanket-mocking rollExpression fabricates
// phantom legs (e.g. flat 'rage_damage' → '2' is NOT rollable by the real
// dice grammar; only canonical 'rage_damage_d6' lands on the formula).
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    collectWeaponMastery: vi.fn(() => ({ baseMastery: null, extraMasteries: [] })),
    // Honest evaluator: resolves pure constants only, falsy for everything else.
    evaluateAutoExpression: vi.fn((expr) => /^\d+$/.test(String(expr).trim()) ? Number(expr) : null),
    hasTwoWeaponFighting: vi.fn(() => false),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => Promise.resolve({ total: 0 })),
}));

vi.mock('../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: vi.fn((name) => ({ baseName: name })),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { evaluateAutoExpression } from '../../services/combat/automation/automationService.js';
import { getCurrentCombatRound } from '../../services/encounters/combatData.js';

const mockCampaignName = 'test-campaign';

const mockPlayerStats = {
    name: 'TestFighter',
    level: 5,
    abilities: [
        { name: 'Strength', bonus: 3 },
        { name: 'Dexterity', bonus: 2 },
        { name: 'Wisdom', bonus: 4 },
    ],
    proficiency: 3,
    class: { name: 'Barbarian', class_levels: [{ level: 5, rage_damage: 2 }] },
    automation: { actions: [], passives: [] },
};

const RAGING_BUFFS = [
    { effect: 'advantage_attacks_advantage_against' }, // Reckless Attack marker
    { damageBonusExpression: '2' },                      // Rage damage marker
];

// CLA-147 canon (public/data/classes.json Frenzy, Path of the Berserker):
// rage_damage_d6 resolves via resolveDiceExpression tokens → '2d6' (rage_damage 2).
const FRENZY_ACTION = {
    name: 'Frenzy',
    type: 'damage_bonus',
    trigger: 'reckless_attack_hit_while_raging',
    damageExpression: 'rage_damage_d6',
    damageType: 'same_as_weapon',
    oncePerTurn: true,
};

function defaultRuntimeValue(_name, key) {
    if (key === 'activeBuffs') return RAGING_BUFFS;
    return null;
}

function runtimeDefaults() {
    getRuntimeValue.mockImplementation(defaultRuntimeValue);
}

function UseAttackDamageResolution(stats) {
    const setModalState = vi.fn();
    const rollDamage = vi.fn();
    const hook = useAttackDamageResolution({
        playerStats: stats,
        campaignName: mockCampaignName,
        mapName: null,
        popupHtml: null,
        setPopupHtml: vi.fn(),
        rollDamage,
        buildCtxSync: vi.fn(() => Promise.resolve({ targetName: 'Goblin' })),
        setModalState,
        setPendingDamage: vi.fn(),
        resumeRef: { current: null },
    });
    return { hook, rollDamage, setModalState };
}

describe('useAttackDamageResolution - automation damage trigger dispatch', () => {
    // Deterministic RNG: Math.random() → 0.99 makes diceRoller's
    // floor(Math.random() * sides) + 1 land every die on its max face
    // (IEEE-754: floor(0.99*12)=11 → 12, floor(0.99*6)=5 → 6, floor(0.99*4)=3 → 4),
    // so totals are exact pins rather than expect.any(Number).
    beforeEach(() => {
        vi.spyOn(Math, 'random').mockReturnValue(0.99);
        vi.clearAllMocks();
        getCurrentCombatRound.mockReturnValue(1);
        runtimeDefaults();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // fixpass#1126 S6: the monk weapon / unarmed strike rider describe retired with
    // the lane — its fixture pinned the fabricated '[fire]' default of the dead
    // '_Elemental_Attunement_option' read in attackRollBonuses.js (the disk row it
    // mirrored was the fabricated non-book level-10 'Elemental Strike', deleted).

    describe('GWM heavy weapon rider (melee_heavy_weapon_hit)', () => {
        const heavyAttack = {
            name: 'Greataxe', damage: '1d12+3', damageType: 'Slashing',
            weaponType: 'melee', properties: ['Heavy'],
        };
        const gwmAction = (damageType) => ({
            type: 'damage_bonus', trigger: 'melee_heavy_weapon_hit', damageExpression: '1d4', damageType,
        });

        it.each([
            { label: 'explicit Force type', action: gwmAction('Force'), expected: { formula: '1d12+3 [slashing] + 1d4 [force]', total: 19 } },
            { label: 'same_as_weapon borrows the weapon type', action: gwmAction('same_as_weapon'), expected: { formula: '1d12+3 [slashing] + 1d4 [slashing]', total: 19 } },
        ])('applies $label on a Heavy weapon hit', async ({ action, expected }) => {
            const { hook, rollDamage } = UseAttackDamageResolution({ ...mockPlayerStats, automation: { actions: [action], passives: [] } });

            await hook.resolveAttackDamage(heavyAttack, { hit: true });

            expect(rollDamage).toHaveBeenCalledTimes(1);
            expect(rollDamage).toHaveBeenCalledWith({
                name: 'Greataxe',
                formula: expected.formula,
                total: expected.total,
                rolls: [12, 4],
                modifier: 3,
                context: expect.any(Object),
            });
        });

        it('never rolls the rider die when the weapon is not Heavy', async () => {
            const { hook, rollDamage } = UseAttackDamageResolution({
                ...mockPlayerStats,
                automation: { actions: [gwmAction('Force')], passives: [] },
            });

            await hook.resolveAttackDamage({
                name: 'Longsword', damage: '1d8+3', damageType: 'Slashing',
                weaponType: 'melee', properties: [],
            }, { hit: true });

            // positive leg is pinned above — here the Heavy gate keeps 1d4 unspent
            expect(rollDamage).toHaveBeenCalledTimes(1);
            expect(rollDamage).toHaveBeenCalledWith({
                name: 'Longsword',
                formula: '1d8+3 [slashing]',
                total: 11,
                rolls: [8],
                modifier: 3,
                context: expect.any(Object),
            });
            expect(evaluateAutoExpression).not.toHaveBeenCalledWith('1d4', expect.anything());
        });
    });

    describe('Frenzy rider (reckless_attack_hit_while_raging)', () => {
        const frenzyAttack = {
            name: 'Greataxe', damage: '1d12+3', damageType: 'Slashing',
            weaponType: 'melee', properties: ['Heavy'], abilityName: 'Strength',
        };

        // One table, every gate face of the once-per-round contract: the positive
        // row proves the lane FIRES end-to-end; the skip rows prove each gate
        // (latch used / round advanced / rage buff / miss) withholds it. All rows
        // pin the full rollDamage shape, the exact latch record (or zero writes),
        // and the no-modal contract of the inline rider lane.
        it.each([
            {
                label: 'hits raging+reckless+Strength: rolls 2d6 once, stamps _frenzyUsedRound',
                hit: true,
                formula: '1d12+3 [slashing] + 2d6 [slashing]', total: 27, rolls: [12, 6, 6],
                stamp: { round: 1, activeCreature: 'TestFighter' },
            },
            {
                label: 'skips when already used this round, latch untouched',
                setup: () => getRuntimeValue.mockImplementation((_n, key) => {
                    if (key === '_frenzyUsedRound') return { round: 1, activeCreature: 'TestFighter' };
                    return defaultRuntimeValue(_n, key);
                }),
                hit: true,
                formula: '1d12+3 [slashing]', total: 15, rolls: [12],
                stamp: null,
            },
            {
                label: 're-arms when the round advanced',
                setup: () => {
                    getCurrentCombatRound.mockReturnValue(2);
                    getRuntimeValue.mockImplementation((_n, key) => {
                        if (key === '_frenzyUsedRound') return { round: 1, activeCreature: 'TestFighter' };
                        return defaultRuntimeValue(_n, key);
                    });
                },
                hit: true,
                formula: '1d12+3 [slashing] + 2d6 [slashing]', total: 27, rolls: [12, 6, 6],
                stamp: { round: 2, activeCreature: 'TestFighter' },
            },
            {
                label: 'skips when the rage buff is missing (no damageBonusExpression)',
                setup: () => getRuntimeValue.mockImplementation((_n, key) => {
                    if (key === 'activeBuffs') return [{ effect: 'advantage_attacks_advantage_against' }];
                    return null;
                }),
                hit: true,
                formula: '1d12+3 [slashing]', total: 15, rolls: [12],
                stamp: null,
            },
            {
                label: 'skips on a miss',
                hit: false,
                formula: '1d12+3 [slashing]', total: 15, rolls: [12],
                stamp: null,
            },
        ])('Frenzy: $label', async ({ setup, hit, formula, total, rolls, stamp }) => {
            setup?.();
            const { hook, rollDamage, setModalState } = UseAttackDamageResolution({
                ...mockPlayerStats,
                automation: { actions: [FRENZY_ACTION], passives: [] },
            });

            await hook.resolveAttackDamage(frenzyAttack, { hit });

            expect(rollDamage).toHaveBeenCalledTimes(1);
            expect(rollDamage).toHaveBeenCalledWith({
                name: 'Greataxe',
                formula,
                total,
                rolls,
                modifier: 3,
                context: expect.objectContaining({ hit }),
            });
            // featureRiders step null-clears unrelated keys on every attack —
            // pin the one frenzy latch write it must make (exact record, or none).
            const stampCalls = setRuntimeValue.mock.calls.filter(c => c[1] === '_frenzyUsedRound');
            if (stamp) {
                expect(stampCalls).toEqual([['TestFighter', '_frenzyUsedRound', stamp, mockCampaignName]]);
            } else {
                expect(stampCalls).toHaveLength(0);
            }
            // inline rider: no modal may open on the triggering attack
            const modalOpens = setModalState.mock.calls.filter(([u]) => Object.values(u || {}).some(Boolean));
            expect(modalOpens).toHaveLength(0);
        });
    });

    it('delivers base weapon damage only when automation is missing entirely', async () => {
        const { hook, rollDamage } = UseAttackDamageResolution({ ...mockPlayerStats, automation: undefined });

        await hook.resolveAttackDamage({
            name: 'Longsword', damage: '1d8+3', damageType: 'Slashing',
            weaponType: 'melee', properties: [],
        }, { hit: true });

        expect(rollDamage).toHaveBeenCalledTimes(1);
        expect(rollDamage).toHaveBeenCalledWith({
            name: 'Longsword',
            formula: '1d8+3 [slashing]',
            total: 11,
            rolls: [8],
            modifier: 3,
            context: expect.any(Object),
        });
    });
});
