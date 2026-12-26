// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: createCreatureHandlers.js control delegation (Phase 2).
// Owned here: the assign/release write to the combatSummary row, the campaign-log
// audit entry (repo "every automation must log"), the GM-only guard, the player-row
// refusal, and the unknown-name validation refusal. Controller RESOLUTION
// precedence is creatureControl.test.js; card gating is CreatureCard.control.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import storage from '../../services/ui/storage.js';
import { addEntry } from '../../services/ui/logService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({ default: { get: vi.fn(), set: vi.fn() } }));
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
    loadCombatSummary: vi.fn(), setCombatSummaryCacheIfCurrent: vi.fn(),
}));
vi.mock('../../services/combat/sessionService.js', () => ({ setSessionPhase: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/items/autoRewardService.js', () => ({ autoAwardCombatRewards: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/combat/thiefsReflexesService.js', () => ({ maybeGrantThiefsReflexesSecondTurn: vi.fn() }));
vi.mock('../../services/combat/summons/summonedCreatureService.js', () => ({ vanishSummonAtZeroHp: vi.fn() }));
vi.mock('../../services/rules/features/hypnoticPatternService.js', () => ({ breakHypnoticPatternOnDamage: vi.fn() }));
vi.mock('../../services/rules/effects/zoneDurationClock.js', () => ({ sweepNewCombatClocks: vi.fn(() => Promise.resolve()) }));

const campaignName = 'test-campaign';

function makeHandlers(overrides = {}) {
    const combatSummary = {
        round: 1,
        creatures: [
            { name: 'Alice', type: 'player', currentHp: 20 },
            { name: 'Bob', type: 'player', currentHp: 15 },
            { name: 'Zombie', type: 'npc', currentHp: 10 },
            { name: 'Fairy', type: 'npc', currentHp: 5, summonedBy: 'Alice' },
        ],
    };
    const setCombatSummary = vi.fn();
    const handlers = createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary,
        setActiveCreatureName: vi.fn(),
        characters: [{ name: 'Alice' }, { name: 'Bob' }],
        isLocalhost: true,
        showToast: vi.fn(),
        ...overrides,
    });
    return { handlers, combatSummary, setCombatSummary };
}

