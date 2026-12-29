// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 08:48:23
// Deterministic contract tests for auraOfLifeHandler: all external boundaries
// (runtime store, target-effect registry, expirations, log, combat data,
// concentration) are mocked at module level, so these tests do not churn when
// unrelated app code moves. registerTargetEffect's own write semantics are
// pinned in targetEffectDefinitions.test.js — here we assert only that the
// handler calls it with the right arguments per target.
// NB (flagged to owners): auraOfLifeHandler.js resolveAuraOfLifeParty is an
// inline ally-list implementation slated for consolidation with getAllyList;
// these tests pin the current behaviour of the exported contract via handle.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ─────────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../combat/concentration/concentrationService.js', () => ({
    addConcentration: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: vi.fn(),
}));

// ── Imports ──────────────────────────────────────────────────────

import { handle, applyAuraOfLife, isAuraOfLifeActive } from './auraOfLifeHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as logService from '../../../ui/logService.js';
import * as combatData from '../../../encounters/combatData.js';
import * as concentrationService from '../../../combat/concentration/concentrationService.js';
import * as targetEffectDefs from '../../../combat/conditions/targetEffectDefinitions.js';

// ── Helpers ──────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
    return {
        name: 'Cleric',
        concentrationBonus: 2,
        ...overrides,
    };
}

function makeCombatSummary(creatureNames = []) {
    return {
        creatures: creatureNames.map((name) => ({ name, type: 'player' })),
    };
}

function makeAction() {
    return { name: 'Aura of Life', automation: { type: 'aura_of_life' } };
}

// ── Tests ────────────────────────────────────────────────────────

