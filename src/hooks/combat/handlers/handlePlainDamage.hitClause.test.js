// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Generic MA-0010 hit-clause lane owner (family map in
// handlePlainDamage.ma1732-wyvern-sting-poisoned-grant.test.js): grant
// payload + provenance meta + reason bytes, clause-absent/unresolved-hit
// zero-write, already-active merge/dedupe, Large-or-smaller size ladder
// (incl. Huge refusal, 'Medium or Small' range parse, and the size-absent
// lenient branch), the PFEG-ward vs generic condition-immunity suppression
// trace matrix (SP-094/F-5.7-C), and the buildHitConditionClause null
// negatives deferred here by
// handlePlainDamage.ma1489-life-drain.test.js (the parseHitHpMaxReduce
// truth tables live in MonsterCardHelpers.ma1645-nightbringer-bite-drain
// .test.js). Per-row monsters.json bytes are pinned ONCE by the catalogue
// test below; lane execution is shape-identical across rows, so the
// end-to-end run covers each clause shape (cond+DC, cond-only, te-only,
// combined) with one representative row — the te-only row is the
// aberrant-spirit-slaad Claw, the producer-side no_healing pin
// healingBlock.test.js's header delegates here (the gate's reader truth
// table lives in healingBlock.test.js itself; the hand-crafted consumer
// fixture this file used to hold was removed 2026-12-24 as redundant).
// te→attack-mode consumer folds are NOT repeated here:
// conditionEffectsCompute.test.js (registry census) and
// conditionEffects.test.js (combineAttackModes matrix) own those bytes.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    parseConstant: vi.fn(() => null),
    formatDamageFormula: vi.fn((formula) => formula),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/rules/combat/aoeService.js', () => ({
    getAffectedCreatures: vi.fn(),
    processAoeNpcs: vi.fn(),
    sendAoePlayerSaves: vi.fn(),
}));

vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    readAoeContext: vi.fn(),
    hasPotentCantrip: vi.fn(),
    isMagicMissileImmune: vi.fn(),
    hasSoulstitchProtection: vi.fn(),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success, _dcSuccess) => success ? Math.floor(total / 2) : total),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: vi.fn(),
    getActiveTargetEffect: vi.fn(() => null),
    getEffectDefinition: vi.fn((key) => ({ effect: key, label: key, group: 'Test' })),
}));

vi.mock('../../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('../../rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(),
}));

vi.mock('../../rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';
import { playerIsImmuneToCondition } from '../../../services/combat/automation/automationService.js';
import { buildHitConditionClause } from '../../../components/encounter/MonsterCardHelpers.js';
import { registerTargetEffect, getEffectDefinition } from '../../../services/combat/conditions/targetEffectDefinitions.js';
import { addExpiration } from '../../../services/rules/effects/expirationQueue.js';
import monsters from '../../../../public/data/monsters.json';

const TARGET = 'Bandit 1';

// Registry labels for the te lane (targetEffectDefinitions.js, MA-0016 family).
const TE_LABELS = {
    no_healing: "Can't Regain Hit Points",
    no_reactions: 'No Reactions',
    disadvantage_attack_rolls: 'Attacks Disadv Until Source\'s Next Turn',
    disadvantage_next_attack: 'Disadv On Next Attack Roll',
    attached: 'Attached',
    speed_reduction: 'Speed Reduced',
    frozen_grip: 'Frozen Grip',
    distracting_strike_advantage: 'Next Attack Adv vs Target',
};

const deps = {
    characterName: TARGET,
    campaignName: 'test-campaign',
    characters: [
        { name: TARGET, computedStats: { armorClass: 12 } },
    ],
    setPopupHtml: vi.fn(),
    logEntry: vi.fn(),
    pendingSaves: {},
};

beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue(null);
    getEffectDefinition.mockImplementation((key) => ({ effect: key, label: TE_LABELS[key] || key, description: `${key} applied`, group: 'Test' }));
    applyDamageToTarget.mockReturnValue({ finalDamage: 10, newHp: 989, damageReduced: false });
    loadCombatSummary.mockResolvedValue({
        creatures: [{ name: TARGET, type: 'npc', size: 'Medium', ac: 12, currentHp: 999, maxHp: 999 }],
    });
});

