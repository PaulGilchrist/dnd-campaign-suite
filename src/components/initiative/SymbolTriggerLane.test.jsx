// bug-symbol-trigger-modal-vanishes-player-saves-unresolvable (leg A) — the
// HOST-LEVEL echo-storm survival pin. The initiative board re-keys every
// CreatureCard on each per-character SSE echo (Initiative.jsx
// `key={`${creature.name}-${runtimeStateTick}`}`), and the trigger's own
// confirm round-trip writes the caster bucket (phase flip + latch + prompt
// arrival key), so the echo storm remounts the card MID-CONFIRM. The old
// design parked the trigger modal INSIDE the card (SymbolGlyphBadges
// triggerRecord state) — the remount destroyed it, the resolving stage never
// mounted, and the player's save was orphaned. The fix hosts the modal in
// SymbolTriggerLane, rendered ONCE per board OUTSIDE the keyed card list.
//
// This test mounts the real CreatureCard (carrying SymbolGlyphBadges) beside
// the real host, clicks the badge (the real event raise), confirms a trigger
// into the resolving stage, then simulates the echo storm by RE-KEYING the
// card (the exact remount the re-key produces) with the phase-flipped bucket —
// and proves the resolving stage SURVIVES and still drains the answered save.
// On the pre-fix shape this test fails at the survival assertion (the modal
// died with the old card instance).
//
// Mock division: the picker's internals are owned by CreatureSelectionModal's
// suite (stubbed here), the modal's fleet lanes by SymbolTriggerModal.test.jsx
// (savePrompt stubbed), the service internals by symbolHandler.test.js
// (triggerSymbolGlyph / resolveSymbolTargetSave stubbed). Owned HERE: the host
// wiring (badge event → modal) + the echo-storm survival contract.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

vi.mock('../common/AvatarImage.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`avatar-${name}`}>{name?.charAt(0).toUpperCase() || '?'}</div>),
}));

vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: vi.fn(({ value }) => <div data-testid="monster-autocomplete"><input data-testid="monster-name-input" value={value} readOnly /></div>),
}));

vi.mock('./NpcAvatar.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`npc-avatar-${name}`}>{name}</div>),
}));

vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature }) => <div data-testid={`creature-hp-${creature.name}`}>{creature.currentHp ?? 0}/{creature.maxHp ?? 1}</div>),
}));

vi.mock('./ConditionEffectBadges.jsx', () => ({
    default: vi.fn(({ creatureName }) => <div data-testid={`condition-effects-${creatureName}`} />),
}));

// The trigger modal's picker + fleet lanes are stubbed (owned by their own
// suites) — the confirm button rides the SAME onConfirm transport the real
// picker uses (the refusal-string contract).
const pickerHarness = vi.hoisted(() => ({ confirmResult: undefined }));
vi.mock('../char-sheet/modals/shared/CreatureSelectionModal.jsx', () => ({
    default: ({ title, onConfirm, onSkip }) => (
        <div data-testid="picker-stub">
            <span data-testid="picker-title">{title}</span>
            <button data-testid="picker-confirm" onClick={() => { pickerHarness.confirmResult = onConfirm(['FeyRanger']); }}>confirm</button>
            <button data-testid="picker-skip" onClick={onSkip}>skip</button>
        </div>
    ),
}));

vi.mock('../common/Subscriber.jsx', () => ({
    default: () => <div data-testid="subscriber-stub" />,
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    logSaveDismissed: vi.fn(async () => {}),
    parseRetiredSavePromptEcho: vi.fn(() => null),
    findPendingSavePromptByKeySuffix: vi.fn(() => null),
    logSaveRefusedExternally: vi.fn(async () => {}),
    registerLiveSaveListener: vi.fn(),
    unregisterLiveSaveListener: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/symbolHandler.js', async (importActual) => {
    const actual = await importActual();
    return {
        ...actual,
        triggerSymbolGlyph: vi.fn(),
        resolveSymbolTargetSave: vi.fn(),
    };
});

// The runtime store: only the caster's activeBuffs is live (the badge lane);
// everything else reads null (the badge suite's proven shape). `currentBuffs`
// is the mutable bucket the echo-storm leg flips to the active phase.
let currentBuffs = [];
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    useRuntimeValue: vi.fn((name, key) => {
        if (name === 'DivinationWizard' && key === 'activeBuffs') return currentBuffs;
        return null;
    }),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    listeners: new Map(),
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    isBuffActive: vi.fn(() => false),
}));

vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(() => false),
    getResilientSphereSource: vi.fn(() => null),
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
    clearUnbreakableMajesty: vi.fn(),
}));

import CreatureCard from './CreatureCard.jsx';
import SymbolTriggerLane from './SymbolTriggerLane.jsx';
import { triggerSymbolGlyph, resolveSymbolTargetSave } from '../../services/automation/handlers/spells/symbolHandler.js';

const CAMPAIGN = 'test-campaign';

const WIZARD = {
    name: 'DivinationWizard',
    type: 'player',
    currentHp: 82,
    maxHp: 82,
    initiative: 10,
    targetName: '',
    conditions: [],
    concentration: null,
};

const FEY = { name: 'FeyRanger', type: 'player', currentHp: 60, maxHp: 60, initiative: 8 };

// Stable references (a fresh array literal each render would churn the modal's
// useCallback deps + re-register its listener on every board re-render — the
// real Initiative passes stable computedCharacters/combatSummary.creatures).
const BOARD_CREATURES = [WIZARD, FEY];
const NO_CHARACTERS = [];

