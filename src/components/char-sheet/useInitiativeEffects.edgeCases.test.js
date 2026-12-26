// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import useInitiativeEffects from './useInitiativeEffects.js';

// Lane map (#346-#351 family prune): this file keeps ONLY the initiative-seam
// branches no sibling owns, verified against current disk:
//   1) recoverPerfectFocus no-write via `currentFP >= maxFP` (function
//      recoverPerfectFocus, useInitiativeEffects.js) when maxFP collapses to 0
//      through a failed class_levels lookup (the `classLevel?.focus_points || 0`
//      collapse is the same outcome as a stored focus_points: 0, so that twin
//      row is folded here). The at-maxFP equality twin was ALSO folded: with
//      the guard removed, `newFP = min(4, maxFP)` can never exceed currentFP,
//      so currentFP >= maxFP is observably identical to the lookup-miss row —
//      one no-write contract, one test.
//      initiativeRolled.test.js owns the positive recoveries, the
//      above-threshold and uncannyMetabolismUsed guards.
//   2) clearConcentrationOnInitiative guard `!creature?.concentration` with the
//      creature FOUND (function clearConcentrationOnInitiative).
//      concentrationClearing.test.js (#350) seeds null / no-creatures /
//      empty-array / creature-absent and a truthy spell-undefined
//      concentration, but never a falsy concentration on a found creature —
//      so that guard sub-branch was unowned; this file is its declared sole
//      owner (cited at concentrationClearing.test.js's guard-table comment).
// Removed here (covered elsewhere, reported to orchestrator):
//   - FT-007 boon latch + strokeOfLuck find() checks → batchResets.test.js (#347)
//     byte-exact batch payload contains both keys with toHaveBeenCalledTimes(1).
//   - Calm Emotions mode/already-present/empty-suppressed guards →
//     concentrationClearing2.test.js (#351) seeded guard table, stronger asserts.
//   - 'Shield' unhandled-spell gating → concentrationClearing.test.js (#350)
//     undefined-spell row: any spell string matching no table row takes the
//     identical all-comparisons-false path.
//   - Wild Shape level-lookup miss → initiativeRolled.test.js "max wild shape is 0"
//     row hits the same `druidLevel?.wild_shape || 0` → maxWS <= 0 guard.
//   - Bardic inspiration maxBI=0 vacuous 0-write → initiativeRolled pins the
//     proficiency fallback positively; writing 0 onto a 0 store is inert.
//   - Regenerate empty/mixed store keys → invisibilityRegen.test.js owns the full
//     regenerate lane including both exact fixtures (empty getAllStoreKeys,
//     ['ValidCreature', 123, null, ...]).
//   - automation undefined safety .not.toThrow() → activeStateClearing.test.js
//     (#346) covers automation null with real completion assertions (the
//     {passives,actions:undefined} variant was consolidated into the null leg
//     in run2#3455 — identical code path); `.not.toThrow()` around
//     dispatchEvent is vacuous anyway (jsdom reports listener exceptions
//     instead of rethrowing them).
// Fixed + pinned 2026-10-22: restoreCalmEmotions multi-condition clobber
// (useInitiativeEffects.js, function restoreCalmEmotions) — one merged write
// per effect-target now; multi-suppressedConditions byte pins live in
// concentrationClearing2.test.js.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    // Exactly the three bindings live in this import graph:
    // useInitiativeEffects.js:2 imports getRuntimeValue/setRuntimeBatch/
    // setRuntimeValue and its only unmocked collaborator,
    // boonOfCombatProwess.js:2, imports getRuntimeValue/setRuntimeValue.
    // Dead-mock purge (#2174/#2175 carry): getAllStoreKeys was never read by
    // any module loaded here (grep: its readers — concentrationService,
    // savePromptService, expirationQueue, zoneDurationClock,
    // clearAllExpirationEffects, infernalWoundService — are all outside this
    // graph); getStore/useSyncedState/listeners were purged earlier.
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
}));

// Each factory supplies every named binding useInitiativeEffects.js imports (:3-10);
// inert defaults keep the non-owned lanes (invisibility, shapechange, dice, regenerate)
// silent so only the two kept seams are observed. combatData also exports
// getCurrentCombatRound (boonOfCombatProwess.js:1) but it is never called on these
// lanes, so an undefined binding is honest here (#350/#351 precedent).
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

import { getRuntimeValue, setRuntimeValue, setRuntimeBatch } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import * as storageService from '../../services/ui/storage.js';

