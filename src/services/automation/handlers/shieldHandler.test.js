// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Shield spell reaction handler: toggleBuff seam + the rollbackNegatedAttack
// guard ladder (each guard branch pinned once) + the negation log row.
// Helper internals are owned by buffToggle.test.js / damageRollback.test.js —
// mocked here as delegation only.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle } from './shieldHandler.js';
import * as buffToggle from '../common/buffToggle.js';
import * as expirations from '../../rules/effects/expirations.js';
import * as damageUtils from '../../rules/combat/damageUtils.js';
import * as damageRollback from '../common/damageRollback.js';
import * as logService from '../../ui/logService.js';

vi.mock('../common/buffToggle.js', () => ({
    toggleBuff: vi.fn(),
}));

vi.mock('../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../common/damageRollback.js', () => ({
    findAttackRollAgainstTarget: vi.fn(),
    rollbackDamage: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

const mockPlayerStats = { name: 'TestCharacter' };
const mockCampaignName = 'test-campaign';

function makeAction(overrides = {}) {
    return {
        name: 'Shield',
        automation: { type: 'shield' },
        ...overrides,
    };
}

describe('shieldHandler', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('deactivation (wasActive): toggles the buff off and returns the expired popup without touching combat logic', async () => {
        buffToggle.toggleBuff.mockReturnValue({ wasActive: true });

        const result = await handle(makeAction(), mockPlayerStats, mockCampaignName, null);

        expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
            'TestCharacter',
            'Shield',
            { type: 'shield', effect: 'shield' },
            mockCampaignName
        );
        expect(expirations.addExpiration).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
        expect(result).toEqual({
            type: 'popup',
            payload: expect.objectContaining({
                type: 'automation_info',
                name: 'Shield',
                automationType: 'shield',
                description: 'Shield expired',
                automation: { type: 'shield' },
            }),
            resolved: true, // ledger #21 Design I — toggle COMMITTED (buff state written); charges the reaction
        });
    });

    it('activation with no combat context: schedules the self-removing expiration and skips the rollback lane', async () => {
        buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
        damageUtils.getCombatContext.mockResolvedValue(null);

        const result = await handle(makeAction(), mockPlayerStats, mockCampaignName, null);

        expect(expirations.addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestCharacter',
            targetName: 'TestCharacter',
            effects: [{ type: 'remove_active_buff', buffName: 'Shield' }],
            campaignName: mockCampaignName,
            expireOnCreatureName: 'TestCharacter',
        });
        expect(damageUtils.getCombatContext).toHaveBeenCalledWith(mockCampaignName);
        expect(damageRollback.findAttackRollAgainstTarget).not.toHaveBeenCalled();
        expect(damageRollback.rollbackDamage).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(result.payload.description).toBe(
            'Shield activated — +5 AC until start of your next turn, immune to Magic Missile'
        );
    });

    it('activation against a would-miss attack: rolls back the damage and logs the negation with interpolated names', async () => {
        // Custom names throughout pin the log-row interpolation (fixpass⚠#326
        // coexistence family): a hardcoded 'Shield'/default-name row cannot pass.
        buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
        damageUtils.getCombatContext.mockResolvedValue({});
        damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
            attackEvent: { d20: 2, bonus: 3, targetAc: 15, rawDamage: 7 },
            attackerName: 'Orc',
        });
        damageRollback.rollbackDamage.mockResolvedValue(7);

        const result = await handle(
            makeAction({ name: 'Arcane Shield' }),
            { name: 'CustomHero' },
            mockCampaignName,
            null
        );

        expect(damageRollback.findAttackRollAgainstTarget).toHaveBeenCalledWith('CustomHero', mockCampaignName);
        expect(damageRollback.rollbackDamage).toHaveBeenCalledWith('Orc', 'CustomHero', mockCampaignName, 'Arcane Shield');
        expect(logService.addEntry).toHaveBeenCalledWith(mockCampaignName, {
            type: 'ability_use',
            characterName: 'CustomHero',
            abilityName: 'Arcane Shield',
            description: "Arcane Shield retroactively negates Orc's attack — CustomHero is healed for 7 HP.",
            timestamp: expect.any(Number),
        });
        expect(result.payload.type).toBe('automation_info');
    });

    it.each([
        ['no attack event on record', { attackEvent: null, attackerName: 'Goblin' }],
        ['attacker name missing', { attackEvent: { d20: 2, bonus: 3, targetAc: 15, rawDamage: 10 }, attackerName: null }],
        ['attack still hits at the +5 AC boundary (rollTotal === targetAc + 5)', { attackEvent: { d20: 15, bonus: 5, targetAc: 15, rawDamage: 10 }, attackerName: 'Goblin' }],
        ['targetAc unknown', { attackEvent: { d20: 2, bonus: 3, targetAc: undefined, rawDamage: 10 }, attackerName: 'Goblin' }],
        ['no damage to heal (rawDamage absent falls back to 0)', { attackEvent: { d20: 2, bonus: 3, targetAc: 15, rawDamage: undefined }, attackerName: 'Goblin' }],
    ])('activation with %s: skips the rollback and the log', async (_label, attackResult) => {
        buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
        damageUtils.getCombatContext.mockResolvedValue({});
        damageRollback.findAttackRollAgainstTarget.mockResolvedValue(attackResult);

        await handle(makeAction(), mockPlayerStats, mockCampaignName, null);

        expect(damageRollback.rollbackDamage).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('activation when rollbackDamage heals nothing: skips the log row', async () => {
        buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
        damageUtils.getCombatContext.mockResolvedValue({});
        damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
            attackEvent: { d20: 2, bonus: 3, targetAc: 15, rawDamage: 10 },
            attackerName: 'Goblin',
        });
        damageRollback.rollbackDamage.mockResolvedValue(0);

        await handle(makeAction(), mockPlayerStats, mockCampaignName, null);

        expect(damageRollback.rollbackDamage).toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('a failing log write does not throw — the activation popup still resolves', async () => {
        buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
        damageUtils.getCombatContext.mockResolvedValue({});
        damageRollback.findAttackRollAgainstTarget.mockResolvedValue({
            attackEvent: { d20: 2, bonus: 3, targetAc: 15, rawDamage: 10 },
            attackerName: 'Goblin',
        });
        damageRollback.rollbackDamage.mockResolvedValue(10);
        logService.addEntry.mockRejectedValueOnce(new Error('log failure'));

        const result = await handle(makeAction(), mockPlayerStats, mockCampaignName, null);

        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('activated');
    });
});
