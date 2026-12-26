// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// executeAttackRider.js lane — executeAttackRiderManeuver() direct contracts:
// guard short-circuits (not-found / no-dice W13=A refusal row), the immediate
// save lanes (roll + handle-time spend; prone / frightened+expiration / push /
// goad / disarm / distracting_strike_advantage outcome copies, the no-target
// save prompt, the null-combatSummary guard), the two PICKER lanes (W10(a)
// B4-4/B4-4b deferred spend — Sweeping chooser modal + custom-name payload +
// the damageType resolver chain [attackInfo → stashed lastAttack → authored
// maneuver.automation.damageType] + loud no-type refusal + no-secondary-target
// popup; the #27 ally_movement pre-roll gate), and the Brutal Strike options
// lane (immediate handle-time spend, resolved-type application incl. the
// 'same_as_weapon' token, the #667/#669 claim-what-was-applied family, the
// pre-roll/pre-spend damageType refusal).
// Deliberately NOT duplicated here: the size gate (executeAttackRider.mn015),
// save-DC resolution + the MN-020 success-branch log (executeAttackRider.mn020),
// the Maneuvering grant internals (executeAttackRider.maneuveringGrant), the
// processManeuverSaveResult unit contracts (combatSuperiorityUtils.test.js),
// the executeManeuver router + its Sweeping twin (combatSuperiorityHandler-
// Maneuver-attack / executeManeuver.mn018), and the Rally ally gate
// (executeActionManeuvers.rally).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { executeAttackRiderManeuver } from './combatSuperiorityHandler.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { rollExpression } from '../../../../services/dice/diceRoller.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async (_rules) => [
        // Only the rows this lane's tests select. MN-015 real-data rows carry
        // sizeLimit — omitted here so these lanes never hit the size gate
        // (getMonsterData is unmocked); the gate itself is pinned in
        // executeAttackRider.mn015 / validateSizeLimit.mn015.
        { name: 'Trip Attack', effect: 'prone', trigger: 'weapon_attack_hit', saveType: 'STR', conditionInflicted: 'Prone', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Pushing Attack', effect: 'push', trigger: 'weapon_attack_hit', saveType: 'STR', value: 15, damageBonus: true, actionType: 'attack_rider' },
        { name: 'Goading Attack', effect: 'goad', trigger: 'weapon_attack_hit', saveType: 'WIS', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Disarming Attack', effect: 'disarm', trigger: 'weapon_attack_hit', saveType: 'STR', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Menacing Attack', effect: 'frightened', trigger: 'weapon_attack_hit', saveType: 'WIS', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Distracting Strike', effect: 'distracting_strike_advantage', trigger: 'weapon_attack_hit', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Maneuvering Attack', effect: 'ally_movement', trigger: 'weapon_attack_hit', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Sweeping Attack', effect: 'secondary_damage', trigger: 'melee_weapon_attack_hit', damageBonus: false, actionType: 'attack_rider' },
        // fixpass#327: custom-named sibling row — proves the chooser payload
        // carries the maneuver's OWN name end-to-end (PP95 reader contract).
        { name: 'Custom Sweep', effect: 'secondary_damage', trigger: 'melee_weapon_attack_hit', damageBonus: false, actionType: 'attack_rider' },
        // fixpass#1164 (S85): the Sweeping resolver's THIRD chain leg reads
        // maneuver.automation?.damageType (the #1150[a] disk shape — census:
        // zero maneuvers.json rows carry it on current disk; a faithful belt
        // pin for a future authored row, not a production shape).
        { name: 'Sweeping Authored', effect: 'secondary_damage', trigger: 'melee_weapon_attack_hit', damageBonus: false, actionType: 'attack_rider', automation: { damageType: 'slashing' } },
        // fixpass#1150 (S74 [a]): the options-lane rows author damageType at
        // maneuver.automation.damageType — the ONLY attack_rider-options shape
        // the app authors (2024/classes.json census; zero maneuvers.json rows
        // carry an automation field on current disk — production-dead lane,
        // kept honest per owner ruling #5). Class A explicit type / Class C
        // 'same_as_weapon' token (resolves against the attack row's type, the
        // frenzyDamageLabel shape) / corrupt typeless face (the one the retired
        // `|| 'force'` tail used to launder).
        { name: 'Brutal Strike', effect: 'secondary_damage', trigger: 'strength_attack_hit_after_reckless', damageBonus: true, actionType: 'attack_rider', automation: { type: 'attack_rider', damageType: 'slashing', options: [{ name: 'Forceful Blow', effect: 'push_15ft' }] } },
        { name: 'Brutal Strike Token', effect: 'secondary_damage', trigger: 'strength_attack_hit_after_reckless', damageBonus: true, actionType: 'attack_rider', automation: { type: 'attack_rider', damageType: 'same_as_weapon', options: [{ name: 'Forceful Blow', effect: 'push_15ft' }] } },
        { name: 'Brutal Strike Typeless', effect: 'secondary_damage', trigger: 'strength_attack_hit_after_reckless', damageBonus: true, actionType: 'attack_rider', automation: { type: 'attack_rider', options: [{ name: 'Forceful Blow', effect: 'push_15ft' }] } },
    ]),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'Goblin' }] }),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [{ name: 'Goblin' }] }),
}));

