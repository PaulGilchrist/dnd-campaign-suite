// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Deterministic contract tests for coronaOfLightHandler: side-effect arguments,
// returned popup payload shape, empty-selection copy, and log-failure resilience.
// 2026-12-25 pass: test 3 strengthened (full popup contract + buff/storage
// side effects asserted under a rejected log); tests 1-2 kept as-is (strong,
// unique). Downstream consumption of `coronaOfLightEnemies` is covered by the
// coronaAuraUtils / aoeService / holyNimbus suites — this file pins the handler only.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/buffToggle.js', () => ({
    toggleBuff: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const { toggleBuff } = await import('../../common/buffToggle.js');
const { setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addExpiration } = await import('../../../rules/effects/expirations.js');
const { addEntry } = await import('../../../ui/logService.js');

const { activateCoronaOfLight } = await import('./coronaOfLightHandler.js');

const campaignName = 'TestCampaign';
const playerStats = { name: 'TestCleric' };

function makeAction(name = 'Corona of Light') {
    return {
        name,
        automation: { type: 'corona_of_light' },
    };
}

describe('coronaOfLightHandler.activateCoronaOfLight', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('toggles buff, stores enemies, stamps the finite 10-round combat-scoped clock, logs, and returns the automation_info popup — propagating the action name', async () => {
        // Custom name guards against hardcoding 'Corona of Light' in the
        // buff/expiration/log/popup payloads. 2026-11-29 OWNER-LAW reversion:
        // disk RAW (2024 classes.json Light Domain 17) authors "lasts for 1
        // minute" / duration '1_minute' — finite at 1 round = 6 seconds ⇒
        // rounds: 10 + until:'combat' sweep marker (the fix#24-era
        // rounds:Infinity sentinel is RETIRED; CLA-063's bare-Infinity-never-
        // swept bug stays fixed by the marker).
        const action = makeAction('Radiant Corona');
        const enemies = ['Goblin', 'Orc'];

        const result = await activateCoronaOfLight(action, playerStats, campaignName, enemies);

        expect(toggleBuff).toHaveBeenCalledWith(
            'TestCleric',
            'Radiant Corona',
            action.automation,
            campaignName,
            'TestCleric',
        );
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestCleric',
            'coronaOfLightEnemies',
            enemies,
            campaignName,
        );
        expect(addExpiration).toHaveBeenCalledWith({
            attackerName: 'TestCleric',
            targetName: 'TestCleric',
            effects: [{ type: 'remove_active_buff', buffName: 'Radiant Corona' }],
            campaignName,
            rounds: 10,
            until: 'combat',
        });
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'TestCleric',
            abilityName: 'Radiant Corona',
            description: 'TestCleric activated Corona of Light. Enemies: Goblin, Orc.',
        }));
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Radiant Corona',
                automationType: 'corona_of_light',
                automation: action.automation,
                description: 'Radiant Corona activated! Enemies with disadvantage on saves vs Fire/Radiant: Goblin, Orc.',
            },
        });
    });

    it('stores an empty enemy list, logs "none selected", and the popup says "all other creatures"', async () => {
        const action = makeAction();

        const result = await activateCoronaOfLight(action, playerStats, campaignName, []);

        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestCleric',
            'coronaOfLightEnemies',
            [],
            campaignName,
        );
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'ability_use',
            characterName: 'TestCleric',
            abilityName: 'Corona of Light',
            description: expect.stringContaining('none selected (all enemies affected)'),
        }));
        expect(result.payload.description).toContain('all other creatures');
    });

    it('survives a log-service failure: buff + enemy storage still land, error is console.error-ed, full popup still returns', async () => {
        const action = makeAction();
        const consoleErrorSpy = vi.spyOn(console, 'error').mockReturnValue();

        addEntry.mockRejectedValueOnce(new Error('Log service down'));

        const result = await activateCoronaOfLight(action, playerStats, campaignName, []);

        expect(toggleBuff).toHaveBeenCalledWith('TestCleric', 'Corona of Light', action.automation, campaignName, 'TestCleric');
        expect(setRuntimeValue).toHaveBeenCalledWith('TestCleric', 'coronaOfLightEnemies', [], campaignName);
        expect(consoleErrorSpy).toHaveBeenCalled();
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Corona of Light',
                automationType: 'corona_of_light',
                automation: action.automation,
                description: 'Corona of Light activated! Enemies with disadvantage on saves vs Fire/Radiant: all other creatures.',
            },
        });

        consoleErrorSpy.mockRestore();
    });
});
