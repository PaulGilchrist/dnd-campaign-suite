// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 17:03:21
// Lane: 2014 Potent Cantrip — the SAVE-ONLY half of the 2014 Evoker lv6 disk
// row (fixpass#1117 / S48; Class B data correction; SUPERSEDES #1035's
// STOP+REPORT — the over-grant risk is gated by #1114's edition gate, which
// landed first).
//
// Ticket contract: the 2014 PHB Evoker lv6 feature "Potent Cantrip" ("When a
// creature succeeds on a saving throw against your cantrip, the creature takes
// half the cantrip's damage (if any) but suffers no additional effect from the
// cantrip" — 2014 PHB; public/data/classes.json Wizard > Evocation >
// class_levels[6]) is now authored with the SAME presence-only envelope the
// 2024 Evoker lv3 row carries (2024/classes.json majors — read-only reference;
// parity pinned below). The 2024 PHB ADDS the miss trigger ("miss with attack
// roll OR target succeeds on saving throw"); the miss seams decline non-'2024'
// holders (fixpass#1114: attackPostProcessing.js processPotentCantrip edition
// gate + handleAutoMiss.js), while the SAVE lane is edition-blind because BOTH
// editions grant the save half — so this disk row delivers the book-true 2014
// save half and NOTHING more.
//
// Real-lane proof — mirrors the zero-mock DoL pattern
// (automationPassives.discipleOfLife2014.test.js) on the collection legs:
//   classRules.getClass + getFeatures (character/classRules.js — the 2014
//   subclass-feature collection leg; WizardStepSubclass.jsx persists disk
//   subclass names verbatim — option value={sub.name} — so 'Evocation' is the
//   stored shape getClass resolves) → collectAutomationFromFeatures
//   (automationCollector.js; the passiveHandlers 'potent_cantrip' builder
//   (automationInfoBuilder/passive.js) drops everything but casting_time and
//   automationRouter routes it to passives — presence-only, the collected
//   shape is pinned below) → the REAL hasPotentCantrip
//   (loggedDiceRollUtils.js:43-47 — deliberately NOT mocked: the gate the
//   lanes read) → the REAL save lane (createNpcSaveDamageHandler →
//   applyPotentCantripHalfDamage) and the REAL miss lane (processPotentCantrip).
//   The 2024 leg runs the same chain through classRules2024 (majors), proving
//   the 2024 lane is unaffected by the 2014 disk edit.
// Only combat infrastructure is mocked (dice, HP writes, log, runtime store,
// aura/circle-of-power peers) — the exact mock set of the sibling pins
// handleNpcSaveDamage.player-targets/metamagic + attackPostProcessing-cla120.
// utils.js stays real (pure object, zero imports) — classRules2024.getClass
// reads utils.getAbilityLongName during the 2024 merge.
// Cited, never re-driven here: the miss-lane formula folding/school gates
// (attackPostProcessing-cla120-potent-cantrip.test.js), the hook-seam miss
// half (useLoggedDiceRollAttack.potent-cantrip.test.js), the edition-gate legs
// (useLoggedDiceRollDamage.last-attack.test.js), the save-lane halving with
// fixture stats (handleNpcSaveDamage.metamagic/player-targets), the
// saveModifiers consumer (conditionEffectsCompute.test.js), and the builder
// shape (automationInfoBuilder/passive.test.js).
// Pure: no timers, no store writes, no network, no wall-clock.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/rules/features/viciousMockeryService.js', () => ({
    triggerViciousMockeryForGeneric: vi.fn(() => Promise.resolve()),
}));
// importOriginal idiom (useLoggedDiceRollAttack.potent-cantrip.test.js:23-26):
// the dice rollers are pinnable mocks, but canRollExpression (a pure formula
// parser) must stay real — the collector leg evaluates the Wizard's
// resource_restoration expressions through it (automationExpressions.js:441).
// evaluateAutoExpression NEVER rolls (rollable formula → returns the raw
// expression, :476), so the mocked rollers are untouched during collection.
vi.mock('../../../services/dice/diceRoller.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        rollExpression: vi.fn(),
        rollExpressionDoubled: vi.fn(),
    };
});
// Full export set: the handler, attackPostProcessing (setRuntimeBatch),
// damageHandlerUtils AND the real loggedDiceRollUtils → savePromptService
// (clearRuntimeState/getAllStoreKeys/getStore/hasRuntimeValue/notify) all read
// this module.
vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
    setRuntimeBatch: vi.fn(),
    deleteRuntimeKey: vi.fn(() => Promise.resolve()),
    clearRuntimeState: vi.fn(),
    getAllStoreKeys: vi.fn(() => []),
    getStore: vi.fn(() => ({})),
    hasRuntimeValue: vi.fn(() => false),
    notify: vi.fn(),
}));
// automationService is consumed by the handler, by damageHandlerUtils (GWF
// helpers) and by the REAL loggedDiceRollUtils (applyMinDamageAdjustment →
// hasMinDamage).
vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(() => false),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(() => false),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
    evaluateAutoExpression: vi.fn(() => 0),
    hasMinDamage: vi.fn(() => false),
}));
// loggedDiceRollUtils.js is deliberately NOT mocked — hasPotentCantrip must
// be the real gate over the disk-collected passives (the lane's contract).
vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));
vi.mock('../../../services/combat/auras/coronaAuraUtils.js', () => ({
    getCoronaSaveDisadvantage: vi.fn(() => ({ disadvantage: false })),
}));
vi.mock('../../../services/combat/auras/elderChampionAuraUtils.js', () => ({
    getElderChampionSaveDisadvantage: vi.fn(async () => ({ disadvantage: false })),
}));
vi.mock('../../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: vi.fn(() => false),
}));
vi.mock('./handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));
vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success) => (success ? 0 : total)),
    computeDamageAfterEvasion: vi.fn((total, success, dcSuccess, evasion) => {
        if (evasion && dcSuccess === 'half') return success ? 0 : Math.floor(total / 2);
        return success ? 0 : total;
    }),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    normalizeSaveType: vi.fn((t) => t),
}));
// attackPostProcessing legs (cla120 mock shape — the miss lane needs these;
// the 2024 control pins the formula UNFOLDED: no Empowered Evocation at lv3).
vi.mock('../../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(() => Promise.resolve({ creatures: [] })),
    getCurrentCombatRound: vi.fn(() => 1),
}));
vi.mock('../../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(() => 0),
}));

