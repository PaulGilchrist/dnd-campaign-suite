// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// CreatureCard's OWN badge render census — WHICH badges appear (exact ordered
// label list), HOW MANY, and the tone-tier assignment law (semantic tier
// clauses + partition counts, never full-byte className serialization, per
// the #2131/#2251 registry-fallback precedent).
// Owned here (card-render census lane):
//   full localhost census: exact ordered label array via getAllByTestId('creature-badge'),
//     tier partition (every badge carries exactly one effect-* tier), named
//     discriminators (invisible→buff exception, summoned own-tier, debuff lanes),
//     tooltip clauses that carry lane data shown nowhere else, remove-affordance count
//   gate-decoy zero state with a live canary (wrong sanctuary list, wrong
//     concentration spell, buffs missing their gate byte, other-target te)
//   player-only gating (Majesty, Wrath of the Sea stay hidden on NPC cards)
// NOT owned here (do not duplicate):
//   removal dispatch payloads + non-localhost zero remove affordances → CreatureCard.badgeRemoval.test.jsx (#2252)
//   badge-GATE (showBadge) + card state classes → CreatureCard.rendering.test.jsx (#2212)
//   condition break-click dispatch + non-ST own-name concentration-× →
//     CreatureCard.conditions.test.jsx; the ST holder-concentration break leg →
//     CreatureCard.secondTurnBadges.test.jsx
//   ConditionEffectBadges-hosted te badges + resolveEffectTone tier folding →
//     ConditionEffectBadges.* family + conditionDisplay.test.js
//   te keys vs registry census → #2200 family (card-hosted badges are static
//     components here, not registry rows)
//   second-turn holder display parity → CreatureCard.secondTurnBadges.test.jsx
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import * as buffToggle from '../../services/automation/common/buffToggle.js';
import * as automationPassives from '../../services/combat/automation/automationPassives.js';
import * as majesty from '../../services/combat/auras/unbreakableMajesty.js';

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

// Stub keeps the panel lane out of the card-hosted census; the real host and
// its tiers are owned by the ConditionEffectBadges.* family.
vi.mock('./ConditionEffectBadges.jsx', () => ({
    default: vi.fn(({ conditions, targetEffects, creatureName }) => {
        const children = [];
        (conditions || []).forEach(c => children.push(<span key={c.id} data-testid={`effect-condition-${c.id}`}>{c.label}</span>));
        (targetEffects || []).forEach(te => children.push(<span key={te.id} data-testid={`effect-target-${te.id}`}>{te.effect}</span>));
        return <div data-testid={`condition-effects-${creatureName}`}>{children}</div>;
    }),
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

vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(() => false),
    getResilientSphereSource: vi.fn(() => null),
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(() => 0),
    clearUnbreakableMajesty: vi.fn(),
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
    majesty.isUnbreakableMajestyActive.mockReturnValue(false);
    majesty.getUnbreakableMajestySaveDc.mockReturnValue(0);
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

// Single argument-keyed source for both store lanes the card reads (mirrors
// badgeRemoval's exemplar): useRuntimeValue feeds rendering, getRuntimeValue
// feeds lookup helpers, so census counts stay falsifiable against one fixture.
function setState({ runtime = {}, campaignEffects = [] } = {}) {
    runtimeState.useRuntimeValue.mockImplementation((_campaign, key) =>
        key === 'targetEffects' ? campaignEffects : null);
    runtimeState.getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'targetEffects' && target === 'campaign') return campaignEffects;
        return runtime[`${target}.${key}`] ?? null;
    });
}

// Card-hosted badge census: real CreatureBadges (data-testid='creature-badge')
// in DOM order. The mocked panel stub and the gated-off TurnEconomyStrip add
// none, so this is exactly the card's own feature/condition badges.
function badgeLabels() {
    const badges = screen.getAllByTestId('creature-badge');
    return {
        badges,
        labels: badges.map(el => el.textContent.trim()),
        tiers: badges.map(el => [...el.classList].find(cls => cls.startsWith('effect-'))),
    };
}

