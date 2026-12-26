// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// combatSuperiorityHandlerQuery.test.js — Query-lane baseline for the maneuver
// option builders behind the combatSuperiorityHandler barrel (combatSuperiorityQueries.js
// + dispatchers.js): the attack-rider availability gates (early returns: no known
// maneuvers, no superiority dice — including the executor-mirrored Relentless
// free-d8 window and its round-keyed latch), skill-check availability (dice gate,
// skill filter, initiative branch), both prompt lanes' lifecycle (the attack-rider
// lane CLEARS a stale pending prompt on every exhaustion branch; the skill-check
// lane returns null and leaves the prompt for the caller), the consumer-facing
// options-formatting passthrough, and the FS-010 prompt-payload die expression.
// Deterministic — runtime, dataLoader and combatData are fully mocked and the
// maneuver cache is armed in beforeEach, so no test depends on another's side effects.
//
// Ownership (siblings): the ByTrigger offer gate (melee hit/miss, unknown trigger)
// lives in combatSuperiorityQueries.mn018.test.js; Precision routing + the hit
// chooser in mn014; prompt save/die token passthrough in mn020; checkSuperiorityDice
// semantics (latch re-arm, 5e face) in combatSuperiorityUtils.test.js. This file
// pins the early-return gates, the ranged-miss variant, the skill-check lanes,
// prompt lifecycle and the formatter passthrough.
//
// Trim notes (2026-12-24): getAvailableAttackRiderManeuvers and
// getAvailableAttackRiderManeuversByTrigger share a byte-identical gate contract
// (MN-014 unified the filter into getManeuversByType) — the two former 5-test
// describes carried 8 duplicated gate cases; collapsed into one describe.each over
// both entry points (both public APIs still pinned, half the code). The skill-check
// dice-gate triple, the skill-check prompt exhaustion pair and the FS-010 prompt
// pair folded into it.each tables. STRENGTHENED: added the two previously-unpinned
// available-empty exhaustion branches (a pending prompt whose known maneuvers yield
// no rider / no skill maneuver is cleared or refused, never stranded) and pinned
// the initiative offer to its exact set.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    getAvailableAttackRiderManeuvers,
    getAvailableAttackRiderManeuversByTrigger,
    getAvailableSkillCheckManeuvers,
    getAttackRiderOptions,
    getAttackRiderOptionsByContext,
    getManeuversForRules,
    handleAttackRiderPrompt,
    handleSkillCheckPrompt,
} from './combatSuperiorityHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import * as dataLoader from '../../../../services/ui/dataLoader.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

const SELECTION_KEY = 'BattleMasterManeuvers_selection';

const allManeuvers = [
    { name: 'Trip Attack', effect: 'knock_prone', actionType: 'attack_rider', trigger: 'melee_weapon_attack_hit' },
    { name: 'Pushing Attack', effect: 'push', actionType: 'attack_rider', trigger: 'weapon_attack_hit', saveType: 'STR', value: 15 },
    { name: 'Rally', effect: 'temp_hp', actionType: 'bonus_action' },
    { name: 'Distracting Strike', effect: 'distracting_strike_advantage', actionType: 'attack_rider', trigger: 'melee_weapon_attack_hit' },
    { name: 'Maneuvering Attack', effect: 'ally_movement', actionType: 'attack_rider', trigger: 'any', damageBonus: true },
    { name: 'Precision Attack', effect: 'attack_roll_bonus', actionType: 'attack_rider', trigger: 'any' },
    { name: 'Ambush', actionType: 'skill_check', skills: ['Stealth', 'DEX'], initiativeBonus: false },
    { name: 'Quick Insight', actionType: 'skill_check', initiativeBonus: true },
];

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
    size: 'Medium',
    ...overrides,
});

// Battle Master lv15 Relentless holder — the passive row automationCollector
// collects from classes.json into automation.passives (same shape the
// executor-side Relentless pins use).
const makeRelentlessPlayerStats = () => makePlayerStats({
    automation: { passives: [{ type: 'passive_rule', effect: 'relentless' }] },
});

// ── Shared helpers ─────────────────────────────────────────────────────

// The queries module caches loadManeuvers() results per ruleset on first call —
// armed once here so a query never depends on some earlier test populating it.
beforeEach(async () => {
    vi.clearAllMocks();
    dataLoader.loadManeuvers.mockResolvedValue(allManeuvers);
    await getManeuversForRules('2024');
});

