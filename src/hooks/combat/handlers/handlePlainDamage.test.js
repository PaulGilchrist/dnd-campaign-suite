// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Last-write note 2026-12-29 (census two-leg applied-stamp fix — storeDamageLastAttack
// now stamps the record's actualDamage with the lane's COMBINED applied total
// (computeDamageOutcome totalDamageDealt), never the primary-leg-only read; NEW pin:
// the single-leg merged-data storage face pins actualDamage 8):
// Plain-damage BASE lane: core dispatch (entry → applyDamageToTarget → combined
// damage-roll log → hp_change essentials + primary-leg invisibility), threshold
// stamping, crit log formatting, storeDamageLastAttack, and the ray-of-enfeeble
// consumer seams (the 2024 1d8 reduction + the 2014 half-damage leg,
// fixpass#1279 S251 F1). Popup field passthrough lives in
// handlePlainDamage.popupData.test.js, HP-effect writes in
// handlePlainDamage.hpEffects.test.js, secondary/rider families in their own
// handlePlainDamage.<lane>.test.js siblings.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    parseConstant: vi.fn(),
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

vi.mock('./handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));

import { rollExpression } from '../../../services/dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../services/ui/logService.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';

describe('Plain damage core flow', () => {
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        characters: [{ name: 'TestFighter' }, { name: 'Goblin' }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockImplementation((key) => (key === 'campaign' ? [] : null));
        applyDamageToTarget.mockReturnValue({ finalDamage: 8, newHp: 5, damageReduced: false });
        loadCombatSummary.mockResolvedValue({
            creatures: [{ name: 'Goblin', type: 'npc', ac: 12, currentHp: 13, maxHp: 13 }],
        });
    });

    // One plain longsword hit at the defaults; ctx overrides target one lane seam.
    function attack(ctx = {}, argOverrides = {}) {
        return createLogDamageAndShow(deps)({
            name: 'Longsword', formula: '1d8+3', total: 8, rolls: [5, 3], modifier: 3,
            context: { targetName: 'Goblin', damageType: 'slashing', ...ctx },
            ...argOverrides,
        });
    }

    const hpCall = () => addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change');
    const logRow = () => deps.logEntry.mock.calls[0][0];
    const lastAttackWrites = () => setRuntimeValue.mock.calls.filter((c) => c[1] === 'lastAttack');

    it('applies damage, logs the combined damage-roll row, and ends invisibility', async () => {
        await attack();

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 8, ['slashing'], {
            campaignName: 'test-campaign',
            characters: expect.any(Array),
            ignoreResistance: false,
            attackerName: 'TestFighter',
            suppressHpLog: true,
        });
        expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestFighter', 'test-campaign');

        expect(logRow()).toMatchObject({
            type: 'roll',
            rollType: 'damage',
            name: 'Longsword',
            formula: '1d8+3',
            rolls: [5, 3],
            total: 8,
            finalDamage: 8,
            targetName: 'Goblin',
            damageType: 'slashing',
            isCrit: false,
            note: 'combined_damage_roll',
            gwfApplied: false,
            gwfOriginalRolls: null,
            gwfDisplayRolls: [5, 3],
            rayOfEnfeebleReduction: 0,
            rayOfEnfeebleRoll: null,
            weakeningBreathReduction: 0,
            weakeningBreathRoll: null,
            resistanceReduction: 0,
            resistanceRoll: null,
        });
    });

    it('logs an hp_change entry with delta, HP truth, and damage breakdown', async () => {
        await attack();

        const call = hpCall();
        expect(call[0]).toBe('test-campaign');
        expect(call[1]).toMatchObject({
            targetName: 'Goblin',
            delta: -8,
            currentHp: 5,
            maxHp: 13,
            isHealing: false,
            isUnconscious: false,
            damageBreakdown: [expect.objectContaining({ damageType: 'slashing', amount: 8 })],
        });
    });

    // Thresholds derive from applyResult + combatSummary (npc victim):
    // oldHp = newHp + applied damage, maxHp = 13 (half = 6).
    describe('threshold tracking', () => {
        it.each([
            ['bloodied', { finalDamage: 6, newHp: 4, damageReduced: false }, 'bloodied'],
            ['dead', { finalDamage: 0, newHp: 0, damageReduced: true }, 'dead'],
            ['no crossing', { finalDamage: 3, newHp: 10, damageReduced: false }, undefined],
        ])('stamps %s on the hp_change entry', async (_label, result, threshold) => {
            applyDamageToTarget.mockReturnValue(result);
            await attack();
            expect(hpCall()[1].threshold).toBe(threshold);
        });
    });

    it('doubles the formula and stamps isCrit on the log row for auto-crits', async () => {
        await attack({ isAutoCrit: true });
        expect(logRow().isCrit).toBe(true);
        expect(logRow().formula).toContain('*2');
    });

    describe('lastAttack storage', () => {
        it('stores merged damage data into the campaign lastAttack record', async () => {
            getRuntimeValue.mockImplementation((key, prop) => {
                if (key === 'campaign' && prop === 'lastAttack') return { hit: true, otherField: 'keep' };
                return key === 'campaign' ? [] : null;
            });

            await attack({ attackerName: 'TestFighter', attackName: 'Longsword' });

            const writes = lastAttackWrites();
            expect(writes).toHaveLength(1);
            expect(writes[0][0]).toBe('campaign');
            expect(writes[0][2]).toMatchObject({
                hit: true,
                otherField: 'keep',
                attackerName: 'TestFighter',
                targetName: 'Goblin',
                attackName: 'Longsword',
                rolls: [5, 3],
                primaryDamageType: 'slashing',
                damageTypes: ['slashing'],
                damageApplied: true,
                // Census two-leg fix 2026-12-29: the record's canonical applied
                // face stamps the lane's combined total — on the single-leg face
                // that is the primary leg's applied 8 (byte-identical to the old
                // read; the fix's delta lives on the two-leg face, pinned in
                // handlePlainDamage.secondaryDamage.test.js).
                actualDamage: 8,
            });
            expect(writes[0][3]).toBe('test-campaign');
        });

        // fixpass#646 (??-face sweep, #613 honest-null contract; sibling of #628
        // site 9's buildSaveAttackDamageFields canon): the refusal face stamped
        // `applyResult?.finalDamage ?? adjustedTotal` (a RAW claim) with
        // `damageApplied: true` HARDCODED — the 'resolved' gates
        // (monsterJinx/GuardianProtection/RedirectAttack) read exactly these two
        // fields. Honest shape: 0 + false on refusal; the number 0 + false on an
        // engine-resolved floor; the applied number + true otherwise.
        // One honest output shape from BOTH no-apply faces (they flow through
        // the same `actualDamage = appliedDamage ?? 0` line): the raw roll
        // still rides its own honest fields — only the APPLIED claim is honest.
        it.each([
            ['an engine refusal (null applyResult)', null],
            ['an engine-resolved floor (finalDamage 0)', { finalDamage: 0, newHp: 13, damageReduced: false }],
        ])('stamps honest zero + damageApplied false on %s — no raw claim', async (_label, applyResult) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            applyDamageToTarget.mockReturnValue(applyResult);

            await attack();

            const writes = lastAttackWrites();
            expect(writes).toHaveLength(1);
            expect(writes[0][2]).toMatchObject({
                actualDamage: 0,
                damageApplied: false,
                rawDamage: 8,
                primaryDamage: 8,
            });
            errSpy.mockRestore();
        });

        it.each([
            ['rolls absent', {}, { rolls: null }],
            ['damageType absent', { damageType: undefined }, {}],
        ])('skips storage when %s', async (_label, ctx, argOverrides) => {
            await attack(ctx, argOverrides);
            expect(lastAttackWrites()).toHaveLength(0);
        });
    });

    it('rolls the ray-of-enfeeble 1d8 reduction and subtracts it from applied damage', async () => {
        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'targetEffects') {
                return [{ target: 'TestFighter', effect: 'ray_of_enfeeble_debuff' }];
            }
            return key === 'campaign' ? [] : null;
        });
        rollExpression.mockReturnValueOnce({ total: 5, rolls: [5], modifier: 0 });
        applyDamageToTarget.mockReturnValue({ finalDamage: 3, newHp: 10, damageReduced: false });

        await attack();

        expect(rollExpression).toHaveBeenCalledWith('1d8');
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 3, ['slashing'], expect.any(Object));
        expect(logRow()).toMatchObject({
            rayOfEnfeebleReduction: 5,
            rayOfEnfeebleRoll: 5,
            finalDamage: 3,
        });
    });

    // Artifact head #6 (fixpass#624): engine refusal (null applyResult — the
    // LIVE co-occurrence is applyDamage.js:1324's #395 monster-leg corrupt-HP
    // refusal) under an ACTIVE ray reduction. The caller-side stamp guard keeps
    // the refusal null: withRayReduction's spread must never fabricate a
    // { rayOfEnfeebleReduction } stand-in (no finalDamage) that is truthy and
    // slips past the lane's !applyResult guards. Mutant-discriminating: revert
    // the guard → the artifact flows → damageApplied lands true on the popup
    // and resolveAppliedDamage's honest-null never fires → RED.
    it('keeps an engine refusal null under an active ray reduction — no fabricated artifact', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'targetEffects') {
                return [{ target: 'TestFighter', effect: 'ray_of_enfeeble_debuff' }];
            }
            return key === 'campaign' ? [] : null;
        });
        rollExpression.mockReturnValueOnce({ total: 5, rolls: [5], modifier: 0 });
        applyDamageToTarget.mockReturnValue(null);

        await attack();

        // Precondition: the ray reduction is ACTIVE (te on the attacker, 1d8
        // rolled 5) and the reduced total (8 − 5) reached the engine — the
        // refusal happens INSIDE applyDamageToTarget, exactly like #395.
        expect(logRow()).toMatchObject({ rayOfEnfeebleReduction: 5, rayOfEnfeebleRoll: 5 });
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 3, ['slashing'], expect.any(Object));

        // The refusal stays null end-to-end: no fabricated damage verdict
        // lands on the popup (the honest-null console.error contract itself
        // is unit-pinned in damageHandlerUtils.test.js — not re-asserted here).
        const popup = deps.setPopupHtml.mock.calls.at(-1)[0];
        expect(popup.damageApplied).toBeUndefined();
        errSpy.mockRestore();
    });

    // fixpass#1279 (S251 F1): the 2014 half-damage leg — PHB p.269 "the target
    // deals only half damage with weapon attacks that use Strength until the
    // spell ends" (the te `ray_of_enfeeble_half_damage`, #1276's stamp). The
    // 2024 1d8 leg above is the unchanged control (its tests stay byte-identical
    // — a different te key NEVER fires this leg and vice versa).
    describe('ray-of-enfeeble 2014 half-damage leg (S251 F1)', () => {
        const HALF_TE = { target: 'TestFighter', effect: 'ray_of_enfeeble_half_damage' };
        const MELEE_HIT = { attackerName: 'TestFighter', hit: true, weaponType: 'melee' };

        // Serves the te bucket + the campaign lastAttack (the resolved attack
        // the halving gate reads); every other campaign read stays [] and
        // per-creature reads null (the file-wide default shape).
        function mockRoEState(tes, lastAttack) {
            getRuntimeValue.mockImplementation((key, prop) => {
                if (key === 'campaign' && prop === 'targetEffects') return tes;
                if (key === 'campaign' && prop === 'lastAttack') return lastAttack;
                return key === 'campaign' ? [] : null;
            });
        }

        // One odd total suffices: it discriminates floor / round / ceil /
        // no-halving alike (an even total adds no mutant coverage).
        it('halves a Strength weapon attack while the te stands — odd total 7 applies 3 (floor), rolling NO die', async () => {
            const total = 7;
            const applied = 3;
            mockRoEState([HALF_TE], MELEE_HIT);
            applyDamageToTarget.mockReturnValue({ finalDamage: applied, newHp: 13 - applied, damageReduced: false });

            await attack({}, { total });

            // floor(total/2) reached the engine — the halving shaped the pool.
            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', applied, ['slashing'], expect.any(Object));
            // The halving is NOT a die reduction: no 1d8 rolled, and the row's
            // die-reduction disclosure fields stay at their honest no-reduction
            // baseline (no fabricated roll claim — #628 canon).
            expect(rollExpression).not.toHaveBeenCalledWith('1d8');
            expect(logRow()).toMatchObject({
                total,
                finalDamage: applied,
                rayOfEnfeebleReduction: 0,
                rayOfEnfeebleRoll: null,
            });
        });

        it('does NOT halve a ranged weapon attack — ranged weapon attacks use Dexterity (PHB Making an Attack)', async () => {
            mockRoEState([HALF_TE], { attackerName: 'TestFighter', hit: true, weaponType: 'ranged' });

            await attack();

            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 8, ['slashing'], expect.any(Object));
        });

        it.each([
            ['isSpellDamage', { isSpellDamage: true }],
            ['isCantrip', { isCantrip: true }],
            ['autoDamageSchool', { autoDamageSchool: 'evocation' }],
        ])('does NOT halve spell-origin damage carrying %s — spell attacks are not weapon attacks', async (_label, ctx) => {
            mockRoEState([HALF_TE], MELEE_HIT);

            await attack(ctx);

            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 8, ['slashing'], expect.any(Object));
        });

        it.each([
            ['a different attacker resolved the last attack', { attackerName: 'SomeoneElse', hit: true, weaponType: 'melee' }],
            ['the last attack missed', { attackerName: 'TestFighter', hit: false, weaponType: 'melee' }],
            ['no lastAttack stands', null],
        ])('does NOT halve with %s — no resolved weapon attack from this attacker precedes the damage', async (_label, lastAttack) => {
            mockRoEState([HALF_TE], lastAttack);

            await attack();

            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 8, ['slashing'], expect.any(Object));
        });

        it('composes halve-then-subtract when BOTH faces stand (mixed-campaign edge)', async () => {
            mockRoEState(
                [HALF_TE, { target: 'TestFighter', effect: 'ray_of_enfeeble_debuff' }],
                MELEE_HIT
            );
            rollExpression.mockReturnValueOnce({ total: 3, rolls: [3], modifier: 0 });
            applyDamageToTarget.mockReturnValue({ finalDamage: 1, newHp: 12, damageReduced: true });

            await attack();

            // floor(8/2) = 4, then the 2024 leg's 1d8 (3) subtracts → 1.
            expect(rollExpression).toHaveBeenCalledWith('1d8');
            expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Goblin', 1, ['slashing'], expect.any(Object));
            expect(logRow()).toMatchObject({ total: 8, finalDamage: 1, rayOfEnfeebleReduction: 3, rayOfEnfeebleRoll: 3 });
        });
    });

    // fixpass#628 (||-face sweep — the two plain-lane faces #624 deferred):
    // the log row's finalDamage (was `appliedDamage || reducedTotal`) and the
    // hp_change breakdown (was one entry claiming the raw reduced total). Both
    // claimed the RAW pre-application total on an engine REFUSAL (appliedDamage
    // null) or a resolved 0. Mutant-discriminating: revert either face → RED.
    it('engine refusal: log row finalDamage null + EMPTY hp_change breakdown — never the raw reduced total', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        applyDamageToTarget.mockReturnValue(null);

        await attack();

        expect(logRow().finalDamage).toBeNull();
        expect(hpCall()[1].damageBreakdown).toEqual([]);
        errSpy.mockRestore();
    });

    it('resolved 0 (immune floor): log row finalDamage 0 + breakdown entry amount 0 with the engine status — never the raw total', async () => {
        applyDamageToTarget.mockReturnValue({ finalDamage: 0, newHp: 13, oldHp: 13, damageReduced: true, resistanceDetails: [{ status: 'immune' }] });

        await attack();

        expect(logRow().finalDamage).toBe(0);
        expect(hpCall()[1].damageBreakdown).toEqual([
            expect.objectContaining({ damageType: 'slashing', amount: 0, status: 'immune' }),
        ]);
        // The appliedDamage > 0 gate: a damage-less hit is not a hostile
        // action — invisibility stands (the 0 face is the strictest mutant
        // catcher: it fails `> 0` → `>= 0`, `!= null`, and unconditional).
        expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
    });
});
