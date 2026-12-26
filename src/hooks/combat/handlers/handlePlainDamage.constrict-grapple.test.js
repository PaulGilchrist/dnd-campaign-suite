// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// MA-1842: Apep Constrict ongoing grapple-damage producer — the hit-clause
// leg registers the registered constrict_grapple te + ONE rounds:100 backstop
// clock ONLY while Grappled stands on the victim, and logs every grant and
// refusal. Rows without the structured grapple_ongoing_damage key (all other
// grapple rows) stay byte-inert.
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
    getEffectDefinition: vi.fn((key) => ({ effect: key, label: 'Constrict', group: 'Defensive' })),
}));

vi.mock('../../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';
import { buildHitConditionClause } from '../../../components/encounter/MonsterCardHelpers.js';
import { registerTargetEffect } from '../../../services/combat/conditions/targetEffectDefinitions.js';
import { playerIsImmuneToCondition } from '../../../services/combat/automation/automationService.js';
import { addExpiration } from '../../../services/rules/effects/expirationQueue.js';
import monsters from '../../../../public/data/monsters.json';

// rec #511 / fix#279(b) import-disk recipe: disk BY-name lookups replace the
// hand-transcribed mirrors — every lane fixture drives the REAL
// public/data/monsters.json bytes (owner lane MonsterCardHelpers.grapple-
// ongoing-damage.test.js:14 + chilling-gaze :83 same BY-name shape).
// Drift check 2026-10-23: all eight former mirror fields byte-identical vs
// disk (fix#279 CON-vs-Constitution class — none found); disk-only keys
// description/save_effect are not buildHitConditionClause inputs, so the
// clause bytes the consumer reads are unchanged; conversion inert.
// 2026-12-13: the key-absent sibling fixture (test 3) also moves onto the
// disk Vine Blight row — the hand-built mirror could drift silently from
// the data it claims to represent.
const APEP_CONSTRICT_ACTION = monsters
    .find((m) => m.name === 'Apep')
    .actions.find((a) => a.name === 'Constrict');
const VINE_BLIGHT_CONSTRICT_ACTION = monsters
    .find((m) => m.name === 'Vine Blight')
    .actions.find((a) => a.name === 'Constricting Vine');

const deps = {
    characterName: 'Apep 1',
    campaignName: 'test-campaign',
    characters: [
        { name: 'Apep 1', computedStats: { armorClass: 23 } },
        { name: 'ElderPaladin', computedStats: { armorClass: 19 } },
    ],
    setPopupHtml: vi.fn(),
    logEntry: vi.fn(),
    pendingSaves: {},
};

function hitContext(extra = {}) {
    return {
        targetName: 'ElderPaladin',
        damageType: 'Bludgeoning',
        attackerName: 'Apep 1',
        hitClause: buildHitConditionClause(APEP_CONSTRICT_ACTION),
        ...extra,
    };
}

function constrictRoll(context) {
    return { name: 'Constrict', formula: '4d8 + 9', total: 25, rolls: [4, 4, 4, 8], modifier: 9, context };
}

// Models the victim's stored Grappled state at the rider-leg read.
function mockGrappledStanding(standing) {
    getRuntimeValue.mockImplementation((key, prop) => {
        if (key === 'ElderPaladin' && prop === 'activeConditions') return standing ? ['grappled'] : [];
        return null;
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks does NOT strip mockReturnValue — pin the default false
    // so test 2's immunity stub cannot leak into later tests.
    playerIsImmuneToCondition.mockReturnValue(false);
    getRuntimeValue.mockReturnValue(null);
    applyDamageToTarget.mockReturnValue({ finalDamage: 25, newHp: 175, damageReduced: false });
    loadCombatSummary.mockResolvedValue({
        creatures: [
            { name: 'ElderPaladin', type: 'player', ac: 19, currentHp: 200, maxHp: 224 },
            { name: 'Apep 1', type: 'npc', size: 'Gargantuan', ac: 23, currentHp: 624, maxHp: 624 },
        ],
    });
});

describe('MA-1842 ongoing grapple-damage producer', () => {
    // The condition-leg reason/meta bytes are owned by hitClause.test.js —
    // this lane pins ONLY the rider: te payload, exactly ONE clock, grant log.
    it('when Grappled stands: registers constrict_grapple te + exactly ONE rounds:100 clock, logs the grant', async () => {
        mockGrappledStanding(true);
        const fn = createLogDamageAndShow(deps);
        await fn(constrictRoll(hitContext()));

        expect(registerTargetEffect).toHaveBeenCalledWith('test-campaign', 'ElderPaladin', 'constrict_grapple', 'Apep 1', {
            duration: 'until_released',
            die: '4d8',
            damageType: 'Bludgeoning',
            escapeDc: 26,
            actionName: 'Constrict',
        });
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            attackerName: 'Apep 1',
            targetName: 'ElderPaladin',
            campaignName: 'test-campaign',
            rounds: 100,
            // Lane G3 owner ruling D5 (2026-11-29): the backstop clock arms
            // with the class DERIVED via sweepClassForRounds(100) ⇒ 'combat'
            // (derivation round-trip + drain seams pinned in
            // parkedSitesG3DrainMatrix.test.js). The release lanes in
            // constrictGrappleService.js (Grappled-gate / grappler-dead)
            // stay the PRIMARY enders; the marker only prunes the te
            // across combats.
            until: 'combat',
            effects: [{ type: 'remove_target_effect', effectKey: 'constrict_grapple', source: 'Apep 1', target: 'ElderPaladin' }],
        }));
        // "ONE backstop clock" is the contract: a duplicate second grant
        // (per-condition or per-leg misfire) would stack prunes — pin count.
        expect(registerTargetEffect).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
            type: 'automation',
            automationType: 'constrict_grapple_granted',
            characterName: 'ElderPaladin',
            sourceName: 'Apep 1',
        }));
    });

    // Production-faithful refusal (fix#363 order: rider reads AFTER the
    // condition leg): meta/dc stamping only ever exists ALONGSIDE a landing
    // grappled write, so the real refusal route is the immunity split —
    // applyHitClauseConditions early-returns with ZERO writes, then the
    // rider reads no Grappled and refuses. (The old mock stamped meta while
    // refusing — a byte-combination production cannot reach.)
    it('when the grapple never lands (Grappled-immune victim): zero condition/meta writes, zero te / zero clock, refusal logged, never a grant', async () => {
        playerIsImmuneToCondition.mockReturnValue(true);
        mockGrappledStanding(false);
        const fn = createLogDamageAndShow(deps);
        await fn(constrictRoll(hitContext()));

        const victimStateWrites = setRuntimeValue.mock.calls.filter(
            c => c[0] === 'ElderPaladin' && (c[1] === 'activeConditions' || c[1] === 'activeConditionMeta')
        );
        expect(victimStateWrites).toEqual([]);
        expect(registerTargetEffect).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
            type: 'automation',
            automationType: 'constrict_grapple_refused',
            characterName: 'ElderPaladin',
            sourceName: 'Apep 1',
        }));
        expect(deps.logEntry).not.toHaveBeenCalledWith(expect.objectContaining({ automationType: 'constrict_grapple_granted' }));
    });

    it('sibling grapple row without the structured key (disk Vine Blight): condition leg still lands, rider lane stays silent', async () => {
        mockGrappledStanding(true);
        // Disk BY-name row: grappled + escapeDc 12 but NO grapple_ongoing_damage
        // (its prose "takes 4 (1d8) Bludgeoning damage at the start of each of
        // its turns" never arms — the structured key is the ONLY trigger).
        const clause = buildHitConditionClause(VINE_BLIGHT_CONSTRICT_ACTION);
        const fn = createLogDamageAndShow(deps);
        await fn(constrictRoll({ targetName: 'ElderPaladin', damageType: 'Bludgeoning', attackerName: 'Apep 1', hitClause: clause }));

        // The row is otherwise UNCHANGED: the grappled condition leg still
        // writes — only the ongoing-damage rider is inert (without this pin
        // the test would also pass if the whole clause pipeline broke for
        // sibling rows).
        expect(setRuntimeValue).toHaveBeenCalledWith('ElderPaladin', 'activeConditions', ['grappled'], 'test-campaign');
        expect(registerTargetEffect).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
        expect(deps.logEntry).not.toHaveBeenCalledWith(expect.objectContaining({ automationType: 'constrict_grapple_granted' }));
        expect(deps.logEntry).not.toHaveBeenCalledWith(expect.objectContaining({ automationType: 'constrict_grapple_refused' }));
    });

    // fixpass#320: rider-only clause — a row authoring grapple_ongoing_damage
    // WITHOUT hit_conditions/targetEffect. No disk row carries this shape
    // (Apep/Ladon Constrict pair the key with hit_conditions:["grappled"]),
    // and authoring one is an owner data ruling — so the fixture is SYNTHETIC
    // (the data model permits the shape: buildHitConditionClause's null-guard
    // arms on grappleOngoingDamage alone, MonsterCardHelpers.js:988). The
    // rider's OWN guard (Grappled-standing) is the only gate; the composite
    // clause-shape early-return removed from maybeApplyHitClause used to skip
    // this shape silently. Zero production behavior change today (unreachable
    // from disk) — this pin locks the FIXED dispatch for any future authored
    // row.
    const RIDER_ONLY_ROW = {
        name: 'Constrict',
        escape_dc: 26,
        grapple_ongoing_damage: { dice: '4d8', damage_type: 'Bludgeoning' },
    };

    it('rider-only clause (no hit_conditions/targetEffect): the rider still dispatches — exact te + ONE clock + grant log', async () => {
        mockGrappledStanding(true);
        const clause = buildHitConditionClause(RIDER_ONLY_ROW);
        // parser arms the lane on the structured key alone — the exact shape
        // the old clause-shape gate skipped (conditions:[] + targetEffect null)
        expect(clause.conditions).toEqual([]);
        expect(clause.targetEffect).toBeNull();
        const fn = createLogDamageAndShow(deps);
        await fn(constrictRoll({ targetName: 'ElderPaladin', damageType: 'Bludgeoning', attackerName: 'Apep 1', hitClause: clause }));

        expect(registerTargetEffect).toHaveBeenCalledWith('test-campaign', 'ElderPaladin', 'constrict_grapple', 'Apep 1', {
            duration: 'until_released',
            die: '4d8',
            damageType: 'Bludgeoning',
            escapeDc: 26,
            actionName: 'Constrict',
        });
        expect(registerTargetEffect).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({
            attackerName: 'Apep 1',
            targetName: 'ElderPaladin',
            campaignName: 'test-campaign',
            rounds: 100,
            until: 'combat',
            effects: [{ type: 'remove_target_effect', effectKey: 'constrict_grapple', source: 'Apep 1', target: 'ElderPaladin' }],
        }));
        expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
            type: 'automation',
            automationType: 'constrict_grapple_granted',
            characterName: 'ElderPaladin',
            sourceName: 'Apep 1',
        }));
    });
});
