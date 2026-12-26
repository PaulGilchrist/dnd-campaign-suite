// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Split-party render faces (plan initiative-split-party). Owned here:
//   away card chrome (creature-away class composes with the dying face + Away badge)
//   GM-only away/rejoin toggle button — absent for LAN clients and NPC cards
//   TargetSelect option-list exclusion of away creatures
//   card-level Add-condition door gated on away (owner ruling 2026-11-10) with
//     badge-× removal staying open on away cards
//   rejoin tooltip honesty — the second-turn anchor copy branches on the SAME
//     secondTurnAnchorInitiative computation the rejoin handler uses
//   initiative input presence faces: away disabled-input + rejoin hint (this
//     file is the designated owner — see initiativeVisitorFace header) and the
//     presence-keyed remount (split wipes the displayed slot, rejoin lands it —
//     bug-away-card-initiative-input-resurrects-slot)
// NOT owned here (do not duplicate):
//   visitor plain-text initiative face + the away exception predicate →
//     CreatureCard.initiativeVisitorFace.test.jsx
//   TV-mode GM census (rides the visitor path verbatim) →
//     CreatureCard.tv-tier.test.jsx
//   target-select self/secondTurn exclusion → CreatureCard.rendering.test.jsx
//   badge census / interactions / removal lanes → CreatureCard.badges.test.jsx,
//     CreatureCard.badgeRemoval.test.jsx, CreatureCard.interactions.test.jsx
//   container backstops for the away add-door → Initiative.effectAdder-away-gate
//     .test.jsx (open/apply refusal), EffectAdder.creatures.test.jsx (candidates)
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';

vi.mock('../common/AvatarImage.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`avatar-${name}`}>{name?.charAt(0)}</div>),
}));
vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: vi.fn(({ value }) => <div data-testid="monster-autocomplete"><input data-testid="monster-name-input" value={value} readOnly /></div>),
}));
vi.mock('./NpcAvatar.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`npc-avatar-${name}`}>{name?.charAt(0)}</div>),
}));
vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature }) => <div data-testid={`creature-hp-${creature.name}`}>{creature.currentHp ?? 0}</div>),
}));
vi.mock('./ConditionEffectBadges.jsx', () => ({
    default: vi.fn(() => <div data-testid="condition-effects" />),
}));
vi.mock('../../services/combat/conditions/conditionUtils.js', () => ({
    getAbilityLabel: (a) => a?.toUpperCase() || '',
}));
vi.mock('../../services/automation/common/buffToggle.js', () => ({ isBuffActive: vi.fn(() => false) }));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    useRuntimeValue: vi.fn(() => null),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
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
vi.mock('../../services/automation/handlers/class-druid/wildShapeCreatureBuilder.js', () => ({ cleanupWildShape: vi.fn() }));
vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({ revertPolymorph: vi.fn() }));
vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({ revertAnimalShapes: vi.fn() }));
vi.mock('../../services/automation/handlers/spells/shapechangeService.js', () => ({ revertShapechange: vi.fn() }));

const base = (over = {}) => ({
    name: 'Alice', type: 'player', currentHp: 20, maxHp: 20,
    initiative: 14, targetName: '', conditions: [], concentration: null, ...over,
});

let props;
beforeEach(() => {
    vi.clearAllMocks();
    props = {
        creature: base(),
        isActive: false,
        isLocalhost: true,
        campaignNpcs: [],
        overlays: [],
        allCreatures: [],
        campaignName: 'test-campaign',
        characters: [],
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
        onViewCharacter: vi.fn(),
        onControllerChange: vi.fn(),
        onEditAllies: vi.fn(),
        onToggleAway: vi.fn(),
    };
});

describe('away card chrome', () => {
    it('away player: creature-away class + Away badge compose with the dying face', () => {
        props.creature = base({ away: true, currentHp: 0 });
        const { container } = render(<CreatureCard {...props} />);
        const card = container.querySelector('.creature-card');
        expect(card.className).toContain('creature-away');
        expect(card.className).toContain('creature-unconscious');
        expect(screen.getByText('Away')).toBeTruthy();
    });
    it('present player: no away chrome', () => {
        const { container } = render(<CreatureCard {...props} />);
        expect(container.querySelector('.creature-card').className).not.toContain('creature-away');
        expect(screen.queryByText('Away')).toBeNull();
    });
});

