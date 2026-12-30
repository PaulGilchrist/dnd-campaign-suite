// Lane: Initiative CONTAINER unarmed-join confirm wiring (improve 2026-12-30
// cycle-4 backlog): the "+ NPC" picker's attack-less 'needs-weapon' refusal
// arms the shared NpcUnarmedConfirmModal, and the container's `Cancel` toast
// must name BOTH ways forward — the Stats-tab weapon remedy AND re-opening the
// picker to choose `Add anyway` for an Unarmed Strike (the old copy named only
// the weapon and ignored the path the user just declined) — as ONE concise
// toast with ZERO writes. `Add anyway` re-runs the join lane with the
// host-confirmed flag and toasts the Unarmed Strike join (unchanged leg,
// pinned here end-to-end through the container).
// OWNED here: the container's cancel/confirm wiring + the toast copy.
// Verbatim modal copy / buttons: NpcUnarmedConfirmModal.test.jsx; the handler
// branches (bridge arming, fail-closed no-bridge fallback, confirm flag bytes):
// createCreatureHandlers.test.jsx; the picker face (rows, CTA, fetch-on-open):
// QuickNpcSpawn.test.jsx. Boundary mocks mirror Initiative.friendly-fire.test.jsx
// (the proven localhost container mount) plus the +NPC join-lane mocks of
// initiative.localhost-gate.test.jsx (npcCombatService + the npcStatBlockUtils
// spread — resolveNPCHitPoints rides the picker rows).
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Initiative from './Initiative.jsx';
import * as combatData from '../../services/encounters/combatData.js';
import { addNPCToInitiative } from '../../services/npcs/npcCombatService.js';
import { loadNPCs } from '../../services/npcs/npcsService.js';
import { addEntry } from '../../services/ui/logService.js';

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
                entry.setter = vi.fn((newValue) => { entry.value = newValue; });
            }
            return [entry.value, entry.setter];
        }),
        listeners: new Map(),
        getRuntimeValue: vi.fn((_key, prop) => {
            if (prop === 'currentHitPoints') return 10;
            if (prop === 'hitPoints') return 10;
            if (prop === 'activeConditions') return [];
            if (prop === 'activeBuffs') return [];
            return null;
        }),
        setRuntimeValue: vi.fn(),
        setRuntimeObject: vi.fn(),
        getRuntimeKeysByPrefix: vi.fn(() => []),
    };
});
vi.mock('../../services/ui/storage.js', () => ({
    default: { get: vi.fn(), set: vi.fn(), patch: vi.fn(), getProperty: vi.fn(), setProperty: vi.fn() },
}));
vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    clearDeathSavePrompt: vi.fn(), sendDeathSavePrompt: vi.fn(),
}));
vi.mock('../../services/npcs/monsterUtils.js', () => ({ getMonsterImageUrl: vi.fn(() => Promise.resolve(null)), getMonsterData: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
    getAbilityLabel: (ability) => ability?.toUpperCase() || '',
    CONDITIONS: [{ key: 'blinded', label: 'Blinded' }],
}));
// The roster the picker fetches on OPEN — one attack-less combat-ready NPC
// (numeric AC + dice-formatted HP) so the 'needs-weapon' lane is the only face.
vi.mock('../../services/npcs/npcsService.js', () => ({ loadNPCs: vi.fn() }));
// The picker's join lane — mocked at the service boundary; its bytes are owned
// by npcCombatService.test.js. The container tests pin only the REPORTING
// contract (which status arms the modal, which flags re-run the lane, the
// toasts) and the zero-write Cancel face.
vi.mock('../../services/npcs/npcCombatService.js', () => ({ addNPCToInitiative: vi.fn() }));
// Spread the REAL pure helpers (resolveNPCHitPoints rides the QuickNpcSpawn
// picker rows) and keep the two lane overrides this rig's consumers assert.
vi.mock('../../services/encounters/npcStatBlockUtils.js', async (importOriginal) => ({
    ...(await importOriginal()),
    npcToMonsterFormat: vi.fn(() => null),
    npcHasStatBlock: vi.fn(() => true),
}));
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
    removeNpc: vi.fn(),
    getNextCreatureName: vi.fn(),
    getPreviousCreatureName: vi.fn(),
    isPreviousDisabled: vi.fn(() => false),
    setInitiative: vi.fn(),
    rollNpcInitiative: vi.fn(),
    renameNpc: vi.fn(() => Promise.resolve()),
    setTarget: vi.fn(),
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
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logInitiativeRoll: vi.fn(), logConditionEvent: vi.fn(), logConcentrationSave: vi.fn(),
    logConditionSave: vi.fn(), logHpChange: vi.fn(), logNpcThreshold: vi.fn(),
}));
vi.mock('../../services/ui/logService.js', () => ({ getLog: vi.fn(async () => []), addEntry: vi.fn(async () => ({})) }));
vi.mock('../../services/combat/conditions/targetEffectDefinitions.js', () => ({
    getEffectDefinition: vi.fn(() => null),
}));
vi.mock('../../services/automation/common/buffToggle.js', () => ({ isBuffActive: vi.fn(() => false) }));
vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
    clearUnbreakableMajesty: vi.fn(),
    clearPerRoundMajestyTrackers: vi.fn(),
}));
vi.mock('../../services/automation/handlers/class-druid/wildShapeCreatureBuilder.js', () => ({ cleanupWildShape: vi.fn() }));
vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({ revertPolymorph: vi.fn() }));
vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({ revertAnimalShapes: vi.fn() }));
vi.mock('../../services/automation/handlers/spells/shapechangeService.js', () => ({ revertShapechange: vi.fn() }));
vi.mock('../../services/combat/conditions/effectDescriptions.js', () => ({
    CONDITION_DESCRIPTIONS: {}, HP_STATUS_DESCRIPTIONS: { DEAD: 'dead', BLOODIED: 'bloodied', OK: 'ok' },
}));
vi.mock('../../services/combat/thiefsReflexesService.js', () => ({
    isSecondTurnEntry: vi.fn(() => false),
    maybeGrantThiefsReflexesSecondTurn: vi.fn(),
}));
vi.mock('../../services/combat/summons/summonedCreatureService.js', () => ({ vanishSummonAtZeroHp: vi.fn() }));
vi.mock('../../services/rules/features/hypnoticPatternService.js', () => ({ breakHypnoticPattern: vi.fn() }));
vi.mock('../encounter/MonsterCardModal.jsx', () => ({ default: () => <div data-testid="monster-card-modal" /> }));
vi.mock('../common/Subscriber.jsx', () => ({ default: () => <div data-testid="subscriber" /> }));
vi.mock('../common/Popup.jsx', () => ({ default: ({ children }) => <div data-testid="popup-overlay">{children}</div> }));
vi.mock('../char-sheet/DiceRollResult.jsx', () => ({ default: ({ name }) => <div data-testid="dice-roll-result">{name}</div> }));
vi.mock('./CreatureCard.jsx', () => ({ default: ({ creature }) => (
    <div data-testid={`creature-card-${creature.name}`} className={`creature-card ${creature.type}`}>
        <span>{creature.name}</span>
    </div>
) }));
vi.mock('./EffectAdder.jsx', () => ({ default: () => <div data-testid="effect-adder" /> }));
vi.mock('./AllyEditorModal.jsx', () => ({ default: () => null }));
vi.mock('../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn((name) => [name]),
    setAllyList: vi.fn(),
    hasExplicitAllyList: vi.fn(() => false),
}));