describe('useInitiativeEffects - unowned edge branches at the initiative seam', () => {
    const campaignName = 'test-campaign';
    const TE = 'targetEffects';
    const BUFFS = 'activeBuffs';
    const CONDS = 'activeConditions';

    const playerStats = {
        name: 'TestMonk',
        level: 15,
        class: {
            name: 'Monk',
            class_levels: [{ level: 15, focus_points: 6 }],
        },
        abilities: [{ name: 'Wisdom', bonus: 4 }],
        automation: {
            passives: [],
            actions: [],
        },
        actions: [],
    };

    // Production-faithful fake store (#348/#350 pattern): setRuntimeValue updates
    // the value the NEXT getRuntimeValue sees, so seeded state is checked
    // byte-exactly at final state and a resurrected or over-cleared value fails.
    let store;

    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks does not undo mockReturnValue, so reset the combat
        // summary each test: the FP lane needs the null early-return in
        // clearConcentrationOnInitiative regardless of run order.
        getCombatSummary.mockReturnValue(null);
        store = new Map();
        getRuntimeValue.mockImplementation((name, key) =>
            store.has(`${name}|${key}`) ? store.get(`${name}|${key}`) : null
        );
        setRuntimeValue.mockImplementation((name, key, value) => {
            store.set(`${name}|${key}`, value);
        });
    });

    function rollInitiative() {
        window.dispatchEvent(
            new CustomEvent('initiative-rolled', {
                detail: { characterName: 'TestMonk', roll: 15 },
            })
        );
    }

    const teWrites = () =>
        setRuntimeValue.mock.calls.filter(([name, key]) => name === 'campaign' && key === TE);
    const buffWrites = () =>
        setRuntimeValue.mock.calls.filter(([, key]) => key === BUFFS);
    const condWrites = () =>
        setRuntimeValue.mock.calls.filter(([, key]) => key === CONDS);
    const storedTE = () => store.get(`campaign|${TE}`);

    describe('Perfect Focus: currentFP >= maxFP no-write guard', () => {
        it('writes no focusPoints when the class_levels lookup fails for the character level (maxFP collapses to 0), yet the handler completes', () => {
            // Non-empty seed so the absence assertion bites: recovery would move
            // this stored value toward 4. Level 15 with only a level-20 row
            // exercises the `classLevel?.focus_points || 0` collapse — the
            // optional chaining is the point: without it the listener throws
            // and the batch (handler's last statement) never fires.
            store.set('TestMonk|focusPoints', 2);
            const stats = {
                ...playerStats,
                automation: {
                    ...playerStats.automation,
                    passives: [{ type: 'passive_rule', effect: 'perfect_focus' }],
                },
                class: { name: 'Monk', class_levels: [{ level: 20, focus_points: 6 }] },
            };

            renderHook(() => useInitiativeEffects(stats, campaignName, vi.fn()));
            rollInitiative();

            // Positive leg: setRuntimeBatch is the handler's last statement, so its
            // presence proves the guard branch — not a dead seam — blocked recovery
            // (payload bytes owned by batchResets.test.js #347).
            expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue.mock.calls.filter(([, key]) => key === 'focusPoints')).toHaveLength(0);
            expect(store.get('TestMonk|focusPoints')).toBe(2);
        });
    });

    describe('Concentration: rolling creature found with falsy concentration', () => {
        // Declared sole owner of this branch (cited by
        // concentrationClearing.test.js:276-277). One test suffices:
        // `!creature?.concentration` cannot distinguish an absent property from
        // an explicit `undefined` — separate rows would test JS
        // optional-chaining, not business logic.
        it('persists no summary and clears no effects', () => {
            getCombatSummary.mockReturnValue({
                creatures: [
                    { name: 'TestMonk', hp: 30 },
                    { name: 'Ally', concentration: { spell: 'Bless' } },
                ],
            });
            // Seed own-source state the spell-tables would clear if the
            // `!creature?.concentration` guard were removed: both absences bite.
            const ownBane = { effect: 'bane_penalty', source: 'TestMonk', target: 'Goblin1' };
            const ownBless = { name: 'Bless', effect: 'bless' };
            store.set(`campaign|${TE}`, [ownBane]);
            store.set(`TestMonk|${BUFFS}`, [ownBless]);

            renderHook(() => useInitiativeEffects(playerStats, campaignName, vi.fn()));
            rollInitiative();

            // Seam fired (batch is the handler's last statement) — a guard removal
            // would throw on creature.concentration.spell and skip it. The Ally row
            // pins that clearing is scoped to the rolling creature.
            expect(setRuntimeBatch).toHaveBeenCalledTimes(1);
            expect(storageService.default.set).not.toHaveBeenCalled();
            expect(teWrites()).toHaveLength(0);
            expect(buffWrites()).toHaveLength(0);
            expect(condWrites()).toHaveLength(0);
            expect(storedTE()).toEqual([ownBane]);
            expect(store.get(`TestMonk|${BUFFS}`)).toEqual([ownBless]);
        });
    });
});
