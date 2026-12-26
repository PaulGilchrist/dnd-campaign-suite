// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Registry-fallback lane for ConditionEffectBadges: every stored targetEffect
// whose key has NO dedicated BADGE_SPECS entry must still render exactly one
// generic badge built from getEffectDefinition (label/icon/cls/description)
// with the standard target_effect removal affordance. Live bug (2026-10-29):
// the GM EffectAdder applied redirect_attack, it persisted + logged, but no
// badge rendered anywhere — invisible and unremovable from the UI.
// Contract pinned here:
//   1. spec-less registry te → one removable generic badge with registry
//      bytes, and its × evicts exactly that row in ONE byte-exact bucket
//      write (the shared removeTargetEffect handler law + audit row are owned
//      by target-effect-removal.test.jsx — here only the GENERIC badge's
//      removeAction/effectType wiring is proven);
//   2. the wild_shape mirror keeps its qualified registry label — never a
//      bare 'Wild Shape' duplicate of the CreatureCard buff badge
//      (EG 2026-11-17 dual-badge clarity);
//   3. tooltip assembly: GM notes append; the source segment omits when absent;
//   4. array targets resolve via target[0] in the fallback loop;
//   5. effects whose badge lives on CreatureCard (CARD_DEDICATED_TE_BADGES —
//      all seven keys are registry-registered, so the exclusion set is the
//      only thing preventing a generic duplicate) get no generic badge.
// Delegated to sibling lanes (covered there, never re-pinned here):
//   - dedicated-spec no-duplication (silenced) → common.test.jsx exact
//     ordering list + spell-effects.test.jsx coexistence count;
//   - guard-suppressed dedicated effects (bless_bonus under neutral compute)
//     → spell-effects.test.jsx:131-141 (stronger: two keys, zero badges);
//   - unknown (unregistered) key honesty → common.test.jsx:122-130;
//   - isLocalhost × gating → auras.test.jsx:83-88 (the render-level
//     `isLocalhost && b.removable` gate is origin-blind; the generic badge's
//     own `removable: true` literal is proven by contract #1's × affordance).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import * as runtimeState from '../../hooks/runtime/useRuntimeState.js';
import { computeConditionEffects } from '../../services/combat/conditions/conditionEffects.js';
import { getEffectDefinition } from '../../services/combat/conditions/targetEffectDefinitions.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

// Fully caller-controlled compute: empty shape keeps every accumulator guard
// falsy so only find-specs and the registry-fallback pass can produce badges.
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(),
}));

// Hermeticity only — the × click fires the shared target_effect removal arm;
// its one-audit-row law is pinned in target-effect-removal.test.jsx.
vi.mock('../../services/encounters/combatLoggingService.js', () => ({
    logConditionEvent: vi.fn(),
}));

const CREATURE = 'Alice';
const CAMPAIGN = 'test-campaign';

function renderBadges(targetEffects, props = {}) {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => {
        if (name === CREATURE && key === 'activeBuffs') return [];
        if (name === 'campaign' && key === 'targetEffects') return targetEffects;
        return null;
    });
    computeConditionEffects.mockReturnValue({});
    return render(
        <ConditionEffectBadges
            conditions={[]}
            targetEffects={targetEffects}
            creatureName={CREATURE}
            campaignName={CAMPAIGN}
            isLocalhost={true}
            {...props}
        />
    );
}

function renderedBadgeLabels() {
    return screen.queryAllByTestId('creature-badge').map(el => el.textContent.trim());
}

