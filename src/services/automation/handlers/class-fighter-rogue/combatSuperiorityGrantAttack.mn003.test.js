// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MN-003: Commander's Strike was inert end-to-end — the grant executor had no
// once-per-turn latch nor 30-ft range gate (die even spent before the no-allies
// check). These tests pin the MN-003 fixed lanes unique to this file: the
// handleCombatSuperiorityGrantAttack row lane (gated spend + chooser, refusal
// zero-spend, once-per-turn latch + round re-arm), the executeManeuver
// grant_attack funnel through that gated executor, and applyCommanderStrikeTurnEnd
// lapse hygiene. Fully mocked, deterministic, turn-based.
// Selection-mode reachability pins live in combatSuperiorityHandler.test.js
// (with its own MN-003 pins); the executeCommanderStrikeChoice chooser-confirm
// contract is pinned by combatSuperiorityChoices.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    handleCombatSuperiorityGrantAttack,
    executeManeuver,
    applyCommanderStrikeTurnEnd,
} from './combatSuperiorityHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

const MANEUVERS = [
    { name: "Commander's Strike", effect: null, actionType: 'grant_attack', trigger: 'replace_attack', dieExpression: 'superiority_die', range: '30_ft' },
];

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async () => MANEUVERS),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({
        creatures: [{ name: 'EvasiveFighter' }, { name: 'Bandit' }, { name: 'Goblin' }],
    }),
}));

const inRangeAllies = ['Bandit', 'Goblin'];

vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async (_source, target) => inRangeAllies.includes(target)),
    isDistanceInRange: vi.fn(() => true),
    isWithinRangeOf: vi.fn(async () => true),
}));

vi.mock('../../../../services/automation/common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 7, rolls: [7] })),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expr) => (expr === 'superiority_die' ? 12 : 0)),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../../services/automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 18),
    createSaveListener: vi.fn(() => ({ promise: Promise.resolve({ success: false }) })),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 7 })),
}));

vi.mock('../../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../../services/npcs/monsterUtils.js', () => ({
    getMonsterData: vi.fn(async () => null),
}));

import { rollExpression } from '../../../../services/dice/diceRoller.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';

const store = {};
const LATCH_KEY = '_Commanders_Strike_usedRound';

function seedStore(overrides = {}) {
    Object.keys(store).forEach(k => delete store[k]);
    store['EvasiveFighter.superiorityDice'] = 6;
    Object.entries(overrides).forEach(([k, v]) => { store[k] = v; });
}

beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockImplementation((name, key) => store[`${name}.${key}`]);
    setRuntimeValue.mockImplementation(async (name, key, value) => { store[`${name}.${key}`] = value; });
    // Round mock reset HERE, not at test end: a mid-test assertion failure must
    // not leak a mutated round into the next test (order-dependent flake).
    getCurrentCombatRound.mockReturnValue(1);
    seedStore();
    inRangeAllies.length = 0;
    inRangeAllies.push('Bandit', 'Goblin');
});

const makePlayerStats = (overrides = {}) => ({
    name: 'EvasiveFighter',
    proficiency: 6,
    abilities: [
        { name: 'STR', bonus: 4 },
        { name: 'DEX', bonus: 5 },
        { name: 'CON', bonus: 2 },
        { name: 'INT', bonus: 0 },
        { name: 'WIS', bonus: 1 },
        { name: 'CHA', bonus: 0 },
    ],
    level: 18,
    rules: '2024',
    attacks: [{ name: 'Scimitar', weaponType: 'melee', damage: '1d6+4', damageType: 'slashing' }],
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
    ...overrides,
});

const CS_ROW_ACTION = {
    name: "Commander's Strike",
    automation: {
        type: 'combat_superiority_grant_attack',
        maneuverName: "Commander's Strike",
        actionType: 'grant_attack',
        dieExpression: 'superiority_die',
        range: '30_ft',
    },
};

// ── Row-click use lane: gated spend + chooser ─────────────────────────────

