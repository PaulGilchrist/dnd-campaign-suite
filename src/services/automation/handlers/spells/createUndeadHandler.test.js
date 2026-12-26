// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/**
 * createUndead TRIO lane #1899 (handle main) — shares createUndeadHandler.js with
 * createUndeadHandler.confirm.test.js (#1898 confirm) and
 * createUndeadHandler.confirm.storage.test.js (confirm.storage — its header carries
 * the full trio seam map).
 *
 * THIS lane owns handle() — the pure dispatch surface:
 *  - modal envelope: exact content + identity pass-through of
 *    action/playerStats/campaignName/maxTargets, modalName 'createUndead' (the
 *    literal the modal router consumes; useSpellCastExecutor.modalRouting pins
 *    the route itself)
 *  - purity guard: handle() never loads monsters, reads combat summary, touches
 *    storage/runtime/log/seam helpers, or pre-writes metadata (the metadata
 *    maxTargets write is confirm-side, owned by the storage lane)
 *  - at-max refusal popup: exact envelope + full-string description, recomputed
 *    per upcast slot — stored max must STRICTLY equal the current slot's max,
 *    never a stale, foreign-slot, or stringly-typed value
 *  - slot resolution: automation.slotLevel > metaCtx.slotLevel > spell.level >
 *    default 6 (truthy-check fallthrough: slotLevel 0 is falsy → next source
 *    wins), mapped through the upcast table 6→3, 7→4, 8→5, 9→6; sub-min slots
 *    → the ||3 fallback. No 6th-level eligibility guard exists at this source
 *    (rules require a 6th-level slot; the handler never enforces it — actual
 *    behavior pinned).
 *
 * Shed to siblings — do NOT re-absorb here:
 *  - confirm guards, count normalization, spawn shape, live te dedupe,
 *    initiative → confirm.test.js (#1898)
 *  - storage.set detached-clone, exact te arrays, initiative event, log
 *    full-strings, metadata write+merge → confirm.storage.test.js
 *  - getNextUniqueMonsterName/getMonsterSaveBonuses internals: handle() never
 *    calls them (purity guard asserts silence); they stay plain stubs here and
 *    belong to encounterToInitiative's own tests.
 *
 * makeAction MERGES automation overrides (fix #13 per trio handoff — old version
 * spread overrides AFTER the automation merge, silently dropping type, which broke
 * the registry-dispatch contract automation.type === 'create_undead').
 *
 * Deterministic: every external seam mocked, no timers (dispatch is turn-based),
 * full-string and exact-content pins intentional per house style.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
    __esModule: true,
    default: {
        get: vi.fn(),
        set: vi.fn(),
    },
}));

vi.mock('../../../ui/dataLoader.js', () => ({
    loadMonsters: vi.fn(),
}));

// Plain stubs: handle() must never reach these (purity guard asserts not-called).
vi.mock('../../../encounters/encounterToInitiative.js', () => ({
    getMonsterSaveBonuses: vi.fn(),
    getNextUniqueMonsterName: vi.fn(),
}));

import { handle } from './createUndeadHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { loadMonsters } from '../../../ui/dataLoader.js';
import { getMonsterSaveBonuses, getNextUniqueMonsterName } from '../../../encounters/encounterToInitiative.js';

const mockPlayerStats = {
    name: 'TestCaster',
    level: 5,
    proficiency: 3,
    abilities: [{ name: 'Charisma', bonus: 3 }],
};
const mockCampaignName = 'test-campaign';

