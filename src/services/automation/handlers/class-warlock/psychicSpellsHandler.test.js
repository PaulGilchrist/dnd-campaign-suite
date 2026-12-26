// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Deterministic handler-contract suite for the psychic_spells popup handler: pins the
// owned _<FeatureName>_damageType runtime key (exact-key pins, read-key/write-key
// pairing), the custom-damageType override path, the throws-on-undefined-name contract
// (this handler does NOT default its name, unlike siblings such as mistyWanderer), the
// skip-when-already-set guard (write skipped, log still fires), full-string own
// popup/log composition, campaign logging, and getPsychicSpellsConfig filtering/guards.
// All dependencies mocked at the module boundary. Only churns if handler behaviour
// changes on purpose.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { getPsychicSpellsConfig, handle } from './psychicSpellsHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');

const campaignName = 'TestCampaign';
const playerName = 'TestWarlock';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        automation: { passives: [] },
        ...overrides,
    };
}

function makeFeature(overrides = {}) {
    return {
        name: 'Psychic Spells',
        automation: {
            type: 'psychic_spells',
            damageType: 'Psychic',
            componentReduction: ['V', 'S'],
            spellSchools: ['enchantment', 'illusion'],
        },
        ...overrides,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    setRuntimeValue.mockImplementation(async () => {});
});

describe('psychicSpellsHandler', () => {
    describe('getPsychicSpellsConfig', () => {
        it('returns the psychic_spells passive, ignoring other passive types', () => {
            const config = { type: 'psychic_spells', name: 'Psychic Spells', damageType: 'Psychic', componentReduction: ['V', 'S'] };
            const playerStats = makePlayerStats({
                automation: {
                    passives: [
                        { type: 'some_other_feature' },
                        config,
                    ],
                },
            });
            expect(getPsychicSpellsConfig(playerStats)).toEqual(config);
        });

        it('returns undefined when playerStats or passives are null/undefined/missing', () => {
            expect(getPsychicSpellsConfig(null)).toBeUndefined();
            expect(getPsychicSpellsConfig({ name: 'Test' })).toBeUndefined();
            expect(getPsychicSpellsConfig(makePlayerStats({ automation: null }))).toBeUndefined();
            expect(getPsychicSpellsConfig(makePlayerStats({ automation: { passives: [] } }))).toBeUndefined();
        });
    });

    describe('handle', () => {
        it('writes the owned _Psychic_Spells_damageType key and returns the full popup when unset', async () => {
            getRuntimeValue.mockReturnValue(null);
            const action = makeFeature();

            const result = await handle(action, makePlayerStats(), campaignName);

            expect(getRuntimeValue).toHaveBeenCalledWith(playerName, '_Psychic_Spells_damageType', campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                '_Psychic_Spells_damageType',
                'Psychic',
                campaignName
            );
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Psychic Spells',
                    description: 'Psychic Spells: When you cast a Warlock spell that deals damage, you can change its damage type to Psychic. When you cast a Warlock spell that is an Enchantment or Illusion, you can do so without Verbal or Somatic components.',
                    automation: action.automation,
                },
            });
        });

        it('uses a custom automation damageType for both the runtime write and the popup text', async () => {
            getRuntimeValue.mockReturnValue(null);
            const action = makeFeature({ automation: { damageType: 'Force' } });

            const result = await handle(action, makePlayerStats(), campaignName);

            expect(setRuntimeValue).toHaveBeenCalledWith(
                playerName,
                '_Psychic_Spells_damageType',
                'Force',
                campaignName
            );
            expect(result.payload.description).toContain('damage type to Force');
        });

        it('skips the runtime write when a damageType is already set, but still logs', async () => {
            getRuntimeValue.mockReturnValue('Force');

            const result = await handle(makeFeature(), makePlayerStats(), campaignName);

            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(result.type).toBe('popup');
        });

        it('logs an ability_use entry with the full description to the campaign log', async () => {
            getRuntimeValue.mockReturnValue(null);

            await handle(makeFeature(), makePlayerStats(), campaignName);

            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Psychic Spells',
                description: 'Psychic Spells: Damage type can be changed to Psychic for Warlock spells that deal damage. Enchantment and Illusion Warlock spells require no Verbal or Somatic components.',
            });
        });

        it('throws when action.name is undefined (no default name in this handler)', async () => {
            getRuntimeValue.mockReturnValue(null);
            const action = makeFeature({ name: undefined });

            await expect(handle(action, makePlayerStats(), campaignName)).rejects.toThrow(TypeError);
        });
    });
});
