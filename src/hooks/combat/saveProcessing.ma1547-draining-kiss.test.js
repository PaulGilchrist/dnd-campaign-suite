// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// MA-1547: Succubus "Draining Kiss" SAVE-SEAM consumer — the §1096 save-path
// twin of MA-1489's attack-lane hp_max_reduce seam. processSaveRoll →
// applySaveDamage → applySaveHpMaxReduceLeg consumes the structured
// save_hp_max_reduce:{equal_to:"damage"} clause (monsters.json Succubus row →
// parseSaveHpMaxReduce {equalTo:'damage'}): on BOTH RAW faces the victim's max
// HP drops by the damage TAKEN — failure pays FULL, a save SUCCESS pays
// dc_success:"half" (floored). cs maxHp/maxHitPoints drop + currentHp clamps
// via the canonical storage.set('combatSummary') channel; the te ledger
// carries {baseMax, reduced, max}; NO addExpiration clock (RAW ends at
// Greater Restoration — W22=A class 5, the ledger rides the manual-cure
// lanes). Owned here: (1) both RAW faces end-to-end (damage passthrough,
// ledger, face + condition logs, no clock); (2) legacy rows (saveHpMaxReduce
// null) byte-inert on this lane; (3) provisional drain-core riders (until a
// dedicated hpMaxReduceService.test.js adopts them): the PC victim stamp
// (greaterRestorationHandler shape — currentHp never RISES, hpMaxReduction
// accumulates) and the overshoot clamp (accumulated drain past base max
// writes 0, ledger keeps the negative total, lethal log fires).
// Delegate coverage (sibling-grep verified, NOT re-pinned here): parser truth
// table + context threading — MonsterCardHelpers.ma1547-draining-kiss.test.js;
// zero face + 'zero' return, standing-ledger accumulation and the lethal
// applyDamageToTarget call shape — hpMaxReduceService.aura-of-life.test.js +
// handlePlainDamage.ma1489-life-drain.test.js; fail-only dispatcher double-pay
// refusal — saveProcessing.ma1877-demogorgon-tentacle.test.js.
// saveProcessing.exhaustion.test.js harness twin.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import monsters from '../../../public/data/monsters.json';
import { parseSaveHpMaxReduce, extractConditionsFromSaveEffect } from '../../components/encounter/MonsterCardHelpers.js';

const runtimeStore = {};
const addEntryLogs = [];
const logEntry = (entry) => addEntryLogs.push(entry);

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

const rollExpression = vi.fn(() => ({ total: 20, rolls: [5, 8, 7], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: (...args) => rollExpression(...args),
    rollD20: vi.fn(() => 10),
    rollExpressionDoubled: vi.fn((f) => ({ total: 0, rolls: [], modifier: 0, formula: f })),
    parseConstant: vi.fn(),
    canRollExpression: vi.fn(() => true),
    formatDamageFormula: vi.fn((f) => f),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => ({ promise: new Promise(() => {}) }),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { addEntryLogs.push(entry); return Promise.resolve(); },
}));

const cs = { creatures: [] };
vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => cs,
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => cs,
}));

// applyDamage.js manual mock — computeDamageAfterSave/Evasion byte-mirror the
// real semantics (half floors, 'none' zeroes, 'full' pays full), applyDamageToTarget
// records without mutating.
const applyDamageToTarget = vi.fn(async (_cs, _target, dmg) => ({ finalDamage: dmg, newHp: Math.max(0, 200 - dmg) }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toUpperCase(),
    computeDamageAfterSave: (raw, success, dcSuccess) => (!success ? raw : dcSuccess === 'half' ? Math.floor(raw / 2) : dcSuccess === 'full' ? raw : 0),
    computeDamageAfterEvasion: (total, saveSuccess, dcSuccess, evasionActive) =>
        (evasionActive && dcSuccess === 'half') ? (saveSuccess ? 0 : Math.floor(total / 2))
            : (!saveSuccess ? total : dcSuccess === 'half' ? Math.floor(total / 2) : dcSuccess === 'full' ? total : 0),
    applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: () => false,
    playerIsImmuneToCondition: () => false,
}));

