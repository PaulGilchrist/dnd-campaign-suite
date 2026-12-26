// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// LANE: Initiative.effectAdder-local — locks the 2026-11-19 owner demotion of
// the EffectAdder open-modal target from the shared campaign change-data store
// to per-client React state (local-vs-synced law, ephemeral-UI-flag category).
// The old lane (useEffectAdderTarget.js, delete-on-close evict doctrine) POSTed
// a fresh top-level open-flag key on EVERY open — retired entirely. Every
// lifecycle leg must touch the runtime store ZERO times with any
// effectAdder-shaped key: no setRuntimeValue, no setRuntimeObject, no
// deleteRuntimeKey, no useSyncedState hydration. The legs are pinned as two
// lifecycles — (1) mount→open→close through BOTH doors (Cancel, then
// reopen→Apply; the adjacent campaign targetEffects write must still land on
// Apply — exact te entry BYTES are owned by createEffectAdderHandlers.test.jsx
// and the end-to-end apply wiring by Initiative.effectAdder-second-turn.test.jsx,
// neither re-pinned here), (2) unmount-while-open→remount (no evict, no
// restore). Boundary mocks mirror the retired Initiative.effectAdder-evict.test.jsx
// (REC #837 + zero-network guard).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';
import Initiative from './Initiative.jsx';
import * as combatData from '../../services/encounters/combatData.js';
import * as runtime from '../../hooks/runtime/useRuntimeState.js';

const syncStateStore = new Map();
const CAMPAIGN = 'test-campaign';

// Oracle: any runtime-store call aiming an effectAdder-shaped key (the retired
// open-flag lane). Any hit is the bug re-living.
const isAdderKey = (key) => typeof key === 'string' && key.toLowerCase().includes('effectadder');
const adderStoreWrites = () => [
    ...vi.mocked(runtime.setRuntimeValue).mock.calls,
    ...vi.mocked(runtime.setRuntimeObject).mock.calls,
].filter(([, key]) => isAdderKey(key));
const adderEvicts = () => vi.mocked(runtime.deleteRuntimeKey).mock.calls.filter(([, key]) => isAdderKey(key));
const adderHydrations = () => vi.mocked(runtime.useSyncedState).mock.calls.filter(([, prop]) => isAdderKey(prop));

