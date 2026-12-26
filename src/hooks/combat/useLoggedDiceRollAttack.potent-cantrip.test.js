// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Attack-lane seam (createLogAndShow): Potent Cantrip (2024 classes.json Evoker
// lv3: "miss with attack roll or target succeeds on saving throw → half the
// cantrip's damage") and Soulknife lv9 Homing Strikes, pinned END-TO-END through
// the real lane — what reaches logEntry / setPopupHtml / lastAttackRoll,
// including the half-damage APPLICATION through applyDamageToTarget. Family split
// (the cla120 sibling's family map, honored here): this lane owns the generic
// dispatch gates (passive-absent / no formula / hit / auto-miss-without-saveDc —
// each miss arm forces ac 25 or an auto-miss face so it isolates its OWN gate;
// a removed gate would apply the half and fail the arm), the stored-vs-fresh
// half totals (the CLA-120 phantom-roll discriminator), popup reach, and the
// positive fold of an UNMARKED formula. The BOOK scope gate (context.isCantrip —
// ledger #8) and BOOK edition gate (playerStats.rules '2024' — S9 F1; the miss
// half is a 2024 ADDITION, 2014 grants SAVE-only) are pinned at the unit seam in
// attackPostProcessing-cla120-potent-cantrip.test.js and at the handleAutoMiss
// handler seam in useLoggedDiceRollDamage.last-attack.test.js — NOT re-litigated
// here. Homing conversion / die size / energy spend / still-miss / natural 1 /
// corrupt-data refusals live in hitResolution.soul-blades.test.js; this lane
// uniquely owns the lastAttackRoll homing-bonus STAMP wiring and the homing
// GATING flags (auto-miss / level 9 / Soulknife class / Psychic Blade stamp) —
// each negative arm runs a LIVE energy pool + a converting die, so a failed-open
// gate would convert, spend and stamp and fail the arm (never vacuous).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../services/dice/diceRoller.js', async (importOriginal) => {
    const actual = await importOriginal()
    return { ...actual, rollD20: vi.fn(), rollExpression: vi.fn() }
});

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
    DEBUG_FORCE_CRIT: false,
}));

vi.mock('../../services/ui/storage.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        getProperty: vi.fn(),
        setProperty: vi.fn(),
    },
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
    findCreatureByName: vi.fn(() => null),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 5, newHp: 5 })),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/rules/effects/expirations.js', () => ({
    clearAllExpirationEffects: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCurrentCombatRound: () => 1,
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(),
    getUnbreakableMajestySaveDc: vi.fn(),
    hasAttackerTriggeredMajesty: vi.fn(),
    markAttackerTriggeredMajesty: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    collectWeaponMastery: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    getBaitAndSwitchAcBonus: vi.fn(() => 0),
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
    getSlowAcPenalty: () => 0,
    dispatchUnbreakableMajestySave: vi.fn(),
    hasPotentCantrip: vi.fn(),
    getShieldAcBonus: vi.fn(),
    getShieldOfFaithAcBonus: vi.fn(),
    getWardingBondAcBonus: vi.fn(() => 0),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(),
}));

