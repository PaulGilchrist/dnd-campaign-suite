// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Psionic Strike rider-lane suite. Owned HERE: the CLA-273 trigger-gate matrix
// (every refusal face + its logged `reason` token), the energy gate, the
// corrupt psionic die refusal (A3b die-guard wave — validate-first on the
// resolver's die face, the protectiveFieldHandler suite template; one face per
// guard leg: corrupt-token NaN, zero non-positive, fractional non-integer), the
// round-keyed once-per-turn latch (psionicStrikeUsedThisTurn) incl. the
// FENCE-S ADDENDUM corrupt-latch pins (both latches), the comprehensive
// happy path (damage math/spend/latch stamp/popup shape/copy/both log rows/
// the `resolved: true` committed-use marker CharReactions charges on), INT
// modifier edges, addEntry-failure resilience, the Thrust chain's round latch +
// prone leg (the prone test also pins the NON-immune normal-chain direction —
// the immunity gate's falsifier), the Thrust chain's condition-immunity gate
// (ruling #34(i) — the chain twin of the #1040-gated manual row in
// telekineticThrustHandler), and target resolution. Owned elsewhere, cited not
// re-probed:
//   - Die-size TIERS: automationExpressions.test.js (getPsionicEnergyDieSize)
//   - telekineticThrustUses rest gate + chain createSaveListener args / "saved
//     vs" copy / null-latch fresh fire: psionicStrikeHandler.thrustRestGate.test.js
//   - Manual Thrust row lane: telekineticThrustHandler.test.js
// refusalLog.js is deliberately NOT mocked — the refusal-row assertions run
// through the real helper into the mocked addEntry; the row SHAPE itself is
// owned by refusalLog.test.js, so per-gate assertions pin only the machine
// `reason` token + exactly-one-row, not the composed human copy.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './psionicStrikeHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as diceRoller from '../../../dice/diceRoller.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../dice/diceRoller.js', async (importOriginal) => {
    const actual = await importOriginal()
    return { ...actual, rollExpression: vi.fn() }
});

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
    getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 14),
    createSaveListener: vi.fn(),
}));

vi.mock('../../../../services/ui/storage.js', () => ({
    default: {
        set: vi.fn(() => Promise.resolve()),
    },
}));

vi.mock('../../../../services/combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn(async () => true),
}));

// A3b die-guard wave: the die face is mocked so the corrupt-face suite can
// pin the handler's validate-first refusal against the resolver's raw-face
// outputs (the surviving token, a legacy 'd8', undefined, 0). The resolver
// itself stays owned by automationExpressions.test.js — not re-probed here.
vi.mock('../../../combat/automation/automationService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, evaluateAutoExpression: vi.fn() };
});

// Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34) — the 2024 GENERAL
// condition-immunity oracle (isConditionImmune2024) mocked wholesale: this lane
// owns the handler's CONSULTATION of the immunity gate, not the oracle's faces
// (charmImmunity.test.js owns those). importActual-spread keeps every other
// export real (the #990 / DURABLE-INFRA discipline); the false default keeps
// every pre-existing pin byte-identical (those pins thread no roster, so the
// real oracle would also resolve false — the mock makes the consultation
// explicit and deterministic).
vi.mock('../../../rules/features/charmImmunity.js', async (importOriginal) => ({
    ...(await importOriginal()),
    isConditionImmune2024: vi.fn(() => Promise.resolve(false)),
}));

