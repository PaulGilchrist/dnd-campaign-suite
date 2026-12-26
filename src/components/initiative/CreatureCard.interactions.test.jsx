// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// CreatureCard interactions lane — card-owned click/commit dispatches only.
// Cut, with owners: badge removal dispatches → CreatureCard.badgeRemoval.test.jsx (#848);
// badge render census → CreatureCard.badges.test.jsx (#849); condition/concentration breaks
// + Add-effect button → CreatureCard.conditions.test.jsx (#850); onNpcClick handler obey-half
// of allowNonLocalhost → createNpcClickHandler-* (#840); target option population and
// initiative value display → CreatureCard.rendering.test.jsx; static player-name face →
// CreatureCard.name-a11y.test.jsx; tvMode authoring-door census → CreatureCard.tv-tier.test.jsx.
// 2026-11-28 trim (18→12): avatar-click block removed — every gate route is owned by
// CreatureCard.control.test.jsx ("LAN card opening via controller resolution": controlled
// dispatch with allowNonLocalhost, uncontrolled stays inert) and CreatureCard.avatarImagePopup
// .test.jsx (localhost GM routing exact-args, imageless visitor no-op); the wildShapeSource
// resolver input is unit-covered in services/encounters/creatureControl.test.js. Target gate
// table 6→4: both localhost-enabled rows duplicate the dispatch test's GM face; visitor rows
// kept as discriminating card prop-threading pairs (localCharacterName arm/deny, derived
// isPlayerSummoned absent/allow — TargetSelect.visitor-ownership.test.jsx owns the internal
// gate law). Dead expectDisabled branch (never exercised) deleted.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';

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
    default: vi.fn(({ name }) => {
        return <div data-testid={`npc-avatar-${name}`} className="npc-avatar">{name?.charAt(0).toUpperCase() || '?'}</div>;
    }),
}));

vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature, onChange }) => {
        return <div data-testid={`creature-hp-${creature.name}`} className="creature-hp"><input data-testid={`hp-input-${creature.name}`} type="number" defaultValue={creature.currentHp ?? 0} onBlur={(e) => onChange(creature.name, parseInt(e.target.value) || 0)} /><span>{creature.currentHp ?? 0}/{creature.maxHp ?? 1}</span></div>;
    }),
}));

vi.mock('./ConditionEffectBadges.jsx', () => ({
    default: vi.fn(({ creatureName }) => {
        return <div data-testid={`condition-effects-${creatureName}`}></div>;
    }),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    listeners: new Map(),
}));

