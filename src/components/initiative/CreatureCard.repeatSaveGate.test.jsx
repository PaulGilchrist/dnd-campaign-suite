// @maintained-by-ai 2026-12-18
// LANE: CreatureCard.repeatSaveGate — the manual-click GATE face for the
// Blindness/Deafness repeat-save lane (owner ruling 2026-12-18, gated file
// :175 leg 2): a repeatSave-marked condition badge (stamped by
// BlindnessDeafnessModal, contract owned by blindnessDeafnessService.js) is
// clickable ONLY while the creature is the ACTIVE combatant; the once-per-turn
// round latch + the honest refusal row ride dispatchGatedRepeatSaveClick (the
// REAL service runs here — its store/combat/log collaborators are mocked).
// Unmarked condition badges keep their ungated lane byte-identical
// (CreatureCard.conditions.test.jsx + noDcBadgeClick.test.jsx own those faces).
// The service-leg pins (consumer, marker predicate, latch semantics) are owned
// by blindnessDeafnessService.test.js — NOT duplicated here.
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

// The runtime store: useRuntimeValue feeds ConditionsSection's reactive
// activeConditionMeta read (the marker gate); get/setRuntimeValue back the
// REAL service's latch read/consume (seedable per test).
let metaStore = null;
let latchStore = {};
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn((_characterKey, key) => {
        if (key === 'targetEffects') return [];
        if (key === 'activeConditionMeta') return metaStore;
        return null;
    }),
    getRuntimeValue: vi.fn((owner, key) => latchStore[`${owner}::${key}`]),
    setRuntimeValue: vi.fn((owner, key, value) => { latchStore[`${owner}::${key}`] = value; }),
}));

// The REAL service's collaborators: combatSummary (isActive at click time),
// the round, the log (refusal rows), and the save-prompt channel (never armed
// by the gate face — mocked so savePrompt.js stays out of the render graph).
let mockCombatSummary = null;
let mockRound = 3;
vi.mock('../../services/encounters/combatData.js', async () => {
    const actual = await vi.importActual('../../services/encounters/combatData.js');
    return {
        ...actual,
        getCombatSummary: vi.fn(() => mockCombatSummary),
        getCurrentCombatRound: vi.fn(() => mockRound),
    };
});
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

import { addEntry } from '../../services/ui/logService.js';

const MARKER_META = {
    blinded: {
        dc: 14,
        ability: 'CON',
        repeatSave: { source: 'Witch1', featureName: 'Blindness/Deafness' },
    },
};

