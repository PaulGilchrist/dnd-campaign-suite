// @maintained-by-ai 2026-11-28
// CreatureCard's OWN feature badges (the *Badge components in CreatureCard.jsx) —
// removal dispatch per kind. Card-tier law only: WHICH creature's store key the
// card's click routes to, per-card skipSync/echo behavior, and the revert-service
// lanes that must never touch the store.
// NOT owned here (do not duplicate):
//   condition break + concentration break removal → CreatureCard.conditions.test.jsx:121/:178
//   badge rendering faces + remove-affordance census → CreatureCard.badges.test.jsx
//   second-turn holder-removal dispatch → CreatureCard.secondTurnBadges.test.jsx
//   generic ConditionEffectBadges te-removal LAW → ConditionEffectBadges.target-effect-removal.test.jsx
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import * as buffToggle from '../../services/automation/common/buffToggle.js';
import * as automationPassives from '../../services/combat/automation/automationPassives.js';
import { cleanupWildShape } from '../../services/automation/handlers/class-druid/wildShapeCreatureBuilder.js';
import { revertPolymorph } from '../../services/automation/handlers/spells/polymorphService.js';
import { revertAnimalShapes } from '../../services/automation/handlers/spells/animalShapesService.js';
import { revertShapechange } from '../../services/automation/handlers/spells/shapechangeService.js';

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

// Single deterministic source for both store lanes the card reads:
// useRuntimeValue feeds rendering, getRuntimeValue feeds removal handlers.
function setState({ runtime = {}, campaignEffects = [] } = {}) {
    runtimeState.useRuntimeValue.mockImplementation((_campaign, key) =>
        key === 'targetEffects' ? campaignEffects : null);
    runtimeState.getRuntimeValue.mockImplementation((target, key) => {
        if (key === 'targetEffects' && target === 'campaign') return campaignEffects;
        return runtime[`${target}.${key}`] ?? null;
    });
}

// Locate the CreatureBadge remove button ('Remove effect' title contract)
// belonging to the badge with the given label.
function removeBtnFor(label) {
    const badge = screen.getByText(label, { selector: '.creature-badge' });
    return within(badge.parentElement).getByTitle('Remove effect');
}