function findAction(monsterIndex, actionName) {
    const monster = monsters.find(m => m.index === monsterIndex);
    const action = monster?.actions?.find(a => a.name === actionName);
    if (!action) throw new Error(`monsters.json row missing: ${monsterIndex} / ${actionName}`);
    return action;
}

function runtimeWrite(key) {
    return setRuntimeValue.mock.calls.find(c => c[1] === key);
}

function capitalize(c) {
    return c.charAt(0).toUpperCase() + c.slice(1);
}

function makeDeps(characterName) {
    return { ...deps, characterName, logEntry: vi.fn(), setPopupHtml: vi.fn() };
}

function conditionLogs(logEntry) {
    return logEntry.mock.calls.map(c => c[0]).filter(e => e.type === 'condition' && e.action === 'applied');
}

// One resolved-hit roll through the full lane with the row's clause attached.
async function resolveHit(action, attackerName) {
    const rowDeps = makeDeps(attackerName);
    const fn = createLogDamageAndShow(rowDeps);
    await fn({
        name: action.name,
        formula: action.damage_dice_primary,
        total: 10,
        rolls: [7],
        modifier: 3,
        context: {
            targetName: TARGET,
            damageType: action.damage_type_primary,
            attackerName,
            hitClause: buildHitConditionClause(action),
        },
    });
    return rowDeps.logEntry;
}

