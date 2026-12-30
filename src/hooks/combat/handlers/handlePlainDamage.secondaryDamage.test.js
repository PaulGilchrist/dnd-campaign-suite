// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Last-write note 2026-12-29 (census two-leg applied-stamp fix — NEW pins: the
// campaign lastAttack record's actualDamage/damageApplied now stamp the lane's
// COMBINED applied total (storeDamageLastAttack ← computeDamageOutcome
// totalDamageDealt); the absorbed-primary + landed-secondary face is the
// fleet 'resolved'-gate correctness face):
// Lane: the autoDamageSecondary* rider on PLAIN damage — the designated owner
// of the secondary-damage contract (the hitClause lane explicitly deferred all
// redundant secondary-leg tests here). Guards rollAndApplySecondaryPlainDamage:
// secondary rolls first and applies before the primary leg, both legs share one
// damageSequenceId (secondary skipConcentration, primary carries the combined
// concentrationTotalDamage, sequence cleared after), full secondary* field
// propagation to log + popup, name fallback, crit doubling (rollExpressionDoubled),
// MA-0530 flat dice-less constants (CLA-281: flat never doubles), and the
// FT-015 Boon-of-Recovery intercept that consumes the whole hit.
// The advantage-gated rider twin lives in handlePlainDamage.secondary-advantage-gate.test.js;
// save-lane secondaries live in the handleNpcSaveDamage/handlePlayerSaveDamage files.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    parseConstant: vi.fn((formula) => /^[+-]?\d+$/.test(String(formula ?? '').replace(/\s*\[.*?\]\s*/g, '').trim()) ? parseInt(String(formula).trim(), 10) : null),
    formatDamageFormula: vi.fn((formula, rolls, isCrit) => {
        if (!isCrit) return formula;
        const parsed = formula.match(/^(\d+)?d(\d+)((?:[+-]\d+)+)?$/i);
        if (!parsed) return formula;
        const count = parsed[1] || 1;
        const sides = parsed[2];
        const modifierStr = parsed[3];
        let modifier = 0;
        if (modifierStr) {
            const segments = modifierStr.match(/([+-]\d+)/g);
            for (const seg of segments) { modifier += parseInt(seg, 10); }
        }
        const dicePart = count === 1 ? `d${sides}` : `${count}d${sides}`;
        const rollStr = rolls && rolls.length > 0 ? ` (${rolls.join(', ')})` : '';
        let result = `${dicePart}*2${rollStr}`;
        if (modifier > 0) result += `+${modifier}`;
        else if (modifier < 0) result += `${modifier}`;
        return result;
    }),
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

import { rollExpression, rollExpressionDoubled } from '../../../services/dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget, clearReTriggeredSequence } from '../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../services/ui/logService.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';

const leg = (finalDamage, newHp) => ({ finalDamage, newHp, damageReduced: false });

// Queue the secondary-leg then primary-leg apply results (secondary lands first).
function queueLegs(secondary, primary) {
    applyDamageToTarget.mockReturnValueOnce(secondary).mockReturnValueOnce(primary);
}

