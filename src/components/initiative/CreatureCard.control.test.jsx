// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: CreatureCard control-delegation presentation (Phase 2).
// Owned here: the GM-only control picker (NPC rows only, player options, dispatch
// of assign/release), the auto-note for derived summon control, the LAN
// card-opening gate driven by the controller resolver (explicit AND derived
// lanes), and the device-side "Your turn!" cue wiring. Not owned here (covered
// elsewhere, do not re-add): resolver precedence table → creatureControl.test.js;
// write + audit contract → createCreatureHandlers.control.test.js; YourTurnCue
// gate law → common/YourTurnCue.test.jsx; TargetSelect gate internals →
// TargetSelect.visitor-ownership.test.jsx; card-prop threading of
// isPlayerSummoned via form source + uncontrolled-NPC target lane hiding →
// CreatureCard.interactions.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../common/AvatarImage.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`avatar-${name}`}>{name?.[0]}</div>),
}));
vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: vi.fn(({ value, onChange }) => <input data-testid="monster-name-input" value={value} onChange={(e) => onChange(e.target.value)} />),
}));
vi.mock('./NpcAvatar.jsx', () => ({
    default: vi.fn(({ name, onClick }) => <div data-testid={`npc-avatar-${name}`} className="npc-avatar" onClick={onClick}>{name?.[0]}</div>),
}));
vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature }) => <div data-testid={`creature-hp-${creature.name}`} />),
}));
vi.mock('./HpFeedback.jsx', () => ({
    default: vi.fn(({ creatureName }) => <span data-testid={`hp-feedback-${creatureName}`} />),
}));
vi.mock('./TurnEconomyStrip.jsx', () => ({ default: vi.fn(() => null) }));
vi.mock('./ConditionEffectBadges.jsx', () => ({
    default: vi.fn(({ creatureName }) => <div data-testid={`condition-effects-${creatureName}`} />),
}));
vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({ getAbilityLabel: (a) => a }));
vi.mock('../../services/automation/common/buffToggle.js', () => ({ isBuffActive: vi.fn(() => false) }));
vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(() => false), getResilientSphereSource: vi.fn(() => null),
}));
vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false), getUnbreakableMajestySaveDc: vi.fn(() => 0), clearUnbreakableMajesty: vi.fn(),
}));
vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    sendFleshToStoneResult: vi.fn(), sendPrismaticSprayIndigoResult: vi.fn(), sendPrismaticSprayVioletResult: vi.fn(),
}));
vi.mock('../../services/automation/handlers/class-druid/wildShapeCreatureBuilder.js', () => ({ cleanupWildShape: vi.fn() }));
vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({ revertPolymorph: vi.fn() }));
vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({ revertAnimalShapes: vi.fn() }));
vi.mock('../../services/automation/handlers/spells/shapechangeService.js', () => ({ revertShapechange: vi.fn() }));
vi.mock('../../services/combat/conditions/effectDescriptions.js', () => ({ CONDITION_DESCRIPTIONS: {} }));
vi.mock('../common/CreatureBadge.jsx', () => ({
    default: vi.fn(({ label }) => <span className="creature-badge">{label}</span>),
}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(() => undefined),
    setRuntimeValue: vi.fn(),
    listeners: new Map(),
}));

const alice = { name: 'Alice', type: 'player', currentHp: 20, maxHp: 20, conditions: [], concentration: null };
const bob = { name: 'Bob', type: 'player', currentHp: 15, maxHp: 15, conditions: [], concentration: null };
const uncontrolledZombie = { name: 'Zombie', type: 'npc', currentHp: 10, maxHp: 10, initiative: 8, targetName: '', conditions: [], concentration: null };

const SUMMONED_TE = [{ effect: 'summoned', source: 'Alice', target: 'Zombie' }];

function renderCard(overrides = {}) {
    const props = {
        creature: overrides.creature || uncontrolledZombie,
        isActive: false,
        isLocalhost: true,
        campaignNpcs: [],
        overlays: [],
        allCreatures: overrides.allCreatures || [alice, bob, overrides.creature || uncontrolledZombie],
        campaignName: 'test-campaign',
        characters: [],
        onRemoveNpc: vi.fn(), onNpcClick: vi.fn(), onNameChange: vi.fn(), onHpChange: vi.fn(),
        onInitiativeChange: vi.fn(), onTargetChange: vi.fn(), onRollConditionSave: vi.fn(),
        onBreakCondition: vi.fn(), onOpenEffectAdder: vi.fn(), onRollConcentrationSave: vi.fn(),
        onBreakConcentration: vi.fn(), mapName: 'test-map',
        onControllerChange: vi.fn(),
        ...overrides,
    };
    render(<CreatureCard {...props} />);
    return props;
}

