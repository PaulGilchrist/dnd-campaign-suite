// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0875: Gnoll Demoniac "Hunger of Yeenoghu" — INLINE block-save THP-grant
// seam. The context is built by the PRODUCTION transport
// (buildAbilitySaveRollContext, MonsterCardModal.jsx) over the live
// monsters.json row, so the whole chain stays pinned in one lane: row →
// parseTempHpGrantClause → context.tempHpGrant (the builder's forwarding arm —
// no other suite pins the ARMED face; the transport file only pins the null
// face for clauseless rows) → saveProcessing.grantFailedSaveTempHp, which
// arms the tempHpService channel on the ATTACKER (MA-0275 Fortify producer
// twin, self-grant default, "creature of its choice" chooser GM-enforced) +
// one temp_hp log row (#7 family conversion), no expiration clock; successful
// saves and clauseless contexts grant ZERO.
// OWNERSHIP (coverage map): the replace-if-larger POOL semantics of
// tempHpService.setTempHp are owned by tempHpBuffHandler.bolsteringTreats
// .test.js and are NOT re-derived here; the disk row's authored "gains 10
// Temporary Hit Points" value is pinned by MonsterCardHelpers.ma0875-
// thp-clause.test.js (parse truth table + whole-db census); the Cube-picker
// consumer twin (SaveAttackAoeModal's OWN grantFailedSaveTempHp) lives in
// SaveAttackAoeModal.ma0875-thp-grant.test.jsx; builder transport bytes for
// clauseless rows live in MonsterCardModal.secondary-save-transport.test.js.
// This lane proves only the INLINE consumer seam + its forwarding arm: the
// clause value RECEIVED via context.tempHpGrant flows verbatim into the
// channel (fix#274 field-scope).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const addEntryLogs = [];

// importOriginal spreads: MonsterCardModal.jsx (the production context
// builder under test) drags its whole import graph into this lane, so every
// partial mock must keep the real module's other named exports resolvable.
vi.mock('../runtime/useRuntimeState.js', async (importOriginal) => ({
    ...(await importOriginal()),
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

const rollExpression = vi.fn(() => ({ total: 26, rolls: [4, 4, 4, 4, 3, 3, 2, 2], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', async (importOriginal) => ({
    ...(await importOriginal()),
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

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', async (importOriginal) => ({
    ...(await importOriginal()),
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
import { buildAbilitySaveRollContext } from '../../components/encounter/MonsterCardModal.jsx';
import { parseTempHpGrantClause } from '../../components/encounter/MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

const campaignName = 'test-campaign';
const GNOLL = 'Gnoll Demoniac 1';
const TARGET = 'AberrantSorcerer';

// Context built by the LIVE production transport over the LIVE data row, so
// the whole clause chain (row → parse → save context → grant seam) is pinned
// by this lane instead of a hand-reshaped fixture.
const HUNGER_ROW = monstersData.find(m => m.name === 'Gnoll Demoniac').actions.find(a => a.name === 'Hunger of Yeenoghu');
const GRANT_HP = parseTempHpGrantClause(HUNGER_ROW.save_effect)?.tempHp;

function buildHungerContext(overrides = {}) {
    return {
        ...buildAbilitySaveRollContext({
            monsterName: GNOLL,
            target: { name: TARGET, type: 'player' },
            spellName: null,
            action: HUNGER_ROW,
            saveType: HUNGER_ROW.save_type,
            dcSuccess: 'half',
            saveDamageFormula: HUNGER_ROW.damage_dice_primary,
            saveConditions: [],
            usesGate: null,
            prerequisite: null,
            getDamageTypesForAction: (action) => [action?.damage_type_primary || 'Slashing'],
        }),
        ...overrides,
    };
}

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
    it('failed save on the live Hunger row (production-built context): full damage, attacker gains the parsed THP via the tempHpService channel with canonical temp_hp stamps, no expiration clock, target untouched', async () => {
        // Tripwire: a broken parse would otherwise make every store assertion
        // below vacuously compare undefined against undefined. The exact disk
        // value is pinned by the parse lane (header OWNERSHIP).
        expect(GRANT_HP).toBeGreaterThan(0);
        const context = buildHungerContext();
        // Forwarding pin: the production context builder arms the parsed
        // clause on context.tempHpGrant — if this arm regresses, the seam is
        // byte-inert and nothing else in the suite would notice.
        expect(context.tempHpGrant?.tempHp).toBe(GRANT_HP);
        await resolveSave(context, false, 5);
        // Failure pays FULL (dcSuccess 'half' halves the success face only) —
        // non-vacuity: the save flow genuinely ran to the damage step.
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(26);
        expect(runtimeStore[`${GNOLL}.tempHp`]).toBe(GRANT_HP);
        expect(runtimeStore[`${TARGET}.tempHp`]).toBeUndefined();
        // No addExpiration clock rides the grant — THP is consumed by damage (Fortify twin).
        expect(addExpiration).not.toHaveBeenCalled();
        // #7 family conversion: canonical temp_hp stamps — targetName (the
        // grant receiver) + sourceName (the granting action) + amount.
        expect(grantLog()).toMatchObject({ type: 'temp_hp', targetName: GNOLL, sourceName: 'Hunger of Yeenoghu', amount: GRANT_HP });
        expect(grantLog().description).toMatch(new RegExp(`gains ${GRANT_HP} temporary hit points \\(now ${GRANT_HP} THP, replace-if-larger\\)`));
    });

    it('channel fidelity: a distinctive clause value (7 ≠ the live row\'s 10) flows verbatim into the channel and log — the seam reads context.tempHpGrant, not a constant', async () => {
        // Fresh empty store, zero standing-pool math (replace-if-larger pool
        // semantics owned by bolsteringTreats; not re-derived here).
        await resolveSave(buildHungerContext({ tempHpGrant: { tempHp: 7 } }), false, 5);
        expect(runtimeStore[`${GNOLL}.tempHp`]).toBe(7);
        expect(grantLog().description).toMatch(/gains 7 temporary hit points \(now 7 THP, replace-if-larger\)/);
    });

    it.each([
        { name: 'successful save with the clause armed', success: true, roll: 20, expectDamage: 13, armClause: true },
        { name: 'failed save with the clause absent', success: false, roll: 5, expectDamage: 26, armClause: false },
    ])('$name: ZERO THP grant, zero grant log — but the save/damage leg still resolved', async ({ success, roll, expectDamage, armClause }) => {
        const context = buildHungerContext();
        if (!armClause) delete context.tempHpGrant; // clauseless row shape
        await resolveSave(context, success, roll);
        // Non-vacuity: the flow ran to the damage step even without a grant.
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(expectDamage);
        expect(runtimeStore[`${GNOLL}.tempHp`]).toBeUndefined();
        expect(grantLog()).toBeFalsy();
    });
});