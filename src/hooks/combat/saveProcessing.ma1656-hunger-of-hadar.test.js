// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-1656: Vampire Umbral Lord "Hunger of Hadar" SAVE-seam consumer lock.
// Disk row (monsters.json actions[3]): DEX save DC 18, dc_success:"none",
// 4d6 Acid pool, save_effect arms Blinded (GM-enforced while inside the
// sphere). FAIL pays the FULL 4d6 Acid AND grants Blinded; SUCCESS honors
// dc_success:"none" — the inline seam still emits the honest zero-damage
// save-damage entry with NO hp_change and NO condition. Generic
// damageless/condition legs live in saveProcessing.failed-save-conditions.test.js;
// row data + chip/context build live in
// MonsterCardModal.ma1656-hunger-of-hadar.test.js. Harness twin:
// saveProcessing.ma1639-vampire-bite-recover.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import monsters from '../../../public/data/monsters.json';
import { extractConditionsFromSaveEffect } from '../../components/encounter/MonsterCardHelpers.js';

const campaignName = 'test-campaign';
const VAMPIRE = 'Vampire Umbral Lord 1';
const TARGET = 'Bandit 1';

const runtimeStore = {};
const addEntryLogs = [];
const gmLog = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

let guidSeq = 0;
vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => `id-${++guidSeq}` },
}));

// Hunger pool: '4d6' → 11 (2+3+4+2).
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn((formula) => formula === '4d6' ? { total: 11, rolls: [2, 3, 4, 2], modifier: 0 } : null),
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

// applyDamage.js manual mock — computeDamageAfterEvasion byte-mirrors the real
// semantics ('none' zeroes the success face, fail pays full; the pure function
// is pinned in applyDamage.helpers.test.js). computeDamageAfterSave is only
// exported to satisfy MonsterCardHelpers.js's import graph — saveProcessing
// never calls it. applyDamageToTarget mutates cs HP so the hp_change
// assertions observe the real write lane's effect.
const applyDamageToTarget = vi.fn(async (_cs, target, dmg) => {
    const cr = _cs.creatures.find(c => c.name === target);
    if (cr) cr.currentHp = Math.max(0, Number(cr.currentHp) - dmg);
    return { finalDamage: dmg, newHp: cr ? cr.currentHp : 0 };
});
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toUpperCase(),
    computeDamageAfterSave: (raw, success, dcSuccess) => (!success ? raw : dcSuccess === 'half' ? Math.floor(raw / 2) : dcSuccess === 'full' ? raw : 0),
    computeDamageAfterEvasion: (total, saveSuccess, dcSuccess, evasionActive) => {
        if (evasionActive && dcSuccess === 'half') return saveSuccess ? 0 : Math.floor(total / 2);
        if (!saveSuccess) return total;
        if (dcSuccess === 'half') return Math.floor(total / 2);
        if (dcSuccess === 'full') return total;
        return 0;
    },
    applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: () => false,
    playerIsImmuneToCondition: () => false,
}));

import { processSaveRoll } from './saveProcessing.js';

// Block-save context sourced BY NAME from the disk row (monsters.json is the
// authority; the fix#279(b) hand-mirror→disk conversion found zero drift).
// Keyed exactly as production buildAbilitySaveRollContext (MonsterCardModal.jsx)
// stamps it: saveDc, saveType (full word), dcSuccess, autoDamageFormula /
// autoDamageDamageType, and saveConditions via extractConditionsFromSaveEffect —
// the fail-face grant consumed by applySaveDamage → applyFailedSaveConditions
// (['blinded'] proven live below). Target/attacker instance names are runtime
// scenario fixtures.
const HADAR = monsters.find((m) => m.name === 'Vampire Umbral Lord').actions.find((a) => a.name === 'Hunger of Hadar');
const hungerContext = () => ({
    saveDc: HADAR.save_dc,
    saveType: HADAR.save_type,
    attackerName: VAMPIRE,
    actionName: HADAR.name,
    dcSuccess: HADAR.dc_success,
    autoDamageFormula: HADAR.damage_dice_primary,
    autoDamageDamageType: HADAR.damage_type_primary,
    saveConditions: extractConditionsFromSaveEffect(HADAR.save_effect),
    _characters: [{ name: TARGET, computedStats: { armorClass: 12 } }],
    _target: { name: TARGET, type: 'npc' },
});

