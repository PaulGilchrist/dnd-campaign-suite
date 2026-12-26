// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// combatSuperiorityHandlerNonManeuver.test.js — export-contract lane for the
// non-maneuver dispatchers re-exported through the combatSuperiorityHandler
// barrel: handleCombatSuperioritySkillCheck (delegation to its dedicated
// executor), handleCombatSuperiorityCommandingPresenceReaction (guard +
// CP-specific delegation), and handleCombatSuperioritySweepingAttack (the
// routed-level guard messages are pinned at a different contract level by
// combatSuperiorityHandler.test.js; the sweeping pin owns the W19(a)
// maneuver-name read unify, fixpass#699), plus onCombatSuperioritySelected's
// multi-selection contract — the three handleMultiManeuverSelection branches
// and the ruleset threading of the validation list.
//
// Trim notes (2026-10-15): the dispatcher's single-use branch (singleUseManeuverName
// execution, priority over arrays, and the known-list removal incl. isReload
// guards) is unreachable from the only production caller — useCombatSuperiorityModal
// short-circuits single-use to executeManeuver BEFORE dispatching and its
// confirm-basic lane pins that (dispatcher not called). Those five tests were
// removed. Multiple falsy-guard variants hitting the same branch were
// consolidated to one pin per branch per repo convention.
//
// Trim notes (2026-12-24): dropped the skill-check dispatcher's guard pin —
// the sibling routing table (combatSuperiorityHandler.test.js, actionType
// 'skill_check' row) executes the same guard function and asserts the same
// popup. Dropped the no-selection-guard pin: unreachable from the only
// production caller — CombatSuperiorityModal hands the dispatcher an array on
// every leg (the (null, selectedForUse) Use leg short-circuits to
// executeManeuver in the hook before dispatch — the same precedent as the
// 2026-10-15 single-use trim). Consolidated the three handleMultiManeuver-
// Selection branch pins (empty clear / filter+join / all-invalid) into ONE
// parameterized table. Trimmed the loadManeuvers fixture to the four rows
// this file references. Strengthened the skill-check delegation pin (the
// popup threads the row's Wisdom (Insight) skill data and the log entry names
// the maneuver — replacing the bare logEntries property) and the CP guard pin
// (zero writes — owner ruling #802: a row missing maneuverName rides through
// the builder as undefined and THIS dispatcher must refuse it before any pay).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    handleCombatSuperioritySkillCheck,
    handleCombatSuperiorityCommandingPresenceReaction,
    handleCombatSuperioritySweepingAttack,
    onCombatSuperioritySelected,
} from './combatSuperiorityHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import * as dataLoader from '../../../../services/ui/dataLoader.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

// Only the four maneuver rows this file's tests reference.
vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async (_rules) => [
        { name: 'Trip Attack', effect: 'prone', trigger: 'weapon_attack_hit', saveType: 'STR', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Pushing Attack', effect: 'push', trigger: 'weapon_attack_hit', saveType: 'STR', value: 15, damageBonus: true, actionType: 'attack_rider' },
        { name: 'Tactical Assessment', actionType: 'skill_check', skills: ['Insight'], ability: 'Wisdom', dieExpression: 'superiority_die' },
        { name: 'Commanding Presence', actionType: 'skill_check', reactionSaveType: 'WIS', reactionEffect: 'disadvantage_next_attack', reactionDuration: 'until_end_of_next_turn' },
    ]),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

// The sweeping pin drives the executor's 5 ft gate branch — default true
// matches the real function's no-active-map behaviour (the Commanding
// Presence modal pin's de facto result); the sweeping pin overrides per-test.
vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
}));

// The CP target chooser refuses with 'no_armed_target' on an absent/empty
// roster — the mocked Goblin (in range per the isWithinRange default) lets
// the CP delegation pin reach the modal.
vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({
        creatures: [
            { name: 'Goblin', type: 'npc', maxHp: 7 },
        ],
    }),
    getTargetFromAttacker: vi.fn(() => null),
}));

const SELECTION_KEY = 'BattleMasterManeuvers_selection';

