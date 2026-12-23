// @maintained-by-ai 2026-10-15: 2026-12-22
// executeAttackRider.js lane — executeAttackRiderManeuver() direct contracts:
// guard short-circuits (not-found / no-dice), the #27 ally_movement pre-roll
// ally gate (Rally MN-016 gateRallyAllies shape), die roll + expend, each
// save-outcome effect branch (prone / push / goad / frightened / disarm /
// distracting / ally_movement), the Brutal Strike attack_rider-options branch
// (fixpass#1150 S74: the automation.damageType disk read + the pre-roll
// damageType gate + the handle-time spend on the immediate options lane),
// the Sweeping Attack chooser (modal + payload-name + no-candidates popup +
// the fixpass#1164 S85 third-chain-leg automation.damageType read-shape pin),
// and the null-combatSummary guard.
// Deliberately NOT duplicated here: the size gate (executeAttackRider.mn015 +
// validateSizeLimit.mn015), save-DC resolution and the MN-020 success-branch log
// (executeAttackRider.mn020), the Maneuvering grant internals
// (executeAttackRider.maneuveringGrant), and the executeManeuver router's own
// effect implementations (combatSuperiorityHandlerManeuver-attack).
import { describe, it, expect, vi, beforeEach } from 'vitest';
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
        { name: 'Trip Attack', effect: 'prone', trigger: 'weapon_attack_hit', saveType: 'STR', conditionInflicted: 'Prone', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Pushing Attack', effect: 'push', trigger: 'weapon_attack_hit', saveType: 'STR', value: 15, damageBonus: true, actionType: 'attack_rider' },
        { name: 'Goading Attack', effect: 'goad', trigger: 'weapon_attack_hit', saveType: 'WIS', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Disarming Attack', effect: 'disarm', trigger: 'weapon_attack_hit', saveType: 'STR', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Menacing Attack', effect: 'frightened', trigger: 'weapon_attack_hit', saveType: 'WIS', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Distracting Strike', effect: 'distracting_strike_advantage', trigger: 'weapon_attack_hit', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Maneuvering Attack', effect: 'ally_movement', trigger: 'weapon_attack_hit', damageBonus: true, actionType: 'attack_rider' },
        { name: 'Precision Attack', effect: 'attack_roll_bonus', trigger: 'attack_roll_miss', actionType: 'attack_rider' },
        { name: 'Sweeping Attack', effect: 'secondary_damage', trigger: 'melee_weapon_attack_hit', damageBonus: false, actionType: 'attack_rider' },
        // fixpass#327: custom-named sibling row — proves the rider chooser
        // payload carries the maneuver's OWN name end-to-end (PP95 reader contract).
        { name: 'Custom Sweep', effect: 'secondary_damage', trigger: 'melee_weapon_attack_hit', damageBonus: false, actionType: 'attack_rider' },
        // fixpass#1164 (S85): the Sweeping leg's THIRD chain leg reads
        // maneuver.automation?.damageType (the #1150[a] disk shape — census:
        // zero maneuvers.json rows carry a top-level damageType or an
        // automation field on current disk). This row pins the leg's read:
        // typeless production attack legs + no lastAttack ⇒ the authored
        // nested type is the resolver's last leg. A faithful belt pin for a
        // future authored row, not a production shape.
        { name: 'Sweeping Authored', effect: 'secondary_damage', trigger: 'melee_weapon_attack_hit', damageBonus: false, actionType: 'attack_rider', automation: { damageType: 'slashing' } },
        // MN-015 real-data shape carries sizeLimit ("large_or_smaller") — omitted here
        // so these lane's Trip/Push tests never hit the size gate (getMonsterData is
        // unmocked); the gate itself is pinned in executeAttackRider.mn015 /
        // validateSizeLimit.mn015.
        // fixpass#1150 (S74 [a] — the read-shape fix): the options-lane rows
        // author damageType at the disk class-feature shape the executor
        // consumes — maneuver.automation.damageType (the ONLY attack_rider
        // options shape the app authors: 2024/classes.json:399-418 census;
        // zero maneuvers.json rows carry an automation field on current disk —
        // the lane is production-dead, kept honest per owner ruling #5). The
        // fixtures' retired top-level damageType fields were the legacy shape
        // — migrated with the read, per the no-legacy law.
        // Class A healthy control: the rider row authors its OWN explicit type
        // at the read — the retired `|| 'force'` tail's bytes are replaced by
        // an authored type (byte-identity control).
        { name: 'Brutal Strike', effect: 'secondary_damage', trigger: 'strength_attack_hit_after_reckless', damageBonus: true, actionType: 'attack_rider', automation: { type: 'attack_rider', damageType: 'slashing', options: [{ name: 'Forceful Blow', effect: 'push_15ft' }] } },
        // Class C token sibling: authors the 'same_as_weapon' token at the read
        // — resolves against the attack row's authored type (the
        // frenzyDamageLabel shape), or refuses when the attack row has none.
        { name: 'Brutal Strike Token', effect: 'secondary_damage', trigger: 'strength_attack_hit_after_reckless', damageBonus: true, actionType: 'attack_rider', automation: { type: 'attack_rider', damageType: 'same_as_weapon', options: [{ name: 'Forceful Blow', effect: 'push_15ft' }] } },
        // Corrupt-face sibling: the disk maneuvers.json shape (no authored
        // damageType anywhere) — the face the retired `|| 'force'` tail used
        // to launder; now a loud PRE-ROLL refusal with zero writes.
        { name: 'Brutal Strike Typeless', effect: 'secondary_damage', trigger: 'strength_attack_hit_after_reckless', damageBonus: true, actionType: 'attack_rider', automation: { type: 'attack_rider', options: [{ name: 'Forceful Blow', effect: 'push_15ft' }] } },
        { name: 'Evasive Footwork', effect: 'ac_bonus_disengage', actionType: 'bonus_action' },
        { name: 'Feinting Attack', effect: 'advantage_and_damage', actionType: 'bonus_action' },
        { name: 'Lunging Attack', effect: 'dash_and_damage', actionType: 'bonus_action' },
        { name: 'Rally', effect: 'temp_hp', actionType: 'bonus_action', extraHpExpression: '1d4' },
        { name: "Commander's Strike", effect: null, actionType: 'grant_attack' },
        { name: 'Bait and Switch', effect: 'ac_bonus_and_swap', actionType: 'movement' },
        { name: 'Ambush', actionType: 'skill_check', skills: ['Stealth'], initiativeBonus: true, dieExpression: 'superiority_die' },
        { name: 'Tactical Assessment', actionType: 'skill_check', skills: ['Insight'], ability: 'Wisdom', dieExpression: 'superiority_die' },
        { name: 'Commanding Presence', actionType: 'skill_check', reactionSaveType: 'WIS', reactionEffect: 'disadvantage_next_attack', reactionDuration: 'until_end_of_next_turn' },
        { name: 'Parry', effect: 'damage_reduction', actionType: 'reaction' },
        { name: 'Riposte', effect: 'melee_attack_reaction', actionType: 'reaction' },
    ]),
    loadWildMagicSurgeTable: vi.fn(async () => []),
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