beforeEach(() => {
    vi.clearAllMocks();
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('handleControllerChange', () => {
    it('GM assigns an NPC to a player: row stamped, board persisted, audit logged', () => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers();

        handlers.handleControllerChange('Zombie', 'Bob');

        const zombie = combatSummary.creatures.find(c => c.name === 'Zombie');
        expect(zombie.controller).toBe('Bob');
        expect(storage.set).toHaveBeenCalledWith('combatSummary', combatSummary, campaignName);
        expect(setCombatSummary).toHaveBeenCalledWith(expect.objectContaining({
            creatures: expect.arrayContaining([expect.objectContaining({ name: 'Zombie', controller: 'Bob' })]),
        }));
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            characterName: 'Zombie',
            automationType: 'control_assigned',
            description: 'Zombie handed to Bob — their device can run its card (roll, target, saves) until released.',
        }));
    });

    // Owner law (2026-11-11): release NEVER leaves an armed target behind —
    // targetName drops on the SAME write that removes the stamp, so the GM or a
    // later re-delegation always starts unarmed. The audit row names the derived
    // fallback (a summon stays with its caster).
    it('release drops the stamp, clears the armed target, and names the derived fallback', () => {
        const { handlers, combatSummary } = makeHandlers();
        const fairy = combatSummary.creatures.find(c => c.name === 'Fairy');
        handlers.handleControllerChange('Fairy', 'Bob');
        expect(fairy.controller).toBe('Bob');
        fairy.targetName = 'Alice';

        handlers.handleControllerChange('Fairy', null);

        expect(fairy.controller).toBeUndefined();
        expect(fairy.targetName).toBeUndefined();
        expect(storage.set).toHaveBeenLastCalledWith('combatSummary', combatSummary, campaignName);
        expect(addEntry).toHaveBeenLastCalledWith(campaignName, expect.objectContaining({
            automationType: 'control_released',
            description: 'Fairy returned to the GM (auto-controlled by Alice).',
        }));
    });

    // Owner law (2026-11-11, MB-2 ruling extending the release law): a DIRECT
    // controller→controller swap never inherits the previous controller's armed
    // target — targetName is deleted on the SAME full-board write that stamps B,
    // and the handoff logs its own audit row (never audit-silent).
    it('direct A→B swap clears the armed targetName on the same write and audits the handoff', () => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers();
        handlers.handleControllerChange('Zombie', 'Alice');
        combatSummary.creatures.find(c => c.name === 'Zombie').targetName = 'Fairy';

        handlers.handleControllerChange('Zombie', 'Bob');

        const zombie = combatSummary.creatures.find(c => c.name === 'Zombie');
        expect(zombie.controller).toBe('Bob');
        expect('targetName' in zombie).toBe(false);
        // Both halves land on the single persisted + echoed board (one SSE write).
        expect(storage.set).toHaveBeenLastCalledWith('combatSummary', combatSummary, campaignName);
        const swapped = setCombatSummary.mock.calls.at(-1)[0].creatures.find(c => c.name === 'Zombie');
        expect(swapped.controller).toBe('Bob');
        expect('targetName' in swapped).toBe(false);
        // Audit: the usual control_assigned row PLUS a swap-clear row.
        expect(addEntry).toHaveBeenCalledTimes(3);
        expect(addEntry).toHaveBeenNthCalledWith(2, campaignName, expect.objectContaining({
            automationType: 'control_assigned',
            characterName: 'Zombie',
        }));
        expect(addEntry).toHaveBeenNthCalledWith(3, campaignName, expect.objectContaining({
            type: 'automation',
            characterName: 'Zombie',
            automationType: 'control_arm_cleared',
            description: 'Zombie handed directly from Alice to Bob — armed target Fairy cleared on the handoff (the new controller starts unarmed).',
        }));
    });

    // Owner law (2026-11-11, MB-2): only a DIRECT controller→controller swap
    // clears the arm. A first-time assign (no prior controller) and a
    // same-controller re-stamp are NOT swaps — the arm survives and no
    // control_arm_cleared row is printed.
    it('assigning over an armed target is not a swap: first-time assign and same-controller re-stamp keep the arm, no clear row', () => {
        const { handlers, combatSummary } = makeHandlers();
        const zombie = combatSummary.creatures.find(c => c.name === 'Zombie');
        zombie.targetName = 'Fairy';

        handlers.handleControllerChange('Zombie', 'Bob');

        expect(zombie.controller).toBe('Bob');
        expect(zombie.targetName).toBe('Fairy');
        expect(addEntry).toHaveBeenCalledTimes(1);

        handlers.handleControllerChange('Zombie', 'Bob');

        expect(zombie.controller).toBe('Bob');
        expect(zombie.targetName).toBe('Fairy');
        expect(addEntry).toHaveBeenCalledTimes(2);
        expect(addEntry.mock.calls.every(([, e]) => e.automationType !== 'control_arm_cleared')).toBe(true);
    });

    it('unknown controller name is refused with a console.error and zero writes', () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { handlers, combatSummary, setCombatSummary } = makeHandlers();

        handlers.handleControllerChange('Zombie', 'Nobody');

        expect(combatSummary.creatures.find(c => c.name === 'Zombie').controller).toBeUndefined();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(spy).toHaveBeenCalledWith(expect.stringContaining('not a player on the tracker'));
    });

    it('player rows never take a controller stamp', () => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers();

        handlers.handleControllerChange('Alice', 'Bob');

        expect(combatSummary.creatures.find(c => c.name === 'Alice').controller).toBeUndefined();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('LAN clients are refused at the handler seam (authorship stays GM-only)', () => {
        const { handlers, combatSummary, setCombatSummary } = makeHandlers({ isLocalhost: false });

        handlers.handleControllerChange('Zombie', 'Alice');

        expect(combatSummary.creatures.find(c => c.name === 'Zombie').controller).toBeUndefined();
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('no combat summary → inert', () => {
        const { handlers } = makeHandlers({ combatSummary: null });
        expect(() => handlers.handleControllerChange('Zombie', 'Alice')).not.toThrow();
        expect(addEntry).not.toHaveBeenCalled();
    });
});