// ── Shared runtime fixtures ────────────────────────────────────────────

const makeNoManeuversRuntime = () =>
    vi.fn().mockImplementation((_playerName, key, _campaignName) => {
        if (key === 'superiorityDice') return 4;
        if (key === SELECTION_KEY) return [];
        return undefined;
    });

const makeNoDiceRuntime = () =>
    vi.fn().mockImplementation((_playerName, key, _campaignName) => {
        if (key === 'superiorityDice') return 0;
        if (key === SELECTION_KEY) return ['Trip Attack'];
        return undefined;
    });

const makeReadyRuntime = (maneuverNames = ['Trip Attack', 'Pushing Attack']) =>
    vi.fn().mockImplementation((_playerName, key, _campaignName) => {
        if (key === 'superiorityDice') return 4;
        if (key === SELECTION_KEY) return maneuverNames;
        return undefined;
    });

// 0 dice + the round-keyed Relentless latch already spent THIS round (the mocked
// current round is 1) — the spent-free-use state the gate must block on.
const makeSpentLatchRuntime = (selection = ['Trip Attack']) =>
    vi.fn().mockImplementation((_playerName, key, _campaignName) => {
        if (key === 'superiorityDice') return 0;
        if (key === SELECTION_KEY) return selection;
        if (key === 'relentlessUsedRound') return { round: 1, activeCreature: 'TestFighter' };
        return undefined;
    });

// ── Attack-rider availability — shared gate contract ───────────────────
// The two entry points are byte-identical implementations (MN-014 unified the
// filter into getManeuversByType); different consumers call each, so BOTH public
// APIs are pinned through one parameterized table.

const ATTACK_RIDER_QUERIES = [
    ['getAvailableAttackRiderManeuvers', getAvailableAttackRiderManeuvers],
    ['getAvailableAttackRiderManeuversByTrigger', getAvailableAttackRiderManeuversByTrigger],
];

describe.each(ATTACK_RIDER_QUERIES)('%s — availability gates', (_label, query) => {
    it('offers nothing when no maneuvers are known', () => {
        getRuntimeValue.mockImplementation(makeNoManeuversRuntime());

        const result = query(makePlayerStats(), 'test-campaign', { weaponType: 'melee', hit: true });

        expect(result).toEqual([]);
    });

    // Non-Relentless 0-dice block — one half of the executor mirror
    // (checkSuperiorityDice): an empty pool genuinely refuses the offer.
    it('blocks attack riders at 0 dice without Relentless', () => {
        getRuntimeValue.mockImplementation(makeNoDiceRuntime());

        const result = query(makePlayerStats(), 'test-campaign', { weaponType: 'melee', hit: true });

        expect(result).toEqual([]);
    });

    // fixpass#334/#335 executor mirror: Relentless (BM lv15) rolls a FREE d8 at
    // 0 dice, so the offer lane must not block it (the non-Relentless pin above
    // is the differential — same fixtures, no passive).
    it('still offers attack riders at 0 dice for a Relentless holder', () => {
        getRuntimeValue.mockImplementation(makeNoDiceRuntime());

        const result = query(makeRelentlessPlayerStats(), 'test-campaign', { weaponType: 'melee', hit: true });

        expect(result.map(m => m.name)).toEqual(['Trip Attack']);
    });

    // The latch pin proves the gate mirrors the round-keyed latch, not a blanket
    // unblock for every passive holder.
    it('blocks at 0 dice once the Relentless free use is spent this round', () => {
        getRuntimeValue.mockImplementation(makeSpentLatchRuntime());

        const result = query(makeRelentlessPlayerStats(), 'test-campaign', { weaponType: 'melee', hit: true });

        expect(result).toEqual([]);
    });
});

describe('getAvailableAttackRiderManeuvers — actionType + trigger filter', () => {
    it('filters known maneuvers to attack_rider types matching the attack trigger', () => {
        // Rally (bonus_action) must fall to the actionType gate even when known.
        getRuntimeValue.mockImplementation(makeReadyRuntime(['Trip Attack', 'Maneuvering Attack', 'Rally']));

        const result = getAvailableAttackRiderManeuvers(
            makePlayerStats(),
            'test-campaign',
            { weaponType: 'melee', hit: true }
        );

        expect(result.map(m => m.name)).toEqual(['Trip Attack', 'Maneuvering Attack']);
    });
});

