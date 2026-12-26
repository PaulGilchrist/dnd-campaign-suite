// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-30
// Lane (#invisibilityRegen): sole owner of clearActiveInvisibility and
// clearActiveGreaterInvisibility at this seam. The restoreRegenerateTarget
// lane this file used to own was RETIRED at initiative 2026-11-30 (owner
// ruling W18=A — Regenerate is authored '1 hour' ⇒ 'rest' rung; the restore
// lives solely at clearRegenerateActiveFlags, restRules-shortRest.js:408 /
// restRules-longRest.js:358, pinned by the rest suites); this file now pins
// the initiative-side SURVIVAL instead.
// edgeCases.test.js delegates the full regenerate fixtures here.
// NOT restated: name-mismatch/null-stats guards → initiativeRolled.test.js guard
// table (#354, zero-write assertion covers every downstream lane); see-invisibility
// predicate matching → buffClearing.test.js (#348); the swept-key targetEffects
// sweep + batch seam → effectClearing.test.js (#2069).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import useInitiativeEffects from './useInitiativeEffects.js';

// Only the bindings actually imported by modules loaded here reach the mock:
// useInitiativeEffects.js:2 (getRuntimeValue/setRuntimeValue/setRuntimeBatch)
// and its loaded collaborator boonOfCombatProwess.js (getRuntimeValue/
// setRuntimeValue). getAllStoreKeys is no longer imported — the store-list
// driven regenerate sweep was retired with the per-creature seam law.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
}));

// Each factory supplies every named binding useInitiativeEffects.js imports;
// rollExpression/storage/revert* are inert here — the Turn Undead, concentration and
// shapechange lanes never execute (getCombatSummary → null early-return).
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
    },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../services/ui/storage.js', () => ({
    default: {
        set: vi.fn(),
    },
}));

vi.mock('../../services/rules/features/invisibilityService.js', () => ({
    endInvisibility: vi.fn(),
    endGreaterInvisibility: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
    revertPolymorph: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/shapechangeService.js', () => ({
    revertShapechange: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { endInvisibility, endGreaterInvisibility } from '../../services/rules/features/invisibilityService.js';

const INVIS_KEY = '_activeInvisibility_TestMonk';
const GREATER_KEY = '_activeGreaterInvisibility_TestMonk';

describe('useInitiativeEffects - invisibility clearing and regenerate restoration', () => {
    const campaignName = 'test-campaign';
    const playerStats = {
        name: 'TestMonk',
        level: 15,
        class: { name: 'Monk', class_levels: [] },
        abilities: [],
        automation: { passives: [], actions: [] },
    };

    // Fake store mirroring production semantics (#348 lineage): setRuntimeValue
    // updates what the NEXT getRuntimeValue sees, so sweeps filter fresh data and
    // stale-payload resurrection bugs cannot pass.
    let store;

    beforeEach(() => {
        vi.clearAllMocks();
        store = new Map();
        getRuntimeValue.mockImplementation((charKey, prop) =>
            store.has(`${charKey}|${prop}`) ? store.get(`${charKey}|${prop}`) : null
        );
        setRuntimeValue.mockImplementation((charKey, prop, value) => {
            store.set(`${charKey}|${prop}`, value);
        });
    });

    function rollInitiative() {
        renderHook(() => useInitiativeEffects(playerStats, campaignName, vi.fn()));
        window.dispatchEvent(
            new CustomEvent('initiative-rolled', { detail: { characterName: 'TestMonk', roll: 15 } })
        );
    }

    const invisWrites = () =>
        setRuntimeValue.mock.calls.filter(([, key]) => key === INVIS_KEY || key === GREATER_KEY);
    const regenWrites = (charKey) =>
        setRuntimeValue.mock.calls.filter(([name, key]) =>
            name === charKey && (key === 'regenerateActive' || key === 'currentHitPoints')
        );

    describe('invisibility clearing', () => {
        it('ends both invisibility effects and nulls both campaign keys at the seam', () => {
            // Distinct truthy caster values prove any caster triggers; exact 4-arg
            // payloads pin the absence of skipSync (these writes originate locally).
            store.set(`campaign|${INVIS_KEY}`, 'AllyCaster');
            store.set(`campaign|${GREATER_KEY}`, 'TestMonk');
            rollInitiative();

            expect(endInvisibility).toHaveBeenCalledTimes(1);
            expect(endInvisibility).toHaveBeenCalledWith('TestMonk', campaignName, 'target rolled initiative');
            expect(endGreaterInvisibility).toHaveBeenCalledTimes(1);
            expect(endGreaterInvisibility).toHaveBeenCalledWith('TestMonk', campaignName, 'target rolled initiative');
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', INVIS_KEY, null, campaignName);
            expect(setRuntimeValue).toHaveBeenCalledWith('campaign', GREATER_KEY, null, campaignName);
            expect(invisWrites()).toHaveLength(2);
            // Final-state canon
            expect(getRuntimeValue('campaign', INVIS_KEY)).toBeNull();
            expect(getRuntimeValue('campaign', GREATER_KEY)).toBeNull();
        });

        it('leaves invisibility alone when no invisibility keys are set', () => {
            // Absence bites: dropping the truthiness guards would fire end*
            // unconditionally and null-write both keys.
            rollInitiative();

            expect(endInvisibility).not.toHaveBeenCalled();
            expect(endGreaterInvisibility).not.toHaveBeenCalled();
            expect(invisWrites()).toHaveLength(0);
        });
    });

    describe('regenerate restoration', () => {
        it('W18=A: initiative does NOT restore the roller or touch regenerateActive — the effect is rest-class (survives byte-identical)', () => {
            // Owner ruling W18=A (2026-11-30): the 2026-11-29 duration law
            // SUPERSEDES the 2026-11-10 initiative-clear ruling for this seam.
            // Regenerate is authored '1 hour' (disk, both rulesets, no
            // concentration) ⇒ ≥1 h <24 h 'rest' rung — a new initiative roll
            // NEVER ends it, so the old restore lane (regenerateActive=false +
            // max-HP refund) was retired from useInitiativeEffects.js. The
            // sole legitimate ender twins live at the rests:
            // clearRegenerateActiveFlags, restRules-shortRest.js:408 /
            // restRules-longRest.js:358 — pinned by restRules-shortRest.test.js:436
            // and restRules-longRest.test.js:732 (the still-cleared-at-rests
            // legs), plus the te-key lists in both rest lanes and manual GM.
            // This leg pins the SURVIVAL: neither the roller's nor any other
            // creature's regen store is touched here.
            store.set('TestMonk|regenerateActive', true);
            store.set('TestMonk|hitPoints', 20);
            store.set('TestMonk|currentHitPoints', 4);
            store.set('Goblin|regenerateActive', true);
            store.set('Goblin|hitPoints', 15);
            rollInitiative();

            expect(regenWrites('TestMonk')).toHaveLength(0);
            expect(regenWrites('Goblin')).toHaveLength(0);
            // Final-state canon: everything survives the initiative roll.
            expect(getRuntimeValue('TestMonk', 'regenerateActive')).toBe(true);
            expect(getRuntimeValue('TestMonk', 'currentHitPoints')).toBe(4);
            expect(getRuntimeValue('Goblin', 'regenerateActive')).toBe(true);
        });
    });
});
