// @maintained-by-ai 2026-10-14: 2026-10-14
// MA-0711: Faerie Dragon Euphoria Breath — the MA-0087 slowed-rider clause
// ("can't take reactions" → registered te no_reactions) was picker-only; the
// shapeless inline block-save row (no range, picker never opens) left ZERO
// state on a failed save. The inline seam arm in applyFailedSaveClauseGrants
// → grantSlowedClausesInline rides parseSlowedClauses output to grant the
// registered te with ONE merged owner-law clock (authored 1 minute ⇒ the
// FINITE rounds:10 count at 1 round = 6 seconds + the until:'combat' sweep
// marker — lane 6 facet 1, 2026-11-29; AGENTS.md duration policy) + a
// 'condition applied' grant log + a §70 GM-enforced advisory naming the d6
// behavior-table/repeat-save legs. Success grants nothing; rows without the
// clause stay byte-inert. The rounds:2 /next-turn/ fork of the same lane is
// pinned on live data by saveProcessing.ma1872-cthulhu-madness-whisper.test.
// (sub-minute fork: plain finite clock, NO marker — save-margin-rider split).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const runtimeStore = {};
const addEntryLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
    getAllStoreKeys: () => [...new Set(Object.keys(runtimeStore).map(k => k.split('.')[0]))],
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2), getName: (name) => String(name ?? '').trim() },
}));

const rollExpression = vi.fn(() => ({ total: 7, rolls: [3, 4], modifier: 0 }));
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
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Faerie Dragon 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage, newHp: 9 - finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toUpperCase(),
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

// The owner-law legs below feed the PRODUCED stamp through the REAL
// expirationQueue (vi.importActual); its clearExpirationEffects import goes
// through this spy so each drain seam's clear leg is observable without
// loading the full ~45-handler consumer.
const clearExpirationEffects = vi.fn();
vi.mock('../../services/rules/effects/clearExpirationEffects.js', () => ({
    clearExpirationEffects: (...args) => clearExpirationEffects(...args),
    // §15 mock-surface: NB-1 (lane B 2026-11-29) added registerExpiryLegHandler
    // (FP service registers its immunity-grant leg at module init).
    registerExpiryLegHandler: vi.fn(),
}));

import { processSaveRoll } from './saveProcessing.js';
import { parseSlowedClauses } from '../../components/encounter/MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

const campaignName = 'test-campaign';
const DRAGON = 'Faerie Dragon 1';
const TARGET = 'Bandit 1';

// Faerie Dragon Euphoria Breath (monsters.json faerie-dragon) — the
// slowed-clause parse arms no_reactions only (no Speed-halved / action-not-
// both regex hit); DC/type/action derived from the row, never hardcoded.
const faerieRow = monstersData.find(m => m.index === 'faerie-dragon').actions.find(a => a.name === 'Euphoria Breath');

const euphoriaContext = {
    saveDc: faerieRow.save_dc,
    saveType: faerieRow.save_type,
    attackerName: DRAGON,
    actionName: faerieRow.name,
    saveConditions: [],
    slowedClauses: parseSlowedClauses(faerieRow.save_effect),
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
    pendingSaveResolve({ success, roll, total: roll, saveBonus: -5, rawRolls: [], mode: 'normal' });
    await promise;
}

function expectNothingGranted() {
    expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
    expect(addExpiration).not.toHaveBeenCalled();
    expect(addEntryLogs.some(e => e.type === 'condition' && e.action === 'applied')).toBe(false);
    expect(addEntryLogs.some(e => e.automationType === 'condition_clauses_advisory')).toBe(false);
}

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    addEntryLogs.length = 0;
});

