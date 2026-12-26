// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * PAIR CORE — assertCanAct ST-seam read (bug-turnlock-denies-holder-on-own-second-turn,
 * owner ruling 2026-11-09: the `(Second Turn)` twin is the HOLDER's extra turn).
 * readActiveCreature resolves the active combatSummary row through
 * isSecondTurnEntry → holderName ONCE at the shared read, so the holder and
 * their companions pass the turn-lock while the twin is active while a
 * DIFFERENT creature still denies with copy naming the acting twin row.
 * Lane split: the pure allow/deny matrix lives in canTakeAction.second-turn.test.js;
 * the enforcement-off fast path and the audit-envelope shape live in
 * assertCanAct.test.js — this file pins ONLY the impure store-read seam
 * (board lookup + holderName passthrough + no-fabrication guard).
 * Harness mirrors assertCanAct.test.js. Locked-down campaign: test-campaign.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

const { storeMirror } = vi.hoisted(() => ({
    storeMirror: { activeCreatureName: null, creatures: [] },
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    getStore: vi.fn(() => ({
        get: (k) => (k === 'activeCreatureName' ? storeMirror.activeCreatureName
            : k === 'creatures' ? storeMirror.creatures
                : null),
    })),
}));
vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => ({})),
}));

import { assertCanAct } from './assertCanAct.js';
import { getRuntimeValue, getStore } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { registerCompanion } from './turnState.js';

const ON = { mode: 'on', turnLock: true, actionEconomy: false };
const TWIN = 'EvasiveFighter (Second Turn)';
const HOLDER = 'EvasiveFighter';

function mockStore(map) {
    getRuntimeValue.mockImplementation((characterKey, key) => map[`${characterKey}.${key}`] ?? null);
}

let consoleErrorSpy;
beforeEach(() => {
    vi.resetAllMocks();
    getRuntimeValue.mockImplementation(() => null);
    getStore.mockImplementation(() => ({
        get: (k) => (k === 'activeCreatureName' ? storeMirror.activeCreatureName
            : k === 'creatures' ? storeMirror.creatures
                : null),
    }));
    addEntry.mockImplementation(async () => ({}));
    storeMirror.activeCreatureName = null;
    storeMirror.creatures = [];
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => consoleErrorSpy.mockRestore());

const twinBoard = [
    { name: HOLDER, type: 'player', initiative: '20' },
    { name: TWIN, type: 'player', initiative: '10', secondTurn: true, holderName: HOLDER },
    { name: 'ElderPaladin', type: 'player', initiative: '15' },
];

describe('assertCanAct — active-creature ST-seam read (CLA-360)', () => {
    it.each([
        ['the holder on the action bucket', HOLDER, 'action', {}],
        ['the holder on the bonusAction bucket', HOLDER, 'bonusAction', {}],
        ["a companion owned by the holder", 'Wolf 1', 'action', registerCompanion({}, 'Wolf 1', HOLDER)],
    ])('twin active ⇒ %s passes the turn-lock via the seam, zero popup/audit',
        (_label, creatureName, bucket, turnState) => {
            mockStore({ 'campaign.enforcement': ON, 'campaign.turnState': turnState });
            storeMirror.activeCreatureName = TWIN;
            storeMirror.creatures = twinBoard;

            const popup = vi.fn();
            expect(assertCanAct({ campaignName: 'test-campaign', creatureName, bucket, setPopupHtml: popup }))
                .toEqual({ allowed: true, reason: null });
            expect(popup).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

    it('twin active ⇒ a DIFFERENT creature still denies; copy names the twin row; audit rides through', () => {
        mockStore({ 'campaign.enforcement': ON, 'campaign.turnState': {} });
        storeMirror.activeCreatureName = TWIN;
        storeMirror.creatures = twinBoard;

        const popup = vi.fn();
        const r = assertCanAct({
            campaignName: 'test-campaign',
            creatureName: 'ElderPaladin',
            bucket: 'action',
            setPopupHtml: popup,
            source: 'useCharActionsAttackHandlers',
        });
        expect(r).toEqual({ allowed: false, rule: 'turnLock', reason: `It is ${TWIN}'s turn — ElderPaladin cannot act now.` });
        expect(popup).toHaveBeenCalledWith(r.reason);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', {
            type: 'enforcement_denied',
            creature: 'ElderPaladin',
            bucket: 'action',
            source: 'useCharActionsAttackHandlers',
            rule: 'turnLock',
            reason: r.reason,
        });
    });

    it('active row is a twin WITHOUT holderName (malformed board) ⇒ no invented holder — holder still denied', () => {
        mockStore({ 'campaign.enforcement': ON, 'campaign.turnState': {} });
        storeMirror.activeCreatureName = TWIN;
        storeMirror.creatures = [{ name: TWIN, type: 'player', initiative: '10', secondTurn: true }];

        expect(assertCanAct({ campaignName: 'test-campaign', creatureName: HOLDER, bucket: 'action' }))
            .toEqual({ allowed: false, rule: 'turnLock', reason: `It is ${TWIN}'s turn — ${HOLDER} cannot act now.` });
    });
});