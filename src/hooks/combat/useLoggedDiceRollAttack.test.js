// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 13:25:34
// BASE lane: core attack orchestration through createLogAndShow — roll → hit/miss
// boundary → crit faces (natural 20 + extended range) → damage/auto-damage
// transport → log + popup essentials, plus the initiative tail, Indomitable
// Might logging, Compelled Duel / Taunting Step source gating, the PP103
// miss-popup maneuver offer, and the combat-superiority skill-check gate.
// Feature lanes are owned by siblings: blockers/sanctuary (blocked-attacks),
// majesty trigger (target-effects-majesty*), graze, ledger dice shape (§82 law,
// ledger-dice), potent-cantrip, veer, shield/shield-of-faith/cover AC
// forwarding (shield-of-faith), warding-bond. Player-AC math lives in
// targetAcComputation.test.js. Roll-mechanic consumers are pinned at their own
// seams, cut here per the family ownership map: d20 selection / d20Floor10 /
// Lucky (d20RollComputation), the tandem-footwork fold (initiativeProcessing),
// save rows incl. the DC-save adjudication row (manual-save-single-row).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
    rollExpression: vi.fn(),
}));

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

// #57 fold (saveProcessing.js:303) reads normalizeSaveType — mirror of the REAL
// full-word→abbr normalization (applyDamage.js:121-125); importOriginal would
// pull the real 30+ module applyDamage graph (reactionDamageHandler.test.js:84).
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (saveType) => {
        if (!saveType) return '';
        const upper = saveType.toUpperCase();
        return { STRENGTH: 'STR', DEXTERITY: 'DEX', CONSTITUTION: 'CON', INTELLIGENCE: 'INT', WISDOM: 'WIS', CHARISMA: 'CHA' }[upper] || upper;
    },
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/rules/effects/expirations.js', () => ({
    clearAllExpirationEffects: vi.fn(),
}));

vi.mock('../../services/rules/effects/restRules.js', () => ({
    clearHuntersMarkConcentration: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(() => false),
    getUnbreakableMajestySaveDc: vi.fn(),
    hasAttackerTriggeredMajesty: vi.fn(() => false),
    markAttackerTriggeredMajesty: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../services/combat/automation/automationPassives.js', () => ({
    isResilientSphereActive: vi.fn(),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    getBaitAndSwitchAcBonus: vi.fn(() => 0),
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
    getSlowAcPenalty: vi.fn(() => 0),
    dispatchUnbreakableMajestySave: vi.fn(),
    hasPotentCantrip: vi.fn(),
    getShieldAcBonus: vi.fn(() => 0),
    getShieldOfFaithAcBonus: vi.fn(() => 0),
    getWardingBondAcBonus: vi.fn(() => 0),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./attackBlockers.js', () => ({
    checkAttackBlockers: vi.fn(() => false),
}));

vi.mock('./handlers/sanctuarySave.js', () => ({
    handleSanctuarySave: vi.fn(() => true),
}));

// battleMaster.js is loaded here ONLY through attackPostProcessing.js's holder
// gate (getKnownManeuvers). The deprecated flat-4 getSuperiorityDice surface
// was retired by the twin-surface convergence ruling (gated :136) — the dice
// read now lives in the canonical combatSuperiorityUtils reader, which
// targetResolution.js consults directly (pinned in the gate describe below).
vi.mock('./battleMaster.js', () => ({
    getKnownManeuvers: vi.fn(() => []),
}));

vi.mock('../../services/automation/handlers/spells/sanctuaryHandler.js', () => ({
    endSanctuary: vi.fn(),
}));

vi.mock('../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: vi.fn(),
}));

vi.mock('../../services/automation/handlers/spells/compelledDuelHandler.js', () => ({
    checkCompelledDuelAttackExpiry: vi.fn(),
}));

