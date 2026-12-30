// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 18:24:30
// interceptionHandler sextet — lane: DAMAGE MATH + HEAL AMOUNTS.
// Owns: computeInterceptionReduction (roll + bonus → reduction; reduced-damage
// floor 0; heal capped at original damage), resolveInterceptionDamageBonus
// (pre-computed / proficiency / numeric / invalid → 0), the 1d10 default
// expression, null-roll safety, the applyHealingToTarget skip leg (unnamed
// target), and the zero-damage record's no_damage_dealt refusal BEFORE the
// reduction lane (totalDamage census family — this lane formerly pinned the
// fabricated-0 committed-use face here; the handler now refuses the record
// before any roll/latch/log). Repo-wide 'Interception damage
// reduction' numeric pins and applyHealing amount pins live here.
// NOT owned here: gates (interceptionHandler.test.js), round latch
// (consumption), popup copy incl. the heal note (description), log row
// (logging), envelope (returnValue), zero-te-writes (targetEffects).
//
// Deterministic: runtime/logService/dice/healing/range mocked, pure handler,
// exact numeric pins — no churn expected.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/targetResolver.js', () => ({
    resolveMapPositions: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn().mockResolvedValue({
        attackEvent: null,
        attackerName: null,
        targetName: null,
        primaryDamage: 0,
        secondaryDamage: 0,
        totalDamage: 0,
        damageTypes: [],
    }),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

// ── Imports ─────────────────────────────────────────────────────

import { handle } from './interceptionHandler.js';

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as damageRollback from '../../common/damageRollback.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as targetResolver from '../../common/targetResolver.js';
import * as logService from '../../../ui/logService.js';

// ── Helpers ─────────────────────────────────────────────────────

const campaignName = 'test-campaign';
const mapName = 'test-map';
const playerName = 'Paladin';
const defenderName = 'Rogue';
const attackerName = 'Goblin';

// Only the fields interceptionHandler reads (range / damageExpression /
// damageBonusExpression / damageBonus) — mirrors the production 2024 Interception
// feat shape (public/data/2024/feats.json).
function makeAction(overrides = {}) {
    const { automation, ...rest } = overrides;
    return {
        name: 'Interception',
        ...rest,
        automation: {
            type: 'interception',
            range: '5_ft',
            damageExpression: '1d10',
            damageBonusExpression: 'proficiency_bonus',
            ...automation,
        },
    };
}

// Every test in this lane runs past the equipment gate with a shield user.
function makeShieldUser(playerOverrides = {}) {
    return {
        name: playerName,
        proficiency: 3,
        inventory: { equipped: ['Shield'] },
        equipment: [{ name: 'Shield', armor_category: 'Shield' }],
        ...playerOverrides,
    };
}

function makeCombatSummary() {
    return {
        players: [{ name: defenderName, hp: 50, maxHp: 50 }],
        lastAttack: {
            // #803 rollType gate (ruling 2026-12-19 :1119): Interception is an
            // attack-only lane, so the canonical trigger fixture is an attack record.
            rollType: 'attack',
            attackerName,
            targetName: defenderName,
            d20: 15,
            bonus: 5,
            hit: true,
            targetAc: 16,
            primaryDamage: 12,
            rawDamage: 12,
            actualDamage: 12,
            damageTypes: ['slashing'],
        },
    };
}

function makeAttackRecord(overrides = {}) {
    return {
        attackEvent: { ...makeCombatSummary().lastAttack, ...overrides.attackEvent },
        attackerName,
        targetName: overrides.targetName === undefined ? defenderName : overrides.targetName,
        primaryDamage: overrides.primaryDamage === undefined ? 12 : overrides.primaryDamage,
        secondaryDamage: 0,
        totalDamage: overrides.totalDamage === undefined ? 12 : overrides.totalDamage,
        damageTypes: overrides.damageTypes === undefined ? ['slashing'] : overrides.damageTypes,
    };
}

