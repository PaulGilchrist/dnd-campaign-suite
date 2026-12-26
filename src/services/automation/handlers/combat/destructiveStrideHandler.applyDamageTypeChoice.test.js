// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Destructive Stride — applyDamageTypeChoice lane (first of quad; siblings cover
// handle / applyTargetChoice / skipTargetChoice in their own files). The modal
// sibling (DestructiveStrideModal.test.jsx) mocks this handler, so the
// handler-contract coverage below is unique to this file.
// Deterministic tests over stable seams: the case-sensitive DAMAGE_TYPES guard,
// activation runtime writes (damage type + active flag + CLA-113 speed_buff) and
// the name-scoped remove_active_buff clock, martial-arts die derivation with the
// fixpass#935/#1006 validate-first refusal family, target extraction, the campaign
// log line, and the { type:'modal', modalName:'destructiveStrideTarget' } handoff
// consumed by DestructiveStrideModal.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { applyDamageTypeChoice } from './destructiveStrideHandler.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

// CLA-113: the numeric +20 speed_boost grant rides addExpiration (CLA-067 lane).
vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

const campaignName = 'TestCampaign';

const SPEED_BUFF = {
    name: 'Destructive Stride',
    effect: 'speed_boost',
    speedBonus: 20,
    duration: 'until_end_of_turn',
};

function makePlayerStats(overrides = {}) {
    return {
        name: 'TestMonk',
        level: 5,
        class: {
            class_levels: [
                { level: 1, martial_arts_die: 4 },
                { level: 5, martial_arts_die: 6 },
            ],
        },
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: 'Destructive Stride',
        automation: {
            type: 'destructive_stride',
            ...overrides.automation,
        },
        ...overrides,
    };
}

function setupRuntimeMocks(mocks = {}) {
    runtimeState.getRuntimeValue.mockImplementation((player, prop, camp) => {
        const key = `${player}:${prop}:${camp}`;
        if (key in mocks) {
            return mocks[key];
        }
        return undefined;
    });
}

const combatSummaryWithTargets = {
    creatures: [
        { name: 'TestMonk', type: 'player', currentHp: 50, maxHp: 50, size: 'Medium' },
        { name: 'Goblin', type: 'monster', currentHp: 7, maxHp: 7, size: 'Small' },
        { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 15, size: 'Medium' },
    ],
};

