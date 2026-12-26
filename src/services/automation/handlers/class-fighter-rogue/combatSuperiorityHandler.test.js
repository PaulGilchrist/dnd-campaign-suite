// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// combatSuperiorityHandler.test.js — the ONLY lane that calls handle() (the
// dispatchers.js router barrel). Owns the routing-table contract: maneuverName
// short-circuit (pinned with a DISCRIMINATING counterfactual — the sweeping
// dispatcher's refusal names the action, the executor's names the maneuver),
// ACTION_TYPE_DISPATCH / trigger-dispatch delegation (each dispatcher's
// maneuverName-guard popup, loadManeuvers untouched), and the
// showCombatSuperioritySelection payload contract (empty-data popup, the
// superiority-dice + relentless gate incl. the fixpass#338 executor-parity
// latch table, selectionMode incl. the MN-003 "known maneuvers open the USE
// flow" pins referenced by grantAttack.mn003, maxOptions override + level
// scaling, save/die defaults & overrides incl. the numeric-0 saveDc ?? pin,
// ruleset fallback). Sub-handler/executor internals live in the sibling lanes
// (HandlerManeuver-*, HandlerNonManeuver, HandlerQuery, HandlerUtils,
// ActionManeuvers, AttackRider, Choices, MovementManeuvers) — this file only
// pins WHICH lane handle() routes to.
//
// Trim notes (2026-12-24): the four fixpass#338 latch rows (no-stamp modal,
// same-round block at rounds 1 and 3, stale re-arm) consolidated into ONE
// table — the campaign-scoped round-read pin now rides every latch row.
// Dropped the string-round normalization row: a stamp shape the app never
// writes (setRelentlessUsed stores a Number) and JS `>=` coerces strings
// anyway, so the Number cast is unobservable there. Dropped 'all maneuvers
// known → selectionMode false' (the SAME known>0 branch as the MN-003
// use-flow row; knownManeuvers derivation is pinned by the filter row).
// Folded the maxOptions override + both scaling rows into ONE threshold-
// boundary table (below / at / past both thresholds — the boundary rows were
// previously missing). Strengthened the saveDc override to the numeric-0 ??
// contract and the maneuverName-priority row to a discriminating
// sweeping-attack counterfactual.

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

        // fixpass#338: the container gate must decide IDENTICALLY to the
        // executors' canonical CLA-286 latch (checkSuperiorityDice) — the round
        // is read CAMPAIGN-SCOPED (the old copy's campaign-less read saw the
        // constant 1) and compared with >= (a stale stamp re-arms; the old
        // === never did, and a same-round stamp at round >= 2 opened the modal
        // for the executor to refuse instead). One table, one fixture: every
        // row FAILS against the old hand-rolled copy, and every row pins the
        // campaign-scoped round read directly.
        const RELENTLESS_STATS = makePlayerStats({
            automation: {
                passives: [{ type: 'passive_rule', effect: 'relentless', name: 'Relentless' }],
            },
        });

        it.each([
            { name: 'opens the modal at 0 dice when Relentless is unused (no stamp)', stamp: undefined, round: 1, opens: true },
            { name: 'blocks a same-round stamp at round 1', stamp: { round: 1, activeCreature: 'TestFighter' }, round: 1, opens: false },
            { name: 'blocks a same-round stamp at round 3 (campaign-scoped round read)', stamp: { round: 3, activeCreature: 'TestFighter' }, round: 3, opens: false },
            { name: 're-arms a stale round-1 stamp at round 3 (canonical >=)', stamp: { round: 1, activeCreature: 'TestFighter' }, round: 3, opens: true },
        ])('$name', async ({ stamp, round, opens }) => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);
            getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
                if (key === 'superiorityDice') return 0;
                if (key === SELECTION_KEY) return [];
                // W11(a): the stamp is the { round, activeCreature } record.
                if (key === 'relentlessUsedRound') return stamp;
                return undefined;
            });
            vi.mocked(getCurrentCombatRound).mockReturnValueOnce(round);

            const result = await handle(makeAction(), RELENTLESS_STATS, 'test-campaign', null);

            // The round is ALWAYS read campaign-scoped — the old copy's
            // campaign-less getCurrentCombatRound() saw the constant 1.
            expect(getCurrentCombatRound).toHaveBeenCalledWith('test-campaign');

            if (opens) {
                expect(result.type).toBe('modal');
                expect(result.modalName).toBe('combatSuperiority');
                expect(result.payload.selectionMode).toBe(true);
            } else {
                expect(result.type).toBe('popup');
                expect(result.payload.description).toBe('No Superiority Dice remaining. Recharges on a Short or Long Rest.');
            }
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

        // MN-003: known < all no longer pins Select-View — with ANY known
        // maneuvers (all or some) the modal opens the USE flow (selection
        // reopens via "Manage Maneuvers" forceSelectionMode). The known>0
        // branch is pinned once here; the all-known variant hit the SAME
        // branch and was folded in (2026-12-24 trim).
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

        // computeMaxOptions is pinned ONLY here (no sibling lane covers it):
        // the authored base override rides through (the level-5 row — no
        // threshold met — would read 3 if the override were ignored), and the
        // level >= threshold boundary is covered below / at / past both
        // thresholds (the at-both row catches a first-match-break regression).
        it.each([
            [5, 2],
            [10, 3],
            [15, 4],
        ])('scales maxOptions from the authored base by level thresholds (level %i → %i)', async (level, expected) => {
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
                makePlayerStats({ level }),
                'test-campaign',
                null
            );

            expect(result.payload.maxOptions).toBe(expected);
        });

        // ?? not ||: an authored numeric saveDc: 0 must ride through the
        // payload to the save-DC lane as 0 (savePrompt.js contract — #495
        // idiom); a || would fabricate 'ability'. saveDc: 16 (the old pin)
        // could not tell ?? from || — 0 is the discriminating value.
        it('passes automation overrides into payload — a numeric saveDc 0 rides through (?? not ||)', async () => {
            dataLoader.loadManeuvers.mockResolvedValue([
                { name: 'Trip Attack', effect: 'knock_prone' },
            ]);

            const result = await handle(
                makeAction({ saveDc: 0, saveType: 'DEX', dieExpression: '2d6' }),
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.payload.saveDc).toBe(0);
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
        // showCombatSuperioritySelection (loadManeuvers stays untouched). The
        // sweeping row carries its own distinct guard copy (no secondary
        // target). (REACTION_TYPE_DISPATCH is deliberately NOT pinned: it is
        // dead — no producer anywhere sets automation.reactionType; the
        // production reaction lanes route by automationType registry key,
        // automation/index.js.)
        it.each([
            ['bonus_action', 'No maneuver specified.'],
            ['reaction', 'No maneuver specified.'],
            ['movement', 'No maneuver specified.'],
            ['skill_check', 'No maneuver specified.'],
            ['sweeping_attack', 'Sweeping Attack: No secondary target selected.'],
        ])('routes actionType %s to its dispatcher without loading maneuvers', async (actionType, description) => {
            const result = await handle(
                { name: 'Test', automation: { actionType } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toBe(description);
            expect(dataLoader.loadManeuvers).not.toHaveBeenCalled();
        });

        it.each([
            ['attack_rider', 'handleAttackRiderPrompt'],
            ['skill_check', 'handleSkillCheckPrompt'],
        ])('routes trigger %s to %s without loading maneuvers', async (trigger, queryFn) => {
            const result = await handle(
                { name: 'Test', automation: { trigger } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(queries[queryFn]).toHaveBeenCalledTimes(1);
            expect(dataLoader.loadManeuvers).not.toHaveBeenCalled();
            expect(result).toBeNull();
        });

        // Discriminating counterfactual: with actionType 'sweeping_attack', a
        // handle() that ignored maneuverName would land on the sweeping
        // dispatcher's no-secondary-target refusal — which names the ACTION
        // ('Test'). The short-circuit instead runs executeManeuver, whose
        // popup names the MANEUVER ('Trip Attack'). (The old pin used
        // 'bonus_action', whose dispatcher behaves identically either way —
        // it proved nothing.)
        it('prefers maneuverName over actionType routing', async () => {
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
                { name: 'Test', automation: { maneuverName: 'Trip Attack', type: 'combat_superiority', actionType: 'sweeping_attack' } },
                makePlayerStats(),
                'test-campaign',
                null
            );

            expect(result.type).toBe('popup');
            expect(result.payload.name).toBe('Trip Attack');
            expect(result.payload.description).toContain('Trip Attack');
        });
    });
});
