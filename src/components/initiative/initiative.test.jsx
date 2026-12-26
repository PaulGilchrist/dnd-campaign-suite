// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Initiative CONTAINER lane: proves only what the real Initiative.jsx wiring can prove —
// (1) mount census: exact card set per combatSummary roster, ONE shared Subscriber (app SSE
// mandate), the + NPC auto-naming/10-HP contract tooltip, onNpcsChange push to the parent;
// (2) combat-summary-updated adoption seam (inline listener, owned here — FULL roster
// replacement incl. row eviction; the zero-new-combat-clears contrast law lives in
// initiative-init-rolled-handler.test.jsx);
// (3) Clear-button DOM→role=dialog confirm flow (2026-11-08 EK migration off
// window.confirm) on the real container.
// CUT (owners cited): toolbar kit classes/labels/aria/title + control presence →
// Initiative.toolbar-kit.test.jsx (exact toolbar list also pinned in Initiative.tv.test.jsx);
// modal copy/a11y/button-routing → ClearCombatConfirmModal.test.jsx; confirmClear factory
// internals (no-native-dialog, zero-writes-pending, clearCombat args, no carry-over count)
// → createCreatureHandlers.test.jsx "handleClear / confirmClear"; real clearCombat
// players-only re-seed (placeholder eviction / monster no-resurrect — a former mount test
// here only echoed the mocked service) → initiativeService.test.js "builds a fresh
// round-1 summary of sorted players"; handler internals #833-#847, inline
// concentration/death-save listeners #863,
// initiative-rolled seam #864, card render/dispatch/prompts #848-#853,
// EffectAdder #855-#861/#838-#839, HpBar #862, keydown/nav seams → navigationHandlers
// lanes. Boundary-mocked per REC #837 + zero-network guard #841:
// sessionService, autoRewardService, zoneDurationClock, spellOverlayService (mount fetch).
// 2026-12-13 audit pass: 3 → 3 — every lane verified delegation-owned by its
// siblings (adoption roster semantics ← initiative-init-rolled-handler.test.jsx
// #2199; end-to-end Clear faces ← ClearCombatConfirmModal.test.jsx; +NPC click
// wiring ← initiative-callbacks.test.jsx — the auto-naming tooltip contract stays
// here, toolbar-kit pins only kit classes). Trimmed the dead scrollIntoView stub
// (the sole call site, Initiative.jsx:1010, is gated on activeCreatureName, which
// every test here pins to null) and fixed the stale initiativeService.test.js
// cross-reference.
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Initiative from './Initiative.jsx';
import * as combatData from '../../services/encounters/combatData.js';
import { clearCombat } from '../../services/encounters/initiativeService.js';

const syncStateStore = new Map();