// ── Data catalogue over every authored monsters.json hit-clause row ──
// [index, action, attack_bonus, primary dice, damage type, hit_conditions, escape_dc, hit_target_effect]
// Expectations verified against public/data/monsters.json (MA-0010/0016/0018/0287/0288/0291/0302/0320/
// 0334/0335/0354/0361/0366/0434/0442/0443/0477/0480/0487/0490/0499/0508/0522/0527/0542/0546/0550/0553/
// 0556/0600/0602/0605/0609/0691/0704/0733/0984/0995/1012/1084/1240/1259/1273/1274/1435/1437/1531/1651/
// 1655/1664/1680/1688/1690/1723/1726/1727 lane family).
const HIT_CLAUSE_ROWS = [
    ['aberrant-cultist', 'Tentacle Lash', 7, '1d6 + 4', 'Slashing', ['grappled', 'restrained'], 14, null],
    ['aberrant-spirit-slaad', 'Claw', null, '1d10+3+spell level', 'Slashing', [], null, 'no_healing'],
    ['aboleth', 'Tentacle', 9, '2d6 + 5', 'Bludgeoning', ['grappled'], 14, null],
    ['ankylosaurus', 'Tail', 6, '1d10 + 4', 'Bludgeoning', ['prone'], null, null],
    ['arch-hag', 'Spectral Claw', 14, '3d6 + 7', 'Force', ['prone'], null, null],
    ['assassin', 'Shortsword', 7, '1d6 + 4', 'Piercing', ['poisoned'], null, null],
    ['animated-rug-of-smothering', 'Smother', 5, '2d6 + 3', 'Bludgeoning', ['blinded', 'grappled', 'restrained'], 13, null],
    ['ankheg', 'Bite', 5, '2d6 + 3', 'Slashing', ['grappled'], 13, null],
    ['balor', 'Flame Whip', 14, '3d6 + 8', 'Force', ['prone'], null, null],
    ['balor', 'Lightning Blade', 14, '3d8 + 8', 'Force', [], null, 'no_reactions'],
    ['barlgura', 'Thrash', 7, '1d10 + 4', 'Bludgeoning', ['prone'], null, null],
    ['barbed-devil', 'Claws', 6, '2d6 + 3', 'Piercing', ['grappled'], 13, null],
    ['bearded-devil', 'Beard', 5, '1d8 + 3', 'Piercing', ['poisoned'], null, 'no_healing'],
    ['brown-bear', 'Claw', 5, '1d4 + 3', 'Slashing', ['prone'], null, null],
    ['bugbear-stalker', 'Morningstar', 5, '2d8 + 3', 'Piercing', ['grappled'], 13, null],
    ['bugbear-warrior', 'Grab', 4, '2d6 + 2', 'Bludgeoning', ['grappled'], 12, null],
    ['centaur-warden', 'Sun Ray', 7, '3d6 + 4', 'Radiant', ['blinded'], null, null],
    ['chain-devil', 'Chain', 7, '2d6 + 4', 'Slashing', ['grappled', 'restrained'], 14, null],
    ['chimera', 'Ram', 7, '1d12 + 4', 'Bludgeoning', ['prone'], null, null],
    ['chuul', 'Pincer', 6, '1d10 + 4', 'Bludgeoning', ['grappled'], 14, null],
    ['cloud-giant', 'Thundercloud', 12, '3d6 + 8', 'Thunder', ['incapacitated'], null, null],
    ['colossus', 'Radiant Ray', 18, '4d10', 'Radiant', ['prone'], null, null],
    ['couatl', 'Bite', 7, '1d12 + 5', 'Piercing', ['poisoned'], null, null],
    ['crocodile', 'Bite', 4, '1d8 + 2', 'Piercing', ['grappled', 'restrained'], 12, null],
    ['cyclops-oracle', 'Flash of Light', 10, '2d10 + 6', 'Radiant', [], null, 'disadvantage_attack_rolls'],
    ['cyclops-sentry', 'Stone Club', 9, '3d6 + 6', 'Bludgeoning', ['prone'], null, null],
    ['darkmantle', 'Crush', 5, '1d6 + 3', 'Bludgeoning', [], null, 'attached'],
    ['dao', 'Earthen Maul', 10, '4d6 + 6', 'Bludgeoning', ['prone'], null, null],
    ['death-cultist', 'Dread Scythe', 7, '1d10 + 4', 'Slashing', [], null, 'no_healing'],
    ['dire-wolf', 'Bite', 5, '1d10 + 3', 'Piercing', ['prone'], null, null],
    ['dire-worg', 'Bite', 10, '2d8 + 6', 'Piercing', ['poisoned'], null, 'no_healing'],
    ['displacer-beast', 'Rend', 6, '1d10 + 4', 'Slashing', ['prone'], null, null],
    ['djinni', 'Storm Bolt', 9, '3d8', 'Thunder', ['prone'], null, null],
    ['empyrean', 'Sacred Weapon', 17, '6d6 + 10', 'Force', ['stunned'], null, null],
    ['ettercap', 'Bite', 4, '1d6 + 2', 'Piercing', ['poisoned'], null, null],
    ['fire-giant', 'Hammer Throw', 11, '3d10 + 7', 'Bludgeoning', [], null, 'disadvantage_next_attack'],
    ['giant-octopus', 'Tentacles', 5, '2d6 + 3', 'Bludgeoning', ['grappled', 'restrained'], 13, null],
    ['hobgoblin-warlord', 'Javelin', 6, '2d6 + 4', 'Piercing', [], null, 'speed_reduction'],
    ['ice-devil', 'Ice Spear', 10, '2d8 + 5', 'Piercing', [], null, 'frozen_grip'],
    ['hill-giant', 'Trash Lob', 8, '2d10 + 5', 'Bludgeoning', ['poisoned'], null, null],
    ['lich', 'Paralyzing Touch', 12, '3d6 + 5', 'Cold', ['paralyzed'], null, null],
    ['noble-prodigy', 'Beguiling Strike', 8, '4d6 + 4', 'Psychic', ['charmed'], null, null],
    ['oni', 'Nightmare Ray', 5, '2d6 + 2', 'Psychic', ['frightened'], null, null],
    ['otyugh', 'Bite', 6, '2d8 + 3', 'Piercing', ['poisoned'], null, null],
    ['otyugh', 'Tentacle', 6, '2d8 + 3', 'Piercing', ['grappled'], 13, null],
    ['satyr-revelmaster', 'Prance', 7, '2d8 + 4', 'Bludgeoning', ['charmed'], null, null],
    ['scarecrow', 'Fearsome Claw', 3, '2d4 + 1', 'Slashing', ['frightened'], null, null],
    ['stirge', 'Proboscis', 5, '1d6 + 3', 'Piercing', [], null, 'attached'],
    ['vampire-spawn', 'Claw', 6, '2d4 + 3', 'Slashing', ['grappled'], 13, null],
    ['vampire-umbral-lord', 'Sickening Ray', 10, '2d10 + 5', 'Necrotic', ['poisoned'], null, null],
    ['vine-blight', 'Constricting Vine', 4, '1d8 + 2', 'Bludgeoning', ['grappled'], 12, null],
    ['warrior-commander', 'Longbow', 9, '3d8 + 5', 'Piercing', [], null, 'speed_reduction'],
    ['worg', 'Bite', 5, '1d8 + 3', 'Piercing', [], null, 'distracting_strike_advantage'],
    ['water-elemental', 'Slam', 7, '2d8 + 4', 'Bludgeoning', ['prone'], null, null],
    ['water-weird', 'Surge', 5, '3d6 + 3', 'Cold', ['grappled', 'restrained'], 13, null],
    ['winter-wolf', 'Bite', 6, '2d6 + 4', 'Piercing', ['prone'], null, null],
    ['wolf', 'Bite', 4, '1d6 + 2', 'Piercing', ['prone'], null, null],
];

