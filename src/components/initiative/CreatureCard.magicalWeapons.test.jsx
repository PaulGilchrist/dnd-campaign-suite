// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 01:17:06
// CLA-023 (owner ruling 2026-12-14 — option C): the GM-declared magical-weapon
// surface on CreatureCard — the MagicalWeaponBadge display/removal lane (idiom
// twin of WrathOfTheSeaBadge, MINUS the player-type gate: any row can wield a
// magical weapon) and the declare/toggle door beside the Add button. Card-tier
// law only: WHICH store key the controls route to, the localhost/away authoring
// gates, and the active-face modifier class. The halving suppression the flag
// feeds is owned by applyDamage.cla023MagicalWeapons.test.js (damage seam);
// TV-mode declutter is CSS-only (.initiative--tv .effect-add-btn — the button
// rides that base class) and is not jsdom-observable.
// NOT owned here (do not duplicate):
//   removal dispatch for the other badges → CreatureCard.badgeRemoval.test.jsx
//   badge render census + tier partition → CreatureCard.badges.test.jsx
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import * as buffToggle from '../../services/automation/common/buffToggle.js';
import * as automationPassives from '../../services/combat/automation/automationPassives.js';

vi.mock('../common/AvatarImage.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`avatar-${name}`} className="avatar-wrapper">{name?.charAt(0).toUpperCase() || '?'}</div>),
}));

vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: vi.fn(({ value }) => <div data-testid="monster-autocomplete"><input data-testid="monster-name-input" value={value} readOnly /></div>),
}));