// clearAllMocks does not restore mockResolvedValue implementations, so tests
// that mutate getCombatContext (null combatSummary, sweeping candidates) would
// leak into later tests — re-arm the default combat context before every test.
const resetCombatContext = async () => {
    const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
    damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }] });
};

// ── executeAttackRiderManeuver ─────────────────────────────────────────

describe('executeAttackRiderManeuver', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        await resetCombatContext();
    });

    it('returns error popup when maneuver not found', async () => {
        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Nonexistent Maneuver',
            { weaponType: 'melee', hit: true }
        );

        expect(result.type).toBe('popup');
        expect(result.payload.type).toBe('automation_info');
        expect(result.payload.description).toContain('not found');
    });

    it('returns error popup when no dice and no relentless', async () => {
        getRuntimeValue.mockImplementation(withDice('Trip Attack', { superiorityDice: 0 }));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Trip Attack',
            { weaponType: 'melee', hit: true }
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('No Superiority Dice remaining');
        // S262 (refusal-row family closure): the press-time exhaustion gate is a
        // genuine Face-D denial (before the size/ally/damageType gates and the
        // roll/spend) — it now carries the fleet W13=A row (token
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

    it('rolls die, deducts superiority die, and returns popup with description', async () => {
        getRuntimeValue.mockImplementation(withDice('Trip Attack'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Trip Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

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

    it('handles save failure with prone effect', async () => {
        getRuntimeValue.mockImplementation(withDice('Trip Attack'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Trip Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.payload.description).toContain('Target made STR save DC 15: Failure');
        expect(result.payload.description).toContain('fell Prone');
        expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', expect.arrayContaining(['prone']), 'test-campaign');
    });

    it('handles save failure with push effect', async () => {
        getRuntimeValue.mockImplementation(withDice('Pushing Attack'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Pushing Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.payload.description).toContain('was pushed 15 feet');
        expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects', expect.arrayContaining([
            expect.objectContaining({ effect: 'push', value: 15 }),
        ]), 'test-campaign');
    });

    it('handles save failure with goad effect', async () => {
        getRuntimeValue.mockImplementation(withDice('Goading Attack'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Goading Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.payload.description).toContain('Disadvantage on attacks against targets other than you');
    });

    it('handles save failure with frightened effect and expiration', async () => {
        getRuntimeValue.mockImplementation(withDice('Menacing Attack'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Menacing Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.payload.description).toContain('Frightened');
        expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', expect.arrayContaining(['frightened']), 'test-campaign');
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            targetName: 'Goblin',
            effects: [{ type: 'condition', condition: 'frightened' }],
            rounds: 2,
        }));
    });

    it('handles distracting_strike_advantage effect', async () => {
        getRuntimeValue.mockImplementation(withDice('Distracting Strike'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Distracting Strike',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.payload.description).toContain('next attack against Goblin');
        expect(result.payload.description).toContain('Advantage');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expect.arrayContaining([
            expect.objectContaining({ effect: 'distracting_strike_advantage', target: 'Goblin' }),
        ]), 'test-campaign');
    });

    it('returns sweeping chooser modal for secondary_damage effect', async () => {
        getRuntimeValue.mockImplementation(withDice('Sweeping Attack'));

        const combatContext = {
            creatures: [
                { name: 'Goblin', position: { gridX: 1, gridY: 1 } },
                { name: 'Skeleton', position: { gridX: 2, gridY: 1 } },
            ],
        };

        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(combatContext);

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Sweeping Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('sweepingAttackTarget');
        // W10(a) spend-on-confirm (owner ruling 2026-12-20 B4-4): the open leg
        // rolls + displays the face but spends NOTHING — the spend intent rides
        // the payload to the picker's confirm leg (spendSuperiorityDieOnConfirm,
        // shared with the executeManeuver.js runSweepingAttack producer); a
        // cancelled pick wastes nothing. The open log row makes NO spend claim
        // (it flushes while the picker is open and the die is not yet spent —
        // the #866 Commander's Strike precedent).
        expect(result.payload.expendedDie).toBe(true);
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        expect(result.logEntries[0].description).not.toContain('Expend 1 Superiority Die');
    });

    // Class C twin pin (#1106 — the executeManeuver.js runSweepingAttack
    // guard, pinned in executeManeuver.mn018.test.js): the PRODUCTION
    // attackInfo shape (buildRiderAttackInfo / the attackContext writer stamp
    // NO damageType) falls through to the stashed lastAttack — the #1106
    // census's authored source (the attack pipeline stamps damageType beside
    // the roll). The chooser + stash carry the lastAttack's real type.
    it('Sweeping Attack: a typeless attackInfo falls through to the stashed lastAttack damageType', async () => {
        getRuntimeValue.mockImplementation(withDice('Sweeping Attack', {
            lastAttack: { hit: true, damageType: 'slashing', targetName: 'Goblin', d20Roll: 15, bonus: 7, total: 22 },
        }));

        const combatContext = {
            creatures: [
                { name: 'Goblin', position: { gridX: 1, gridY: 1 } },
                { name: 'Skeleton', position: { gridX: 2, gridY: 1 } },
            ],
        };
        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(combatContext);

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Sweeping Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('sweepingAttackTarget');
        expect(result.payload.damageType).toBe('slashing');
        const stash = setRuntimeValue.mock.calls.find(c => c[1] === 'pendingSweepingAttack');
        expect(stash[2].damageType).toBe('slashing');
    });

    // Class A corrupt-face refusal pin (the #1106 twin — executeManeuver.mn018
    // test: the retired `(console.error(...), 'Slashing')` tail was
    // LOUD-BUT-FABRICATING — it logged the defect and then still fabricated a
    // type into the stash + chooser payload + confirm-leg damage). No
    // damageType on ANY leg (typeless production attackInfo, no lastAttack,
    // the maneuvers.json row authors none): refuse LOUDLY, ZERO fabricated
    // writes (no stash, no chooser, no spend — 'secondary_damage' spend
    // defers to the picker confirm).
    it('Sweeping Attack: no damageType on any leg refuses loud — no stash, no chooser, no spend', async () => {
        getRuntimeValue.mockImplementation(withDice('Sweeping Attack'));
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Sweeping Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.type).toBe('popup');
        expect(result.modalName).toBeUndefined();
        expect(result.payload.description).toContain('damage type could not be resolved');
        const stash = setRuntimeValue.mock.calls.find(c => c[1] === 'pendingSweepingAttack');
        expect(stash).toBeFalsy();
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'sweeping_attack_refused');
        expect(refusal).toBeTruthy();
        expect(refusal.reason).toBe('damage_type_missing');
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('damageType');
        errSpy.mockRestore();
    });

    // fixpass#1164 (S85): the third chain leg's READ-SHAPE pin — the row
    // authors damageType at maneuver.automation.damageType (the #1150[a]
    // disk shape); with BOTH attack legs typeless (the production
    // buildRiderAttackInfo / attackContext writer shape) and no lastAttack
    // stash, the nested read is the resolver's last leg — the picker opens
    // carrying the authored type. Closes the regression hole: every other
    // Sweeping fixture is typeless, so a revert to the retired top-level
    // read (or a deletion of the leg) would pass all other pins silently.
    it('Sweeping Attack: an automation.damageType row resolves via the third chain leg', async () => {
        getRuntimeValue.mockImplementation(withDice('Sweeping Authored'));

        const combatContext = {
            creatures: [
                { name: 'Goblin', position: { gridX: 1, gridY: 1 } },
                { name: 'Skeleton', position: { gridX: 2, gridY: 1 } },
            ],
        };
        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(combatContext);

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Sweeping Authored',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('sweepingAttackTarget');
        expect(result.payload.damageType).toBe('slashing');
        expect(result.payload.description).toContain('4 slashing damage');
        const stash = setRuntimeValue.mock.calls.find(c => c[1] === 'pendingSweepingAttack');
        expect(stash[2].damageType).toBe('slashing');
        // W10(a) spend-on-confirm: the open leg spends NOTHING — the spend
        // intent rides the payload to the picker's confirm leg.
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), 'test-campaign');
    });

    // fixpass#327: the rider chooser payload must carry the maneuver's OWN name
    // (maneuverName) so handleSweepingAttackConfirm can forward it to
    // executeSweepingAttack — the bait/commander/rally sibling idiom.
    it('carries the maneuver name on the sweeping chooser payload (custom-name lane)', async () => {
        getRuntimeValue.mockImplementation(withDice('Custom Sweep'));

        const combatContext = {
            creatures: [
                { name: 'Goblin', position: { gridX: 1, gridY: 1 } },
                { name: 'Skeleton', position: { gridX: 2, gridY: 1 } },
            ],
        };

        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(combatContext);

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Custom Sweep',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('sweepingAttackTarget');
        expect(result.payload.maneuverName).toBe('Custom Sweep');
    });

    it('handles disarm effect description', async () => {
        getRuntimeValue.mockImplementation(withDice('Disarming Attack'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Disarming Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.payload.description).toContain('dropped the object');
    });

    it('appends ally movement reaction text for ally_movement effect', async () => {
        getRuntimeValue.mockImplementation(withDice('Maneuvering Attack'));

        // #27 gate: the fired lane needs the picker's offer set — a
        // player-type companion on the board (the default monster-only
        // context would refuse BEFORE the roll; pinned below).
        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'Goblin', type: 'npc' },
                { name: 'HeroesFeastBard', type: 'player' },
            ],
        });

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Maneuvering Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Reaction to move');
    });

    // W10(a) spend-on-confirm (owner ruling 2026-12-20 B4-4b — the B4-4 shape
    // extended to the host-opened ally picker): the ally_movement open leg
    // rolls + displays the face but spends NOTHING — the spend intent rides
    // the result (expendedDie) to openManeuveringAllyModal's confirm leg
    // (spendSuperiorityDieOnConfirm); a cancelled pick wastes nothing. The
    // open log row makes NO spend claim (it flushes while the picker is open
    // and the die is not yet spent — the #866 Commander's Strike precedent).
    it('defers the ally_movement die spend to the picker confirm — no handle-time spend, transported spend intent', async () => {
        getRuntimeValue.mockImplementation(withDice('Maneuvering Attack'));

        // #27 gate: a player-type companion on the board (see above).
        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue({
            creatures: [
                { name: 'Goblin', type: 'npc' },
                { name: 'HeroesFeastBard', type: 'player' },
            ],
        });

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Maneuvering Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.type).toBe('popup');
        expect(result.expendedDie).toBe(true);
        expect(setRuntimeValue).not.toHaveBeenCalledWith('TestFighter', 'superiorityDice', expect.anything(), 'test-campaign');
        expect(result.logEntries[0].description).not.toContain('Expend 1 Superiority Die');
    });

    // Owner ruling 2026-12-20 W-MISC #27 (mirrors the Rally MN-016 pre-roll
    // gate pin in executeActionManeuvers.rally.test.js): the ally_movement
    // lane gates ally availability BEFORE the roll. The witnessed defect face
    // was roll-then-discard: the executor rolled, the host's no-allies branch
    // then discarded the ALREADY-ROLLED die with zero spend — the player saw
    // "Rolled d8 for X" then nothing. The gate refuses with the Rally shape:
    // automation_info popup + ability_use log row, no die, no spend, no
    // stamp. The picker's offer set is non-self player-type companions — a
    // monster-only board (the witnessed face) has none.
    it('with no player-type allies: refusal BEFORE the roll — no roll, no spend, no "Rolled" copy, refusal log entry', async () => {
        getRuntimeValue.mockImplementation(withDice('Maneuvering Attack'));

        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue({
            creatures: [{ name: 'Goblin', type: 'npc' }],
        });

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Maneuvering Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.type).toBe('popup');
        expect(result.payload).toMatchObject({ type: 'automation_info', name: 'Maneuvering Attack' });
        expect(result.payload.description).toBe('Maneuvering Attack: No allies available to receive the movement grant.');
        expect(result.payload.description).not.toContain('Rolled');
        // Gate-at-handle (Rally MN-016 shape): nothing rolls, nothing spends,
        // nothing stamps — the refusal carries its own log row (flushed by the
        // host's log lane); no dieValue means the picker gate AND the
        // damage-fold gate both decline it (producer-mirroring refusal shape).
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

    // The gate's self-exclusion leg: the rider alone on the board is NOT their
    // own companion — a self-only context refuses exactly like a monster-only
    // one (no roll, no spend).
    it('with only the rider on the board: the self-exclusion leg refuses — no roll, no spend', async () => {
        getRuntimeValue.mockImplementation(withDice('Maneuvering Attack'));

        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue({
            creatures: [{ name: 'TestFighter', type: 'player' }],
        });

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Maneuvering Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Maneuvering Attack: No allies available to receive the movement grant.');
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('logs console error but still resolves when getCombatContext returns null', async () => {
        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(null);

        getRuntimeValue.mockImplementation(withDice('Trip Attack'));

        const consoleSpy = vi.spyOn(console, 'error');

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Trip Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.payload.description).toContain('Target made STR save DC 15: Failure');
        expect(result.payload.description).toContain('fell Prone');
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('[combatSuperiority] Failed to get combatSummary')
        );
        consoleSpy.mockRestore();
    });

    it('saveType with no target appends the save prompt description with conditionInflicted', async () => {
        getRuntimeValue.mockImplementation(withDice('Trip Attack'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Trip Attack',
            { weaponType: 'melee', hit: true }
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Target must make a STR save DC 15 or gain Prone condition');
        expect(result.payload.description).toContain('Added 4 to the damage roll');
    });
});

// ── executeAttackRiderManeuver - attack_rider options (Brutal Strike) ─

describe('executeAttackRiderManeuver - attack_rider options', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        await resetCombatContext();
    });

    it('Brutal Strike: writes secondary_damage targetEffect and applies rider damage', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Brutal Strike',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Rolled d8 for 4');
        // Class A flip: the retired `|| 'force'` fabrication is replaced by the
        // row's OWN authored type — the mechanics bytes are unchanged.
        expect(result.payload.description).toContain('Goblin takes 4 slashing damage');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expect.arrayContaining([
            expect.objectContaining({ effect: 'secondary_damage', target: 'Goblin', value: 4, damageType: 'slashing' }),
        ]), 'test-campaign');
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin', 4, ['slashing'], expect.objectContaining({ campaignName: 'test-campaign' }));
        // fixpass#1150 (S74 [b] — the spend gap, honest): the options lane is
        // IMMEDIATE (no picker, no cancel face) — it keeps the handle-time
        // spend like every other immediate effect; the die is not free. The
        // deferred-spend sides (Sweeping open / ally_movement open) stay
        // pinned in their own tests above.
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');
        expect(result.logEntries?.[0]).toMatchObject({
            type: 'ability_use',
            characterName: 'TestFighter',
            abilityName: 'Brutal Strike',
        });
    });

    // fixpass#667 (INTERCEPT-BLIND face class): the Brutal Strike rider on an
    // INTERCEPTED row — the engine APPLIED the die damage, then a feature
    // intercepted the drop-to-0 (applyDamage.js:852 stamps damageDealt on
    // every intercept row; the synchronous interceptors' spread leaves a DECOY
    // finalDamage: 0). The retired `result?.finalDamage > 0` gate read the
    // decoy and dropped the rider's damage sentence for damage that WAS
    // applied — the dealt amount belongs to the claim.
    it('Brutal Strike on an INTERCEPTED row claims the dealt damageDealt — never the decoy finalDamage: 0', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike'));
        applyDamageToTarget.mockResolvedValueOnce({ newHp: 1, intercepted: true, finalDamage: 0, damageDealt: 4, oldHp: 12, interceptedFeature: 'Relentless Endurance' });

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Brutal Strike',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        // The intercept mitigated the drop-to-0, NOT the application: the
        // sentence claims the DEALT 4 (damageDealt), not the decoy 0.
        expect(result.payload.description).toContain('Goblin takes 4 slashing damage');
    });

    // fixpass#667: the null-refusal leg of the same face — the honest-null
    // contract speaks loudly and the rider claims NO damage sentence.
    it('Brutal Strike on an engine refusal makes no damage claim — loud null contract, no sentence', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike'));
        applyDamageToTarget.mockResolvedValueOnce(null);
        const consoleSpy = vi.spyOn(console, 'error');

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Brutal Strike',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(consoleSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
        expect(result.payload.description).not.toContain('Goblin takes');

        consoleSpy.mockRestore();
    });

    // fixpass#669 (OVER-CLAIM face — the #628 family law): the base LOG entry
    // used to claim `${targetName} takes ${dieValue} … damage` UNCONDITIONALLY
    // — an over-claim on engine refusal. The row claims exactly what was
    // APPLIED: refusal ⇒ NO claim in the log either.
    it('Brutal Strike LOG entry makes NO damage claim on an engine refusal — the #628 row-claims-what-was-applied law', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike'));
        applyDamageToTarget.mockResolvedValueOnce(null);
        const consoleSpy = vi.spyOn(console, 'error');

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Brutal Strike',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(result.logEntries[0].description).not.toContain('takes');

        consoleSpy.mockRestore();
    });

    // fixpass#669: the same law on an INTERCEPTED row — the log claims the
    // APPLIED amount (damageDealt; resistance shrank the die 4 → 2 before
    // Relentless Endurance intercepted the drop-to-0), never the die value
    // nor the decoy finalDamage: 0.
    it('Brutal Strike LOG entry claims the applied damageDealt on an INTERCEPTED row — never the die value nor the decoy 0', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike'));
        applyDamageToTarget.mockResolvedValueOnce({ newHp: 1, intercepted: true, finalDamage: 0, damageDealt: 2, oldHp: 12, interceptedFeature: 'Relentless Endurance' });

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Brutal Strike',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(result.logEntries[0].description).toContain('Goblin takes 2 slashing damage');
        expect(result.payload.description).toContain('Goblin takes 2 slashing damage');
    });

    // fixpass#669: the honest engine-resolved 0 (immunity/resistance floor) —
    // neither lane claims damage (the old LOG entry claimed the die regardless).
    it('Brutal Strike makes NO damage claim on an honest engine 0 — neither lane claims', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike'));
        applyDamageToTarget.mockResolvedValueOnce({ finalDamage: 0, newHp: 27 });

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Brutal Strike',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(result.payload.description).not.toContain('takes');
        expect(result.logEntries[0].description).not.toContain('takes');
    });

    // Class C token-resolution pin (the frenzyDamageLabel shape —
    // attackRollBonuses.js): the rider authors the 'same_as_weapon' token at
    // the read; the type resolves against the attack row's OWN authored type
    // (the disk census: attack rows derive damage_type from equipment.json).
    // The raw token never flows into the damage lane.
    it('Brutal Strike same_as_weapon resolves against the attack row type — never leaks the token', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike Token'));

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Brutal Strike Token',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(result.payload.description).toContain('Goblin takes 4 slashing damage');
        expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', expect.arrayContaining([
            expect.objectContaining({ effect: 'secondary_damage', target: 'Goblin', value: 4, damageType: 'slashing' }),
        ]), 'test-campaign');
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.anything(), 'Goblin', 4, ['slashing'], expect.objectContaining({ campaignName: 'test-campaign' }));
    });

    // Corrupt-face refusal pin (the PRODUCTION producer shape — neither
    // buildRiderAttackInfo nor the attackContext writer stamps damageType):
    // the token is declared but the attack row carries no type → refuse LOUDLY
    // with zero fabricated writes (no effect bucket, no damage, no claim; the
    // fleet logFeatureRefusal row is the log face).
    it('Brutal Strike same_as_weapon with a typeless attack row declines loud — zero writes', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike Token'));
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Brutal Strike Token',
            { weaponType: 'melee', hit: true, targetName: 'Goblin' }
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('damage type could not be resolved');
        expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects', expect.anything(), 'test-campaign');
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        // fixpass#1150 (S74 [b]): the refusal is PRE-ROLL + PRE-SPEND — no die
        // rolled, no die spent (the MN-015/#27 doctrine: a refusal never
        // expends a die; refusalLog.js:44's "Nothing spent." is TRUE at this
        // site — the #1119 pre-spend-true requirement).
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'brutal_strike_token_refused');
        expect(refusal).toBeTruthy();
        expect(refusal.reason).toBe('damage_type_missing');
        expect(errSpy).toHaveBeenCalledTimes(1);
        expect(String(errSpy.mock.calls[0][0])).toContain('damageType');
        errSpy.mockRestore();
    });

    // Corrupt-face refusal pin (the disk maneuvers.json shape): the rider row
    // authors NO damageType anywhere — the face the retired `|| 'force'` tail
    // used to launder. Loud refusal, zero writes — no inference from the
    // attack row's type (the token, not its absence, is what authorizes the
    // attack-type resolution). The healthy explicit-type control above is the
    // byte-identity counterpart.
    it('Brutal Strike with no authored damageType declines loud — zero writes, never the fabricated force', async () => {
        getRuntimeValue.mockImplementation(withDice('Brutal Strike Typeless'));
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Brutal Strike Typeless',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('damage type could not be resolved');
        expect(setRuntimeValue).not.toHaveBeenCalledWith('campaign', 'targetEffects', expect.anything(), 'test-campaign');
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        // fixpass#1150 (S74 [b]): the refusal is PRE-ROLL + PRE-SPEND — no die
        // rolled, no die spent (the MN-015/#27 doctrine: a refusal never
        // expends a die; refusalLog.js:44's "Nothing spent." is TRUE at this
        // site — the #1119 pre-spend-true requirement).
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        const refusal = addEntry.mock.calls.map(c => c[1]).find(e => e.automationType === 'brutal_strike_typeless_refused');
        expect(refusal).toBeTruthy();
        expect(refusal.reason).toBe('damage_type_missing');
        expect(errSpy).toHaveBeenCalledTimes(1);
        errSpy.mockRestore();
    });
});

// ── executeAttackRiderManeuver - no secondary targets ──────────────────

describe('executeAttackRiderManeuver - no secondary targets', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        await resetCombatContext();
    });

    it('returns popup when no secondary targets available', async () => {
        getRuntimeValue.mockImplementation(withDice('Sweeping Attack'));

        const combatContext = {
            creatures: [
                { name: 'Goblin' },
                { name: 'TestFighter' },
            ],
        };

        const damageUtils = await import('../../../../services/rules/combat/damageUtils.js');
        damageUtils.getCombatContext.mockResolvedValue(combatContext);

        const result = await executeAttackRiderManeuver(
            { name: 'Test', automation: { type: 'combat_superiority' } },
            makePlayerStats(),
            'test-campaign',
            'Sweeping Attack',
            { weaponType: 'melee', hit: true, targetName: 'Goblin', damageType: 'slashing' }
        );

        expect(result.type).toBe('popup');
        expect(result.payload.description).toMatch(/No other creature is within 5 feet of Goblin/);
    });
});
