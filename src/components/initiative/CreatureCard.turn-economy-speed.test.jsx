// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Lane: CreatureCard → TurnEconomyStrip WIRING (speed denominator + gmMovement
// derivation). (bug-movement-budget-caps-all-movers-at-30, display face.)
//
// Regression pin: the per-card strip received speedFeet={creature.speed}, but
// combatSummary rows carried NO speed key for players (mount-merged minimal
// rows) NOR for EB-joined monsters, so every card readout fell to the 30 ft
// default — witnessed live as Wolf "0/30 ft" (authored 40) and a Speedy-buffed
// EF card "30/30 ft" beside the honest header strip "30/40 ft". The card now
// resolves through the shared resolveSpeedFeet, so the card denominator equals
// the header denominator for the same creature.
//
// Owned HERE (card-side glue only):
//   - row speed → holder sheet → 30 default resolution reaching the strip
//   - effectSubjectName (holder) remap for (Second Turn) twins
//   - gmMovement derivation: non-player rows get the GM advisory, player rows
//     stay plain (the visible "(GM-driven)" hint renders only when the card
//     passed gmMovement — TurnEconomyStrip.jsx gate `gmMovement && showGmHint`)
// NOT owned (cited, covered elsewhere):
//   - resolveSpeedFeet / monsterSpeedToFeet priority logic →
//     src/services/combat/turnState.speed-resolution.test.js
//   - strip render contract (gating, speedFeet forwarding, 30-default byte) →
//     TurnEconomyStrip.test.jsx
//   - advisory title/aria-label/hint bytes → TurnEconomyStrip.gm-advisory.test.jsx
//   - holder turnState key remap (strip side) → TurnEconomyStrip.second-turn.test.jsx
//
// Mock block mirrored from CreatureCard.conditions.test.jsx (TurnEconomyStrip
// stays REAL — it is the lane under test).
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CreatureCard from './CreatureCard.jsx';

vi.mock('../common/AvatarImage.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`avatar-${name}`}>{name?.charAt(0)}</div>),
}));

vi.mock('../common/MonsterNameAutocomplete.jsx', () => ({
    default: vi.fn(({ value }) => <div data-testid="monster-autocomplete">{value}</div>),
}));

vi.mock('./NpcAvatar.jsx', () => ({
    default: vi.fn(({ name }) => <div data-testid={`npc-avatar-${name}`} />),
}));

vi.mock('./CreatureHp.jsx', () => ({
    default: vi.fn(({ creature }) => <div data-testid={`creature-hp-${creature.name}`} />),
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

// Only CreatureCard (and its unmocked child TurnEconomyStrip) import from here.
// 'campaign' store reads: enforcement ON (the strip's render gate) + a fresh
// movement-used turnState so the denominator is the whole story.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn((_characterKey, key) => {
        if (key === 'enforcement') return { mode: 'on', movementBudget: true };
        if (key === 'turnState') return { EvasiveFighter: { movementUsedFeet: 0 } };
        return null;
    }),
    getRuntimeValue: vi.fn(() => undefined),
    setRuntimeValue: vi.fn(),
}));

const baseProps = (creature, extra = {}) => ({
    creature,
    isActive: false,
    isLocalhost: true,
    campaignNpcs: [],
    overlays: [],
    allCreatures: [creature],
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
    ...extra,
});

const efRow = {
    name: 'EvasiveFighter',
    type: 'player',
    currentHp: 20,
    maxHp: 20,
    initiative: 14,
    targetName: '',
    conditions: [],
    concentration: null,
};

// The movement-segment badge inside a named creature's economy strip.
const movementBadge = (name) => {
    const strip = screen.getByLabelText(`Turn economy for ${name}`);
    return Array.from(strip.querySelectorAll('.creature-badge')).find((b) => /\d+\/\d+ ft/.test(b.textContent));
};

describe('CreatureCard — economy-strip wiring (movement denominator + GM advisory)', () => {
    beforeEach(() => vi.clearAllMocks());

    it('player card: denominator = the sheet computedStats.speed the header strip shows (40, not 30); player face carries no GM advisory', () => {
        render(<CreatureCard {...baseProps(efRow, {
            characters: [{ name: 'EvasiveFighter', computedStats: { speed: 40 } }],
        })} />);
        const badge = movementBadge('EvasiveFighter');
        expect(badge.textContent.trim()).toBe('0/40 ft');
        // gmMovement stays false for player rows: no advisory aria-label and
        // no visible hint on the player face (the remaining-ft copy lanes are
        // byte-pinned in TurnEconomyStrip.gm-advisory.test.jsx).
        expect(badge.getAttribute('aria-label')).toBeNull();
        expect(badge.querySelector('.turn-economy-gm-hint')).toBeNull();
    });

    it.each`
        reason                                              | speed       | expected
        ${'EB-joined monster: join-stamped row speed flows'} | ${40}       | ${'0/40 ft (GM-driven)'}
        ${'bare +NPC placeholder: honest 30 ft default'}     | ${undefined} | ${'0/30 ft (GM-driven)'}
    `('NPC card, $reason → $expected', ({ speed, expected }) => {
        const wolf = { ...efRow, name: 'Wolf', type: 'npc', speed };
        render(<CreatureCard {...baseProps(wolf, { allCreatures: [wolf] })} />);
        const badge = movementBadge('Wolf');
        expect(badge.textContent.trim()).toBe(expected);
        // The "(GM-driven)" hint renders only when the card passed gmMovement
        // (non-player rows derive it; player rows do not) — same gate covers
        // the title/aria advisory bytes pinned in the strip's own lane.
        expect(badge.querySelector('.turn-economy-gm-hint')?.textContent).toBe('(GM-driven)');
    });

    it('(Second Turn) twin: display keeps the twin name, denominator resolves through the HOLDER sheet', () => {
        const twin = { ...efRow, name: 'EvasiveFighter (Second Turn)', secondTurn: true, holderName: 'EvasiveFighter' };
        render(<CreatureCard {...baseProps(twin, {
            allCreatures: [efRow, twin],
            characters: [{ name: 'EvasiveFighter', computedStats: { speed: 40 } }],
        })} />);
        const badge = movementBadge('EvasiveFighter (Second Turn)');
        expect(badge.textContent.trim()).toBe('0/40 ft');
    });
});
