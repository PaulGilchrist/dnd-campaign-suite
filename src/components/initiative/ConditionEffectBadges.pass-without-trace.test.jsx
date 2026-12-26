// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// Pass Without Trace badge-face lane (SP-085): golden render of the
// 'pass_without_trace_bonus' targetEffect (written by
// passWithoutTraceHandler/passWithoutTraceService with {target, effect,
// source} — traced to the write site, shape matches the registry's
// fields: ['source','value']). This lane owns the DEDICATED-vs-GENERIC
// face discrimination: if the findDirect spec at jsx:423-425 were deleted,
// the terminal registry fallback would still emit a same-label badge, so
// content alone is not proof — the builder's hardcoded 'effect-buff'
// (jsx:122) must beat the registry def's 'effect-target-adv' (which
// resolveEffectTone does NOT fold), and the tooltip must carry the
// dedicated clause (`from <caster>:` + "leaves no tracks") that the
// generic fallback's `${description} (from <source>)` shape cannot
// produce. Label/icon read from the live registry (never hand-typed);
// exact count of 1; localhost × affordance present.
// Owned elsewhere, not repeated here: empty state lives in
// ConditionEffectBadges.test.jsx:77-85; isLocalhost remove-gating law in
// auras.test.jsx:89-97; wrong-target findDirect map in
// control-spells.test.jsx:71-77; dedupe in common.test.jsx; the
// click→store removal dispatch for this badge's generic removeAction
// 'target_effect', incl. byte-exact survivor writes past same-kind
// decoys and strict times(1), lives in
// target-effect-removal.test.jsx:115-141 ($key=pass_without_trace_bonus).
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ConditionEffectBadges from './ConditionEffectBadges.jsx';
import { getEffectDefinition } from '../../services/combat/conditions/targetEffectDefinitions.js';

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getStore: vi.fn(() => new Map()),
    useSyncedState: vi.fn(() => [null, vi.fn()]),
    listeners: new Map(),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

// Falsy-guard house shape (auras-lane pattern): with every accumulator
// guard falsy, only the find-based pass_without_trace spec can produce a
// badge here. Built once in the factory and never overridden, so there is
// no mockReturnValue carry-over to reset (#827 lesson).
vi.mock('../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(() => ({})),
}));

const CREATURE_NAME = 'FeyRanger';
const SOURCE = 'Zephyra';
const CAMPAIGN_NAME = 'test-campaign';

describe('ConditionEffectBadges — Pass Without Trace badge (SP-085)', () => {
    it('renders exactly one dedicated-face badge from registry bytes, attributed to its caster, removable on localhost', () => {
        render(
            <ConditionEffectBadges
                conditions={[]}
                targetEffects={[
                    { target: 'Bob', effect: 'pass_without_trace_bonus', source: 'Decoy Caster' },
                    { target: CREATURE_NAME, effect: 'pass_without_trace_bonus', source: SOURCE },
                ]}
                creatureName={CREATURE_NAME}
                campaignName={CAMPAIGN_NAME}
                isLocalhost={true}
            />
        );

        const def = getEffectDefinition('pass_without_trace_bonus');
        // Non-vacuity: the discriminator classes below actually differ.
        expect(def.cls).not.toBe('effect-buff');

        expect(screen.getAllByTestId('creature-badge')).toHaveLength(1);
        const badge = screen.getByText(def.label);
        // Dedicated builder face beats the registry/generic fallback tone.
        expect(badge.className).toContain('effect-buff');
        expect(badge.className).not.toContain(def.cls);
        expect(badge.querySelector('i').className).toBe(`fa-solid ${def.icon}`);
        // Dedicated clause: "from <caster>:" lead-in (generic fallback only
        // appends "(from <source>)") — also proves findDirect resolved THIS
        // creature's te, not the decoy's.
        expect(badge.title).toContain(`from ${SOURCE}:`);
        expect(badge.title).toContain('leaves no tracks');
        expect(screen.getByTitle('Remove effect')).toBeInTheDocument();
    });
});