// makeAction MERGES overrides (automation included) — never replaces wholesale.
function makeAction(overrides = {}) {
    const { automation: automationOverrides, ...rest } = overrides;
    return {
        name: 'Create Undead',
        ...rest,
        automation: { type: 'create_undead', ...automationOverrides },
    };
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('createUndeadHandler.handle - dispatch envelope', () => {
    it('opens createUndead modal with exact payload content and identity pass-through', async () => {
        const action = makeAction();

        const result = await handle(action, mockPlayerStats, mockCampaignName);

        // toEqual pins the FULL content (missing/extra keys fail) without
        // depending on key order; toBe pins that the modal receives the very
        // same references — a cloned payload.action would silently break the
        // confirm-side metadata write-back that drives at-max detection.
        expect(result).toEqual({
            type: 'modal',
            modalName: 'createUndead',
            payload: { action, playerStats: mockPlayerStats, campaignName: mockCampaignName, maxTargets: 3 },
        });
        expect(result.payload.action).toBe(action);
        expect(result.payload.playerStats).toBe(mockPlayerStats);
        expect(result.payload.campaignName).toBe(mockCampaignName);
    });

    it('is pure dispatch: neither modal nor refusal path touches load/storage/runtime/log seams', async () => {
        const modalAction = makeAction();
        const refusalAction = makeAction({ metadata: { createUndeadMaxTargets: 3 } });

        await handle(modalAction, mockPlayerStats, mockCampaignName);
        await handle(refusalAction, mockPlayerStats, mockCampaignName);

        expect(loadMonsters).not.toHaveBeenCalled();
        expect(getCombatSummary).not.toHaveBeenCalled();
        expect(storage.get).not.toHaveBeenCalled();
        expect(storage.set).not.toHaveBeenCalled();
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
        expect(getMonsterSaveBonuses).not.toHaveBeenCalled();
        expect(getNextUniqueMonsterName).not.toHaveBeenCalled();
        // The metadata maxTargets write is confirm-side canon (storage lane) — handle must not pre-write it.
        expect(modalAction.metadata).toBeUndefined();
        expect(refusalAction.metadata).toEqual({ createUndeadMaxTargets: 3 });
    });
});

describe('createUndeadHandler.handle - at-max refusal popup', () => {
    it('refuses at max with exact popup envelope and full description string', async () => {
        // Distinct action name: the popup name/description must flow from the
        // action, never be hardcoded to 'Create Undead'.
        const action = makeAction({ name: 'Rite of the Risen', metadata: { createUndeadMaxTargets: 3 } });

        const result = await handle(action, mockPlayerStats, mockCampaignName);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Rite of the Risen',
                description: 'Rite of the Risen: 3 ghoul(s) created.',
                automation: action.automation,
            },
        });
        expect(result.payload.automation).toBe(action.automation);
    });

    it('recomputes refusal per slot level — strict equality vs the CURRENT slot max, never stale/foreign values', async () => {
        const cases = [
            // Stored value matches the upcast max → refusal, count recomputed for slot 7.
            { label: 'stored matches upcast slot', metadata: { createUndeadMaxTargets: 4 }, automation: { slotLevel: 7 }, expectPopup: true, description: 'Create Undead: 4 ghoul(s) created.' },
            // Stale base-slot value while upcast → modal (must not refuse on mere presence).
            { label: 'stale base-slot value while upcast', metadata: { createUndeadMaxTargets: 3 }, automation: { slotLevel: 7 }, expectPopup: false, maxTargets: 4 },
            // Foreign-slot value at base slot → modal (also fails any >= comparison).
            { label: 'foreign-slot value at base slot', metadata: { createUndeadMaxTargets: 5 }, automation: {}, expectPopup: false, maxTargets: 3 },
            // Zero stored (nothing created yet) → modal.
            { label: 'zero stored count', metadata: { createUndeadMaxTargets: 0 }, automation: {}, expectPopup: false, maxTargets: 3 },
            // Stringly-typed stored value fails strict === → modal (also fails ==).
            { label: 'string stored value never refuses', metadata: { createUndeadMaxTargets: '3' }, automation: {}, expectPopup: false, maxTargets: 3 },
            // Metadata key missing entirely → modal.
            { label: 'metadata key missing', metadata: {}, automation: {}, expectPopup: false, maxTargets: 3 },
            // Nullish metadata (|| undefined branch) → modal.
            { label: 'metadata null', metadata: null, automation: {}, expectPopup: false, maxTargets: 3 },
        ];

        for (const { label, metadata, automation, expectPopup, description, maxTargets } of cases) {
            const action = makeAction({ metadata, automation });
            const result = await handle(action, mockPlayerStats, mockCampaignName);

            if (expectPopup) {
                expect(result.type, label).toBe('popup');
                expect(result.payload.description, label).toBe(description);
            } else {
                expect(result.type, label).toBe('modal');
                expect(result.modalName, label).toBe('createUndead');
                expect(result.payload.maxTargets, label).toBe(maxTargets);
            }
        }
    });
});

describe('createUndeadHandler.handle - slot resolution → maxTargets', () => {
    it('resolves the slot through automation > metaCtx > spell > default 6 and maps it via the upcast table', async () => {
        // Each precedence row resolves to a DISTINCT slot max, so the same rows
        // pin both source precedence AND the upcast table entries 9→6, 8→5,
        // 7→4 (and the default-6 → 3 path); the sub-min rows pin the ||3
        // fallback and the ABSENCE of any 6th-level eligibility guard.
        const cases = [
            // Precedence chain (truthy checks: slotLevel 0 is falsy → next source wins).
            { label: 'automation.slotLevel beats metaCtx and spell', action: makeAction({ automation: { slotLevel: 9 }, metaCtx: { slotLevel: 8 }, spell: { level: 7 } }), expectedMax: 6 },
            { label: 'metaCtx.slotLevel when automation has none', action: makeAction({ automation: {}, metaCtx: { slotLevel: 8 }, spell: { level: 7 } }), expectedMax: 5 },
            { label: 'spell.level when automation and metaCtx lack it', action: makeAction({ automation: {}, metaCtx: {}, spell: { level: 7 } }), expectedMax: 4 },
            { label: 'falsy slotLevel 0 falls through to next source', action: makeAction({ automation: { slotLevel: 0 }, metaCtx: { slotLevel: 8 } }), expectedMax: 5 },
            { label: 'no level info defaults to slot 6', action: makeAction({ automation: {} }), expectedMax: 3 },
            // Sub-min slots honestly fall to the ||3 base count — no guard.
            { label: 'slot 1 falls to the ||3 fallback', action: makeAction({ automation: { slotLevel: 1 } }), expectedMax: 3 },
            { label: 'slot 5 (just below the rules minimum) still opens the modal', action: makeAction({ automation: { slotLevel: 5 } }), expectedMax: 3 },
        ];

        for (const { label, action, expectedMax } of cases) {
            const result = await handle(action, mockPlayerStats, mockCampaignName);
            expect(result.type, label).toBe('modal');
            expect(result.payload.maxTargets, label).toBe(expectedMax);
        }
    });
});