const makePlayerStats = (overrides = {}) => ({
    name: 'TestFighter',
    proficiency: 3,
    abilities: [
        { name: 'STR', bonus: 4 },
        { name: 'DEX', bonus: 2 },
        { name: 'CON', bonus: 1 },
        { name: 'INT', bonus: 0 },
        { name: 'WIS', bonus: 0 },
        { name: 'CHA', bonus: 0 },
    ],
    level: 5,
    rules: '2024',
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
    ...overrides,
});

const makeSelectionAction = () => ({
    name: 'Test',
    automation: { type: 'combat_superiority' },
});

// Pending sweep stash for the dispatcher pin — the MN-018 stash shape the
// executors write (combatSuperiorityUtils.sweeping.test.js fixture parity).
// The 5 ft gate branch reads primaryTarget/secondaryTargets; the roll fields
// ride along for shape parity.
const SWEEP_PENDING = {
    dieValue: 9,
    damageType: 'slashing',
    primaryTarget: 'Thug 1',
    targetName: 'Thug 1',
    originalTotal: 14,
    originalD20Roll: 3,
    attackBonus: 7,
    secondaryTargets: [{ name: 'Thug 2', type: 'monster', ac: 11 }],
};

/* ------------------------------------------------------------------ */
/*  handleCombatSuperioritySkillCheck                                  */
/* ------------------------------------------------------------------ */

describe('handleCombatSuperioritySkillCheck', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // The nameless-row guard is pinned at the routing level by the sibling
    // combatSuperiorityHandler.test.js (actionType 'skill_check' row) — this
    // pin owns the delegation half: the row's name reaches executeSkillCheck-
    // Maneuver, whose popup threads the FULL maneuver row (ability + skills)
    // and whose log entry names the maneuver.
    it('delegates to executeSkillCheckManeuver and returns its result when maneuverName is provided', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            return undefined;
        });

        const result = await handleCombatSuperioritySkillCheck(
            { name: 'Test', automation: { maneuverName: 'Tactical Assessment' } },
            makePlayerStats(),
            'test-campaign',
            null
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Tactical Assessment');
        expect(result.payload.description).toContain('Wisdom (Insight)');
        expect(result.logEntries[0].abilityName).toBe('Tactical Assessment');
    });
});

/* ------------------------------------------------------------------ */
/*  handleCombatSuperiorityCommandingPresenceReaction                  */
/* ------------------------------------------------------------------ */

describe('handleCombatSuperiorityCommandingPresenceReaction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // Owner ruling #802 (BATCH 4 CONVERT): the info builder rides a missing
    // maneuverName through as undefined — THIS dispatcher is the refusing
    // half and must refuse the row BEFORE any pay (zero writes). The sibling
    // routing table does not cover this dispatcher (its reaction row routes to
    // the generic reaction dispatcher), so this is the only guard pin.
    it('refuses a row without maneuverName before any pay', async () => {
        const result = await handleCombatSuperiorityCommandingPresenceReaction(
            { name: 'Test', automation: { reactionEffect: 'disadvantage_next_attack' } },
            makePlayerStats(),
            'test-campaign',
            null
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.name).toBe('Test');
        expect(result.payload.description).toBe('No maneuver specified.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // Pins that this dispatcher delegates to the CP-SPECIFIC executor
    // (executeCommandingPresenceReaction → target chooser modal), not the
    // generic skill-check lane. Executor internals live in mn004. W16(a)
    // data-threading: the executor requires the row's reactionEffect token
    // before it opens the modal (a token-less row refuses with
    // 'no_reaction_effect' — pinned in commandingPresenceReaction.mn004), so
    // the fixture carries the canonical automation-row shape the production
    // builders emit.
    it('delegates to executeCommandingPresenceReaction and returns modal when no target is set', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Commanding Presence'];
            return undefined;
        });

        const result = await handleCombatSuperiorityCommandingPresenceReaction(
            { name: 'Test', automation: { maneuverName: 'Commanding Presence', reactionEffect: 'disadvantage_next_attack' } },
            makePlayerStats(),
            'test-campaign',
            null
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('commandingPresenceReaction');
        expect(result.payload.onTargetSelected).toBeDefined();
    });
});