// The attack-less probe: combat-ready (numeric AC + dice-formatted HP — the
// picker row resolves the leading total) but with ZERO weapons/attacks, so the
// service's only honest status is 'needs-weapon'.
const PROBE_NPC = { name: 'QA Unarmed Probe', armorClass: 15, hitPoints: '9 (2d8)' };
// The acceptance copy (improve 2026-12-30 cycle-4 backlog): ONE toast naming
// BOTH remedies — the Stats-tab weapon AND the declined `Add anyway` path.
const CANCEL_TOAST = 'QA Unarmed Probe was not added — give them at least one weapon in the Stats tab, or re-open the picker and choose "Add anyway" to fight with an Unarmed Strike.';

describe('Initiative +NPC unarmed confirm (container wiring)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Element.prototype.scrollIntoView = vi.fn();
        loadNPCs.mockResolvedValue({ npcs: [PROBE_NPC] });
        vi.mocked(combatData.loadCombatSummary).mockResolvedValue({ round: 1, creatures: [
            { name: 'Alice', type: 'player', initiative: '18', targetName: null },
            { name: 'Bob', type: 'player', initiative: '12', targetName: null },
        ] });
    });

    const mountTracker = async () => {
        await act(async () => {
            render(<Initiative
                characters={[
                    { name: 'Alice', computedStats: { hitPoints: 20, currentHitPoints: 20, armorClass: 15 } },
                    { name: 'Bob', computedStats: { hitPoints: 15, currentHitPoints: 15, armorClass: 14 } },
                ]}
                campaignName="test-campaign"
                onNpcsChange={vi.fn()}
                isLocalhost
                mapName="test-map"
            />);
        });
        await waitFor(() => { expect(screen.getByText('Initiative (round 1)')).toBeInTheDocument(); });
    };

    // "+ NPC" → select the probe row → press the Add CTA. The picker closes
    // synchronously with the press; the 'needs-weapon' refusal arms the modal.
    const pressAddOnProbe = async () => {
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: '+ NPC', exact: true })); });
        const row = await waitFor(() => screen.getByRole('button', { name: `Select ${PROBE_NPC.name}`, exact: true }));
        fireEvent.click(row);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: `Add ${PROBE_NPC.name}`, exact: true })); });
    };

    it('Cancel closes inert and toasts BOTH ways forward — zero writes, zero log rows, no board reload', async () => {
        addNPCToInitiative.mockResolvedValue('needs-weapon');
        await mountTracker();
        await pressAddOnProbe();

        const dialog = await waitFor(() => screen.getByRole('dialog', { name: 'No Weapons or Attacks' }));
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        // The acceptance copy verbatim: ONE toast naming the weapon remedy AND
        // the re-open + `Add anyway` path the user just declined.
        expect(screen.getByText(CANCEL_TOAST)).toBeInTheDocument();
        // Zero-write face: the refusal status is the ONLY service call (its
        // own bytes are owned by npcCombatService.test.js); no log rows, and
        // no board reload beyond the mount's single load.
        expect(addNPCToInitiative).toHaveBeenCalledTimes(1);
        expect(addEntry).not.toHaveBeenCalled();
        expect(combatData.loadCombatSummary).toHaveBeenCalledTimes(1);
    });

    it('`Add anyway` re-runs the join lane with the host-confirmed flag and toasts the Unarmed Strike join', async () => {
        addNPCToInitiative
            .mockResolvedValueOnce('needs-weapon')
            .mockResolvedValueOnce('added');
        await mountTracker();
        await pressAddOnProbe();

        const dialog = await waitFor(() => screen.getByRole('dialog', { name: 'No Weapons or Attacks' }));
        fireEvent.click(within(dialog).getByRole('button', { name: 'Add anyway' }));

        await waitFor(() => {
            expect(screen.getByText('QA Unarmed Probe joined initiative with an Unarmed Strike')).toBeInTheDocument();
        });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        // The confirm leg re-runs the SAME service lane with the flag (the
        // host-confirmed bytes pinned here; the handler branch in
        // createCreatureHandlers.test.jsx).
        expect(addNPCToInitiative).toHaveBeenCalledTimes(2);
        expect(addNPCToInitiative).toHaveBeenLastCalledWith('test-campaign', PROBE_NPC, undefined, { addUnarmed: true });
    });
});