describe('away toggle button', () => {
    it('localhost player card renders the toggle and dispatches by name', () => {
        render(<CreatureCard {...props} />);
        fireEvent.click(screen.getByLabelText('Mark Alice away from initiative'));
        expect(props.onToggleAway).toHaveBeenCalledWith('Alice');
    });
    it('LAN clients and NPC cards get no toggle (tracker authorship is GM-only)', () => {
        props.isLocalhost = false;
        const { container: lan } = render(<CreatureCard {...props} />);
        expect(lan.querySelector('.away-toggle-btn')).toBeNull();
        props.isLocalhost = true;
        props.creature = { ...base(), name: 'Goblin', type: 'npc' };
        const { container: npc } = render(<CreatureCard {...props} />);
        expect(npc.querySelector('.away-toggle-btn')).toBeNull();
    });
});

describe('TargetSelect excludes away creatures', () => {
    it('present attacker options hide away PCs but keep NPCs', () => {
        const alice = base();
        const bob = base({ name: 'Bob', away: true });
        const goblin = { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 5 };
        props.allCreatures = [alice, bob, goblin];
        render(<CreatureCard {...props} />);
        const select = screen.getByTestId('target-select');
        const options = Array.from(select.querySelectorAll('option')).map(o => o.value).filter(Boolean);
        expect(options).toEqual(['Goblin']);
    });
});

// Owner ruling 2026-11-10 (improve gate-away-condition-add): the manual door
// closes on AWAY rows — the card-level `Add condition, effect…` affordance is
// ABSENT (not a disabled stub), re-appears on Rejoin without a reload, while
// badge-× REMOVAL stays permitted so pre-existing conditions/effects can be
// cleaned off an away card. (Sibling law: EffectAdder.creatures.test.jsx pins
// the candidate-list exclusion; Initiative.effectAdder-away-gate.test.jsx the
// open/apply backstops.)
describe('manual add door gated on away (owner ruling 2026-11-10)', () => {
    const addBtnTitle = 'Add condition, effect, or concentration to Alice';

    it('away player: no Add affordance at all (absent, not a disabled stub)', () => {
        props.creature = base({ away: true, initiative: '' });
        const { container } = render(<CreatureCard {...props} />);
        expect(screen.queryByTitle(addBtnTitle)).toBeNull();
        expect(screen.queryByLabelText(addBtnTitle)).toBeNull();
        expect(container.querySelector('.effect-add-btn')).toBeNull();
    });

    it('away→present (Rejoin) re-renders the affordance without a reload', () => {
        props.creature = base({ away: true, initiative: '' });
        const { rerender } = render(<CreatureCard {...props} />);
        expect(screen.queryByTitle(addBtnTitle)).toBeNull();
        // applyPresenceChanges rejoin face: flag cleared + initiative landed.
        props.creature = base({ initiative: '12' });
        rerender(<CreatureCard {...props} />);
        const btn = screen.getByTitle(addBtnTitle);
        expect(btn).toBeTruthy();
        fireEvent.click(btn);
        expect(props.onOpenEffectAdder).toHaveBeenCalledTimes(1);
        expect(props.onOpenEffectAdder).toHaveBeenCalledWith(props.creature, 'conditions');
    });

    it('badge × on an away card still removes (cleanup lane stays open)', () => {
        const conditions = [{ id: 'c1', label: 'Blinded', dc: 12, ability: 'Wisdom' }];
        props.creature = base({ away: true, initiative: '', conditions });
        render(<CreatureCard {...props} />);
        expect(screen.getByText('Blinded DC 12')).toBeTruthy();
        fireEvent.click(screen.getByTitle('Remove effect'));
        expect(props.onBreakCondition).toHaveBeenCalledWith('Alice', conditions[0]);
    });
});