describe('CreatureCard - badge removal dispatch', () => {
    it('routes transformation badge removals to their revert services (never the store)', () => {
        buffToggle.isBuffActive.mockReturnValue(true);
        setState({
            campaignEffects: [
                { id: 'te-poly', target: 'Alice', effect: 'polymorph' },
                { id: 'te-animal', target: 'Alice', effect: 'animal_shapes' },
                { id: 'te-shape', target: 'Alice', effect: 'shapechange' },
            ],
        });
        render(<CreatureCard {...props} />);

        fireEvent.click(removeBtnFor('Wild Shape'));
        fireEvent.click(removeBtnFor('Polymorph'));
        fireEvent.click(removeBtnFor('Animal Shapes'));
        fireEvent.click(removeBtnFor('Shapechange'));

        expect(cleanupWildShape).toHaveBeenCalledWith('Alice', CAMPAIGN);
        expect(revertPolymorph).toHaveBeenCalledWith('Alice', CAMPAIGN);
        expect(revertAnimalShapes).toHaveBeenCalledWith('Alice', CAMPAIGN);
        expect(revertShapechange).toHaveBeenCalledWith('Alice', CAMPAIGN);
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('filters only its own targetEffect when each campaign-effect badge is removed', () => {
        const reckless = { id: 'te-reckless', target: 'Alice', effect: 'reckless_attack' };
        const sphere = { id: 'te-sphere', target: 'Alice', effect: 'resilient_sphere' };
        const summonBob = { id: 'te-summon-bob', target: 'Alice', effect: 'summoned', source: 'Bob' };
        const summonCarol = { id: 'te-summon-carol', target: 'Alice', effect: 'summoned', source: 'Carol' };
        automationPassives.isResilientSphereActive.mockReturnValue(true);
        automationPassives.getResilientSphereSource.mockReturnValue('Wizard');
        setState({ campaignEffects: [reckless, sphere, summonBob, summonCarol] });
        render(<CreatureCard {...props} />);

        fireEvent.click(removeBtnFor('Reckless Attack'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [sphere, summonBob, summonCarol], CAMPAIGN);
        fireEvent.click(removeBtnFor('Resilient Sphere'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [reckless, summonBob, summonCarol], CAMPAIGN);
        fireEvent.click(removeBtnFor('Summoned (Bob)'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [reckless, sphere, summonCarol], CAMPAIGN);
        fireEvent.click(removeBtnFor('Summoned (Carol)'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [reckless, sphere, summonBob], CAMPAIGN);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(4);
    });

    it('Resilient Sphere removal clears BOTH grant channels — buff mirror and campaign targetEffect (toggle-off defect fix)', () => {
        // Grant (resilientSphereHandler encloseInResilientSphere) writes BOTH
        // Alice.activeBuffs AND campaign targetEffects; isResilientSphereActive
        // reports the barrier from EITHER. A removal that misses the buff
        // mirror leaves the badge and the attack-blocking immunity stuck.
        const bless = { name: 'Bless' };
        const sphereBuff = { name: 'Resilient Sphere', effect: 'resilient_sphere', duration: 'Concentration, up to 1 minute', sourceCharacter: 'Wizard' };
        const sphereTe = { id: 'te-sphere', target: 'Alice', effect: 'resilient_sphere', source: 'Wizard', duration: 'concentration' };
        const hexTe = { id: 'te-hex', target: 'Alice', effect: 'hex', source: 'Zed' };
        automationPassives.isResilientSphereActive.mockReturnValue(true);
        automationPassives.getResilientSphereSource.mockReturnValue('Wizard');
        setState({
            runtime: { 'Alice.activeBuffs': [sphereBuff, bless] },
            campaignEffects: [sphereTe, hexTe],
        });
        render(<CreatureCard {...props} />);

        fireEvent.click(removeBtnFor('Resilient Sphere'));

        // Exactly two writes: each channel's survivor list posted byte-exact
        // around its bystander; nothing else touched.
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Alice', 'activeBuffs', [bless], CAMPAIGN);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [hexTe], CAMPAIGN);
    });

    it('Resilient Sphere removal never echoes an unchanged channel when only one holds the sphere', () => {
        const bless = { name: 'Bless' };
        const sphereBuff = { name: 'Resilient Sphere', effect: 'resilient_sphere', sourceCharacter: 'Wizard' };
        const sphereTe = { id: 'te-sphere', target: 'Alice', effect: 'resilient_sphere', source: 'Wizard', duration: 'concentration' };

        // Buff-only (5e cast left the te already evicted): the untouched
        // campaign list must NOT be re-posted.
        automationPassives.isResilientSphereActive.mockReturnValue(true);
        automationPassives.getResilientSphereSource.mockReturnValue('Wizard');
        setState({ runtime: { 'Alice.activeBuffs': [sphereBuff, bless] }, campaignEffects: [] });
        render(<CreatureCard {...props} />);
        fireEvent.click(removeBtnFor('Resilient Sphere'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Alice', 'activeBuffs', [bless], CAMPAIGN);

        // te-only (GM manual add via EffectAdder): the buffs lane stays silent.
        runtimeState.setRuntimeValue.mockClear();
        const zara = { ...alice, name: 'Zara' };
        setState({ runtime: { 'Zara.activeBuffs': [] }, campaignEffects: [{ ...sphereTe, target: 'Zara' }] });
        render(<CreatureCard {...props} creature={zara} allCreatures={[alice, zara]} />);
        // Both mounted cards show a 'Resilient Sphere' badge (Alice's from the
        // buff, Zara's from the te) — the last one is Zara's card.
        const zaraBadge = screen.getAllByText('Resilient Sphere', { selector: '.creature-badge' }).at(-1);
        fireEvent.click(within(zaraBadge.parentElement).getByTitle('Remove effect'));
        // Drain-to-evict: the last te row DELETEs the key — zero POSTs.
        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledTimes(1);
        expect(runtimeState.deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', CAMPAIGN);
    });

    it('routes per-owner store removals to the exact key with filtered value retained around it', () => {
        const bless = { name: 'Bless' };
        const deathWard = { name: 'Death Ward', effect: 'death_ward', sourceCharacter: 'Bob' };
        setState({
            runtime: {
                'Alice.wrathOfTheSeaActive': true,
                'Alice.activeBuffs': [deathWard, bless],
                'Druid.naturesSanctuaryActive': true,
                'Druid.naturesSanctuaryCreatures': ['Alice', 'Bob'],
                'Druid.naturesSanctuaryResistance': 'Fire',
                'Ranger.concentration': { spell: "Hunter's Mark", target: 'Alice' },
            },
        });
        render(<CreatureCard {...props} allCreatures={[
            alice,
            { name: 'Ranger', type: 'player', concentration: { spell: "Hunter's Mark", target: 'Alice' } },
            { name: 'Druid', type: 'player' },
        ]} />);

        fireEvent.click(removeBtnFor("Hunter's Mark"));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Ranger', 'concentration', null, CAMPAIGN);
        fireEvent.click(removeBtnFor('Wrath of the Sea'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Alice', 'wrathOfTheSeaActive', false, CAMPAIGN);
        fireEvent.click(removeBtnFor('Sanctuary'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Druid', 'naturesSanctuaryCreatures', ['Bob'], CAMPAIGN);
        fireEvent.click(removeBtnFor('Death Ward'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Alice', 'activeBuffs', [bless], CAMPAIGN);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(4);
    });

    it('clears Starry Form via activeBuffs filter plus targetEffects filter posted with skipSync=true, and never echoes an unchanged list', () => {
        const bless = { name: 'Bless' };
        const zara = { ...alice, name: 'Zara' };
        const starryTe = { id: 'te-starry', target: 'Alice', effect: 'starry_form', source: 'Alice' };
        const hexTe = { id: 'te-hex', target: 'Alice', effect: 'hex', source: 'Zed' };
        setState({
            runtime: {
                'Alice.activeBuffs': [{ name: 'Starry Form', constellation: 'Chalice' }, bless],
                'Zara.activeBuffs': [{ name: 'Starry Form', constellation: 'Bow' }],
            },
            campaignEffects: [starryTe, hexTe],
        });
        render(<CreatureCard {...props} />);
        render(<CreatureCard {...props} creature={zara} allCreatures={[alice, zara]} />);

        // Alice's lane: her source-matched te is evicted byte-exactly around the
        // hex bystander, posted skipSync=true (SSE-echo suppression is card-tier).
        fireEvent.click(removeBtnFor('Starry Form - Chalice'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Alice', 'activeBuffs', [bless], CAMPAIGN);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [hexTe], CAMPAIGN, true);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(2);

        // Zara's lane: the only starry_form te is sourced to Alice (colliding
        // bystander) — her buffs still clear, but the unchanged campaign list
        // must NOT be re-posted.
        runtimeState.setRuntimeValue.mockClear();
        fireEvent.click(removeBtnFor('Starry Form - Bow'));
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith('Zara', 'activeBuffs', [], CAMPAIGN);
    });

    it("does not clobber the caster's concentration when Hunter's Mark is no longer on the stack", () => {
        setState({ runtime: { 'Ranger.concentration': { spell: 'Hex', target: 'Alice' } } });
        render(<CreatureCard {...props} allCreatures={[
            alice,
            { name: 'Ranger', type: 'player', concentration: { spell: "Hunter's Mark", target: 'Alice' } },
        ]} />);

        fireEvent.click(removeBtnFor("Hunter's Mark"));

        expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    });

    it('renders feature badges with zero remove affordances for non-localhost clients', () => {
        setState({
            runtime: {
                'Alice.wrathOfTheSeaActive': true,
                'Alice.activeBuffs': [{ name: 'Death Ward', effect: 'death_ward' }],
                'Ranger.concentration': { spell: "Hunter's Mark", target: 'Alice' },
            },
            campaignEffects: [{ id: 'te-reckless', target: 'Alice', effect: 'reckless_attack' }],
        });
        render(<CreatureCard {...props} isLocalhost={false} allCreatures={[
            alice,
            { name: 'Ranger', type: 'player', concentration: { spell: "Hunter's Mark", target: 'Alice' } },
        ]} />);

        // Badges still render (gate is the × affordance, not the badge face)...
        expect(screen.getByText("Hunter's Mark", { selector: '.creature-badge' })).toBeInTheDocument();
        expect(screen.getByText('Wrath of the Sea', { selector: '.creature-badge' })).toBeInTheDocument();
        expect(screen.getByText('Reckless Attack', { selector: '.creature-badge' })).toBeInTheDocument();
        expect(screen.getByText('Death Ward', { selector: '.creature-badge' })).toBeInTheDocument();
        // ...but zero remove affordances across every card-tier store lane
        // (title is the CreatureBadge contract, per the AGENTS duplicate-title gotcha).
        expect(screen.queryAllByTitle('Remove effect')).toHaveLength(0);
    });
});
