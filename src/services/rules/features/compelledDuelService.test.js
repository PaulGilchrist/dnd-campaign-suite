// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { triggerCompelledDuel } from './compelledDuelService.js';
import { executeHandler } from '../../automation/index.js';
import { getCombatContext, getTargetFromAttacker } from '../combat/damageUtils.js';
import { addEntry } from '../../ui/logService.js';

// Ownership: the producer (triggerSpells.js handleCompelledDuel) composes
// {spellSaveDc, targetName} into metaCtx upstream. THIS lane owns the exact
// executeHandler envelope — automation {type:'compelled_duel', saveDc passthrough,
// saveType:'WIS', targetName} — plus target resolution and the no-target refusal.
// The te stamp bytes + duration live in compelledDuelHandler.test.js (not duplicated
// here). This service stores no clock: the disk spell is level 1, concentration
// "Up to 1 minute" (combat-scoped), WIS save per its description.

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

vi.mock('../combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(),
}));

describe('compelledDuelService', () => {
    const campaignName = 'TestCampaign';
    const mapName = 'testMap';
    // The service only reads playerStats.name and forwards the object by identity.
    const playerStats = { name: 'Paladin' };
    // Disk-faithful spell (spells.json: level 1, WIS, concentration up to 1 minute).
    const spell = { name: 'Compelled Duel', level: 1 };

    beforeEach(() => {
        vi.resetAllMocks();
        // resetAllMocks() strips implementations; re-seed explicit baselines so each
        // test's overrides are deliberate and no mock default can satisfy an assertion.
        executeHandler.mockResolvedValue(null);
        addEntry.mockResolvedValue(undefined);
        getCombatContext.mockResolvedValue(null);
        getTargetFromAttacker.mockReturnValue(null);
    });

    describe('triggerCompelledDuel', () => {
        it('stamps the exact executeHandler envelope and forwards spell, collaborators, and the handler result by identity', async () => {
            const handlerResult = { type: 'popup', payload: { type: 'automation_info', description: 'Goblin must make a WIS save.' } };
            executeHandler.mockResolvedValue(handlerResult);

            const result = await triggerCompelledDuel(
                spell, { targetName: 'Goblin', spellSaveDc: 15 }, playerStats, campaignName, mapName);

            expect(executeHandler).toHaveBeenCalledTimes(1);
            const [action, stats, campaign, map] = executeHandler.mock.calls[0];
            expect(action).toEqual({
                name: 'Compelled Duel',
                spell,
                automation: { type: 'compelled_duel', saveDc: 15, saveType: 'WIS', targetName: 'Goblin' },
            });
            expect(action.spell).toBe(spell);
            expect(stats).toBe(playerStats);
            expect(campaign).toBe(campaignName);
            expect(map).toBe(mapName);
            expect(result).toBe(handlerResult);
        });

        it('resolves an armed target from combat context when metaCtx omits targetName', async () => {
            const cs = { creatures: [{ name: 'Orc' }] };
            getCombatContext.mockResolvedValue(cs);
            getTargetFromAttacker.mockReturnValue({ name: 'Orc' });

            await triggerCompelledDuel(spell, { spellSaveDc: 15 }, playerStats, campaignName, mapName);

            expect(getTargetFromAttacker).toHaveBeenCalledWith(cs, playerStats.name);
            expect(executeHandler).toHaveBeenCalledWith(
                expect.objectContaining({
                    automation: { type: 'compelled_duel', saveDc: 15, saveType: 'WIS', targetName: 'Orc' },
                }),
                playerStats, campaignName, mapName,
            );
        });

        // SP-026: an un-armed cast must refuse (no save prompt addressed to "Unknown"),
        // pop up, and log — the two distinct no-target resolution branches.
        it.each([
            ['no combat context', () => { }],
            ['combat context but the caster has no locked target', () => {
                getCombatContext.mockResolvedValue({ creatures: [{ name: 'Orc' }] });
                getTargetFromAttacker.mockReturnValue(null);
            }],
        ])('SP-026: refuses the cast (no handler, refusal popup + log) when %s', async (_label, seed) => {
            seed();
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

            const result = await triggerCompelledDuel(spell, {}, playerStats, campaignName, mapName);

            expect(executeHandler).not.toHaveBeenCalled();
            expect(result).toEqual({
                type: 'popup',
                payload: { type: 'automation_info', name: 'Compelled Duel', description: 'No target selected for Compelled Duel.' },
            });
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'automation',
                creatureName: playerStats.name,
                name: 'Compelled Duel',
                automationType: 'compelled_duel_refused',
                automationDetail: 'no_target',
                description: `${playerStats.name} cast Compelled Duel with no armed target — refused; no save prompt opened.`,
                timestamp: expect.any(Number),
            });
            expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('No target selected for Compelled Duel'));
            consoleSpy.mockRestore();
        });

        it('logs and re-throws the identical error when executeHandler rejects', async () => {
            const err = new Error('Handler failed');
            executeHandler.mockRejectedValue(err);
            const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

            await expect(triggerCompelledDuel(spell, { targetName: 'Goblin' }, playerStats, campaignName, mapName))
                .rejects.toBe(err);

            expect(consoleSpy).toHaveBeenCalledWith('[compelledDuelService] Failed to execute Compelled Duel handler:', err);
            consoleSpy.mockRestore();
        });
    });
});