vi.mock('../../../../services/automation/common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(() => ({ total: 4 })),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expr) => {
        if (expr === 'superiority_die') return 8;
        if (expr === '1d6') return 6;
        return expr;
    }),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../../services/automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 15),
    createSaveListener: vi.fn(() => ({
        promise: Promise.resolve({ success: false }),
    })),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(async () => ({ finalDamage: 4 })),
}));

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(() => 5),
    rangeToFeet: vi.fn((range) => {
        if (range === '5_ft') return 5;
        if (range === '8_ft') return 8;
        return 5;
    }),
}));

vi.mock('../../../../services/rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(async () => {}),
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
    attacks: [{ name: 'Longsword', weaponType: 'melee', damage: '1d8+4', damageType: 'slashing' }],
    automation: { passives: [], actions: [], bonusActions: [], reactions: [], specialActions: [] },
    ...overrides,
});

const withDice = (selection, extra = {}) =>
    (_playerName, key, _campaignName) => {
        if (key === 'superiorityDice') return extra.superiorityDice ?? 4;
        if (key === SELECTION_KEY) return [selection];
        if (key === 'targetEffects' || key === 'activeConditions') return [];
        return extra[key];
    };

// Every test in this file presses the same action shape on the same
// character/campaign — only the maneuver name and the attack info vary.
const HIT = { weaponType: 'melee', hit: true, targetName: 'Goblin' };
const runRider = (maneuverName, attackInfo = HIT) =>
    executeAttackRiderManeuver(
        { name: 'Test', automation: { type: 'combat_superiority' } },
        makePlayerStats(),
        'test-campaign',
        maneuverName,
        attackInfo
    );

// clearAllMocks does not restore mockResolvedValue implementations, so tests
// that mutate getCombatContext (null combatSummary, picker candidates) would
// leak into later tests — re-arm the default combat context before every test.
// Takes the WHOLE resolved context (null means a null combatSummary — the
// guard face — not { creatures: null }, which is truthy).
const setCombatContext = async (context) => {
    const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
    damageUtils.getCombatContext.mockResolvedValue(context);
};

const resetCombatContext = () => setCombatContext({ creatures: [{ name: 'Goblin' }] });

// A second creature within 5 feet (isWithinRange is mocked true) so the
// Sweeping chooser has a candidate to offer.
const withSweepingCandidate = () =>
    setCombatContext({
        creatures: [
            { name: 'Goblin', position: { gridX: 1, gridY: 1 } },
            { name: 'Skeleton', position: { gridX: 2, gridY: 1 } },
        ],
    });

// The #27 gate's offer set: a player-type companion on the board.
const withAllyCompanion = () =>
    setCombatContext({
        creatures: [
            { name: 'Goblin', type: 'npc' },
            { name: 'HeroesFeastBard', type: 'player' },
        ],
    });

const sweepingStash = () => setRuntimeValue.mock.calls.find(c => c[1] === 'pendingSweepingAttack');