describe('getAvailableAttackRiderManeuversByTrigger — ranged miss', () => {
    // Melee-context miss offers live in the mn018/mn014 lanes (mn018 stays
    // melee); this pins the RANGED variant of the same gates.
    it('excludes melee-only maneuvers on ranged miss but still offers trigger-agnostic riders', () => {
        getRuntimeValue.mockImplementation(makeReadyRuntime(['Trip Attack', 'Precision Attack']));

        const result = getAvailableAttackRiderManeuversByTrigger(
            makePlayerStats(),
            'test-campaign',
            { weaponType: 'ranged', hit: false }
        );

        expect(result.map(m => m.name)).toEqual(['Precision Attack']);
    });
});

// ── getAvailableSkillCheckManeuvers ────────────────────────────────────

describe('getAvailableSkillCheckManeuvers', () => {
    it('offers nothing when no maneuvers are known', () => {
        getRuntimeValue.mockImplementation(makeNoManeuversRuntime());

        const result = getAvailableSkillCheckManeuvers(
            makePlayerStats(),
            'test-campaign',
            'Stealth',
            false
        );

        expect(result).toEqual([]);
    });

    // fixpass#335: the gate mirrors executeSkillCheckManeuver's checkSuperiorityDice
    // — three states: an empty pool refuses, the Relentless free-d8 window offers,
    // and the round-keyed latch blocks again (not a blanket unblock).
    it.each([
        ['a non-Relentless holder is blocked', makePlayerStats(), null, []],
        ['a Relentless holder is still offered the free d8', makeRelentlessPlayerStats(), null, ['Ambush']],
        ['the latch blocks once the Relentless free use is spent this round', makeRelentlessPlayerStats(), { round: 1, activeCreature: 'TestFighter' }, []],
    ])('at 0 dice: %s', (_label, stats, latch, expected) => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 0;
            if (key === SELECTION_KEY) return ['Ambush'];
            if (latch && key === 'relentlessUsedRound') return latch;
            return undefined;
        });

        const result = getAvailableSkillCheckManeuvers(stats, 'test-campaign', 'Stealth', false);

        expect(result.map(m => m.name)).toEqual(expected);
    });

    it('filters skill_check maneuvers by skill name', () => {
        getRuntimeValue.mockImplementation(makeReadyRuntime(['Ambush', 'Quick Insight']));

        const result = getAvailableSkillCheckManeuvers(
            makePlayerStats(),
            'test-campaign',
            'Stealth',
            false
        );

        expect(result.map(m => m.name)).toEqual(['Ambush']);
    });

    it('offers initiative maneuvers when isInitiative is true', () => {
        getRuntimeValue.mockImplementation(makeReadyRuntime(['Ambush', 'Quick Insight']));

        const result = getAvailableSkillCheckManeuvers(
            makePlayerStats(),
            'test-campaign',
            'Stealth',
            true
        );

        expect(result.map(m => m.name)).toEqual(['Ambush', 'Quick Insight']);
    });
});

// ── handleAttackRiderPrompt ────────────────────────────────────────────