function mockSummonedTe() {
    runtimeState.useRuntimeValue.mockImplementation((key, prop) =>
        prop === 'targetEffects' ? SUMMONED_TE : null);
}

beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.useRuntimeValue.mockReturnValue(null);
});

describe('GM control picker (ControlRow)', () => {
    it('localhost NPC card offers the picker: GM default, player options, accessible name + title', () => {
        renderCard();
        const select = screen.getByLabelText('Assign who controls Zombie');
        expect(select).toBe(screen.getByTestId('control-select'));
        expect(select).toHaveValue('');
        expect(select).toHaveDisplayValue('— GM —');
        expect(select).toHaveAttribute(
            'title',
            'Assign who controls Zombie (their device can roll from its card)'
        );
        expect([...select.querySelectorAll('option')].map(o => o.value)).toEqual(['', 'Alice', 'Bob']);
    });

    it('assigning dispatches (name, player); choosing GM dispatches null (release)', () => {
        const { onControllerChange } = renderCard();
        const select = screen.getByTestId('control-select');
        fireEvent.change(select, { target: { value: 'Alice' } });
        expect(onControllerChange).toHaveBeenCalledWith('Zombie', 'Alice');
        fireEvent.change(select, { target: { value: '' } });
        expect(onControllerChange).toHaveBeenLastCalledWith('Zombie', null);
    });

    it('explicit assignment pre-selects the controlling player', () => {
        renderCard({ creature: { ...uncontrolledZombie, controller: 'Bob' } });
        expect(screen.getByTestId('control-select')).toHaveValue('Bob');
    });

    it('derived summon control shows the auto-note without stealing the select value', () => {
        mockSummonedTe();
        renderCard();
        expect(screen.getByTestId('control-select')).toHaveValue('');
        expect(screen.getByText('auto: Alice')).toBeInTheDocument();
    });

    it('LAN devices and player rows never render the picker', () => {
        renderCard({ isLocalhost: false });
        expect(screen.queryByTestId('control-select')).not.toBeInTheDocument();

        renderCard({ isLocalhost: true, creature: alice, allCreatures: [alice, bob] });
        expect(screen.queryByTestId('control-select')).not.toBeInTheDocument();
    });
});

describe('LAN card opening via controller resolution', () => {
    it.each([
        { label: 'an explicit controller', setup: () => ({ creature: { ...uncontrolledZombie, controller: 'Alice' } }) },
        // Derived lane: no creature.controller — the resolver reads the summoned
        // te instead (historical lane, must keep opening the card).
        { label: 'a derived summoned-te control', setup: () => { mockSummonedTe(); return {}; } },
    ])('clicking the avatar opens the stat card through $label', ({ setup }) => {
        const props = renderCard({ isLocalhost: false, ...setup() });
        fireEvent.click(screen.getByTestId('npc-avatar-Zombie'));
        expect(props.onNpcClick).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'Zombie' }),
            { allowNonLocalhost: true }
        );
    });

    it('uncontrolled NPCs stay closed on LAN devices', () => {
        const props = renderCard({ isLocalhost: false });
        fireEvent.click(screen.getByTestId('npc-avatar-Zombie'));
        expect(props.onNpcClick).not.toHaveBeenCalled();
    });

    it('the controlling device sees a turn cue when its creature is active', () => {
        renderCard({ isLocalhost: false, isActive: true, creature: { ...uncontrolledZombie, controller: 'Alice' } });
        expect(screen.getByText('Your turn!')).toBeInTheDocument();
    });

    // LAN-trust model (owner decision D2): control is per-party, not
    // per-device — a delegated row's target select stays live on EVERY visitor
    // tab (anyone at the table may run the monster); only an ABSENT controller
    // hides the select (covered in CreatureCard.interactions.test.jsx).
    it('delegated visitor monster row keeps the live target picker with accessible name', () => {
        renderCard({ isLocalhost: false, creature: { ...uncontrolledZombie, controller: 'Alice' } });
        const select = screen.getByLabelText('Zombie target');
        expect(select).toBe(screen.getByTestId('target-select'));
        expect(select).toBeEnabled();
    });

    it('GM row keeps the live target-select on NPC rows (control state is irrelevant to the GM lane)', () => {
        renderCard();
        expect(screen.getByTestId('target-select')).toBeEnabled();
    });
});