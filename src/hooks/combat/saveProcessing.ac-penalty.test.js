// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0115: Adult Green Dragon Noxious Miasma failed-save AC-penalty clause
// — "the target takes a −2 penalty to AC until the end of its next turn".
// The single-target save seam (saveProcessing.processSaveRoll) arms
// context.acPenaltyClause; a failed save with a clause grants the registry
// ac_penalty te (value riding the clause, until_end_of_next_turn + rounds:2
// expiry clock) and logs the named clause. No grant without BOTH a failed
// save and a clause; a valueless (corrupt) clause refuses loudly, zero writes.
// Sibling lanes (not duplicated here): parse truth-table →
// MonsterCardHelpers.ac-penalty.test.js; picker arming →
// MonsterCardModal.ac-penalty.test.jsx; AOE-modal grant (separate
// grantAcPenaltyClause impl) → SaveAttackAoeModal.ac-penalty.test.jsx.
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

const rollExpression = vi.fn(() => ({ total: 7, rolls: [2, 5], modifier: 0 }));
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
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Adult Green Dragon 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 224 - finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toUpperCase(),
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
import monstersData from '../../../public/data/monsters.json';

const campaignName = 'test-campaign';
const DRAGON = 'Adult Green Dragon 1';
const TARGET = 'AberrantSorcerer';

const MIASMA = monstersData.find(m => m.index === 'adult-green-dragon').legendary_actions.find(a => a.name === 'Noxious Miasma');

const miasmaContext = {
    saveDc: MIASMA.save_dc,
    saveType: 'Constitution',
    attackerName: DRAGON,
    actionName: 'Noxious Miasma',
    dcSuccess: 'none',
    autoDamageFormula: '2d6',
    autoDamageDamageType: 'Poison',
    saveConditions: [],
    // Literal clause bytes (MA-lane canon: consumers pin literals, never restate
    // the parse). Derived from helper law MonsterCardHelpers.js:228 applied to the
    // disk save_effect data-locked at owner lane MonsterCardHelpers.ac-penalty.test.js:41
    // ("−2 penalty to AC" → value:2). Living truth-table: that owner lane.
    acPenaltyClause: { effect: 'ac_penalty', value: 2 },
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

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    addEntryLogs.length = 0;
});

describe('MA-0115 Noxious Miasma failed-save ac_penalty te', () => {
    // Rows: the disk-fixture value 2 AND a synthetic value 3 — the second row
    // proves the clause value RIDES to the te and the log (not a hardcoded −2).
    it.each([
        ['disk-fixture −2', 2],
        ['clause −3 rides through (not hardcoded)', 3],
    ])('failed save with clause: ac_penalty te value %i sourced from dragon, until_end_of_next_turn, rounds:2 clock + granted log (%s)', async (_label, value) => {
        await resolveSave({ ...miasmaContext, acPenaltyClause: { effect: 'ac_penalty', value } }, false, 8);

        const tes = runtimeStore['campaign.targetEffects'] || [];
        expect(tes).toHaveLength(1);
        expect(tes[0]).toMatchObject({
            target: TARGET,
            effect: 'ac_penalty',
            source: DRAGON,
            duration: 'until_end_of_next_turn',
            value,
            actionName: 'Noxious Miasma',
        });

        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toMatchObject({
            attackerName: DRAGON,
            targetName: TARGET,
            campaignName,
            rounds: 2,
            effects: [{ type: 'remove_target_effect', effectKey: 'ac_penalty', source: DRAGON, target: TARGET }],
        });

        const grant = addEntryLogs.find(e => e.automationType === 'ac_penalty_granted');
        expect(grant).toBeTruthy();
        expect(grant.characterName).toBe(TARGET);
        expect(grant.sourceName).toBe(DRAGON);
        expect(grant.description).toMatch(new RegExp(`\\u2212${value} penalty to AC until the end of`));
    });

    // The grant requires BOTH a failed save AND an armed clause — each row
    // removes one half: clauseless failed row, successful row with clause armed.
    it.each([
        ['clauseless row on a failed save', { ...miasmaContext, actionName: 'Claw', acPenaltyClause: null }, false],
        ['successful save with the clause armed', { ...miasmaContext }, true],
    ])('grants nothing: %s (byte-inert)', async (_label, context, success) => {
        await resolveSave(context, success, success ? 20 : 3);

        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntryLogs.some(e => e.automationType === 'ac_penalty_granted')).toBe(false);
    });

    // fixpass#1247 (B5-13 S207 batch 1 — the write-side sibling of the #1241
    // fold guard + #1245 badge guard): the retired `Number(clause?.value) || 2`
    // tail FABRICATED a −2 AC penalty at the WRITE side for a corrupt clause,
    // laundering it into a valid-looking te value the bucket guards could never
    // catch. The producer (parseAcPenaltyClause) always authors the parsed −N,
    // so a valueless clause value is corrupt-only → the grant refuses LOUDLY
    // with zero writes. Strongest-form pin: the loud message + no te, no
    // expiry, no grant log.
    it('a corrupt valueless clause is refused loudly — no fabricated −2 AC penalty te (B5-13, fixpass#1247)', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const corrupt = { ...miasmaContext, acPenaltyClause: { effect: 'ac_penalty' } };
        await resolveSave(corrupt, false, 8);

        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addEntryLogs.some(e => e.automationType === 'ac_penalty_granted')).toBe(false);
        expect(consoleError).toHaveBeenCalledWith(
            '[saveProcessing] ac_penalty clause authors no valid AC-penalty value — refusing to fabricate one (B5-13):',
            undefined,
        );
        consoleError.mockRestore();
    });
});