const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: (...args) => addExpiration(...args),
}));

const registerTargetEffect = vi.fn();
vi.mock('../../services/combat/conditions/targetEffectDefinitions.js', async (importActual) => ({
    ...(await importActual()),
    registerTargetEffect: (...args) => registerTargetEffect(...args),
}));

const storageSet = vi.fn();
vi.mock('../../services/ui/storage.js', () => ({
    default: { set: (...args) => storageSet(...args), get: vi.fn(() => null) },
}));

import { processSaveRoll } from './saveProcessing.js';
import { applyHpMaxReduce } from '../../services/rules/features/hpMaxReduceService.js';

const campaignName = 'test-campaign';
const SUCCUBUS = 'Succubus 1';
const TARGET = 'Bandit';

// Context derives BY-NAME from monsters.json keyed exactly as the production
// transport stamps it (buildAbilitySaveRollContext: saveDc, full-word saveType,
// autoDamage fields, saveConditions via extractConditionsFromSaveEffect → [] —
// this row's save_effect carries no CONDITIONS word). saveHpMaxReduce stays a
// param: armed callers pass parseSaveHpMaxReduce disk truth; the byte-inert
// probe passes synthetic null (legacy-row shape — disk arms the key).
// attackerName/_characters/_target are runtime scenario identities, not disk
// bytes.
const KISS = monsters.find((m) => m.name === 'Succubus').actions.find((a) => a.name === 'Draining Kiss');
const kissContext = (saveHpMaxReduce) => ({
    saveDc: KISS.save_dc,
    saveType: KISS.save_type,
    attackerName: SUCCUBUS,
    actionName: KISS.name,
    dcSuccess: KISS.dc_success,
    autoDamageFormula: KISS.damage_dice_primary,
    autoDamageDamageType: KISS.damage_type_primary,
    saveConditions: extractConditionsFromSaveEffect(KISS.save_effect),
    saveHpMaxReduce,
    _characters: [{ name: TARGET, computedStats: { armorClass: 12 } }],
    _target: { name: TARGET, type: 'npc' },
});

async function resolveSave(context, d20) {
    return await processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'npc' },
        characterName: SUCCUBUS,
        campaignName,
        context: { ...context, effectiveD20: d20, effectiveBonus: 0 },
        bonus: 0,
        r1: d20,
        r2: d20,
        logEntry,
        setPopupHtml: vi.fn(),
    });
}

const csB = () => cs.creatures.find(c => c.name === TARGET);
const logsOfType = (t, at) => addEntryLogs.filter(e => e.type === t && (!at || e.automationType === at));
const saveDamageLog = () => logsOfType('roll').find(e => e.rollType === 'save-damage');
const faceLogs = () => logsOfType('automation', 'hp_max_reduce');

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    addEntryLogs.length = 0;
    cs.creatures = [{ name: TARGET, type: 'npc', currentHp: 200, maxHp: 200, currentHitPoints: 200, maxHitPoints: 200 }];
});