// ── guards + immediate save lanes ───────────────────────────────────────

describe('executeAttackRiderManeuver — guards + immediate save lanes', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        await resetCombatContext();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('returns a not-found popup for an unknown maneuver', async () => {
        const result = await runRider('Nonexistent Maneuver');

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('not found');
    });

    it('refuses with the W13=A no-dice refusal row when the pool is exhausted', async () => {
        getRuntimeValue.mockImplementation(withDice('Trip Attack', { superiorityDice: 0 }));

        const result = await runRider('Trip Attack');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No Superiority Dice remaining');
        // S262 (refusal-row family closure): the press-time exhaustion gate is a
        // genuine Face-D denial (before the size/ally/damageType gates and the
        // roll/spend) — it carries the fleet W13=A row (token
        // 'no_dice_remaining' REUSED from the maneuver lane's confirm-spend twin).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'automation',
            automationType: 'trip_attack_refused',
            reason: 'no_dice_remaining',
            characterName: 'TestFighter',
            abilityName: 'Trip Attack',
            description: 'Trip Attack refused: no Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.',
            timestamp: expect.any(Number),
        });
    });

    it('immediate lane: rolls the die, spends at handle-time, and stamps no expendedDie', async () => {
        getRuntimeValue.mockImplementation(withDice('Trip Attack'));

        const result = await runRider('Trip Attack', { ...HIT, damageType: 'slashing' });

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('Rolled');
        expect(result.payload.description).toContain('Added 4 to the damage roll');
        expect(result.dieValue).toBe(4);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');
        // W10(a) shape honesty (B4-4b): a non-picker lane keeps its handle-time
        // spend and carries NO transport field — an expendedDie stamp here
        // would misreport an already-spent roll as confirm-owed.
        expect(result.expendedDie).toBeUndefined();
    });

    it.each([
        { row: 'Trip Attack', saveType: 'STR', copy: 'fell Prone', condition: 'prone', expiration: null },
        {
            row: 'Menacing Attack', saveType: 'WIS', copy: 'Frightened', condition: 'frightened',
            expiration: {
                targetName: 'Goblin',
                effects: [{ type: 'condition', condition: 'frightened' }],
                rounds: 2,
            },
        },
    ])('save failure with $row applies the $condition condition', async ({ row, saveType, copy, condition, expiration }) => {
        getRuntimeValue.mockImplementation(withDice(row));

        const result = await runRider(row);

        expect(result.payload.description).toContain(`Target made ${saveType} save DC 15: Failure`);
        expect(result.payload.description).toContain(copy);
        expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', expect.arrayContaining([condition]), 'test-campaign');
        if (expiration) {
            expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining(expiration));
        } else {
            expect(addExpiration).not.toHaveBeenCalled();
        }
    });

    it.each([
        { row: 'Pushing Attack', saveType: 'STR', copy: 'was pushed 15 feet' },
        { row: 'Goading Attack', saveType: 'WIS', copy: 'Disadvantage on attacks against targets other than you' },
        { row: 'Disarming Attack', saveType: 'STR', copy: 'dropped the object' },
    ])('save failure with $row appends its effect-specific copy', async ({ row, saveType, copy }) => {
        getRuntimeValue.mockImplementation(withDice(row));

        const result = await runRider(row);

        expect(result.payload.description).toContain(`Target made ${saveType} save DC 15: Failure`);
        expect(result.payload.description).toContain(copy);
    });

    it('distracting_strike_advantage writes the te row and names the target', async () => {
        getRuntimeValue.mockImplementation(withDice('Distracting Strike'));

        const result = await runRider('Distracting Strike');

        expect(result.payload.description).toContain('next attack against Goblin');
        expect(result.payload.description).toContain('Advantage');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expect.arrayContaining([
            expect.objectContaining({ effect: 'distracting_strike_advantage', target: 'Goblin' }),
        ]), 'test-campaign');
    });

    it('with no target, appends the save-prompt copy and the damage-bonus line', async () => {
        getRuntimeValue.mockImplementation(withDice('Trip Attack'));

        const result = await runRider('Trip Attack', { weaponType: 'melee', hit: true });

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Target must make a STR save DC 15 or gain Prone condition');
        expect(result.payload.description).toContain('Added 4 to the damage roll');
    });

    it('null combatSummary: loud console error, save copy intact, condition write skipped', async () => {
        await setCombatContext(null);
        getRuntimeValue.mockImplementation(withDice('Trip Attack'));
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await runRider('Trip Attack');

        expect(result.payload.description).toContain('Target made STR save DC 15: Failure');
        expect(result.payload.description).toContain('fell Prone');
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('[combatSuperiority] Failed to get combatSummary')
        );
        // The guard's point: with no combatSummary the condition write is
        // SKIPPED — the save copy still lands.
        expect(setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeConditions', expect.anything(), 'test-campaign');
    });
});