vi.mock('../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js', () => ({
    getManeuversForRules: vi.fn(),
    getAttackRiderOptionsByContext: vi.fn(),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../services/combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationDefense: vi.fn(),
    hasBardicInspirationOffense: vi.fn(),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('../../services/rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(),
}));

import { rollD20 } from '../../services/dice/diceRoller.js';
import { getTargetFromAttacker, findCreatureByName } from '../../services/rules/combat/damageUtils.js';
import { getRuntimeValue } from '../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { clearAllExpirationEffects } from '../../services/rules/effects/expirations.js';
import { addEntry } from '../../services/ui/logService.js';
import { loadManeuvers } from '../../services/ui/dataLoader.js';
import { getAttackRiderOptionsByContext } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';
import { createLogAndShow } from './useLoggedDiceRollAttack.js';

const defaultCharacterName = 'TestFighter';
const defaultCampaignName = 'test-campaign';

describe('createLogAndShow (useLoggedDiceRollAttack) — base attack lane', () => {
    let deps;
    let fn;

    const popupOf = (callIndex = 0) => deps.setPopupHtml.mock.calls[callIndex][0];

    beforeEach(() => {
        vi.clearAllMocks();
        deps = {
            characterName: defaultCharacterName,
            campaignName: defaultCampaignName,
            characters: [{ name: 'Goblin', computedStats: { armorClass: 12 } }],
            setPopupHtml: vi.fn(),
            logEntry: vi.fn(),
        };
        fn = createLogAndShow(deps);

        // mockClear does not restore per-test mockReturnValue overrides —
        // re-arm the no-buff baseline every time.
        rollD20.mockReturnValue(15);
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 12 });
        findCreatureByName.mockReturnValue(null);
        loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc', ac: 12 }] });
        getRuntimeValue.mockReturnValue(null);
    });

    describe('core roll → log → popup', () => {
        it('logs a normal attack row with the essential fields and pops a d20 popup', async () => {
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin' });
            expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
                type: 'roll',
                rollType: 'attack',
                name: 'Longsword',
                characterName: defaultCharacterName,
                bonus: 5,
                targetName: 'Goblin',
                targetAc: 12,
            }));
            // The ledger dice shape (exactly one die on a normal row) and the
            // popup's full 2-die pool are owned by ledger-dice.test.js.
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                type: 'd20',
                rollType: 'attack',
                name: 'Longsword',
            }));
        });

        it('marks hit at total >= folded AC, miss below it, and hit undefined with no target', async () => {
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 17 });
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin' });
            expect(popupOf(0).hit).toBe(true);

            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 21 });
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin' });
            expect(popupOf(1).hit).toBe(false);

            getTargetFromAttacker.mockReturnValue(null);
            await fn('Longsword', 5, 'attack', {});
            expect(popupOf(2).hit).toBeUndefined();
        });

        it('transports context.extraAttackSwing onto the popup, absent when unchained', async () => {
            // Extra Attack chain ordinal (ZB affordance): the roll-context
            // field rides the popup payload untouched…
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin', extraAttackSwing: { swing: 2, of: 2 } });
            expect(popupOf(0).extraAttackSwing).toEqual({ swing: 2, of: 2 });
            // …and stays absent on every unchained roll (single-swing faces
            // byte-identical).
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin' });
            expect(popupOf(1).extraAttackSwing).toBeUndefined();
        });

        it('folds defensiveDuelistBonus into effectiveAC', async () => {
            rollD20.mockReturnValue(12);
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 12 });
            await fn('Longsword', 0, 'attack', { targetName: 'Goblin', defensiveDuelistBonus: 3 });
            const popup = popupOf();
            expect(popup.effectiveAc).toBe(15);
            expect(popup.defensiveDuelistBonus).toBe(3);
            expect(popup.hit).toBe(false);
        });

        // MN-002 family (Class C extension of the landed Bait-and-Switch
        // precedent): Defensive Duelist is the DEFENDER's reaction — the roll
        // folds the defender's defensive_duelist activeBuffs stamp (the
        // reaction lane's validated PB) for ANY attacker. The monster lane's
        // buildAttackRollOptions never supplies defensiveDuelistBonus, so a
        // monster pressing a DD holder must still fold the stamp (pre-fix gap:
        // the monster attack got no DD AC while the PC press did via the
        // context builder — Bait and Switch already folded for any attacker).
        it('folds the defender Defensive Duelist stamp at roll time for a monster-lane press (context carries no bonus)', async () => {
            rollD20.mockReturnValue(12);
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 12 });
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'Goblin' && key === 'activeBuffs') {
                    return [{ effect: 'defensive_duelist', acBonus: 3 }];
                }
                return null;
            });
            await fn('Longsword', 0, 'attack', { targetName: 'Goblin', attackerName: 'Boss Monster' });
            const popup = popupOf();
            expect(popup.effectiveAc).toBe(15);
            expect(popup.hit).toBe(false);
        });

        it('takes the MAX of the attacker-side context bonus and the defender stamp (no double-count)', async () => {
            rollD20.mockReturnValue(12);
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 12 });
            getRuntimeValue.mockImplementation((name, key) => {
                if (name === 'Goblin' && key === 'activeBuffs') {
                    return [{ effect: 'defensive_duelist', acBonus: 3 }];
                }
                return null;
            });
            await fn('Longsword', 0, 'attack', { targetName: 'Goblin', defensiveDuelistBonus: 2 });
            const popup = popupOf();
            expect(popup.effectiveAc).toBe(15);
            expect(popup.hit).toBe(false);
        });

        it('honors isAutoMiss and isAutoCrit context flags', async () => {
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 10 });
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin', isAutoMiss: true });
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                hit: false,
                isAutoMiss: true,
            }));

            await fn('Longsword', 5, 'attack', { targetName: 'Goblin', isAutoCrit: true });
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                isCrit: true,
                isAutoCrit: true,
            }));
        });
    });

    describe('critical faces', () => {
        it('crits on a natural 20 and inside an extended range (hit or miss), never outside it', async () => {
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 10 });

            // the baseline auto-crit: a natural 20 crits with no extended range
            rollD20.mockReturnValueOnce(20);
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin' });
            const nat20 = popupOf(0);
            expect(nat20.hit).toBe(true);
            expect(nat20.isCrit).toBe(true);

            // extended range: the natural die crits on a would-be hit …
            rollD20.mockReturnValueOnce(19);
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin', criticalRange: '19-20' });
            const insideHit = popupOf(1);
            expect(insideHit.hit).toBe(true);
            expect(insideHit.isCrit).toBe(true);

            // … and even when the total would otherwise miss
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 30 });
            rollD20.mockReturnValueOnce(19);
            await fn('Longsword', 0, 'attack', { targetName: 'Goblin', criticalRange: '19-20' });
            const critMiss = popupOf(2);
            expect(critMiss.hit).toBe(false);
            expect(critMiss.isCrit).toBe(true);

            // outside the range: no crit
            rollD20.mockReturnValueOnce(18);
            await fn('Longsword', 0, 'attack', { targetName: 'Goblin', criticalRange: '19-20' });
            expect(popupOf(3).isCrit).toBe(false);
        });
    });

    describe('miss-popup maneuver offer (PP103)', () => {
        it('lists only miss-channel (attack_roll_bonus) maneuvers on a miss face; the key is absent on every other face', async () => {
            deps.characters = [
                { name: 'Goblin', computedStats: { armorClass: 30 } },
                { name: defaultCharacterName, computedStats: { rules: '2024' } },
            ];
            fn = createLogAndShow(deps);
            getAttackRiderOptionsByContext.mockResolvedValue([
                { name: 'Precision Attack', effect: 'attack_roll_bonus', dieExpression: 'superiority_die' },
                { name: 'Trip Attack', effect: 'attack_rider' },
            ]);

            // miss face → the filtered miss-channel offer
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 30 });
            await fn('Longsword', 0, 'attack', { targetName: 'Goblin' });
            expect(popupOf(0).availableMissManeuvers).toEqual([
                { name: 'Precision Attack', dieExpression: 'superiority_die' },
            ]);

            // hit face → the key is ABSENT (byte-identical popup law)
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 10 });
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin' });
            expect(popupOf(1).availableMissManeuvers).toBeUndefined();
        });
    });

    describe('auto damage transport', () => {
        it('transports the auto-damage payload (name, formula, damageType, dynamicHealToken) onto the popup — token absent when unprovided', async () => {
            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 10 });

            await fn('Fireball', 0, 'attack', {
                targetName: 'Goblin',
                autoDamageFormula: '8d6',
                autoDamageName: 'Fireball',
                damageType: 'fire',
            });
            expect(popupOf().autoDamage).toEqual(expect.objectContaining({
                name: 'Fireball',
                formula: '8d6',
                damageType: 'fire',
            }));

            // fixpass#300 (#22 warMagic trio — ruling A): the dynamic-heal
            // token rides the same transport (noSavePath producer → Done seam
            // → normalizeAutoDamage) to the post-damage chokepoint.
            await fn('Vampiric Touch', 0, 'attack', {
                targetName: 'Goblin',
                autoDamageFormula: '3d6',
                autoDamageName: 'Vampiric Touch',
                damageType: 'Necrotic',
                dynamicHealToken: 'half_damage',
            });
            expect(popupOf(1).autoDamage).toEqual(expect.objectContaining({
                name: 'Vampiric Touch',
                formula: '3d6',
                damageType: 'Necrotic',
                dynamicHealToken: 'half_damage',
            }));

            // token omitted (undefined) on non-heal rows — byte-inert transport
            await fn('Fireball', 0, 'attack', {
                targetName: 'Goblin',
                autoDamageFormula: '8d6',
                damageType: 'fire',
            });
            expect(popupOf(2).autoDamage.dynamicHealToken).toBeUndefined();
        });
    });

    describe('initiative roll type', () => {
        it('logs an initiative roll row and clears expiration effects for the new combat', async () => {
            getTargetFromAttacker.mockReturnValue(null);
            await fn('Initiative', 3, 'initiative', {});
            expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
                rollType: 'initiative',
                name: 'Initiative',
            }));
            // Only pin for the new-combat expiration sweep — the
            // tandem-footwork fold itself is owned by initiativeProcessing.test.js.
            expect(clearAllExpirationEffects).toHaveBeenCalledWith(defaultCharacterName, defaultCampaignName, 'newCombat');
        });

        it('does not crash when context is undefined or null (MN-001 regression)', async () => {
            getTargetFromAttacker.mockReturnValue(null);
            await expect(fn('Initiative', 3, 'initiative')).resolves.toBeUndefined();
            await expect(fn('Initiative', 3, 'initiative', null)).resolves.toBeUndefined();
            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                rollType: 'initiative',
            }));
        });
    });

    describe('Indomitable Might', () => {
        const mightLogs = () => addEntry.mock.calls.filter(([, e]) => e.abilityName === 'Indomitable Might');

        it('logs the STR replacement when the total falls below strScore, and stays silent otherwise', async () => {
            getTargetFromAttacker.mockReturnValue(null);
            // applied: totals below the STR score on checks and saves
            rollD20.mockReturnValueOnce(3).mockReturnValueOnce(8);
            await fn('Athletics', 1, 'check', { strCheckReplace: true, strScore: 18 });
            rollD20.mockReturnValueOnce(2).mockReturnValueOnce(5);
            await fn('Constitution', 2, 'save', { strSaveReplace: true, strScore: 16 });

            const logs = mightLogs();
            expect(logs).toHaveLength(2);
            for (const [, entry] of logs) {
                expect(entry).toEqual(expect.objectContaining({
                    type: 'ability_use',
                    characterName: defaultCharacterName,
                    description: expect.stringContaining('Indomitable Might'),
                }));
            }

            // not applied: total already beats strScore, or no replace flag
            vi.clearAllMocks();
            rollD20.mockReturnValueOnce(18).mockReturnValueOnce(20);
            await fn('Athletics', 5, 'check', { strCheckReplace: true, strScore: 14 });
            rollD20.mockReturnValueOnce(3).mockReturnValueOnce(8);
            await fn('Athletics', 1, 'check', {});
            expect(mightLogs()).toHaveLength(0);
        });
    });

    describe('compelled duel / taunting step target gating', () => {
        function mockTargetEffects(effects) {
            getRuntimeValue.mockImplementation((name, prop) => {
                if (name === 'campaign' && prop === 'targetEffects') return effects;
                return null;
            });
        }

        it('imposes disadvantage on attacks against creatures other than the source', async () => {
            for (const effect of ['compelled_duel', 'taunting_step']) {
                mockTargetEffects([{ target: defaultCharacterName, effect, source: 'Elarielle' }]);
                rollD20.mockReturnValueOnce(9).mockReturnValueOnce(3);
                await fn('Longsword', 5, 'attack', { targetName: 'Goblin' });
                expect(deps.logEntry).toHaveBeenLastCalledWith(expect.objectContaining({
                    mode: 'disadvantage',
                    rolls: [9, 3],
                    total: 3,
                }));
            }
        });

        it('leaves the roll normal when attacking the source, when the effect is elsewhere, or when cancelling an existing advantage', async () => {
            getTargetFromAttacker.mockReturnValue({ name: 'Elarielle', ac: 12 });
            mockTargetEffects([{ target: defaultCharacterName, effect: 'compelled_duel', source: 'Elarielle' }]);
            await fn('Longsword', 5, 'attack', { targetName: 'Elarielle' });
            expect(deps.logEntry).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'normal' }));

            getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 12 });
            mockTargetEffects([{ target: 'SomebodyElse', effect: 'compelled_duel', source: 'Elarielle' }]);
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin' });
            expect(deps.logEntry).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'normal' }));

            // advantage against a non-source is cancelled down to normal
            mockTargetEffects([{ target: defaultCharacterName, effect: 'compelled_duel', source: 'Elarielle' }]);
            rollD20.mockReturnValueOnce(9).mockReturnValueOnce(3);
            await fn('Longsword', 5, 'attack', { targetName: 'Goblin', forcedMode: 'advantage' });
            expect(deps.logEntry).toHaveBeenLastCalledWith(expect.objectContaining({
                mode: 'normal',
                total: 9,
            }));
        });
    });
});