describe('CreatureCard - badge render census', () => {
    it('renders every card-hosted badge lane in DOM order when every gate is live (localhost player)', () => {
        buffToggle.isBuffActive.mockReturnValue(true);
        automationPassives.isResilientSphereActive.mockReturnValue(true);
        automationPassives.getResilientSphereSource.mockReturnValue('Zed');
        majesty.isUnbreakableMajestyActive.mockReturnValue(true);
        majesty.getUnbreakableMajestySaveDc.mockReturnValue(18);
        setState({
            runtime: {
                'Alice.wrathOfTheSeaActive': true,
                'Alice.activeBuffs': [
                    { name: 'Starry Form', effect: 'starry_form', constellation: 'Archer' },
                    { name: 'Death Ward', effect: 'death_ward', sourceCharacter: 'Bob' },
                ],
                'Druid.naturesSanctuaryActive': true,
                'Druid.naturesSanctuaryCreatures': ['Alice'],
                'Druid.naturesSanctuaryResistance': 'Fire',
            },
            campaignEffects: [
                { id: 'te-poly', target: 'Alice', effect: 'polymorph' },
                { id: 'te-animal', target: 'Alice', effect: 'animal_shapes' },
                { id: 'te-shape', target: 'Alice', effect: 'shapechange' },
                { id: 'te-reckless', target: 'Alice', effect: 'reckless_attack' },
                { id: 'te-summon-alice', target: 'Alice', effect: 'summoned', source: 'Alice' },
                { id: 'te-summon-void', target: 'Alice', effect: 'summoned', source: null },
            ],
        });
        const carded = {
            ...alice,
            conditions: [
                { id: 'c1', key: 'prone', label: 'Prone', dc: 10, ability: 'str' },
                { id: 'c2', key: 'invisible', label: 'Invisible' },
            ],
            concentration: { spell: 'Fly', dc: 12 },
        };
        render(<CreatureCard {...props} creature={carded} allCreatures={[
            carded,
            { name: 'Ranger', type: 'player', concentration: { spell: "Hunter's Mark", target: 'Alice' } },
            { name: 'Druid', type: 'player' },
        ]} />);

        // Exact render census: which badges, in which order (count pinned by
        // the same array).
        const { badges, labels, tiers } = badgeLabels();
        expect(labels).toEqual([
            'Prone DC 10',
            'Invisible',
            'Fly DC 12',
            "Hunter's Mark",
            'Majesty DC 18',
            'Wild Shape',
            'Polymorph',
            'Animal Shapes',
            'Shapechange',
            'Starry Form - Archer',
            'Wrath of the Sea',
            'Sanctuary',
            'Reckless Attack',
            'Summoned (Alice)',
            'Summoned',
            'Death Ward',
            'Resilient Sphere',
        ]);

        // Tier partition: every badge carries exactly one effect-* tier and
        // the tier census matches the fixture's buff/debuff/neutral/condition/
        // summoned lanes — a mis-tiered badge shifts a count.
        expect(tiers.filter(Boolean)).toHaveLength(17);
        expect(tiers.filter(t => t === 'effect-condition')).toHaveLength(1);
        expect(tiers.filter(t => t === 'effect-neutral')).toHaveLength(2);
        expect(tiers.filter(t => t === 'effect-debuff')).toHaveLength(2);
        expect(tiers.filter(t => t === 'effect-summoned')).toHaveLength(2);
        expect(tiers.filter(t => t === 'effect-buff')).toHaveLength(10);
        // Named discriminators for the branches the counts alone can't place.
        const tierOf = label => tiers[labels.indexOf(label)];
        expect(tierOf('Prone DC 10')).toBe('effect-condition');
        expect(tierOf('Invisible')).toBe('effect-buff'); // invisible exception
        expect(tierOf('Reckless Attack')).toBe('effect-debuff');
        expect(tierOf('Resilient Sphere')).toBe('effect-debuff');
        expect(tierOf('Summoned (Alice)')).toBe('effect-summoned');

        // Every badge on a localhost card carries exactly one remove
        // affordance (dispatch payloads owned by badgeRemoval #2252; here
        // only presence is pinned). 'Remove effect' titles exist nowhere else
        // on this player card.
        expect(screen.queryAllByTitle('Remove effect')).toHaveLength(17);

        // Dynamic tooltip clauses carry lane data shown nowhere else on the card.
        expect(screen.getByText("Hunter's Mark", { selector: '.creature-badge' }).getAttribute('title')).toContain('Marked by Ranger');
        const sanctuaryTip = screen.getByText('Sanctuary', { selector: '.creature-badge' }).getAttribute('title');
        expect(sanctuaryTip).toContain('Fire resistance');
        expect(sanctuaryTip).toContain('Protected by Druid');
        // Non-vacuity: the census lane itself renders real interactive badges.
        expect(badges[0].tagName).toBe('BUTTON');
    });

    it('renders only the live canary amid gate decoys — wrong sanctuary list, wrong concentration spell, buffs missing their gate bytes, other-target targetEffects', () => {
        setState({
            runtime: {
                'Druid.naturesSanctuaryActive': true,
                'Druid.naturesSanctuaryCreatures': ['Bob'],
                'Alice.activeBuffs': [
                    { name: 'Death Ward' },
                    { name: 'Starry Form' },
                ],
            },
            campaignEffects: [
                { id: 'te-reckless-live', target: 'Alice', effect: 'reckless_attack' },
                { id: 'te-summon-bob', target: 'Bob', effect: 'summoned', source: 'Alice' },
                { id: 'te-reckless-bob', target: 'Bob', effect: 'reckless_attack' },
                { id: 'te-poly-bob', target: 'Bob', effect: 'polymorph' },
            ],
        });
        render(<CreatureCard {...props} allCreatures={[
            alice,
            { name: 'Ranger', type: 'player', concentration: { spell: 'Hex', target: 'Alice' } },
            { name: 'Druid', type: 'player' },
            { name: 'Bob', type: 'npc' },
        ]} />);

        // Canary (Alice-targeted reckless) proves the store wiring is live, so
        // the decoy-zero assertion cannot pass on dead plumbing.
        expect(badgeLabels().labels).toEqual(['Reckless Attack']);
        expect(screen.queryAllByTitle('Remove effect')).toHaveLength(1);
    });

    it('keeps player-gated badges (Majesty, Wrath of the Sea) hidden on NPC cards even when their state is live', () => {
        majesty.isUnbreakableMajestyActive.mockReturnValue(true);
        setState({
            runtime: { 'Goblin.wrathOfTheSeaActive': true },
            campaignEffects: [{ id: 'te-reckless-gob', target: 'Goblin', effect: 'reckless_attack' }],
        });
        const goblin = { ...alice, name: 'Goblin', type: 'npc' };
        render(<CreatureCard {...props} creature={goblin} allCreatures={[goblin]} />);

        // Canary te badge renders on the NPC card (te lanes are not
        // type-gated), so the two absences below are the type law, not a
        // dead render.
        expect(badgeLabels().labels).toEqual(['Reckless Attack']);
        expect(screen.queryByText(/Majesty DC/)).not.toBeInTheDocument();
        expect(screen.queryByText('Wrath of the Sea')).not.toBeInTheDocument();
    });
});
