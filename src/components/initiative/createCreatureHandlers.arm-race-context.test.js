// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression (bug-race-arm-patch-beats-swap-clear-post): the scoped arm PATCH is
// coalesced ~120 ms client-side, so cross-tab it could land AFTER a concurrent
// control swap's full-board POST (which deletes targetName on the same write, per
// the owner law) and the server's by-name merge re-armed the already-swapped row.
// Fix contract owned here: a DELEGATED row's arm write declares its controller
// context (seenController — wire-only; campaigns-changedata.js dropStaleArmWrites
// drops the targetName when the row's controller has moved — the server side is
// pinned by campaigns-changedata.combatsummary-stale-arm.test.js). Rows with NO
// delegated controller keep the exact legacy payload bytes — the blessed first-
// time-assign face (an existing arm survives the assign) stays merge-permissive.
// Scope split: the player-row legacy-bytes face — ARM exact patch bytes pinned by
// createCreatureHandlers.test.jsx; the clear-transition + overlay-hit bytes moved
// to createCreatureHandlers.target-ownership.test.js (run2#3464 — which also owns
// unknown-row inertness); swap/release write semantics + audits by
// createCreatureHandlers.control.test.js, the friendly-fire gate itself by
// createCreatureHandlers.friendly-fire.test.js, and the container-level modal
// arm wiring by Initiative.modal-target-arm.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import storage from '../../services/ui/storage.js';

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
    clearCombat: vi.fn(), setInitiative: vi.fn(), renameNpc: vi.fn(), setTarget: vi.fn(),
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

const campaignName = 'test-campaign';

function makeHandlers(creatureOverrides = {}) {
    const combatSummary = {
        round: 1,
        creatures: [
            { name: 'Alice', type: 'player', currentHp: 20 },
            { name: 'Bob', type: 'player', currentHp: 15 },
            { name: 'Zombie', type: 'npc', currentHp: 10, ...creatureOverrides },
        ],
    };
    return createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary: vi.fn(),
        setActiveCreatureName: vi.fn(),
        characters: [{ name: 'Alice' }, { name: 'Bob' }],
        isLocalhost: true,
        showToast: vi.fn(),
    });
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('arm lane — declared controller context on the scoped PATCH', () => {
    // The shared write tail (applyTargetSelection) serves BOTH entry lanes — the
    // plain select and the friendly-fire confirm host — so every delegated-row
    // face must ship the witness stamp, arm AND unarm alike.
    it.each([
        { desc: 'arm', act: (h) => h.handleTargetChange('Zombie', 'Alice'), targetName: 'Alice' },
        { desc: 'unarm (empty select)', act: (h) => h.handleTargetChange('Zombie', ''), targetName: null },
        { desc: 'friendly-fire confirm lane', act: (h) => h.confirmFriendlyFireTarget('Zombie', 'Alice'), targetName: 'Alice' },
    ])('delegated row — $desc: the record carries seenController (the swap-race witness)', ({ act, targetName }) => {
        const handlers = makeHandlers({ controller: 'Bob' });

        act(handlers);

        expect(storage.patch).toHaveBeenCalledWith('combatSummary', {
            creatures: [{ name: 'Zombie', targetName, seenController: 'Bob' }],
        }, campaignName);
    });

    it('GM-controlled monster (no delegated controller) keeps the legacy bytes — no stamp', () => {
        const handlers = makeHandlers();

        handlers.handleTargetChange('Zombie', 'Alice');

        // Exact deep-equal bytes: an extra seenController key would fail this.
        expect(storage.patch).toHaveBeenCalledWith('combatSummary', {
            creatures: [{ name: 'Zombie', targetName: 'Alice' }],
        }, campaignName);
    });
});