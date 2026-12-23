// @maintained-by-ai 2026-10-15: 2026-10-15
// combatSuperiorityHandler.test.js — the ONLY lane that calls handle() (the
// dispatchers.js router barrel). Owns the routing-table contract: maneuverName
// short-circuit, ACTION_TYPE_DISPATCH / REACTION_TYPE_DISPATCH / TRIGGER_DISPATCH
// delegation, and the showCombatSuperioritySelection payload contract (empty-data
// popup, superiority-dice + relentless gate, selectionMode incl. the MN-003
// "known maneuvers open the USE flow" pins referenced by grantAttack.mn003,
// maxOptions + level scaling, save/die defaults & overrides, ruleset fallback).
// Sub-handler/executor internals live in the sibling lanes (HandlerManeuver-*,
// HandlerNonManeuver, HandlerQuery, HandlerUtils, ActionManeuvers, AttackRider,
// Choices, MovementManeuvers) — this file only pins WHICH lane handle() routes to.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './combatSuperiorityHandler.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';
import * as dataLoader from '../../../../services/ui/dataLoader.js';
import { addEntry } from '../../../ui/logService.js';
import * as queries from './combatSuperiorityQueries.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const SELECTION_KEY = 'BattleMasterManeuvers_selection';

const makeAction = (auto = {}) => ({
    name: 'Combat Superiority',
    automation: {
        type: 'combat_superiority',
        saveType: 'WIS',
        saveDc: 'ability',
        dieExpression: 'superiority_die',
        ...auto,
    },
});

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
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
    ...overrides,
});

const defaultGetRuntimeValue = (_playerName, key, _campaignName) => {
    if (key === 'superiorityDice') return 4;
    if (key === SELECTION_KEY) return [];
    return undefined;
};