const ARMED_RECORD = {
    name: 'Symbol (Fear)',
    effect: 'symbol',
    glyph: 'fear',
    label: 'Fear',
    saveType: 'WIS',
    dcSuccess: 'none',
    teKey: null,
    condition: 'frightened',
    damageExpression: null,
    damageType: null,
    durationText: '1 minute',
    saveDc: 19,
    slotLevel: 7,
    caster: 'DivinationWizard',
    armedRound: 1,
    phase: 'armed',
    activeRound: null,
};

function cardProps(overrides = {}) {
    return {
        creature: WIZARD,
        isActive: false,
        isLocalhost: true,
        campaignNpcs: [],
        overlays: [],
        allCreatures: BOARD_CREATURES,
        campaignName: CAMPAIGN,
        characters: NO_CHARACTERS,
        onRemoveNpc: vi.fn(),
        onNpcClick: vi.fn(),
        onNameChange: vi.fn(),
        onHpChange: vi.fn(),
        onInitiativeChange: vi.fn(),
        onTargetChange: vi.fn(),
        onRollConditionSave: vi.fn(),
        onBreakCondition: vi.fn(),
        onOpenEffectAdder: vi.fn(),
        onRollConcentrationSave: vi.fn(),
        onBreakConcentration: vi.fn(),
        ...overrides,
    };
}

// The board shape: the keyed card (re-keyed to simulate the echo-storm remount)
// beside the host (rendered ONCE — it never re-keys, which is the whole fix).
function Harness({ cardKey }) {
    return (
        <>
            <CreatureCard key={cardKey} {...cardProps()} />
            <SymbolTriggerLane campaignName={CAMPAIGN} creatures={BOARD_CREATURES} characters={NO_CHARACTERS} />
        </>
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    currentBuffs = [ARMED_RECORD];
    pickerHarness.confirmResult = undefined;
});

describe('SymbolTriggerLane — the trigger host survives the card echo-storm (leg A)', () => {
    it('the badge click raises the request event and the host mounts the trigger surface', async () => {
        render(<Harness cardKey={0} />);

        fireEvent.click(screen.getByText(/Symbol: Fear — Armed/));

        // The host picked up the request and mounted the modal's picker stage.
        expect(screen.getByTestId('picker-stub')).toBeInTheDocument();
        expect(screen.getByTestId('picker-title')).toHaveTextContent('Symbol (Fear)');
    });

    it('the RESOLVING STAGE SURVIVES the confirm round-trip card remount (the vanishing-modal fix) and still drains the answered save', async () => {
        triggerSymbolGlyph.mockResolvedValue({
            triggered: true,
            glowArmed: true,
            results: [],
            pending: [{ promptId: 'p1', targetName: 'FeyRanger', saveType: 'WIS', saveDc: 19 }],
        });
        resolveSymbolTargetSave.mockResolvedValue({ targetName: 'FeyRanger', text: 'FeyRanger fails the save — Frightened for 1 minute.' });

        const view = render(<Harness cardKey={0} />);

        // Open the surface from the caster's badge and confirm into the
        // resolving stage (the prompt is dispatched, "Waiting on 1 player save").
        fireEvent.click(screen.getByText(/Symbol: Fear — Armed/));
        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });
        expect(screen.getByTestId('symbol-trigger-pending')).toHaveTextContent(/Waiting on 1 player save/);
        const resolvingOverlay = document.querySelector('.symbol-trigger-overlay');
        expect(resolvingOverlay).toBeInTheDocument();

        // THE ECHO STORM: the trigger's own writes flip the record to the
        // active phase and the board re-keys the card (runtimeStateTick). The
        // card REMOUNTS (new key = the exact remount the re-key produces); the
        // host is outside the keyed list and survives.
        currentBuffs = [{ ...ARMED_RECORD, phase: 'active', activeRound: 2 }];
        view.rerender(<Harness cardKey={1} />);

        // The remounted card shows the ACTIVE badge (the echo was adopted)…
        expect(screen.getByText(/Symbol: Fear — Active/)).toBeInTheDocument();
        // …and the RESOLVING STAGE IS STILL MOUNTED (the fix — on the pre-fix
        // card-parked shape the whole modal died with the old card instance).
        expect(document.querySelector('.symbol-trigger-overlay')).toBeInTheDocument();
        expect(screen.getByTestId('symbol-trigger-pending')).toHaveTextContent(/Waiting on 1 player save/);

        // The answered save still drains through the surviving listener: the
        // fleet save-result event resolves the prompt through resolveSymbolTargetSave.
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'p1', success: false, roll: 4, total: 5, saveBonus: 0 } }));
        });
        expect(resolveSymbolTargetSave).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('symbol-trigger-outcomes')).toHaveTextContent(/Frightened for 1 minute/);
        expect(screen.getByTestId('symbol-trigger-resolved')).toBeInTheDocument();
    });

    it('the host ignores a foreign-campaign request (the lane never opens on the wrong board)', () => {
        render(<Harness cardKey={0} />);

        window.dispatchEvent(new CustomEvent('symbol-trigger-request', {
            detail: { record: ARMED_RECORD, casterName: 'OtherWizard', campaignName: 'other-campaign' },
        }));

        expect(screen.queryByTestId('picker-stub')).not.toBeInTheDocument();
    });
});