describe('rejoin tooltip honesty (second-turn anchor law)', () => {
    // FV 2026-11-09 backlog: since 09ff6ef97 second-turn twins rejoin by
    // re-anchoring to the holder's second-turn slot (holder initiative − 10,
    // secondTurnAnchorInitiative in creaturePresence.js), so the Rejoin
    // tooltip must NOT claim the end-of-round slot for them — matching the
    // honest audit copy in createCreatureHandlers.js.
    // Run-CH honesty fix 2026-12-09: the title branches on the SAME anchor
    // computation the rejoin handler uses — the holder's CURRENT initiative on
    // the board decides, not just the presence of a holderName.
    const twin = (over = {}) => base({
        name: 'EvasiveFighter (Second Turn)',
        away: true,
        initiative: '',
        secondTurn: true,
        holderName: 'EvasiveFighter',
        ...over,
    });
    const holder = (initiative) => base({ name: 'EvasiveFighter', initiative });
    const ANCHORED = "Rejoin EvasiveFighter (Second Turn) to the encounter (initiative re-anchors to EvasiveFighter's second-turn slot)";
    const END_OF_ROUND = 'Rejoin EvasiveFighter (Second Turn) to the encounter (initiative lands at the end of the round)';

    // One table, one assertion shape: the tooltip promises the re-anchor ONLY
    // while the anchor resolves; every unresolvable shape (blank/absent/non-
    // numeric holder slot, missing holderName, plain non-twin row) honestly
    // promises the end-of-round law. The plain-row query also pins the
    // away→Rejoin aria-label flip for a normal card.
    it.each([
        ['holder rolled: re-anchor to the second-turn slot', twin(), [holder(15), twin()], ANCHORED],
        ['holder initiative blank: end-of-round law', twin(), [holder(''), twin()], END_OF_ROUND],
        ['holder row absent from the board: end-of-round law', twin(), [base({ name: 'Bob' }), twin()], END_OF_ROUND],
        ['twin without holderName: unresolvable even with a rolled holder', twin({ holderName: undefined }), [holder(15)], END_OF_ROUND],
        ['plain away row (not a twin): end-of-round law', base({ away: true, initiative: '' }), [base({ name: 'Bob', initiative: 8 })], 'Rejoin Alice to the encounter (initiative lands at the end of the round)'],
    ])('away rejoin tooltip — %s', (_label, creature, board, title) => {
        props.creature = creature;
        props.allCreatures = board;
        render(<CreatureCard {...props} />);
        expect(screen.getByLabelText(`Rejoin ${creature.name} to initiative`).title).toBe(title);
    });

    it('title flips live as the holder rolls (SSE-adopted board re-render)', () => {
        props.creature = twin();
        props.allCreatures = [holder(''), twin()];
        const { rerender } = render(<CreatureCard {...props} />);
        expect(screen.getByLabelText('Rejoin EvasiveFighter (Second Turn) to initiative').title)
            .toContain('end of the round');
        // Holder stamps initiative → board re-renders with the rolled row.
        props.allCreatures = [holder(12), twin()];
        rerender(<CreatureCard {...props} />);
        expect(screen.getByLabelText('Rejoin EvasiveFighter (Second Turn) to initiative').title)
            .toBe(ANCHORED);
    });

    it('away twin face only: present twin keeps the Mark-away face', () => {
        // The re-anchor branch is the away face; the Mark-away face is unchanged.
        props.creature = twin({ away: false, initiative: '5' });
        props.allCreatures = [holder(15), props.creature];
        render(<CreatureCard {...props} />);
        expect(screen.getByLabelText('Mark EvasiveFighter (Second Turn) away from initiative').title)
            .toBe('Mark EvasiveFighter (Second Turn) away from the encounter (split party)');
    });
});

// bug-away-card-initiative-input-resurrects-slot: an away row holds NO
// initiative slot — its card's initiative input is read-only even for the GM,
// and the presence-keyed input REMOUNTS on presence flips so the uncontrolled
// defaultValue re-syncs to the store value (wiped '' on split, landed slot on
// rejoin) instead of displaying a stale roll until a page reload.
describe('initiative input presence faces', () => {
    const input = (container) => container.querySelector('[data-testid="initiative-input"]');

    it('away player: disabled for the localhost GM with a rejoin hint', () => {
        props.creature = base({ away: true, initiative: '' });
        const { container } = render(<CreatureCard {...props} />);
        expect(input(container).disabled).toBe(true);
        expect(input(container).title).toContain('away from the party');
    });

    it('presence flips remount the input: split wipes the displayed slot, rejoin lands it', () => {
        props.creature = base({ initiative: '10' });
        const { container, rerender } = render(<CreatureCard {...props} />);
        expect(input(container).value).toBe('10');
        // applyPresenceChanges wiped the slot on split — the remount must show
        // '' instead of the stale '10' until a page reload.
        props.creature = base({ initiative: '', away: true });
        rerender(<CreatureCard {...props} />);
        expect(input(container).value).toBe('');
        // Rejoin lands the end-of-round slot on the same remount face.
        props.creature = base({ initiative: '15' });
        rerender(<CreatureCard {...props} />);
        expect(input(container).value).toBe('15');
        expect(input(container).disabled).toBe(false);
    });
});