// ── picker lanes: Sweeping Attack + Maneuvering Attack ──────────────────

describe('executeAttackRiderManeuver — picker lanes (deferred spend + gates)', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        await resetCombatContext();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // W10(a) spend-on-confirm (owner ruling 2026-12-20 B4-4b — the B4-4 shape
    // extended to the host-opened ally picker): the ally_movement open leg
    // rolls + displays the face but spends NOTHING — the spend intent rides
    // the result (expendedDie) into openManeuveringAllyModal's confirm leg;
    // a cancelled pick wastes nothing. The open log row makes NO spend claim
    // (it flushes while the picker is open and the die is not yet spent —
    // the #866 Commander's Strike precedent).
    it('ally_movement happy: reaction copy + transported spend intent, no handle-time spend', async () => {
        getRuntimeValue.mockImplementation(withDice('Maneuvering Attack'));
        await withAllyCompanion();

        const result = await runRider('Maneuvering Attack');

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Reaction to move');
        expect(result.expendedDie).toBe(true);
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        expect(result.logEntries[0].description).not.toContain('Expend 1 Superiority Die');
    });

    // Owner ruling 2026-12-20 W-MISC #27 (mirrors the Rally MN-016 pre-roll
    // gate): the ally_movement lane gates ally availability BEFORE the roll —
    // the witnessed defect face was roll-then-discard. The picker's offer set
    // is non-self player-type companions, so BOTH a monster-only board and a
    // self-only board (the rider is NOT their own companion) refuse exactly
    // the same way: no roll, no spend, no stamp, refusal log row.
    it.each([
        { label: 'a monster-only board', creatures: [{ name: 'Goblin', type: 'npc' }] },
        { label: 'a board with only the rider', creatures: [{ name: 'TestFighter', type: 'player' }] },
    ])('with no allies ($label): the #27 gate refuses BEFORE the roll', async ({ creatures }) => {
        getRuntimeValue.mockImplementation(withDice('Maneuvering Attack'));
        await setCombatContext({ creatures });

        const result = await runRider('Maneuvering Attack');

        expect(result.type).toBe('popup');
        expect(result.payload).toMatchObject({ type: 'automation_info', name: 'Maneuvering Attack' });
        expect(result.payload.description).toBe('Maneuvering Attack: No allies available to receive the movement grant.');
        expect(result.payload.description).not.toContain('Rolled');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(result.dieValue).toBeUndefined();
        expect(result.expendedDie).toBeUndefined();
        expect(result.logEntries).toHaveLength(1);
        expect(result.logEntries[0]).toMatchObject({
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Maneuvering Attack',
            description: 'Maneuvering Attack: No allies available to receive the movement grant.',
        });
    });

    // fixpass#327: the chooser payload must carry the maneuver's OWN name
    // (maneuverName) so handleSweepingAttackConfirm can forward it to
    // executeSweepingAttack — pinned on a CUSTOM-named row so a hardcoded
    // stock name cannot pass. W10(a) spend-on-confirm (B4-4): the open leg
    // rolls + displays the face but spends NOTHING — the spend intent rides
    // the payload (expendedDie) to the picker's confirm leg.
    it('Sweeping chooser opens on a custom-named row: modal + own-name payload + no open-time spend', async () => {
        getRuntimeValue.mockImplementation(withDice('Custom Sweep'));
        await withSweepingCandidate();

        const result = await runRider('Custom Sweep', { ...HIT, damageType: 'slashing' });

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('sweepingAttackTarget');
        expect(result.payload.maneuverName).toBe('Custom Sweep');
        expect(result.payload.expendedDie).toBe(true);
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        expect(result.logEntries[0].description).not.toContain('Expend 1 Superiority Die');
    });

    // The Sweeping damageType resolver chain, both live legs (leg 1, the live
    // attackInfo type, is exercised by the chooser test above): the #1106
    // census's authored source is the pipeline-stashed lastAttack; fixpass#1164
    // (S85) pins the third leg's read shape — maneuver.automation.damageType,
    // NOT top-level (every other Sweeping fixture is typeless, so a revert to
    // the retired top-level read would pass all other pins silently).
    it.each([
        {
            label: 'the stashed lastAttack',
            row: 'Sweeping Attack',
            extra: { lastAttack: { hit: true, damageType: 'slashing', targetName: 'Goblin', d20Roll: 15, bonus: 7, total: 22 } },
        },
        { label: 'the authored automation.damageType leg', row: 'Sweeping Authored', extra: {} },
    ])('Sweeping damageType resolves from $label — chooser + stash carry the real type', async ({ row, extra }) => {
        getRuntimeValue.mockImplementation(withDice(row, extra));
        await withSweepingCandidate();

        const result = await runRider(row);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('sweepingAttackTarget');
        expect(result.payload.damageType).toBe('slashing');
        expect(result.payload.description).toContain('4 slashing damage');
        const stash = sweepingStash();
        expect(stash).toBeTruthy();
        expect(stash[2].damageType).toBe('slashing');
    });

    // No-fallback law (charter Class A — the #1106 executeManeuver twin): the
    // retired `(console.error(...), 'Slashing')` tail was LOUD-BUT-FABRICATING.
    // No damageType on ANY leg (typeless attackInfo, no lastAttack, row authors
    // none): refuse LOUDLY, ZERO fabricated writes (no stash, no chooser, no
    // spend — 'secondary_damage' spend defers to the picker confirm).
    it('Sweeping with no resolvable damageType refuses loud — no stash, no chooser, no spend', async () => {
        getRuntimeValue.mockImplementation(withDice('Sweeping Attack'));
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await runRider('Sweeping Attack');

        expect(result.type).toBe('popup');
        expect(result.modalName).toBeUndefined();
        expect(result.payload.description).toContain('damage type could not be resolved');
        expect(sweepingStash()).toBeFalsy();
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'sweeping_attack_refused');
        expect(refusal).toBeTruthy();
        expect(refusal.reason).toBe('damage_type_missing');
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('damageType');
    });

    it('Sweeping with no secondary target in range returns a popup and stashes nothing', async () => {
        getRuntimeValue.mockImplementation(withDice('Sweeping Attack'));
        await setCombatContext({
            creatures: [
                { name: 'Goblin' },
                { name: 'TestFighter' },
            ],
        });

        const result = await runRider('Sweeping Attack', { ...HIT, damageType: 'slashing' });

        expect(result.type).toBe('popup');
        expect(result.payload.description).toMatch(/No other creature is within 5 feet of Goblin/);
        expect(sweepingStash()).toBeFalsy();
    });
});