describe('MN-003 handleCombatSuperiorityGrantAttack row lane', () => {
    it('rolls + stamps the once-per-turn latch + opens the commanderStrikeChoice chooser — ZERO spend at open (W10(a): the face + spend intent transport to confirm)', async () => {
        const result = await handleCombatSuperiorityGrantAttack(CS_ROW_ACTION, makePlayerStats(), 'test-campaign', null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('commanderStrikeChoice');
        expect(result.payload.dieValue).toBe(7);
        expect(result.payload.options.map(o => o.value)).toEqual(['Bandit', 'Goblin']);
        // W10(a) spend-on-confirm: the open leg rolls + displays the face but
        // spends NOTHING — a cancelled pick (onSkip is a pure unmount) wastes
        // nothing. The spend intent rides the payload; the picker's confirm leg
        // (spendSuperiorityDieOnConfirm) is the ONE spend leg. The once-per-turn
        // latch is the rate-limit economy (not a finite pool — the #821
        // borderline class) and still stamps at open.
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        expect(result.payload.expendedDie).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', LATCH_KEY, { round: 1, activeCreature: 'EvasiveFighter' }, 'test-campaign');
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].description).toContain('30 feet');
        // The open row makes NO spend claim (it flushes while the picker is
        // open and the die is not yet spent).
        expect(result.logEntries[0].description).not.toContain('Expend 1 Superiority Die');
    });

    it('range-gates the chooser to 30 ft companions (out-of-range ally excluded)', async () => {
        inRangeAllies.length = 0;
        inRangeAllies.push('Bandit');
        const result = await handleCombatSuperiorityGrantAttack(CS_ROW_ACTION, makePlayerStats(), 'test-campaign', null);
        expect(result.payload.options.map(o => o.value)).toEqual(['Bandit']);
    });

    it('refuses with zero spend when nobody is within 30 feet — die never rolled', async () => {
        inRangeAllies.length = 0;
        const result = await handleCombatSuperiorityGrantAttack(CS_ROW_ACTION, makePlayerStats(), 'test-campaign', null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('within 30 feet');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', LATCH_KEY, expect.anything(), 'test-campaign');
        expect(result.logEntries[0].automationType).toBe('commanders_strike_refused');
        expect(result.logEntries[0].reason).toBe('no_ally_in_range');
    });

    it('refuses with zero spend when no Superiority Dice remain', async () => {
        seedStore({ 'EvasiveFighter.superiorityDice': 0 });
        const result = await handleCombatSuperiorityGrantAttack(CS_ROW_ACTION, makePlayerStats(), 'test-campaign', null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No Superiority Dice remaining');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        // S262 (refusal-row family closure): the press-time exhaustion gate is a
        // genuine Face-D denial — it now carries the fleet W13=A row (token
        // 'no_dice_remaining' REUSED from the maneuver lane's confirm-spend
        // twin; the apostrophe slug law → commanders_strike_refused). Direct
        // addEntry row (the buildNoDiceRemainingPopup popup carries no logEntries).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'automation',
            automationType: 'commanders_strike_refused',
            reason: 'no_dice_remaining',
            characterName: 'EvasiveFighter',
            abilityName: "Commander's Strike",
            description: "Commander's Strike refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.",
            timestamp: expect.any(Number),
        });
    });

    it('second attempt in the same turn is refused zero-spend (once-per-Attack-action latch)', async () => {
        const first = await handleCombatSuperiorityGrantAttack(CS_ROW_ACTION, makePlayerStats(), 'test-campaign', null);
        expect(first.type).toBe('modal');
        // W10(a): the open leg spends nothing — the pool is untouched at open
        // (the spend transports to the picker's confirm leg).
        expect(store['EvasiveFighter.superiorityDice']).toBe(6);
        // Isolate the SECOND attempt: clear call history only (mock implementations
        // survive mockClear, so no mid-test re-wiring needed).
        rollExpression.mockClear();
        setRuntimeValue.mockClear();

        const second = await handleCombatSuperiorityGrantAttack(CS_ROW_ACTION, makePlayerStats(), 'test-campaign', null);

        expect(second.type).toBe('popup');
        expect(second.payload.description).toContain('already directed a companion this turn');
        expect(second.logEntries[0].automationType).toBe('commanders_strike_refused');
        expect(second.logEntries[0].reason).toBe('already_used_this_turn');
        expect(rollExpression).not.toHaveBeenCalled();
        // W10(a): neither attempt spent — the pool is still whole, and the
        // refusal leg itself writes NOTHING (no re-stamp, no spend).
        expect(store['EvasiveFighter.superiorityDice']).toBe(6);
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('re-arms next round (latch round < current round)', async () => {
        seedStore({ [`EvasiveFighter.${LATCH_KEY}`]: { round: 1, activeCreature: 'EvasiveFighter' } });
        // fresh round (beforeEach restores round 1 for the next test)
        getCurrentCombatRound.mockReturnValue(2);

        const result = await handleCombatSuperiorityGrantAttack(CS_ROW_ACTION, makePlayerStats(), 'test-campaign', null);
        expect(result.type).toBe('modal');
        // W10(a): the open leg spends nothing — the pool is untouched.
        expect(store['EvasiveFighter.superiorityDice']).toBe(6);
    });

    // corrupt-store FAIL-OPEN LATCH family (fixpass⚠#361 NaN-GATE family
    // precedent, dispatch 2026-12-16): a corrupt stored LATCH_KEY coerces to NaN,
    // `NaN === Number(currentRound)` is FALSE and the once-per-turn gate FAILS OPEN
    // (same-round re-use — a DECISION leak, not a NaN write). The guard FAILS
    // CLOSED: loud console.error, defect-naming popup, ZERO writes, NO
    // commanders_strike_refused row (a corrupt store is NOT an
    // already_used_this_turn row). The finite spent-face pin above stays
    // byte-identical.
    it.each([
        ['a non-numeric string', 'abc'],
        ['an object', {}],
        ['a literal NaN', NaN],
        ['an infinite number', Infinity],
    ])('corrupt round latch (%s): refuses loudly with zero writes and no refusal row', async (_label, stored) => {
        seedStore({ [`EvasiveFighter.${LATCH_KEY}`]: stored });
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handleCombatSuperiorityGrantAttack(CS_ROW_ACTION, makePlayerStats(), 'test-campaign', null);

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('stored round latch is invalid');
            expect(result.logEntries).toBeUndefined();
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                "[executeActionManeuvers] Refusing Commander's Strike — stored round latch is not a finite number:",
                'EvasiveFighter', '_Commanders_Strike_usedRound',
            );
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });
});