describe('handleAttackRiderPrompt', () => {
    const attackAction = { name: 'Test', automation: { type: 'combat_superiority' } };

    it('returns null without touching the store when no prompt is pending', async () => {
        getRuntimeValue.mockReturnValue(null);

        const result = await handleAttackRiderPrompt(attackAction, makePlayerStats(), 'test-campaign', null);

        expect(result).toBeNull();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // Exhaustion branches must disarm the pending prompt, never strand it —
    // including the available-empty branch: known maneuvers exist but none is a
    // rider for the pending attack context (Rally is a bonus_action), so the
    // prompt is cleared rather than left dangling over an empty modal.
    it.each([
        ['no maneuvers are known', [], 4],
        ['no superiority dice remain', ['Trip Attack'], 0],
        ['no known maneuver matches the attack context', ['Rally'], 4],
    ])('returns null and clears the pending prompt when %s', async (_label, selection, dice) => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'pendingCombatSuperiorityPrompt') return { attackContext: { hit: true, weaponType: 'melee' } };
            if (key === 'superiorityDice') return dice;
            if (key === SELECTION_KEY) return selection;
            return undefined;
        });

        const result = await handleAttackRiderPrompt(attackAction, makePlayerStats(), 'test-campaign', null);

        expect(result).toBeNull();
        expect(setRuntimeValue).toHaveBeenCalledWith(
            'TestFighter',
            'pendingCombatSuperiorityPrompt',
            null,
            'test-campaign'
        );
    });

    it('returns modal with available maneuvers when conditions are met', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'pendingCombatSuperiorityPrompt') return { attackContext: { hit: true, weaponType: 'melee' } };
            if (key === 'superiorityDice') return 4;
            if (key === SELECTION_KEY) return ['Trip Attack'];
            return undefined;
        });

        const result = await handleAttackRiderPrompt(attackAction, makePlayerStats(), 'test-campaign', null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('combatSuperiority');
        expect(result.payload.knownManeuvers).toEqual(['Trip Attack']);
        expect(result.payload.maxOptions).toBe(1);
        // A live prompt is NOT cleared — the modal still owns it.
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // fixpass#334: the prompt's own stacked dice gate mirrors the executor too —
    // a Relentless holder at 0 dice gets the MODAL, not the null+clear exhaustion
    // branch (the executor would roll the free d8 for the selected maneuver).
    it('returns modal at 0 dice for a Relentless holder instead of clearing the prompt', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'pendingCombatSuperiorityPrompt') return { attackContext: { hit: true, weaponType: 'melee' } };
            if (key === 'superiorityDice') return 0;
            if (key === SELECTION_KEY) return ['Trip Attack'];
            return undefined;
        });

        const result = await handleAttackRiderPrompt(attackAction, makeRelentlessPlayerStats(), 'test-campaign', null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('combatSuperiority');
        expect(result.payload.knownManeuvers).toEqual(['Trip Attack']);
        expect(result.payload.maxOptions).toBe(1);
        // A live prompt is NOT cleared — the modal still owns it (positive-dice twin above).
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});

// ── handleSkillCheckPrompt ─────────────────────────────────────────────

describe('handleSkillCheckPrompt', () => {
    const skillAction = { name: 'Test', automation: { type: 'combat_superiority' } };

    it('returns null without touching the store when no prompt is pending', async () => {
        getRuntimeValue.mockReturnValue(null);

        const result = await handleSkillCheckPrompt(skillAction, makePlayerStats(), 'test-campaign', null);

        expect(result).toBeNull();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // Unlike the attack-rider lane, the skill-check lane returns null WITHOUT
    // clearing the prompt (the caller owns lifecycle) — kept unpinned so a
    // future parity fix does not break this baseline. The third row pins the
    // available-empty branch: a known attack rider yields nothing for a skill
    // context, so the lane refuses rather than stranding the prompt.
    it.each([
        ['no maneuvers are known', [], 4],
        ['no superiority dice remain', ['Ambush'], 0],
        ['no known maneuver matches the skill check', ['Trip Attack'], 4],
    ])('returns null when %s', async (_label, selection, dice) => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'pendingCombatSuperiorityPrompt') return { skillContext: { skillName: 'Stealth' } };
            if (key === 'superiorityDice') return dice;
            if (key === SELECTION_KEY) return selection;
            return undefined;
        });

        const result = await handleSkillCheckPrompt(skillAction, makePlayerStats(), 'test-campaign', null);

        expect(result).toBeNull();
    });

    // fixpass#335: BOTH stacked dice gates mirror the executor (the prompt's own gate
    // and the one inside getAvailableSkillCheckManeuvers) — a Relentless holder at 0
    // dice gets the MODAL, not the null exhaustion branch (the non-Relentless pin above
    // is the differential; the latch pin proves the round-keyed mirror, not a blanket
    // unblock).
    it('returns modal at 0 dice for a Relentless holder instead of null', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'pendingCombatSuperiorityPrompt') return { skillContext: { skillName: 'Stealth', isInitiative: false } };
            if (key === 'superiorityDice') return 0;
            if (key === SELECTION_KEY) return ['Ambush'];
            return undefined;
        });

        const result = await handleSkillCheckPrompt(skillAction, makeRelentlessPlayerStats(), 'test-campaign', null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('combatSuperiority');
        expect(result.payload.knownManeuvers).toEqual(['Ambush']);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('returns null at 0 dice once the Relentless free use is spent this round', async () => {
        const latchRuntime = makeSpentLatchRuntime(['Ambush']);
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'pendingCombatSuperiorityPrompt') return { skillContext: { skillName: 'Stealth' } };
            return latchRuntime(_playerName, key, _campaignName);
        });

        const result = await handleSkillCheckPrompt(skillAction, makeRelentlessPlayerStats(), 'test-campaign', null);

        expect(result).toBeNull();
    });

    it('returns modal with skill check maneuvers when conditions are met', async () => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'pendingCombatSuperiorityPrompt') return { skillContext: { skillName: 'Stealth', isInitiative: false } };
            if (key === SELECTION_KEY) return ['Ambush'];
            if (key === 'superiorityDice') return 4;
            return undefined;
        });

        const result = await handleSkillCheckPrompt(skillAction, makePlayerStats(), 'test-campaign', null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('combatSuperiority');
        expect(result.payload.knownManeuvers).toEqual(['Ambush']);
        expect(result.payload.skillContext).toEqual({ skillName: 'Stealth', isInitiative: false });
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });
});

