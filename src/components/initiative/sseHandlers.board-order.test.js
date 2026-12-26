// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// FW 2026-11-09 improve — BOARD ORDER LAW: display order == walker order, at the
// SSE ADOPTION seam (the only seam this file owns; see coverage map below).
// The card row IS the turn tracker, so a full-store combatSummary POST adopted
// onto a settled tab must store the SAME initiative-sorted array
// (sortCreaturesForBoard: present-first, initiative DESC, blank = −1, ties
// name-asc) the Next-walk steps through. Pre-fix the adoption stored the
// POSTed order verbatim while the mount-merged mirror walked initiative-DESC —
// cards rendered e.g. EF/twin/EP while Next walked 20→15→10, visibly skipping
// a card drawn between two others. The walker is the REAL getNextCreatureName
// (initiativeService deliberately UNMOCKED — the parity being locked is between
// two consumers of ONE stored array; mocking either would pin nothing).
// Coverage map (do NOT re-add here — pinned elsewhere):
//   • sortCreaturesForBoard law (desc, blank −1 last, away parked last, ties)
//     → services/combat/creaturePresence.test.js + initiativeService.test.js
//     (name-asc '' ties);  • walker visit/wrap order + roundIncrement →
//     initiativeService.test.js table + initiativeService.presence.test.js;
//   • mount-merge face of the law (shuffled seed → DOM order == mirror ==
//     walk) → Initiative.board-order.test.jsx;  • empty-roster adoption,
//     round regression, exact-bytes wiring → sseHandlers-main.test.jsx.
// Mock block mirrors sseHandlers-main.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSseEventHandler } from './sseHandlers.js';
import * as combatData from '../../services/encounters/combatData.js';
import { getNextCreatureName } from '../../services/encounters/initiativeService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    setRuntimeValue: vi.fn(),
    getRuntimeValue: vi.fn(() => null),
    getAllStoreKeys: vi.fn(() => []),
}));
vi.mock('../../services/dice/diceRoller.js', () => ({ rollD20: vi.fn() }));
vi.mock('../../services/ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../../services/encounters/encounterToInitiative.js', () => ({
    getMonsterSaveBonuses: vi.fn(() => ({})),
}));
vi.mock('../../services/encounters/combatData.js', () => ({
    getActiveCreatureName: vi.fn(),
    getCombatSummary: vi.fn(),
    setCombatSummaryCache: vi.fn(),
    setCombatSummaryCacheIfCurrent: vi.fn(() => true),
}));
vi.mock('../../services/rules/effects/expirations.js', () => ({
    expireStaleEffects: vi.fn(),
    applyTurnStartEffects: vi.fn(),
    applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js', () => ({
    applyCommanderStrikeTurnEnd: vi.fn(() => Promise.resolve()),
}));

const campaignName = 'test-campaign';
const characters = [{ name: 'EvasiveFighter' }, { name: 'ElderPaladin' }, { name: 'Bo' }];

const player = (name, initiative, extra = {}) => ({
    name, type: 'player', initiative: String(initiative), targetName: null, concentration: null, ...extra,
});
// Verbatim ST twin shape (thiefsReflexesService.maybeGrantThiefsReflexesSecondTurn).
const twin = (holder, initiative) => ({
    ...player(`${holder} (Second Turn)`, initiative), secondTurn: true, holderName: holder,
});
const npc = (name, initiative) => ({ name, type: 'npc', initiative, targetName: null, concentration: null });

// Shuffled POST order (the regression scenario) + blank-initiative + away row:
// the adopted board must walk EF(20) → EP(15) → twin(10) → blanks name-asc
// (Ambush, Goblin at −1) → away Bo parked last (their init never outranks
// present rows, and the walk never visits them).
const SHUFFLED = [
    player('EvasiveFighter', 20),
    twin('EvasiveFighter', 10),
    npc('Goblin', ''),
    player('ElderPaladin', 15),
    player('Bo', 25, { away: true }),
    npc('Ambush', ''),
];
const WALK_ORDER = ['EvasiveFighter', 'ElderPaladin', 'EvasiveFighter (Second Turn)', 'Ambush', 'Goblin'];
const RENDER_ORDER = [...WALK_ORDER, 'Bo'];

// Walk the board with the REAL walker, present rows only, `steps` deep so the
// round wrap fires; returns the visited-name sequence.
const walkSequence = (board, startName, steps) => {
    const visits = [];
    let active = startName;
    for (let i = 0; i < steps; i++) {
        const { newActiveName } = getNextCreatureName(board, active);
        visits.push(newActiveName);
        active = newActiveName;
    }
    return visits;
};

describe('combatSummary adoption — stored board order == Next-walk order', () => {
    let handler;
    let refs;
    let mocks;

    const summaryEvent = (data) => ({ key: `change-${campaignName}-combatSummary`, data });

    beforeEach(() => {
        vi.clearAllMocks();
        combatData.getActiveCreatureName.mockReturnValue(null);

        refs = {
            // Settled tab: the merge already mounted a sorted 1-creature board.
            combatSummaryRef: { current: { round: 1, creatures: [player('EvasiveFighter', 20)] } },
            activeCreatureNameRef: { current: 'EvasiveFighter' },
            lastAppliedTurnStartCreatureRef: { current: null },
        };
        mocks = {
            setCombatSummary: vi.fn(),
            setCombatSummaryG: vi.fn(),
            setActiveCreatureNameG: vi.fn(),
            setRuntimeStateTick: vi.fn(),
            setOverlays: vi.fn(),
            handleOverlayEvent: vi.fn(),
        };
        handler = createSseEventHandler({
            campaignName,
            characters,
            isLocalhost: true,
            combatSummaryRef: refs.combatSummaryRef,
            activeCreatureNameRef: refs.activeCreatureNameRef,
            lastAppliedTurnStartCreatureRef: refs.lastAppliedTurnStartCreatureRef,
            setCombatSummary: mocks.setCombatSummary,
            setCombatSummaryG: mocks.setCombatSummaryG,
            setActiveCreatureNameG: mocks.setActiveCreatureNameG,
            setRuntimeStateTick: mocks.setRuntimeStateTick,
            setOverlays: mocks.setOverlays,
            handleOverlayEvent: mocks.handleOverlayEvent,
        });
    });

    it('adopts a shuffled full-store POST into board-law order — one array to every sink, walked left-to-right with the wrap, away never visited', async () => {
        await handler(summaryEvent({ round: 1, activeCreatureName: 'EvasiveFighter', creatures: SHUFFLED }));

        const adopted = mocks.setCombatSummaryG.mock.calls[0][0];
        // One sorted array reaches all three sinks: the rendered card row
        // (displayCreatures maps it 1:1), the walker's ref, and the sync cache.
        expect(adopted.creatures.map(c => c.name)).toEqual(RENDER_ORDER);
        expect(refs.combatSummaryRef.current.creatures.map(c => c.name)).toEqual(RENDER_ORDER);
        expect(combatData.setCombatSummaryCache.mock.calls[0][0].creatures.map(c => c.name)).toEqual(RENDER_ORDER);

        // len(WALK_ORDER) steps from the head: every present card in drawn
        // order, then the wrap back to the head (away Bo never visited).
        expect(walkSequence(adopted, 'EvasiveFighter', WALK_ORDER.length))
            .toEqual([...WALK_ORDER.slice(1), 'EvasiveFighter']);
    });
});
