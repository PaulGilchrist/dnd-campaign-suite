// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// CLA-200 regression — row-activation modal flow at the service level.
// A clickable Special Actions "Inspiring Smite:" row (verbatim disk shape from
// public/data/2024/classes.json, Oath of Glory lv3) dispatches through the REAL
// executeHandler → HANDLER_MAP lane (type 'post_cast_inspiring_smite' resolves
// directly, no fingerprint needed) into the REAL inspiringSmiteHandler, which
// opens the InspiringSmiteModal via the 'inspiring-smite-pending' window event
// when the Divine Smite gate is live — friendly popup otherwise. The row was
// previously inert: the type was missing from INTERACTIVE_HANDLER_TYPES (the
// regression test 1 below pins).
//
// ── Seam map (pair: sacredWeaponRowActivation.test.js #2001, which pins the
// fingerprint-delegation lane for 'temp_buff' + 'sacred_weapon' instead) ──
// Shared spine with the pair: mocked runtime-state/range/maps/log services;
// campaign test-campaign; Channel Divinity is spent only at modal confirm,
// never at row click (here: zero writes on the refusal path).
// Non-overlap honored:
//   • Handler gate/roll/target internals → inspiringSmiteHandler.test.js
//   • Once-per-cast token latch          → inspiringSmiteLatch.test.js
//   • Interactive bucket table           → automationService.interactive.test.js
//   • Modal consumer side                → CharActions.events.test.jsx,
//                                           InspiringSmiteModal.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(),
    rangeToFeet: vi.fn(() => 30),
}));

vi.mock('../../rules/combat/rangeCheck.js', () => ({
    isWithinRange: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../maps/mapsService.js', () => ({
    loadMapData: vi.fn().mockResolvedValue(null),
}));

// W13=A refusal rows (refusalLog.js) ride logService — mocked for call capture.
vi.mock('../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

// Capture CustomEvents dispatched by the handler
const dispatchedEvents = {};
const originalDispatch = window.dispatchEvent.bind(window);
window.dispatchEvent = vi.fn((event) => {
    dispatchedEvents[event.type] = event;
    return originalDispatch(event);
});

// ── Imports ─────────────────────────────────────────────────────

import { executeHandler } from './index.js';
import { isInteractiveAutomation } from '../combat/automation/automationService.js';
import * as useRuntimeState from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../ui/logService.js';

const campaignName = 'test-campaign';
const playerName = 'TestPaladin';

// Exact row entry shape rendered by CharSpecialActions for a subclass major:
// rules-helpers.mergeAutomationSpecialActions wraps the collector info object
// as { name, description, automation: info, hasAutomation } — and the info for
// post_cast_inspiring_smite carries { type, name, range, casting_time } but NO
// nested automation key (CLA-213 shape note).
function makeRowEntry() {
    return {
        name: 'Inspiring Smite',
        description: '…',
        hasAutomation: true,
        automation: {
            type: 'post_cast_inspiring_smite',
            name: 'Inspiring Smite',
            range: '30 ft',
            casting_time: 'passive',
            hasAutomation: true,
        },
    };
}

function makePlayerStats() {
    return {
        name: playerName,
        level: 20,
        automation: { passives: [] },
        class: { class_levels: [{ level: 20, channel_divinity: 3 }] },
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    // Clear captured events from previous tests (capture map persists)
    for (const key of Object.keys(dispatchedEvents)) delete dispatchedEvents[key];
    useRuntimeState.getRuntimeValue.mockImplementation((key, prop) => {
        if (key === 'campaign' && prop === 'lastAttack') {
            return { attackName: 'Divine Smite', attackerName: playerName };
        }
        if (key === playerName && prop === 'channelDivinityCharges') return 3;
        if (key === playerName && prop === 'selectedAllies') return [playerName, 'AllyOne', 'AllyTwo'];
        return undefined;
    });
});

describe('Inspiring Smite row activation → modal dispatch (CLA-200)', () => {
    it('the row is interactive (passes the CharSpecialActions clickable gate)', () => {
        expect(isInteractiveAutomation(makeRowEntry())).toBe(true);
    });

    it('row click dispatches inspiring-smite-pending with roll, targets and charges', async () => {
        const result = await executeHandler(makeRowEntry(), makePlayerStats(), campaignName, null);

        // Handler dispatches the modal and returns null (the modal consumes the rest)
        expect(result).toBeNull();
        const event = dispatchedEvents['inspiring-smite-pending'];
        expect(event).toBeDefined();
        // Authored pool is 2d8 + paladin level (lv20) → rolled total ∈ [22, 36]
        expect(event.detail.roll).toBe('2d8 + 20');
        expect(event.detail.tempHp).toBeGreaterThanOrEqual(22);
        expect(event.detail.tempHp).toBeLessThanOrEqual(36);
        expect(event.detail.channelDivinityCharges).toBe(3);
        const names = event.detail.creatureTargets.map(t => t.name);
        expect(names).toContain(playerName);
        expect(names).toContain('AllyOne');
        expect(names).toContain('AllyTwo');
    });

    it('row click after a non-Divine-Smite cast shows a friendly popup and opens no modal', async () => {
        // Gate sub-condition: the last attack exists and is by this player, but
        // it is a different spell. (The sibling handler test pins the
        // no-lastAttack and wrong-attacker variants of the same gate.)
        useRuntimeState.getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'lastAttack') {
                return { attackName: 'Fire Bolt', attackerName: playerName };
            }
            if (key === playerName && prop === 'channelDivinityCharges') return 3;
            return undefined;
        });

        const result = await executeHandler(makeRowEntry(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Divine Smite');
        expect(dispatchedEvents['inspiring-smite-pending']).toBeUndefined();
    });

    it('row click with zero Channel Divinity charges refuses: popup, one W13=A log row, zero writes', async () => {
        useRuntimeState.getRuntimeValue.mockImplementation((key, prop) => {
            if (key === 'campaign' && prop === 'lastAttack') {
                return { attackName: 'Divine Smite', attackerName: playerName };
            }
            if (key === playerName && prop === 'channelDivinityCharges') return 0;
            return undefined;
        });

        const result = await executeHandler(makeRowEntry(), makePlayerStats(), campaignName, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toContain('Channel Divinity');
        expect(dispatchedEvents['inspiring-smite-pending']).toBeUndefined();
        // Zero spend: the refusal path writes nothing to the runtime store.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        // W13=A (owner ruling 2026-11-30): table-visible refusal row — exactly
        // one line naming character + reason, nothing spent.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
            type: 'automation',
            automationType: 'inspiring_smite_refused',
            reason: 'no_channel_divinity_charges',
            characterName: playerName,
            abilityName: 'Inspiring Smite',
            description: 'Inspiring Smite refused: no Channel Divinity charges remaining. Nothing spent.',
        }));
    });
});