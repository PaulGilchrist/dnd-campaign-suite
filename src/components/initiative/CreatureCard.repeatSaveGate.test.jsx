// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE: CreatureCard.repeatSaveGate — the initiative card's manual-click GATE
// face for BOTH repeat-save lanes (owner ruling 2026-12-18 B/D + fixpass
// B6-4 2026-12-20 Hold): a condition badge stamped with the B/D 'repeatSave'
// marker (BlindnessDeafnessModal) or the Hold 'holdRepeatSave' marker
// (holdMonsterHandler) is clickable ONLY while the creature is the ACTIVE
// combatant; the click-time cadence (once-per-turn round latch + honest
// refusal row) rides dispatchGatedRepeatSaveClick — the REAL service runs
// here, its store/combat/log collaborators are mocked. Marker-keyed cases are
// parameterized below; the refusal row must name the feature DERIVED from the
// gating marker (AUTO-WAVE C10 — pre-fix the row hardcoded B/D, so a Hold
// refusal named the wrong spell). Owned ELSEWHERE, not duplicated here:
// latch/reopen semantics + hasRepeatSaveMarker predicate + the caller-supplied
// featureName contract → blindnessDeafnessService.test.js; the ungated no-DC
// face → CreatureCard.noDcBadgeClick.test.jsx; the meta-null unmarked lane →
// CreatureCard.conditions.test.jsx (this file pins the PRODUCTION unmarked
// shape: meta present with the {dc, ability} stamp but NO marker).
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

// The two gating markers, one shared click-gate shape (fixpass B6-4): the
// B/D 'repeatSave' marker (#793 template) and the Hold 'holdRepeatSave'
// marker (holdMonsterHandler owns the constant). featureName is what the
// refusal row MUST name — derived from the marker, never hardcoded.
const MARKER_CASES = [
    {
        label: 'B/D repeatSave',
        metaKey: 'blinded',
        condition: { id: 'c1', key: 'blinded', label: 'Blinded', dc: 14, ability: 'CON' },
        badgeText: 'Blinded DC 14',
        markerMeta: { dc: 14, ability: 'CON', repeatSave: { source: 'Witch1', featureName: 'Blindness/Deafness' } },
        latchKey: 'Alice::_bdRepeatSave_blinded_usedRound',
        refusalFeature: 'Blindness/Deafness',
    },
    {
        label: 'Hold holdRepeatSave',
        metaKey: 'paralyzed',
        condition: { id: 'h1', key: 'paralyzed', label: 'Paralyzed', dc: 15, ability: 'WIS' },
        badgeText: 'Paralyzed DC 15',
        markerMeta: { dc: 15, ability: 'WIS', holdRepeatSave: { source: 'Mage1', featureName: 'Hold Monster' } },
        latchKey: 'Alice::_bdRepeatSave_paralyzed_usedRound',
        refusalFeature: 'Hold Monster',
    },
];

describe('CreatureCard - repeat-save click gate (B/D + Hold markers)', () => {
    const makeCreature = (condition) => ({
        name: 'Alice',
        type: 'player',
        currentHp: 20,
        maxHp: 20,
        initiative: 14,
        targetName: '',
        conditions: [condition],
        concentration: null,
    });

    const makeProps = (creature) => ({
        creature,
        isActive: false,
        isLocalhost: true,
        campaignNpcs: [],
        overlays: [],
        allCreatures: [creature],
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
    });

    beforeEach(() => {
        vi.clearAllMocks();
        metaStore = null;
        latchStore = {};
        mockRound = 3;
        mockCombatSummary = { activeCreatureName: null };
    });

    it.each(MARKER_CASES)('$label marker: badge renders as an INERT span outside the holder\'s active turn — the click never dispatches', ({ metaKey, markerMeta, condition, badgeText, latchKey }) => {
        metaStore = { [metaKey]: markerMeta };
        mockCombatSummary = { activeCreatureName: 'Someone Else' };
        const props = makeProps(makeCreature(condition));
        render(<CreatureCard {...props} />);

        const badge = screen.getByText(badgeText);
        // The no-DC inert idiom: no onClick ⇒ CreatureBadge renders a span.
        expect(badge.tagName).toBe('SPAN');
        fireEvent.click(badge);
        expect(props.onRollConditionSave).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(latchStore[latchKey]).toBeUndefined();
    });

    it.each(MARKER_CASES)('$label marker: first click inside the holder\'s active turn dispatches the save + CONSUMES the once-per-turn round latch; a second click the same round is refused with one honest row naming the feature', ({ metaKey, markerMeta, condition, badgeText, latchKey, refusalFeature }) => {
        metaStore = { [metaKey]: markerMeta };
        mockCombatSummary = { activeCreatureName: 'Alice' };
        const creature = makeCreature(condition);
        const props = makeProps(creature);
        render(<CreatureCard {...props} isActive />);

        const badge = screen.getByText(badgeText);
        expect(badge.tagName).toBe('BUTTON');
        fireEvent.click(badge);

        // First click: the gated dispatch runs the save and stamps the latch.
        expect(props.onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(props.onRollConditionSave).toHaveBeenCalledWith('Alice', condition);
        expect(latchStore[latchKey]).toEqual({ round: 3, activeCreature: 'Alice' });
        expect(addEntry).not.toHaveBeenCalled();

        // Second click, same round: the consumed latch refuses — no second
        // dispatch, exactly one honest refusal row. The row must name the
        // feature DERIVED from the gating marker (AUTO-WAVE C10: pre-fix the
        // row hardcoded 'Blindness/Deafness', so a Hold refusal named the
        // wrong spell).
        fireEvent.click(badge);
        expect(props.onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'repeat_save_click_refused',
            characterName: 'Alice',
            description: expect.stringContaining(`${refusalFeature} repeat-save click refused`),
        }));
    });

    it('leaves an UNMARKED badge (meta present with the {dc, ability} stamp, no marker) ungated even outside the active turn — the gate never over-triggers on mere meta presence', () => {
        metaStore = { blinded: { dc: 14, ability: 'CON' } }; // no repeatSave/holdRepeatSave marker
        mockCombatSummary = { activeCreatureName: 'Someone Else' };
        const condition = { id: 'c1', key: 'blinded', label: 'Blinded', dc: 14, ability: 'CON' };
        const props = makeProps(makeCreature(condition));
        render(<CreatureCard {...props} />);

        const badge = screen.getByText('Blinded DC 14');
        expect(badge.tagName).toBe('BUTTON');
        fireEvent.click(badge);

        expect(props.onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(props.onRollConditionSave).toHaveBeenCalledWith('Alice', condition);
        expect(latchStore['Alice::_bdRepeatSave_blinded_usedRound']).toBeUndefined();
        expect(addEntry).not.toHaveBeenCalled();
    });
});