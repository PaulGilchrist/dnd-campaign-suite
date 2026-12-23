// @maintained-by-ai 2026-10-15
// Deterministic unit contract for superiorHunterDefenseHandler: RAW trigger gates
// (no-attack / wrong-target / miss / round-latch refusal), resistance-type selection,
// retroactive healing, latch serialization (CLA-371), and the single merged
// setRuntimeObject buff+expiration write (CLA-345). Mocks are stable module seams;
// message and byte-shape pins are intentional regression locks, not brittle drift.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './superiorHunterDefenseHandler.js';
import * as damageRollback from '../../common/damageRollback.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(() => Promise.resolve({ actualHeal: 0, oldHp: 0, newHp: 0 })),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

const { getRuntimeValue, setRuntimeValue, setRuntimeObject } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');
const { applyHealingToTarget } = await import('../../../rules/combat/applyHealing.js');
const { getCombatContext } = await import('../../../rules/combat/damageUtils.js');
const { getCurrentCombatRound } = await import('../../../encounters/combatData.js');

function makePlayerStats(overrides = {}) {
    return {
        name: 'Test Ranger',
        level: 15,
        ...overrides,
    };
}

function makeAction(overrides = {}) {
    return {
        name: "Superior Hunter's Defense",
        automation: {
            type: 'superior_hunter_defense',
            casting_time: '1 reaction',
            ...overrides.automation,
        },
        ...overrides,
    };
}

