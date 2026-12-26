// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// S252 F1 — the pre-roll maneuver-declaration lane (2014 Lunging Attack).
// BOOK: "When you make a melee weapon attack on your turn, you can expend one
// superiority die to increase your reach for that attack by 5 feet. If you
// hit, you add the superiority die to the attack's damage roll."
// Pins: the declaration act (validate-first gates → roll → expend → stamp →
// logEntries) + the corrupt-stamp loud-refusal leg of the store. The consume
// leg's HAPPY path (stamp clear + die transfer) and no-stamp inertness are
// pinned through the REAL leg in contextBuilder-map.test.js
// (applyDeclaredManeuverReach) — do NOT re-pin them here. The reach consumer
// lives in contextBuilder-map.test.js; the damage fold in
// attackRollDamageSteps-bonuses-basic.test.js; the miss hygiene in
// attackPostProcessing.declaredManeuverDie.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { declareManeuverForAttack } from './maneuverDeclaration.js';
// The stamp store (keys + gate + consume leg) lives in the LIGHT leaf —
// contextBuilder-map.js and maneuvers.js read it without this service's
// dice/utils chain (graph hygiene; see the store's header).
import {
    consumeDeclaredManeuverReach,
    isMeleeWeaponAttack,
    DECLARED_MANEUVER_KEY,
} from './maneuverDeclarationStore.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../services/ui/logService.js';

// The disk row's exact shape (public/data/maneuvers.json, S252 F1 migration).
const LUNGING_ROW = {
    name: 'Lunging Attack',
    description: "When you make a melee weapon attack on your turn, you can expend one superiority die to increase your reach for that attack by 5 feet. If you hit, you add the superiority die to the attack's damage roll.",
    actionType: 'attack_rider',
    trigger: 'melee_weapon_attack_declaration',
    declarationReachFeet: 5,
    damageBonus: true,
    dieExpression: 'superiority_die',
};

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async (_rules) => [
        LUNGING_ROW,
        // A non-declaration sibling — the trigger gate must refuse it.
        { name: 'Sweeping Attack', actionType: 'attack_rider', trigger: 'melee_weapon_attack_hit', effect: 'secondary_damage', dieExpression: 'superiority_die' },
    ]),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 4 })),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expr) => (expr === 'superiority_die' ? 8 : expr)),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const makePlayerStats = (overrides = {}) => ({
    name: 'TestFighter',
    proficiency: 3,
    level: 5,
    rules: '5e',
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
    ...overrides,
});

// Routes runtime reads by 'Name.key'; the superiority pool defaults to 4.
const mockRuntime = (overrides = {}) => {
    getRuntimeValue.mockImplementation((name, key) => {
        const routed = overrides[`${name}.${key}`];
        if (routed !== undefined) return routed;
        if (key === 'superiorityDice') return 4;
        return undefined;
    });
};

