// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1732 grant leg: the Wyvern "Sting" poisoned rider through the REAL disk
// row. One-field DATA fix hit_conditions:["poisoned"] — the Ettercap byte-twin
// shape of the MA-0010 hit_conditions lane — arms buildHitConditionClause(STING)
// → handlePlainDamage.maybeApplyHitClause → applyHitClauseConditions, which
// grants Poisoned on the victim's activeConditions + meta.source + one
// condition-applied log on every resolved hit. This file is the ONLY end-to-end
// tie of the wyvern row through the clause seam: hitClause.test.js's
// HIT_CLAUSE_ROWS catalogue deliberately excludes wyvern (its row bytes +
// "+7" chip identity are pinned by
// MonsterAction.ma1732-wyvern-sting-hit-conditions.test.jsx), and lane
// execution is shape-identical across rows (otyugh/Bite is the DC-less
// poisoned twin in hitClause.test.js's describe.each).
// OWNED ELSEWHERE — never re-add here:
//  - lane execution per clause shape, provenance meta, reason bytes →
//    hitClause.test.js describe.each (DC-less poisoned row: otyugh/Bite)
//  - clause-absent zero-write + unresolved-hit zero-write → hitClause.test.js
//    "hit-clause miss flows (generic)" — the stronger version of the control
//    this file used to hold (trimmed 2026-12-24: same early-return path, its
//    registerTargetEffect/addExpiration negatives dominate, and a
//    pre-existing-state mock setup adds no assertion power — any clause-key
//    write fails both versions)
//  - already-active dedupe → hitClause.test.js "does not duplicate conditions
//    already active on the target"
//  - Large-or-smaller size ladder (Huge refusal, 'Medium or Small' pass) →
//    hitClause.test.js "hit-clause size gate"
//  - Sting row bytes + clause fingerprint + sibling non-leak →
//    MonsterAction.ma1732-wyvern-sting-hit-conditions.test.jsx
// No escape DC, no expiry clock on the pure hit_conditions lane (MA-1541/
// MA-1723 precedent) — the prose "until the start of the wyvern's next turn"
// anchor is the recorded advisory residual of this lane; the
// addExpiration/registerTargetEffect not-called assertions pin the no-clock
// leg.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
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
    hasIgnoreResistance: vi.fn(() => false),
    playerIsImmuneToCondition: vi.fn(() => false),
    hasGreatWeaponFighting: vi.fn(() => false),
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
    hasPotentCantrip: vi.fn(() => false),
    isMagicMissileImmune: vi.fn(() => false),
    hasSoulstitchProtection: vi.fn(() => false),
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
    getEffectDefinition: vi.fn((key) => ({ effect: key, label: '', group: '' })),
}));

vi.mock('../../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(() => false),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('../../rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(() => false),
}));

vi.mock('../../rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(),
}));

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { addExpiration } from '../../../services/rules/effects/expirationQueue.js';
import { registerTargetEffect } from '../../../services/combat/conditions/targetEffectDefinitions.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';
import { buildHitConditionClause } from '../../../components/encounter/MonsterCardHelpers.js';
import monsters from '../../../../public/data/monsters.json';

const STING = monsters.find((m) => m.index === 'wyvern').actions.find((a) => a.name === 'Sting');

describe('MA-1732 Wyvern Sting poisoned grant leg', () => {
    const deps = {
        characterName: 'Wyvern 1',
        campaignName: 'test-campaign',
        characters: [
            { name: 'Wyvern 1', computedStats: { armorClass: 13 } },
            { name: 'Bandit 1', computedStats: { armorClass: 12 } },
        ],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    };

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
        applyDamageToTarget.mockReturnValue({ finalDamage: 11, newHp: 987, damageReduced: false });
        // Medium-or-Small victim passes the family-wide Large gate (the ladder
        // itself is owned by hitClause.test.js "hit-clause size gate").
        loadCombatSummary.mockResolvedValue({
            creatures: [
                { name: 'Bandit 1', type: 'player', size: 'Medium or Small', ac: 12, currentHp: 11, maxHp: 11 },
                { name: 'Wyvern 1', type: 'npc', size: 'Large', ac: 13, currentHp: 110, maxHp: 110 },
            ],
        });
    });

    it('real wyvern Sting row: resolved hit grants Poisoned — exact write pair, wyvern-source meta with no escape DC, no expiry clock, one condition log byte', async () => {
        const fn = createLogDamageAndShow(deps);
        await fn({
            name: 'Sting',
            formula: '2d6 + 4',
            total: 11,
            rolls: [4, 3],
            modifier: 4,
            context: {
                targetName: 'Bandit 1',
                damageType: 'Piercing',
                attackerName: 'Wyvern 1',
                // The production seam: buildHitConditionClause arms the clause
                // off the REAL disk row (MonsterAction's "+7" chip payload).
                hitClause: buildHitConditionClause(STING),
            },
        });

        const condWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(condWrites).toEqual([['Bandit 1', 'activeConditions', ['poisoned'], 'test-campaign']]);

        // toStrictEqual (not toEqual) pins the dc/ability keys ABSENT — a pure
        // hit_conditions lane never authors an escape DC, and toEqual would
        // ignore an explicit undefined value.
        const metaWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditionMeta');
        expect(metaWrites).toStrictEqual([['Bandit 1', 'activeConditionMeta', { poisoned: { source: 'Wyvern 1' } }, 'test-campaign']]);

        // No-clock leg: the pure hit_conditions lane carries no expiry (the
        // prose turn anchor is advisory — MA-1541/MA-1723 precedent).
        expect(addExpiration).not.toHaveBeenCalled();
        expect(registerTargetEffect).not.toHaveBeenCalled();

        const conditionLogs = deps.logEntry.mock.calls.map(c => c[0]).filter(e => e.type === 'condition');
        expect(conditionLogs).toEqual([expect.objectContaining({
            action: 'applied',
            characterName: 'Bandit 1',
            condition: 'Poisoned',
            reason: 'Sting (escape DC —)',
            note: null,
        })]);
    });
});
