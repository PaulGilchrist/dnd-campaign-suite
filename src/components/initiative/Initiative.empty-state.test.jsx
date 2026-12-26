// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Initiative zero-subject empty state (boardHasSubjects false branch: no
// combatSummary, or an empty-skeleton board): the guidance panel that replaced
// the former bare void. Covered here: guidance copy + absent board chrome, the
// subjects-present negative face, and both doors firing their App.jsx callback
// props — Encounter Builder deep-link (GM-only isLocalhost gate) and Add
// Character (every device, owner ruling 2026-12-07).
//
// Button queries are scoped to .ct-empty-state ON PURPOSE: on a GM tab the
// InitiativeEmptyBranch also renders a GMCopilot card whose action button is
// labelled "Open Encounter Builder" — a container-wide find() hits the
// copilot's button (it renders first, and it calls onOpenEncounters too), so
// the empty state's own deep-link could be deleted and the test would still
// pass. The copilot face is owned by GMCopilot.test.jsx; the SEED-path mount
// WRITE lane by Initiative.zero-creature-mount.test.jsx.
// Mock block mirrors Initiative.zero-creature-mount.test.jsx (write-capture style).
import { render, waitFor, act, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Initiative from './Initiative.jsx';
import { loadCombatSummary } from '../../services/encounters/combatData.js';

vi.mock('../../hooks/runtime/useSSEEqualityGuard.js', () => ({ default: (setter) => setter }));
vi.mock('../../services/ui/utils.js', () => ({ default: { getName: (name) => name } }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => {
    const syncStateStore = new Map();
    return {
        deleteRuntimeKey: vi.fn(),
        getStore: vi.fn(() => syncStateStore),
        useRuntimeValue: vi.fn(() => null),
        addStorageChangeListener: vi.fn(() => () => {}),
        useSyncedState: vi.fn((key, prop, defaultValue) => {
            const storeKey = `${key}-${prop}`;
            if (!syncStateStore.has(storeKey)) {
                syncStateStore.set(storeKey, { value: defaultValue, setter: null });
            }
            const entry = syncStateStore.get(storeKey);
            if (!entry.setter) {
                entry.setter = vi.fn((newValue) => {
                    entry.value = newValue;
                });
            }
            return [entry.value, entry.setter];
        }),
        listeners: new Map(),
        getRuntimeValue: vi.fn(() => null),
        setRuntimeValue: vi.fn(),
        setRuntimeObject: vi.fn(),
    };
});
vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));
vi.mock('../../services/combat/conditions/savePromptService.js', () => ({ clearDeathSavePrompt: vi.fn() }));
vi.mock('../../services/npcs/monsterUtils.js', () => ({ getMonsterImageUrl: vi.fn(() => Promise.resolve(null)), getMonsterData: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
    getAbilityLabel: (ability) => ability?.toUpperCase() || '',
    CONDITIONS: [],
}));
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn(() => Promise.resolve({ npcs: [] })) }));
vi.mock('../../services/encounters/npcStatBlockUtils.js', () => ({ npcToMonsterFormat: vi.fn(() => null), npcHasStatBlock: vi.fn(() => true) }));
vi.mock('../../services/rules/effects/expirations.js', () => ({ expireStaleEffects: vi.fn(), applyTurnStartEffects: vi.fn(), applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/encounters/combatData.js', () => {
    return {
        loadCombatSummary: vi.fn(() => Promise.resolve(null)),
        getCombatSummary: vi.fn(() => null),
        getActiveCreatureName: vi.fn(() => null),
        setCombatSummaryCache: vi.fn(),
        setCombatSummaryCacheIfCurrent: vi.fn(() => true),
    };
});
vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({ clearPerRoundMajestyTrackers: vi.fn() }));
vi.mock('../../services/encounters/initiativeService.js', () => ({
    setupCreatures: vi.fn((characters) => characters.map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }))),
    addNpc: vi.fn(),
    removeNpc: vi.fn(),
    getNextCreatureName: vi.fn(),
    getPreviousCreatureName: vi.fn(),
    isPreviousDisabled: vi.fn(() => false),
    setInitiative: vi.fn(),
    rollNpcInitiative: vi.fn(() => ({ roll: 15, bonus: 2, total: 17 })),
    renameNpc: vi.fn(() => Promise.resolve()),
    setTarget: vi.fn(),
    clearCombat: vi.fn(() => ({ round: 1, creatures: [] })),
    mergeCombatSummaryWithCharacters: vi.fn((initialSummary) => initialSummary),
}));
vi.mock('../../services/combat/conditions/conditionSaveService.js', () => ({
    rollConditionSave: vi.fn(async () => ({ roll: 15, success: true, bonus: 2, bonusDetail: '' })),
    removeCondition: vi.fn(), addCondition: vi.fn(),
    buildConditionPopup: vi.fn(() => null),
}));
vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
    rollConcentrationSave: vi.fn(async () => ({ roll: 15, success: true, bonus: 2, bonusDetail: '' })),
    breakConcentration: vi.fn(), addConcentration: vi.fn(),
    buildConcentrationPopup: vi.fn(() => null),
    cleanupConcentrationEffects: vi.fn(),
}));
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logInitiativeRoll: vi.fn(), logConditionEvent: vi.fn(), logConcentrationSave: vi.fn(),
    logConditionSave: vi.fn(), logHpChange: vi.fn(), logNpcThreshold: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({
    getLog: vi.fn(async () => []),
    addEntry: vi.fn(async () => ({})),
}));
// Zero-network guard: mount fetches spell overlays for real otherwise.
vi.mock('../../services/maps/spellOverlayService.js', () => ({
    fetchSpellOverlays: vi.fn(() => Promise.resolve([])),
    overlayTargetId: vi.fn(() => null),
}));
vi.mock('../encounter/MonsterCardModal.jsx', () => ({ default: () => <div data-testid="monster-card-modal" /> }));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));
vi.mock('../common/Popup.jsx', () => ({ default: () => <div data-testid="popup-overlay" /> }));
vi.mock('../char-sheet/DiceRollResult.jsx', () => ({ default: () => <div data-testid="dice-roll-result" /> }));
vi.mock('./CreatureCard.jsx', () => ({ default: ({ creature }) => <div data-testid={`creature-card-${creature.name}`} /> }));
vi.mock('./EffectAdder.jsx', () => ({ default: () => <div data-testid="effect-adder" /> }));