import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { loadCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

const { getRuntimeValue, setRuntimeValue } = runtimeState;
const { addEntry } = logService;
const { rollExpression } = diceRoller;

const DEFAULT_ACTION = {
    name: 'Psionic Strike',
    automation: {
        type: 'psionic_strike',
        resource: 'psionicEnergy',
        damageExpression: 'psionic_energy_die + INT modifier',
        damageType: 'Force',
        oncePerTurn: true,
        casting_time: '1 reaction',
    },
};

const DEFAULT_PLAYER_STATS = {
    name: 'Test Fighter',
    level: 12,
    _trackedResources: { psionicEnergy: { max: 8 } },
    abilities: [{ name: 'Intelligence', bonus: 3 }],
};

function makePlayerStats(overrides = {}) {
    return { ...DEFAULT_PLAYER_STATS, ...overrides };
}

function makeAction(overrides = {}) {
    return { ...DEFAULT_ACTION, ...overrides };
}

function makeRollResult(total) {
    return { total, rolls: [total], modifier: 0, formula: '1d8' };
}

function hitAttack(overrides = {}) {
    return {
        attackEvent: {
            attackerName: 'Test Fighter',
            targetName: 'Target Goblin',
            hit: true,
            rollType: 'attack',
            weaponType: 'melee',
            isUnarmedStrike: false,
            isCantrip: false,
            attackName: 'Shortsword',
            damageType: 'Piercing',
            actualDamage: 6,
            ...overrides,
        },
        attackerName: 'Test Fighter',
        targetName: 'Target Goblin',
        totalDamage: 6,
        damageTypes: ['Piercing'],
    };
}

function mockSuccessfulRuntimeValues(overrides = {}) {
    const {
        psionicEnergy = 5,
        psionicStrikeUsedThisTurn = null,
        telekineticThrustUsedRound = null,
        ...otherKeys
    } = overrides;

    getRuntimeValue.mockImplementation((player, key, _campaign) => {
        if (player === 'characters' && key === 'characters') return [];
        if (key === 'psionicEnergy') return psionicEnergy;
        if (key === 'psionicStrikeUsedThisTurn') return psionicStrikeUsedThisTurn;
        if (key === 'telekineticThrustUsedRound') return telekineticThrustUsedRound;
        return otherKeys[key] ?? null;
    });
}

const playerWithThrust = makePlayerStats({
    automation: {
        reactions: [{
            type: 'telekinetic_thrust',
            saveType: 'STR',
            saveDc: 'ability',
            saveAbility: 'INT',
            trigger: 'after_attack_hit',
            oncePerTurn: true,
            options: [{ name: 'Prone + Push 10ft', effect: 'prone_and_push', value: 10 }],
        }],
    },
});

describe('psionicStrikeHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // clearAllMocks does not drop implementations, so re-pin addEntry after
        // the log-failure test below (ordering independence).
        addEntry.mockResolvedValue(undefined);
        // A3b die-guard wave: the die face defaults to the d8 the real
        // resolver produced for the level-12 fixture (tier: level >= 9) — the
        // corrupt-face suite below overrides it per-case.
        evaluateAutoExpression.mockReturnValue(8);
        getCombatContext.mockResolvedValue({ creatures: [] });
        getTargetFromAttacker.mockReturnValue({ name: 'Target Goblin' });
        loadCombatSummary.mockResolvedValue({ creatures: [] });
        applyDamageToTarget.mockResolvedValue({ finalDamage: 8 });
        rollExpression.mockReturnValue(makeRollResult(5));
        setRuntimeValue.mockResolvedValue(undefined);
        findLastAttack.mockResolvedValue(hitAttack());
        getCurrentCombatRound.mockReturnValue(1);
        isWithinRange.mockResolvedValue(true);
        buildSaveDc.mockReturnValue(14);
        createSaveListener.mockReturnValue({
            promptId: 'test-id',
            promise: Promise.resolve({ success: true, total: 15, roll: 12, saveBonus: 3 }),
        });
        // clearAllMocks keeps implementations, so the immunity suite's
        // mockResolvedValue(true) would leak past its describe — reset the
        // oracle here so every test starts from the documented false default.
        isConditionImmune2024.mockResolvedValue(false);
    });

    describe('hit trigger gate (CLA-273)', () => {
        // Every refusal face shares one contract: a refusal popup carrying the
        // gate's human tell, ZERO rolls/damage/runtime writes, no Thrust chain
        // (the fixture carries the reaction), and exactly one W13=A refusal log
        // row carrying the machine `reason` token.
        const GATE_CASES = [
            {
                label: 'no recent attack',
                reason: 'no_recent_attack',
                popup: 'requires a weapon hit',
                arrange: () => findLastAttack.mockResolvedValue({ attackEvent: null, attackerName: null, targetName: null, totalDamage: 0, damageTypes: [] }),
            },
            {
                label: "an attack made by another creature",
                reason: 'not_your_attack',
                popup: 'made by you',
                arrange: () => findLastAttack.mockResolvedValue(hitAttack({ attackerName: 'Goblin', targetName: 'Test Fighter' })),
            },
            {
                label: 'a non-attack roll type',
                reason: 'not_a_weapon_attack',
                popup: 'requires a weapon attack',
                arrange: () => findLastAttack.mockResolvedValue(hitAttack({ rollType: 'save' })),
            },
            {
                label: 'an unarmed strike',
                reason: 'not_a_weapon_attack',
                popup: 'requires a weapon attack',
                arrange: () => findLastAttack.mockResolvedValue(hitAttack({ isUnarmedStrike: true })),
            },
            {
                label: 'a cantrip',
                reason: 'not_a_weapon_attack',
                popup: 'requires a weapon attack',
                arrange: () => findLastAttack.mockResolvedValue(hitAttack({ isCantrip: true })),
            },
            {
                label: 'a miss',
                reason: 'attack_missed',
                popup: 'missed',
                arrange: () => findLastAttack.mockResolvedValue(hitAttack({ hit: false, actualDamage: undefined })),
            },
            {
                label: 'a hit that dealt no damage',
                reason: 'no_damage_dealt',
                popup: 'to deal damage',
                arrange: () => findLastAttack.mockResolvedValue({ ...hitAttack(), totalDamage: 0 }),
            },
            {
                label: 'a target other than the one just hit',
                reason: 'wrong_target',
                popup: 'must target the creature you just hit',
                arrange: () => getTargetFromAttacker.mockReturnValue({ name: 'Other Ogre' }),
            },
            {
                label: 'a target out of range',
                reason: 'out_of_range',
                popup: 'out of 30 feet',
                arrange: () => isWithinRange.mockResolvedValue(false),
                extra: () => expect(isWithinRange).toHaveBeenCalledWith('Test Fighter', 'Target Goblin', 30),
            },
        ];

        it.each(GATE_CASES)('refuses $label — nothing spent, one $reason refusal log', async ({ arrange, popup, reason, extra }) => {
            mockSuccessfulRuntimeValues();
            arrange();

            const result = await handle(makeAction(), playerWithThrust, 'test-campaign');

            expect(result.payload.description).toContain(popup);
            expect(result.payload.description).toContain('no Psionic Energy spent');
            expect(rollExpression).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'psionic_strike_refused',
                reason,
                characterName: 'Test Fighter',
                abilityName: 'Psionic Strike',
            }));
            if (extra) extra();
        });
    });

    describe('happy path', () => {
        it('fires after a qualifying weapon-hit: exact math, spend, latch stamp, popup shape, both log rows', async () => {
            mockSuccessfulRuntimeValues({ psionicEnergy: 5 });
            rollExpression.mockReturnValue(makeRollResult(5));

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            // Damage math: d8 roll of 5 + INT 3 = 8 Force on the hit target.
            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(applyDamageToTarget).toHaveBeenCalledWith(
                expect.anything(), 'Target Goblin', 8, ['Force'],
                { campaignName: 'test-campaign', characters: [], ignoreResistance: false, attackerName: 'Test Fighter' }
            );
            // Spend + round-keyed once-per-turn stamp.
            expect(setRuntimeValue).toHaveBeenCalledWith('Test Fighter', 'psionicEnergy', 4, 'test-campaign');
            expect(setRuntimeValue).toHaveBeenCalledWith('Test Fighter', 'psionicStrikeUsedThisTurn', { round: 1, activeCreature: 'Test Fighter' }, 'test-campaign');
            // Popup contract + copy (die wording, remaining pool against the max).
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Psionic Strike');
            expect(result.payload.automationType).toBe('psionic_strike');
            expect(result.payload.targetName).toBe('Target Goblin');
            expect(result.payload.automation).toEqual(DEFAULT_ACTION.automation);
            expect(result.payload.description).toContain('Dealt <strong>8</strong> Force damage to Target Goblin. (Rolled d8: 5 + INT 3). Psionic Energy: 4/8.');
            // Committed-use marker (ledger #21 Design I): CharReactions.jsx:813
            // charges the reaction slot ONLY on `result.resolved === true` —
            // refusals never carry it, so this face must.
            expect(result.resolved).toBe(true);
            // ability_use row + damage-roll row.
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'ability_use',
                description: expect.stringContaining('Rolled d8: 5 + INT 3'),
            }));
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'roll',
                rollType: 'damage',
                name: 'Psionic Strike Damage',
                targetName: 'Target Goblin',
                damageType: 'Force',
                total: 8,
                formula: '1d8 + 3',
            }));
        });
    });

    describe('energy gate', () => {
        it('refuses at zero Psionic Energy — no roll, no spend, one no_psionic_energy refusal log', async () => {
            getRuntimeValue.mockImplementation((player, key) => {
                if (key === 'psionicEnergy') return 0;
                return null;
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain('No Psionic Energy remaining');
            expect(result.payload.description).toContain('Short or Long Rest');
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'psionic_strike_refused',
                reason: 'no_psionic_energy',
                characterName: 'Test Fighter',
            }));
        });

        it('reads and spends the resource key named by the automation config', async () => {
            const customAction = makeAction({
                automation: { ...DEFAULT_ACTION.automation, resource: 'customResource' },
            });
            getRuntimeValue.mockImplementation((player, key, _campaign) => {
                if (player === 'characters' && key === 'characters') return [];
                if (key === 'customResource') return 2;
                return null;
            });

            await handle(customAction, makePlayerStats(), 'test-campaign');

            expect(setRuntimeValue).toHaveBeenCalledWith('Test Fighter', 'customResource', 1, 'test-campaign');
        });

        it('corrupt stored psionicEnergy refuses loudly with zero writes and no refusal row (NaN-GATE FENCE S lane 4)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockImplementation((player, key) => {
                if (key === 'psionicEnergy') return 'abc';
                return null;
            });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Psionic Strike',
                    description: 'Psionic Strike could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.',
                    automation: DEFAULT_ACTION.automation,
                },
            });
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(rollExpression).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            // Developer guard: a corrupt store is NOT an exhaustion face — the
            // zero-energy face logs a no_psionic_energy row; this face logs nothing.
            expect(addEntry).not.toHaveBeenCalled();
        });

        // Digest #25 absent-stored DIVERGENT face (SESSION 29 wave-77 ruling):
        // the lane-4 pin above corrupts the STORED bucket. Here the stored
        // bucket is ABSENT — the corrupt _trackedResources max ('abc' survives
        // the `?? 6` leg) flows into currentUses RAW → Number('abc') = NaN →
        // `NaN <= 0` FALSE → the zero gate would PASS → the strike commit's
        // spend would write NaN−1 (counter back to "full" = infinite uses).
        // The single-operand guard validates the resolved counter REGARDLESS
        // of stored presence.
        it('corrupt tracked max + ABSENT stored psionicEnergy refuses loudly with zero writes and no refusal row (wave-77 absent-stored ruling, digest #25)', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockImplementation((player, key) => {
                if (key === 'psionicEnergy') return null;
                return null;
            });

            const result = await handle(makeAction(), makePlayerStats({ _trackedResources: { psionicEnergy: { max: 'abc' } } }), 'test-campaign');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Psionic Strike',
                    description: 'Psionic Strike could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.',
                    automation: DEFAULT_ACTION.automation,
                },
            });
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(rollExpression).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            // Developer guard: a corrupt pool is NOT an exhaustion face — no row.
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('unset stored psionicEnergy flows the defaultMax baseline — fresh creature spends from the max (NaN-GATE FENCE S lane 4 unset pin)', async () => {
            // Fresh creature: the key is absent — the rules-true defaultMax
            // flows (6 with no tracked resources) and the strike spends from it.
            mockSuccessfulRuntimeValues({ psionicEnergy: null });

            const result = await handle(
                makeAction(),
                makePlayerStats({ _trackedResources: null }),
                'test-campaign'
            );

            expect(setRuntimeValue).toHaveBeenCalledWith('Test Fighter', 'psionicEnergy', 5, 'test-campaign');
            expect(result.payload.description).toContain('Psionic Energy: 5/6');
        });

        // fixpass#583 / A3 template (protectiveFieldHandler max:0 pin): `?.max
        // || 6` resurrected an explicit max:0 pool. `??` honors the genuine 0:
        // a re-armed (null) pool against a zeroed max resolves to 0 and
        // refuses at the zero gate — not resurrected to 6. Mutant-discriminating:
        // revert `??` to `||` → RED.
        it('honors an explicit max:0 pool — a re-armed zero-max pool refuses, not resurrects to 6', async () => {
            mockSuccessfulRuntimeValues({ psionicEnergy: null });

            const result = await handle(
                makeAction(),
                makePlayerStats({ _trackedResources: { psionicEnergy: { max: 0 } } }),
                'test-campaign'
            );

            expect(result.payload.description).toContain('No Psionic Energy remaining');
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                reason: 'no_psionic_energy',
            }));
        });
    });

    // No-fallback law (B5-13 family / charter Class A — A3b die-guard wave,
    // the protectiveFieldHandler corrupt-die suite template): the resolver
    // refuses a corrupt/missing energy_die_type with a non-numeric face (the
    // token survives verbatim — getPsionicEnergyDieSize returns null, no pair
    // emitted). Pre-fix the lane rolled the face as-is → NaN damage (or, via
    // the resolver's old `|| 6`, a fabricated d6). Validate-first: loud
    // refusal before the roll, no damage, no spend, no latch stamp, no Thrust
    // chain, no log rows, zero writes (developer guard: corrupt data is not a
    // feature face — no W13=A row). One face per guard leg: the corrupt-token
    // NaN (the resolver's documented raw output — 'd8'/undefined take the
    // identical Number()→NaN path, not re-probed), the zero non-positive leg,
    // and the fractional non-integer leg (fixpass#1006, #953 f3). B5-13 test
    // shape (it.each corrupt faces).
    describe('corrupt psionic die', () => {
        it.each([
            ['the surviving token face', 'psionic_energy_die'],
            ['a zero die', 0],
            // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): a
            // FRACTIONAL die (1.5 → '1d1.5' junk) is refused too — isInteger subsumes
            // isFinite (the finite-and-positive contract admitted it before).
            ['a FRACTIONAL die (1.5)', 1.5],
        ])('refuses on %s — loud refusal, no roll, no damage, no spend, no log rows', async (_label, dieFace) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockSuccessfulRuntimeValues();
            evaluateAutoExpression.mockReturnValue(dieFace);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(errSpy).toHaveBeenCalledWith(
                '[psionicStrikeHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:',
                'Test Fighter',
                dieFace,
            );
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('Psionic Energy die is invalid');
            expect(result.payload.description).toContain('Nothing was spent');
            expect(rollExpression).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            errSpy.mockRestore();
        });
    });

    // No-fallback law (B5-13 family / charter Class A — A8 roll-tail wave,
    // the corrupt-psionic-die suite above as the shape template): the die
    // face passed the A3b finite+positive gate, but a corrupt face that
    // makes `1d<face>` unparseable (a non-integer die — rollExpression's
    // parse contract refuses it) returns null, and the pre-fix
    // `dieRoll?.total || psionicDieSize` tail FABRICATED the die size as
    // the roll value into the strike damage. Validate-first on the roll
    // RESULT: loud refusal before the damage, the spend, the latch stamp,
    // the Thrust chain, and every log row, zero writes (developer guard: a
    // corrupt roll is not a feature face — no W13=A row). The roll IS
    // attempted (the die is valid) — its RESULT is what gets refused.
    describe('null psionic die roll', () => {
        it('refuses when the die roll returns no result — loud refusal, no damage, no spend, no log rows', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockSuccessfulRuntimeValues();
            rollExpression.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(errSpy).toHaveBeenCalledWith(
                '[psionicStrikeHandler] psionic die roll returned no valid result — refusing to fabricate a roll value:',
                8,
                null,
            );
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('die roll could not be resolved');
            expect(result.payload.description).toContain('Nothing was spent');
            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            errSpy.mockRestore();
        });
    });

    describe('once-per-turn latch (round-keyed)', () => {
        it('refuses a second strike in the same round — one already_used_this_turn refusal log', async () => {
            mockSuccessfulRuntimeValues({ psionicStrikeUsedThisTurn: { round: 1, activeCreature: 'Test Fighter' } });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain('Already used this turn');
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'psionic_strike_refused',
                reason: 'already_used_this_turn',
                characterName: 'Test Fighter',
            }));
        });

        it('re-arms on a later round and re-stamps the new round', async () => {
            mockSuccessfulRuntimeValues({ psionicStrikeUsedThisTurn: { round: 1, activeCreature: 'Test Fighter' } });
            getCurrentCombatRound.mockReturnValue(2);

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain('Dealt');
            expect(setRuntimeValue).toHaveBeenCalledWith('Test Fighter', 'psionicStrikeUsedThisTurn', { round: 2, activeCreature: 'Test Fighter' }, 'test-campaign');
        });

        // NaN-GATE FENCE-S ADDENDUM (owner ruling 2026-12-19; surfaced by the
        // fixpass#846 census) — the #361-identical LATCH DECISION-LEAK face on
        // the strike's own round latch: a corrupt stamp (non-record face, or a
        // record whose .round is non-finite) resolves to NaN, and the old
        // `usedRound.round === currentRound` read FAILED OPEN — the strike
        // re-fired in the same round. The damageReductionHandler:165-182 /
        // twinklingConstellationHandler lane-15 mirror now FAILS CLOSED: loud
        // console.error + defect-naming popup, zero writes, no refusal row (a
        // corrupt latch is NOT an already_used_this_turn row). The unset
        // baseline (latch null → 0 default → strike allowed) is pinned by the
        // happy path above (mockSuccessfulRuntimeValues defaults both latches
        // to null).
        it.each([
            { label: 'non-record latch face (string)', latch: 'abc' },
            { label: 'record with corrupt .round', latch: { round: 'abc', activeCreature: 'Test Fighter' } },
        ])('refuses a corrupt strike round latch — $label', async ({ latch }) => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockSuccessfulRuntimeValues({ psionicStrikeUsedThisTurn: latch });

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Psionic Strike',
                    description: 'Psionic Strike could not be used — its stored round latch is invalid. Nothing was spent.',
                    automation: DEFAULT_ACTION.automation,
                },
            });
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(rollExpression).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(createSaveListener).not.toHaveBeenCalled();
            // Developer guard: a corrupt store is NOT an already-used face —
            // the already_used_this_turn face logs one row; this face logs none.
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    describe('INT modifier edges', () => {
        it.each([
            { label: 'missing Intelligence ability', abilities: [], copy: '+ INT 0', total: 5 },
            { label: 'negative Intelligence modifier', abilities: [{ name: 'Intelligence', bonus: -2 }], copy: '+ INT -2', total: 3 },
        ])('$label rolls as $copy and deals $total', async ({ abilities, copy, total }) => {
            mockSuccessfulRuntimeValues();

            const result = await handle(makeAction(), makePlayerStats({ abilities }), 'test-campaign');

            // The modifier flows into the APPLIED damage (d8 roll of 5 + INT),
            // not just the popup copy — the math face, same shape as the happy path.
            expect(applyDamageToTarget).toHaveBeenCalledWith(
                expect.anything(), 'Target Goblin', total, ['Force'], expect.anything()
            );
            expect(result.payload.description).toContain(copy);
        });
    });

    describe('log resilience', () => {
        it('still returns the strike popup when addEntry rejects, logging each failure loudly', async () => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockSuccessfulRuntimeValues();
            addEntry.mockRejectedValue(new Error('Network error'));

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Dealt <strong>8</strong> Force damage to Target Goblin');
            // The committed strike survives a dead log lane, but every rejected
            // row is logged loudly — never swallowed silently.
            expect(consoleError).toHaveBeenCalledWith('[psionicStrikeHandler:log-error]', expect.any(Error));
            consoleError.mockRestore();
        });
    });

    describe('telekinetic thrust chain', () => {
        // Round latch (CLA-273): the strike resolves either way; only the chain
        // gate differs. The null-latch fresh fire + createSaveListener args are
        // owned by thrustRestGate.test.js — the stamped-round sides live here.
        it.each([
            { label: 'blocked in the stamped round', currentRound: 1, fires: false },
            { label: 're-armed on a later round', currentRound: 2, fires: true },
        ])('thrust round latch: $label', async ({ currentRound, fires }) => {
            mockSuccessfulRuntimeValues({ telekineticThrustUsedRound: { round: 1, activeCreature: 'Test Fighter' } });
            getCurrentCombatRound.mockReturnValue(currentRound);

            await handle(makeAction(), playerWithThrust, 'test-campaign');

            if (fires) {
                expect(createSaveListener).toHaveBeenCalledTimes(1);
                expect(setRuntimeValue).toHaveBeenCalledWith('Test Fighter', 'telekineticThrustUsedRound', { round: currentRound, activeCreature: 'Test Fighter' }, 'test-campaign');
            } else {
                expect(createSaveListener).not.toHaveBeenCalled();
                expect(setRuntimeValue).not.toHaveBeenCalledWith('Test Fighter', 'telekineticThrustUsedRound', expect.anything(), 'test-campaign');
            }
        });

        // NaN-GATE FENCE-S ADDENDUM (owner ruling 2026-12-19; surfaced by the
        // fixpass#846 census) — the same #361 LATCH DECISION-LEAK face on the
        // chain's own round latch: a corrupt stored latch used to fail the
        // check open and the chain re-fired in the same round. The
        // damageReductionHandler:165-182 / twinklingConstellationHandler
        // lane-15 mirror now FAILS CLOSED: loud console.error, the chain does
        // not fire (no save listener, no uses spend, no latch stamp), no
        // refusal row (developer guard). The chain has no popup face — its
        // refusal channel is the null return, the same channel as the
        // stamped-round leg above. The unset baseline (null latch → 0 default →
        // fresh fire) is owned by thrustRestGate.test.js. The strike itself
        // still commits — the chain gate is downstream of the strike commit.
        it.each([
            { label: 'non-record latch face (string)', latch: 'abc' },
            { label: 'record with corrupt .round', latch: { round: 'abc', activeCreature: 'Test Fighter' } },
        ])('thrust chain refuses a corrupt round latch — $label', async ({ latch }) => {
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockSuccessfulRuntimeValues({ telekineticThrustUsedRound: latch });
            getCurrentCombatRound.mockReturnValue(1);

            await handle(makeAction(), playerWithThrust, 'test-campaign');

            expect(consoleError).toHaveBeenCalledTimes(1);
            // No re-fire: the chain's save listener never opens.
            expect(createSaveListener).not.toHaveBeenCalled();
            // Zero chain writes: no uses spend, no latch stamp.
            expect(setRuntimeValue).not.toHaveBeenCalledWith('Test Fighter', 'telekineticThrustUses', expect.anything(), 'test-campaign');
            expect(setRuntimeValue).not.toHaveBeenCalledWith('Test Fighter', 'telekineticThrustUsedRound', expect.anything(), 'test-campaign');
            // Developer guard: no telekinetic_thrust_refused row (the strike's
            // own ability_use + damage-roll rows still land).
            expect(addEntry).not.toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                automationType: 'telekinetic_thrust_refused',
            }));
            // The strike itself resolves (the chain gate is downstream).
            expect(applyDamageToTarget).toHaveBeenCalled();
        });

        it('knocks the target prone on a failed save and skips an already-prone target', async () => {
            mockSuccessfulRuntimeValues();
            getCombatContext.mockResolvedValue({ creatures: [{ name: 'Target Goblin', conditions: [] }] });
            createSaveListener.mockReturnValue({
                promptId: 'test-id',
                promise: Promise.resolve({ success: false, total: 10, roll: 6, saveBonus: 4 }),
            });

            const result = await handle(makeAction(), playerWithThrust, 'test-campaign');
            expect(result.payload.description).toContain('Prone + pushed 10ft');
            // The Prone condition is applied to the hit target by name.
            expect(addCondition).toHaveBeenCalledWith(expect.objectContaining({
                creatureName: 'Target Goblin',
                conditionDef: expect.objectContaining({ key: 'prone' }),
            }));

            addCondition.mockClear();
            getCombatContext.mockResolvedValue({ creatures: [{ name: 'Target Goblin', conditions: [{ key: 'prone' }] }] });
            await handle(makeAction(), playerWithThrust, 'test-campaign');
            expect(addCondition).not.toHaveBeenCalled();
        });
    });

    // Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34) — the 2024 GENERAL
    // condition-immunity rule (2024 PHB p.28) extended to the lv7 Telekinetic
    // Adept CHAIN (resolveThrustChain — the after-attack-hit Thrust twin of the
    // #1040-gated manual row in telekineticThrustHandler): a 2024 creature
    // immune to Prone automatically succeeds on the chain (all-or-nothing per
    // #34(iv) — the whole chain effect is suppressed). The gate reuses the
    // #1037 shape (isConditionImmune2024 oracle + the auto-success face:
    // immune save_result row, zero condition writes, no prompt). The roster
    // rides the threaded `characters` (executeHandler 5th arg).
    describe('condition-immunity gate — ruling #34(i) (2024 PHB p.28)', () => {
        // The NON-immune falsifier direction lives in the prone-leg test above
        // (oracle false → normal chain save → condition applied) — not re-probed
        // here; the chain save-prompt args are owned by thrustRestGate.test.js.
        it('a 2024 Prone-immune target AUTOMATICALLY SUCCEEDS — no save prompt, immune save_result success row, ZERO condition writes', async () => {
            isConditionImmune2024.mockResolvedValue(true);
            mockSuccessfulRuntimeValues();
            const roster = [{ name: 'Target Goblin', rules: '2024', immunities: ['prone'] }];

            const result = await handle(makeAction(), playerWithThrust, 'test-campaign', null, roster);

            // The oracle is consulted for the Prone condition with the threaded roster.
            expect(isConditionImmune2024).toHaveBeenCalledWith({ name: 'Target Goblin' }, roster, 'prone');
            // No save prompt armed — the whole chain effect is suppressed (all-or-nothing, #34(iv)).
            expect(createSaveListener).not.toHaveBeenCalled();
            // Zero condition writes.
            expect(addCondition).not.toHaveBeenCalled();
            // The immune save_result success row names the matched condition.
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'save_result',
                targetName: 'Target Goblin',
                success: true,
                description: 'Target Goblin automatically succeeds on the save against Telekinetic Adept (immune to the Prone condition).',
            }));
            // The honest chain message rides the strike popup (the chain has no
            // popup face of its own); the strike itself still resolves — the
            // chain gate is downstream of the strike commit (#34(iv) continuation).
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('Dealt <strong>8</strong> Force damage to Target Goblin');
            expect(result.payload.description).toContain('immune to the Prone condition');
        });
    });

    describe('target resolution', () => {
        // Both no-target faces converge on the same W13=A denial: an armed
        // attacker without a selected target, and an unavailable combat
        // context (the ternary skips target resolution entirely). Same popup,
        // same zero-write refusal, same no_armed_target row.
        it.each([
            { label: 'no target is selected', arrange: () => getTargetFromAttacker.mockReturnValue(null) },
            { label: 'the combat context is unavailable', arrange: () => getCombatContext.mockResolvedValue(null) },
        ])('refuses with a no_armed_target refusal log when $label', async ({ arrange }) => {
            mockSuccessfulRuntimeValues();
            arrange();

            const result = await handle(makeAction(), makePlayerStats(), 'test-campaign');

            expect(result.payload.description).toContain('No target available');
            expect(rollExpression).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
                type: 'automation',
                automationType: 'psionic_strike_refused',
                reason: 'no_armed_target',
                characterName: 'Test Fighter',
            }));
        });
    });
});