describe('monsters.json hit-clause catalogue', () => {
    it('every authored row keeps its numerics, rider fields, and clause fingerprint', () => {
        for (const [monsterIndex, actionName, attackBonus, dice, damageType, conditions, escapeDc, targetEffect] of HIT_CLAUSE_ROWS) {
            const row = `${monsterIndex} / ${actionName}`;
            const action = findAction(monsterIndex, actionName);
            expect(action.attack_bonus, `${row}: attack_bonus`).toBe(attackBonus);
            expect(action.damage_dice_primary, `${row}: damage_dice_primary`).toBe(dice);
            expect(action.damage_type_primary, `${row}: damage_type_primary`).toBe(damageType);
            expect(action.hit_conditions ?? [], `${row}: hit_conditions`).toEqual(conditions);
            expect(action.escape_dc ?? null, `${row}: escape_dc`).toEqual(escapeDc);
            expect(action.hit_target_effect ?? null, `${row}: hit_target_effect`).toEqual(targetEffect);
            expect(buildHitConditionClause(action), `${row}: clause`).toEqual({
                conditions,
                escapeDc,
                attackName: actionName,
                targetEffect,
            });
        }
    });
});

// Lane execution is shape-identical across rows, so the end-to-end grant
// runs once per clause shape: conditions+escapeDc, DC-less conditions,
// targetEffect-only, and the combined shape.
const LANE_SHAPE_ROWS = HIT_CLAUSE_ROWS.filter(([idx, name]) =>
    (idx === 'aberrant-cultist' && name === 'Tentacle Lash')
    || (idx === 'otyugh' && name === 'Bite')
    || (idx === 'aberrant-spirit-slaad' && name === 'Claw')
    || (idx === 'bearded-devil' && name === 'Beard'));

