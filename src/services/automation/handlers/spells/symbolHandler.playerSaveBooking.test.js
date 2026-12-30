// bug-symbol-trigger-modal-vanishes-player-saves-unresolvable (leg C) — the
// DISPATCH-BOOKING integration pin. The old raw lane (sendSavePrompt + a local
// pending.push) never booked the promptId into the campaign's
// pendingSaveListenerPrompts book, so App.jsx redispatchSaveResult fired the
// save-result window event on NO client — a cross-tab answer drained nowhere
// and the pending save_result row orphaned at success:null forever. This file
// runs the REAL createSaveListener against the REAL runtime store (sibling
// convention to savePrompt.consumerless-resolution.test.js) and proves the
// symbol's promptId LANDS in the book — the exact channel redispatchSaveResult
// reads to fire save-result table-wide. The handler-seam pin (it CALLS the
// booker with the right config) lives in symbolHandler.test.js; the book-stamp
// mechanics of createSaveListener itself are owned by savePrompt's own suites;
// this file ties the two: the SYMBOL dispatch reaches the event lane.
//
// Locks:
//  • after a player-target trigger, the promptId is in pendingSaveListenerPrompts
//    (the redispatch channel) AND in pendingSavePrompts (with the owner-tab
//    liveness marker + the suppressOutcomeLog flag that keeps the symbol lane's
//    own attributed verdict row the single save_result row);
//  • the arrival prompt (savePrompt-<Target>-<promptId>) is sent with the
//    promptId, so SavePromptModal mounts on every client;
//  • the raw sendSaveResult auto-roll lane is untouched for monsters.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
    KEY: 'pendingExpirations',
}));

vi.mock('../../../encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(() => 3),
}));

// normalizeSaveType + computeDamageAfterSave stay REAL (the real half/full +
// save-type arithmetic executes live); damage APPLICATION is mocked (lane
// boundary — the player branch never applies damage anyway).
vi.mock('../../../rules/combat/applyDamage.js', async (importActual) => {
    const actual = await importActual();
    return {
        applyDamageToTarget: vi.fn(),
        computeDamageAfterSave: vi.fn(actual.computeDamageAfterSave),
        normalizeSaveType: vi.fn(actual.normalizeSaveType),
    };
});

vi.mock('../../../dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
    rollExpression: vi.fn(),
}));

// savePrompt.js stays REAL — createSaveListener (the booker under test) must
// run for real. Its collaborators are mocked at their own module boundaries.
vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../common/oncePerTurn.js', () => ({
    checkOncePerTurn: vi.fn(),
    markOncePerTurn: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    addTargetResult: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', async (importActual) => {
    const actual = await importActual();
    return {
        getEffectDefinition: vi.fn(actual.getEffectDefinition),
        registerTargetEffect: vi.fn(),
    };
});

vi.mock('../../../combat/automation/automationService.js', () => ({
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn(async () => ({ immunities: [] })),
    auraCoversCondition: vi.fn(() => false),
    logAuraConditionImmunity: vi.fn(),
}));

vi.mock('../../../ui/utils.js', () => ({
    default: {
        guid: vi.fn(() => 'symbol-booking-1'),
        getName: vi.fn((name) => name),
    },
}));

import { triggerSymbolGlyph } from './symbolHandler.js';
// REAL store + REAL createSaveListener (via the real symbolHandler import graph).
import {
    getRuntimeValue, setRuntimeValue, clearRuntimeState, getAllStoreKeys, listeners,
} from '../../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../encounters/combatData.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';
import * as dice from '../../../dice/diceRoller.js';
import * as savePromptService from '../../../combat/conditions/savePromptService.js';
import * as logPoster from '../../../ui/logService.js';

const CAMPAIGN = 'test-campaign';
const CASTER = 'Wizard1';
const PLAYER = 'Fighter1';

function clearAllStores() {
    for (const key of getAllStoreKeys()) clearRuntimeState(key);
    listeners.clear();
}

function armedRecord(overrides = {}) {
    return {
        name: 'Symbol (Death)',
        effect: 'symbol',
        glyph: 'death',
        label: 'Death',
        saveType: 'CON',
        dcSuccess: 'half',
        teKey: null,
        condition: null,
        damageExpression: '10d10',
        damageType: 'Necrotic',
        durationText: null,
        saveDc: 17,
        slotLevel: 7,
        caster: CASTER,
        armedRound: 1,
        phase: 'armed',
        activeRound: null,
        ...overrides,
    };
}

