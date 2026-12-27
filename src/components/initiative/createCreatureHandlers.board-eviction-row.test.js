// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:19:00
// Audit-row honesty (backlog 2026-12-04 run AN): a Clear Board that evicts real
// monsters while ZERO once-per-turn latch stamps exist wrote NO campaign-log row
// at all (live: wolf evicted, logLen frozen). The latch lane
// (oncePerTurn.clearCombatLatches) owns the event when it is dirty — the
// fallback row here fires ONLY at latchesEvicted === 0, in the same copy family
// ("Combat board cleared: N monster(s) evicted."). This pins the seam: the
// honest singular/plural count, the never-a-second-row law over a dirty latch
// board, the silent no-op clears, and the bare "+NPC" placeholder exclusion
// (placeholders are not monsters — naming one "evicted" would be a misleading
// nonzero count). The latch row itself is pinned in
// oncePerTurn.clearCombatLatches.test.js; the seam call (closing roster,
// ordering) in createCreatureHandlers.clearCombatLatches.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import { clearCombatLatches } from '../../services/automation/common/oncePerTurn.js';
import { addEntry } from '../../services/ui/logService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn(), patch: vi.fn() } }));
vi.mock('../../services/ui/logService.js', () => ({ addEntry: vi.fn(async () => ({})) }));
vi.mock('../../services/ui/utils.js', () => ({ default: { getName: (n) => n, guid: () => 'guid' } }));
vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    clearDeathSavePrompt: vi.fn(), sendDeathSavePrompt: vi.fn(),
}));
vi.mock('../../services/encounters/initiativeService.js', () => ({
    clearCombat: vi.fn(() => ({ round: 1, creatures: [{ name: 'Alice', type: 'player' }] })),
    setInitiative: vi.fn(), renameNpc: vi.fn(), setTarget: vi.fn(),
    removeNpc: vi.fn(), addNpc: vi.fn(), mergeCombatSummaryWithCharacters: vi.fn(),
}));
vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(), setCombatSummaryCache: vi.fn(),
}));
vi.mock('../../services/combat/sessionService.js', () => ({ setSessionPhase: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/items/autoRewardService.js', () => ({ autoAwardCombatRewards: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/combat/thiefsReflexesService.js', () => ({ maybeGrantThiefsReflexesSecondTurn: vi.fn() }));
vi.mock('../../services/combat/summons/summonedCreatureService.js', () => ({ vanishSummonAtZeroHp: vi.fn() }));
vi.mock('../../services/rules/features/hypnoticPatternService.js', () => ({ breakHypnoticPatternOnDamage: vi.fn() }));
vi.mock('../../services/rules/effects/zoneDurationClock.js', () => ({ sweepNewCombatClocks: vi.fn(() => Promise.resolve()) }));
// Seam spy — the latch row itself is pinned in oncePerTurn.clearCombatLatches.test.js.
vi.mock('../../services/automation/common/oncePerTurn.js', () => ({
    clearCombatLatches: vi.fn(() => 0),
}));

const campaignName = 'test-campaign';

function makeHandlers(creatures) {
    const combatSummary = { round: 3, creatures };
    return createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary: vi.fn(),
        setActiveCreatureName: vi.fn(),
        characters: [{ name: 'Alice' }],
        isLocalhost: true,
        requestClearConfirm: vi.fn(),
        showToast: vi.fn(),
    });
}

const boardClearRows = () =>
    addEntry.mock.calls.map(([, entry]) => entry).filter(e => e?.automationType === 'new_combat_board_clear');

beforeEach(() => {
    vi.clearAllMocks();
});

describe('confirmClear — zero-latch board-eviction audit row', () => {
    it.each([
        {
            foes: [{ name: 'Wolf', type: 'npc', monsterIndex: 0, currentHp: 7 }],
            description: 'Combat board cleared: 1 monster evicted.',
        },
        {
            foes: [
                { name: 'Wolf', type: 'npc', monsterIndex: 0, currentHp: 7 },
                { name: 'Goblin', type: 'npc', monsterIndex: 1, currentHp: 0 },
            ],
            description: 'Combat board cleared: 2 monsters evicted.',
        },
    ])('evicts $foes.length real monster(s) with ZERO latches: logs exactly one honest row', ({ foes, description }) => {
        clearCombatLatches.mockReturnValue(0);
        const handlers = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20 },
            ...foes,
        ]);

        handlers.confirmClear();

        expect(boardClearRows()).toHaveLength(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'new_combat_board_clear',
            characterName: 'Campaign',
            description,
        }));
    });

    it('dirty latch board: the latch lane owns the event — NEVER a second row', () => {
        clearCombatLatches.mockReturnValue(2);
        const handlers = makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20 },
            { name: 'Wolf', type: 'npc', monsterIndex: 0, currentHp: 7 },
        ]);

        handlers.confirmClear();

        // Anti-vacuity: the latch seam ran, so the fallback guard saw
        // latchesEvicted=2. The law is about THIS event's row only — the latch
        // lane writes its own row in production (pinned in the oncePerTurn
        // suite), so asserting "zero addEntry calls" here would only pass
        // because of the mocked-silent latch lane, not because of the law.
        expect(clearCombatLatches).toHaveBeenCalledTimes(1);
        expect(boardClearRows()).toHaveLength(0);
    });

    it.each([
        { scenario: 'players-only clear (nothing evicted)', creatures: [{ name: 'Alice', type: 'player', currentHp: 20 }] },
        {
            scenario: 'bare "+NPC" placeholder-only clear (placeholders are not monsters)',
            creatures: [
                { name: 'Alice', type: 'player', currentHp: 20 },
                { name: 'NPC 1', type: 'npc', currentHp: 10 },
            ],
        },
    ])('$scenario stays silent — no misleading count', ({ creatures }) => {
        clearCombatLatches.mockReturnValue(0);
        const handlers = makeHandlers(creatures);

        handlers.confirmClear();

        // No legal row producer exists in this scenario, so total silence is
        // the complete law here.
        expect(addEntry).not.toHaveBeenCalled();
    });
});