vi.mock('./NpcAvatar.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`npc-avatar-${name}`} className="npc-avatar">{name?.charAt(0).toUpperCase() || '?'}</div>),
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
    useRuntimeValue: vi.fn((_campaignName, key) => (key === 'targetEffects' ? [] : null)),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
    listeners: new Map(),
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

const CAMPAIGN = 'test-campaign';

const alice = {
    name: 'Alice',
    type: 'player',
    currentHp: 20,
    maxHp: 20,
    initiative: 14,
    targetName: '',
    conditions: [],
    concentration: null,
};

let props;

beforeEach(() => {
    vi.clearAllMocks();
    buffToggle.isBuffActive.mockReturnValue(false);
    automationPassives.isResilientSphereActive.mockReturnValue(false);
    automationPassives.getResilientSphereSource.mockReturnValue(null);
    props = {
        creature: alice,
        isActive: false,
        isLocalhost: true,
        campaignNpcs: [],
        overlays: [],
        allCreatures: [alice],
        campaignName: CAMPAIGN,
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

// Single deterministic source for both store lanes the card reads (badgeRemoval
// exemplar): useRuntimeValue feeds rendering, getRuntimeValue feeds the flag
// reads (badge gate + declare-button active face).
function setState({ runtime = {}, campaignEffects = [] } = {}) {
    runtimeState.useRuntimeValue.mockImplementation((_campaign, key) =>
        key === 'targetEffects' ? campaignEffects : null);
    runtimeState.getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'targetEffects' && target === 'campaign') return campaignEffects;
        return runtime[`${target}.${key}`] ?? null;
    });
}

function removeBtnFor(label) {
    const badge = screen.getByText(label, { selector: '.creature-badge' });
    return within(badge.parentElement).getByTitle('Remove effect');
}

// The declare door's accessible name (aria-label wins over the longer title).
function declareBtn(name = 'Alice') {
    return screen.getByRole('button', { name: new RegExp(`declare ${name}'s weapon attacks magical`, 'i') });
}

describe('CreatureCard - CLA-023 magical-weapon declaration surface', () => {
    it('renders the Magical Weapons badge only when the flag is set', () => {
        setState({ runtime: { 'Alice.magicalWeaponAttacks': true } });
        const { unmount } = render(<CreatureCard {...props} />);
        expect(screen.getByText('Magical Weapons', { selector: '.creature-badge' })).toBeTruthy();
        unmount();

        setState({ runtime: {} });
        render(<CreatureCard {...props} />);
        expect(screen.queryByText('Magical Weapons')).toBeNull();
    });

    it('badge removal (GM) routes to the one canonical key with campaignName — the idiom removal contract', () => {
        setState({ runtime: { 'Alice.magicalWeaponAttacks': true } });
        render(<CreatureCard {...props} />);

        fireEvent.click(removeBtnFor('Magical Weapons'));

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Alice', 'magicalWeaponAttacks', false, CAMPAIGN);
    });

    it('visitor cards show the badge but no remove affordance and no declare door', () => {
        setState({ runtime: { 'Alice.magicalWeaponAttacks': true } });
        render(<CreatureCard {...props} isLocalhost={false} />);

        expect(screen.getByText('Magical Weapons', { selector: '.creature-badge' })).toBeTruthy();
        expect(screen.queryAllByTitle('Remove effect')).toHaveLength(0);
        // Both faces falsifiable: a leaked door would render the REVOKE face
        // (flag set in this fixture) — the declare-only query would false-pass.
        expect(screen.queryByRole('button', { name: /declare Alice's weapon attacks magical/i })).toBeNull();
        expect(screen.queryByRole('button', { name: /revoke the magical-weapon declaration/i })).toBeNull();
    });

    it('the GM declare door toggles the flag both ways and carries the active face when set', () => {
        // Flag absent ⇒ DECLARE face; the click writes true.
        setState({ runtime: {} });
        const { unmount } = render(<CreatureCard {...props} />);

        fireEvent.click(declareBtn());

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Alice', 'magicalWeaponAttacks', true, CAMPAIGN);
        unmount();

        // Flag set ⇒ the door's accessible name flips to the REVOKE face +
        // active modifier; the click writes false (mirrors badge × removal).
        setState({ runtime: { 'Alice.magicalWeaponAttacks': true } });
        render(<CreatureCard {...props} />);

        const btn = screen.getByRole('button', { name: /revoke the magical-weapon declaration for Alice/i });
        expect(btn.className).toContain('magic-weapon-toggle-btn-active');
        fireEvent.click(btn);

        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Alice', 'magicalWeaponAttacks', false, CAMPAIGN);
    });

    it('the declare door is hidden on away rows — removal (badge ×) stays permitted there', () => {
        const awayAlice = { ...alice, away: true };
        setState({ runtime: { 'Alice.magicalWeaponAttacks': true } });
        render(<CreatureCard {...props} creature={awayAlice} allCreatures={[awayAlice]} />);

        // Both faces falsifiable (fixture flag set ⇒ a leaked door renders the
        // REVOKE face — a declare-only query would false-pass).
        expect(screen.queryByRole('button', { name: /revoke the magical-weapon declaration/i })).toBeNull();
        expect(screen.queryByRole('button', { name: /declare Alice's weapon attacks magical/i })).toBeNull();
        expect(screen.getByText('Magical Weapons', { selector: '.creature-badge' })).toBeTruthy();
        expect(within(screen.getByText('Magical Weapons', { selector: '.creature-badge' }).parentElement).getByTitle('Remove effect')).toBeTruthy();
    });

    it('the surface is NOT player-gated — an NPC row can carry the declaration (contrast: Wrath of the Sea is player-only)', () => {
        const goblin = { ...alice, name: 'Goblin', type: 'npc' };
        setState({ runtime: { 'Goblin.magicalWeaponAttacks': true } });
        render(<CreatureCard {...props} creature={goblin} allCreatures={[goblin]} />);

        expect(screen.getByText('Magical Weapons', { selector: '.creature-badge' })).toBeTruthy();
        // The declare door rides the Add-button authoring economy (all row
        // types). Flag set ⇒ the door renders its REVOKE face.
        expect(screen.getByRole('button', { name: /revoke the magical-weapon declaration for Goblin/i })).toBeTruthy();
    });
});