// ── Tests ───────────────────────────────────────────────────────

describe('interceptionHandler damage & healing', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.getRuntimeValue.mockReturnValue(null);
        useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
        targetResolver.resolveMapPositions.mockResolvedValue({
            attackerPos: { x: 0, y: 0 },
            targetPos: { x: 1, y: 0 },
        });
        rangeCheck.isWithinRange.mockResolvedValue(true);
        damageUtils.getCombatContext.mockResolvedValue(makeCombatSummary());
        damageRollback.findLastAttack.mockResolvedValue(makeAttackRecord());
        diceRoller.rollExpression.mockReturnValue({ total: 5, rolls: [5], modifier: 0 });
        applyHealing.applyHealingToTarget.mockReturnValue({ actualHeal: 5, oldHp: 50, newHp: 55 });
    });

    it('reduces damage by the 1d10 roll + proficiency bonus and heals the defender by the reduction', async () => {
        diceRoller.rollExpression.mockReturnValue({ total: 7, rolls: [7], modifier: 0 });

        const result = await handle(makeAction(), makeShieldUser(), campaignName, mapName);

        expect(result.payload.description).toContain('Original damage: 12');
        expect(result.payload.description).toContain('Interception damage reduction: 1d10(7) + 3 = <b>10</b>');
        expect(result.payload.description).toContain('Reduced damage: <b>2</b>');
        expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(
            expect.anything(),
            defenderName,
            10,
            campaignName
        );
    });

    it.each([
        {
            label: 'a pre-computed damageBonus short-circuits the expression',
            automation: { damageBonus: 10 },
            reduction: '1d10(4) + 10 = <b>14</b>',
        },
        {
            label: "'proficiency_bonus' resolves from playerStats.proficiency",
            playerOverrides: { proficiency: 6 },
            reduction: '1d10(4) + 6 = <b>10</b>',
        },
        {
            label: 'a numeric expression resolves to its number',
            automation: { damageBonusExpression: '5' },
            reduction: '1d10(4) + 5 = <b>9</b>',
        },
        {
            label: 'an invalid expression falls back to 0',
            automation: { damageBonusExpression: 'not_a_number' },
            reduction: '1d10(4) + 0 = <b>4</b>',
        },
    ])('resolves the damage bonus — $label', async ({ automation, playerOverrides, reduction }) => {
        diceRoller.rollExpression.mockReturnValue({ total: 4, rolls: [4], modifier: 0 });

        const result = await handle(
            makeAction({ automation }),
            makeShieldUser(playerOverrides),
            campaignName,
            mapName
        );

        expect(result.payload.description).toContain(`Interception damage reduction: ${reduction}`);
    });

    // Class A — no-fallback law (B5-13, the PB-tail family): the retired
    // `playerStats.proficiency || 0` tail LAUNDERED a corrupt/missing PB into
    // reductionAmount → actualHeal → applyHealingToTarget (an HP write) + the
    // log's "healed N HP" claim. The face is now validate-first
    // (resolveInterceptionDamageBonus → null → computeInterceptionReduction →
    // null → handle() refuses BEFORE the heal, the round-latch stamp, or any
    // log row): loud console.error + defect-naming popup, ZERO writes and NO
    // refusal-log row (W13-A/PP143: a corrupt character row is NOT a
    // feature-refusal row). Healthy rows stay byte-identical (the pins above).
    it.each([
        ['missing proficiency', { proficiency: undefined }],
        ['non-numeric proficiency', { proficiency: 'abc' }],
        ['zero proficiency', { proficiency: 0 }],
        ['fractional proficiency', { proficiency: 3.5 }],
    ])('corrupt character row (%s): console-only refusal — zero writes, no fabricated reduction', async (_label, playerOverrides) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await handle(makeAction(), makeShieldUser(playerOverrides), campaignName, mapName);

            expect(errSpy).toHaveBeenCalled();
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('could not be used — your proficiency bonus is missing or invalid. Nothing was spent.');
            // ZERO writes: no heal, no round-latch stamp, no campaign log row.
            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
        } finally {
            errSpy.mockRestore();
        }
    });

    it('rolls the default 1d10 when no damageExpression is authored', async () => {
        diceRoller.rollExpression.mockReturnValue({ total: 3, rolls: [3], modifier: 0 });

        const result = await handle(
            makeAction({ automation: { damageExpression: null } }),
            makeShieldUser(),
            campaignName,
            mapName
        );

        expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d10');
        expect(result.payload.description).toContain('Interception damage reduction: 1d10(3) + 3 = <b>6</b>');
    });

    it('clamps the reduction at the original damage — reduced floor 0, heal capped', async () => {
        diceRoller.rollExpression.mockReturnValue({ total: 12, rolls: [12], modifier: 0 });

        const result = await handle(makeAction(), makeShieldUser(), campaignName, mapName);

        // reduction 12+3=15 > original 12 → reduced 0, heal capped at 12.
        expect(result.payload.description).toContain('Interception damage reduction: 1d10(12) + 3 = <b>15</b>');
        expect(result.payload.description).toContain('Reduced damage: <b>0</b>');
        expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(
            expect.anything(),
            defenderName,
            12,
            campaignName
        );
    });

    // totalDamage census family flip (no_damage_dealt): the zero-damage record
    // used to ride the heal-skip it.each below — "the committed-use face still
    // renders (the reduction lane ran), only the heal is skipped" — rolling the
    // 1d10+PB reduction over a fabricated 0, stamping the round latch, charging
    // the reaction, and logging "healed 0 HP". The handler's new damage gate
    // refuses the record BEFORE the reduction lane, so the zero-damage face is
    // pinned here instead (the heal-skip lane keeps the positive-damage
    // 'no target' leg — a real reduction still resolves).
    it('refuses the zero-damage record before the reduction lane — no roll, no latch, no log claim', async () => {
        damageRollback.findLastAttack.mockResolvedValue(makeAttackRecord({
            attackEvent: { primaryDamage: 0, rawDamage: 0, actualDamage: 0 },
            primaryDamage: 0,
            totalDamage: 0,
            damageTypes: [],
        }));

        const result = await handle(makeAction(), makeShieldUser(), campaignName, mapName);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('the last attack dealt no damage');
        // No reaction charge + zero writes: the reduction dice never roll, no
        // round-latch stamp, no heal, and the single log row is the fleet
        // refusal (token + why-string byte-exact, dreadAmbush/psionicStrike).
        expect(result.resolved).toBeUndefined();
        expect(diceRoller.rollExpression).not.toHaveBeenCalled();
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'interception_refused',
            reason: 'no_damage_dealt',
            description: 'Interception refused: the last attack dealt no damage. Nothing spent.',
        }));
    });

    it('skips the heal — the attack record names no target', async () => {
        damageRollback.findLastAttack.mockResolvedValue(makeAttackRecord({
            attackEvent: { targetName: null },
            targetName: null,
        }));

        const result = await handle(makeAction(), makeShieldUser(), campaignName, mapName);

        // The committed-use face still renders (the reduction lane ran) —
        // only the heal is skipped, not the whole use.
        expect(result.payload.description).toContain('Interception damage reduction');
        expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    });

    it('treats a null dice roll as zero — the bonus-only reduction still heals', async () => {
        diceRoller.rollExpression.mockReturnValue(null);

        const result = await handle(makeAction(), makeShieldUser(), campaignName, mapName);

        expect(result.payload.description).toContain('Interception damage reduction: 1d10(0) + 3 = <b>3</b>');
        expect(result.payload.description).toContain('Reduced damage: <b>9</b>');
        expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(
            expect.anything(),
            defenderName,
            3,
            campaignName
        );
    });
});
