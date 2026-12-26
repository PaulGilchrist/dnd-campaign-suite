// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useAttackDamageResolution from './useAttackDamageResolution.js';

// Lane: hook seam for advanced automations riding the REAL pipeline
// (buildPipelineForAction is NOT mocked). This lane pins that
// resolveAttackDamage dispatches cantrip damage riders (cantripBonuses
// step) into the rollDamage payload with the ' ± N [Cantrip]' suffix,
// and that each rider gate (cantrip detection, damage_bonus filter,
// option choice) refuses the fold honestly.
// Lane map (not restated here):
// - step-internal fold math + temp-HP picker commit economy →
//   services/combat/steps/features/cantripBonuses.test.js
// - picker pause/resume mechanics → .cantripTempHpResume.test.js
// - standalone seam's cantrip picker → .standaloneCantripPicker.test.js
// - Formula/normalizer math canon: normalizeAutoDamage.test.js.
// - Other damage_bonus triggers (monk/GWM/Frenzy): .automationDamage.test.js.

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    // Declared for boundary completeness (the damage pipeline imports all
    // three); unconfigured — this lane never overchannels.
    rollExpressionMaximized: vi.fn(),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
    loadCombatSummary: vi.fn(),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    getActiveBuffs: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    collectWeaponMastery: vi.fn(),
    evaluateAutoExpression: vi.fn(),
    hasTwoWeaponFighting: vi.fn(),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../services/rules/core/attackCalc.js', () => ({
    parseMagicItemName: vi.fn((name) => ({ baseName: name })),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { rollExpression } from '../../services/dice/diceRoller.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getActiveBuffs } from '../../services/automation/common/buffToggle.js';
import { collectWeaponMastery, evaluateAutoExpression, hasTwoWeaponFighting } from '../../services/combat/automation/automationService.js';

// Baseline character: knows the cantrip ONLY when spellAbilities says so.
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

// The cantrip-detection face: cantripBonuses finds the attack among the
// character's level-0 spells (its condition + handler isCantrip leg).
const cantripSpellAbilities = {
    spells: [{ name: 'Fire Bolt', level: 0 }],
};

// Single-option damage_bonus rider — applies without a stored choice.
const potentSpellcastingAction = {
    type: 'damage_bonus',
    trigger: 'weapon_attack_hit',
    options: ['Potent Spellcasting (Cantrip)'],
    name: 'Potent Spellcasting',
};

const cantripAttack = () => ({
    name: 'Fire Bolt',
    damage: '1d10',
    damageType: 'Fire',
    weaponType: 'ranged',
    properties: [],
});

function statsWithRider(overrides = {}) {
    return {
        ...mockPlayerStats,
        automation: {
            actions: [potentSpellcastingAction],
            passives: [],
        },
        spellAbilities: cantripSpellAbilities,
        ...overrides,
    };
}

describe('useAttackDamageResolution - advanced automations (cantrip damage riders)', () => {
    const modalState = {};
    const deps = {
        campaignName: 'test-campaign',
        mapName: null,
        popupHtml: null,
        setPopupHtml: vi.fn(),
        rollDamage: vi.fn(),
        buildCtx: vi.fn(() => Promise.resolve({ targetName: 'Goblin' })),
        buildCtxSync: vi.fn(() => Promise.resolve({ targetName: 'Goblin' })),
        modalState,
        setModalState: vi.fn((updates) => {
            if (typeof updates === 'function') {
                return updates(modalState);
            }
            Object.assign(modalState, updates);
        }),
    };

    function ResolveWith(playerStats) {
        const { resolveAttackDamage } = useAttackDamageResolution({
            ...deps,
            playerStats,
        });
        return resolveAttackDamage(cantripAttack());
    }

    beforeEach(() => {
        vi.clearAllMocks();
        rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
        getRuntimeValue.mockReturnValue(null);
        setRuntimeValue.mockReturnValue(undefined);
        getActiveBuffs.mockReturnValue([]);
        hasTwoWeaponFighting.mockReturnValue(false);
        collectWeaponMastery.mockReturnValue({ baseMastery: null, extraMasteries: [] });
        // Honest: real evaluateAutoExpression returns falsy for falsy
        // expressions (no tempHpExpression => no temp-HP grant path fires).
        evaluateAutoExpression.mockImplementation((expr) => (expr ? 5 : expr));
        getCombatContext.mockResolvedValue(null);
    });

    // Q13 signed fold (owner ruling 2026-12-19, #798 residual): "add your
    // Wisdom modifier" is RAW-SIGNED — the cantripBonuses zero-floor is
    // REMOVED, so a negative WIS folds ' - N' and SUBTRACTS from the rolled
    // total (pre-fix it clamped to 0 — the adder was silently forfeited).
    it.each([
        { case: 'a positive Wisdom folds as " + N"', wisBonus: 4, formula: '1d10 [fire] + 4 [Cantrip]', total: 9 }, // base roll 5 + WIS 4
        { case: 'a negative Wisdom folds SIGNED as " - N" (never clamps)', wisBonus: -2, formula: '1d10 [fire] - 2 [Cantrip]', total: 3 }, // base roll 5 − WIS 2
    ])('routes the cantrip rider to rollDamage: $case', async ({ wisBonus, formula, total }) => {
        await ResolveWith(statsWithRider({ abilities: [{ name: 'Wisdom', bonus: wisBonus }] }));

        expect(deps.rollDamage).toHaveBeenCalledTimes(1);
        const payload = deps.rollDamage.mock.calls[0][0];
        expect(payload.name).toBe('Fire Bolt');
        expect(payload.formula).toBe(formula);
        expect(payload.total).toBe(total);
        // No tempHpExpression on this rider — the temp-HP grant path must not fire.
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'tempHp', expect.anything(), 'test-campaign');
    });

    // Each refusal face pins ONE distinct cantripBonuses gate — the base
    // formula must pass through byte-clean when the rider does not apply.
    it.each([
        {
            case: 'the cantrip is detected but no damage_bonus rider exists',
            stats: () => ({ ...mockPlayerStats, spellAbilities: cantripSpellAbilities }),
        },
        {
            case: 'the rider exists but spellAbilities is missing (not detected as cantrip)',
            stats: () => statsWithRider({ spellAbilities: undefined }),
        },
        {
            case: 'the rider ships multiple options and none is chosen yet',
            stats: () => statsWithRider({
                automation: {
                    actions: [{ ...potentSpellcastingAction, options: ['Divine Strike', 'Potent Spellcasting'] }],
                    passives: [],
                },
            }),
        },
    ])('does not add the cantrip bonus when $case', async ({ stats }) => {
        await ResolveWith(stats());

        expect(deps.rollDamage).toHaveBeenCalledTimes(1);
        const payload = deps.rollDamage.mock.calls[0][0];
        expect(payload.name).toBe('Fire Bolt');
        expect(payload.formula).toBe('1d10 [fire]'); // base roll only — no bonus leaked
        expect(payload.total).toBe(5);
    });
});