// battleMaster twin-surface convergence (gated :136 ruling — CONVERGE): the
// skill-check/initiative superiority gate (targetResolution.js) now reads the
// CANONICAL combatSuperiorityUtils reader (stored ?? getMaxSuperiorityDice
// level table) against the character's REAL sheet resolved from the characters
// roster — the retired flat-4 battleMaster surface (hardcoded defaultMax = 4,
// the exact flat-4 the FS-010 comment deprecated) can no longer fuel these
// buttons. Discriminating pins: a level-18 Battle Master (>4 dice by the level
// table, pool unwritten) opens the gate on the table value; a stored pool of 0
// CLOSES it (the stored value is read first, never truthy-skipped to the
// table); a fighter with NO dice feature whose selection key was written by
// hand gets 0 — the gate CLOSES (under the retired flat-4 it would have
// opened on 4).
describe('createLogAndShow — Combat Superiority skill-check gate (converged canonical reader)', () => {
    let deps;
    let fn;

    const popupOf = (callIndex = 0) => deps.setPopupHtml.mock.calls[callIndex][0];

    const tripAttackManeuver = {
        name: 'Trip Attack',
        actionType: 'skill_check',
        skills: ['Athletics'],
        dieExpression: 'superiority_die',
    };

    beforeEach(() => {
        vi.clearAllMocks();
        deps = {
            characterName: defaultCharacterName,
            campaignName: defaultCampaignName,
            characters: [],
            setPopupHtml: vi.fn(),
            logEntry: vi.fn(),
        };
        fn = createLogAndShow(deps);
        rollD20.mockReturnValue(15);
        getTargetFromAttacker.mockReturnValue({ name: 'Goblin', ac: 12 });
        findCreatureByName.mockReturnValue(null);
        loadCombatSummary.mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc', ac: 12 }] });
        loadManeuvers.mockResolvedValue([tripAttackManeuver]);
    });

    function armStore({ selection, storedDice }) {
        getRuntimeValue.mockImplementation((name, prop) => {
            if (name === defaultCharacterName && prop === 'BattleMasterManeuvers_selection') return selection;
            if (name === defaultCharacterName && prop === 'superiorityDice') return storedDice;
            return null;
        });
    }

    it('level-18 Battle Master (level-table max > 4) with a known maneuver and an unwritten pool: the gate opens on the canonical level-table reader', async () => {
        deps.characters = [{
            name: defaultCharacterName,
            level: 18,
            rules: '5e',
            class: { name: 'Fighter', subclass: { name: 'Battle Master' } },
        }];
        fn = createLogAndShow(deps);
        armStore({ selection: ['Trip Attack'], storedDice: null });

        await fn('Athletics', 3, 'skill', {});

        expect(popupOf(0).availableSuperiorityManeuvers).toEqual([
            { name: 'Trip Attack', dieExpression: 'superiority_die', skills: ['Athletics'], isInitiative: false },
        ]);
    });

    it('stored pool is read first: a spent-down pool (0 dice stored) closes the gate — the stored value is never skipped to the level table', async () => {
        deps.characters = [{
            name: defaultCharacterName,
            level: 18,
            rules: '5e',
            class: { name: 'Fighter', subclass: { name: 'Battle Master' } },
        }];
        fn = createLogAndShow(deps);
        armStore({ selection: ['Trip Attack'], storedDice: 0 });

        await fn('Athletics', 3, 'skill', {});

        expect(popupOf(0).availableSuperiorityManeuvers).toBeNull();
    });

    it('fighter WITHOUT a dice feature (selection key written by hand): the gate closes — the canonical reader derives 0, never the retired flat-4', async () => {
        deps.characters = [{
            name: defaultCharacterName,
            level: 18,
            rules: '5e',
            class: { name: 'Fighter', subclass: { name: 'Champion' } },
        }];
        fn = createLogAndShow(deps);
        armStore({ selection: ['Trip Attack'], storedDice: null });

        await fn('Athletics', 3, 'skill', {});

        expect(popupOf(0).availableSuperiorityManeuvers).toBeNull();
    });

    it('no sheet at the seam (monster attacker / unknown character): no maneuver buttons, no dice-key store reads', async () => {
        // defaultCharacterName is NOT in the roster — the canonical reader is
        // never fed a fabricated sheet.
        armStore({ selection: ['Trip Attack'], storedDice: null });

        await fn('Athletics', 3, 'skill', {});

        expect(popupOf(0).availableSuperiorityManeuvers).toBeNull();
        expect(getRuntimeValue.mock.calls.some(([name, prop]) => name === defaultCharacterName && prop === 'superiorityDice')).toBe(false);
    });
});