describe('handlePlainDamage secondary-damage rider', () => {
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        characters: [{ name: 'TestFighter' }, { name: 'Goblin' }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    };

    function resetRollState() {
        rollExpression.mockReset().mockReturnValue({ total: 8, rolls: [5, 3], modifier: 0 });
        rollExpressionDoubled.mockReset().mockReturnValue({ total: 16, rolls: [5, 3, 7, 1], modifier: 0 });
        applyDamageToTarget.mockReset().mockReturnValue(leg(8, 5));
        clearReTriggeredSequence.mockClear();
        endInvisibilityOnHostileAction.mockClear();
        setRuntimeValue.mockClear();
        deps.logEntry.mockClear();
        deps.setPopupHtml.mockClear();
    }

    beforeEach(() => {
        getRuntimeValue.mockReset().mockReturnValue(null);
        resetRollState();
        loadCombatSummary.mockReset().mockResolvedValue({
            creatures: [{ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 }],
        });
    });

    // Eldritch Blast + Agonizing Blast: primary 2d10+4 force, secondary 1d10 force.
    function elBlast(contextExtras = {}, overrides = {}) {
        return run({
            name: 'Eldritch Blast (Agonizing)',
            formula: '2d10+4',
            total: 14,
            rolls: [5, 9],
            modifier: 4,
            context: {
                targetName: 'Goblin',
                damageType: 'force',
                autoDamageSecondaryFormula: '1d10',
                autoDamageSecondaryName: 'Eldritch Blast',
                autoDamageSecondaryDamageType: 'force',
                ...contextExtras,
            },
            ...overrides,
        });
    }

    function run(roll) {
        return createLogDamageAndShow(deps)(roll);
    }

    const damageLog = () => deps.logEntry.mock.calls[0][0];
    const popupData = () => deps.setPopupHtml.mock.calls[0][0];
    const resistanceUseRows = () => addEntry.mock.calls.filter(c => c[1]?.type === 'ability_use' && c[1]?.abilityName === 'Resistance');

    // The happy-path contract: ordering, the shared sequence, concentration,
    // and the FULL secondary* field fan-out on the explicit-name face of
    // `autoDamageSecondaryName || name` (the fallback face has its own test).
    it('secondary rolls first and applies before primary, legs share damageSequenceId, concentration carries the combined total, sequence cleared after, every secondary field lands on log + popup', async () => {
        rollExpression.mockReturnValueOnce({ total: 10, rolls: [6, 4], modifier: 0 });
        queueLegs(leg(8, 5), leg(5, 8));

        await elBlast();

        expect(rollExpression).toHaveBeenCalledWith('1d10');
        expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
        const [secondary, primary] = applyDamageToTarget.mock.calls;
        expect(secondary[1]).toBe('Goblin');
        expect(secondary[2]).toBe(10);
        expect(secondary[4].skipConcentration).toBe(true);
        expect(primary[1]).toBe('Goblin');
        expect(primary[2]).toBe(14);
        expect(primary[4].concentrationTotalDamage).toBe(24); // primary 14 + secondary 10
        expect(secondary[4].damageSequenceId).toMatch(/^seq_/);
        expect(secondary[4].damageSequenceId).toBe(primary[4].damageSequenceId);
        expect(clearReTriggeredSequence).toHaveBeenCalledWith(secondary[4].damageSequenceId);
        for (const d of [damageLog(), popupData()]) {
            expect(d.secondaryName).toBe('Eldritch Blast');
            expect(d.secondaryFormula).toBe('1d10');
            expect(d.secondaryDamageType).toBe('force');
            expect(d.secondaryTotal).toBe(10);
            expect(d.secondaryRolls).toEqual([6, 4]);
            expect(d.secondaryFinalDamage).toBe(8);
        }
    });

    // Census two-leg fix 2026-12-29 (owner ruling — fleet shared-record
    // semantics): the campaign lastAttack record's ONE canonical applied face
    // (actualDamage + damageApplied — read fleet-wide via findLastAttack's
    // actualDamage-first totalDamage and the monsterJinx/GuardianProtection/
    // RedirectAttack 'resolved' gates) stamps the COMBINED applied total across
    // BOTH legs — never the pre-fix primary-leg-only read that UNDERCOUNTED
    // two-leg attacks. Mutant: revert the stamp to the primary leg → 13 becomes
    // 5 / the absorbed face 5 becomes 0 → RED.
    it('stamps the record actualDamage with the COMBINED applied total (secondary 8 + primary 5 → 13)', async () => {
        rollExpression.mockReturnValueOnce({ total: 10, rolls: [6, 4], modifier: 0 });
        queueLegs(leg(8, 5), leg(5, 8));

        await elBlast();

        const write = setRuntimeValue.mock.calls.find((c) => c[1] === 'lastAttack');
        expect(write).toBeDefined();
        expect(write[2]).toMatchObject({
            actualDamage: 13,   // 8 secondary + 5 primary — the combined applied total
            damageApplied: true,
        });
    });

    it('the absorbed-primary face: primary applied 0 + secondary landed 5 → actualDamage 5, damageApplied true — the resolved gates read a dealt attack', async () => {
        rollExpression.mockReturnValueOnce({ total: 10, rolls: [6, 4], modifier: 0 });
        // Secondary leg applies FIRST and lands 5; the primary leg then applies
        // 0 (engine-resolved floor — e.g. the primary type fully resisted).
        queueLegs(leg(5, 8), leg(0, 13));

        await elBlast();

        const write = setRuntimeValue.mock.calls.find((c) => c[1] === 'lastAttack');
        expect(write).toBeDefined();
        expect(write[2]).toMatchObject({
            actualDamage: 5,    // the landed secondary leg — never the old primary-only 0
            damageApplied: true,
        });
    });

    it('no secondary formula — single primary apply, log and popup omit every secondary field', async () => {
        await run({
            name: 'Longsword',
            formula: '1d8+3',
            total: 8,
            rolls: [5, 3],
            modifier: 3,
            context: { targetName: 'Goblin', damageType: 'slashing' },
        });

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        // No-secondary branch: no damageSequenceId is ever created, so nothing to clear.
        expect(clearReTriggeredSequence).not.toHaveBeenCalled();
        for (const d of [damageLog(), popupData()]) {
            expect(d.secondaryName).toBeUndefined();
            expect(d.secondaryFormula).toBeUndefined();
            expect(d.secondaryDamageType).toBeUndefined();
            expect(d.secondaryTotal).toBeUndefined();
            expect(d.secondaryFinalDamage).toBeUndefined();
        }
    });

    // The explicit-name face + full field fan-out ride the happy-path contract
    // test above; this is the other face of `autoDamageSecondaryName || name`.
    it('secondary name falls back to the attack name when autoDamageSecondaryName is absent', async () => {
        rollExpression.mockReturnValueOnce({ total: 10, rolls: [6, 4], modifier: 0 });
        queueLegs(leg(8, 5), leg(5, 8));

        await elBlast({ autoDamageSecondaryName: undefined });

        expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
        expect(damageLog().secondaryName).toBe('Eldritch Blast (Agonizing)');
        expect(popupData().secondaryName).toBe('Eldritch Blast (Agonizing)');
    });

    it('crit doubles the secondary dice (rollExpressionDoubled); non-crit rolls it once — and the doubled total propagates', async () => {
        await elBlast({ isAutoCrit: true });
        expect(rollExpressionDoubled).toHaveBeenCalledWith('1d10');
        expect(rollExpression).not.toHaveBeenCalledWith('1d10');
        expect(damageLog().secondaryTotal).toBe(16);

        resetRollState();
        await elBlast();
        expect(rollExpression).toHaveBeenCalledWith('1d10');
        expect(rollExpressionDoubled).not.toHaveBeenCalled();
        expect(damageLog().secondaryTotal).toBe(8);
    });

    it('endInvisibilityOnHostileAction fires from the secondary leg alone when the primary applies zero', async () => {
        rollExpression.mockReturnValueOnce({ total: 5, rolls: [5], modifier: 0 });
        queueLegs(leg(5, 5), leg(0, 5));

        await elBlast();

        expect(endInvisibilityOnHostileAction).toHaveBeenCalledTimes(1);
        expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestFighter', 'test-campaign');
    });

    // fixpass#652 (secondary-leg ??-face, #613 honest-null contract — the
    // secondary sibling of #646's landed primary-leg fix and #650's adjudicated
    // refusal shape): the SECONDARY leg refuses (engine null) while the primary
    // applies. The old `?? secondaryRawDamage` fed the RAW roll total into
    // totalDamageDealt (the hp delta/oldHp frame), the breakdown chip, the
    // log/popup secondaryFinalDamage fields, and the MA-1645 secondary-scope
    // rider pool. Mutant-discriminating: revert either hunk (producer or
    // breakdown gate) → RED.
    it('secondary refusal: hp delta counts the primary leg only, NO secondary chip, secondaryFinalDamage null — never the raw roll total', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        rollExpression.mockReturnValueOnce({ total: 10, rolls: [6, 4], modifier: 0 });
        // Secondary leg applies FIRST and REFUSES (engine null); the primary
        // leg then applies 5.
        applyDamageToTarget.mockReturnValueOnce(null).mockReturnValueOnce(leg(5, 8));

        await elBlast();

        expect(errSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
        // The roll facts stay on the row; the APPLIED claim is the codebase's
        // no-claim marker (null), on both log and popup.
        expect(damageLog().secondaryFinalDamage).toBeNull();
        expect(damageLog().secondaryTotal).toBe(10);
        expect(popupData().secondaryFinalDamage).toBeNull();
        const hpEntry = addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change');
        expect(hpEntry).toBeDefined();
        // Honest delta: the primary leg's 5 — the raw fallthrough would claim
        // 5 + 10 = 15.
        expect(hpEntry[1].delta).toBe(-5);
        // The refused secondary claims NO breakdown chip (force primary only)
        // — the secondary mirror of the #628 site-8 family gate.
        expect(hpEntry[1].damageBreakdown).toEqual([
            { damageType: 'force', amount: 5, resisted: false, status: null },
        ]);
        errSpy.mockRestore();
    });

    // MA-0530: flat_damage_secondary constant ("1" — Cultist Ritual Sickle) has
    // no dice: resolveSecondaryRoll resolves it dice-less via parseConstant and
    // flat NEVER doubles on crit (CLA-281 — rollExpressionDoubled returns null).
    describe('MA-0530 flat constant secondary (Ritual Sickle: 1d4+1 slashing + flat 1 Necrotic)', () => {
        function flatSickle(isCrit) {
            rollExpression.mockReset().mockReturnValue(null);
            rollExpressionDoubled.mockReset().mockReturnValue(null);
            return run({
                name: 'Ritual Sickle',
                formula: '1d4 + 1',
                total: isCrit ? 6 : 4,
                rolls: [3],
                modifier: 1,
                context: {
                    targetName: 'Goblin',
                    damageType: 'slashing',
                    isAutoCrit: isCrit,
                    autoDamageSecondaryFormula: '1',
                    autoDamageSecondaryName: 'Ritual Sickle',
                    autoDamageSecondaryDamageType: 'Necrotic',
                },
            });
        }

        it('resolves dice-less "1", applies Necrotic secondary before slashing primary, both types flow to log + popup', async () => {
            queueLegs(leg(1, 12), leg(4, 8));

            await flatSickle(false);

            expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
            expect(applyDamageToTarget.mock.calls.map(c => [c[2], c[3][0]]))
                .toEqual([[1, 'Necrotic'], [4, 'slashing']]);
            const popup = popupData();
            expect(popup.damageType).toBe('slashing');
            expect(popup.secondaryFormula).toBe('1');
            expect(popup.secondaryDamageType).toBe('Necrotic');
            expect(popup.secondaryTotal).toBe(1);
            expect(popup.secondaryFinalDamage).toBe(1);
            const log = damageLog();
            expect(log.note).toBe('combined_damage_roll');
            expect(log.secondaryDamageType).toBe('Necrotic');
        });

        it('flat "1" stays NOT doubled on a crit (CLA-281 flat constants)', async () => {
            queueLegs(leg(1, 12), leg(6, 8));

            await flatSickle(true);

            expect(rollExpressionDoubled).toHaveBeenCalledWith('1');
            expect(applyDamageToTarget.mock.calls[0][2]).toBe(1);
        });
    });

    // FT-015: Fire Giant Flame Sword (4d6+7 slashing + 3d6 fire, monsters.json
    // verified). When the SECONDARY leg alone drops a Last Stand holder to 0,
    // checkBoonOfRecoveryLastStand rewrites HP to the floor (1 + half max) and
    // latches — the PRIMARY leg of the same hit must NOT shave it a second time.
    // Relentless Endurance / non-holders keep the byte-identical two-leg flow.
    describe('FT-015 Boon of Recovery compound-row interception', () => {
        function flameSword(contextExtras = {}) {
            loadCombatSummary.mockResolvedValue({
                creatures: [{ name: 'Disciplined_Monk', type: 'player', currentHp: 5, maxHp: 143 }],
            });
            rollExpression.mockReturnValueOnce({ total: 10, rolls: [4, 3, 3], modifier: 0 });
            return run({
                name: 'Flame Sword',
                formula: '4d6+7',
                total: 21,
                rolls: [4, 5, 6, 6],
                modifier: 7,
                context: {
                    targetName: 'Disciplined_Monk',
                    damageType: 'slashing',
                    autoDamageSecondaryFormula: '3d6',
                    autoDamageSecondaryName: 'Flame Sword',
                    autoDamageSecondaryDamageType: 'fire',
                    ...contextExtras,
                },
            });
        }

        it('secondary leg intercepted by Boon of Recovery consumes the whole hit — primary leg skipped, HP stays at the intercepted floor', async () => {
            applyDamageToTarget.mockReturnValueOnce({
                intercepted: true, finalDamage: 0, newHp: 72, damageDealt: 10, oldHp: 5,
                interceptedFeature: 'Boon of Recovery', damageReduced: true, resistanceDetails: [],
            });

            await flameSword();

            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(clearReTriggeredSequence).toHaveBeenCalled();
            expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'currentHitPoints', 72, 'test-campaign');
            expect(popupData().interceptedFeature).toBe('Boon of Recovery');
            expect(popupData().targetCurrentHp).toBe(72);
        });

        // fixpass#659 (intercept-path disclosure adjudication, FT-015 lane): on
        // the skip the rolled reductions NEVER applied — the primary pool they
        // shaped is never applied and the hit's damage is the secondary leg's
        // damageDealt. The row/popup claim NO reduction (the baseline no-claim
        // shape every consumer reads as "no adjustment"), never the rolled
        // values — a rolled-but-unconsumed disclosure implies a reduction
        // ledger that never applied. Mutant-discriminating: drop the builder
        // gate OR the skip flag → the rolled values flow → RED.
        it('FT-015 skip: rolled reductions disclose NO claim — the skipped primary pool never applied', async () => {
            getRuntimeValue.mockImplementation((key, prop) => {
                if (key === 'campaign' && prop === 'targetEffects') {
                    return [
                        { target: 'TestFighter', effect: 'ray_of_enfeeble_debuff' },
                        { target: 'TestFighter', effect: 'weakening_breath', damageSubtractDie: '1d6' },
                        { target: 'Disciplined_Monk', effect: 'resistance_damage_reduction', chosenType: 'slashing' },
                    ];
                }
                return null;
            });
            // Roll consumption order: ray 1d8, weakening 1d6, resistance 1d4
            // (the three reductions); flameSword's queued Once then lands on the
            // secondary 3d6. All three reductions roll; the skip consumes none.
            rollExpression
                .mockReturnValueOnce({ total: 5, rolls: [5], modifier: 0 })
                .mockReturnValueOnce({ total: 3, rolls: [3], modifier: 0 })
                .mockReturnValueOnce({ total: 2, rolls: [2], modifier: 0 });
            applyDamageToTarget.mockReturnValueOnce({
                intercepted: true, finalDamage: 0, newHp: 72, damageDealt: 10, oldHp: 5,
                interceptedFeature: 'Boon of Recovery', damageReduced: true, resistanceDetails: [],
            });

            await flameSword();

            // Precondition: the rolls DID happen (the te's stand, the dice
            // rolled) — only the disclosure is suppressed.
            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            const noClaim = {
                rayOfEnfeebleReduction: 0,
                rayOfEnfeebleRoll: null,
                weakeningBreathReduction: 0,
                weakeningBreathRoll: null,
                resistanceReduction: 0,
                resistanceRoll: null,
            };
            expect(damageLog()).toMatchObject(noClaim);
            expect(popupData()).toMatchObject(noClaim);
            // The applied claim is the secondary leg's damageDealt — the number
            // the reductions never touched.
            expect(damageLog().finalDamage).toBe(10);
        });

        // fixpass#662 (Resistance use settlement on the skip — face 1): the
        // rolled reduction used to leave its ability_use row at ROLL time and
        // consume the once-per-turn claim, though the reduction never applied.
        // The row is an APPLIED claim (#628 canon) and the RAW economy is per
        // BENEFIT (2024: "can benefit from this spell only once per turn"):
        // on the skip the use leaves NO row and the claim RELEASES. Mutant-
        // discriminating: revert settleResistanceUse → the row logs and the
        // latch stays claimed → RED.
        it('FT-015 skip: the rolled Resistance use leaves NO row and RELEASES the once-per-turn claim', async () => {
            getRuntimeValue.mockImplementation((key, prop) => {
                if (key === 'campaign' && prop === 'targetEffects') {
                    return [{ target: 'Disciplined_Monk', effect: 'resistance_damage_reduction', chosenType: 'slashing' }];
                }
                if (prop === 'resistanceUsedThisTurn') return false;
                return null;
            });
            // Roll consumption: the resistance 1d4 claims first; flameSword's
            // queued Once then lands on the secondary 3d6.
            rollExpression.mockReturnValueOnce({ total: 2, rolls: [2], modifier: 0 });
            applyDamageToTarget.mockReturnValueOnce({
                intercepted: true, finalDamage: 0, newHp: 72, damageDealt: 10, oldHp: 5,
                interceptedFeature: 'Boon of Recovery', damageReduced: true, resistanceDetails: [],
            });

            await flameSword();

            // Precondition: the use DID roll and claim at roll time (the claim
            // stays synchronous — #580 same-tick doctrine).
            expect(rollExpression).toHaveBeenCalledWith('1d4');
            expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'resistanceUsedThisTurn', true, 'test-campaign');
            // The resolution skip: NO applied-claim row, and the claim releases.
            expect(resistanceUseRows()).toHaveLength(0);
            expect(setRuntimeValue).toHaveBeenCalledWith('Disciplined_Monk', 'resistanceUsedThisTurn', false, 'test-campaign');
        });

        // The Boon-only skip discriminator: a Relentless Endurance intercept on
        // the SECONDARY leg must NOT consume the hit — the primary leg still
        // applies (its floor-clamp already prevents a re-kill at HP 1). The
        // non-intercepted two-leg flow itself is owned by the sequence/
        // concentration test at the top of this file.
        it('a Relentless Endurance intercept on the secondary leg keeps the primary leg — only Boon of Recovery consumes the whole hit', async () => {
            queueLegs({ intercepted: true, finalDamage: 0, newHp: 1, damageDealt: 10, oldHp: 5, interceptedFeature: 'Relentless Endurance', damageReduced: false }, leg(5, 1));

            await flameSword();

            expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
            expect(applyDamageToTarget.mock.calls[1][3]).toEqual(['slashing']);
            // The hit-level intercept disclosure stays unstamped — the applyResult
            // the popup reads is the primary leg, not the intercepted secondary.
            expect(popupData().interceptedFeature).toBeUndefined();
        });
    });

    // fixpass#662 (Path-3 refusal edge — malformed secondary formula): the
    // secondary roll resolves null (neither dice nor constant — a data-
    // authoring face; no live row reaches it today) and the WHOLE compound hit
    // bails BEFORE the primary leg — the reduced total never reaches the
    // engine. Same unconsumed-reduction class as the FT-015 skip: the rolled
    // reductions disclose NO claim, the row claims no damage, and the rolled
    // Resistance use leaves no row + releases its once-per-turn claim.
    // Mutant-discriminating: drop the skip flag on the refusal return → the
    // rolled values disclose (resistanceReduction: 3 flows) → RED.
    describe('malformed secondary formula refusal (Path 3)', () => {
        it('the whole hit bails — no engine call, no-claim disclosure, no false reduction row', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            getRuntimeValue.mockImplementation((key, prop) => {
                if (key === 'campaign' && prop === 'targetEffects') {
                    return [{ target: 'Goblin', effect: 'resistance_damage_reduction', chosenType: 'fire' }];
                }
                if (prop === 'resistanceUsedThisTurn') return false;
                return null;
            });
            // The reduction rolls honestly (1d4 → 3); the malformed secondary
            // formula ('garbage') resolves null — neither dice nor constant.
            rollExpression.mockImplementation((expr) => (expr === '1d4' ? { total: 3, rolls: [3], modifier: 0 } : null));

            await run({
                name: 'Flame Sword',
                formula: '4d6+7',
                total: 21,
                rolls: [4, 5, 6, 6],
                modifier: 7,
                context: {
                    targetName: 'Goblin',
                    damageType: 'fire',
                    autoDamageSecondaryFormula: 'garbage',
                    autoDamageSecondaryName: 'Flame Sword',
                    autoDamageSecondaryDamageType: 'fire',
                },
            });

            // The whole hit bailed: the engine was NEVER called (the secondary
            // bailed on the malformed roll; the primary leg was skipped).
            expect(applyDamageToTarget).not.toHaveBeenCalled();
            // Precondition: the Resistance use rolled + claimed at roll time.
            expect(rollExpression).toHaveBeenCalledWith('1d4');
            expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'resistanceUsedThisTurn', true, 'test-campaign');
            // No-claim disclosure on row + popup (the skip flag gates the builder).
            const noClaim = {
                rayOfEnfeebleReduction: 0,
                rayOfEnfeebleRoll: null,
                weakeningBreathReduction: 0,
                weakeningBreathRoll: null,
                resistanceReduction: 0,
                resistanceRoll: null,
            };
            expect(damageLog()).toMatchObject(noClaim);
            expect(popupData()).toMatchObject(noClaim);
            // The row claims NO damage (nothing applied — the honest-null marker).
            expect(damageLog().finalDamage).toBeNull();
            // The rolled-but-unapplied use leaves no row and releases the claim.
            expect(resistanceUseRows()).toHaveLength(0);
            expect(setRuntimeValue).toHaveBeenCalledWith('Goblin', 'resistanceUsedThisTurn', false, 'test-campaign');
            errSpy.mockRestore();
        });
    });
});
