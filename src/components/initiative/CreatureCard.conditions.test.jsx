// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// LANE: CreatureCard.conditions — the card-level DISPATCH contract for the
// conditions/concentration surface (rendering.test.jsx and badges.test.jsx
// both delegate "condition/concentration dispatch + add button" here).
// Owned here: prop dispatch args + presence/absence gates on
// ConditionBadgeRow and the concentration badge.
// NOT owned here (stronger versions live there):
//   - the blank-DC no-roll gate (span face, inert click, × still live,
//     end-to-end via the real chokepoint) → CreatureCard.noDcBadgeClick.test.jsx
//   - DC-bearing badge button face + title DC + full roll pipeline → same file's control
//   - concentration × on a non-ST row dispatching its own name →
//     CreatureCard.secondTurnBadges.test.jsx "regression: a normal (non-ST) row…"
//   - Add-door dispatch + away-row absence → CreatureCard.away.test.jsx
//     "away→present (Rejoin) re-renders the affordance without a reload"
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
    default: vi.fn(({ name, imageUrl, imagePath, onClick }) => {
        const src = imagePath || imageUrl;
        return <div data-testid={`npc-avatar-${name}`} className="npc-avatar" onClick={onClick}>{src ? <img src={src} alt={name} /> : <span>{name?.charAt(0).toUpperCase() || '?'}</span>}</div>;
    }),
}));

vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature, isLocalhost, onChange }) => {
        return <div data-testid={`creature-hp-${creature.name}`} className="creature-hp"><input data-testid={`hp-input-${creature.name}`} type="number" defaultValue={creature.currentHp ?? 0} onBlur={(e) => onChange(creature.name, parseInt(e.target.value) || 0)} disabled={!isLocalhost && creature.type === 'player'} /><span>{creature.currentHp ?? 0}/{creature.maxHp ?? 1}</span></div>;
    }),
}));

vi.mock('./ConditionEffectBadges.jsx', () => ({
    default: vi.fn(({ conditions, targetEffects, creatureName }) => {
        const children = [];
        (conditions || []).forEach(c => children.push(<span key={c.id} data-testid={`effect-condition-${c.id}`}>{c.label}</span>));
        (targetEffects || []).forEach(te => children.push(<span key={te.id} data-testid={`effect-target-${te.id}`}>{te.effect}</span>));
        return <div data-testid={`condition-effects-${creatureName}`}>{children}</div>;
    }),
}));

vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
    getAbilityLabel: (ability) => ability?.toUpperCase() || '',
}));

vi.mock('../../services/automation/common/buffToggle.js', () => ({
    isBuffActive: vi.fn(() => false),
}));

// Only the exports CreatureCard (and its unmocked child TurnEconomyStrip) import from this module.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn((_characterKey, key) => key === 'targetEffects' ? [] : null),
    getRuntimeValue: vi.fn(() => undefined),
    setRuntimeValue: vi.fn(),
}));

describe('CreatureCard - conditions/concentration dispatch contract', () => {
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

    describe('condition badges', () => {
        it('rolls exactly one save with (name, condition) when a player clicks their DC badge, and malformed entries render no badge', () => {
            const condition = { id: 'c1', label: 'Blinded', dc: 12, ability: 'Wisdom' };
            // null / string entries are skipped by the row guard — the one
            // valid condition must render exactly once and stay clickable.
            const conditions = [null, 'invalid', condition];
            render(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, conditions }} />);
            expect(screen.queryAllByText(/Blinded/)).toHaveLength(1);
            fireEvent.click(screen.getByText('Blinded DC 12'));
            expect(props.onRollConditionSave).toHaveBeenCalledTimes(1);
            expect(props.onRollConditionSave).toHaveBeenCalledWith('Alice', condition);
        });

        it('shows an NPC condition badge to non-localhost visitors as inert and unremovable (no roll, no ×)', () => {
            const condition = { id: 'c1', label: 'Blinded', dc: 12, ability: 'Wisdom' };
            render(<CreatureCard {...props} creature={{ ...defaultNpcCreature, conditions: [condition] }} isLocalhost={false} />);
            // Positive tripwire: the badge is still displayed to the visitor.
            expect(screen.getByText('Blinded DC 12')).toBeInTheDocument();
            fireEvent.click(screen.getByText('Blinded DC 12'));
            expect(props.onRollConditionSave).not.toHaveBeenCalled();
            expect(screen.queryByTitle('Remove effect')).not.toBeInTheDocument();
        });

        it('breaks the condition via onBreakCondition(name, condition) when the badge × is clicked', () => {
            const condition = { id: 'c1', label: 'Blinded', dc: 12, ability: 'Wisdom' };
            render(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, conditions: [condition] }} />);
            fireEvent.click(screen.getByTitle('Remove effect'));
            expect(props.onBreakCondition).toHaveBeenCalledWith('Alice', condition);
        });
    });

    describe('concentration badge', () => {
        it('rolls one concentration save for the creature when its badge is clicked', () => {
            const concentration = { spell: 'Fireball', dc: 15 };
            render(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, concentration }} />);
            fireEvent.click(screen.getByText('Fireball DC 15'));
            expect(props.onRollConcentrationSave).toHaveBeenCalledTimes(1);
            expect(props.onRollConcentrationSave).toHaveBeenCalledWith('Alice');
        });

        it('renders concentration fully inert for non-localhost clients (no save roll, no break, no ×)', () => {
            const concentration = { spell: 'Fireball', dc: 15 };
            render(<CreatureCard {...props} creature={{ ...defaultPlayerCreature, concentration }} isLocalhost={false} />);
            // Positive tripwire: the visitor still sees the concentration.
            expect(screen.getByText('Fireball DC 15')).toBeInTheDocument();
            fireEvent.click(screen.getByText('Fireball DC 15'));
            expect(props.onRollConcentrationSave).not.toHaveBeenCalled();
            expect(props.onBreakConcentration).not.toHaveBeenCalled();
            expect(screen.queryByTitle('Remove effect')).not.toBeInTheDocument();
        });
    });

    it('hides the manual Add door from non-localhost visitors', () => {
        // The add-button dispatch contract and the away-row absence are owned
        // by CreatureCard.away.test.jsx; only the visitor gate is unique here.
        const { rerender } = render(<CreatureCard {...props} creature={defaultPlayerCreature} />);
        expect(screen.getByTitle('Add condition, effect, or concentration to Alice')).toBeInTheDocument();
        rerender(<CreatureCard {...props} creature={defaultPlayerCreature} isLocalhost={false} />);
        expect(screen.queryByTitle('Add condition, effect, or concentration to Alice')).not.toBeInTheDocument();
    });
});
