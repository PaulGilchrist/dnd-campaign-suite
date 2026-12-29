// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:44:41
// CreatureCard name accessible-name census (backlog 2026-11-08 EQ): every
// initiative card type must resolve the creature name through one of two
// stable probe shapes — a static `.creature-name span` or an
// `input[aria-label$=" name"]`. The GM rename lane is a live feature
// (handleNameChange → renameNpc rewrites the combatSummary row and swaps
// stats when the new name matches the bestiary), so the editable
// MonsterNameAutocomplete input STAYS — it just carries aria-label
// "<Name> name", mirroring the "<Name> current HP" input convention.
// Lanes pinned here (CardName, CreatureCard.jsx):
//   PC row → static .creature-name span
//   form-linked row (wildShapeSource etc.) with beastName/formName →
//     same span showing the FORM name, falling back to the creature name
//   polymorphObject row → same span with the humanized form-type label,
//     winning over the npc rename lane (branch order pinned)
//   GM npc rows — bestiary-joined monster AND bare +NPC placeholder →
//     input[aria-label="<Name> name"] wired to the current name (keeps editing)
//   visitor (non-localhost) npc row → static span (read-only lane)
// NOT owned here: rename dispatch internals (interactions test), autocomplete
//   suggestion behaviour (MonsterNameAutocomplete.test.jsx), per-input
//   accessible-name census (inputs-a11y test), TV-mode read-only face
//   (tv-tier test).
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../common/AvatarImage.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`avatar-${name}`} className="avatar-wrapper">{name?.charAt(0).toUpperCase()}</div>),
}));

// Pass-through mock: forwards value/onChange/ariaLabel exactly like the real
// component's input so the card-level wiring (CardName → ariaLabel) is pinned.
vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: vi.fn(({ value, onChange, ariaLabel }) => (
        <div className="monster-autocomplete" data-testid="monster-autocomplete">
            <input
                className="monster-autocomplete-input"
                aria-label={ariaLabel}
                value={value}
                onChange={(e) => onChange(e.target.value)}
            />
        </div>
    )),
}));

vi.mock('./NpcAvatar.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`npc-avatar-${name}`} className="npc-avatar">{name?.charAt(0).toUpperCase()}</div>),
}));

vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature }) => <div data-testid={`creature-hp-${creature.name}`} className="creature-hp"><span>{creature.currentHp ?? 0}/{creature.maxHp ?? 1}</span></div>),
}));

vi.mock('./ConditionEffectBadges.jsx', () => ({
    default: vi.fn(({ creatureName }) => <div data-testid={`condition-effects-${creatureName}`} />),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
    getAbilityLabel: (ability) => ability?.toUpperCase() || '',
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    isBuffActive: vi.fn(() => false),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    listeners: new Map(),
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
    clearUnbreakableMajesty: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(() => false),
    getResilientSphereSource: vi.fn(() => null),
}));

vi.mock('../../services/automation/handlers/class-druid/wildShapeCreatureBuilder.js', () => ({
    cleanupWildShape: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
    revertPolymorph: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({
    revertAnimalShapes: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/shapechangeService.js', () => ({
    revertShapechange: vi.fn(),
}));

describe('CreatureCard - name accessible-name census', () => {
    const baseProps = {
        isActive: false,
        isLocalhost: true,
        campaignNpcs: [],
        overlays: [],
        campaignName: 'test-campaign',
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
    };

    const player = {
        name: 'Alice', type: 'player', currentHp: 20, maxHp: 20,
        initiative: 14, targetName: '', conditions: [], concentration: null,
    };
    const goblin = {
        name: 'Goblin', type: 'npc', monsterIndex: 'goblin', currentHp: 7, maxHp: 7,
        initiative: 10, initiativeBonus: 2, targetName: '', conditions: [], concentration: null,
    };
    const bareNpc = {
        name: 'NPC 1', type: 'npc', currentHp: 10, maxHp: 10,
        initiative: '', targetName: '', conditions: [], concentration: null,
    };

    beforeEach(() => {
        runtimeState.useRuntimeValue.mockReset().mockReturnValue(null);
        runtimeState.getRuntimeValue.mockReset().mockReturnValue(null);
    });

    const cardProps = (creature, allCreatures, overrides = {}) => ({
        ...baseProps,
        creature,
        allCreatures: allCreatures || [creature],
        ...overrides,
    });

    it('PC card renders the name as a static .creature-name span (no rename lane)', () => {
        const { container } = render(<CreatureCard {...cardProps(player)} />);
        const span = container.querySelector('.creature-name span');
        expect(span).toBeInTheDocument();
        expect(span.textContent).toBe('Alice');
        expect(container.querySelector('.creature-name input')).not.toBeInTheDocument();
    });

    it.each([
        ['bestiary-joined monster', goblin, 'Goblin'],
        ['bare +NPC placeholder', bareNpc, 'NPC 1'],
    ])('GM %s card keeps the editable rename input with aria-label "%s name"', (_label, creature, name) => {
        render(<CreatureCard {...cardProps(creature)} />);
        // Accessible-name query = what a screen reader announces; the value
        // pin proves the lane is wired to the current name (what the GM edits).
        expect(screen.getByRole('textbox', { name: `${name} name` })).toHaveValue(name);
    });

    it('visitor (non-localhost) npc card renders the read-only span lane', () => {
        const { container } = render(<CreatureCard {...cardProps(goblin, null, { isLocalhost: false })} />);
        const span = container.querySelector('.creature-name span');
        expect(span).toBeInTheDocument();
        expect(span.textContent).toBe('Goblin');
        expect(screen.queryByRole('textbox', { name: 'Goblin name' })).not.toBeInTheDocument();
    });

    it('polymorphObject row renders the humanized form-type span, winning over the npc rename lane', () => {
        // npc fixture on purpose: a GM monster WITH polymorphObject must still
        // get the static form-name span, never the rename autocomplete — the
        // polymorphObject branch precedes the npc branch in CardName.
        const { container } = render(
            <CreatureCard {...cardProps({ ...goblin, polymorphObject: { type: 'bear_form', icon: 'fa-paw' } })} />
        );
        expect(container.querySelector('.creature-name span')).toBeInTheDocument();
        expect(container.querySelector('.creature-name span').textContent).toBe('Bear Form');
        expect(container.querySelector('.creature-name input')).not.toBeInTheDocument();
    });

    it('form-linked row shows the beast name in the span, falling back to the creature name', () => {
        // hasFormSource(creature) && formName renders formName (beastName ||
        // formName); a form source WITHOUT a form name keeps the creature name.
        // Players only — npc rows take the GM rename lane above.
        const shaped = render(<CreatureCard {...cardProps({ ...player, wildShapeSource: 'ws-1', beastName: 'Brown Bear' })} />);
        expect(shaped.container.querySelector('.creature-name span').textContent).toBe('Brown Bear');

        const unnamed = render(<CreatureCard {...cardProps({ ...player, wildShapeSource: 'ws-1' })} />);
        expect(unnamed.container.querySelector('.creature-name span').textContent).toBe('Alice');
    });
});