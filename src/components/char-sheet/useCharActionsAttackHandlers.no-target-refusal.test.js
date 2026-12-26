// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// 2026-12-13 trim: the handler-level no-target refusal seam (monster-chip
// TA-1116 parity). Scope law: the refusal COPY, the `<slug>_refused` log
// shape, the board predicate and the armTargetName value are owned by
// services/combat/noTargetRefusal.test.js; the host's "Arm a target"
// affordance by CharSheet.modals.arm-affordance.test.jsx; the CLA-143 stamp
// by .cla143-stamp.test.js; the board-less roll-through lane by
// useCharActionsAttackHandlers.test.js. This file pins ONLY the wiring this
// hook owns: an unarmed on-board press is fed the campaign's real
// combatSummary into the shared refusal seam and stops with zero spend (no
// stamp, no chooser, no rollAttack, no hostile-action ends), while any board
// state that does not meet the predicate rides the old lane unchanged. The
// refusal service runs REAL here (only combatData is mocked) — the
// integration is the point. The buffToggle/expirations/oncePerTurn confirm-
// lane mocks were dropped: those modules are never touched by handleAttack-
// Click and load inertly (assertCanAct already imports useRuntimeState live).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useCharActionsAttackHandlers from './useCharActionsAttackHandlers.js';

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));
// The cached combat-summary mirror answers per test: the armed truth lives on
// the attacker's initiative row (the sheet has no target picker of its own).
vi.mock('../../services/encounters/combatData.js', () => ({
    getActiveCreatureName: vi.fn(() => 'Korgath'),
    getCurrentCombatRound: vi.fn(() => 1),
    getCombatSummary: vi.fn(() => null),
}));
vi.mock('../../services/rules/features/friendsService.js', () => ({ endFriendsOnHostileAction: vi.fn() }));
vi.mock('../../services/rules/features/invisibilityService.js', () => ({ endInvisibilityOnHostileAction: vi.fn() }));
vi.mock('../../services/combat/brutalStrikeSelection.js', () => ({ selectBrutalStrikeRiders: vi.fn() }));

const logService = await import('../../services/ui/logService.js');
const combatData = await import('../../services/encounters/combatData.js');
const friendsService = await import('../../services/rules/features/friendsService.js');
const invisibilityService = await import('../../services/rules/features/invisibilityService.js');
const { selectBrutalStrikeRiders } = await import('../../services/combat/brutalStrikeSelection.js');

const campaignName = 'test-campaign';
const playerName = 'Korgath';

/** Board mirror with the attacker's row; `armed` sets its targetName. */
function mockBoard({ armed }) {
    combatData.getCombatSummary.mockReturnValue({
        creatures: [
            { name: playerName, type: 'player', ...(armed ? { targetName: 'Goblin' } : {}) },
            { name: 'Goblin', type: 'npc' },
        ],
    });
}

function createDeps() {
    return {
        cannotAct: false,
        // ctx hitBonus 9 vs row 11: a roll bonus of 9 is attributable to the
        // built ctx, never a hardcoded row literal.
        buildCtx: vi.fn(() => Promise.resolve({ hitBonus: 9 })),
        rollAttack: vi.fn(),
        exhaustionPenalty: 0,
        playerName,
        campaignName,
        setModalState: vi.fn(),
        specialActions: [],
        passives: [],
        playerStats: { name: playerName, level: 5, class: { name: 'Fighter' } },
        getRuntimeValue: vi.fn(() => null),
        setRuntimeValue: vi.fn(),
        setPopupHtml: vi.fn(),
    };
}

const makeAttack = () => ({ name: 'Greataxe', hitBonus: 11, type: 'Action' });

/**
 * Deterministically drain the real promise chain (press → runAttackClick →
 * stageAttackRoll → buildCtx().then → rollAttack). No wall-clock polling:
 * roll resolution is turn-seam state (same helper as the main suite).
 */
async function flushRoll() {
    for (let i = 0; i < 6; i++) await Promise.resolve();
}

describe('sheet weapon-row no-target refusal (useCharActionsAttackHandlers)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks keeps mockReturnValue — re-baseline the board stub so
        // the armed case of one test can never leak sideways.
        combatData.getCombatSummary.mockReturnValue(null);
        selectBrutalStrikeRiders.mockReturnValue([]);
    });

    it('unarmed on-board press → loud refusal through the shared seam + <weapon>_refused log, zero roll/stamp/spend', () => {
        mockBoard({ armed: false });
        const deps = createDeps();
        const handlers = useCharActionsAttackHandlers(deps);

        handlers.handleAttackClick(makeAttack());

        // Wiring: the hook consults THIS campaign's board and hands the press
        // to the shared refusal seam — the popup value is the seam's object
        // (copy itself is pinned byte-exact in noTargetRefusal.test.js).
        expect(combatData.getCombatSummary).toHaveBeenCalledWith(campaignName);
        expect(deps.setPopupHtml).toHaveBeenCalledTimes(1);
        expect(deps.setPopupHtml.mock.calls[0][0].html).toContain('mc-no-target-refusal');

        // One honest refusal row: campaign + weapon name reach the log lane and
        // drive the <slug>_refused automationType end-to-end.
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'greataxe_refused',
            characterName: playerName,
            abilityName: 'Greataxe',
        }));

        // Zero spend, in order: the refusal lands BEFORE the action-slot
        // charge, the CLA-143/_attackAction stamps, the Reckless chooser and
        // the invisibility/Friends hostile-action ends.
        expect(deps.rollAttack).not.toHaveBeenCalled();
        expect(deps.buildCtx).not.toHaveBeenCalled();
        expect(deps.setModalState).not.toHaveBeenCalled();
        expect(deps.setRuntimeValue).not.toHaveBeenCalled();
        expect(friendsService.endFriendsOnHostileAction).not.toHaveBeenCalled();
        expect(invisibilityService.endInvisibilityOnHostileAction).not.toHaveBeenCalled();
    });

    it.each([
        ['attacker row armed (targetName set)', () => mockBoard({ armed: true })],
        ['no cached board summary (out-of-combat press)', () => combatData.getCombatSummary.mockReturnValue(null)],
    ])('%s → gate inert: no refusal, old lane rolls through', async (_label, armBoard) => {
        armBoard();
        const deps = createDeps();
        const handlers = useCharActionsAttackHandlers(deps);

        handlers.handleAttackClick(makeAttack());

        expect(deps.setPopupHtml).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        // The full old lane ran to the roll (stamps/chooser/hostile-ends are
        // owned by the cla143-stamp and main suites, not re-proved here).
        await flushRoll();
        expect(deps.rollAttack).toHaveBeenCalledTimes(1);
        expect(deps.rollAttack).toHaveBeenCalledWith('Greataxe', 9, { hitBonus: 9 });
    });
});
