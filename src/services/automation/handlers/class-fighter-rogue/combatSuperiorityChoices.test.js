// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// combatSuperiorityChoices.test.js — chooser-confirm lane contracts for the
// combat_superiority modal confirms: executeSweepingAttack, executeBaitAndSwitchChoice,
// executeCommanderStrikeChoice, executeRallyChoice (combatSuperiorityUtils.js) and
// validateSizeLimit (executeManeuver.js). Fully mocked, deterministic, turn-based.
// Coverage split (canonical owners): Sweeping hit/miss/5ft-gate/pending-clear and
// the finalDamage-vs-damageDealt-vs-refusal legs live in combatSuperiorityUtils.sweeping.test.js
// (MN-018); large_or_smaller acceptance and monsters.json size resolution live in
// validateSizeLimit.mn015.test.js. This file pins the CHOOSER-specific behaviour:
// guard popups, the finalDamage precedence + targetEffects registration on a plain
// hit, runtime-key writes, expiration payloads, the temp_hp log-row family, and the
// medium_or_smaller / one_size_larger size-limit branches. Happy-path tests omit
// maneuverName on purpose — they exercise the stock-name default.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    executeSweepingAttack,
    executeBaitAndSwitchChoice,
    executeCommanderStrikeChoice,
    executeRallyChoice,
    validateSizeLimit,
} from './combatSuperiorityHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../../services/rules/combat/damageUtils.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
import * as expirations from '../../../../services/rules/effects/expirations.js';
import * as tempHpService from '../../../../services/automation/handlers/buffs/tempHpService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async () => []),
    loadWildMagicSurgeTable: vi.fn(async () => []),
    loadMonsters: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'Goblin' }] }),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'Goblin' }] }),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 4 })),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const makePlayerStats = (overrides = {}) => ({
    name: 'TestFighter',
    proficiency: 3,
    abilities: [
        { name: 'STR', bonus: 4 },
        { name: 'DEX', bonus: 2 },
        { name: 'CON', bonus: 1 },
        { name: 'INT', bonus: 0 },
        { name: 'WIS', bonus: 0 },
        { name: 'CHA', bonus: 0 },
    ],
    level: 5,
    rules: '2024',
    attacks: [{ name: 'Longsword', weaponType: 'melee', damage: '1d8+4', damageType: 'slashing' }],
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
    ...overrides,
});

// ── executeSweepingAttack ──────────────────────────────────────────────

describe('executeSweepingAttack', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('refuses with a popup when there is no pending payload', async () => {
        getRuntimeValue.mockReturnValue(null);

        const result = await executeSweepingAttack(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Goblin'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Sweeping Attack');
        expect(result.payload.description).toContain('No pending data');
    });

    it('refuses with a popup when the chosen target is not a pending secondary', async () => {
        getRuntimeValue.mockReturnValue({
            dieValue: 4,
            damageType: 'slashing',
            targetName: 'Goblin',
            secondaryTargets: [{ name: 'Skeleton' }],
        });

        const result = await executeSweepingAttack(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Goblin'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.name).toBe('Sweeping Attack');
        expect(result.payload.description).toContain('Goblin is not a valid secondary target');
    });

    // Plain-hit leg: the engine's finalDamage (not the raw superiority die) is the
    // applied amount — on the damage claim AND on the secondary_damage te row —
    // and the pre-existing targetEffects are preserved. The refusal/intercept legs
    // of the same read are owned by combatSuperiorityUtils.sweeping.test.js.
    it('applies the engine finalDamage on a hit and registers the secondary_damage effect', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'pendingSweepingAttack') return {
                dieValue: 6,
                damageType: 'bludgeoning',
                primaryTarget: 'Goblin',
                targetName: 'Goblin',
                originalTotal: 20,
                originalD20Roll: 14,
                attackBonus: 6,
                secondaryTargets: [{ name: 'Ogre', ac: 11 }],
            };
            if (key === 'targetEffects') return [{ target: 'Existing', effect: 'prone' }];
            return undefined;
        });
        damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Ogre', ac: 11 }] });
        applyDamage.applyDamageToTarget.mockReturnValue({ finalDamage: 2 });

        const result = await executeSweepingAttack(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Ogre'
        );

        // The damage engine is handed the real combat context, target, die value and type.
        expect(applyDamage.applyDamageToTarget).toHaveBeenCalledWith(
            expect.objectContaining({ creatures: [{ name: 'Ogre', ac: 11 }] }),
            'Ogre',
            6,
            ['bludgeoning'],
            expect.objectContaining({ campaignName: 'test-campaign', attackerName: 'TestFighter' })
        );
        // finalDamage (2), never the raw die (6), rides the damage claim.
        expect(result.payload.description).toContain('hits Ogre');
        expect(result.payload.description).toContain('2 bludgeoning damage');
        expect(result.payload.description).not.toContain('6 bludgeoning');
        // The te row keeps existing effects and stamps the applied amount.
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            expect.arrayContaining([
                { target: 'Existing', effect: 'prone' },
                expect.objectContaining({
                    target: 'Ogre',
                    source: 'Sweeping Attack',
                    effect: 'secondary_damage',
                    value: 2,
                    damageType: 'bludgeoning',
                    duration: 'instant',
                }),
            ]),
            'test-campaign'
        );
    });
});

