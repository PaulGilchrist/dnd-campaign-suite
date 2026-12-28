// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 17:24:34
// fixpass#1098 FACE [b] (charter Class A — no-fallback law): a save-damage
// context WITHOUT an authored autoDamageDamageType is corrupt. The retired
// `|| 'Slashing'` (applySaveDamage) and `|| 'Psychic'`
// (maybeApplyThresholdKillLeg) tails fabricated a type into resistance
// resolution, the save-damage log/popup and the threshold-kill popup. Census
// (2026-12-22, completed by fixpass#1145 which retired Prismatic Spray's
// typeless face): ZERO typeless formula rows remain on disk — the face is
// corrupt-only. The gate lives at applySaveOutcome's damage branch BEFORE
// both legs; these tests pin the refusal face (loud console.error, zero
// fabricated writes), the threshold-kill face with the victim AT the kill
// threshold, and the healthy typed control (the gate never over-refuses).
// Harness twins: saveProcessing.resistance-save.test.js (typed save-damage
// resolution) + saveProcessing.hp-threshold-kill.test.js (healthy threshold kill).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: () => ({ total: 5, rolls: [5], modifier: 0 }),
}));

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => ({ promise: new Promise(() => {}) }),
}));

const addEntryLogs = [];
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { addEntryLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [{ name: 'Bandit 1', type: 'npc', currentHp: 50, maxHp: 50 }], activeCreatureName: 'Bandit 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => (t ? String(t).toUpperCase().slice(0, 3) : ''),
    computeDamageAfterEvasion: (total, saveSuccess) => (saveSuccess ? Math.floor(total / 2) : total),
    applyDamageToTarget: vi.fn(async (_cs, _t, finalDamage) => ({ finalDamage, newHp: 999 - finalDamage, oldHp: 999 })),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: () => false,
    playerIsImmuneToCondition: () => false,
}));

vi.mock('../../services/rules/effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

import { processSaveRoll } from './saveProcessing.js';
import { applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';

const campaignName = 'test-campaign';
const TARGET = 'Bandit 1';

// The corrupt face: a damage formula with NO authored type — corrupt-only
// (census: zero disk rows ship a save-damage formula without its type).
function corruptContext(overrides = {}) {
    return {
        saveDc: 13,
        saveType: 'Dexterity',
        attackerName: 'Archmage 1',
        actionName: 'Prismatic Spray',
        dcSuccess: 'none',
        autoDamageFormula: '10d6',
        saveConditions: [],
        effectiveBonus: 0,
        effectiveD20: 8, // failed save (8 < 13) — the damage legs would fire
        ...overrides,
    };
}

// NPC/monster lane: adjudicated inline via context.effectiveD20 vs saveDc
// (hp-threshold-kill twin shape).
async function runNpcSave(context) {
    let popup = null;
    const logEntry = vi.fn();
    const result = await processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'npc' },
        characterName: TARGET,
        campaignName,
        context,
        bonus: 0,
        r1: context.effectiveD20,
        r2: context.effectiveD20,
        logEntry,
        setPopupHtml: (data) => { popup = data; },
    });
    return { result, popup, logEntry };
}

const saveDamageRows = (entries) => entries.filter(e => e?.rollType === 'save-damage');

beforeEach(() => {
    vi.clearAllMocks();
    addEntryLogs.length = 0;
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
});

describe('fixpass#1098 FACE [b] — typeless damage contexts refuse loudly, zero fabricated writes', () => {
    it('a formula-bearing context with NO autoDamageDamageType refuses: loud console.error, no damage applied, no save-damage log/popup row (never fabricate Slashing)', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockReturnValue();

        const { result, popup, logEntry } = await runNpcSave(corruptContext());

        // The save itself still resolves (the roll happened; only the damage
        // legs refuse).
        expect(result.saveSuccess).toBe(false);
        // Zero fabricated writes: no damage application, no save-damage rows.
        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(saveDamageRows(logEntry.mock.calls.map(c => c[0]))).toHaveLength(0);
        expect(saveDamageRows(addEntryLogs)).toHaveLength(0);
        // No damage popup (the retired tail would have logged "Slashing").
        expect(popup).toBe(null);
        expect(errorSpy).toHaveBeenCalledWith(
            '[saveProcessing] Refusing save damage legs — context carries autoDamageFormula with no autoDamageDamageType (never fabricate):',
            'Prismatic Spray',
        );
        errorSpy.mockRestore();
    });

    it('the threshold-kill leg is gated too: a corrupt typeless context AT the kill threshold neither kills nor fabricates Psychic', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockReturnValue();

        // Bandit 1 sits at exactly 50 HP (mock combat summary): hpThresholdKill: 50
        // puts the victim AT the threshold, so a bypassed gate WOULD fire the kill
        // leg (fabricated type, kill popup, clause log) — the typical lower
        // threshold (25) would never reach the leg and prove nothing.
        const { popup } = await runNpcSave(corruptContext({ hpThresholdKill: 50 }));

        expect(applyDamageToTarget).not.toHaveBeenCalled();
        expect(popup).toBe(null); // the retired `|| 'Psychic'` tail would have opened the kill popup
        expect(addEntryLogs.some(e => e?.automationType === 'hp_threshold_kill')).toBe(false);
        expect(errorSpy).toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    it('healthy typed control: the authored type flows unchanged — damage applied with the authored type, save-damage log carries it (the gate never over-refuses)', async () => {
        const { result, logEntry } = await runNpcSave(corruptContext({ autoDamageDamageType: 'Fire' }));

        expect(result.saveSuccess).toBe(false);
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        const damageTypes = applyDamageToTarget.mock.calls[0][3];
        expect(damageTypes).toEqual(['Fire']);
        const damageLog = saveDamageRows(logEntry.mock.calls.map(c => c[0]))[0];
        expect(damageLog.damageType).toBe('Fire');
    });
});
