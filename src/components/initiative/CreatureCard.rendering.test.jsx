// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// CreatureCard base render contract — card-hosted display bytes only.
// Owned here (render lane):
//   card skeleton section census + target-select accessible name "<Name> target"
//   state-class truth table: type / active / creature-unconscious (player) / creature-defeated (npc)
//   initiative display byte incl. unrolled placeholder fallback (GM input lane)
//   target-select option population: self-excluded, secondTurn-excluded,
//     no-target default, overlay optgroup + overlayLabel bytes, empty-roster
//     fallback — overlay-options.test.jsx:7 cites THESE bytes here
//   NPC match badge gate on CardName's showBadge computation
//   polymorphObject icon avatar + NpcAvatar bypass (incl. fa-circle fallback)
//   statless default hint gate + exact hint byte
//   TempHpDisplay positive-value gate + byte (ALL creature types, players
//     included — improvement 2026-12-30 removed the old player gate) —
//     card-hosted, not CreatureHp
// NOT owned here (do not duplicate):
//   static player/GM/visitor/polymorph name-span bytes + rename aria-labels →
//     CreatureCard.name-a11y.test.jsx:143-176 (exact name bytes live there)
//   initiative input aria-label census → CreatureCard.inputs-a11y.test.jsx
//   overlay-option suppression on monster cards → CreatureCard.overlay-options.test.jsx
//   all badge render faces → CreatureCard.badges.test.jsx (#849)
//   badge removal dispatch → CreatureCard.badgeRemoval.test.jsx (#848)
//   condition/concentration dispatch + add-button → CreatureCard.conditions.test.jsx (#850)
//   save prompt census → CreatureCard.prompts.test.jsx (#852)
//   click/change dispatch, disabled matrix, selected-value display →
//     CreatureCard.interactions.test.jsx (#851)
//   avatar-click routing + visitor image popup → CreatureCard.control.test.jsx
//     + CreatureCard.avatarImagePopup.test.jsx
//   HP input internals → CreatureHp.test.jsx (forward-cited sibling)
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../common/AvatarImage.jsx', () => ({
    default: vi.fn(({ name, imagePath }) => {
        return <div data-testid={`avatar-${name}`} className="avatar-wrapper">{imagePath ? <img src={imagePath} alt={name} /> : <span>{name?.charAt(0).toUpperCase() || '?'}</span>}</div>;
    }),
}));

vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: vi.fn(({ value, onChange, showBadge }) => {
        return <div data-testid="monster-autocomplete"><input data-testid="monster-name-input" value={value} onChange={(e) => onChange(e.target.value)} />{showBadge && <span data-testid="npc-match-badge">NPC Match</span>}</div>;
    }),
}));

vi.mock('./NpcAvatar.jsx', () => ({
    default: vi.fn(({ name, imageUrl, imagePath, onClick }) => {
        const src = imagePath || imageUrl;
        return <div data-testid={`npc-avatar-${name}`} className="npc-avatar" onClick={onClick}>{src ? <img src={src} alt={name} /> : <span>{name?.charAt(0).toUpperCase() || '?'}</span>}</div>;
    }),
}));

vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature }) => {
        return <div data-testid={`creature-hp-${creature.name}`} className="creature-hp"><span>{creature.currentHp ?? 0}/{creature.maxHp ?? 1}</span></div>;
    }),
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

