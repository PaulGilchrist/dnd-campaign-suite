// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 12:11:07
/**
 * Unit tests for weaponMasteryChoiceHandler.js (2024 Weapon Master choice chooser).
 *
 * Seam note for the weaponMasteryHandler quint lanes: this chooser writes the
 * runtime key WEAPON_MASTER_KEY ('_Weapon_Master_chosenMastery'), consumed ONLY
 * by handle() itself on re-click. weaponMasteryHandler.js (the quint's subject)
 * resolves mastery via passives of type 'weapon_mastery_choice' (Graze lookup) —
 * a separate data path. The choice modal (WeaponMasteryChoiceModal) consumes
 * applyMasterySelection via index.js's applyWeaponMasteryChoice re-export; that
 * modal has its own suite which mocks this handler, so no overlap here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, applyMasterySelection, WEAPON_MASTER_KEY } from './weaponMasteryChoiceHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';

// ── Helpers ────────────────────────────────────────────────────

function makePlayerStats(overrides = {}) {
    return {
        name: 'Test Character',
        ...overrides,
    };
}

function makeAction(automation = {}) {
    return {
        automation: {
            type: 'weapon_mastery_choice',
            masteryProperties: ['Push', 'Topple', 'Sap'],
            ...automation,
        },
    };
}

const campaignName = 'test-campaign';

beforeEach(() => {
    vi.clearAllMocks();
});

// ── WEAPON_MASTER_KEY export ──────────────────────────────────

describe('WEAPON_MASTER_KEY', () => {
    it('is the exact runtime storage key', () => {
        // Exact-key pin: changing this orphans stored selections.
        expect(WEAPON_MASTER_KEY).toBe('_Weapon_Master_chosenMastery');
    });
});

// ── handle ─────────────────────────────────────────────────────

describe('handle', () => {
    it('returns a modal when no existing selection', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue(null);

        const action = makeAction();
        const ps = makePlayerStats();

        const result = await handle(action, ps, campaignName, null);

        expect(result).toEqual({
            type: 'modal',
            modalName: 'weaponMasteryChoice',
            payload: {
                action,
                playerStats: ps,
                campaignName,
                masteryProperties: ['Push', 'Topple', 'Sap'],
            },
        });
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('returns a modal with empty masteryProperties when auto has no masteryProperties', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue(null);

        const action = { automation: { type: 'weapon_mastery_choice' } };
        const ps = makePlayerStats();

        const result = await handle(action, ps, campaignName, null);

        expect(result).toEqual({
            type: 'modal',
            modalName: 'weaponMasteryChoice',
            payload: {
                action,
                playerStats: ps,
                campaignName,
                masteryProperties: [],
            },
        });
    });

    it('returns a modal when existing selection is not in masteryProperties', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue('Cleave');

        const action = makeAction();
        const ps = makePlayerStats();

        const result = await handle(action, ps, campaignName, null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('weaponMasteryChoice');
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
    });

    it('returns a popup when existing selection is in masteryProperties', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue('Push');

        const action = makeAction();
        const ps = makePlayerStats();

        const result = await handle(action, ps, campaignName, null);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Weapon Master',
                description: 'Mastery property: Push',
            },
        });
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name,
            WEAPON_MASTER_KEY,
            'Push',
            campaignName,
        );
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: ps.name,
            abilityName: 'Weapon Master - Mastery Property',
            description: 'Mastery property: Push (previously selected)',
        });
    });

    it('returns a popup even when addEntry rejects', async () => {
        useRuntimeState.getRuntimeValue.mockReturnValue('Push');
        logService.addEntry.mockRejectedValueOnce(new Error('log failed'));

        const action = makeAction();
        const ps = makePlayerStats();

        const result = await handle(action, ps, campaignName, null);

        expect(result.type).toBe('popup');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name,
            WEAPON_MASTER_KEY,
            'Push',
            campaignName,
        );
    });
});

// ── applyMasterySelection ──────────────────────────────────────

describe('applyMasterySelection', () => {
    it('stores the chosen mastery and returns a popup', async () => {
        const ps = makePlayerStats();

        const result = await applyMasterySelection('Topple', ps, campaignName);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Weapon Master',
                description: 'Mastery property set to: Topple. This will be applied to your next attack.',
            },
        });
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name,
            WEAPON_MASTER_KEY,
            'Topple',
            campaignName,
        );
        expect(logService.addEntry).toHaveBeenCalledWith(campaignName, {
            type: 'ability_use',
            characterName: ps.name,
            abilityName: 'Weapon Master - Mastery Property',
            description: 'Selected mastery property: Topple',
        });
    });

    it('returns null for any falsy masteryName without side effects', async () => {
        const ps = makePlayerStats();

        const falsyValues = ['', null, undefined, 0, false];

        for (const value of falsyValues) {
            vi.clearAllMocks();
            const result = await applyMasterySelection(value, ps, campaignName);
            expect(result).toBeNull();
            expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(logService.addEntry).not.toHaveBeenCalled();
        }
    });

    it('stores mastery and returns popup even when addEntry rejects', async () => {
        logService.addEntry.mockRejectedValueOnce(new Error('log failed'));
        const ps = makePlayerStats();

        const result = await applyMasterySelection('Sap', ps, campaignName);

        expect(result.type).toBe('popup');
        expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith(
            ps.name,
            WEAPON_MASTER_KEY,
            'Sap',
            campaignName,
        );
    });
});