import classes5e from '../../../../public/data/classes.json';
import classes2024 from '../../../../public/data/2024/classes.json';
import classRules from '../../../services/character/classRules.js';
import classRules2024 from '../../../services/character/classRules2024.js';
import { collectAutomationFromFeatures } from '../../../services/combat/automation/automationCollector.js';
import { hasPotentCantrip } from '../loggedDiceRollUtils.js';
import { processPotentCantrip } from '../attackPostProcessing.js';
import { rollExpression } from '../../../services/dice/diceRoller.js';
import { rollSaveForCreature, applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { createNpcSaveDamageHandler } from './handleNpcSaveDamage.js';

// The envelope the 2024 Evoker row carries (2024/classes.json majors,
// 'Evoker' > 'Potent Cantrip') — the 2014 row mirrors it exactly.
const ENVELOPE_VERBATIM = {
    type: 'potent_cantrip',
    casting_time: 'passive',
};

const findPotentCantrip2014 = () => classes5e
    .find(c => c.name === 'Wizard')
    ?.subclasses?.find(s => s.name === 'Evocation')
    ?.class_levels?.flatMap(cl => cl.features ?? [])
    .find(f => f.name === 'Potent Cantrip');

const findPotentCantrip2024 = () => classes2024
    .find(c => c.name === 'Wizard')
    ?.majors?.find(m => m.name === 'Evoker')
    ?.features?.find(f => f.name === 'Potent Cantrip');

// The REAL collection lane, both editions: disk class + persisted subclass/
// major name through the production getClass, features through the production
// getFeatures, automation through the production collector (the DoL test's
// rules.js allFeatures flatten + collect idiom).
const collectFlattened = (playerStats, rulesApi) => {
    const features = rulesApi.getFeatures(playerStats);
    const allFeatures = [
        ...features.actions,
        ...features.bonusActions,
        ...features.reactions,
        ...features.specialActions,
        ...features.characterAdvancement,
    ];
    playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats);
    return playerStats;
};

