// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: createCreatureHandlers.js friendly-fire confirm (Phase 3.2 betrayal,
// arena-starter §4; migrated off native window.confirm 2026-11-04 CQ). Arming
// a target from the attacker's OWN ally list routes the pending pair to the
// host-injected requestFriendlyFireConfirm overlay bridge — ZERO native
// dialogs on this lane. Nothing writes until the host resumes via
// confirmFriendlyFireTarget (accept = arm + audit row, byte-identical to the
// retired native lane; cancel = the host simply never calls it ⇒ inert).
// Exempt faces (non-ally, self, unedited ally list, overlay/AoE) never prompt
// — they arm straight through; engine resolution is unchanged either way.
// Scope split: the container wiring (dialog chrome, Cancel restoring the
// controlled select, one-prompt-at-a-time replacement) is pinned by
// Initiative.friendly-fire.test.jsx; modal copy/a11y by
// FriendlyFireConfirmModal.test.jsx; the generic arming audit row + scoped
// PATCH bytes by createCreatureHandlers.target-ownership.test.js; the
// unknown-overlay-id inert lane by createCreatureHandlers.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createCreatureHandlers } from './createCreatureHandlers.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import storage from '../../services/ui/storage.js';
import { setTarget, clearCombat } from '../../services/encounters/initiativeService.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    // CLA-100 clear seam: oncePerTurn.clearCombatLatches censuses each store's keys.
    getRuntimeKeysByPrefix: vi.fn(() => []),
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

function makeHandlers(overrides = {}) {
    const combatSummary = {
        round: 1,
        creatures: [
            { name: 'Alice', type: 'player', currentHp: 20 },
            { name: 'Bob', type: 'player', currentHp: 15 },
            { name: 'Zombie', type: 'npc', currentHp: 10 },
        ],
    };
    const setCombatSummary = vi.fn();
    const setActiveCreatureName = vi.fn();
    const requestFriendlyFireConfirm = vi.fn();
    const handlers = createCreatureHandlers({
        combatSummary,
        campaignName,
        campaignNpcs: [],
        setNpcImages: vi.fn(),
        overlays: [],
        setCombatSummary,
        setActiveCreatureName,
        characters: [{ name: 'Alice' }, { name: 'Bob' }],
        isLocalhost: true,
        showToast: vi.fn(),
        requestFriendlyFireConfirm,
        ...overrides,
    });
    return { handlers, combatSummary, setCombatSummary, setActiveCreatureName, requestFriendlyFireConfirm };
}

let confirmSpy;
let errorSpy;
beforeEach(() => {
    vi.clearAllMocks();
    // The migrated lane must never touch a native dialog: the spy returns TRUE
    // so an accidental confirm would also silently arm, making the not-called
    // assertion the decisive one.
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    vi.restoreAllMocks();
});

// null ⇒ never-configured list ⇒ getAllyList's [self] fallback (legacy PvP).
function seedAllies(list) {
    getRuntimeValue.mockImplementation((name, key) =>
        (name === 'Alice' && key === 'selectedAllies') ? list : null);
}

describe('confirmClear (post-modal-accept body)', () => {
    it('zero-character roster clears without re-arming an active creature (Arena/Starter quick play)', () => {
        const { handlers, setCombatSummary, setActiveCreatureName } = makeHandlers();
        // Simulate the join→clear flow in a fresh arena/starter campaign: the
        // clear's newSummary (players-only skeleton) is EMPTY with 0 characters.
        // 2026-11-08 EK: the confirmed body moved to confirmClear (handleClear
        // now only arms the host's role=dialog prompt).
        clearCombat.mockReturnValue({ round: 1, creatures: [] });

        expect(() => handlers.confirmClear()).not.toThrow();
        expect(setCombatSummary).toHaveBeenCalledWith({ round: 1, creatures: [] });
        // The empty roster must re-arm NOBODY (the creatures[0] guard) — no
        // active-creature stamp on either lane.
        expect(setActiveCreatureName).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalledWith('activeCreatureName', expect.anything(), campaignName);
    });
});