async function resolveSave({ d20, bonus }) {
    return await processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'npc' },
        characterName: VAMPIRE,
        campaignName,
        context: { ...hungerContext(), effectiveD20: d20, effectiveBonus: bonus },
        bonus,
        r1: d20,
        r2: d20,
        logEntry: (entry) => gmLog.push(entry),
        setPopupHtml: vi.fn(),
    });
}

const csTarget = () => cs.creatures.find(c => c.name === TARGET);
const saveDamageLogs = () => gmLog.filter(e => e.type === 'roll' && e.rollType === 'save-damage');

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    addEntryLogs.length = 0;
    gmLog.length = 0;
    cs.creatures = [
        { name: TARGET, type: 'npc', currentHp: 999, maxHp: 999 },
        { name: VAMPIRE, type: 'npc', currentHp: 187, maxHp: 187 },
    ];
});

describe('MA-1656 FAIL face: full 4d6 Acid + Blinded on failed DEX save', () => {
    it('nat 5 bonus −19 vs DC 18: victim save-failure log, save-damage 11 Acid, hp 999→988, Blinded granted + logged', async () => {
        const out = await resolveSave({ d20: 5, bonus: -19 });
        expect(out.saveSuccess).toBe(false);

        const victim = gmLog.filter(e => e.type === 'roll' && e.rollType === 'save' && e.characterName === TARGET);
        expect(victim).toHaveLength(1);
        expect(victim[0]).toMatchObject({ saveDc: 18, saveType: 'Dexterity', saveResult: 'failure' });

        const dmg = saveDamageLogs();
        expect(dmg).toHaveLength(1);
        expect(dmg[0]).toMatchObject({ formula: '4d6', damageType: 'Acid', total: 11, finalDamage: 11, targetName: TARGET, saveResult: 'failure' });
        expect(csTarget().currentHp).toBe(988);

        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(['blinded']);
        expect(runtimeStore[`${TARGET}.activeConditionMeta`].blinded.source).toBe(VAMPIRE);
        const condLogs = addEntryLogs.filter(e => e.type === 'condition');
        expect(condLogs).toHaveLength(1);
        expect(condLogs[0]).toMatchObject({ type: 'condition', action: 'applied', characterName: TARGET, condition: 'Blinded', sourceName: VAMPIRE });
    });
});

describe('MA-1656 SUCCESS face: dc_success "none" pays ZERO (spell authority)', () => {
    it('nat 20 bonus +5 ≥ DC 18: zero-damage save-damage entry, hp unchanged, NO condition', async () => {
        const out = await resolveSave({ d20: 20, bonus: 5 });
        expect(out.saveSuccess).toBe(true);

        const victim = gmLog.filter(e => e.type === 'roll' && e.rollType === 'save' && e.characterName === TARGET);
        expect(victim).toHaveLength(1);
        expect(victim[0]).toMatchObject({ saveDc: 18, saveType: 'Dexterity', saveResult: 'success' });

        const dmg = saveDamageLogs();
        expect(dmg).toHaveLength(1);
        expect(dmg[0]).toMatchObject({ formula: '4d6', damageType: 'Acid', total: 0, finalDamage: 0, saveResult: 'success' });
        expect(csTarget().currentHp).toBe(999);

        expect(runtimeStore[`${TARGET}.activeConditions`]).toBeUndefined();
        expect(addEntryLogs.filter(e => e.type === 'condition')).toHaveLength(0);
    });
});