describe.each(LANE_SHAPE_ROWS)('%s — %s hit-clause lane', (monsterIndex, actionName, _attackBonus, _dice, _damageType, conditions, escapeDc, targetEffect) => {
    const monster = monsters.find(m => m.index === monsterIndex);
    const attackerName = `${monster.name} 1`;
    const action = findAction(monsterIndex, actionName);

    it('grants on a resolved hit with provenance meta, pays damage once, and keeps lane-shaped writes honest', async () => {
        const logEntry = await resolveHit(action, attackerName);

        const damageLogs = logEntry.mock.calls.map(c => c[0]).filter(e => e.type === 'roll' && e.rollType === 'damage');
        expect(damageLogs.length).toBe(1);
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);

        if (conditions.length > 0) {
            const condCall = runtimeWrite('activeConditions');
            expect(condCall).toBeTruthy();
            expect(condCall[0]).toBe(TARGET);
            expect(condCall[2]).toEqual(conditions);
            expect(condCall[3]).toBe('test-campaign');

            const metaCall = runtimeWrite('activeConditionMeta');
            expect(metaCall).toBeTruthy();
            for (const cond of conditions) {
                expect(metaCall[2][cond]).toMatchObject({ source: attackerName });
                if (escapeDc != null) {
                    expect(metaCall[2][cond]).toMatchObject({ dc: escapeDc, ability: 'str' });
                } else {
                    expect(metaCall[2][cond].dc).toBeUndefined();
                    expect(metaCall[2][cond].ability).toBeUndefined();
                }
            }

            expect(conditionLogs(logEntry)).toContainEqual(expect.objectContaining({
                characterName: TARGET,
                condition: conditions.map(capitalize).join(', '),
                reason: escapeDc != null ? `${actionName} (escape DC ${escapeDc})` : `${actionName} (escape DC —)`,
            }));
        } else {
            expect(runtimeWrite('activeConditions')).toBeUndefined();
            expect(runtimeWrite('activeConditionMeta')).toBeUndefined();
        }

        if (targetEffect) {
            expect(registerTargetEffect).toHaveBeenCalledTimes(1);
            expect(registerTargetEffect).toHaveBeenCalledWith('test-campaign', TARGET, targetEffect, attackerName, { duration: 'until_start_of_next_turn' });
            // MA-0016 single-clock rule: ONE expiry anchored on the attacker.
            expect(addExpiration).toHaveBeenCalledTimes(1);
            expect(addExpiration).toHaveBeenCalledWith({
                attackerName,
                targetName: TARGET,
                effects: [{ type: 'remove_target_effect', effectKey: targetEffect, source: attackerName, target: TARGET }],
                campaignName: 'test-campaign',
                rounds: undefined,
                expireOnCreatureName: attackerName,
            });
            expect(conditionLogs(logEntry)).toContainEqual(expect.objectContaining({
                characterName: TARGET,
                condition: TE_LABELS[targetEffect],
                reason: `${actionName} — until the start of ${attackerName}'s next turn`,
            }));
        } else {
            expect(registerTargetEffect).not.toHaveBeenCalled();
            expect(addExpiration).not.toHaveBeenCalled();
        }
    });
});

describe('buildHitConditionClause — rows without a hit rider never arm the lane', () => {
    it('rejects no-rider shapes and save-only rows alike', () => {
        // Negatives deferred here by handlePlainDamage.ma1489-life-drain.test.js.
        expect(buildHitConditionClause(undefined)).toBeNull();
        expect(buildHitConditionClause({ name: 'Mind Rot', attack_bonus: 7 })).toBeNull();
        expect(buildHitConditionClause({ name: 'X', hit_conditions: [] })).toBeNull();
        // Real save-axis rows: save_dc alone must stay save-only.
        for (const [monsterIndex, actionName] of [
            ['otyugh', 'Tentacle Slam'],
            ['vine-blight', 'Entangling Plants'],
            ['vampire-spawn', 'Bite'],
            ['scarecrow', 'Terrifying Glare'],
        ]) {
            const action = findAction(monsterIndex, actionName);
            expect(action.save_dc, `${monsterIndex}/${actionName}: save_dc`).toBeTruthy();
            expect(action.hit_conditions, `${monsterIndex}/${actionName}: hit_conditions`).toBeUndefined();
            expect(action.escape_dc, `${monsterIndex}/${actionName}: escape_dc`).toBeUndefined();
            expect(action.hit_target_effect, `${monsterIndex}/${actionName}: hit_target_effect`).toBeUndefined();
            expect(buildHitConditionClause(action), `${monsterIndex}/${actionName}: clause`).toBeNull();
        }
    });
});