describe('handleTargetChange — friendly-fire overlay bridge', () => {
    it('ally target: routed to the overlay with the pending pair; NO native confirm; zero writes until resumed', () => {
        seedAllies(['Alice', 'Bob']);
        const { handlers, requestFriendlyFireConfirm, setCombatSummary } = makeHandlers();

        handlers.handleTargetChange('Alice', 'Bob');

        expect(requestFriendlyFireConfirm).toHaveBeenCalledWith({ creatureName: 'Alice', targetName: 'Bob' });
        expect(confirmSpy).not.toHaveBeenCalled();
        // Fully inert pre-decision: no arm, no log, no board write. Cancel is
        // the host simply never resuming — the container's Cancel UX (dialog
        // close + controlled select restore) is pinned by
        // Initiative.friendly-fire.test.jsx.
        expect(setTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(storage.patch).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
    });

    it('accept lane (confirmFriendlyFireTarget): arms AND logs exactly one audit-flagged row with the byte-exact copy', () => {
        seedAllies(['Alice', 'Bob']);
        const { handlers, combatSummary, setCombatSummary } = makeHandlers();

        handlers.handleTargetChange('Alice', 'Bob');
        handlers.confirmFriendlyFireTarget('Alice', 'Bob');

        expect(setTarget).toHaveBeenCalledWith(combatSummary, 'Alice', 'Bob');
        // Scoped arming write (backlog 2026-11-04 CR): the confirmed lane
        // ships only the armed creature's targetName, never the full board.
        expect(storage.patch).toHaveBeenCalledWith('combatSummary', { creatures: [{ name: 'Alice', targetName: 'Bob' }] }, campaignName);
        expect(storage.set).not.toHaveBeenCalled();
        expect(setCombatSummary).toHaveBeenCalledTimes(1);
        // Exactly ONE row total — the friendlyFire row IS the arming audit;
        // the generic Target Selection row is suppressed (armAudited).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry.mock.calls[0][1]).toMatchObject({
            type: 'ability_use',
            characterName: 'Alice',
            abilityName: 'Target Selection',
            friendlyFire: true,
            description: 'Alice armed Bob as a target — Bob is on Alice\'s ally list (friendly fire confirmed).',
        });
    });

    it('fail closed: without a wired confirm host the ally target is NOT armed (named console.error, no native dialog)', () => {
        seedAllies(['Alice', 'Bob']);
        const { handlers, setCombatSummary } = makeHandlers({ requestFriendlyFireConfirm: undefined });

        handlers.handleTargetChange('Alice', 'Bob');

        expect(confirmSpy).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('friendly-fire confirm host not wired'));
        expect(setTarget).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(storage.patch).not.toHaveBeenCalled();
        expect(setCombatSummary).not.toHaveBeenCalled();
    });

    it.each([
        { desc: 'non-ally (hostile) target', allies: ['Alice', 'Bob'], target: 'Zombie', overlays: [] },
        { desc: 'self-target (exempt face)', allies: ['Alice', 'Bob'], target: 'Alice', overlays: [] },
        { desc: 'unedited ally list (default self-only) — legacy PvP arms straight through', allies: null, target: 'Bob', overlays: [] },
        { desc: 'overlay (AoE) target rides its spell flow', allies: ['Alice', 'Bob'], target: 'overlay-abc', overlays: [{ id: 'abc' }] },
    ])('exempt face — $desc: the confirm lane stays quiet, the arm lands', ({ allies, target, overlays }) => {
        seedAllies(allies);
        const { handlers, combatSummary, requestFriendlyFireConfirm } = makeHandlers({ overlays });

        handlers.handleTargetChange('Alice', target);

        expect(requestFriendlyFireConfirm).not.toHaveBeenCalled();
        expect(confirmSpy).not.toHaveBeenCalled();
        expect(setTarget).toHaveBeenCalledWith(combatSummary, 'Alice', target);
        // The generic arming audit row + scoped PATCH bytes for the plain arm
        // are pinned by createCreatureHandlers.target-ownership.test.js; the
        // friendlyFire-flagged row stays exclusive to the confirmed lane.
    });
});