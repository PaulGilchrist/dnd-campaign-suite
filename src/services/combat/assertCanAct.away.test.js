// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:50:59
// assertCanAct split-party away lane: the denial reason surfaces through the loud
// enforcement sinks (popup + enforcement_denied audit row stamped rule 'away')
// when the acting PC's combatSummary mirror row carries away===true. Allow lane:
// the away read is name-matched and player-row-only; enforcement OFF never reads
// the mirror at all. Siblings own the rest — pure gate copy/precedence in
// canTakeAction.away.test.js, presence predicate in creaturePresence.test.js,
// enforcement-core harness (fast path, turnLock, economy, sinks) in
// assertCanAct.test.js.
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

const { creaturesMirror } = vi.hoisted(() => ({ creaturesMirror: { list: [] } }));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    getStore: vi.fn(() => ({ get: (k) => (k === 'creatures' ? creaturesMirror.list : null) })),
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({})),
}));

import { assertCanAct } from './assertCanAct.js';
import { getRuntimeValue, getStore } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';

const ON = { mode: 'on', turnLock: false, actionEconomy: false };

let consoleErrorSpy;
beforeEach(() => {
    vi.resetAllMocks();
    getRuntimeValue.mockImplementation((characterKey, key) => (key === 'enforcement' ? ON : null));
    getStore.mockImplementation(() => ({ get: (k) => (k === 'creatures' ? creaturesMirror.list : null) }));
    addEntry.mockImplementation(async () => ({}));
    creaturesMirror.list = [];
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => consoleErrorSpy.mockRestore());

describe('assertCanAct — split-party away lane', () => {
    it('away PC denied — popup shows the reason; enforcement_denied audit row carries rule "away"', () => {
        creaturesMirror.list = [{ name: 'Ann', type: 'player', initiative: '', away: true }];
        const setPopupHtml = vi.fn();
        const result = assertCanAct({ campaignName: 'test-campaign', creatureName: 'Ann', bucket: 'action', source: 'test', setPopupHtml });
        expect(result.allowed).toBe(false);
        expect(result.reason).toContain('away from the party');
        // The popup surfaces the denial reason — not merely "something popped".
        expect(setPopupHtml).toHaveBeenCalledWith(result.reason);
        // Full audit envelope: DenialExplainer classifies by `rule`, never prose.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_denied',
            creature: 'Ann',
            bucket: 'action',
            source: 'test',
            rule: 'away',
            reason: result.reason,
        });
    });

    it('enforcement OFF ⇒ away is advisory, never denies (Levels 1–4 untouched)', () => {
        creaturesMirror.list = [{ name: 'Ann', type: 'player', away: true }];
        getRuntimeValue.mockImplementation(() => ({ mode: 'off' }));
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Ann' })).toEqual({ allowed: true, reason: null });
    });

    it('allow lane: away is name-matched and player-row-only — other PCs away and NPCs never deny', () => {
        creaturesMirror.list = [
            { name: 'Ann', type: 'player', initiative: '12' },
            { name: 'Bo', type: 'player', away: true },   // another PC away — must not touch Ann
            { name: 'Goblin', type: 'npc', away: true }, // flag meaningless off player rows
        ];
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Ann' })).toEqual({ allowed: true, reason: null });
        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: 'Goblin' })).toEqual({ allowed: true, reason: null });
    });
});
