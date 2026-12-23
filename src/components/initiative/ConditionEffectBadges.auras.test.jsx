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

    // W17=A regression pin (owner ruling 2026-11-30): the former forcecage
    // reroll-CHA-save seam is retired — Forcecage grants no repeat save, so
    // its badge is click-inert (span face) while its × removal stays live.
    //
    // fixpass #1025 (adjudication cluster #19, book-first 2026-12-21):
    // Protection from Poison JOINS that inert shape — the spell imposes NO
    // saving throw in either edition (PHB'14 p.270 / PHB'24 p.310; D&D
    // Beyond "Attack/Save: None" ×2), so its former poisoned-CON-reroll
    // affordance is retired; the badge is click-inert while its × removal
    // stays live. The fixture keeps poison's FOREIGN dc 13 to falsify a
    // regression: a re-added dc-gated offer would dispatch 13. The #820
    // eager-capture contract keeps its live face in this fixture — the
    // Confused badge's closure captures its OWN te's dc (16) at build time,
    // never a later spec's (confusion sits AFTER poison in BADGE_SPECS).
    it('pins the Confused badge click payload to its own te, while the Protection from Poison and Forcecaged badges offer no click', () => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [
                { target: [CREATURE_NAME], effect: 'protection_from_poison', source: 'Cleric', dc: 13 },
                { target: CREATURE_NAME, effect: 'confusion', source: 'Wizard', dc: 16 },
                { target: [CREATURE_NAME], effect: 'forcecage', source: 'Wizard', dc: 19 },
            ],
            onRollConditionSave,
        });

        // #1025: the PFP badge is inert to clicks — span face, zero dispatch
        // (the retired CON-reroll offer stays dead even with foreign dc 13
        // present on the row).
        const pfpBadge = screen.getByText(getEffectDefinition('protection_from_poison').label, { selector: 'span.creature-badge' });
        expect(screen.queryByText(getEffectDefinition('protection_from_poison').label, { selector: 'button.creature-badge' })).not.toBeInTheDocument();
        fireEvent.click(pfpBadge);
        expect(onRollConditionSave).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('Confused'));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: 'confused', label: 'Confused', dc: 16, ability: 'wis' });

        // The Forcecaged badge is inert to clicks — it renders as the span
        // face; its × removal lane is pinned in target-effect-removal.test.jsx.
        fireEvent.click(screen.getByText('Forcecaged', { selector: 'span.creature-badge' }));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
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

// S109 (fixpass #1180, owner ruling 29=A 2026-12-22): the Aura of Purity badge
// tooltip threads the TWO LIVE enforcement stores — the target buff row's
// resistanceTypes and the per-target auraOfPuritySaveAdvantageConditions key —
// instead of the retired static book list. The #905 divergence design stands:
// the display shows what each source actually wrote. These pins prove the
// display reads the stores in every reachable state (cast-lane bytes /
// manual-add resistance-only leg / cleared-stores base-only / variant joins
// follow-the-data).
describe('ConditionEffectBadges - Aura of Purity tooltip threads the live stores (S109/#1180)', () => {
    const AURA_TE = { target: CREATURE_NAME, effect: 'aura_of_purity', source: 'Cleric' };

    function renderWithStores({ buffs = [], saveConditions = null } = {}) {
        getRuntimeValue.mockImplementation((name, key) => {
            if (name === CREATURE_NAME && key === 'activeBuffs') return buffs;
            if (name === CREATURE_NAME && key === 'auraOfPuritySaveAdvantageConditions') return saveConditions;
            return null;
        });
        computeConditionEffects.mockReturnValue({});
        return render(badgesElement({ targetEffects: [AURA_TE] }));
    }

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('cast lane: interpolates the buff resistanceTypes + the conditions key VERBATIM (the production 2024 row faces, lowercase — S19)', () => {
        renderWithStores({
            buffs: [{ name: 'Aura of Purity', effect: 'aura_of_purity', resistanceTypes: ['poison'], sourceCharacter: 'Cleric' }],
            saveConditions: ['blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'poisoned', 'stunned'],
        });

        const badge = screen.getByText('Aura of Purity');
        expect(badge.getAttribute('title')).toBe('Aura of Purity from Cleric: Resistance to poison damage, Advantage on saves vs blinded, charmed, deafened, frightened, paralyzed, poisoned, stunned conditions');
    });

    it('manual-add (#905 divergence): the resistance leg only — the manual lane NEVER writes the conditions key, so the badge claims NO save advantage', () => {
        renderWithStores({
            buffs: [{ name: 'Aura of Purity', effect: 'aura_of_purity', resistanceTypes: ['Poison'], sourceCharacter: 'Cleric' }],
        });

        const badge = screen.getByText('Aura of Purity');
        expect(badge.getAttribute('title')).toBe('Aura of Purity from Cleric: Resistance to Poison damage');
        // Falsifier for the retired static copy: the conditions claim must not
        // leak from anywhere (the old hardcoded 7-condition list is dead).
        expect(badge.getAttribute('title')).not.toMatch(/Advantage/);
        expect(badge.getAttribute('title')).not.toMatch(/saves/);
    });

    it('cleared enforcement stores (stale-te residual window): the badge claims NOTHING — never the two dead legs', () => {
        renderWithStores({ buffs: [], saveConditions: null });

        const badge = screen.getByText('Aura of Purity');
        expect(badge.getAttribute('title')).toBe('Aura of Purity from Cleric');
        expect(badge.getAttribute('title')).not.toMatch(/Resistance/);
        expect(badge.getAttribute('title')).not.toMatch(/Advantage/);
    });

    it('variant faces: the copy follows the data — multi-type/multi-condition joins, values verbatim (no re-capitalization)', () => {
        renderWithStores({
            buffs: [{ name: 'Aura of Purity', effect: 'aura_of_purity', resistanceTypes: ['poison', 'psychic'], sourceCharacter: 'Cleric' }],
            saveConditions: ['charmed', 'frightened'],
        });

        const badge = screen.getByText('Aura of Purity');
        expect(badge.getAttribute('title')).toBe('Aura of Purity from Cleric: Resistance to poison and psychic damage, Advantage on saves vs charmed, frightened conditions');
    });
});