const collectedEvoker2014 = (level) => collectFlattened({
    name: 'Test2014Evoker',
    rules: '5e',
    level,
    class: classRules.getClass(classes5e, { class: { name: 'Wizard', subclass: { name: 'Evocation' } } }),
}, classRules);

const collectedEvoker2024 = (level) => collectFlattened({
    name: 'Test2024Evoker',
    rules: '2024',
    level,
    class: classRules2024.getClass(classes2024, { class: { name: 'Wizard', subclass: { name: 'Evoker' } } }),
}, classRules2024);

describe('2014 Potent Cantrip — disk row', () => {
    it('carries the potent_cantrip envelope verbatim, mirroring the 2024 Evoker row', () => {
        const pc2014 = findPotentCantrip2014();
        expect(pc2014, 'public/data/classes.json Wizard/Evocation/Potent Cantrip row exists').toBeDefined();
        expect(pc2014.automation).toEqual(ENVELOPE_VERBATIM);
        // Markers-only discipline: the row's identity fields are untouched.
        expect(pc2014.level).toBe(6);
        expect(pc2014.prerequisites).toEqual([]);
        // Cross-disk parity: the 2014 mirror matches the 2024 author byte-for-
        // byte (key order excluded) — drift on either side fails here.
        expect(findPotentCantrip2024()?.automation).toEqual(pc2014.automation);
    });
});

describe('2014 Potent Cantrip — 5e collection lane', () => {
    it('a level-6 Evoker collects the presence-only passive through the real collector', () => {
        const playerStats = collectedEvoker2014(6);
        const pcPassives = playerStats.automation.passives.filter(p => p.name === 'Potent Cantrip');
        expect(pcPassives).toHaveLength(1);
        // The builder drops everything but casting_time (passive.js:150-159) —
        // the collector carries the row through with exactly this shape.
        expect(pcPassives[0]).toEqual({
            type: 'potent_cantrip',
            name: 'Potent Cantrip',
            effect: 'potent_cantrip',
            casting_time: 'passive',
            hasAutomation: true,
        });
        // The REAL gate the save/miss lanes read.
        expect(hasPotentCantrip(playerStats)).toBe(true);
    });

    it('a level-5 Evoker has NOT collected it (the subclass level gate)', () => {
        expect(hasPotentCantrip(collectedEvoker2014(5))).toBe(false);
    });
});

describe('2024 Potent Cantrip — collection lane unaffected', () => {
    it('a level-3 2024 Evoker still collects the passive through the 2024 lane', () => {
        const playerStats = collectedEvoker2024(3);
        const pcPassives = playerStats.automation.passives.filter(p => p.name === 'Potent Cantrip');
        expect(pcPassives).toHaveLength(1);
        expect(pcPassives[0].type).toBe('potent_cantrip');
        expect(hasPotentCantrip(playerStats)).toBe(true);
    });
});