describe('ConditionEffectBadges - registry-fallback generic badges', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders one removable generic badge for a spec-less registry effect and its × evicts exactly that row (redirect_attack repro)', () => {
        const te = { target: CREATURE, effect: 'redirect_attack', source: 'Goblin Boss' };
        const wrongTargetDecoy = { target: 'Bob', effect: 'redirect_attack', source: 'Other' };
        // Shares the creature but not the effect — and bless_bonus is
        // guard-suppressed under neutral compute, so it must render nothing.
        const wrongEffectDecoy = { target: CREATURE, effect: 'bless_bonus', source: 'Other' };
        renderBadges([te, wrongTargetDecoy, wrongEffectDecoy]);

        // Badge face: registry bytes, source attribution, exactly one ×.
        expect(renderedBadgeLabels()).toEqual(['Redirected Attack']);
        const def = getEffectDefinition('redirect_attack');
        const badge = screen.getByTestId('creature-badge');
        expect(badge).toHaveClass('creature-badge', def.cls);
        expect(badge.querySelector('i')).toHaveClass('fa-solid', def.icon);
        expect(badge).toHaveAttribute('title', `${def.description} (from Goblin Boss)`);
        const removeBtns = screen.getAllByTitle('Remove effect');
        expect(removeBtns).toHaveLength(1);

        // The generic badge's removeAction/effectType wiring evicts exactly
        // the matching row — both decoy axes survive byte-exact, one write.
        fireEvent.click(removeBtns[0]);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
            'campaign',
            'targetEffects',
            [wrongTargetDecoy, wrongEffectDecoy],
            CAMPAIGN
        );
    });

    // EG 2026-11-17 dual-badge clarity: while a Wild Shape form is active the
    // card shows this registry mirror AND the CreatureCard-owned activeBuffs
    // badge hardcoded as 'Wild Shape'. The mirror must keep its qualified
    // registry label — a bare 'Wild Shape' duplicate would make the two lanes
    // indistinguishable. The exact label list is the pin: a registry-label
    // regression to the bare form fails here. (cls/icon/tooltip/affordance
    // patterns are proven by the redirect_attack contract above; × semantics
    // unchanged — it evicts only the te row, the buff lane keeps
    // cleanupWildShape.)
    it('renders the wild_shape mirror with its qualified registry label, distinct from the Wild Shape buff badge', () => {
        renderBadges([{ target: CREATURE, effect: 'wild_shape', source: CREATURE }]);
        expect(renderedBadgeLabels()).toEqual(['Wild Shape (Beast Form)']);
    });

    it('appends GM notes to the generic tooltip and omits the source segment when absent', () => {
        renderBadges([{ target: CREATURE, effect: 'no_healing', notes: 'until spirit turn ends' }]);
        const def = getEffectDefinition('no_healing');
        expect(renderedBadgeLabels()).toEqual([def.label]);
        expect(screen.getByTestId('creature-badge')).toHaveAttribute('title', `${def.description} — until spirit turn ends`);
    });

    it('renders a generic badge for an array-target spec-less effect via target[0]', () => {
        const def = getEffectDefinition('lair_fog_cloud');
        renderBadges([{ target: [CREATURE, 'Bob'], effect: 'lair_fog_cloud' }]);
        expect(renderedBadgeLabels()).toEqual([def.label]);
    });

    // All seven keys are registry-registered (getEffectDefinition hits), so
    // without the exclusion set the fallback would render a generic badge and
    // duplicate the CreatureCard-owned surface. Each case detects removal of
    // its own key from CARD_DEDICATED_TE_BADGES.
    it.each([
        'resilient_sphere',
        'polymorph',
        'animal_shapes',
        'shapechange',
        'summoned',
        'reckless_attack',
        'starry_form',
    ])('does NOT duplicate the CreatureCard-owned badge for %s', (effect) => {
        renderBadges([{ target: CREATURE, effect, source: 'Wizard' }]);
        expect(screen.queryAllByTestId('creature-badge')).toHaveLength(0);
    });

    it('renders one badge per distinct spec-less effect and none for other creatures', () => {
        renderBadges([
            { target: CREATURE, effect: 'redirect_attack' },
            { target: CREATURE, effect: 'goad' },
            { target: 'Bob', effect: 'no_healing' },
        ]);
        expect(renderedBadgeLabels()).toEqual(['Redirected Attack', 'Goad']);
    });
});