describe('combatSuperiorityHandler.handle', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(queries, 'handleAttackRiderPrompt').mockResolvedValue(null);
        vi.spyOn(queries, 'handleSkillCheckPrompt').mockResolvedValue(null);

        getRuntimeValue.mockImplementation(defaultGetRuntimeValue);
    });

    // ── Data + dice gates ───────────────────────────────────────────────

    describe('data and dice gates', () => {
        it('returns popup when loadManeuvers resolves to empty array', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([]);

            const result = await handle(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe('No maneuver data available.');
            expect(result.payload.name).toBe('Combat Superiority');
            expect(dataLoader.loadManeuvers).toHaveBeenCalledWith('2024');
        });

        it('returns popup when superiority dice is zero and no relentless', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 0;
                if (key === SELECTION_KEY) return ['Trip Attack'];
                return undefined;
            });

            const result = await handle(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Combat Superiority');
            expect(result.payload.description).toBe('No Superiority Dice remaining. Recharges on a Short or Long Rest.');

            // S266 (refusal-row family closure — the LAST face): the container
            // gate now carries the fleet no_dice_remaining row (token REUSED —
            // the fleet dice-exhaustion canon, the maneuver lane's landed
            // confirm-spend twin executeActionManeuvers.js:80 + the S262
            // press-time gate rows); why rides the popup copy
            // first-letter-lowercased. Strongest form: exact token/why/stamps.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', {
                type: 'automation',
                automationType: 'combat_superiority_refused',
                reason: 'no_dice_remaining',
                characterName: 'TestFighter',
                abilityName: 'Combat Superiority',
                description: 'Combat Superiority refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
                timestamp: expect.any(Number),
            });
        });

        it('returns modal when relentless passive exists and dice are zero but not used this round', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 0;
                if (key === SELECTION_KEY) return [];
                if (key === 'relentlessUsedRound') return undefined;
                return undefined;
            });

            const result = await handle(
                makeAction(),
                makePlayerStats({
                    automation: {
                        passives: [{ type: 'passive_rule', effect: 'relentless', name: 'Relentless' }],
                    },
                }),
                'test-campaign',
                null
            );

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('combatSuperiority');
            expect(result.payload.selectionMode).toBe(true);
        });

        it('returns popup when relentless passive exists but already used this round', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 0;
                if (key === SELECTION_KEY) return [];
                if (key === 'relentlessUsedRound') return { round: 1, activeCreature: 'TestFighter' };
                return undefined;
            });

            const result = await handle(
                makeAction(),
                makePlayerStats({
                    automation: {
                        passives: [{ type: 'passive_rule', effect: 'relentless', name: 'Relentless' }],
                    },
                }),
                'test-campaign',
                null
            );

            expect(result.type).toBe('popup');
            expect(result.payload.name).toBe('Combat Superiority');
            expect(result.payload.description).toBe('No Superiority Dice remaining. Recharges on a Short or Long Rest.');
        });

        // fixpass#338: normalization pins — the gate decision must be IDENTICAL to
        // the executors' canonical CLA-286 latch (checkSuperiorityDice) across the
        // three drift classes the hand-rolled copy carried: === vs >= (future /
        // stale stamps), missing Number casts (string stamps), and the campaign
        // scope (getCurrentCombatRound() without campaign read the constant 1).
        // All three FAIL pre-fix (the old copy opened the modal / never re-armed).
        it('reads the round campaign-scoped and blocks a same-round stamp at round >= 2 (executor parity)', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 0;
                if (key === SELECTION_KEY) return [];
                if (key === 'relentlessUsedRound') return { round: 3, activeCreature: 'TestFighter' };
                return undefined;
            });
            vi.mocked(getCurrentCombatRound).mockReturnValueOnce(3);

            const result = await handle(
                makeAction(),
                makePlayerStats({
                    automation: {
                        passives: [{ type: 'passive_rule', effect: 'relentless', name: 'Relentless' }],
                    },
                }),
                'test-campaign',
                null
            );

            // Old copy: 3 === 1 → "unused" → modal → executor refuses (confusing).
            // Canonical: 3 >= 3 → used → the gate itself refuses, up front.
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('No Superiority Dice remaining. Recharges on a Short or Long Rest.');
            expect(getCurrentCombatRound).toHaveBeenCalledWith('test-campaign');
        });

        it('re-arms a stale round-1 stamp at a later round (canonical >= — the gate opens the modal)', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 0;
                if (key === SELECTION_KEY) return [];
                if (key === 'relentlessUsedRound') return { round: 1, activeCreature: 'TestFighter' };
                return undefined;
            });
            vi.mocked(getCurrentCombatRound).mockReturnValueOnce(3);

            const result = await handle(
                makeAction(),
                makePlayerStats({
                    automation: {
                        passives: [{ type: 'passive_rule', effect: 'relentless', name: 'Relentless' }],
                    },
                }),
                'test-campaign',
                null
            );

            // Old copy: 1 === 1 → "used" → popup denies a re-armed free roll.
            // Canonical: 1 < 3 → re-armed → the modal opens, as the executor sees it.
            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('combatSuperiority');
        });

        it('normalizes a string round field through the canonical Number casts', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 0;
                if (key === SELECTION_KEY) return [];
                // W11(a): the stamp is the { round, activeCreature } record — a
                // string round field still rides the gate's Number cast.
                if (key === 'relentlessUsedRound') return { round: '2', activeCreature: 'TestFighter' };
                return undefined;
            });
            vi.mocked(getCurrentCombatRound).mockReturnValueOnce(2);

            const result = await handle(
                makeAction(),
                makePlayerStats({
                    automation: {
                        passives: [{ type: 'passive_rule', effect: 'relentless', name: 'Relentless' }],
                    },
                }),
                'test-campaign',
                null
            );

            // Old copy: '2' === 1 → "unused" → modal. Canonical: Number('2') >=
            // Number(2) → used → popup (the record's round field tolerates strings).
            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('No Superiority Dice remaining. Recharges on a Short or Long Rest.');
        });
    });

    // ── Selection modal payload ─────────────────────────────────────────

    describe('selection modal payload', () => {
        it('returns modal with all maneuvers when none known', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone', saveType: 'STR' },
                { name: 'Pushing Attack', effect: 'push', saveType: 'STR', value: 15 },
            ]);

            const result = await handle(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('combatSuperiority');
            expect(result.payload.allManeuvers).toHaveLength(2);
            expect(result.payload.knownManeuvers).toEqual([]);
            expect(result.payload.maxOptions).toBe(3);
            expect(result.payload.selectionMode).toBe(true);
            expect(result.payload.saveDc).toBe('ability');
            expect(result.payload.saveType).toBe('WIS');
            expect(result.payload.dieExpression).toBe('superiority_die');
        });

        it('returns modal without selectionMode when all maneuvers are known', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone', saveType: 'STR' },
                { name: 'Pushing Attack', effect: 'push', saveType: 'STR', value: 15 },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 4;
                if (key === SELECTION_KEY) return ['Trip Attack', 'Pushing Attack'];
                return undefined;
            });

            const result = await handle(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('modal');
            expect(result.payload.selectionMode).toBe(false);
            expect(result.payload.knownManeuvers).toEqual(['Trip Attack', 'Pushing Attack']);
        });

        // MN-003: known < all no longer pins Select-View — with known maneuvers
        // the modal opens the USE flow (selection reopens via "Manage Maneuvers"
        // forceSelectionMode).
        it('opens the use flow (selectionMode false) when some but not all maneuvers are known', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone', saveType: 'STR' },
                { name: 'Pushing Attack', effect: 'push', saveType: 'STR', value: 15 },
                { name: 'Rally', effect: 'temp_hp' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 4;
                if (key === SELECTION_KEY) return ['Trip Attack'];
                return undefined;
            });

            const result = await handle(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('modal');
            expect(result.payload.selectionMode).toBe(false);
            expect(result.payload.knownManeuvers).toEqual(['Trip Attack']);
        });

        it('enables selectionMode when forceSelectionMode is true even if all known', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
                { name: 'Pushing Attack', effect: 'push' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 4;
                if (key === SELECTION_KEY) return ['Trip Attack', 'Pushing Attack'];
                return undefined;
            });

            const result = await handle(
                makeAction({ forceSelectionMode: true }),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('modal');
            expect(result.payload.selectionMode).toBe(true);
        });

        it('respects maxOptions from automation config', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
                { name: 'Pushing Attack', effect: 'push' },
                { name: 'Rally', effect: 'temp_hp' },
                { name: 'Riposte', effect: 'melee_attack_reaction' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 4;
                if (key === SELECTION_KEY) return ['Trip Attack'];
                return undefined;
            });

            const result = await handle(
                makeAction({ maxOptions: 2 }),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.payload.maxOptions).toBe(2);
            // MN-003: known maneuvers open the USE flow — selectionMode is no
            // longer derived from known !== all.
            expect(result.payload.selectionMode).toBe(false);
        });

        it('applies level-based scaling to maxOptions', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
                { name: 'Pushing Attack', effect: 'push' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 4;
                if (key === SELECTION_KEY) return [];
                return undefined;
            });

            const result = await handle(
                makeAction({ maxOptions: 2, maxOptionsScaling: { 10: 1, 15: 1 } }),
                makePlayerStats({ level: 12 }),
                'test-campaign',
                null
            );

            expect(result.payload.maxOptions).toBe(3);
        });

        it('uses base maxOptions when below first scaling threshold', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 4;
                if (key === SELECTION_KEY) return [];
                return undefined;
            });

            const result = await handle(
                makeAction({ maxOptions: 2, maxOptionsScaling: { 10: 1, 15: 1 } }),
                makePlayerStats({ level: 5 }),
                'test-campaign',
                null
            );

            expect(result.payload.maxOptions).toBe(2);
        });

        it('passes saveDc, saveType and dieExpression overrides from automation into payload', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);

            const result = await handle(
                makeAction({ saveDc: 16, saveType: 'DEX', dieExpression: '2d6' }),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.payload.saveDc).toBe(16);
            expect(result.payload.saveType).toBe('DEX');
            expect(result.payload.dieExpression).toBe('2d6');
        });

        it('filters known maneuvers to only those available in the maneuver list', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
                { name: 'Pushing Attack', effect: 'push' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 4;
                if (key === SELECTION_KEY) return ['Trip Attack', 'Unknown Maneuver'];
                return undefined;
            });

            const result = await handle(
                makeAction(),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.payload.knownManeuvers).toEqual(['Trip Attack']);
        });
    });

    // ── Ruleset handling ────────────────────────────────────────────────

    describe('ruleset handling', () => {
        // null, undefined and a deleted rules property all hit the same
        // falsy branch of `playerStats.rules || '2024'` — one pin suffices.
        it('defaults to 2024 ruleset when playerStats.rules is undefined', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([]);

            await handle(
                makeAction(),
                makePlayerStats({ rules: undefined }),
                'test-campaign',
                null
            );

            expect(dataLoader.loadManeuvers).toHaveBeenCalledWith('2024');
        });

        it('loads maneuvers for 5e ruleset', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([]);

            await handle(
                makeAction(),
                makePlayerStats({ rules: '5e' }),
                'test-campaign',
                null
            );

            expect(dataLoader.loadManeuvers).toHaveBeenCalledWith('5e');
        });
    });

    // ── Routing dispatch ────────────────────────────────────────────────

    describe('routing dispatch', () => {
        // Each guard-routed actionType lands on its dedicated dispatcher, whose
        // maneuverName guard emits this exact popup — and never falls through to
        // showCombatSuperioritySelection (loadManeuvers stays untouched).
        it.each(['bonus_action', 'reaction', 'movement', 'skill_check'])(
            'routes actionType %s to its dispatcher without loading maneuvers',
            async (actionType) => {
                const result = await handle(
                    { name: 'Test', automation: { actionType } },
                    makePlayerStats(),
                    'test-campaign',
                    null
                );

                expect(result.type).toBe('popup');
                expect(result.payload.type).toBe('automation_info');
                expect(result.payload.description).toBe('No maneuver specified.');
                expect(dataLoader.loadManeuvers).not.toHaveBeenCalled();
            }
        );

        it('routes actionType sweeping_attack to the sweeping dispatcher without loading maneuvers', async () => {
            const result = await handle(
                { name: 'Test', automation: { actionType: 'sweeping_attack' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toBe('Sweeping Attack: No secondary target selected.');
            expect(dataLoader.loadManeuvers).not.toHaveBeenCalled();
        });

        it('routes trigger attack_rider to handleAttackRiderPrompt', async () => {
            const result = await handle(
                { name: 'Test', automation: { trigger: 'attack_rider' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(queries.handleAttackRiderPrompt).toHaveBeenCalledTimes(1);
            expect(dataLoader.loadManeuvers).not.toHaveBeenCalled();
            expect(result).toBeNull();
        });

        it('routes trigger skill_check to handleSkillCheckPrompt', async () => {
            const result = await handle(
                { name: 'Test', automation: { trigger: 'skill_check' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(queries.handleSkillCheckPrompt).toHaveBeenCalledTimes(1);
            expect(dataLoader.loadManeuvers).not.toHaveBeenCalled();
            expect(result).toBeNull();
        });

        it('prefers maneuverName over all routing logic', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone', saveType: 'STR' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 4;
                if (key === SELECTION_KEY) return ['Trip Attack'];
                if (key === 'activeConditions') return [];
                return undefined;
            });

            const result = await handle(
                { name: 'Test', automation: { maneuverName: 'Trip Attack', type: 'combat_superiority', actionType: 'bonus_action' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Trip Attack');
        });
    });
});
