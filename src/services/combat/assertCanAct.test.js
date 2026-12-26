// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-27
/**
 * PAIR CORE — general enforcement lane of the assertCanAct pair (closer #2069):
 *  - THIS file: turn-lock, enforcement fast path (off/missing both shapes),
 *    economy-exhaustion denial, cannotAct pass-through (popup in both modes —
 *    UI-only off / popup+audit on, RB-1115),
 *    blocker targetEffects, and the popup + enforcement_denied audit-log sinks.
 *  - assertCanAct.charge.test.js (#2068): chargeSlot economy + race backstop —
 *    'No actions left this turn.' is pinned THERE; this file pins the distinct
 *    canTakeAction strings ('No action left this turn.', turn-lock, fallbacks).
 *  - canTakeAction.test.js / turnState.test.js: the pure decision and budget math.
 * No charge ctx here; no clocks — turn-seam state only (spend() is disk truth,
 * not a fabricated shape). Locked-down campaign: test-campaign.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

const { storeMirror } = vi.hoisted(() => ({ storeMirror: { activeCreatureName: null } }));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    getStore: vi.fn(() => ({ get: (k) => (k === 'activeCreatureName' ? storeMirror.activeCreatureName : null) })),
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({})),
}));

import { assertCanAct } from './assertCanAct.js';
import { CANNOT_ACT_REASON } from './canTakeAction.js';
import { getRuntimeValue, setRuntimeValue, getStore } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { spend } from './turnState.js';

const ON = { mode: 'on', turnLock: true, actionEconomy: true };

function mockStore(map) {
    getRuntimeValue.mockImplementation((characterKey, key) => map[`${characterKey}.${key}`] ?? null);
}

let consoleErrorSpy;
beforeEach(() => {
    vi.resetAllMocks();
    // Re-establish the store/log seams resetAllMocks just wiped.
    getRuntimeValue.mockImplementation(() => null);
    getStore.mockImplementation(() => ({ get: (k) => (k === 'activeCreatureName' ? storeMirror.activeCreatureName : null) }));
    setRuntimeValue.mockImplementation(() => {});
    addEntry.mockImplementation(async () => ({}));
    storeMirror.activeCreatureName = null;
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => consoleErrorSpy.mockRestore());

describe('assertCanAct (L5-001 enforcement core)', () => {
    it('live combat: combatSummary mirror OUTRANKS the stale campaign-key copy (live-boundary fix)', () => {
        mockStore({
            'campaign.enforcement': ON,
            'campaign.activeCreatureName': 'Stale Bob',
            'campaign.turnState': {},
        });
        storeMirror.activeCreatureName = 'Alice';

        const popup = vi.fn();
        // Mirror says Alice is active: she acts; Bob's own-turn claim on the
        // stale campaign key must NOT admit him — the reason names Alice.
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Alice', bucket: 'action', setPopupHtml: popup }))
            .toEqual({ allowed: true, reason: null });
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Bob', bucket: 'action', setPopupHtml: popup }))
            .toEqual({ allowed: false, rule: 'turnLock', reason: "It is Alice's turn — Bob cannot act now." });
        expect(popup).toHaveBeenCalledTimes(1);
        expect(popup).toHaveBeenCalledWith("It is Alice's turn — Bob cannot act now.");
        expect(addEntry).toHaveBeenCalledTimes(1);
        // General enforcement never mutates the economy — charging is charge:true's lane (#2068).
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('mirror empty ⇒ campaign key decides; denial fires popup + exact audit-log envelope', () => {
        mockStore({
            'campaign.enforcement': ON,
            'campaign.activeCreatureName': 'Goblin',
            'campaign.turnState': {},
        });
        storeMirror.activeCreatureName = null;

        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Goblin', bucket: 'action' }))
            .toEqual({ allowed: true, reason: null });
        expect(getStore).toHaveBeenCalledWith('combatSummary');
        expect(addEntry).not.toHaveBeenCalled();

        const popup = vi.fn();
        const r = assertCanAct({
            campaignName: 'test-campaign',
            creatureName: 'Rakan',
            bucket: 'action',
            setPopupHtml: popup,
            source: 'useCharActionsAutomation',
        });
        expect(r).toEqual({ allowed: false, rule: 'turnLock', reason: "It is Goblin's turn — Rakan cannot act now." });
        expect(popup).toHaveBeenCalledWith(r.reason);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_denied',
            creature: 'Rakan',
            bucket: 'action',
            source: 'useCharActionsAutomation',
            rule: 'turnLock',
            reason: r.reason,
        });
    });

    it.each([
        ['missing enforcement flag', {}],
        ['enforcement mode off', { 'campaign.enforcement': { mode: 'off' } }],
    ])('%s ⇒ allowed fast path on exactly one store read', (_label, map) => {
        mockStore(map);
        const popup = vi.fn();
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Rakan', cannotAct: false, setPopupHtml: popup }))
            .toEqual({ allowed: true, reason: null });
        expect(getRuntimeValue).toHaveBeenCalledTimes(1); // flag only — no turnState/active reads
        expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'enforcement');
        expect(getStore).not.toHaveBeenCalled(); // combatSummary mirror never touched off-mode
        expect(popup).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('cannotAct denies in BOTH enforcement modes — popup always, audit only on; shared reason pinned', () => {
        mockStore({});
        const offPopup = vi.fn();
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Rakan', cannotAct: true, cannotActReason: 'Stunned', setPopupHtml: offPopup }))
            .toEqual({ allowed: false, reason: 'Stunned' });
        // RB-1115 (2026-11-15): enforcement-off pops the click-time reason —
        // UI-only (zero audit rows, zero runtime-store writes).
        expect(offPopup).toHaveBeenCalledWith('Stunned');
        expect(addEntry).not.toHaveBeenCalled();
        // Missing caller reason ⇒ shared canTakeAction builder copy (AC2: one
        // source — never an assertCanAct-local string).
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Rakan', cannotAct: true }))
            .toEqual({ allowed: false, reason: CANNOT_ACT_REASON });
        expect(addEntry).not.toHaveBeenCalled();

        mockStore({
            'campaign.enforcement': ON,
            'campaign.activeCreatureName': 'Rakan',
            'campaign.turnState': {},
        });
        const onPopup = vi.fn();
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Rakan', bucket: 'action', cannotAct: true, cannotActReason: 'Stunned — you cannot take actions.', setPopupHtml: onPopup }))
            .toEqual({ allowed: false, reason: 'Stunned — you cannot take actions.' });
        expect(onPopup).toHaveBeenCalledWith('Stunned — you cannot take actions.');
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_denied',
            creature: 'Rakan',
            bucket: 'action',
            source: 'action',
            rule: 'condition',
            reason: 'Stunned — you cannot take actions.',
        });
    });

    it('economy exhaustion denial — exact string, survives missing popup sink, audits exactly once (sink fold from #2068 open rec)', () => {
        mockStore({
            'campaign.enforcement': ON,
            'campaign.activeCreatureName': 'Rakan',
            'campaign.turnState': spend({}, 'Rakan', 'action').turnState,
        });
        // No setPopupHtml (some call sites have none) — reportDenial must degrade, not throw.
        // bucket/source omitted ⇒ the ctx defaults ('action') ride the audit row, pinned by the envelope.
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Rakan' }))
            .toEqual({ allowed: false, rule: 'actionEconomy', reason: 'No action left this turn.' });
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_denied',
            creature: 'Rakan',
            bucket: 'action',
            source: 'action',
            rule: 'actionEconomy',
            reason: 'No action left this turn.',
        });
    });

    it('reportDenial degradation: no campaignName ⇒ popup only, zero audit rows; rejected log ⇒ console.error, denial stands', async () => {
        mockStore({
            'campaign.enforcement': ON,
            'campaign.activeCreatureName': 'Rakan',
            'campaign.turnState': spend({}, 'Rakan', 'bonusAction').turnState,
        });
        const DENY = { allowed: false, rule: 'actionEconomy', reason: 'No bonus action left this turn.' };
        // Call sites with no campaign: UI feedback only, the audit lane is skipped.
        const popup = vi.fn();
        expect(assertCanAct({ creatureName: 'Rakan', bucket: 'bonusAction', setPopupHtml: popup })).toEqual(DENY);
        expect(popup).toHaveBeenCalledTimes(1);
        expect(addEntry).not.toHaveBeenCalled();

        // A failing campaign-log never bubbles — the denial still returns.
        addEntry.mockImplementation(() => Promise.reject(new Error('log offline')));
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Rakan', bucket: 'bonusAction' })).toEqual(DENY);
        await Promise.resolve(); // flush the .catch microtask
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith('[assertCanAct] denial log failed:', expect.any(Error));
    });

    it('blocker targetEffects: action-lane vs reaction-lane scoping, target scoping, te.reason passthrough, fallback strings', () => {
        const blockMol = { target: 'Mol', effect: 'no_action_and_bonus_action', reason: "Mol's block (must not deny Rakan)" };
        const blockAB = { target: 'Rakan', effect: 'no_action_and_bonus_action', reason: "Poisoned by Stinking Cloud (can't take an Action or Bonus Action)" };
        const blockR = { target: 'Rakan', effect: 'no_reactions', reason: "Petrifying Ray: can't take reactions" };
        mockStore({
            'campaign.enforcement': ON,
            'campaign.activeCreatureName': 'Rakan',
            'campaign.turnState': {},
            // blockMol leads the list: `find` matching it for Rakan would surface the wrong reason.
            'campaign.targetEffects': [blockMol, blockAB, blockR],
        });
        const ctx = (bucket) => assertCanAct({ campaignName: 'test-campaign', creatureName: 'Rakan', bucket });
        expect(ctx('action')).toEqual({ allowed: false, rule: 'condition', reason: blockAB.reason });
        expect(ctx('bonusAction')).toEqual({ allowed: false, rule: 'condition', reason: blockAB.reason });
        expect(ctx('reaction')).toEqual({ allowed: false, rule: 'condition', reason: blockR.reason });
        expect(ctx('free')).toEqual({ allowed: true, reason: null });

        // Blocker without a reason ⇒ lane fallback strings.
        mockStore({
            'campaign.enforcement': ON,
            'campaign.activeCreatureName': 'Rakan',
            'campaign.turnState': {},
            'campaign.targetEffects': [{ target: 'Rakan', effect: 'no_action_and_bonus_action' }],
        });
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Rakan', bucket: 'bonusAction' }))
            .toEqual({ allowed: false, rule: 'condition', reason: "Can't take an Action or Bonus Action" });

        mockStore({
            'campaign.enforcement': ON,
            'campaign.activeCreatureName': 'Rakan',
            'campaign.turnState': {},
            'campaign.targetEffects': [{ target: 'Rakan', effect: 'no_reactions' }],
        });
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Rakan', bucket: 'reaction' }))
            .toEqual({ allowed: false, rule: 'condition', reason: 'A zone effect blocks reactions.' });
    });
});