import { rollD20, rollExpression } from '../../services/dice/diceRoller.js';
import utils from '../../services/ui/utils.js';
import { getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { hasIgnoreResistance } from '../../services/combat/automation/automationService.js';
import { isResilientSphereActive } from '../../services/combat/automation/automationPassives.js';
import { getEmpoweredEvocationFeatures, getEmpoweredEvocationIntModifier } from '../../services/rules/spells/postCastRiderService.js';
import {
    hasPotentCantrip,
    getShieldAcBonus,
    getShieldOfFaithAcBonus,
    applyMinDamageAdjustment,
} from './loggedDiceRollUtils.js';
import { createLogAndShow } from './useLoggedDiceRollAttack.js';
import {
    isUnbreakableMajestyActive,
    hasAttackerTriggeredMajesty,
} from '../../services/combat/auras/unbreakableMajesty.js';

describe('createLogAndShow — Potent Cantrip & Soulknife lane', () => {
    const FROZEN_NOW = 1700000000000;
    const deps = {
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: [{ name: 'Goblin', computedStats: { armorClass: 12 } }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        autoDamageSourceRef: { current: null },
    };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
        rollExpression.mockReturnValue({ total: 10, rolls: [5, 5], modifier: 0 });
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 15 });
        isResilientSphereActive.mockReturnValue(false);
        loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc', ac: 15 }] });
        isUnbreakableMajestyActive.mockReturnValue(false);
        hasAttackerTriggeredMajesty.mockReturnValue(false);
        getRuntimeValue.mockReturnValue(null);
        getShieldAcBonus.mockReturnValue(0);
        getShieldOfFaithAcBonus.mockReturnValue(0);
        applyMinDamageAdjustment.mockImplementation((d) => d);
        utils.getName.mockImplementation((n) => n);
        hasIgnoreResistance.mockReturnValue(false);
        rollD20.mockReturnValue(15);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    function createFn() {
        return createLogAndShow(deps);
    }

    function findCantripMissHalfDamageLogs() {
        return deps.logEntry.mock.calls.filter(
            (call) => call[0].rollType === 'cantrip-miss-half-damage'
        );
    }

    function findSaveDamagePopups() {
        return deps.setPopupHtml.mock.calls.filter(
            (call) => call[0].type === 'save-damage'
        );
    }

    function findKeyWrites(key) {
        return setRuntimeValue.mock.calls.filter((call) => call[1] === key);
    }

    function findHomingLastAttackRollCalls() {
        return findKeyWrites('lastAttackRoll').filter((call) => call[2]?.homingStrikesBonus);
    }

    describe('potent cantrip miss-half-damage', () => {
        // 2024 Evoker holder fixture. The BOOK edition gate (rules '2024') and
        // the BOOK scope gate (isCantrip — the cast lane stamps it via
        // noSavePath.js:69 / savePath.js:236; Fire Bolt IS a cantrip) are pinned
        // at the unit/handler seams (see header) — the positive arms below carry
        // both stamps so the lane threading stays proven end-to-end.
        const withPotent = { rules: '2024', automation: { passives: [{ type: 'potent_cantrip' }] } };
        const baseOpts = {
            targetName: 'Goblin',
            autoDamageFormula: '1d10',
            damageType: 'fire',
            saveDc: 13,
            saveType: 'DEX',
            playerStats: withPotent,
            isCantrip: true,
        };
        // Full-shape log row every positive arm produces through the lane
        // (fresh roll of '1d10' → 10 → half 5; stored total 10 → half 5).
        const cantripLogRow = (formula) => ({
            type: 'roll',
            characterName: 'TestWizard',
            rollType: 'cantrip-miss-half-damage',
            name: 'Fire Bolt',
            formula,
            rolls: [5, 5],
            total: 5,
            modifier: 0,
            damageType: 'fire',
            targetName: 'Goblin',
            isPotentCantrip: true,
        });
        const cantripPopup = (formula) => ({
            type: 'save-damage',
            name: 'Fire Bolt',
            formula,
            rolls: [5, 5],
            total: 5,
            bonus: 0,
            modifier: 0,
            damageType: 'fire',
            targetName: 'Goblin',
            targetCurrentHp: 5,
            targetMaxHp: 0,
            saveDc: 13,
            saveType: 'DEX',
            dcSuccess: 'half',
            finalDamage: 5,
            damageApplied: true,
            isPotentCantrip: true,
        });

        // Generic dispatch gates (this lane's family per the cla120 map). The
        // miss arms force ac 25 (d20 15 + 3 = 18 < 25) or an auto-miss face so
        // each isolates its OWN gate — the hit gate can no longer mask a broken
        // one. Arm 1 keeps the edition + cantrip stamps open for the same reason.
        it.each([
            ['the player lacks the passive', false, 25, { ...baseOpts, playerStats: { rules: '2024', automation: { passives: [] } } }],
            ['there is no damage formula', true, 25, { ...baseOpts, autoDamageFormula: undefined }],
            ['the attack hits', true, 10, baseOpts],
            ['auto miss carries no saveDc', true, 15, { ...baseOpts, isAutoMiss: true, saveDc: undefined }],
        ])('does not apply potent cantrip when %s', async (_label, hasPotent, ac, opts) => {
            hasPotentCantrip.mockReturnValue(hasPotent);
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac });
            await createFn()('Fire Bolt', 3, 'attack', opts);
            expect(findCantripMissHalfDamageLogs()).toHaveLength(0);
            expect(findSaveDamagePopups()).toHaveLength(0);
            expect(applyDamageToTarget).not.toHaveBeenCalled();
        });

        it.each([
            ['a stored damage result', { autoDamageRollResult: { total: 10, rolls: [5, 5], modifier: 0 } }, false],
            ['no stored result', {}, true],
        ])('miss-half-damage rolls once from %s, applies half, logs + pops the full row', async (_label, extraOpts, expectFreshRoll) => {
            hasPotentCantrip.mockReturnValue(true);
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 25 });
            await createFn()('Fire Bolt', 3, 'attack', { ...baseOpts, ...extraOpts });

            // Discriminator: the stored-result leg must NOT re-roll (CLA-120
            // phantom roll); the fresh leg rolls '1d10' exactly once.
            if (expectFreshRoll) {
                expect(rollExpression).toHaveBeenCalledTimes(1);
                expect(rollExpression).toHaveBeenCalledWith('1d10');
            } else {
                expect(rollExpression).not.toHaveBeenCalled();
            }

            const missLogs = findCantripMissHalfDamageLogs();
            expect(missLogs).toHaveLength(1);
            expect(missLogs[0][0]).toEqual(cantripLogRow('1d10'));

            // The half total reaches the damage pipeline exactly once.
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(applyDamageToTarget).toHaveBeenCalledWith(
                { creatures: [{ name: 'Goblin', type: 'npc', ac: 15 }] },
                'Goblin',
                5,
                ['fire'],
                { campaignName: 'test-campaign', characters: deps.characters, ignoreResistance: false, attackerName: 'TestWizard' }
            );

            const popups = findSaveDamagePopups();
            expect(popups).toHaveLength(1);
            expect(popups[0][0]).toEqual(cantripPopup('1d10'));
        });

        // The positive fold of an UNMARKED formula (this lane's family per the
        // cla120 map) on the auto-miss + saveDc dispatch branch — the no-fold
        // face is pinned by the fresh-roll arm above (lane) and the cla120
        // school/INT-zero legs (unit); the saveDc gate's refusal face is the
        // negative it.each's last arm.
        it('folds Empowered Evocation into the auto-miss-with-saveDc half — formula, log row and popup carry the INT term once', async () => {
            hasPotentCantrip.mockReturnValue(true);
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 25 });
            getEmpoweredEvocationFeatures.mockReturnValue([{ type: 'empowered_evocation' }]);
            getEmpoweredEvocationIntModifier.mockReturnValue(2);
            await createFn()('Fire Bolt', 3, 'attack', {
                ...baseOpts,
                autoDamageSchool: 'Evocation',
                isAutoMiss: true,
            });
            expect(rollExpression).toHaveBeenCalledTimes(1);
            expect(rollExpression).toHaveBeenCalledWith('1d10 + 2 [Empowered Evocation]');
            const missLogs = findCantripMissHalfDamageLogs();
            expect(missLogs).toHaveLength(1);
            expect(missLogs[0][0]).toEqual(cantripLogRow('1d10 + 2 [Empowered Evocation]'));
            const popups = findSaveDamagePopups();
            expect(popups).toHaveLength(1);
            expect(popups[0][0]).toEqual(cantripPopup('1d10 + 2 [Empowered Evocation]'));
        });
    });

    describe('soulknife psychic blades homing strikes', () => {
        function makePs(classInfo, level) {
            return { class: classInfo, level };
        }

        const soulknife = { name: 'Rogue', major: { name: 'Soulknife' } };

        // Conversion, die size, energy spend, still-miss and natural-1 behaviour
        // are owned by hitResolution.soul-blades.test.js — the lane owns the
        // lastAttackRoll evidence stamp (storeLastAttackRoll folding the psionic
        // die into `bonus`) and the gating flags below.
        it('stamps lastAttackRoll with the homing bonus when a convertible miss converts', async () => {
            const ps = { ...makePs(soulknife, 9), _trackedResources: { psionicEnergy: { max: 6 } } };
            getRuntimeValue.mockImplementation((name, key) => (key === 'psionicEnergy' ? 6 : null));
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 20 });
            vi.spyOn(Math, 'random').mockReturnValue(0.999); // lv9 psionic die d8 → 8; 15 + 3 + 8 ≥ 20
            await createFn()('Psychic Blade', 3, 'attack', {
                targetName: 'Goblin',
                isPsychicBlade: true,
                playerStats: ps,
            });
            const homingCalls = findHomingLastAttackRollCalls();
            expect(homingCalls).toHaveLength(1);
            // Full evidence row: the psionic die folds into the stamped bonus.
            expect(homingCalls[0][2]).toEqual({
                attackName: 'Psychic Blade',
                attackerName: 'TestWizard',
                d20: 15,
                bonus: 11,
                targetName: 'Goblin',
                targetAc: 20,
                hit: true,
                isCrit: false,
                effectiveAc: 20,
                coverAcBonus: 0,
                homingStrikesBonus: 8,
                timestamp: FROZEN_NOW,
            });
            expect(setRuntimeValue).toHaveBeenCalledWith('TestWizard', 'psionicEnergy', 5, 'test-campaign');
        });

        // The four gating flags of runHomingStrikes (hitResolution.js
        // resolveHomingStrikesFlags) — soul-blades.test.js pins conversion /
        // spend / corruption but NOT these gates. Each arm runs a LIVE energy
        // pool (6) + a maximal psionic die (0.999 → d8 at lv9, d6 at lv5), so
        // were any gate to fail open the attempt WOULD convert (15 + 3 + 8 ≥ 21,
        // 15 + 3 + 6 ≥ 21), spend and stamp — failing both zero-assertions.
        // The lastAttackRoll sentinel proves the lane ran to completion (the
        // stamp exists, homing-free) rather than passing vacuously on an abort.
        it.each([
            ['auto miss', makePs(soulknife, 9), { isAutoMiss: true }],
            ['below level 9', makePs(soulknife, 5), {}],
            ['a non-soulknife class', makePs({ name: 'Fighter', major: { name: 'Champion' } }, 9), {}],
            ['a non-psychic-blade attack', makePs(soulknife, 9), { isPsychicBlade: false }],
        ])('does not apply homing strikes on %s', async (_label, ps, extraOpts) => {
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 21 });
            getRuntimeValue.mockImplementation((name, key) => (key === 'psionicEnergy' ? 6 : null));
            vi.spyOn(Math, 'random').mockReturnValue(0.999);
            await createFn()('Psychic Blade', 3, 'attack', {
                targetName: 'Goblin',
                isPsychicBlade: true,
                playerStats: ps,
                ...extraOpts,
            });
            expect(findKeyWrites('lastAttackRoll')).toHaveLength(1);
            expect(findHomingLastAttackRollCalls()).toHaveLength(0);
            expect(findKeyWrites('psionicEnergy')).toHaveLength(0);
        });
    });
});