vi.mock('../../hooks/runtime/useSSEEqualityGuard.js', () => ({ default: (setter) => setter }));
vi.mock('../../services/ui/utils.js', () => ({ default: { getName: (name) => name } }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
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
            entry.setter = vi.fn((newValue) => { entry.value = newValue; });
        }
        return [entry.value, entry.setter];
    }),
    listeners: new Map(),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    setRuntimeObject: vi.fn(),
}));
vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));
vi.mock('../../services/npcs/monsterUtils.js', () => ({ getMonsterImageUrl: vi.fn(() => Promise.resolve(null)), getMonsterData: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
    getAbilityLabel: (ability) => ability?.toUpperCase() || '',
    CONDITIONS: [{ key: 'blinded', label: 'Blinded' }],
}));
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn(() => Promise.resolve({ npcs: [] })) }));
vi.mock('../../services/npcs/npcStatBlockUtils.js', () => ({ npcToMonsterFormat: vi.fn(() => null), npcHasStatBlock: vi.fn(() => true) }));
vi.mock('../../services/rules/effects/expirations.js', () => ({ expireStaleEffects: vi.fn(), applyTurnStartEffects: vi.fn(), applyTurnEndConditionRemoval: vi.fn(() => Promise.resolve()), clearExpirationEffects: vi.fn() }));
vi.mock('../../services/combat/sessionService.js', () => ({ setSessionPhase: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/items/autoRewardService.js', () => ({ autoAwardCombatRewards: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/rules/effects/zoneDurationClock.js', () => ({ sweepNewCombatClocks: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/maps/spellOverlayService.js', () => ({
    fetchSpellOverlays: vi.fn(() => Promise.resolve([])),
    overlayTargetId: vi.fn(() => null),
}));
vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCombatSummary: vi.fn(() => null),
    getActiveCreatureName: vi.fn(() => null),
    setCombatSummaryCache: vi.fn(),
    setCombatSummaryCacheIfCurrent: vi.fn(() => true),
}));
vi.mock('../../services/encounters/initiativeService.js', () => ({
    setupCreatures: vi.fn((characters) => characters.map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }))),
    addNpc: vi.fn(), removeNpc: vi.fn(),
    getNextCreatureName: vi.fn(), getPreviousCreatureName: vi.fn(),
    isPreviousDisabled: vi.fn(() => false),
    setInitiative: vi.fn(), rollNpcInitiative: vi.fn(), renameNpc: vi.fn(() => Promise.resolve()), setTarget: vi.fn(),
    clearCombat: vi.fn(),
    mergeCombatSummaryWithCharacters: vi.fn((initialSummary, characters) => {
        const names = new Set((initialSummary?.creatures ?? []).map(c => c.name));
        const newCreatures = characters.filter(ch => !names.has(ch.name)).map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }));
        return { round: initialSummary?.round ?? 1, creatures: [...(initialSummary?.creatures ?? []), ...newCreatures] };
    }),
}));
vi.mock('../../services/combat/conditions/conditionSaveService.js', () => ({
    rollConditionSave: vi.fn(), removeCondition: vi.fn(), addCondition: vi.fn(), buildConditionPopup: vi.fn(),
}));
vi.mock('../../services/combat/concentration/concentrationService.js', () => ({
    rollConcentrationSave: vi.fn(), breakConcentration: vi.fn(), addConcentration: vi.fn(), buildConcentrationPopup: vi.fn(), cleanupConcentrationEffects: vi.fn(),
}));
vi.mock('../../services/combat/conditions/targetEffectDefinitions.js', () => ({
    getEffectDefinition: vi.fn(() => null),
}));
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logInitiativeRoll: vi.fn(), logConditionEvent: vi.fn(), logConcentrationSave: vi.fn(),
    logConditionSave: vi.fn(), logHpChange: vi.fn(), logNpcThreshold: vi.fn(),
}));
vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
    clearUnbreakableMajesty: vi.fn(),
    clearPerRoundMajestyTrackers: vi.fn(),
}));
vi.mock('../../services/combat/conditions/effectDescriptions.js', () => ({
    CONDITION_DESCRIPTIONS: {}, HP_STATUS_DESCRIPTIONS: { DEAD: 'dead', BLOODIED: 'bloodied', OK: 'ok' },
}));
vi.mock('../../services/combat/thiefsReflexesService.js', () => ({ isSecondTurnEntry: vi.fn(() => false) }));
vi.mock('../encounter/MonsterCardModal.jsx', () => ({ default: () => <div data-testid="monster-card-modal" /> }));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));
vi.mock('../common/Popup.jsx', () => ({ default: ({ children, onClickOrKeyDown }) => (<div data-testid="popup-overlay" onClick={onClickOrKeyDown}><div data-testid="popup-modal">{children}</div></div>) }));
vi.mock('../char-sheet/DiceRollResult.jsx', () => ({ default: ({ name }) => <div data-testid="dice-roll-result">{name}</div> }));
// Card stand-in exposes the container's open seam (the real CreatureCard's Add
// button calls onOpenEffectAdder(creature, tab)).
vi.mock('./CreatureCard.jsx', () => ({
    default: ({ creature, onOpenEffectAdder }) => (
        <div data-testid={`creature-card-${creature.name}`}>
            <button data-testid={`open-adder-${creature.name}`} onClick={() => onOpenEffectAdder(creature, 'effects')}>Add</button>
        </div>
    ),
}));
// EffectAdder stand-in exposes BOTH close legs the container owns: Cancel
// (onCancel — the same callback Escape wires) and a successful Apply
// (onApply → handleApplyEffect closing via setEffectAdderTarget(null)).
vi.mock('./EffectAdder.jsx', () => ({
    default: ({ targetName, onCancel, onApply }) => (
        <div data-testid="effect-adder">
            <span>{targetName}</span>
            <button data-testid="ea-cancel" onClick={onCancel}>Cancel</button>
            <button data-testid="ea-apply" onClick={() => onApply('effects', { target: targetName, effectKey: 'marked' })}>Apply</button>
        </div>
    ),
}));

