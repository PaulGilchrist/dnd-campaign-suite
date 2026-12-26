// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-379: War Bond (Eldritch Knight lv3, 2024).
// Owns the warBondHandler contract: handle() routing (refusal popup / auto-summon /
// warBondSummon chooser payload), handleSummon() persist + popup strings, handleBond()
// bonded-pool writes (cap, dedupe, inventory guard), and the CLA-379 campaign-log
// entries (ability_use + war_bond_refused fleet rows). Adjacent layers own their own
// tests: chooser modal registration (useCharActionsAutomation), chooser rendering
// (WarBondChooserModal.test.jsx), automation type registry (automationCollector.types.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle, handleSummon, handleBond } from './warBondHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const { getRuntimeValue, setRuntimeValue } = await import(
    '../../../../hooks/runtime/useRuntimeState.js'
);
const { addEntry } = await import('../../../ui/logService.js');

const BONDED_KEY = 'warBondWeapons';
const SUMMONED_KEY = 'warBondSummoned';

// NOTE: `automation` overrides MERGE into the defaults — the old form spread
// `...overrides` last, so an `automation` key wholesale-replaced the object and
// silently dropped `type` (caught by the exact-popup refusal assertion).
function makeAction(overrides = {}) {
    const { automation = {}, ...rest } = overrides;
    return {
        name: 'War Bond',
        automation: {
            type: 'war_bond_summon',
            action: 'bonus_action',
            bondedWeaponCount: 2,
            casting_time: '1 bonus action',
            ...automation,
        },
        ...rest,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestFighter',
        ...overrides,
    };
}

function makeInventoryStats(overrides = {}) {
    return makePlayerStats({
        inventory: {
            equipped: ['Scimitar', 'Longsword'],
            backpack: ['Shortbow'],
            ...overrides,
        },
    });
}

// Runtime router: only warBondWeapons is ever populated; everything else reads empty.
function bondedRouter(value) {
    return (_name, key) => (key === BONDED_KEY ? value : undefined);
}