describe('superiorHunterDefenseHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks clears calls but NOT implementations — restore the
        // factory defaults so mockResolvedValue/mockReturnValue set by one
        // test cannot leak into the next (a leaked null made the
        // no-actualHeal test pass vacuously).
        getCombatContext.mockResolvedValue({});
        getCurrentCombatRound.mockReturnValue(1);
        addEntry.mockResolvedValue(undefined);
    });

    describe('handle', () => {
        it('returns error popup when no last attack exists', async () => {
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: null,
                attackerName: null,
                targetName: null,
                primaryDamage: 0,
                secondaryDamage: 0,
                totalDamage: 0,
                damageTypes: [],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe("Superior Hunter's Defense");
            expect(result.payload.description).toContain('No recent attack found');
            expect(result.payload.description).toContain('can only be used after taking damage');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeObject).not.toHaveBeenCalled();
            // S253 (Class D refusal-row family): the W13=A refusal row rides the
            // popup — exact token/why/stamps. "Nothing spent." stays honest (the
            // refusal sits BEFORE the latch stamp and any spend).
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
                reason: 'no_recent_attack',
                characterName: 'Test Ranger',
                abilityName: "Superior Hunter's Defense",
                description: "Superior Hunter's Defense refused: no recent attack found. Superior Hunter's Defense can only be used after taking damage in combat. Nothing spent.",
                timestamp: expect.any(Number),
            });
        });

        it('2024: returns the damage-variant no-attack popup and logs the matching refusal row', async () => {
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: null,
                attackerName: null,
                targetName: null,
                primaryDamage: 0,
                secondaryDamage: 0,
                totalDamage: 0,
                damageTypes: [],
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('No recent damage found');
            // S253: one blocker (absent lastAttack record), one token — the 2024
            // copy names the missing DAMAGE record, the why rides the variant copy.
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
                reason: 'no_recent_attack',
                characterName: 'Test Ranger',
                abilityName: "Superior Hunter's Defense",
                description: "Superior Hunter's Defense refused: no recent damage found. Superior Hunter's Defense can only be used after taking damage in combat. Nothing spent.",
                timestamp: expect.any(Number),
            });
        });

        it('returns error when last attack did not target the player', async () => {
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', damageApplied: true, primaryDamage: 10 },
                attackerName: 'Goblin',
                targetName: 'Other Player',
                primaryDamage: 10,
                secondaryDamage: 0,
                totalDamage: 10,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe("Superior Hunter's Defense");
            expect(result.payload.description).toContain('did not target you');
            expect(result.payload.description).toContain('can only be used shortly after taking damage');
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(setRuntimeObject).not.toHaveBeenCalled();
            // S253: exact W13=A refusal row — 'not_target_of_last_attack' (the
            // Dampen-lane non-halving twin token), why rides the variant popup copy.
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
                reason: 'not_target_of_last_attack',
                characterName: 'Test Ranger',
                abilityName: "Superior Hunter's Defense",
                description: "Superior Hunter's Defense refused: the last attack did not target you. Superior Hunter's Defense can only be used shortly after taking damage. Nothing spent.",
                timestamp: expect.any(Number),
            });
        });

        // B2-9(a) lane split (owner ruling 2026-12-20): the resistance buff +
        // merged expiration are 2024-lane artifacts — the 2024 text grants
        // RESISTANCE ("give yourself Resistance ... until the end of the current
        // turn"); the 2014 text grants HALVING only (Uncanny Dodge), pinned in
        // the 5e halve lane below (rules-absent → '5e').
        it('2024: applies resistance buff and returns success popup', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', damageApplied: true, primaryDamage: 15, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 15,
                secondaryDamage: 0,
                totalDamage: 15,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('Resistance to fire damage');
            expect(result.payload.description).toContain('15 fire');

            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({
                            name: "Superior Hunter's Defense",
                            effect: 'damage_resistance',
                            duration: 'until_end_of_current_turn',
                            resistanceTypes: ['fire'],
                        }),
                    ]),
                }),
                'test-campaign'
            );

            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                characterName: 'Test Ranger',
                abilityName: "Superior Hunter's Defense",
            }));
        });

        it('manages existing buffs correctly when adding the resistance buff', async () => {
            // Preserve existing buffs and replace existing Superior Hunter Defense
            const existingBuffs = [
                { name: 'Shield', effect: 'ac_bonus', resistanceTypes: [] },
                { name: "Superior Hunter's Defense", effect: 'damage_resistance', resistanceTypes: ['cold'] },
            ];
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'activeBuffs') return existingBuffs;
                return null;
            });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'acid', primaryDamage: 8, targetName: 'Test Ranger' },
                attackerName: 'Ooze',
                targetName: 'Test Ranger',
                primaryDamage: 8,
                secondaryDamage: 0,
                totalDamage: 8,
                damageTypes: ['acid'],
            });

            await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            const buffsArg = setRuntimeObject.mock.calls.find(c => c[1]?.activeBuffs)[1].activeBuffs;

            // Shield preserved
            expect(buffsArg).toEqual(expect.arrayContaining([
                expect.objectContaining({ name: 'Shield' }),
            ]));

            // Only one Superior Hunter Defense buff (replaced, not duplicated)
            const shdBuffs = buffsArg.filter(b => b.name === "Superior Hunter's Defense");
            expect(shdBuffs).toHaveLength(1);
            expect(shdBuffs[0].resistanceTypes).toEqual(['acid']);
        });

        // fixpass#1142 (S80 face [b]) FLIP — the old pin blessed the
        // `|| 'untyped'` fabrication (resistanceTypes: ['untyped'] + popup
        // copy). The resistance-meaningfulness census: 'untyped' is a
        // DISPLAY-only token (handleAoeDamage.js:97), ZERO 'untyped'
        // resistances exist in public/data, this handler was its ONLY
        // resistanceTypes writer, and typeless damage never resolves through
        // resistance matching — the buff could NEVER halve anything. MUTANT:
        // revert the tail → the not.toHaveBeenCalledSetObject census reddens.
        it('2024 typeless record: refuses BEFORE the spend — no untyped buff, no latch, loud refusal', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { primaryDamage: 5, targetName: 'Test Ranger' },
                attackerName: 'Skeleton',
                targetName: 'Test Ranger',
                primaryDamage: 5,
                secondaryDamage: 0,
                totalDamage: 5,
                damageTypes: [],
            });
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            // The meaningless resistanceTypes: ['untyped'] write is GONE.
            expect(setRuntimeObject).not.toHaveBeenCalled();
            // Pre-spend refusal: the latch is NOT stamped (refusals do not charge).
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('no damage type');
            expect(result.payload.description).not.toContain('untyped');
            // W13=A refusal row: machine reason + honest Nothing spent.
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                reason: 'no_damage_type',
                description: expect.stringContaining('Nothing spent.'),
            }));
            expect(errSpy).toHaveBeenCalled();
            errSpy.mockRestore();
        });

        // fixpass#1142 (S80 face [b]): the 5e halving leg is TYPE-BLIND — a
        // typeless record proceeds (unlike the 2024 resistance grant) and every
        // claim surface carries NO type word (honest absence; the heal-log note
        // is the Class D face: same row class → same claims).
        it('5e typeless record: halves and proceeds — claims carry no type word', async () => {
            getRuntimeValue.mockReturnValue([]);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 2, oldHp: 10, newHp: 12 });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { primaryDamage: 5, targetName: 'Test Ranger' },
                attackerName: 'Skeleton',
                targetName: 'Test Ranger',
                primaryDamage: 5,
                secondaryDamage: 0,
                totalDamage: 5,
                damageTypes: [],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign'); // rules absent → '5e'

            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Test Ranger', 2, 'test-campaign');
            expect(result.payload.description).toContain("halved the attack's damage");
            expect(result.payload.description).not.toContain('untyped');
            const notes = addEntry.mock.calls.map(c => c[1]?.note).filter(Boolean);
            expect(notes.join(' ')).toContain('from 5 damage halved');
            expect(notes.join(' ')).not.toContain('untyped');
        });

        it('uses totalDamage in the popup description', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'lightning', primaryDamage: 10, targetName: 'Test Ranger' },
                attackerName: 'Storm Giant',
                targetName: 'Test Ranger',
                primaryDamage: 10,
                secondaryDamage: 5,
                totalDamage: 15,
                damageTypes: ['lightning'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain('15 lightning');
        });

        it('grants resistance to secondary damage type when secondary damage exceeds primary', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'Slashing', primaryDamageType: 'Slashing', secondaryDamageType: 'Necrotic', primaryDamage: 11, secondaryDamage: 17, targetName: 'Test Ranger' },
                attackerName: 'Death Knight',
                targetName: 'Test Ranger',
                primaryDamage: 11,
                secondaryDamage: 17,
                totalDamage: 28,
                damageTypes: ['Slashing'],
                primaryDamageType: 'Slashing',
                secondaryDamageType: 'Necrotic',
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain('Resistance to Necrotic damage');
            expect(result.payload.description).toContain('17 Necrotic');
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({ resistanceTypes: ['necrotic'] }),
                    ]),
                }),
                'test-campaign'
            );
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                description: expect.stringContaining('Resistance to Necrotic'),
            }));
        });

        it('grants resistance to primary damage type when primary exceeds secondary', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'Slashing', primaryDamageType: 'Slashing', secondaryDamageType: 'Necrotic', primaryDamage: 17, secondaryDamage: 11, targetName: 'Test Ranger' },
                attackerName: 'Death Knight',
                targetName: 'Test Ranger',
                primaryDamage: 17,
                secondaryDamage: 11,
                totalDamage: 28,
                damageTypes: ['Slashing'],
                primaryDamageType: 'Slashing',
                secondaryDamageType: 'Necrotic',
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain('Resistance to Slashing damage');
            expect(result.payload.description).toContain('17 Slashing');
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({ resistanceTypes: ['slashing'] }),
                    ]),
                }),
                'test-campaign'
            );
        });

        it('grants resistance to secondary damage type when primary and secondary are equal', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'Fire', primaryDamageType: 'Fire', secondaryDamageType: 'Cold', primaryDamage: 10, secondaryDamage: 10, targetName: 'Test Ranger' },
                attackerName: 'Dragon',
                targetName: 'Test Ranger',
                primaryDamage: 10,
                secondaryDamage: 10,
                totalDamage: 20,
                damageTypes: ['Fire'],
                primaryDamageType: 'Fire',
                secondaryDamageType: 'Cold',
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain('Resistance to Cold damage');
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({ resistanceTypes: ['cold'] }),
                    ]),
                }),
                'test-campaign'
            );
        });

        it('handles null stored activeBuffs by treating as empty array', async () => {
            getRuntimeValue.mockReturnValue(null);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 7, targetName: 'Test Ranger' },
                attackerName: 'Fire Elemental',
                targetName: 'Test Ranger',
                primaryDamage: 7,
                secondaryDamage: 0,
                totalDamage: 7,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({ resistanceTypes: ['fire'] }),
                    ]),
                }),
                'test-campaign'
            );
        });

        it('heals the target for half the resisted damage amount', async () => {
            getRuntimeValue.mockReturnValue([]);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 7, oldHp: 150, newHp: 157 });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'Slashing', primaryDamageType: 'Slashing', secondaryDamageType: null, primaryDamage: 15, secondaryDamage: 0, targetName: 'Test Ranger' },
                attackerName: 'Orc',
                targetName: 'Test Ranger',
                primaryDamage: 15,
                secondaryDamage: 0,
                totalDamage: 15,
                damageTypes: ['Slashing'],
                primaryDamageType: 'Slashing',
                secondaryDamageType: null,
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(applyHealingToTarget).toHaveBeenCalledWith(
                expect.anything(),
                'Test Ranger',
                7,
                'test-campaign'
            );
            expect(result.payload.description).toContain('Retroactively healed for 7 HP');
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                description: expect.stringContaining('Retroactively healed for 7 HP'),
            }));
        });

        it('handles addEntry rejection for heal logging without breaking', async () => {
            getRuntimeValue.mockReturnValue([]);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 5, oldHp: 10, newHp: 15 });
            addEntry.mockImplementation(() => Promise.reject(new Error('log error')));
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 10, targetName: 'Test Ranger' },
                attackerName: 'Fire Elemental',
                targetName: 'Test Ranger',
                primaryDamage: 10,
                secondaryDamage: 0,
                totalDamage: 10,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain("halved the attack's fire damage");
            expect(result.payload.description).toContain('Retroactively healed for 5 HP');
        });

        it('uses custom action name when provided', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 5, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 5,
                secondaryDamage: 0,
                totalDamage: 5,
                damageTypes: ['fire'],
            });

            const customAction = makeAction({ name: 'Custom Feature Name' });
            const result = await handle(customAction, makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.name).toBe('Custom Feature Name');
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({ name: 'Custom Feature Name' }),
                    ]),
                }),
                'test-campaign'
            );
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                abilityName: 'Custom Feature Name',
            }));
        });

        it('handles when combat context is null', async () => {
            getRuntimeValue.mockReturnValue([]);
            getCombatContext.mockResolvedValueOnce(null);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 12, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 12,
                secondaryDamage: 0,
                totalDamage: 12,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain("halved the attack's fire damage");
            expect(result.payload.description).not.toContain('healed');
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
            }));
        });

        it('handles healResult with no actualHeal property', async () => {
            getRuntimeValue.mockReturnValue([]);
            applyHealingToTarget.mockResolvedValue({ oldHp: 10, newHp: 10 });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 10, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 10,
                secondaryDamage: 0,
                totalDamage: 10,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            // cs defaults to {} (truthy) so the heal runs and the
            // healResult?.actualHeal ?? 0 fallback is genuinely exercised.
            expect(applyHealingToTarget).toHaveBeenCalled();
            expect(result.payload.description).not.toContain('healed');
            expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'hp_change',
            }));
        });

        it('handles attack with no totalDamage falling back to 0', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 10, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 10,
                secondaryDamage: 0,
                totalDamage: 0,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain('0 fire');
        });

        it('uses playerStats computedStats as fallback for HP values', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'activeBuffs') return [];
                return undefined;
            });
            applyHealingToTarget.mockResolvedValue({ actualHeal: 3, oldHp: 10, newHp: 13 });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', primaryDamage: 6, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 6,
                secondaryDamage: 0,
                totalDamage: 6,
                damageTypes: ['fire'],
            });

            const playerStats = makePlayerStats({
                computedStats: { currentHp: 10, maxHp: 20 },
            });

            await handle(makeAction(), playerStats, 'test-campaign');

            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                currentHp: 10,
                maxHp: 20,
            }));
        });

        it('refuses when primaryDamage is 0 (no damage dealt — CLA-371 hit gate)', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', hit: true, primaryDamage: 0, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 0,
                secondaryDamage: 0,
                totalDamage: 0,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain('dealt you no damage');
            expect(result.payload.description).toContain('Reaction is not spent');
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
            }));
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
            }));
        });
    });

    describe('CLA-371 hit gate + latch serialization', () => {
        const uncannyAction = () => ({
            name: 'Uncanny Dodge',
            automation: { type: 'superior_hunter_defense', casting_time: '1 reaction' },
        });

        const missAttack = () => ({
            attackEvent: { damageType: 'piercing', primaryDamageType: 'Piercing', hit: false, damageApplied: false, targetName: 'Test Ranger' },
            attackerName: 'Thug 1',
            targetName: 'Test Ranger',
            primaryDamage: 0,
            secondaryDamage: 0,
            totalDamage: 0,
            damageTypes: ['Piercing'],
            primaryDamageType: 'Piercing',
            secondaryDamageType: null,
        });

        const hitAttack = (primaryDamage) => ({
            attackEvent: { damageType: 'Bludgeoning', primaryDamageType: 'Bludgeoning', hit: true, damageApplied: true, targetName: 'Test Ranger' },
            attackerName: 'Thug 1',
            targetName: 'Test Ranger',
            primaryDamage,
            secondaryDamage: 0,
            totalDamage: primaryDamage,
            damageTypes: ['Bludgeoning'],
            primaryDamageType: 'Bludgeoning',
            secondaryDamageType: null,
        });

        // Simulates the live runtime store so a second same-turn click reads
        // the latch value the first click stamped (the write→read race of CLA-371).
        async function armedRuntime(round) {
            const store = { _Superior_Hunters_Defense_usedRound: null, activeBuffs: [], pendingExpirations: [] };
            getRuntimeValue.mockImplementation((name, key) => store[key] ?? null);
            setRuntimeValue.mockImplementation((name, key, value) => { store[key] = value; });
            setRuntimeObject.mockImplementation((name, obj) => { Object.assign(store, obj); });
            getCombatContext.mockResolvedValue({ round, creatures: [{ name: 'Thug 1' }, { name: 'Test Ranger' }], activeCreatureName: 'Thug 1' });
            return store;
        }

        it('refuses a MISS click: refused log only, no ability_use, no buff, no heal, no latch stamp', async () => {
            const store = await armedRuntime(1);
            damageRollback.findLastAttack.mockResolvedValue(missAttack());

            const result = await handle(uncannyAction(), makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('triggers only when an attack hits you');
            expect(result.payload.description).toContain('the last attack missed you');
            expect(result.payload.description).toContain('Reaction is not spent');
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'uncanny_dodge_refused',
                characterName: 'Test Ranger',
            }));
            expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({ type: 'ability_use' }));
            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(store._Superior_Hunters_Defense_usedRound).toBeNull();
        });

        it('on a HIT: halves exactly once and stamps the latch BEFORE any spend', async () => {
            await armedRuntime(1);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 3, oldHp: 97, newHp: 100 });
            damageRollback.findLastAttack.mockResolvedValue(hitAttack(7));

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Test Ranger', 3, 'test-campaign');
            expect(result.payload.description).toContain('Retroactively healed for 3 HP');

            const abilityUseLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use');
            expect(abilityUseLogs).toHaveLength(1);

            const latchOrder = setRuntimeValue.mock.invocationCallOrder;
            const latchIdx = setRuntimeValue.mock.calls.findIndex(c => c[1] === '_Superior_Hunters_Defense_usedRound');
            expect(latchIdx).toBeGreaterThanOrEqual(0);
            // B2-9(a): the 5e lane grants halving ONLY — no resistance buff, so
            // NO setRuntimeObject write at all (the merged buff+expiration POST
            // is a 2024-lane artifact, pinned in the CLA-345 describe below).
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(latchOrder[latchIdx]).toBeLessThan(applyHealingToTarget.mock.invocationCallOrder[0]);
        });

        it('second same-turn click after a HIT spend is refused (no double-spend)', async () => {
            const store = await armedRuntime(1);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 3, oldHp: 97, newHp: 100 });
            damageRollback.findLastAttack.mockResolvedValue(hitAttack(7));

            await handle(uncannyAction(), makePlayerStats(), 'test-campaign');
            const second = await handle(uncannyAction(), makePlayerStats(), 'test-campaign');

            expect(store._Superior_Hunters_Defense_usedRound).toEqual({ round: 1, activeCreature: 'Test Ranger' });
            expect(second.payload.description).toContain('already used Uncanny Dodge this round');
            // first click: hp_change + ability_use; second click: refusal only
            expect(addEntry).toHaveBeenCalledTimes(3);
            // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet
            // idiom): the latch row's automationType now follows the
            // <feature-slug>_refused law (Uncanny Dodge → uncanny_dodge_refused —
            // aligned with this file's own buildMissRefusal slug derivation)
            // instead of the retired hand-rolled 'superior_hunters_defense_refused'
            // hardcode; the fleet machine reason token pins the latch face.
            expect(addEntry.mock.calls.filter(c => c[1]?.reason === 'already_used_this_round')).toHaveLength(1);
            expect(addEntry.mock.calls.filter(c => c[1]?.automationType === 'uncanny_dodge_refused')).toHaveLength(1);
            expect(addEntry.mock.calls.filter(c => c[1]?.automationType === 'superior_hunters_defense_refused')).toHaveLength(0);
            const abilityUseLogs = addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use');
            expect(abilityUseLogs).toHaveLength(1);
            expect(applyHealingToTarget).toHaveBeenCalledTimes(1);
            // B2-9(a): 5e lane — no resistance buff write on either click.
            expect(setRuntimeObject).not.toHaveBeenCalled();
            // latch stamped once (first click) — the refusal re-click does not re-stamp
            expect(setRuntimeValue.mock.calls.filter(c => c[1] === '_Superior_Hunters_Defense_usedRound')).toHaveLength(1);
        });

        it('re-arms next round: hit + cleared latch spends again and stamps the fresh-context round', async () => {
            const store = await armedRuntime(3);
            store._Superior_Hunters_Defense_usedRound = { round: 2, activeCreature: 'Test Ranger' };
            applyHealingToTarget.mockResolvedValue({ actualHeal: 3, oldHp: 97, newHp: 100 });
            damageRollback.findLastAttack.mockResolvedValue(hitAttack(7));

            const result = await handle(uncannyAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain("halved the attack's Bludgeoning damage");
            expect(store._Superior_Hunters_Defense_usedRound).toEqual({ round: 3, activeCreature: 'Test Ranger' });
            // CLA-345 pin: latch round comes from the FRESH getCombatContext (3), not the stale latch (2)
            expect(setRuntimeValue).toHaveBeenCalledWith(
                'Test Ranger',
                '_Superior_Hunters_Defense_usedRound',
                { round: 3, activeCreature: 'Test Ranger' },
                'test-campaign'
            );
        });
    });

    describe('CLA-345 reaction latch + buff expiration (2024 lane)', () => {
        const bludgeoningHit = () => ({
            attackEvent: { damageType: 'Bludgeoning', primaryDamageType: 'Bludgeoning', targetName: 'Test Ranger' },
            attackerName: 'Thug 1',
            targetName: 'Test Ranger',
            primaryDamage: 6,
            secondaryDamage: 0,
            totalDamage: 6,
            damageTypes: ['Bludgeoning'],
            primaryDamageType: 'Bludgeoning',
            secondaryDamageType: null,
        });

        it('merges the buff and a 1-round-clock remove_active_buff expiration into ONE setRuntimeObject write', async () => {
            getRuntimeValue.mockImplementation((name, key) => {
                if (key === 'activeBuffs') return [];
                if (key === 'pendingExpirations') return [{ target: 'Other', effects: [], appliedRound: 1, expiryRounds: 4, expireOnCreatureName: null }];
                return undefined;
            });
            getCurrentCombatRound.mockReturnValue(2);
            getCombatContext.mockResolvedValue({
                round: 2,
                activeCreatureName: 'Thug 1',
                creatures: [{ name: 'Thug 1' }, { name: 'Thug 2' }, { name: 'Test Ranger' }],
            });
            damageRollback.findLastAttack.mockResolvedValue(bludgeoningHit());

            // B2-9(a): the merged buff+expiration write is the 2024 effect —
            // the 2024 text grants resistance only (no heal).
            await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            // §39/MA-0809: buff + expiration must land in ONE merged POST or the
            // /changes/<Name> replace-route drops pendingExpirations (CLA-345).
            expect(setRuntimeObject).toHaveBeenCalledTimes(1);
            const merged = setRuntimeObject.mock.calls[0][1];
            expect(setRuntimeObject).toHaveBeenCalledWith('Test Ranger', expect.anything(), 'test-campaign');
            expect(merged.activeBuffs).toEqual([
                expect.objectContaining({
                    name: "Superior Hunter's Defense",
                    effect: 'damage_resistance',
                    duration: 'until_end_of_current_turn',
                    resistanceTypes: ['bludgeoning'],
                }),
            ]);
            // byte-shape identical to expirationQueue.js addExpiration entries
            expect(merged.pendingExpirations).toEqual([
                { target: 'Other', effects: [], appliedRound: 1, expiryRounds: 4, expireOnCreatureName: null },
                {
                    target: 'Test Ranger',
                    effects: [{ type: 'remove_active_buff', buffName: "Superior Hunter's Defense" }],
                    appliedRound: 2,
                    expiryRounds: 1,
                    expireOnCreatureName: null,
                },
            ]);
            expect(getCurrentCombatRound).toHaveBeenCalledWith('test-campaign');
            // no separate un-awaited activeBuffs write racing the merged POST
            expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'activeBuffs')).toHaveLength(0);
            expect(setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations')).toHaveLength(0);
        });
    });

    describe('B2-9(a) ruleset gate — edition split pins', () => {
        // A SAVE event carrying damage — the 2024 "when you take damage"
        // trigger accepts ANY damage source (no attack-roll/hit requirement);
        // the 2014 hit gate only accepts an attack that HIT.
        const saveDamageEvent = () => ({
            attackEvent: { rollType: 'save', saveResult: 'failure', targetName: 'Test Ranger', saveConditions: [] },
            attackerName: 'Goblin',
            targetName: 'Test Ranger',
            primaryDamage: 12,
            secondaryDamage: 0,
            totalDamage: 12,
            damageTypes: ['fire'],
            primaryDamageType: 'fire',
            secondaryDamageType: null,
        });

        it('2024: a SAVE event with damage triggers the resistance (no attack/hit requirement)', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue(saveDamageEvent());

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain('Resistance to fire damage');
            expect(setRuntimeObject).toHaveBeenCalledWith(
                'Test Ranger',
                expect.objectContaining({
                    activeBuffs: expect.arrayContaining([
                        expect.objectContaining({ effect: 'damage_resistance', resistanceTypes: ['fire'] }),
                    ]),
                }),
                'test-campaign'
            );
        });

        it('2024: resistance only — NO retroactive heal, no hp_change row', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue(saveDamageEvent());

            await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(applyHealingToTarget).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({ type: 'hp_change' }));
        });

        it('2024: zero damage → no-damage refusal (Reaction not spent, no latch, no buff)', async () => {
            getRuntimeValue.mockReturnValue([]);
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { rollType: 'save', saveResult: 'success', targetName: 'Test Ranger', saveConditions: [] },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 0,
                secondaryDamage: 0,
                totalDamage: 0,
                damageTypes: [],
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '2024' }), 'test-campaign');

            expect(result.payload.description).toContain('triggers only when you take damage');
            expect(result.payload.description).toContain('Reaction is not spent');
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'superior_hunters_defense_refused',
            }));
            expect(setRuntimeObject).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(applyHealingToTarget).not.toHaveBeenCalled();
        });

        it('5e (rules absent → canonical default): a hit attack HALVES — no resistance buff write', async () => {
            getRuntimeValue.mockReturnValue([]);
            applyHealingToTarget.mockResolvedValue({ actualHeal: 6, oldHp: 10, newHp: 16 });
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'fire', hit: true, primaryDamage: 12, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 12,
                secondaryDamage: 0,
                totalDamage: 12,
                damageTypes: ['fire'],
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain("halved the attack's fire damage");
            expect(result.payload.description).toContain('Retroactively healed for 6 HP');
            expect(applyHealingToTarget).toHaveBeenCalledWith(expect.anything(), 'Test Ranger', 6, 'test-campaign');
            // The 2014 text (Uncanny Dodge) grants halving ONLY — no resistance
            // buff, no merged expiration write.
            expect(setRuntimeObject).not.toHaveBeenCalled();
        });

        it('5e explicit rules:"5e" — the 2014 hit gate is active (miss refused)', async () => {
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: { damageType: 'piercing', hit: false, primaryDamage: 0, targetName: 'Test Ranger' },
                attackerName: 'Goblin',
                targetName: 'Test Ranger',
                primaryDamage: 0,
                secondaryDamage: 0,
                totalDamage: 0,
                damageTypes: ['piercing'],
            });

            const result = await handle(makeAction(), makePlayerStats({ rules: '5e' }), 'test-campaign');

            expect(result.payload.description).toContain('triggers only when an attack hits you');
            expect(setRuntimeObject).not.toHaveBeenCalled();
        });
    });
});