// ── Brutal Strike options lane ───────────────────────────────────────────

describe('executeAttackRiderManeuver — Brutal Strike options lane', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        await resetCombatContext();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // The options lane is IMMEDIATE (no picker, no cancel face) — it keeps the
    // handle-time spend like every other immediate effect (fixpass#1150 S74
    // [b]: the spend rule mirrors the dispatch rule). The damageType resolves
    // from the row's OWN authored type (Class A flip of the retired
    // `|| 'force'` fabrication) or, for the 'same_as_weapon' token, against
    // the attack row's authored type (the frenzyDamageLabel shape) — the raw
    // token never flows into the damage lane.
    it.each([
        { label: 'an authored damageType', row: 'Brutal Strike' },
        { label: "the 'same_as_weapon' token resolving against the attack row", row: 'Brutal Strike Token' },
    ])('Brutal Strike rider applies the resolved type and spends at handle-time — $label', async ({ row }) => {
        getRuntimeValue.mockImplementation(withDice(row));

        const result = await runRider(row, { ...HIT, damageType: 'slashing' });

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Rolled d8 for 4');
        expect(result.payload.description).toContain('Goblin takes 4 slashing damage');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expect.arrayContaining([
            expect.objectContaining({ effect: 'secondary_damage', target: 'Goblin', value: 4, damageType: 'slashing' }),
        ]), 'test-campaign');
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin', 4, ['slashing'], expect.objectContaining({ campaignName: 'test-campaign' }));
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');
        expect(result.logEntries?.[0]).toMatchObject({
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: row,
        });
    });

    // fixpass#667 (INTERCEPT-BLIND face class — the #628 family law): the
    // synchronous interceptors' spread stamps a DECOY finalDamage: 0 on an
    // intercepted row; the applied amount rides damageDealt. Both claim lanes
    // (popup + log) must claim the DEALT amount — never the die value nor the
    // decoy 0. (damageDealt 2 ≠ die 4: a die-value read cannot pass.)
    it('Brutal Strike on an INTERCEPTED row: payload AND log claim the applied damageDealt', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike'));
        applyDamageToTarget.mockResolvedValueOnce({ newHp: 1, intercepted: true, finalDamage: 0, damageDealt: 2, oldHp: 12, interceptedFeature: 'Relentless Endurance' });

        const result = await runRider('Brutal Strike', { ...HIT, damageType: 'slashing' });

        expect(result.payload.description).toContain('Goblin takes 2 slashing damage');
        expect(result.logEntries[0].description).toContain('Goblin takes 2 slashing damage');
    });

    // fixpass#669 (OVER-CLAIM face — the #628 row-claims-what-was-applied
    // law): one honest claim sentence derived once from the APPLIED value
    // feeds BOTH lanes — an engine refusal (loud null contract) or an honest
    // engine 0 (immunity/resistance floor) claims NOTHING in either lane.
    it.each([
        { label: 'an engine refusal (null)', engineResult: null, expectLoudNullContract: true },
        { label: 'an honest engine 0', engineResult: { finalDamage: 0, newHp: 27 }, expectLoudNullContract: false },
    ])('Brutal Strike makes NO damage claim on $label — neither lane claims', async ({ engineResult, expectLoudNullContract }) => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike'));
        applyDamageToTarget.mockResolvedValueOnce(engineResult);
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await runRider('Brutal Strike', { ...HIT, damageType: 'slashing' });

        if (expectLoudNullContract) {
            expect(consoleSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
        }
        expect(result.payload.description).not.toContain('takes');
        expect(result.logEntries[0].description).not.toContain('takes');
    });

    // fixpass#1150 (S74 [b]): the options-lane damageType refusal is ONE shape
    // at both of its pre-spend faces — the token declared against a typeless
    // attack row, and the row authoring no damageType at all (no inference
    // from the attack row's type; the token, not its absence, authorizes the
    // attack-type resolution). Both refuse LOUDLY and PRE-ROLL + PRE-SPEND
    // (refusalLog.js:44's "Nothing spent." is TRUE at this site).
    it.each([
        {
            label: 'the token faces a typeless attack row',
            row: 'Brutal Strike Token',
            attackInfo: HIT,
            refusalType: 'brutal_strike_token_refused',
        },
        {
            label: 'the row authors no damageType at all',
            row: 'Brutal Strike Typeless',
            attackInfo: { ...HIT, damageType: 'slashing' },
            refusalType: 'brutal_strike_typeless_refused',
        },
    ])('Brutal Strike damageType refusal is loud, PRE-ROLL and PRE-SPEND — $label', async ({ row, attackInfo, refusalType }) => {
        getRuntimeValue.mockImplementation(withDice(row));
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await runRider(row, attackInfo);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('damage type could not be resolved');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === refusalType);
        expect(refusal).toBeTruthy();
        expect(refusal.reason).toBe('damage_type_missing');
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('damageType');
    });
});