// ── Chooser-confirm guards (Bait and Switch / Commander's Strike / Rally) ──

// All three confirm legs share the guard contract: a missing target, playerStats,
// or campaignName is an honest refusal popup, never a partial write.
const CHOOSERS = [
    {
        name: 'Bait and Switch',
        run: (action, playerStats, campaignName, chosenName) =>
            executeBaitAndSwitchChoice(action, playerStats, campaignName, chosenName),
    },
    {
        name: "Commander's Strike",
        run: (action, playerStats, campaignName, chosenName) =>
            executeCommanderStrikeChoice(action, playerStats, campaignName, chosenName),
    },
    {
        name: 'Rally',
        run: (action, playerStats, campaignName, chosenName) =>
            executeRallyChoice({
                action, playerStats, campaignName, chosenName,
                totalHp: 8, extraHp: 4, description: 'Rally description',
            }),
    },
];

describe.each(CHOOSERS)('$name — chooser-confirm guard', ({ name, run }) => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('refuses with a No-target-selected popup when any required argument is missing', async () => {
        const action = { dieValue: 4, maneuverName: name };
        const missingArgs = [
            [makePlayerStats(), 'test-campaign', null],
            [null, 'test-campaign', 'Ally1'],
            [makePlayerStats(), null, 'Ally1'],
        ];

        for (const [playerStats, campaignName, chosenName] of missingArgs) {
            const result = await run(action, playerStats, campaignName, chosenName);
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe(name);
            expect(result.payload.description).toContain('No target selected');
        }
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(expirations.addExpiration).not.toHaveBeenCalled();
    });
});

// ── executeBaitAndSwitchChoice ─────────────────────────────────────────

describe('executeBaitAndSwitchChoice', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('arms the AC trio + next-turn-start expiration on the chosen ally and logs the use', async () => {
        // maneuverName omitted on purpose: the stock 'Bait and Switch' default renders.
        const result = await executeBaitAndSwitchChoice(
            { dieValue: 4 },
            makePlayerStats(),
            'test-campaign',
            'Ally1'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.name).toBe('Bait and Switch');
        expect(result.payload.description).toContain('Ally1 gains +4 AC');
        expect(result.payload.description).toContain("start of TestFighter's next turn");
        expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'baitAndSwitchActive', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'baitAndSwitchBonus', 4, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'baitAndSwitchSource', 'Bait and Switch', 'test-campaign');
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestFighter',
            targetName: 'Ally1',
            effects: [{ type: 'bait_and_switch_clear' }],
            campaignName: 'test-campaign',
            rounds: undefined,
            expireOnCreatureName: 'TestFighter',
        });
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].characterName).toBe('TestFighter');
        expect(result.logEntries[0].abilityName).toBe('Bait and Switch');
    });
});

// ── executeCommanderStrikeChoice ───────────────────────────────────────