vi.mock('../../hooks/runtime/useSSEEqualityGuard.js', () => ({ default: (setter) => setter }));
vi.mock('../../services/ui/utils.js', () => ({ default: { getName: (name) => name } }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    deleteRuntimeKey: vi.fn(),
    getStore: vi.fn(() => syncStateStore),
    // L5-001: TurnEconomyStrip subscribes via useRuntimeValue; null ⇒ enforcement off.
    useRuntimeValue: vi.fn(() => null),
    // useLootHandlers subscribes to cross-tab loot-draft echoes via addStorageChangeListener.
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
    getRuntimeValue: vi.fn((_key, _prop, _campaign) => {
        if (_prop === 'currentHitPoints') return 10;
        if (_prop === 'hitPoints') return 10;
        if (_prop === 'activeConditions') return [];
        if (_prop === 'activeBuffs') return [];
        if (_prop === 'inspiringMovementNoOA') return false;
        return null;
    }),
    setRuntimeValue: vi.fn((_key, _prop, _value, _campaign) => {}),
    setRuntimeObject: vi.fn(),
    // CLA-100 clear seam: oncePerTurn.clearCombatLatches censuses each store's keys.
    getRuntimeKeysByPrefix: vi.fn(() => []),
}));
vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));
vi.mock('../../services/npcs/monsterUtils.js', () => ({ getMonsterImageUrl: vi.fn(() => Promise.resolve(null)), getMonsterData: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn(() => Promise.resolve({ npcs: [] })) }));
// REC #837 boundary mocks — handleClear reaches these for REAL otherwise (fetches in jsdom).
vi.mock('../../services/combat/sessionService.js', () => ({ setSessionPhase: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/items/autoRewardService.js', () => ({ autoAwardCombatRewards: vi.fn(() => Promise.resolve()) }));
vi.mock('../../services/rules/effects/zoneDurationClock.js', () => ({ sweepNewCombatClocks: vi.fn(() => Promise.resolve()) }));
// Zero-network guard #841: mount fetches spell overlays for real otherwise.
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
    addNpc: vi.fn((cs) => { cs.creatures.push({ name: 'NPC 1', type: 'npc', initiative: '', targetName: null, ac: 10, resistances: [], immunities: [], conditions: [], concentration: null, maxHp: 10, currentHp: 10, saveBonuses: {} }); return 1; }),
    removeNpc: vi.fn(),
    getNextCreatureName: vi.fn((cs, active) => { const idx = cs.creatures.findIndex((c) => c.name === active); if (idx < cs.creatures.length - 1) return { newActiveName: cs.creatures[idx + 1].name, roundIncrement: false }; return { newActiveName: cs.creatures[0].name, roundIncrement: true }; }),
    getPreviousCreatureName: vi.fn((cs, active) => { const idx = cs.creatures.findIndex((c) => c.name === active); if (idx > 0) return { newActiveName: cs.creatures[idx - 1].name, roundDecrement: false }; return { newActiveName: cs.creatures[cs.creatures.length - 1].name, roundDecrement: true }; }),
    isPreviousDisabled: vi.fn(() => false),
    setInitiative: vi.fn(),
    rollNpcInitiative: vi.fn(() => ({ roll: 15, bonus: 2, total: 17 })),
    renameNpc: vi.fn(() => Promise.resolve()),
    setTarget: vi.fn(),
    // Players-only rebuild: Clear re-bakes NOTHING (no placeholder count lane,
    // backlog 2026-11-18).
    clearCombat: vi.fn((characters) => ({ round: 1, creatures:
        characters.map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null })),
    })),
    mergeCombatSummaryWithCharacters: vi.fn((initialSummary, characters) => {
        const names = new Set((initialSummary?.creatures ?? []).map(c => c.name));
        const newCreatures = characters.filter(ch => !names.has(ch.name)).map((ch) => ({ name: ch.name, type: 'player', initiative: '', targetName: null, concentration: null }));
        return { round: initialSummary?.round ?? 1, creatures: [...(initialSummary?.creatures ?? []), ...newCreatures] };
    }),
}));
vi.mock('../encounter/MonsterCardModal.jsx', () => ({ default: () => <div data-testid="monster-card-modal" /> }));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));
vi.mock('../common/Popup.jsx', () => ({ default: ({ children, onClickOrKeyDown }) => (<div data-testid="popup-overlay" onClick={onClickOrKeyDown}><div data-testid="popup-modal">{children}</div></div>) }));
vi.mock('../char-sheet/DiceRollResult.jsx', () => ({ default: ({ name }) => <div data-testid="dice-roll-result">{name}</div> }));
vi.mock('./CreatureCard.jsx', () => ({ default: ({ creature }) => (<div data-testid={`creature-card-${creature.name}`} className={`creature-card ${creature.type}`}><span>{creature.name}</span></div>) }));
vi.mock('./EffectAdder.jsx', () => ({ default: ({ targetName }) => (<div data-testid="effect-adder"><span>{targetName}</span></div>) }));

