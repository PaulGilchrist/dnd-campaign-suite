// @maintained-by-ai 2026-11-26
// MA-0875: Gnoll Demoniac "Hunger of Yeenoghu" — INLINE block-save THP-grant
// seam. context.tempHpGrant (parseTempHpGrantClause over the live monsters.json
// row, forwarded by buildAbilitySaveRollContext) arms grantFailedSaveTempHp:
// failed save → tempHpService channel on the ATTACKER (MA-0275 Fortify producer
// twin, self-grant default, "creature of its choice" chooser GM-enforced) +
// one temp_hp log row (#7 family conversion), no expiration clock; successful save grants ZERO;
// clauseless contexts are byte-inert.
// OWNERSHIP (coverage map): the replace-if-larger POOL semantics of
// tempHpService.setTempHp are owned by tempHpBuffHandler.bolsteringTreats
// .test.js ("keeps existing temp HP when it is higher (replace-if-larger)" /
// "overwrites existing temp HP when the new amount is higher") and are NOT
// re-derived here; the disk row's authored "gains 10 Temporary Hit Points"
// value is pinned by MonsterCardHelpers.ma0875-thp-clause.test.js. This lane
// proves only the CONSUMER seam: the clause value RECEIVED via
// context.tempHpGrant flows verbatim into the channel (fix#274 field-scope).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const addEntryLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

const rollExpression = vi.fn(() => ({ total: 26, rolls: [4, 4, 4, 4, 3, 3, 2, 2], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: (...args) => rollExpression(...args),
}));

let pendingSaveResolve = null;
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => {
        const promise = new Promise((resolve) => { pendingSaveResolve = resolve; });
        return { promise };
    },
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { addEntryLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Gnoll Demoniac 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 999 - finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toUpperCase(),
    // MonsterCardHelpers (imported by saveProcessing) needs this export to exist on the mock.
    computeDamageAfterSave: (raw, success, dcSuccess) => (!success ? raw : dcSuccess === 'half' ? Math.floor(raw / 2) : 0),
    computeDamageAfterEvasion: (total, saveSuccess, dcSuccess, evasionActive) =>
        (evasionActive && dcSuccess === 'half') ? (saveSuccess ? 0 : Math.floor(total / 2))
            : (!saveSuccess ? total : dcSuccess === 'half' ? Math.floor(total / 2) : 0),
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

import { processSaveRoll } from './saveProcessing.js';
import { parseTempHpGrantClause } from '../../components/encounter/MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

const campaignName = 'test-campaign';
const GNOLL = 'Gnoll Demoniac 1';
const TARGET = 'AberrantSorcerer';

// Context built from the LIVE data row + the live parser, so the whole
// clause chain (row → parse → save context → grant seam) stays in sync.
const HUNGER_ROW = monstersData.find(m => m.name === 'Gnoll Demoniac').actions.find(a => a.name === 'Hunger of Yeenoghu');
const GRANT_HP = parseTempHpGrantClause(HUNGER_ROW.save_effect)?.tempHp;

const hungerContext = {
    saveDc: HUNGER_ROW.save_dc,
    saveType: HUNGER_ROW.save_type,
    attackerName: GNOLL,
    actionName: 'Hunger of Yeenoghu',
    dcSuccess: 'half',
    autoDamageFormula: HUNGER_ROW.damage_dice_primary,
    autoDamageDamageType: HUNGER_ROW.damage_type_primary,
    saveConditions: [],
    tempHpGrant: { tempHp: GRANT_HP },
};

async function resolveSave(context, success, roll) {
    const promise = processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'player' },
        characterName: TARGET,
        campaignName,
        context,
        logEntry: vi.fn(),
        setPopupHtml: vi.fn(),
    });
    pendingSaveResolve({ success, roll, total: roll, saveBonus: 0, rawRolls: [], mode: 'normal' });
    await promise;
}

// #7 family conversion: the grant row is the dedicated temp_hp class (the
// automationType discriminator is retired with the automation row shape).
const grantLog = () => addEntryLogs.find(e => e.type === 'temp_hp');

function resetState() {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    addEntryLogs.length = 0;
}

beforeEach(resetState);

describe('MA-0875 inline saveProcessing THP grant (Hunger of Yeenoghu clause)', () => {
    it('failed save: full damage + THP grant on the ATTACKER via the tempHpService channel, grant log, no clock; channel carries the RECEIVED clause value verbatim', async () => {
        // Disk value 10 is pinned by the parse lane (header OWNERSHIP); this
        // guard only stops a broken parse from silently passing every assertion.
        expect(GRANT_HP).toBeGreaterThan(0);
        await resolveSave({ ...hungerContext }, false, 5);
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(26);
        expect(runtimeStore[`${GNOLL}.tempHp`]).toBe(GRANT_HP);
        expect(runtimeStore[`${TARGET}.tempHp`]).toBeUndefined();
        // No addExpiration clock rides the grant — THP is consumed by damage (Fortify twin).
        expect(addExpiration).not.toHaveBeenCalled();
        const grant = grantLog();
        expect(grant).toBeTruthy();
        // #7 family conversion: canonical temp_hp stamps — targetName (the
        // grant receiver) + sourceName (the granting action).
        expect(grant).toMatchObject({ type: 'temp_hp', targetName: GNOLL, sourceName: 'Hunger of Yeenoghu' });
        expect(grant.description).toMatch(new RegExp(`gains ${GRANT_HP} temporary hit points \\(now ${GRANT_HP} THP, replace-if-larger\\)`));

        // Channel fidelity: a distinctive value (7 ≠ live row's 10) on a fresh
        // store proves the seam reads context.tempHpGrant, not a constant,
        // from an EMPTY pool — zero standing-pool math (replace-if-larger
        // pool semantics owned by bolsteringTreats; not re-derived here).
        resetState();
        await resolveSave({ ...hungerContext, tempHpGrant: { tempHp: 7 } }, false, 5);
        expect(runtimeStore[`${GNOLL}.tempHp`]).toBe(7);
        expect(grantLog().description).toMatch(/gains 7 temporary hit points \(now 7 THP, replace-if-larger\)/);
    });

    it('successful save: ZERO THP, zero grant log', async () => {
        await resolveSave({ ...hungerContext }, true, 20);
        expect(runtimeStore[`${GNOLL}.tempHp`]).toBeUndefined();
        expect(grantLog()).toBeFalsy();
    });

    it('clauseless context is byte-inert: no THP write, no grant log', async () => {
        const legacy = { ...hungerContext };
        delete legacy.tempHpGrant;
        await resolveSave(legacy, false, 5);
        expect(runtimeStore[`${GNOLL}.tempHp`]).toBeUndefined();
        expect(grantLog()).toBeFalsy();
    });
});