describe('MA-1547 save seam — both RAW faces pay the drain; legacy rows byte-inert', () => {
    // RAW "Failure or Success:" pays BOTH faces. The half-floor itself is the
    // applyDamage module's contract (computeDamageAfterEvasion is mocked
    // byte-mirror here); what THIS lane pins is that the drain consumes the
    // POST-SAVE finalDamage — success drains floor(20/2)=10, never the raw 20.
    // The exact condition-log array also pins saveConditions inertness: this
    // row's save_effect carries no CONDITIONS word, so the ONLY condition log
    // on either face is the drain ledger's 'Max HP Reduced'.
    it.each([
        { face: 'fail', d20: 5, saveSuccess: false, damage: 20, newMax: 180, word: 'failed the save' },
        { face: 'success', d20: 20, saveSuccess: true, damage: 10, newMax: 190, word: 'succeeded the save' },
    ])('$face face (d20 $d20 vs DC 15): pays $damage, max 200 → $newMax, ledger + face/condition logs, no clock', async ({ d20, saveSuccess, damage, newMax, word }) => {
        const out = await resolveSave(kissContext(parseSaveHpMaxReduce(KISS)), d20);
        expect(out.saveSuccess).toBe(saveSuccess);
        expect(saveDamageLog().finalDamage).toBe(damage);

        expect(csB().maxHp).toBe(newMax);
        expect(csB().maxHitPoints).toBe(newMax);
        expect(csB().currentHp).toBe(newMax);
        expect(storageSet).toHaveBeenCalledWith('combatSummary', cs, campaignName);

        expect(registerTargetEffect).toHaveBeenCalledWith(campaignName, TARGET, 'hp_max_reduce', SUCCUBUS, {
            baseMax: 200, reduced: damage, max: newMax, duration: 'until_cured',
        });
        const face = faceLogs();
        expect(face.length).toBe(1);
        expect(face[0].description).toMatch(new RegExp(word, 'i'));
        expect(face[0].description).toMatch(new RegExp(`reduced by ${damage} \\(equal to damage taken\\): 200 → ${newMax}`));
        expect(logsOfType('condition').map(e => e.condition)).toEqual(['Max HP Reduced']);
        expect(addExpiration).not.toHaveBeenCalled();
    });

    it('byte-inert legacy row (saveHpMaxReduce null): damage lands, max untouched, zero hp_max_reduce state/logs', async () => {
        const out = await resolveSave(kissContext(null), 5);
        expect(out.saveSuccess).toBe(false);
        expect(saveDamageLog().finalDamage).toBe(20);
        expect(csB().maxHp).toBe(200);
        expect(storageSet).not.toHaveBeenCalled();
        expect(registerTargetEffect).not.toHaveBeenCalled();
        expect(faceLogs().length).toBe(0);
        expect(logsOfType('condition').some(e => e.condition === 'Max HP Reduced')).toBe(false);
    });
});

describe('MA-1547 drain core via save lane — PC stamp, overshoot clamp', () => {
    it('PC victim stamps hitPoints/currentHitPoints/hpMaxReduction — currentHp never RISES, reduction accumulates (greaterRestorationHandler shape)', async () => {
        runtimeStore['Hero.hitPoints'] = 90;
        runtimeStore['Hero.currentHitPoints'] = 60; // below newMax 80 — a drain must never heal
        runtimeStore['Hero.hpMaxReduction'] = 5;    // standing reduction — must accumulate
        const ledger = await applyHpMaxReduce({ attackName: 'Draining Kiss', target: { name: 'Hero', type: 'player' }, damage: 10, combatSummary: cs, characters: [], campaignName, attackerName: SUCCUBUS, logEntry, saveOutcome: 'success' });
        expect(ledger).toEqual({ baseMax: 90, reduced: 10, max: 80 });
        expect(runtimeStore['Hero.hitPoints']).toBe(80);
        expect(runtimeStore['Hero.currentHitPoints']).toBe(60);
        expect(runtimeStore['Hero.hpMaxReduction']).toBe(15);
    });

    it('accumulated drain overshoots base max: written max clamps to 0, ledger keeps the negative total, lethal log fires', async () => {
        runtimeStore['campaign.targetEffects'] = [{ target: TARGET, effect: 'hp_max_reduce', source: SUCCUBUS, baseMax: 200, reduced: 195, max: 5 }];
        cs.creatures[0].maxHp = 5;
        cs.creatures[0].currentHp = 5;
        const ledger = await applyHpMaxReduce({ attackName: 'Draining Kiss', target: { name: TARGET, type: 'npc' }, damage: 20, combatSummary: cs, characters: [], campaignName, attackerName: SUCCUBUS, logEntry, saveOutcome: 'failure' });
        expect(ledger).toEqual({ baseMax: 200, reduced: 215, max: -15 });
        expect(csB().maxHp).toBe(0);
        expect(logsOfType('automation', 'hp_max_reduce_lethal').length).toBe(1);
    });
});