describe('hit-clause miss flows (generic)', () => {
    it('no hitClause in context (plain attack / miss leg) writes no condition state', async () => {
        const action = findAction('arch-hag', 'Spectral Claw');
        const rowDeps = makeDeps('Arch-hag 1');
        const fn = createLogDamageAndShow(rowDeps);
        await fn({ name: action.name, formula: '3d6 + 7', total: 17, rolls: [3, 4, 3], modifier: 7, context: {
            targetName: TARGET, damageType: 'Force', attackerName: 'Arch-hag 1',
        } });

        expect(runtimeWrite('activeConditions')).toBeUndefined();
        expect(runtimeWrite('activeConditionMeta')).toBeUndefined();
        expect(registerTargetEffect).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(conditionLogs(rowDeps.logEntry)).toHaveLength(0);
    });

    it('unresolved damage (applyDamageToTarget null) applies no clause', async () => {
        const action = findAction('arch-hag', 'Spectral Claw');
        applyDamageToTarget.mockReturnValue(null);
        const logEntry = await resolveHit(action, 'Arch-hag 1');

        expect(runtimeWrite('activeConditions')).toBeUndefined();
        expect(runtimeWrite('activeConditionMeta')).toBeUndefined();
        expect(registerTargetEffect).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(conditionLogs(logEntry)).toHaveLength(0);
    });

    it('merges into existing active conditions without duplicating an already-active one', async () => {
        // Prone already stands: the clause's prone must not duplicate it, and
        // the unrelated grappled must survive the merge (order preserved).
        getRuntimeValue.mockImplementation((name, prop) => (prop === 'activeConditions' ? ['grappled', 'prone'] : null));
        const action = findAction('arch-hag', 'Spectral Claw');
        await resolveHit(action, 'Arch-hag 1');

        expect(runtimeWrite('activeConditions')[2]).toEqual(['grappled', 'prone']);
    });
});

describe('hit-clause size gate (MA-0553/MA-1459 ladder)', () => {
    // Medium/Small passes are exercised by every other lane test (default
    // victim is Medium); this ladder pins the Large boundary, the range-size
    // parse ('Medium or Small' — the MA-0553 regression), the refusal side,
    // and the documented size-absent leniency (unknown sizes stay lenient).
    it.each([
        ['Large', true],
        ['Medium or Small', true],
        [undefined, true],
        ['Huge', false],
    ])('%s victim passes gate: %s', async (size, grants) => {
        loadCombatSummary.mockResolvedValue({
            creatures: [{ name: TARGET, type: 'npc', size, ac: 12, currentHp: 999, maxHp: 999 }],
        });
        const action = findAction('arch-hag', 'Spectral Claw');
        const logEntry = await resolveHit(action, 'Arch-hag 1');

        if (grants) {
            expect(runtimeWrite('activeConditions')?.[2]).toEqual(['prone']);
        } else {
            expect(runtimeWrite('activeConditions')).toBeUndefined();
            expect(conditionLogs(logEntry)).toHaveLength(0);
        }
    });
});