// ── getAttackRiderOptions / getAttackRiderOptionsByContext (formatters) ─

describe('getAttackRiderOptions', () => {
    it('returns formatted options for known attack rider maneuvers', async () => {
        getRuntimeValue.mockImplementation(makeReadyRuntime(['Trip Attack', 'Pushing Attack']));

        const result = await getAttackRiderOptions(
            makePlayerStats(),
            'test-campaign',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result).toHaveLength(2);
        expect(result[0]).toEqual(
            expect.objectContaining({
                name: 'Trip Attack',
                effect: 'knock_prone',
                damageBonus: false,
                saveType: null,
                saveAbility: null,
                conditionInflicted: null,
                value: null,
                range: null,
                dieExpression: 'superiority_die',
            })
        );
        // Maneuvers that DO declare save/metadata must pass it through untouched.
        expect(result[1]).toEqual(
            expect.objectContaining({
                name: 'Pushing Attack',
                effect: 'push',
                damageBonus: false,
                saveType: 'STR',
                value: 15,
                dieExpression: 'superiority_die',
            })
        );
    });
});

describe('getAttackRiderOptionsByContext', () => {
    it('passes trigger, actionType and context through for trigger-agnostic maneuvers', async () => {
        getRuntimeValue.mockImplementation(makeReadyRuntime(['Maneuvering Attack']));

        const result = await getAttackRiderOptionsByContext(
            makePlayerStats(),
            'test-campaign',
            { weaponType: 'ranged', hit: false },
            'miss'
        );

        expect(result).toHaveLength(1);
        expect(result[0]).toEqual(
            expect.objectContaining({
                name: 'Maneuvering Attack',
                effect: 'ally_movement',
                damageBonus: true,
                dieExpression: 'superiority_die',
                trigger: 'any',
                actionType: 'attack_rider',
                context: 'miss',
            })
        );
    });
});

// ── FS-010: prompt payload dieExpression honors the character's style ──
// Battle Master token passthrough is pinned by combatSuperiorityQueries.mn020.test.js.

describe('FS-010 prompt payload dieExpression', () => {
    const styleStats = () => makePlayerStats({
        level: 18,
        class: { name: 'Fighter', subclass: { name: 'Champion' }, fightingStyles: ['Superior Technique'] },
        specialActions: [{
            name: 'Combat Superiority',
            type: 'combat_superiority',
            automation: { type: 'combat_superiority', dieExpression: '6', uses_max: 1, maxOptions: 1 },
        }],
    });

    // Both prompt lanes rebuild the action payload through the same
    // characterSuperiorityDieExpression leg — a Superior Technique fighter's
    // concrete style d6 must ride through instead of the level-table token.
    it.each([
        ['attack-rider', handleAttackRiderPrompt, { attackContext: { hit: true, weaponType: 'melee', targetName: 'Thug 1' } }],
        ['skill-check', handleSkillCheckPrompt, { skillContext: { skillName: 'Stealth' } }],
    ])('the %s prompt carries the Superior Technique style d6, not the level-table token', async (_lane, handle, pending) => {
        getRuntimeValue.mockImplementation((_playerName, key, _campaignName) => {
            if (key === 'superiorityDice') return 1;
            if (key === SELECTION_KEY) return ['Trip Attack', 'Ambush'];
            if (key === 'pendingCombatSuperiorityPrompt') return pending;
            return undefined;
        });

        const result = await handle({ name: 'Combat Superiority', automation: {} }, styleStats(), 'test-campaign', null);

        expect(result.type).toBe('modal');
        expect(result.payload.action.automation.dieExpression).toBe('6');
    });
});