describe('S252 F1 — declareManeuverForAttack (the declaration act)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime();
    });

    it('stamps the declaration, expends the die at declaration, and returns the popup + log row', async () => {
        mockRuntime({ 'TestFighter.BattleMasterManeuvers_selection': ['Lunging Attack'] });

        const result = await declareManeuverForAttack('Lunging Attack', makePlayerStats(), 'test-campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.name).toBe('Lunging Attack');
        expect(result.payload.description).toContain('Rolled d8 for 4.');
        expect(result.payload.description).toContain('increases its reach by 5 feet');

        // The die is expended AT DECLARATION (roll→expend adjacency — the
        // book ties the expend to the declaration).
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');

        // The declaration stamp: the rolled face + the row's reach figure +
        // the round record.
        const stampCall = setRuntimeValue.mock.calls.find(c => c[1] === DECLARED_MANEUVER_KEY);
        expect(stampCall).toBeDefined();
        expect(stampCall[0]).toBe('TestFighter');
        expect(stampCall[3]).toBe('test-campaign');
        expect(stampCall[2].maneuverName).toBe('Lunging Attack');
        expect(stampCall[2].dieValue).toBe(4);
        expect(stampCall[2].reachFeet).toBe(5);
        expect(stampCall[2].round).toBe(1);

        // The automation log row (the grid lane flushes logEntries).
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0].type).toBe('ability_use');
        expect(result.logEntries[0].abilityName).toBe('Lunging Attack');
        expect(result.logEntries[0].description).toContain('Declared Lunging Attack');
        expect(result.logEntries[0].description).toContain('+5 ft reach');
    });

    it('refuses a name that is not a declaration row (the post-hit rider rows stay unreachable)', async () => {
        // Selection holds ONLY the post-hit sibling — the trigger gate fires
        // before the learned gate, so the refusal here is the TRIGGER gate's.
        mockRuntime({ 'TestFighter.BattleMasterManeuvers_selection': ['Sweeping Attack'] });

        const result = await declareManeuverForAttack('Sweeping Attack', makePlayerStats(), 'test-campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('not found');
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('refuses a maneuver the holder has not learned — zero writes', async () => {
        mockRuntime({ 'TestFighter.BattleMasterManeuvers_selection': [] });

        const result = await declareManeuverForAttack('Lunging Attack', makePlayerStats(), 'test-campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('have not learned');
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('refuses a corrupt row (no declarationReachFeet) LOUDLY before any roll/spend — refusal row, zero writes', async () => {
        mockRuntime({ 'TestFighter.BattleMasterManeuvers_selection': ['Lunging Attack'] });
        const { loadManeuvers } = await import('../../../../services/ui/dataLoader.js');
        loadManeuvers.mockResolvedValueOnce([
            { ...LUNGING_ROW, declarationReachFeet: undefined },
        ]);
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await declareManeuverForAttack('Lunging Attack', makePlayerStats(), 'test-campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('no valid reach figure');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalled();
        const refusal = addEntry.mock.calls.find(c => c[1]?.automationType === 'lunging_attack_refused');
        expect(refusal).toBeDefined();
        expect(refusal[1].description).toContain('Nothing spent.');
    });

    it('refuses at 0 dice even for a Relentless holder (5e — the free-d8 latch is 2024-only) — refusal row, zero writes', async () => {
        mockRuntime({
            'TestFighter.BattleMasterManeuvers_selection': ['Lunging Attack'],
            'TestFighter.superiorityDice': 0,
        });
        // The passive makes the gate claim real: 5e never rides the CLA-286
        // free-d8 rescue, so even a Relentless holder at 0 dice is refused
        // (the latch mechanics themselves are pinned in
        // combatSuperiorityUtils.test.js — this pins the DECLARATION LANE's
        // refusal ordering: no roll, no spend, no stamp).
        const stats = makePlayerStats({ automation: { passives: [{ type: 'passive_rule', effect: 'relentless' }] } });
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await declareManeuverForAttack('Lunging Attack', stats, 'test-campaign');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No Superiority Dice remaining');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(errSpy).not.toHaveBeenCalled();
        const refusal = addEntry.mock.calls.find(c => c[1]?.reason === 'no_dice_remaining');
        expect(refusal).toBeDefined();
    });
});

// The consume leg's happy path (valid stamp → reach + clear + die transfer)
// and no-stamp inertness are pinned through the REAL leg in
// contextBuilder-map.test.js (applyDeclaredManeuverReach) — not re-pinned here.
// What is unique to THIS leaf is the corrupt-stamp refusal branch: loud,
// cleared, zero sticky.
describe('S252 F1 — consumeDeclaredManeuverReach (corrupt-stamp loud refusal)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRuntime();
    });

    it.each([
        ['corrupt die face', { maneuverName: 'Lunging Attack', dieValue: 'abc', reachFeet: 5 }],
        ['zero reach', { maneuverName: 'Lunging Attack', dieValue: 4, reachFeet: 0 }],
        ['nameless stamp', { dieValue: 4, reachFeet: 5 }],
    ])('%s: refused LOUDLY, cleared, null — no die sticky', (_label, stamp) => {
        mockRuntime({ 'TestFighter.declaredManeuver': stamp });
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(consumeDeclaredManeuverReach('TestFighter', 'test-campaign')).toBeNull();
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', DECLARED_MANEUVER_KEY, null, 'test-campaign');
        expect(errSpy).toHaveBeenCalled();
    });
});

describe('S252 F1 — isMeleeWeaponAttack (the canonical gate)', () => {
    // Exact truth table — the melee/unarmed/ranged discrimination is owned
    // behaviorally by the damage fold (attackRollDamageSteps-bonuses-basic
    // t8, real predicate); this pin adds the null/shape-safety edges the fold
    // tests never feed it.
    it('melee + unarmed only — null/shape-safe', () => {
        const table = [
            [{ weaponType: 'melee' }, true],
            [{ weaponType: 'unarmed' }, true],
            [{ weaponType: 'ranged' }, false],
            [{ weaponType: 'spell' }, false],
            [{}, false],
            [null, false],
        ];
        for (const [attack, expected] of table) {
            expect(isMeleeWeaponAttack(attack)).toBe(expected);
        }
    });
});

describe('S252 F1 — the rider-surface retirement (one die, one maneuver, one attack)', () => {
    it('a melee HIT offers the post-hit rider siblings but NOT the declaration row (unknown trigger → default-false)', async () => {
        mockRuntime({ 'TestFighter.BattleMasterManeuvers_selection': ['Lunging Attack', 'Sweeping Attack'] });
        const { getManeuversForRules, getAvailableAttackRiderManeuversByTrigger } = await import('./combatSuperiorityQueries.js');
        // The production prompt lane arms the rules cache before querying
        // (handleAttackRiderPrompt awaits getManeuversForRules) — mirror it.
        await getManeuversForRules('5e');

        const available = getAvailableAttackRiderManeuversByTrigger(
            makePlayerStats(),
            'test-campaign',
            { weaponType: 'melee', isUnarmedStrike: false, hit: true },
        );

        // The contrast: the melee_weapon_attack_hit sibling (Sweeping) is
        // offered; the declaration row (melee_weapon_attack_declaration —
        // UNKNOWN to TRIGGER_MATCHERS, default-false) is NOT. The declaration
        // replaces the rider face: the die is spent at declaration, so a
        // post-hit re-offer would be a double-dip.
        expect(available.map(m => m.name)).toEqual(['Sweeping Attack']);
    });
});
