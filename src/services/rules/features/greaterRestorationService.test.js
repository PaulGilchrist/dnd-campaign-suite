// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * greaterRestorationService lane — CONFIRM PASS-THROUGH ONLY (thin wrapper).
 *
 * confirmGreaterRestoration (the LIVE export, useSimpleSpellHandlers.js:25/374)
 * forwards its 5-arg tuple unguarded to applyGreaterRestorationEffect
 * (= automation handler.applyGreaterRestoration) and returns the result;
 * on rejection it logs an exact-prefix line and returns null.
 *
 * Coverage boundaries (cited, NOT re-pinned here):
 *  - Caller-built envelope shape → useSpellMetamagicFlow/confirm-payloads.test.js
 *  - Condition-clear semantics (exhaustion/condition/curse/ability_reduction/
 *    hp_max_reduction, SELECTION_REMOVERS, store writes) →
 *    automation/handlers/spells/greaterRestorationHandler.test.js (verbatim owner)
 *  - triggerGreaterRestoration was DELETED (#1370 dead export); the spell bar
 *    dispatches greater_restoration straight to the handler.
 * This lane performs ZERO runtime-store writes; no clocks (Instantaneous on disk).
 *
 * Over-mock check: vi.mock of the automation barrel is the correct boundary —
 * the barrel re-exports 200+ handlers; this lane's contract IS the call tuple
 * into its sole dependency.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { confirmGreaterRestoration } from './greaterRestorationService.js';
import { applyGreaterRestorationEffect } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    applyGreaterRestorationEffect: vi.fn(),
}));

const campaignName = 'TestCampaign';
const mapName = 'testMap';
const playerStats = { name: 'Cleric', proficiency: 4 };
const action = { name: 'Greater Restoration', automation: { type: 'greater_restoration', range: 'Touch' }, spell: { name: 'Greater Restoration', level: 5 } };
const result = { targetName: 'Cleric', selections: [{ type: 'condition', condition: 'petrified' }] };

describe('greaterRestorationService', () => {
    let errorSpy;
    beforeEach(() => {
        vi.resetAllMocks();
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('passes the 5-arg tuple through to applyGreaterRestorationEffect and returns its result; handler null passes through unlogged', async () => {
        const sentinel = { type: 'popup', payload: { type: 'automation_info', name: 'Greater Restoration', description: 'Cleric: petrified condition' } };
        applyGreaterRestorationEffect.mockResolvedValue(sentinel);

        const applied = await confirmGreaterRestoration(action, playerStats, campaignName, mapName, result);

        expect(applyGreaterRestorationEffect).toHaveBeenCalledTimes(1);
        expect(applyGreaterRestorationEffect).toHaveBeenCalledWith(action, playerStats, campaignName, mapName, result);
        expect(applied).toBe(sentinel);

        // handler nulls on missing targetName (greaterRestorationHandler.js) — must not log or transform
        applyGreaterRestorationEffect.mockResolvedValue(null);
        const nullPass = await confirmGreaterRestoration(action, playerStats, campaignName, mapName, null);
        expect(nullPass).toBeNull();
        expect(errorSpy).not.toHaveBeenCalled();
    });

    it('applyGreaterRestorationEffect rejection: identical Error + exact prefix logged, null returned', async () => {
        const err = new Error('Store write failed');
        applyGreaterRestorationEffect.mockRejectedValue(err);

        const applied = await confirmGreaterRestoration(action, playerStats, campaignName, mapName, result);

        expect(applied).toBeNull();
        expect(errorSpy).toHaveBeenCalledWith('[greaterRestoration] Failed to apply Greater Restoration effect:', err);
    });
});