describe('CreatureCard - rendering', () => {
    let props;

    const defaultPlayerCreature = {
        name: 'Alice',
        type: 'player',
        currentHp: 20,
        maxHp: 20,
        initiative: 14,
        targetName: '',
        conditions: [],
        concentration: null,
    };

    const defaultNpcCreature = {
        name: 'Goblin',
        type: 'npc',
        currentHp: 7,
        maxHp: 7,
        initiative: 10,
        initiativeBonus: 2,
        targetName: '',
        conditions: [],
        concentration: null,
    };

    beforeEach(() => {
        runtimeState.useRuntimeValue.mockReset().mockReturnValue(null);
        runtimeState.getRuntimeValue.mockReset().mockReturnValue(null);
        props = {
            creature: defaultPlayerCreature,
            isActive: false,
            isLocalhost: true,
            campaignNpcs: [],
            overlays: [],
            allCreatures: [defaultPlayerCreature],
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
    });

    it('renders the card skeleton once: avatar, HP, initiative, labeled target select, conditions section', () => {
        // Exact name bytes are the name-a11y.test.jsx lane's law (static span
        // census :143); here only the section census + the stable accessible
        // name "<Name> target" on the target lane (visitor + GM).
        render(<CreatureCard {...props} />);
        expect(document.querySelectorAll('.creature-card')).toHaveLength(1);
        expect(screen.getByTestId('avatar-Alice')).toBeInTheDocument();
        expect(screen.getByTestId('creature-hp-Alice')).toBeInTheDocument();
        expect(screen.getByTestId('initiative-input')).toBeInTheDocument();
        expect(screen.getByLabelText('Alice target')).toBe(screen.getByTestId('target-select'));
        expect(document.querySelector('.creature-conditions')).toBeInTheDocument();
    });

    // 0-HP card face is TYPE-SPLIT (ZA 2026-11-23 backlog): players at 0 HP
    // keep the unconscious face (dying + death saves); monsters/NPCs render the
    // distinct creature-defeated face and never claim the player vocabulary.
    // Healing above 0 clears either face (same currentHp <= 0 boolean — one
    // positive-HP monster probe covers both spared-at-1 and healed-higher).
    it('tracks card state classes: type, active, creature-unconscious (player) / creature-defeated (npc)', () => {
        const { container, rerender } = render(<CreatureCard {...props} />);
        const card = () => container.querySelector('.creature-card');
        expect(card()).toHaveClass('creature-card', 'player');
        expect(card()).not.toHaveClass('npc', 'active', 'creature-unconscious', 'creature-defeated');

        rerender(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, currentHp: 0 }} />);
        expect(card()).toHaveClass('player', 'creature-unconscious');
        expect(card()).not.toHaveClass('creature-defeated');

        rerender(<CreatureCard {...props} creature={{ ...defaultNpcCreature, currentHp: 1 }} />);
        expect(card()).toHaveClass('npc');
        expect(card()).not.toHaveClass('active', 'creature-unconscious', 'creature-defeated');

        rerender(<CreatureCard {...props} creature={{ ...defaultNpcCreature, currentHp: 0 }} isActive={true} />);
        expect(card()).toHaveClass('creature-card', 'npc', 'active', 'creature-defeated');
        expect(card()).not.toHaveClass('creature-unconscious');
    });

    it('shows the rolled initiative number and an empty Init placeholder when unrolled', () => {
        // Separate mounts: the input is uncontrolled (defaultValue), so a
        // rerender would keep the stale DOM value and mask the fallback.
        // aria-label law lives in inputs-a11y.test.jsx.
        const rolled = render(<CreatureCard {...props} />);
        expect(within(rolled.container).getByTestId('initiative-input')).toHaveValue(14);

        const unrolled = render(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, name: 'Bob', initiative: null }} />);
        const input = within(unrolled.container).getByTestId('initiative-input');
        expect(input).toHaveValue(null);
        expect(input).toHaveAttribute('placeholder', 'Init');
    });

    it('populates target options: self-excluded, secondTurn-excluded, no-target default, overlay optgroup only when overlays exist', () => {
        const allCreatures = [
            defaultPlayerCreature,
            { name: 'Bob', type: 'player' },
            { name: 'Shadow', type: 'npc', secondTurn: true },
        ];
        const overlays = [
            { id: 'ov1', shape: 'sphere', radiusFt: 15, label: 'Fireball' },
            { id: 'ov2', shape: 'cone', radiusFt: 30 },
        ];
        const armed = render(<CreatureCard {...props} allCreatures={allCreatures} overlays={overlays} />);
        const select = within(armed.container).getByTestId('target-select');
        expect([...select.querySelectorAll('option')].map(o => o.value)).toEqual(['', 'Bob', 'overlay-ov1', 'overlay-ov2']);
        expect(select.querySelector('option[value=""]').textContent).toBe('— No Target —');
        expect(select.querySelector('option[value="overlay-ov1"]').textContent).toBe('Fireball');
        expect(select.querySelector('option[value="overlay-ov2"]').textContent).toBe('Cone (30ft)');
        expect(armed.container.querySelector('optgroup[label="─── Overlays ───"]')).toBeInTheDocument();

        // Empty roster + empty name: the card survives and the select keeps
        // exactly the no-target option (no optgroup, no overlay- values).
        const empty = render(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, name: '', targetName: '' }} allCreatures={[]} overlays={[]} />);
        expect(empty.container.querySelectorAll('.creature-card')).toHaveLength(1);
        expect(empty.container.querySelectorAll('optgroup')).toHaveLength(0);
        expect([...empty.container.querySelectorAll('[data-testid="target-select"] option')].map(o => o.value)).toEqual(['']);
    });

    it('shows the NPC match badge only when a campaign NPC name matches case-insensitively', () => {
        const match = render(<CreatureCard {...props} creature={defaultNpcCreature} campaignNpcs={[{ name: 'goblin' }]} />);
        expect(within(match.container).getByText('NPC Match')).toBeInTheDocument();

        const miss = render(<CreatureCard {...props} creature={{ ...defaultNpcCreature, name: 'Owlbear' }} campaignNpcs={[{ name: 'Goblin' }]} />);
        expect(within(miss.container).queryByText('NPC Match')).not.toBeInTheDocument();
    });

    it('renders a polymorphObject as an icon avatar, bypassing NpcAvatar', () => {
        // The form-NAME span byte is name-a11y.test.jsx:169's law; the avatar
        // face (icon swap + NpcAvatar bypass + fallback icon) is owned here.
        const { container } = render(
            <CreatureCard {...props} creature={{ ...defaultNpcCreature, polymorphObject: { type: 'giant_toad', icon: 'fa-toad' } }} />
        );
        expect(container.querySelector('.creature-avatar i')).toHaveClass('fa-solid', 'fa-toad');
        expect(container.querySelector('[data-testid="npc-avatar-Goblin"]')).not.toBeInTheDocument();

        const fallback = render(
            <CreatureCard {...props} creature={{ ...defaultNpcCreature, name: 'Blob', polymorphObject: { type: 'ooze' } }} />
        );
        expect(fallback.container.querySelector('.creature-avatar i')).toHaveClass('fa-circle');
    });

    it('shows the statless default hint only on auto-named 10/10 HP NPC cards', () => {
        const statlessNpc = {
            name: 'NPC 1',
            type: 'npc',
            currentHp: 10,
            maxHp: 10,
            ac: 10,
            initiative: '',
            targetName: null,
            conditions: [],
            concentration: null,
        };
        const { container } = render(<CreatureCard {...props} creature={statlessNpc} allCreatures={[statlessNpc]} />);
        expect(container.querySelectorAll('.npc-statless-hint')).toHaveLength(1);
        expect(container.querySelector('.npc-statless-hint').textContent).toContain('Statless default · 10 HP (AC 10)');

        const negatives = [
            { ...statlessNpc, currentHp: 7 },               // hp moved off default
            { ...statlessNpc, name: 'Goblin' },             // renamed = monster-backed
            { ...statlessNpc, type: 'player' },             // never on player cards
        ];
        negatives.forEach((creature) => {
            const neg = render(<CreatureCard {...props} creature={creature} allCreatures={[creature]} />);
            expect(neg.container.querySelectorAll('.npc-statless-hint')).toHaveLength(0);
            expect(neg.container.querySelector(`.creature-card.${creature.type}`)).toBeInTheDocument();
        });
    });

    it('shows card-hosted temp HP for ANY creature type with positive temp HP, never for zero/absent', () => {
        // Improvement 2026-12-30: the old `type !== 'player'` gate hid a
        // fortified player's buffer from the GM board. The positive-value
        // check is now the ONLY gate — every type gets the same chrome.
        runtimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'tempHp' ? 5 : null));

        const npc = render(<CreatureCard {...props} creature={defaultNpcCreature} />);
        expect(npc.container.querySelectorAll('.temp-hp-display')).toHaveLength(1);
        expect(npc.container.querySelector('.temp-hp-display').textContent).toContain('Temp HP: 5');

        // Plain player — the changed leg (pre-improvement: ZERO chrome).
        const player = render(<CreatureCard {...props} creature={defaultPlayerCreature} />);
        expect(player.container.querySelectorAll('.temp-hp-display')).toHaveLength(1);
        expect(player.container.querySelector('.temp-hp-display').textContent).toContain('Temp HP: 5');

        // Form-linked player lane unchanged (wild-shape source face).
        const formLinked = render(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, name: 'Druid', wildShapeSource: 'wild_shaped' }} />);
        expect(formLinked.container.querySelectorAll('.temp-hp-display')).toHaveLength(1);
        expect(formLinked.container.querySelector('.temp-hp-display').textContent).toContain('Temp HP: 5');

        // Zero → no chrome ("Temp HP: 0" never renders).
        runtimeState.getRuntimeValue.mockImplementation((_name, key) => (key === 'tempHp' ? 0 : null));
        const zero = render(<CreatureCard {...props} creature={{ ...defaultNpcCreature, name: 'Orc' }} />);
        expect(zero.container.querySelectorAll('.temp-hp-display')).toHaveLength(0);

        // Absent bucket key → no chrome.
        runtimeState.getRuntimeValue.mockImplementation(() => null);
        const absent = render(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, name: 'Bob' }} />);
        expect(absent.container.querySelectorAll('.temp-hp-display')).toHaveLength(0);
    });
});