describe('Potent Cantrip — save lane (edition-blind, the book-true half)', () => {
    const deps = {
        characterName: 'TestEvoker',
        campaignName: 'test-campaign',
        characters: [
            { name: 'TestEvoker' },
            { name: 'Goblin', computedStats: { evasionEffects: [] } },
        ],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };

    const runSave = (playerStats, success) => {
        rollSaveForCreature.mockReturnValue({
            roll: success ? 18 : 12,
            total: success ? 20 : 14,
            bonus: 2,
            success,
            rawRolls: [success ? 18 : 12],
        });
        applyDamageToTarget.mockResolvedValue({ finalDamage: success ? 5 : 10, newHp: success ? 8 : 3, damageReduced: false });
        return createNpcSaveDamageHandler(deps)({
            name: 'Fire Bolt',
            formula: '1d10',
            total: 10,
            rolls: [6, 4],
            modifier: 0,
            context: {
                targetName: 'Goblin',
                saveDc: 12,
                saveType: 'dex',
                dcSuccess: 'none',
                damageType: 'fire',
                // The cast lane stamps cantrips (noSavePath.js:69) — Fire Bolt
                // IS a cantrip (the scope gate is #1033/#1114's, not re-driven).
                isCantrip: true,
                playerStats,
            },
            adjustedTotal: 10,
            combatSummary: { creatures: [{ name: 'Goblin', type: 'npc', currentHp: 13, maxHp: 13 }] },
        });
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    // The halving MATH is owned by the fixture-stat siblings
    // (handleNpcSaveDamage.metamagic/player-targets); what is unique here is
    // that the REAL disk-collected playerStats drives the REAL handler — one
    // table pins the 2014 half, the failed-save full-damage boundary, and the
    // 2024 control (the save face is edition-blind: both editions grant it).
    it.each([
        ['2014 Evoker lv6, successful save', () => collectedEvoker2014(6), true, 5],
        ['2014 Evoker lv6, failed save (the half is save-success only)', () => collectedEvoker2014(6), false, 10],
        ['2024 Evoker lv3, successful save (the lane is edition-blind)', () => collectedEvoker2024(3), true, 5],
    ])('save lane over the real collection: %s takes %i damage', async (_label, collect, success, expected) => {
        await runSave(collect(), success);
        // applyPotentCantripHalfDamage: floor(adjustedTotal / 2) = floor(10/2).
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(expected);
    });
});

describe('Potent Cantrip — miss lane (the #1114 edition gate over the real collection)', () => {
    const runMiss = (playerStats) => {
        const logEntry = vi.fn();
        const setPopupHtml = vi.fn();
        return processPotentCantrip({
            hit: false,
            isAutoMiss: false,
            targetName: 'Goblin',
            characterName: playerStats.name,
            campaignName: 'test-campaign',
            characters: [],
            logEntry,
            setPopupHtml,
            context: {
                name: 'Fire Bolt',
                playerStats,
                autoDamageFormula: '1d10',
                autoDamageRollResult: { total: 8, rolls: [4, 4], modifier: 0 },
                autoDamageSchool: 'Evocation',
                damageType: 'Fire',
                saveDc: null,
                isCantrip: true,
            },
        }).then(() => ({ logEntry, setPopupHtml }));
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('the 2014 holder (passive COLLECTED, rules 5e) stays SILENT on a miss — the over-grant guard', async () => {
        const playerStats = collectedEvoker2014(6);
        // The disk row now arms hasPotentCantrip for 2014 — the edition gate
        // (attackPostProcessing.js:457) must still decline the 2024 miss half.
        expect(hasPotentCantrip(playerStats)).toBe(true);
        const { logEntry, setPopupHtml } = await runMiss(playerStats);
        expect(logEntry).not.toHaveBeenCalled();
        expect(setPopupHtml).not.toHaveBeenCalled();
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(rollExpression).not.toHaveBeenCalled();
    });

    it('the 2024 holder still delivers the miss half from the real collection', async () => {
        const playerStats = collectedEvoker2024(3);
        const { logEntry } = await runMiss(playerStats);
        // Stored total 8 → half = floor(8/2), formula folded by nothing (no EE at lv3).
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(4);
        expect(logEntry).toHaveBeenCalledWith(expect.objectContaining({
            rollType: 'cantrip-miss-half-damage',
            total: 4,
            isPotentCantrip: true,
        }));
    });
});