const mountProps = (overrides = {}) => ({
    characters: [],
    campaignName: 'test-campaign',
    onNpcsChange: vi.fn(),
    mapName: null,
    isLocalhost: true,
    onOpenEncounters: vi.fn(),
    ...overrides,
});

const mount = async (props) => {
    let view;
    await act(async () => {
        view = render(<Initiative {...props} />);
    });
    await waitFor(() => {
        expect(loadCombatSummary).toHaveBeenCalledWith('test-campaign');
    });
    return view;
};

describe('Initiative zero-subject empty state', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Element.prototype.scrollIntoView = vi.fn();
        vi.mocked(loadCombatSummary).mockResolvedValue(null);
    });

    const emptyState = (container) => container.querySelector('.ct-empty-state');
    // Scoped to the empty state — see header note on the GMCopilot action
    // button label collision.
    const emptyButton = (container, label) => [...(emptyState(container)?.querySelectorAll('button') ?? [])]
        .find((b) => label.test(b.textContent));

    it('renders guidance copy with no board chrome when the board has no subjects', async () => {
        const { container } = await mount(mountProps());

        const empty = emptyState(container);
        expect(empty).not.toBeNull();
        expect(empty.textContent).toMatch(/add characters/i);
        expect(empty.textContent).toMatch(/Encounter Builder/i);
        // No board chrome on the void face.
        expect(container.querySelector('.combat-header')).toBeNull();
    });

    it('renders the normal board face when subjects exist — no empty state, no Add Character door', async () => {
        const { container } = await mount(mountProps({
            characters: [{ name: 'Alice' }, { name: 'Zed' }],
        }));

        expect(emptyState(container)).toBeNull();
        // Zero-regression lock: the normal face keeps its header + cards.
        expect(container.querySelector('.combat-header')).not.toBeNull();
        expect(container.querySelectorAll('[data-testid^="creature-card-"]').length).toBe(2);
        // The Add door lives inside the empty state — a populated board never shows it.
        expect([...container.querySelectorAll('button')]
            .some((b) => /Add Character/i.test(b.textContent))).toBe(false);
    });

    it('GM tab: the empty state offers both doors and each fires its callback', async () => {
        const onOpenEncounters = vi.fn();
        const onAddCharacter = vi.fn();
        const { container } = await mount(mountProps({ isLocalhost: true, onOpenEncounters, onAddCharacter }));

        const eb = emptyButton(container, /Encounter Builder/i);
        const add = emptyButton(container, /Add Character/i);
        expect(eb).toBeDefined();
        expect(add).toBeDefined();

        await act(async () => { fireEvent.click(eb); });
        expect(onOpenEncounters).toHaveBeenCalledTimes(1);

        await act(async () => { fireEvent.click(add); });
        expect(onAddCharacter).toHaveBeenCalledTimes(1);
    });

    it('player tab: guidance copy and a working Add Character door, but no Encounter Builder deep-link', async () => {
        const onAddCharacter = vi.fn();
        const { container } = await mount(mountProps({ isLocalhost: false, onAddCharacter }));

        const empty = emptyState(container);
        expect(empty).not.toBeNull();
        expect(empty.textContent).toMatch(/Encounter Builder/i);

        const add = emptyButton(container, /Add Character/i);
        expect(add).toBeDefined();
        await act(async () => { fireEvent.click(add); });
        expect(onAddCharacter).toHaveBeenCalledTimes(1);

        // The Encounters view is not in the visitor sidebar, so its deep-link
        // (and the POST /maps lane behind it) stays a localhost door.
        expect(emptyButton(container, /Encounter Builder/i)).toBeUndefined();
    });
});