describe('warBondHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handle', () => {
        it('refuses when nothing is bonded (empty pool, custom cap, missing storage): exact popup per cap, nothing persisted, war_bond_refused logged', async () => {
            // All three scenarios take the same bonded.length === 0 branch; they differ
            // only in the interpolated cap and where the pool is missing from.
            const scenarios = [
                {
                    bonded: [],
                    action: makeAction(),
                    popup: 'No bonded weapons. Use "Bond Weapon:" to bond a weapon first (up to 2).',
                    log: 'War Bond refused: no bonded weapons — use "Bond Weapon:" to bond a weapon first (up to 2). Nothing spent.',
                },
                {
                    bonded: [],
                    action: makeAction({ automation: { bondedWeaponCount: 5 } }),
                    popup: 'No bonded weapons. Use "Bond Weapon:" to bond a weapon first (up to 5).',
                    log: 'War Bond refused: no bonded weapons — use "Bond Weapon:" to bond a weapon first (up to 5). Nothing spent.',
                },
                {
                    // Storage missing entirely + automation omits bondedWeaponCount → cap defaults to 2.
                    bonded: undefined,
                    action: { name: 'War Bond', automation: { type: 'war_bond_summon' } },
                    popup: 'No bonded weapons. Use "Bond Weapon:" to bond a weapon first (up to 2).',
                    log: 'War Bond refused: no bonded weapons — use "Bond Weapon:" to bond a weapon first (up to 2). Nothing spent.',
                },
            ];

            for (const { bonded, action, popup, log } of scenarios) {
                vi.clearAllMocks();
                getRuntimeValue.mockImplementation(bondedRouter(bonded));

                const result = await handle(action, makePlayerStats(), 'test-campaign');

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'War Bond',
                        automationType: 'war_bond_summon',
                        description: popup,
                        automation: action.automation,
                    },
                });
                expect(setRuntimeValue).not.toHaveBeenCalled();
                // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet
                // idiom): fleet row shape — machine `reason` + abilityName + 'Nothing
                // spent.'; popup bytes pinned above.
                expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                    type: 'automation',
                    automationType: 'war_bond_refused',
                    reason: 'no_bonded_weapons',
                    characterName: 'TestFighter',
                    abilityName: 'War Bond',
                    description: log,
                }));
            }
        });

        it('auto-summons the only bonded weapon: persists, exact popup, ability_use logged', async () => {
            getRuntimeValue.mockImplementation(bondedRouter(['Longsword']));

            const action = makeAction();
            const result = await handle(action, makePlayerStats(), 'test-campaign');

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', SUMMONED_KEY, 'Longsword', 'test-campaign'
            );
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Bond',
                    automationType: 'war_bond_summon',
                    description: 'War Bond: Longsword is summoned to your hand.',
                    automation: action.automation,
                },
            });
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestFighter',
                abilityName: 'War Bond',
                description: "War Bond: Longsword is summoned to TestFighter's hand.",
            }));
        });

        it('returns the exact warBondSummon chooser payload for multiple bonded weapons — full pool passed untruncated, custom maxBonded — persisting nothing', async () => {
            // handle() must NOT trim the pool to maxBonded: the chooser modal owns
            // selection against maxChoices. Pool longer than the cap guards that.
            getRuntimeValue.mockImplementation(
                bondedRouter(['Scimitar', 'Longsword', 'Battleaxe', 'Dagger'])
            );

            const action = makeAction({ automation: { bondedWeaponCount: 3 } });
            const playerStats = makePlayerStats();
            const result = await handle(action, playerStats, 'test-campaign');

            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(result).toEqual({
                type: 'modal',
                modalName: 'warBondSummon',
                payload: {
                    action,
                    playerStats,
                    campaignName: 'test-campaign',
                    bondedWeapons: ['Scimitar', 'Longsword', 'Battleaxe', 'Dagger'],
                    maxBonded: 3,
                },
            });
        });
    });

    describe('handleSummon', () => {
        it('persists the selected weapon: exact popup with action-name and campaign pass-through, ability_use logged', async () => {
            const action = makeAction({ name: 'War Bond (Variant)' });
            const result = await handleSummon(
                action, makePlayerStats(), 'distinct-campaign', 'Mace'
            );

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', SUMMONED_KEY, 'Mace', 'distinct-campaign'
            );
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Bond (Variant)',
                    automationType: 'war_bond_summon',
                    description: 'War Bond (Variant): Mace is summoned to your hand.',
                    automation: action.automation,
                },
            });
            expect(addEntry).toHaveBeenCalledWith('distinct-campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestFighter',
                abilityName: 'War Bond (Variant)',
                description: "War Bond (Variant): Mace is summoned to TestFighter's hand.",
            }));
        });

        it('refuses null, undefined, and empty selections: popup, nothing persisted, refusal logged', async () => {
            for (const weapon of [null, undefined, '']) {
                const result = await handleSummon(
                    makeAction(),
                    makePlayerStats(),
                    'test-campaign',
                    weapon
                );

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe('No weapon selected.');
                expect(setRuntimeValue).not.toHaveBeenCalled();
                expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                    automationType: 'war_bond_refused',
                    reason: 'no_weapon_selected',
                    description: 'War Bond refused: no weapon selected. Nothing spent.',
                }));
            }
        });
    });

    describe('handleBond', () => {
        it('persists the bonded pool truncated at maxBonded: exact popup, ability_use logged', async () => {
            const stats = makeInventoryStats();
            stats.inventory.equipped = ['Scimitar', 'Longsword', 'Mace'];

            const result = await handleBond(
                ['Scimitar', 'Longsword', 'Mace'], stats, 'test-campaign', 2
            );

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', BONDED_KEY, ['Scimitar', 'Longsword'], 'test-campaign'
            );
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'War Bond',
                    description: 'Bonded Scimitar, Longsword (2/2). Summon a bonded weapon as a Bonus Action.',
                },
            });
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                abilityName: 'War Bond',
                description: 'War Bond: bonded Scimitar, Longsword (2/2).',
            }));
        });

        it('trims and dedupes repeated selections, defaulting the cap to 2', async () => {
            await handleBond([' Scimitar ', 'Scimitar'], makeInventoryStats(), 'test-campaign');

            expect(setRuntimeValue).toHaveBeenCalledWith(
                'TestFighter', BONDED_KEY, ['Scimitar'], 'test-campaign'
            );
        });

        it('refuses an empty selection: persists nothing and logs refusal', async () => {
            const result = await handleBond([], makeInventoryStats(), 'test-campaign', 2);

            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('No weapon selected to bond.');
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                automationType: 'war_bond_refused',
                reason: 'no_weapon_selected',
                description: 'War Bond refused: no weapon selected to bond. Nothing spent.',
            }));
        });

        it('refuses weapons not in inventory, naming them, persisting nothing, logging refusal', async () => {
            const result = await handleBond(
                ['Scimitar', 'Greataxe'], makeInventoryStats(), 'test-campaign', 2
            );

            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe(
                'Not in inventory: Greataxe. Bond only weapons you carry.'
            );
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                automationType: 'war_bond_refused',
                reason: 'not_in_inventory',
                description: 'War Bond refused: not in inventory: Greataxe — bond only weapons you carry. Nothing spent.',
            }));
        });
    });
});