describe('auraOfLifeHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handle', () => {
        // SP-008: party-membership picker (selected allies + caster), NO
        // 5-target cap (Aura of Protection copy removed), honest 10-minute copy.
        it('picks selected allies + caster as party targets — no target cap, honest 10-minute copy', async () => {
            combatData.getCombatSummary.mockResolvedValue(
                makeCombatSummary(['Cleric', 'Ally1', 'Ally2', 'Enemy1'])
            );
            useRuntimeState.getRuntimeValue.mockImplementation((entity, key) => {
                if (entity === 'Cleric' && key === 'selectedAllies') return ['Ally1', 'Ally2'];
                return null;
            });

            const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    name: 'Aura of Life',
                    creatureTargets: ['Cleric', 'Ally1', 'Ally2'],
                    automation: { type: 'aura_of_life' },
                }),
            });
            expect(result.payload).not.toHaveProperty('maxTargets');
            expect(result.payload.description).toMatch(/30-foot Emanation/);
            expect(result.payload.description).toMatch(/Concentration, up to 10 minutes/);
        });

        it('falls back to player combatants when no allies are configured, defaulting automation to {}', async () => {
            const cs = makeCombatSummary(['Cleric', 'Ally1', 'Enemy1']);
            cs.creatures[2].type = 'monster';
            combatData.getCombatSummary.mockResolvedValue(cs);
            useRuntimeState.getRuntimeValue.mockReturnValue(null);

            const result = await handle({ name: 'Aura of Life' }, makePlayerStats(), campaignName, null);

            expect(result.payload.creatureTargets).toEqual(['Cleric', 'Ally1']);
            expect(result.payload.automation).toEqual({});
        });

        it('handles degenerate combat context: null summary errors, empty roster yields no targets', async () => {
            useRuntimeState.getRuntimeValue.mockReturnValue(null);

            combatData.getCombatSummary.mockResolvedValue(null);
            const noCombat = await handle(makeAction(), makePlayerStats(), campaignName, null);
            expect(noCombat.payload.description).toMatch(/No combat context found/);

            combatData.getCombatSummary.mockResolvedValue(makeCombatSummary([]));
            const emptyRoster = await handle(makeAction(), makePlayerStats(), campaignName, null);
            expect(emptyRoster.payload.creatureTargets).toEqual([]);
        });
    });

    describe('applyAuraOfLife', () => {
        it('applies merged buff/HP-protection/heal writes, te registration, 100-round clock, concentration and per-target logs', async () => {
            // getCombatSummary is synchronous in production (combatData.js:79
            // cache read) — mock it that way so addConcentration receives the
            // real summary shape, not a promise.
            const cs = makeCombatSummary(['Cleric', 'Ally1', 'Ally2']);
            combatData.getCombatSummary.mockReturnValue(cs);
            useRuntimeState.getRuntimeValue.mockReturnValue(null);

            const result = await applyAuraOfLife(makeAction(), makePlayerStats(), campaignName, null, ['Ally1', 'Ally2']);

            expect(result).toEqual({
                type: 'popup',
                payload: expect.objectContaining({
                    type: 'automation_info',
                    name: 'Aura of Life',
                    description: expect.stringContaining('2 target(s)'),
                }),
            });

            for (const ally of ['Ally1', 'Ally2']) {
                // SP-008: ONE merged write per target — buff (with honest
                // 10-minute duration label), HP-max flag, and turn-start heal
                // land in a single setRuntimeObject snapshot.
                expect(vi.mocked(useRuntimeState.setRuntimeObject))
                    .toHaveBeenCalledWith(ally, expect.objectContaining({
                        activeBuffs: expect.arrayContaining([
                            expect.objectContaining({
                                name: 'Aura of Life',
                                effect: 'aura_of_life',
                                duration: 'Concentration, up to 10 minutes',
                                resistanceTypes: ['Necrotic'],
                                sourceCharacter: 'Cleric',
                            }),
                        ]),
                        auraOfLifeHpMaxProtected: true,
                        turnStartEffects: expect.arrayContaining([
                            expect.objectContaining({ type: 'aura_of_life_turn_start_heal' }),
                        ]),
                    }), campaignName);

                // The handler's only contract with the te registry is the call
                // itself; the written-array semantics live in
                // targetEffectDefinitions.test.js.
                expect(targetEffectDefs.registerTargetEffect)
                    .toHaveBeenCalledWith(campaignName, ally, 'aura_of_life', 'Cleric');
            }

            // SP-008: explicit 10-minute clock (rounds 100), NO caster round
            // anchor (the anchor leg expired the aura at the caster's
            // round-2 turn-start). Owner ruling D5 (2026-11-29): the 'combat'
            // sweep class is DERIVED via sweepClassForRounds(100) — BACKSTOP
            // only, concentration stays the primary ender.
            expect(vi.mocked(expirations.addExpiration)).toHaveBeenCalledTimes(2);
            for (const ally of ['Ally1', 'Ally2']) {
                const entry = vi.mocked(expirations.addExpiration).mock.calls
                    .map(c => c[0]).find(c => c.targetName === ally);
                expect(entry).toBeTruthy();
                expect(entry.rounds).toBe(100);
                expect(entry.until).toBe('combat');
                expect(entry.expireOnCreatureName).toBeUndefined();
                expect(entry.effects).toEqual(expect.arrayContaining([
                    { type: 'remove_active_buff', buffName: 'Aura of Life' },
                    { type: 'aura_of_life_hp_protection_end' },
                ]));
            }

            expect(vi.mocked(concentrationService.addConcentration))
                .toHaveBeenCalledWith(cs, 'Cleric', 'Aura of Life', 12);

            // One log row per target, in order.
            const addEntry = vi.mocked(logService.addEntry);
            expect(addEntry.mock.calls.map(c => c[1].targetName)).toEqual(['Ally1', 'Ally2']);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'spell_effect',
                characterName: 'Cleric',
                spellName: 'Aura of Life',
            }));
        });

        it('does not duplicate the buff or turn-start heal when already present', async () => {
            combatData.getCombatSummary.mockReturnValue(makeCombatSummary(['Cleric', 'Ally1']));
            vi.mocked(useRuntimeState.getRuntimeValue).mockImplementation((entity, key) => {
                if (entity === 'Ally1' && key === 'activeBuffs') {
                    return [{ name: 'Aura of Life', effect: 'aura_of_life', sourceCharacter: 'Cleric' }];
                }
                if (entity === 'Ally1' && key === 'turnStartEffects') {
                    return [{ type: 'aura_of_life_turn_start_heal', name: 'Aura of Life' }];
                }
                return null;
            });

            await applyAuraOfLife(makeAction(), makePlayerStats(), campaignName, null, ['Ally1']);

            // Dedup check: the merged write must carry the existing arrays
            // unchanged — no duplicate buff or heal entry appended.
            const merged = vi.mocked(useRuntimeState.setRuntimeObject).mock.calls
                .find(call => call[0] === 'Ally1');
            expect(merged).toBeTruthy();
            expect(merged[1].activeBuffs).toHaveLength(1);
            expect(merged[1].activeBuffs[0].name).toBe('Aura of Life');
            expect(merged[1].turnStartEffects).toHaveLength(1);
            expect(merged[1].turnStartEffects[0].type).toBe('aura_of_life_turn_start_heal');
        });

        it('returns null and writes nothing for a missing, empty, or non-array target list', async () => {
            for (const targets of [[], null, 'Ally1']) {
                const result = await applyAuraOfLife(makeAction(), makePlayerStats(), campaignName, null, targets);
                expect(result).toBeNull();
            }
            // The handler's full write surface: merged writes, clocks, te calls.
            expect(vi.mocked(useRuntimeState.setRuntimeObject)).not.toHaveBeenCalled();
            expect(vi.mocked(expirations.addExpiration)).not.toHaveBeenCalled();
            expect(targetEffectDefs.registerTargetEffect).not.toHaveBeenCalled();
        });

        it('derives the concentration DC from the caster bonus, defaulting to 10', async () => {
            const cs = makeCombatSummary(['Cleric', 'Ally1']);
            combatData.getCombatSummary.mockReturnValue(cs);
            vi.mocked(useRuntimeState.getRuntimeValue).mockReturnValue(null);

            await applyAuraOfLife(makeAction(), makePlayerStats({ concentrationBonus: 5 }), campaignName, null, ['Ally1']);
            expect(vi.mocked(concentrationService.addConcentration))
                .toHaveBeenCalledWith(cs, 'Cleric', 'Aura of Life', 15);

            await applyAuraOfLife(makeAction(), makePlayerStats({ concentrationBonus: undefined }), campaignName, null, ['Ally1']);
            expect(vi.mocked(concentrationService.addConcentration))
                .toHaveBeenCalledWith(cs, 'Cleric', 'Aura of Life', 10);
        });

        it('skips the concentration stamp with a loud console.error on a null combat summary — no TypeError crash, zero concentration writes (#481 null-guard)', async () => {
            // addConcentration derefs combatSummary.creatures (concentrationService.js:99);
            // getCombatSummary is a CACHE read that can be null (cleared-board echo eviction,
            // pre-load). The guard skips the stamp; the per-target merged writes/te/clock +
            // log legs still complete (POST-SPEND: loud refusal + skip the stamp, nothing
            // fabricated).
            for (const summary of [null, undefined]) {
                combatData.getCombatSummary.mockReturnValue(summary);
                vi.mocked(useRuntimeState.getRuntimeValue).mockReturnValue(null);
                const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
                try {
                    const result = await applyAuraOfLife(makeAction(), makePlayerStats(), campaignName, null, ['Ally1']);

                    expect(result.type, String(summary)).toBe('popup');
                    expect(expirations.addExpiration, String(summary)).toHaveBeenCalled();
                    expect(errorSpy, String(summary)).toHaveBeenCalledWith(
                        '[auraOfLife] combat summary is not cached — skipping the concentration stamp (null deref guard, zero concentration writes):',
                        'Cleric'
                    );
                    expect(concentrationService.addConcentration, String(summary)).not.toHaveBeenCalled();
                } finally {
                    errorSpy.mockRestore();
                }
            }
        });
    });

    describe('isAuraOfLifeActive', () => {
        it.each([
            { label: 'both name and effect match', buffs: [{ name: 'Aura of Life', effect: 'aura_of_life' }], expected: true },
            { label: 'effect differs', buffs: [{ name: 'Aura of Life', effect: 'some_other_effect' }], expected: false },
            { label: 'name differs', buffs: [{ name: 'Circle of Power', effect: 'aura_of_life' }], expected: false },
        ])('returns $expected when $label', ({ buffs, expected }) => {
            vi.mocked(useRuntimeState.getRuntimeValue).mockReturnValue(buffs);
            expect(isAuraOfLifeActive('Ally1', campaignName)).toBe(expected);
        });

        it('returns false when there are no buffs (empty, null, or undefined)', () => {
            for (const buffs of [[], null, undefined]) {
                vi.mocked(useRuntimeState.getRuntimeValue).mockReturnValue(buffs);
                expect(isAuraOfLifeActive('Ally1', campaignName)).toBe(false);
            }
        });
    });
});