// SP-094 + F-5.7-C family (Class D log honesty — the hit-clause twin of
// #996's landed saveProcessing suppression row): a Charmed/Frightened-on-hit
// rider is split by the victim's condition immunities, and every suppression
// leaves exactly one honest trace. The PFEG ward basis keeps its refusal ALONE
// (#1003 coexistence — zero generic suppression rows for the same
// suppression, never a double trace); a NON-ward basis (static race / feature
// automation / active buff — indistinguishable at the boolean verdict without
// duplicating its formula) leaves the fleet's generic suppression row instead
// of a silent skip; no immunity is byte-inert.
describe('hit-clause condition immunity: ward refusal vs generic suppression trace', () => {
    const CHARM_HIT_ACTION = { name: 'Touch', attack_bonus: 7, damage_dice_primary: '1d8 + 4', damage_type_primary: 'Psychic', hit_conditions: ['charmed'] };

    beforeEach(() => {
        applyDamageToTarget.mockReturnValue({ finalDamage: 12, newHp: 47, damageReduced: false });
        loadCombatSummary.mockResolvedValue({
            creatures: [
                { name: 'War_Cleric', type: 'player', size: 'Medium', ac: 12, currentHp: 59, maxHp: 59 },
                { name: 'Succubus 1', type: 'npc', monsterType: 'Fiend', size: 'Medium' },
            ],
        });
        getRuntimeValue.mockImplementation((name, prop) => (prop === 'activeConditions' ? [] : null));
    });

    async function succubusTouch() {
        const fn = createLogDamageAndShow({ ...deps, characterName: 'Succubus 1' });
        await fn({ name: 'Touch', formula: '1d8 + 4', total: 12, rolls: [8], modifier: 4, context: {
            targetName: 'War_Cleric', damageType: 'Psychic', attackerName: 'Succubus 1',
            hitClause: buildHitConditionClause(CHARM_HIT_ACTION),
        } });
    }

    function logRows() {
        return deps.logEntry.mock.calls.map(c => c[0]);
    }

    it('PFEG-warded charmed-on-hit is blocked: the ward refusal alone — no generic suppression row, no condition write', async () => {
        playerIsImmuneToCondition.mockReturnValue(true);
        getRuntimeValue.mockImplementation((name, prop) => {
            if (prop === 'activeConditions') return [];
            if (prop === 'activeBuffs') return [{ effect: 'protection_from_evil_and_good' }];
            if (prop === 'protectionFromEvilAndGoodWardedTypes') return ['Aberration', 'Celestial', 'Elemental', 'Fey', 'Fiend', 'Undead'];
            return null;
        });
        await succubusTouch();

        expect(runtimeWrite('activeConditions')).toBeUndefined();
        expect(runtimeWrite('activeConditionMeta')).toBeUndefined();
        const rows = logRows();
        const blocked = rows.filter(e => e.type === 'automation blocked');
        expect(blocked).toHaveLength(1);
        expect(blocked[0]).toMatchObject({ characterName: 'War_Cleric', sourceName: 'Succubus 1', abilityName: 'Touch' });
        expect(blocked[0].description).toMatch(/Fiend/);
        // F-5.7-C coexistence (#1003): the ward refusal stays the ward's alone —
        // zero generic suppression rows for the same suppression (never a double trace).
        expect(rows.some(e => e.automationType === 'condition_immunity')).toBe(false);
    });

    it('non-ward immunity basis: exactly one generic suppression row — no ward refusal, no condition write', async () => {
        // No PFEG anywhere — the ward row can never fire on this fixture, so any
        // trace row must be the generic suppression row.
        playerIsImmuneToCondition.mockReturnValue(true);
        await succubusTouch();

        expect(runtimeWrite('activeConditions')).toBeUndefined();
        const rows = logRows();
        expect(rows.some(e => e.type === 'automation blocked')).toBe(false);
        const suppression = rows.filter(e => e.automationType === 'condition_immunity');
        expect(suppression).toHaveLength(1);
        expect(suppression[0]).toMatchObject({
            type: 'automation',
            characterName: 'War_Cleric',
            sourceName: 'Succubus 1',
            abilityName: 'Touch',
        });
        expect(suppression[0].description).toBe('War_Cleric is immune to Charmed — condition not applied.');
    });

    it('no immunity: byte-inert — condition lands, zero suppression/refusal rows', async () => {
        playerIsImmuneToCondition.mockReturnValue(false);
        await succubusTouch();

        expect(runtimeWrite('activeConditions')?.[2]).toEqual(['charmed']);
        const rows = logRows();
        expect(rows.some(e => e.automationType === 'condition_immunity')).toBe(false);
        expect(rows.some(e => e.type === 'automation blocked')).toBe(false);
    });
});