describe('MA-0711 Euphoria Breath inline failed-save no_reactions te', () => {
    it('failed save: parse locks no_reactions only → te sourced from dragon, rounds:10 clock, grant + advisory logs', async () => {
        expect(euphoriaContext.slowedClauses).toEqual({ effects: ['no_reactions'] });

        await resolveSave({ ...euphoriaContext }, false, 6);

        const tes = runtimeStore['campaign.targetEffects'] || [];
        expect(tes).toHaveLength(1);
        expect(tes[0]).toMatchObject({
            target: TARGET,
            effect: 'no_reactions',
            source: DRAGON,
            duration: '1_minute',
            actionName: 'Euphoria Breath',
        });

        expect(addExpiration).toHaveBeenCalledTimes(1);
        // Exact envelope (strongest form, lane 6 facet 1): FINITE rounds:10
        // (authored 1 minute at 1 round = 6 seconds) + the until:'combat'
        // sweep marker — `rounds: Infinity` RETIRED (expirationQueue.js:7-22).
        expect(addExpiration.mock.calls[0][0]).toEqual({
            attackerName: DRAGON,
            targetName: TARGET,
            campaignName,
            rounds: 10,
            until: 'combat',
            effects: [{ type: 'remove_target_effect', effectKey: 'no_reactions', source: DRAGON, target: TARGET }],
        });

        const grant = addEntryLogs.find(e => e.type === 'condition' && e.action === 'applied');
        expect(grant).toBeTruthy();
        expect(grant.characterName).toBe(TARGET);
        expect(grant.sourceName).toBe(DRAGON);
        expect(grant.condition).toBe('No Reactions');
        expect(grant.description).toMatch(/failed Faerie Dragon 1's Euphoria Breath save/i);
        expect(grant.description).toMatch(/for 1 minute/i);
        // Owner-law duration idiom on the marker-bearing row's grant copy.
        expect(grant.description).toContain('for 1 minute (lasts 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier)');

        const advisory = addEntryLogs.find(e => e.automationType === 'condition_clauses_advisory');
        expect(advisory).toBeTruthy();
        expect(advisory.characterName).toBe(TARGET);
        expect(advisory.description).toMatch(/d6 start-of-turn behavior table/i);
        expect(advisory.description).toMatch(/repeat save ending on self/i);
        expect(advisory.description).toMatch(/GM-enforced/i);
    });

    it('successful save: nothing granted (clause is Failure-only)', async () => {
        await resolveSave({ ...euphoriaContext }, true, 20);
        expectNothingGranted();
    });

    it('rows without the clause are byte-inert: no te even on a failed save', async () => {
        await resolveSave({ ...euphoriaContext, actionName: 'Bite', slowedClauses: null }, false, 2);
        expectNothingGranted();
    });

    // OWNER DURATION LAW legs (lane 6 facet 1, 2026-11-29 — save-margin-rider
    // :308-351 pattern): route the PRODUCED stamp (addExpiration args
    // captured above) through the REAL expirationQueue consumer. Maturity
    // fires at EXACTLY appliedRound + 10 (getCurrentCombatRound() === 1),
    // never earlier and never wall-clocked; the until:'combat' marker makes
    // a new-initiative-roll/rest sweep drain the clock EARLIER — whichever
    // seam hits first wins.
    it('maturity-at-exactly-round-N leg: the emitted finite+marker stamp is held one round below its count and clears at appliedRound+10, silent and exactly-once', async () => {
        const queue = await vi.importActual('../../services/rules/effects/expirationQueue.js');
        await resolveSave({ ...euphoriaContext }, false, 6);

        const args = addExpiration.mock.calls[0][0];
        expect(args.rounds).toBe(10);
        expect(args.until).toBe('combat');
        queue.addExpiration(args);
        const armed = runtimeStore[`${DRAGON}.pendingExpirations`];
        expect(armed).toHaveLength(1);
        expect(armed[0]).toMatchObject({ target: TARGET, appliedRound: 1, expiryRounds: 10, until: 'combat', expireOnCreatureName: null });

        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(queue.processExpirationList(armed, 10, DRAGON, campaignName, TARGET))
            .toEqual({ processed: armed, expiredCount: 0, changed: false });
        expect(clearExpirationEffects).not.toHaveBeenCalled();

        const result = queue.processExpirationList(armed, 11, DRAGON, campaignName, TARGET);
        expect(result).toMatchObject({ expiredCount: 1, changed: true });
        expect(result.processed).toEqual([]);
        expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
        expect(clearExpirationEffects).toHaveBeenCalledWith(args.effects, TARGET, DRAGON, campaignName, armed[0]);
        expect(spy).not.toHaveBeenCalled(); // finite+marker ages SILENTLY — never a corrupt-entry warning
        spy.mockRestore();
    });

    it('sweep-early leg: the same finite+marker stamp drains at the sweep seam (new initiative roll / rest) before its 10-round count matures', async () => {
        const queue = await vi.importActual('../../services/rules/effects/expirationQueue.js');
        await resolveSave({ ...euphoriaContext }, false, 6);

        const args = addExpiration.mock.calls[0][0];
        queue.addExpiration(args);
        expect(queue.sweepCombatScopedExpirations({ campaignName, ownerName: DRAGON })).toBe(1);
        expect(runtimeStore[`${DRAGON}.pendingExpirations`]).toEqual([]);
        expect(clearExpirationEffects).toHaveBeenCalledTimes(1);
        expect(clearExpirationEffects).toHaveBeenCalledWith(args.effects, TARGET, DRAGON, campaignName, expect.objectContaining({ expiryRounds: 10, until: 'combat' }));
    });
});