/* ------------------------------------------------------------------ */
/*  handleCombatSuperioritySweepingAttack                              */
/* ------------------------------------------------------------------ */

describe('handleCombatSuperioritySweepingAttack', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // The secondary-target guard popup is pinned at the routing level by
    // combatSuperiorityHandler.test.js. This pin owns the W19(a) unify
    // (fixpass#699): the maneuver name is read with the sibling dispatcher
    // idiom — action.automation?.maneuverName, the canonical automation-row
    // shape — and delivered to the executor's top-level contract (the shape
    // the modal-confirm payload leg passes; the executor-side name
    // interpolation is pinned in combatSuperiorityUtils.sweeping.test.js).
    // The 5 ft gate branch is the minimal observable: no damage path, and the
    // row's name reaches BOTH the log abilityName and the description — a
    // nameless row would log the stock 'Sweeping Attack' default instead.
    it('reads the maneuver name from automation (sibling idiom) and delivers it to the log lanes', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'pendingSweepingAttack') return { ...SWEEP_PENDING };
            return undefined;
        });
        isWithinRange.mockResolvedValueOnce(false);

        const result = await handleCombatSuperioritySweepingAttack(
            { name: 'Test', automation: { maneuverName: 'Custom Sweep', secondaryTargetName: 'Thug 2' } },
            makePlayerStats(),
            'test-campaign',
            null
        );

        expect(result.type).toBe('popup');
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Custom Sweep',
            description: 'Custom Sweep: Thug 2 is not within 5 feet of Thug 1 — no damage.',
        });
    });
});

/* ------------------------------------------------------------------ */
/*  onCombatSuperioritySelected (multi-selection contract)             */
/* ------------------------------------------------------------------ */

describe('onCombatSuperioritySelected', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // Production callers (useCombatSuperiorityModal) always pass an array with
    // singleUseManeuverName undefined; the dispatcher's single-use branch is
    // unreachable and its consumer lane pins that — only the array paths are
    // pinned here.

    // The three observable branches of handleMultiManeuverSelection — what
    // lands in the runtime store and what the confirmation popup says. The
    // empty-array leg returns before loadManeuvers; the other two filter the
    // passed names against the loaded list.
    it.each([
        {
            scenario: 'empty array clears the stored selection',
            selected: [],
            expectedStored: [],
            expectedMessage: 'Battle Master selection cleared.',
        },
        {
            scenario: 'invalid names are dropped, valid ones stored and joined',
            selected: ['Trip Attack', 'Nonexistent Maneuver', 'Pushing Attack'],
            expectedStored: ['Trip Attack', 'Pushing Attack'],
            expectedMessage: 'Maneuvers selected: Trip Attack, Pushing Attack.',
        },
        {
            scenario: 'all-invalid selection stores empty and refuses',
            selected: ['Fake Maneuver 1', 'Fake Maneuver 2'],
            expectedStored: [],
            expectedMessage: 'No valid maneuvers selected.',
        },
    ])('$scenario', async ({ selected, expectedStored, expectedMessage }) => {
        const result = await onCombatSuperioritySelected(
            makeSelectionAction(),
            makePlayerStats(),
            'test-campaign',
            selected
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toBe(expectedMessage);
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestFighter',
            SELECTION_KEY,
            expectedStored,
            'test-campaign'
        );
    });

    // null hits the same falsy branch of `playerStats.rules || '2024'` as
    // undefined — one fallback pin plus the 5e passthrough suffice.
    it.each([
        [undefined, '2024'],
        ['5e', '5e'],
    ])('uses %s ruleset fallback when playerStats.rules is %s', async (rulesValue, expectedRules) => {
        await onCombatSuperioritySelected(
            makeSelectionAction(),
            makePlayerStats({ rules: rulesValue }),
            'test-campaign',
            ['Trip Attack']
        );

        expect(dataLoader.loadManeuvers).toHaveBeenCalledWith(expectedRules);
    });
});