describe('CreatureCard', () => {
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

    describe('NPC remove button', () => {
        it('offers remove for localhost NPCs and dispatches onRemoveNpc with the exact name exactly once', () => {
            render(<CreatureCard {...props} creature={defaultNpcCreature} />);
            fireEvent.click(screen.getByTitle('Remove NPC'));
            expect(props.onRemoveNpc).toHaveBeenCalledTimes(1);
            expect(props.onRemoveNpc).toHaveBeenCalledWith('Goblin');
        });

        it.each([
            ['non-localhost NPC', defaultNpcCreature, false],
            ['player (even on localhost)', defaultPlayerCreature, true],
        ])('is absent for %s', (_label, creature, isLocalhost) => {
            render(<CreatureCard {...props} creature={creature} isLocalhost={isLocalhost} />);
            expect(screen.queryByTitle('Remove NPC')).not.toBeInTheDocument();
        });
    });

    describe('initiative commit', () => {
        it('dispatches onInitiativeChange(name, raw input string) on blur', () => {
            render(<CreatureCard {...props} creature={defaultPlayerCreature} />);
            fireEvent.blur(screen.getByTestId('initiative-input'), { target: { value: '20' } });
            expect(props.onInitiativeChange).toHaveBeenCalledWith('Alice', '20');
        });

        it('commits on Enter without requiring blur', () => {
            render(<CreatureCard {...props} creature={defaultPlayerCreature} />);
            const input = screen.getByTestId('initiative-input');
            input.focus(); // native focus so blur()/focusout can fire
            fireEvent.change(input, { target: { value: '18' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            expect(props.onInitiativeChange).toHaveBeenCalledWith('Alice', '18');
        });
    });

    describe('target select', () => {
        it('dispatches onTargetChange(creature.name, new value) on change (localhost GM face)', () => {
            const allCreatures = [defaultPlayerCreature, { name: 'Bob', type: 'player' }];
            render(<CreatureCard {...props} creature={defaultPlayerCreature} allCreatures={allCreatures} />);
            const targetSelect = screen.getByTestId('target-select');
            expect(targetSelect).toBeEnabled();
            fireEvent.change(targetSelect, { target: { value: 'Bob' } });
            expect(props.onTargetChange).toHaveBeenCalledWith('Alice', 'Bob');
        });

        // Visitor rows prove the CARD threads localCharacterName and the derived
        // isPlayerSummoned into TargetSelect correctly — each pair discriminates a
        // dropped/always-true prop. The gate law inside TargetSelect itself belongs
        // to TargetSelect.visitor-ownership.test.jsx.
        it.each([
            {
                label: 'player on non-localhost stays enabled for the device that plays it (bug-visitor-arms-any-pc-target-cross-player-write)',
                creature: { ...defaultPlayerCreature, targetName: 'Bob' },
                isLocalhost: false,
                localCharacterName: 'Alice',
            },
            {
                label: 'player-summoned creature on non-localhost is re-enabled (card derives isPlayerSummoned from form source)',
                creature: { ...defaultNpcCreature, targetName: 'Bob', wildShapeSource: 'Alice' },
                isLocalhost: false,
            },
        ])('target select: $label', ({ creature, isLocalhost, localCharacterName }) => {
            const allCreatures = [defaultPlayerCreature, { name: 'Bob', type: 'player' }];
            render(<CreatureCard {...props} creature={creature} isLocalhost={isLocalhost} allCreatures={allCreatures} localCharacterName={localCharacterName} />);
            const targetSelect = screen.getByTestId('target-select');
            expect(targetSelect).toBeEnabled();
            expect(targetSelect).toHaveValue('Bob');
        });

        it('player on non-localhost with NO matching sidebar selection renders read-only text — a bystander never gets the arm (bug-visitor-arms-any-pc-target-cross-player-write)', () => {
            const allCreatures = [defaultPlayerCreature, { name: 'Bob', type: 'player' }];
            render(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, targetName: 'Bob' }} isLocalhost={false} allCreatures={allCreatures} />);
            expect(screen.queryByTestId('target-select')).not.toBeInTheDocument();
            expect(screen.getByTestId('target-readonly')).toHaveTextContent('Bob');
        });

        it('NPC on non-localhost with no controller hides the target lane entirely (plain pre-delegation face — backlog 2026-11-16 TA)', () => {
            const allCreatures = [defaultPlayerCreature, { name: 'Bob', type: 'player' }];
            render(<CreatureCard {...props} creature={{ ...defaultNpcCreature, targetName: 'Bob' }} isLocalhost={false} allCreatures={allCreatures} />);
            expect(screen.queryByTestId('target-select')).not.toBeInTheDocument();
        });
    });

    describe('name change', () => {
        it('dispatches onNameChange(oldName, newName) for NPC autocomplete edits', () => {
            render(<CreatureCard {...props} creature={defaultNpcCreature} />);
            fireEvent.change(screen.getByTestId('monster-name-input'), { target: { value: 'Kobold' } });
            expect(props.onNameChange).toHaveBeenCalledWith('Goblin', 'Kobold');
        });
    });

    describe('HP change', () => {
        it('wires CreatureHp onChange to onHpChange(name, hp) on blur', () => {
            render(<CreatureCard {...props} creature={defaultPlayerCreature} />);
            fireEvent.blur(screen.getByTestId('hp-input-Alice'), { target: { value: '15' } });
            expect(props.onHpChange).toHaveBeenCalledWith('Alice', 15);
        });
    });
});
