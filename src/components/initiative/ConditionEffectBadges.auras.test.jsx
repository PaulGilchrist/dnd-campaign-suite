// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// LANE: ConditionEffectBadges — the aura/protection te family face sweep +
// the localhost remove gate (target-effect-removal.test.jsx cites this file
// as the gate's owner), the #820 mixed-fixture eager-capture pin with the
// Forcecage inert face, the Warding Bond buff-lane face, and the Aura of
// Purity tooltip's live-store threading (S109/#1180).
//
// Lane ownership (do not re-pin here):
// - Protection from Poison's click-inert face, its dc-PRESENT falsifier and
//   the edition-aware copy: dc-absent.test.jsx (#1025). This file's former
//   mixed-fixture PFP row is retired there — a re-added dc-gated offer is
//   caught by dc-absent's dc-13 fixture.
// - Array-target findDirect resolution (target[0]) + × removal payloads:
//   target-effect-removal.test.jsx (forcecage row) and effect-removal.
// - Scalar wrong-target exclusion for spec badges: control-spells.test.jsx.
// - Aura of Purity's WRITE side (manual-add lane): createEffectAdderHandlers
//   .test.jsx — this file pins the DISPLAY only.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';
import { getEffectDefinition } from '../../services/combat/conditions/targetEffectDefinitions.js';

// The component's import graph touches exactly three runtime-store functions
// (#828 trimmed-mock pattern, as control-spells/dc-absent): get/setRuntimeValue
// (the component + the services it imports) and deleteRuntimeKey
// (targetEffectsBucket's empty-bucket branch — never reached here, but mocked
// so an added × click cannot crash on a missing export).
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    deleteRuntimeKey: vi.fn(),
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

    // W17=A (owner ruling 2026-11-30): Forcecage grants NO repeat save, so
    // its badge is click-inert (span face); its × removal stays live and is
    // pinned in target-effect-removal.test.jsx. The mixed fixture is also the
    // #820 eager-capture pin: Forcecage sits AFTER confusion in BADGE_SPECS,
    // so at click time ctx.te points at the Forcecage row — a lazily-read dc
    // would dispatch 19; the Confused closure must carry its OWN row's 16.
    // (This fixture's former Protection from Poison row is retired — the
    // inert face + dc-13 falsifier are owned by dc-absent.test.jsx, #1025.)
    it('pins the Confused badge click payload to its own te row while the Forcecaged badge stays click-inert', () => {
        const onRollConditionSave = vi.fn();
        renderBadges({
            targetEffects: [
                { target: CREATURE_NAME, effect: 'confusion', source: 'Wizard', dc: 16 },
                { target: CREATURE_NAME, effect: 'forcecage', source: 'Wizard', dc: 19 },
            ],
            onRollConditionSave,
        });

        fireEvent.click(screen.getByText('Confused'));
        expect(onRollConditionSave).toHaveBeenCalledTimes(1);
        expect(onRollConditionSave).toHaveBeenCalledWith(CREATURE_NAME, { key: 'confused', label: 'Confused', dc: 16, ability: 'wis' });

        // The Forcecaged badge offers no click — span face, zero dispatch.
        expect(screen.queryByText('Forcecaged', { selector: 'button.creature-badge' })).not.toBeInTheDocument();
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
// display reads the stores in every reachable state (both-legs threaded face
// with the handler join idiom / manual-add resistance-only leg / cleared-stores
// base-only).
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

    // Both legs + the handler join idiom in ONE exact-string pin: the
    // resistance leg joins multi-types with ' and ', the conditions leg joins
    // with ', ', and values thread VERBATIM (S19 — the disk rows author
    // lowercase; no re-capitalization). The single-value leg face is pinned
    // by the manual-add test below.
    it('threads both live stores VERBATIM with the handler join idiom — multi-type resistance " and ", conditions ", " (S19 lowercase, no re-capitalization)', () => {
        renderWithStores({
            buffs: [{ name: 'Aura of Purity', effect: 'aura_of_purity', resistanceTypes: ['poison', 'psychic'], sourceCharacter: 'Cleric' }],
            saveConditions: ['blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'poisoned', 'stunned'],
        });

        const badge = screen.getByText('Aura of Purity');
        expect(badge.getAttribute('title')).toBe('Aura of Purity from Cleric: Resistance to poison and psychic damage, Advantage on saves vs blinded, charmed, deafened, frightened, paralyzed, poisoned, stunned conditions');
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
});