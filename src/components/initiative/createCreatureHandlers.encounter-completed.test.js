// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-08
// Regression: bug-encounter-seam-never-stamped-in-live-play (completer leg).
// The Clear victory ceremony computed the honest lastCombatResult bank and
// mounted the banner, but minted NO `encounter|completed` log row — the
// Chronicle/narration/Log seam legs (chronicleService STORY_ENCOUNTER_ACTIONS,
// narrationService encounterDescriptor, LogEncounterEntry 'completed') had no
// producer. Fix law pinned here (owner ruling 2026-12-08): a CELEBRATED clear
// over a board that carried real foes stamps exactly one encounter|completed
// row carrying the same bank (rounds/foes/defeated/survivors/partySize/wipe),
// the loot-ledger encounterName, and xpPerChar ONLY where rewards actually
// paid out during this board generation. A silent prep tidy (celebrated:false)
// and a zero-foe clear mint ZERO seam rows.
// Harness mirrors the board-eviction-row factory lane.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry, getLog } from '../../services/ui/logService.js';
import { autoAwardCombatRewards } from '../../services/items/autoRewardService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn(), patch: vi.fn() } }));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({})),
    getLog: vi.fn(async () => []),
}));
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
vi.mock('../../services/automation/common/oncePerTurn.js', () => ({ clearCombatLatches: vi.fn(() => 0) }));

const campaignName = 'test-campaign';
const ATTACK = { attackerName: 'Goblin 1', targetName: 'Goblin 2', hit: true, total: 17 };

function makeHandlers(creatures) {
    const handlers = createCreatureHandlers({
        combatSummary: { round: 2, creatures },
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary: vi.fn(),
        setActiveCreatureName: vi.fn(),
        characters: [{ name: 'Alice' }, { name: 'Bob' }],
        isLocalhost: true,
        requestClearConfirm: vi.fn(),
        showToast: vi.fn(),
    });
    return handlers;
}

// Fresh attack evidence this board-generation (no previous clear banked).
function armedVictoryStore() {
    getRuntimeValue.mockImplementation((key, prop) => {
        if (key === 'campaign' && prop === 'lastAttack') return ATTACK;
        return null;
    });
}

const victoryBoard = () => [
    { name: 'Alice', type: 'player', currentHp: 20 },
    { name: 'Bob', type: 'player', currentHp: 15 },
    { name: 'Goblin 1', type: 'npc', monsterIndex: 'goblin', currentHp: 7, maxHp: 7 },
    { name: 'Goblin 2', type: 'npc', monsterIndex: 'goblin', currentHp: 0, maxHp: 7 },
];

const completedRows = () =>
    addEntry.mock.calls.map(([, entry]) => entry)
        .filter(e => e?.type === 'encounter' && e?.action === 'completed');

// confirmClear is sync; the seam row chains on the auto-reward promise, so
// drain the microtask queue (sibling quickMonsterSpawn lane idiom — no
// timers) before censusing.
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReset().mockReturnValue(null);
    addEntry.mockResolvedValue({});
    getLog.mockReset().mockResolvedValue([]);
    autoAwardCombatRewards.mockReset().mockResolvedValue(undefined);
});

describe('confirmClear — encounter|completed seam row', () => {
    it('celebrated clear over a foed board stamps ONE completed row with the honest bank', async () => {
        armedVictoryStore();
        makeHandlers(victoryBoard()).confirmClear();
        await settle();

        const rows = completedRows();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual({
            type: 'encounter',
            action: 'completed',
            encounterName: 'Combat', // un-stamped board ⇒ generic loot-ledger label
            xpPerChar: 0,
            rounds: 2,
            foes: 2,
            defeated: 1,
            survivors: 2,
            partySize: 2,
            wipe: false,
        });
    });

    it('a saved-encounter board names the real encounter (loot-ledger name law)', async () => {
        armedVictoryStore();
        const handlers = createCreatureHandlers({
            combatSummary: { round: 1, encounterName: 'Crag Mole Lair', creatures: victoryBoard() },
            campaignName,
            campaignNpcs: [],
            setNpcImages: vi.fn(),
            overlays: [],
            setCombatSummary: vi.fn(),
            setActiveCreatureName: vi.fn(),
            characters: [{ name: 'Alice' }, { name: 'Bob' }],
            isLocalhost: true,
            requestClearConfirm: vi.fn(),
            showToast: vi.fn(),
        });
        handlers.confirmClear();
        await settle();

        expect(completedRows()[0].encounterName).toBe('Crag Mole Lair');
    });

    it('an at-clear auto-reward rides its xpPerChar onto the row — no log scan needed', async () => {
        armedVictoryStore();
        autoAwardCombatRewards.mockResolvedValue({ awarded: true, xpPerChar: 27 });
        makeHandlers(victoryBoard()).confirmClear();
        await settle();

        expect(completedRows()[0].xpPerChar).toBe(27);
        expect(getLog).not.toHaveBeenCalled();
    });

    it('a manual award during this board-generation is picked up off the log (newest loot_awarded after the floor)', async () => {
        armedVictoryStore();
        getLog.mockResolvedValue([
            { type: 'encounter', action: 'started', timestamp: 5000 },
            { type: 'encounter', action: 'loot_awarded', xpPerChar: 10, timestamp: 6000 },
            { type: 'encounter', action: 'loot_awarded', xpPerChar: 25, timestamp: 7000 },
        ]);
        makeHandlers(victoryBoard()).confirmClear();
        await settle();

        expect(completedRows()[0].xpPerChar).toBe(25);
    });

    it('awards from BEFORE this generation never ride the close (started-row floor)', async () => {
        armedVictoryStore();
        getLog.mockResolvedValue([
            { type: 'encounter', action: 'started', timestamp: 5000 },
            { type: 'encounter', action: 'loot_awarded', xpPerChar: 99, timestamp: 4000 },
        ]);
        makeHandlers(victoryBoard()).confirmClear();
        await settle();

        expect(completedRows()[0].xpPerChar).toBe(0);
    });

    it('silent prep tidy (celebrated:false — no attack evidence) mints ZERO seam rows', async () => {
        getRuntimeValue.mockReturnValue(null);
        makeHandlers(victoryBoard()).confirmClear();
        await settle();

        expect(completedRows()).toHaveLength(0);
    });

    it('a celebrated clear over a foes-free board (placeholder-only) never claims an encounter closed', async () => {
        armedVictoryStore();
        makeHandlers([
            { name: 'Alice', type: 'player', currentHp: 20 },
            { name: 'NPC 1', type: 'npc', currentHp: 10 },
        ]).confirmClear();
        await settle();

        expect(completedRows()).toHaveLength(0);
    });

    it('an auto-reward FAILURE logs loudly but still closes the seam (xpPerChar from the log scan)', async () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        armedVictoryStore();
        autoAwardCombatRewards.mockRejectedValue(new Error('generator down'));
        getLog.mockResolvedValue([
            { type: 'encounter', action: 'started', timestamp: 5000 },
            { type: 'encounter', action: 'loot_awarded', xpPerChar: 12, timestamp: 6000 },
        ]);
        makeHandlers(victoryBoard()).confirmClear();
        await settle();

        expect(err).toHaveBeenCalledWith('[handleClear:auto-rewards]', expect.any(Error));
        expect(completedRows()[0]).toMatchObject({ action: 'completed', xpPerChar: 12 });
        err.mockRestore();
    });
});