// ── executeManeuver delegation (CS-modal single-use lane rides the gates) ─

describe('MN-003 executeManeuver funnels grant_attack through the gated executor', () => {
    it('commander-choice modal + latch stamp via executeManeuver', async () => {
        seedStore({ 'EvasiveFighter.superiorityDice': 4 });
        const result = await executeManeuver(
            { name: "Commander's Strike", automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            "Commander's Strike"
        );
        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('commanderStrikeChoice');
        // W10(a): the funnel rides the same gated executor — zero spend at
        // open; the spend intent transports via the payload to the confirm leg.
        expect(setRuntimeValue).not.toHaveBeenCalledWith('EvasiveFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        expect(result.payload.expendedDie).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith('EvasiveFighter', LATCH_KEY, { round: 1, activeCreature: 'EvasiveFighter' }, 'test-campaign');
    });
});

// ── Turn-end lapse hygiene ─────────────────────────────────────────────────

describe('MN-003 applyCommanderStrikeTurnEnd hygiene', () => {
    it('lapses an unconsumed bonus at the ally turn end + logs', async () => {
        store['Bandit.commanderStrikeBonus'] = 7;
        store['Bandit.commanderStrikeActive'] = true;
        store['Bandit.commanderStrikeSource'] = "Commander's Strike";

        await applyCommanderStrikeTurnEnd('test-campaign', 'Bandit');

        expect(store['Bandit.commanderStrikeBonus']).toBeNull();
        expect(store['Bandit.commanderStrikeActive']).toBeNull();
        expect(store['Bandit.commanderStrikeSource']).toBeNull();
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            automationType: 'commanders_strike_lapsed',
            characterName: 'Bandit',
        }));
    });

    it('is a no-op when no bonus is armed', async () => {
        await applyCommanderStrikeTurnEnd('test-campaign', 'Goblin');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});