describe('CreatureCard - Blindness/Deafness repeat-save click gate', () => {
    let props;

    const playerCreature = {
        name: 'Alice',
        type: 'player',
        currentHp: 20,
        maxHp: 20,
        initiative: 14,
        targetName: '',
        conditions: [{ id: 'c1', key: 'blinded', label: 'Blinded', dc: 14, ability: 'CON' }],
        concentration: null,
    };

    beforeEach(() => {
        vi.clearAllMocks();
        metaStore = MARKER_META;
        latchStore = {};
        mockRound = 3;
        mockCombatSummary = { activeCreatureName: null };
        props = {
            creature: playerCreature,
            isActive: false,
            isLocalhost: true,
            campaignNpcs: [],
            overlays: [],
            allCreatures: [playerCreature],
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

    it('renders a repeatSave-marked badge as an INERT span outside the holder\'s active turn — the click never dispatches', () => {
        mockCombatSummary = { activeCreatureName: 'Someone Else' };
        render(<CreatureCard {...props} />);

        const badge = screen.getByText('Blinded DC 14');
        // The no-DC inert idiom: no onClick ⇒ CreatureBadge renders a span.
        expect(badge.tagName).toBe('SPAN');
        fireEvent.click(badge);
        expect(props.onRollConditionSave).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('dispatches the gated save inside the holder\'s active turn and CONSUMES the once-per-turn round latch', () => {
        mockCombatSummary = { activeCreatureName: 'Alice' };
        render(<CreatureCard {...props} isActive />);

        const badge = screen.getByText('Blinded DC 14');
        expect(badge.tagName).toBe('BUTTON');
        fireEvent.click(badge);

        expect(props.onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(props.onRollConditionSave).toHaveBeenCalledWith('Alice', playerCreature.conditions[0]);
        expect(latchStore['Alice::_bdRepeatSave_blinded_usedRound']).toEqual({ round: 3, activeCreature: 'Alice' });
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('refuses a SECOND click the same round (latch consumed): no dispatch, one honest refusal row', () => {
        mockCombatSummary = { activeCreatureName: 'Alice' };
        latchStore = { 'Alice::_bdRepeatSave_blinded_usedRound': { round: 3, activeCreature: 'Alice' } };
        render(<CreatureCard {...props} isActive />);

        fireEvent.click(screen.getByText('Blinded DC 14'));

        expect(props.onRollConditionSave).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'repeat_save_click_refused',
            characterName: 'Alice',
            // AUTO-WAVE C10: the B/D refusal row still names Blindness/Deafness.
            description: expect.stringContaining('Blindness/Deafness repeat-save click refused'),
        }));
    });

    it('re-opens the click at the next round (the round latch self-disarms — no cleanup pass)', () => {
        mockCombatSummary = { activeCreatureName: 'Alice' };
        latchStore = { 'Alice::_bdRepeatSave_blinded_usedRound': { round: 2, activeCreature: 'Alice' } }; // previous round
        render(<CreatureCard {...props} isActive />);

        fireEvent.click(screen.getByText('Blinded DC 14'));

        expect(props.onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(latchStore['Alice::_bdRepeatSave_blinded_usedRound']).toEqual({ round: 3, activeCreature: 'Alice' });
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('leaves an UNMARKED condition badge ungated even outside the active turn (existing lane byte-identical)', () => {
        metaStore = { blinded: { dc: 14, ability: 'CON' } }; // no repeatSave marker
        mockCombatSummary = { activeCreatureName: 'Someone Else' };
        render(<CreatureCard {...props} />);

        const badge = screen.getByText('Blinded DC 14');
        expect(badge.tagName).toBe('BUTTON');
        fireEvent.click(badge);

        expect(props.onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(props.onRollConditionSave).toHaveBeenCalledWith('Alice', playerCreature.conditions[0]);
        expect(latchStore['Alice::_bdRepeatSave_blinded_usedRound']).toBeUndefined();
        expect(addEntry).not.toHaveBeenCalled();
    });
});

// fixpass B6-4 (owner ruling 2026-12-20): the Hold turn-end repeat-save lane
// (#793) stamps its OWN holdRepeatSave marker (holdMonsterHandler owns the
// constant) — the manual-retry gate now recognizes it beside the B/D
// 'repeatSave' marker, so the Hold badge-click retry carries the IDENTICAL
// posture the RAW lane's template copy established: inert badge outside the
// holder's own turn, once-per-turn latch + honest refusal row at click time.
describe('CreatureCard - Hold repeat-save click gate (fixpass B6-4)', () => {
    const HELD_META = {
        paralyzed: {
            dc: 15,
            ability: 'WIS',
            holdRepeatSave: { source: 'Mage1', featureName: 'Hold Monster' },
        },
    };
    const heldCreature = {
        name: 'Alice',
        type: 'player',
        currentHp: 20,
        maxHp: 20,
        initiative: 14,
        targetName: '',
        conditions: [{ id: 'h1', key: 'paralyzed', label: 'Paralyzed', dc: 15, ability: 'WIS' }],
        concentration: null,
    };
    let props;

    beforeEach(() => {
        vi.clearAllMocks();
        metaStore = HELD_META;
        latchStore = {};
        mockRound = 3;
        mockCombatSummary = { activeCreatureName: null };
        props = {
            creature: heldCreature,
            isActive: false,
            isLocalhost: true,
            campaignNpcs: [],
            overlays: [],
            allCreatures: [heldCreature],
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

    it('renders a holdRepeatSave-marked badge as an INERT span outside the holder\'s active turn — the click never dispatches', () => {
        mockCombatSummary = { activeCreatureName: 'Someone Else' };
        render(<CreatureCard {...props} />);

        const badge = screen.getByText('Paralyzed DC 15');
        // The no-DC inert idiom: no onClick ⇒ CreatureBadge renders a span.
        expect(badge.tagName).toBe('SPAN');
        fireEvent.click(badge);
        expect(props.onRollConditionSave).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(latchStore['Alice::_bdRepeatSave_paralyzed_usedRound']).toBeUndefined();
    });

    it('dispatches the gated Hold retry inside the holder\'s active turn and CONSUMES the once-per-turn round latch', () => {
        mockCombatSummary = { activeCreatureName: 'Alice' };
        render(<CreatureCard {...props} isActive />);

        const badge = screen.getByText('Paralyzed DC 15');
        expect(badge.tagName).toBe('BUTTON');
        fireEvent.click(badge);

        expect(props.onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(props.onRollConditionSave).toHaveBeenCalledWith('Alice', heldCreature.conditions[0]);
        expect(latchStore['Alice::_bdRepeatSave_paralyzed_usedRound']).toEqual({ round: 3, activeCreature: 'Alice' });
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('refuses a SECOND Hold retry click the same round (latch consumed): no dispatch, one honest refusal row', () => {
        mockCombatSummary = { activeCreatureName: 'Alice' };
        latchStore = { 'Alice::_bdRepeatSave_paralyzed_usedRound': { round: 3, activeCreature: 'Alice' } };
        render(<CreatureCard {...props} isActive />);

        fireEvent.click(screen.getByText('Paralyzed DC 15'));

        expect(props.onRollConditionSave).not.toHaveBeenCalled();
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'repeat_save_click_refused',
            characterName: 'Alice',
            // AUTO-WAVE C10 regression: the Hold refusal names HOLD — the
            // pre-fix hardcoded row said 'Blindness/Deafness' (wrong spell).
            description: expect.stringContaining('Hold Monster repeat-save click refused'),
        }));
    });
});