describe('destructiveStrideHandler — applyDamageTypeChoice', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('damage type validation (case-sensitive DAMAGE_TYPES guard)', () => {
        // One representative per refusal reason: absent input, a plausible damage
        // type outside the Stride list, and a list member with wrong casing.
        const invalidTypes = [undefined, 'Poison', 'fire'];

        for (const invalid of invalidTypes) {
            it(`returns null with zero side effects for ${JSON.stringify(invalid)}`, async () => {
                const result = await applyDamageTypeChoice(makeAction(), makePlayerStats(), campaignName, invalid);

                expect(result).toBeNull();
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(addExpiration).not.toHaveBeenCalled();
                expect(combatData.getCombatSummary).not.toHaveBeenCalled();
                expect(logService.addEntry).not.toHaveBeenCalled();
            });
        }
    });

    describe('valid damage types', () => {
        // The full accepted set is the contract: dropping any member here means
        // the guard no longer accepts that canonical type.
        const validTypes = ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'];

        for (const type of validTypes) {
            it(`opens the target modal with chosenType ${type}`, async () => {
                setupRuntimeMocks();
                combatData.getCombatSummary.mockReturnValue(combatSummaryWithTargets);

                const result = await applyDamageTypeChoice(makeAction(), makePlayerStats(), campaignName, type);

                expect(result.type).toBe('modal');
                expect(result.modalName).toBe('destructiveStrideTarget');
                expect(result.payload.chosenType).toBe(type);
            });
        }
    });

    describe('activation state writes', () => {
        it('writes exactly damage type, active flag and the CLA-113 speed buff, and registers the monk-anchored removal clock', async () => {
            setupRuntimeMocks();
            combatData.getCombatSummary.mockReturnValue(combatSummaryWithTargets);

            await applyDamageTypeChoice(makeAction(), makePlayerStats(), campaignName, 'Fire');

            // The key set (not a call count) pins "no other writes" — a future
            // extra key fails here without brittling to harmless write splits.
            const calls = runtimeState.setRuntimeValue.mock.calls;
            expect(calls.map(c => c[1]).sort()).toEqual([
                'activeBuffs',
                'destructiveStrideActive',
                'destructiveStrideDamageType',
            ]);
            expect(calls).toContainEqual(['TestMonk', 'destructiveStrideDamageType', 'Fire', campaignName]);
            expect(calls).toContainEqual(['TestMonk', 'destructiveStrideActive', true, campaignName]);
            expect(calls).toContainEqual(['TestMonk', 'activeBuffs', [SPEED_BUFF], campaignName]);

            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
                attackerName: 'TestMonk',
                targetName: 'TestMonk',
                effects: [{ type: 'remove_active_buff', buffName: 'Destructive Stride' }],
                campaignName,
                expireOnCreatureName: 'TestMonk',
            }));
        });

        it('CLA-113: re-Stride in-window refreshes the speed_buff without stacking, preserving other buffs', async () => {
            setupRuntimeMocks({
                'TestMonk:activeBuffs:TestCampaign': [SPEED_BUFF, { name: 'Blessing', effect: 'other' }],
            });
            combatData.getCombatSummary.mockReturnValue(combatSummaryWithTargets);

            await applyDamageTypeChoice(makeAction(), makePlayerStats(), campaignName, 'Cold');

            const buffsCall = runtimeState.setRuntimeValue.mock.calls.find(a => a[1] === 'activeBuffs');
            expect(buffsCall[2]).toEqual([{ name: 'Blessing', effect: 'other' }, SPEED_BUFF]);
        });
    });

    describe('martial arts die', () => {
        // Both entries pin level-MATCHING: first-entry or last-entry lookup each
        // fail one of these two cases.
        const matchedLevels = [
            { level: 5, expected: 6 },
            { level: 1, expected: 4 },
        ];

        for (const { level, expected } of matchedLevels) {
            it(`uses the martial_arts_die of the class_levels entry matching level ${level}`, async () => {
                setupRuntimeMocks();
                combatData.getCombatSummary.mockReturnValue(combatSummaryWithTargets);

                const result = await applyDamageTypeChoice(
                    makeAction(), makePlayerStats({ level }), campaignName, 'Fire',
                );

                expect(result.payload.martialArtsDie).toBe(expected);
            });
        }

        // fixpass#935 (owner ruling 2026-12-21 THEME 1.2 — FLIPPED): the `|| 4`
        // fabrication is DELETED — guard-before-write: an absent/corrupt die
        // refuses LOUD with ZERO writes (no type/active writes, no speed buff,
        // no combat read, no log row, no modal handoff).
        const refusedDieCases = [
            ['no class_levels entry matches', { level: 10, class: { class_levels: [{ level: 1, martial_arts_die: 8 }] } }],
            ['class_levels is undefined', { class: {} }],
            ['the die byte is 0', { class: { class_levels: [{ level: 5, martial_arts_die: 0 }] } }],
            ['the die byte is a corrupt string', { class: { class_levels: [{ level: 5, martial_arts_die: 'abc' }] } }],
            // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
            // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger
            // subsumes isFinite (the finite-and-positive contract admitted it before).
            ['the die byte is a FRACTIONAL 1.5', { class: { class_levels: [{ level: 5, martial_arts_die: 1.5 }] } }],
        ];

        for (const [label, overrides] of refusedDieCases) {
            it(`refuses with ZERO writes when ${label} — the d4 fallback is deleted`, async () => {
                setupRuntimeMocks();
                const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

                const result = await applyDamageTypeChoice(
                    makeAction(), makePlayerStats(overrides), campaignName, 'Fire',
                );

                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe('Destructive Stride could not be used — its Martial Arts die is missing or corrupt. Nothing was spent.');
                expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
                expect(addExpiration).not.toHaveBeenCalled();
                expect(logService.addEntry).not.toHaveBeenCalled();
                expect(combatData.getCombatSummary).not.toHaveBeenCalled();
                expect(errSpy).toHaveBeenCalledTimes(1);
            });
        }
    });

    describe('target extraction', () => {
        it('targets is empty when the combat summary is missing', async () => {
            setupRuntimeMocks();
            combatData.getCombatSummary.mockReturnValue(null);

            const result = await applyDamageTypeChoice(makeAction(), makePlayerStats(), campaignName, 'Fire');

            expect(result.type).toBe('modal');
            expect(result.payload.targets).toEqual([]);
        });
    });

    describe('logging', () => {
        it('logs ability_use with the exact activation line', async () => {
            setupRuntimeMocks();
            combatData.getCombatSummary.mockReturnValue(combatSummaryWithTargets);

            await applyDamageTypeChoice(makeAction(), makePlayerStats(), campaignName, 'Fire');

            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: 'TestMonk',
                abilityName: 'Destructive Stride',
                description: 'Destructive Stride activated — Speed +20 ft (speed_boost) until end of turn, damage type set to Fire (d6).',
            }));
        });

        it('swallows addEntry rejection — still returns the modal and logs console.error', async () => {
            setupRuntimeMocks();
            combatData.getCombatSummary.mockReturnValue(combatSummaryWithTargets);
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            logService.addEntry.mockRejectedValueOnce(new Error('log failure'));

            const result = await applyDamageTypeChoice(makeAction(), makePlayerStats(), campaignName, 'Fire');

            expect(result.type).toBe('modal');
            expect(consoleErrorSpy).toHaveBeenCalledWith('[DestructiveStride] Error logging:', expect.any(Error));
        });
    });

    describe('modal payload composition', () => {
        it('payload is exactly { action, playerStats, campaignName, chosenType, martialArtsDie, targets } with the non-player roster projected', async () => {
            setupRuntimeMocks();
            combatData.getCombatSummary.mockReturnValue(combatSummaryWithTargets);

            const action = makeAction();
            const playerStats = makePlayerStats();
            const result = await applyDamageTypeChoice(action, playerStats, campaignName, 'Lightning');

            expect(Object.keys(result.payload).sort()).toEqual(
                ['action', 'campaignName', 'chosenType', 'martialArtsDie', 'playerStats', 'targets'],
            );
            expect(result.payload.action).toBe(action);
            expect(result.payload.playerStats).toBe(playerStats);
            expect(result.payload.campaignName).toBe(campaignName);
            expect(result.payload.chosenType).toBe('Lightning');
            expect(result.payload.martialArtsDie).toBe(6);
            // The roster projection: the monk is filtered out and each monster
            // carries exactly the five modal-consumed fields.
            expect(result.payload.targets).toEqual([
                { name: 'Goblin', type: 'monster', currentHp: 7, maxHp: 7, size: 'Small' },
                { name: 'Orc', type: 'monster', currentHp: 15, maxHp: 15, size: 'Medium' },
            ]);
        });
    });
});