describe('executeCommanderStrikeChoice', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('arms the damage-bonus trio on the chosen ally with NO expiration and logs the use', async () => {
        // maneuverName omitted on purpose: the stock "Commander's Strike" default renders.
        const result = await executeCommanderStrikeChoice(
            { dieValue: 4 },
            makePlayerStats(),
            'test-campaign',
            'Ally1'
        );

        expect(result.type).toBe('popup');
        expect(result.payload.name).toBe("Commander's Strike");
        expect(result.payload.description).toContain("Ally1 will add 4 to their next attack's damage roll");
        expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'commanderStrikeActive', true, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'commanderStrikeBonus', 4, 'test-campaign');
        expect(setRuntimeValue).toHaveBeenCalledWith('Ally1', 'commanderStrikeSource', "Commander's Strike", 'test-campaign');
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].characterName).toBe('TestFighter');
        expect(result.logEntries[0].abilityName).toBe("Commander's Strike");
    });
});

// ── executeRallyChoice ─────────────────────────────────────────────────

describe('executeRallyChoice', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('grants temp HP + rally_clear expiration on the chosen ally and rides the temp_hp log family', async () => {
        // maneuverName omitted on purpose: the stock 'Rally' default renders.
        const result = await executeRallyChoice({
            action: { dieValue: 4 },
            playerStats: makePlayerStats(),
            campaignName: 'test-campaign',
            chosenName: 'Ally1',
            totalHp: 8,
            extraHp: 4,
            description: 'Rally description',
        })

        expect(result.type).toBe('popup');
        expect(result.payload.name).toBe('Rally');
        expect(result.payload.description).toBe('Rally description');
        expect(tempHpService.setTempHp).toHaveBeenCalledWith('Ally1', 8, 'test-campaign');
        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestFighter',
            targetName: 'Ally1',
            effects: [{ type: 'rally_clear' }],
            campaignName: 'test-campaign',
            rounds: undefined,
            expireOnCreatureName: 'TestFighter',
        });
        expect(result.logEntries).toHaveLength(1);
        // #7 (owner ruling 2026-12-20 W-LOGFAMILY): the Rally grant rides the
        // dedicated temp_hp row class — canonical stamps targetName/amount/
        // sourceName (temp HP is neither the heal hp_change family nor a bare
        // ability_use); the die face stays as the row's event detail.
        expect(result.logEntries[0].type).toBe('temp_hp');
        expect(result.logEntries[0].targetName).toBe('Ally1');
        expect(result.logEntries[0].amount).toBe(8);
        expect(result.logEntries[0].sourceName).toBe('Rally');
        expect(result.logEntries[0].description).toContain('gains 8 temporary hit points');
        expect(result.logEntries[0].d10Roll).toBe(4);
    });
});

// ── validateSizeLimit ──────────────────────────────────────────────────

describe('validateSizeLimit', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('accepts a target within a medium_or_smaller / one_size_larger limit', async () => {
        const scenarios = [
            { sizeLimit: 'medium_or_smaller', targetSize: 'Small' },
            { sizeLimit: 'one_size_larger', targetSize: 'Large' },
        ];

        for (const { sizeLimit, targetSize } of scenarios) {
            damageUtils.getCombatContext.mockResolvedValue({
                creatures: [{ name: 'Goblin', size: targetSize }],
            });

            const result = await validateSizeLimit(
                { sizeLimit, name: 'Trip Attack' },
                'Goblin',
                'test-campaign',
                makePlayerStats({ size: 'Medium' })
            );

            expect(result).toEqual({ valid: true });
        }
    });

    it('refuses a target too large for the limit, naming the size and the cap', async () => {
        damageUtils.getCombatContext.mockResolvedValue({
            creatures: [{ name: 'Ogre', size: 'Large' }],
        });

        const tooLarge = await validateSizeLimit(
            { sizeLimit: 'medium_or_smaller', name: 'Trip Attack' },
            'Ogre',
            'test-campaign',
            makePlayerStats({ size: 'Medium' })
        );

        expect(tooLarge.valid).toBe(false);
        expect(tooLarge.description).toContain('Target is Large');
        expect(tooLarge.description).toContain('Medium or smaller');

        damageUtils.getCombatContext.mockResolvedValue({
            creatures: [{ name: 'Huge Beast', size: 'Huge' }],
        });

        const oneSizeOver = await validateSizeLimit(
            { sizeLimit: 'one_size_larger', name: 'Trip Attack' },
            'Huge Beast',
            'test-campaign',
            makePlayerStats({ size: 'Medium' })
        );

        expect(oneSizeOver.valid).toBe(false);
        expect(oneSizeOver.description).toContain('Target is Huge');
        expect(oneSizeOver.description).toContain('up to one size larger than you');
    });
});