describe('Initiative', () => {
    let props;

    beforeEach(() => {
        vi.clearAllMocks();
        syncStateStore.clear();
        window.confirm = vi.fn(() => true);
        // Determinism #827: every summary source re-pinned per test, no cross-test leak.
        vi.mocked(combatData.loadCombatSummary).mockResolvedValue({ round: 3, creatures: [
            { name: 'Alice', type: 'player', initiative: '18', targetName: null, concentration: null },
            { name: 'Bob', type: 'player', initiative: '12', targetName: null, concentration: null },
            { name: 'Goblin', type: 'npc', initiative: '8', targetName: null, concentration: null, maxHp: 7, currentHp: 7 },
        ] });
        vi.mocked(combatData.getCombatSummary).mockReturnValue(null);
        props = {
            characters: [
                { name: 'Alice', computedStats: { hitPoints: 20, currentHitPoints: 20, armorClass: 15 } },
                { name: 'Bob', computedStats: { hitPoints: 15, currentHitPoints: 15, armorClass: 14 } },
            ],
            campaignName: 'test-campaign',
            onNpcsChange: vi.fn(),
            isLocalhost: true,
            mapName: 'test-map',
        };
    });

    it('mounts the exact card census over ONE shared Subscriber and reports the NPC roster to the parent', async () => {
        await act(async () => { render(<Initiative {...props} />); });

        await waitFor(() => {
            expect(screen.getByText('Initiative (round 3)')).toBeInTheDocument();
        });
        // Card census #781: exact set by name — no deep card content (that's CreatureCard lanes #848-#853).
        const cardNames = screen.getAllByTestId(/^creature-card-/).map((el) => el.getAttribute('data-testid').replace('creature-card-', ''));
        expect([...cardNames].sort()).toEqual(['Alice', 'Bob', 'Goblin']);
        // App mandate: subscription flows through the single shared Subscriber component, never a second EventSource.
        expect(screen.getAllByTestId('subscriber')).toHaveLength(1);
        // The + NPC button's exact auto-naming/10-HP contract tooltip (kit classes,
        // labels and the rest of the control-row presence: Initiative.toolbar-kit.test.jsx).
        expect(screen.getByRole('button', { name: '+ NPC' })).toHaveAttribute(
            'title',
            'Adds a statless NPC named "NPC 1", "NPC 2", … at 10 HP (AC 10) — to bring in a published monster with its real stat block, use + Monster'
        );
        // Container push to parent: exactly the NPCs on the tracker, imageless until resolved.
        await waitFor(() => {
            expect(props.onNpcsChange).toHaveBeenCalledWith([{ name: 'Goblin', type: 'npc', imageUrl: null }]);
        });
    });

    it('adopts the combat-summary cache when combat-summary-updated fires', async () => {
        await act(async () => { render(<Initiative {...props} />); });
        await waitFor(() => { expect(screen.getByText('Initiative (round 3)')).toBeInTheDocument(); });

        vi.mocked(combatData.getCombatSummary).mockReturnValue({ round: 5, creatures: [
            { name: 'Alice', type: 'player', initiative: '18', targetName: null, concentration: null },
            { name: 'Ogre', type: 'npc', initiative: '6', targetName: null, concentration: null, maxHp: 20, currentHp: 20 },
        ] });
        await act(async () => { window.dispatchEvent(new Event('combat-summary-updated')); });

        await waitFor(() => { expect(screen.getByText('Initiative (round 5)')).toBeInTheDocument(); });
        // Adoption replaces the roster byte-adopted from the cache (no merge at this seam).
        const cardNames = screen.getAllByTestId(/^creature-card-/).map((el) => el.getAttribute('data-testid').replace('creature-card-', ''));
        expect([...cardNames].sort()).toEqual(['Alice', 'Ogre']);
    });

    it('Clear button opens the role=dialog confirm; clears only after modal confirm, resetting the tracker to round 1', async () => {
        await act(async () => { render(<Initiative {...props} />); });
        await waitFor(() => { expect(screen.getByText('Initiative (round 3)')).toBeInTheDocument(); });

        // Trigger face: the click only arms the shared DeleteConfirmModal prompt
        // — zero native dialogs, zero writes while pending (modal copy/a11y tier:
        // ClearCombatConfirmModal.test.jsx; confirmClear internals:
        // createCreatureHandlers.test.jsx "handleClear / confirmClear").
        fireEvent.click(screen.getByRole('button', { name: 'Clear Initiative Board' }));
        const dialog = screen.getByRole('dialog', { name: 'Clear Initiative Board' });
        expect(window.confirm).not.toHaveBeenCalled();
        expect(clearCombat).not.toHaveBeenCalled();
        expect(screen.getByText('Initiative (round 3)')).toBeInTheDocument();

        // Cancel face: prompt closes, board byte-intact on round 3.
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(clearCombat).not.toHaveBeenCalled();
        expect(screen.getByText('Initiative (round 3)')).toBeInTheDocument();

        // Confirmed face: DOM click → modal → factory confirmClear, and the UI
        // round-trips to round 1 with a players-only board (the real service's
        // placeholder-eviction re-seed is pinned in initiativeService.test.js).
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Clear Initiative Board' })); });
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Yes, Clear Board' })); });
        expect(clearCombat).toHaveBeenCalledWith(props.characters, expect.any(Function));
        await waitFor(() => { expect(screen.getByText('Initiative (round 1)')).toBeInTheDocument(); });
        const cardNames = screen.getAllByTestId(/^creature-card-/).map((el) => el.getAttribute('data-testid').replace('creature-card-', ''));
        expect([...cardNames].sort()).toEqual(['Alice', 'Bob']);
    });
});
