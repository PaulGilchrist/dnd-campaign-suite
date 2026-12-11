// @maintained-by-ai 2026-12-11
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';
import { getEffectDefinition } from '../../services/combat/conditions/targetEffectDefinitions.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn((_name, _key, _campaign) => null),
    setRuntimeValue: vi.fn(),
}));

// Isolate the aura-spec lane: badge presence here is driven purely by the
// targetEffects array, not by derived condition aggregation (owned by
// ConditionEffectBadges.test.jsx).
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({})),
}));

const CREATURE_NAME = 'Alice';
const CAMPAIGN_NAME = 'test-campaign';

// This lane's distinct aura/protection targetEffect keys. Expected label,
// icon and cls bytes are read from the registry via getEffectDefinition —
// never re-typed here.
const AURA_EFFECT_KEYS = [
    'globe_barrier',
    'antimagic_field',
    'regenerate',
    'aura_of_life',
    'aura_of_purity',
    'circle_of_power',
    'heroism',
    'holy_aura',
    'protection_from_evil_and_good',
    'protection_from_poison',
];

const auraEffectsFor = (target) =>
    AURA_EFFECT_KEYS.map(effect => ({ target, effect, source: 'Cleric' }));

const badgesElement = (overrides = {}) => (
    <ConditionEffectBadges
        conditions={[]}
        targetEffects={[]}
        creatureName={CREATURE_NAME}
        campaignName={CAMPAIGN_NAME}
        isLocalhost={true}
        {...overrides}
    />
);

function renderBadges({ buffs = [], ...overrides } = {}) {
    getRuntimeValue.mockImplementation((name, key) =>
        name === CREATURE_NAME && key === 'activeBuffs' ? buffs : null
    );
    computeConditionEffects.mockReturnValue({});
    return render(badgesElement(overrides));
}

describe('ConditionEffectBadges - Aura & Protection Badges', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders every aura targetEffect as a registry-byte badge; remove affordances are localhost-only', () => {
        const { rerender } = renderBadges({ targetEffects: auraEffectsFor(CREATURE_NAME) });

        expect(screen.getAllByTestId('creature-badge')).toHaveLength(AURA_EFFECT_KEYS.length);
        expect(screen.getAllByTitle('Remove effect')).toHaveLength(AURA_EFFECT_KEYS.length);

        for (const effect of AURA_EFFECT_KEYS) {
            const def = getEffectDefinition(effect);
            const badge = screen.getByText(def.label);
            expect(badge).toHaveClass('creature-badge', def.cls);
            expect(badge.querySelector('i')).toHaveClass('fa-solid', def.icon);
        }

        // Network clients keep every badge but lose every × — the render-time
        // isLocalhost gate overrides each spec's own removable flag (globe_barrier
        // and antimagic_field hardcode removable: true; the gate still holds).
        rerender(badgesElement({ targetEffects: auraEffectsFor(CREATURE_NAME), isLocalhost: false }));
        expect(screen.getAllByTestId('creature-badge')).toHaveLength(AURA_EFFECT_KEYS.length);
        expect(screen.queryByTitle('Remove effect')).not.toBeInTheDocument();
    });

    it('resolves array-form targets for the protection badges only when they include this creature', () => {
        const { rerender } = renderBadges({
            targetEffects: [
                { target: ['Bob'], effect: 'protection_from_evil_and_good', source: 'Cleric' },
                { target: ['Bob'], effect: 'protection_from_poison', source: 'Cleric' },
            ],
        });
        expect(screen.queryByTestId('creature-badge')).not.toBeInTheDocument();

        rerender(badgesElement({
            targetEffects: [
                { target: [CREATURE_NAME], effect: 'protection_from_evil_and_good', source: 'Cleric' },
                { target: [CREATURE_NAME], effect: 'protection_from_poison', source: 'Cleric' },
            ],
        }));
        expect(screen.getAllByTestId('creature-badge')).toHaveLength(2);
        expect(screen.getByText(getEffectDefinition('protection_from_evil_and_good').label)).toBeInTheDocument();
        expect(screen.getByText(getEffectDefinition('protection_from_poison').label)).toBeInTheDocument();
    });

    // Click-payload pins (eager-capture contract, #820): each onClick closure
    // captures ctx.te.dc into a const at build time, so a later spec
    // reassigning ctx.te (confusion sits AFTER protection_from_poison in
    // BADGE_SPECS) cannot poison the earlier badge's click payload. Mutant
    // kill: a lazified closure would read the stale confusion te (dc 16) at
    // click time instead of poison's dc 13.
    //
    // W17=A regression pin (owner ruling 2026-11-30): the former forcecage
    // reroll-CHA-save seam is retired — Forcecage grants no repeat save, so
    // its badge is click-inert (span face) while its × removal stays live.
    it('keeps each badge click payload pinned to its own te when a later spec reassigns ctx.te, and the Forcecaged badge offers no click', () => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [
                { target: [CREATURE_NAME], effect: 'protection_from_poison', source: 'Cleric', dc: 13 },
                { target: CREATURE_NAME, effect: 'confusion', source: 'Wizard', dc: 16 },
                { target: [CREATURE_NAME], effect: 'forcecage', source: 'Wizard', dc: 19 },
            ],
            onRollConditionSave,
        });

        fireEvent.click(screen.getByText(getEffectDefinition('protection_from_poison').label));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: 'poisoned', label: 'Poisoned', dc: 13, ability: 'con' });

        fireEvent.click(screen.getByText('Confused'));
        expect(onRollConditionSave).toHaveBeenCalledTimes(2);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: 'confused', label: 'Confused', dc: 16, ability: 'wis' });

        // The Forcecaged badge is inert to clicks — it renders as the span
        // face; its × removal lane is pinned in target-effect-removal.test.jsx.
        fireEvent.click(screen.getByText('Forcecaged', { selector: 'span.creature-badge' }));
        expect(onRollConditionSave).toHaveBeenCalledTimes(2);
    });

    it('renders Warding Bond from activeBuffs with exact registry bytes and a remove affordance', () => {
        const def = getEffectDefinition('warding_bond');
        renderBadges({ buffs: [{ name: def.label, effect: 'warding_bond', sourceCharacter: 'Cleric' }] });

        const badge = screen.getByText(def.label);
        expect(badge).toHaveClass('creature-badge', def.cls);
        expect(badge.querySelector('i')).toHaveClass('fa-solid', def.icon);
        // Exactly one badge, exactly one remove — nothing else leaked in.
        expect(screen.getAllByTestId('creature-badge')).toHaveLength(1);
        expect(screen.getAllByTitle('Remove effect')).toHaveLength(1);
    });
});