beforeEach(() => {
    clearAllStores();
    vi.clearAllMocks();
    vi.spyOn(global, 'fetch').mockResolvedValue(undefined);
    combatData.loadCombatSummary.mockResolvedValue({
        creatures: [
            { name: PLAYER, type: 'player' },
            { name: 'Goblin', type: 'monster', saveBonuses: { con: 1 } },
        ],
    });
});

describe('symbolHandler player-save dispatch — the fleet BOOKING lane (leg C)', () => {
    it('books the symbol promptId into pendingSaveListenerPrompts — the book redispatchSaveResult reads to fire save-result table-wide', async () => {
        // Seed the armed record into the REAL store (char-bucket write rides the
        // scoped PATCH lane; the spied fetch resolves undefined — the receipt
        // parser short-circuits on a non-Response, the store write stands).
        setRuntimeValue(CASTER, 'activeBuffs', [armedRecord()], CAMPAIGN);

        const result = await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: [PLAYER] });

        expect(result.triggered).toBe(true);
        expect(result.pending).toEqual([{ promptId: 'symbol-booking-1', targetName: PLAYER, saveType: 'CON', saveDc: 17 }]);

        // THE integration proof: the promptId is in the listener book — the
        // channel App.jsx redispatchSaveResult consults (peekPendingSavePrompt
        // miss → pendingSaveListenerPrompts.includes(promptId)) to replay the
        // save-result window event on EVERY client when any tab answers.
        const listenerBook = getRuntimeValue('campaign', 'pendingSaveListenerPrompts', CAMPAIGN);
        expect(Array.isArray(listenerBook)).toBe(true);
        expect(listenerBook).toContain('symbol-booking-1');

        // The pendingSavePrompts row carries the full booking shape: the
        // owner-tab liveness marker (the cross-tab lapse-copy signal) AND the
        // suppressOutcomeLog flag (the symbol lane stamps its OWN attributed
        // verdict row — the generic fleet row must not double-stamp).
        const saves = getRuntimeValue('campaign', 'pendingSavePrompts', CAMPAIGN) || {};
        expect(saves['symbol-booking-1']).toMatchObject({
            promptId: 'symbol-booking-1',
            targetName: PLAYER,
            saveType: 'CON',
            saveDc: 17,
            sourceName: CASTER,
            suppressOutcomeLog: true,
        });
        expect(typeof saves['symbol-booking-1'].ownerTab).toBe('string');
        expect(saves['symbol-booking-1'].ownerTab.length).toBeGreaterThan(0);

        // The arrival prompt is sent with the promptId (SavePromptModal mounts
        // on every client from the savePrompt-<Target>-<promptId> key).
        expect(savePromptService.sendSavePrompt).toHaveBeenCalledWith(
            CAMPAIGN,
            expect.objectContaining({ promptId: 'symbol-booking-1', targetName: PLAYER, saveType: 'CON', saveDc: 17 }),
        );

        // The cast-time pending row (success: null — PENDING is not FAILED)
        // still rides; the verdict row is appended by resolveSymbolTargetSave
        // when the prompt is answered (owned by the modal/resolution lane).
        const pendingRow = logPoster.addEntry.mock.calls.map(c => c[1]).find(e => e.type === 'save_result' && e.targetName === PLAYER);
        expect(pendingRow.success).toBeNull();
    });

    it('the monster leg is untouched by the booking lane — auto-roll + sendSaveResult (no prompt, no book row)', async () => {
        setRuntimeValue(CASTER, 'activeBuffs', [armedRecord()], CAMPAIGN);
        dice.rollD20.mockReturnValue(10);
        dice.rollExpression.mockReturnValue({ total: 55, rolls: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5], modifier: 0, formula: '10d10' });
        applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: 55 });

        await triggerSymbolGlyph({ casterName: CASTER, glyphKey: 'death', campaignName: CAMPAIGN, targetNames: ['Goblin'] });

        expect(savePromptService.sendSavePrompt).not.toHaveBeenCalled();
        expect(savePromptService.sendSaveResult).toHaveBeenCalledWith(CAMPAIGN, 'Goblin', expect.objectContaining({ success: false }));
        const listenerBook = getRuntimeValue('campaign', 'pendingSaveListenerPrompts', CAMPAIGN);
        expect(listenerBook == null || (Array.isArray(listenerBook) && listenerBook.length === 0)).toBe(true);
    });
});