const ROSTER = { round: 1, creatures: [
    { name: 'Alice', type: 'player', initiative: '18', targetName: null, concentration: null },
] };

const expectZeroAdderTraffic = () => {
    expect(adderStoreWrites()).toHaveLength(0);
    expect(adderEvicts()).toHaveLength(0);
    expect(adderHydrations()).toHaveLength(0);
};

describe('Initiative effectAdderTarget local state (2026-11-19 store demotion)', () => {
    let props;

    beforeEach(() => {
        vi.clearAllMocks();
        syncStateStore.clear();
        localStorage.clear();
        vi.mocked(combatData.loadCombatSummary).mockResolvedValue(cloneDeep(ROSTER));
        vi.mocked(combatData.getCombatSummary).mockReturnValue(null);
        props = {
            characters: [{ name: 'Alice', computedStats: { hitPoints: 20, currentHitPoints: 20, armorClass: 15 } }],
            campaignName: CAMPAIGN,
            onNpcsChange: vi.fn(),
            isLocalhost: true,
            mapName: 'test-map',
        };
    });

    const mount = async () => {
        let view;
        await act(async () => { view = render(<Initiative {...props} />); });
        await waitFor(() => { expect(screen.getByText('Initiative (round 1)')).toBeInTheDocument(); });
        return view;
    };

    const openAdder = async () => {
        await act(async () => { fireEvent.click(screen.getByTestId('open-adder-Alice')); });
        expect(screen.getByTestId('effect-adder')).toBeInTheDocument();
    };

    it('open→close stays fully local through BOTH doors — Cancel and Apply — while Apply still lands the te bucket', async () => {
        await mount();
        // Mount hydrates the open flag from NOTHING (no synced-key read).
        expectZeroAdderTraffic();
        // Open sets a LOCAL flag with the creature — zero runtime-store writes.
        await openAdder();
        expect(screen.getByTestId('effect-adder').textContent).toContain('Alice');
        expectZeroAdderTraffic();
        // Cancel just unmounts the local flag (the old lane DELETEd a key).
        await act(async () => { fireEvent.click(screen.getByTestId('ea-cancel')); });
        expect(screen.queryByTestId('effect-adder')).toBeNull();
        expectZeroAdderTraffic();
        // Re-open and drive the Apply door: the real handleApplyEffect must close
        // the modal and land the adjacent Effects-tab write on the campaign
        // bucket (the handler factory itself is unit-tested in
        // createEffectAdderHandlers.test.jsx — here only the wiring is proven).
        await openAdder();
        await act(async () => { fireEvent.click(screen.getByTestId('ea-apply')); });
        expect(screen.queryByTestId('effect-adder')).toBeNull();
        const teWrites = vi.mocked(runtime.setRuntimeValue).mock.calls.filter(([, key]) => key === 'targetEffects');
        expect(teWrites).toHaveLength(1);
        expect(teWrites[0][0]).toBe('campaign');
        // …while NEITHER close door wrote any effectAdder-shaped key — the open
        // flag AND both closes are per-client local state.
        expectZeroAdderTraffic();
    });

    it('unmount-while-open evicts nothing; remount does NOT restore the open adder', async () => {
        const view = await mount();
        await openAdder();
        // Old delete-on-close evict doctrine is retired: unmounting mid-open
        // must fire no eviction/write traffic.
        act(() => { view.unmount(); });
        expectZeroAdderTraffic();
        // Fresh mount cannot resurrect the modal from the synced store — the
        // flag was per-client local state.
        await mount();
        expect(screen.queryByTestId('effect-adder')).toBeNull();
        expectZeroAdderTraffic();
    });
});
