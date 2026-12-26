// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-366 regression: Trickster's Transposition swap was popup-only inert —
// the row must be gated on the Invoke Duplicity create_illusion buff
// (refusal popup + tricksters_transposition_refused fleet log when absent —
// W13=A BATCH 2 conversion of the old hand-rolled 'transposition_refused' row)
// and a confirmed swap must persist a teleport_swap_with_illusion te mirror +
// ability_use log (CLA-357 telekinetic_movement model).
// Ownership: the plain/shadow/moonlight main lane lives in
// tempTeleportHandler.test.js; the modal handoff lives in TeleportModal.test.jsx
// and combatStanceHandler.cla366-duplicity-handoff.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { handle, confirmTeleport } from './tempTeleportHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(() => 3),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 13),
    createSaveListener: vi.fn(() => ({ promptId: 'test-id' })),
}));

vi.mock('../../common/targetResolver.js', () => ({
    resolveTarget: vi.fn(async () => ({ target: { name: 'Goblin' } })),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../rules/effects/expirationQueue.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../combat/conditions/targetEffectDefinitions.js', () => ({
    registerTargetEffect: vi.fn(),
    getEffectDefinition: vi.fn(() => ({ effect: 'teleport_swap_with_illusion' })),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';

const CAMPAIGN_NAME = 'test-campaign';
const PLAYER_NAME = 'War_Cleric';

const makeAction = (auto = {}) => ({
    name: "Trickster's Transposition",
    description: 'Swap places with your illusion.',
    automation: {
        type: 'temp_buff',
        effect: 'teleport_swap_with_illusion',
        action: 'bonus_action',
        distance: '30 ft',
        casting_time: '1 bonus action',
        ...auto,
    },
});

const makePlayerStats = (overrides = {}) => ({
    name: PLAYER_NAME,
    level: 6,
    proficiency: 3,
    abilities: [{ name: 'Wisdom', bonus: 3 }],
    automation: { passives: [] },
    ...overrides,
});

const setupBuffs = (buffs) => {
    getRuntimeValue.mockImplementation((name, key) => {
        if (name === PLAYER_NAME && key === 'activeBuffs') return buffs;
        return null;
    });
};

describe("CLA-366 Trickster's Transposition", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
    });

    describe('handle — illusion-active gate', () => {
        // Strict table over the two absent-illusion shapes: an empty
        // activeBuffs list and the never-written null default (the
        // Array.isArray normalization leg of isIllusionActive).
        it.each([
            ['an empty activeBuffs list', []],
            ['a null activeBuffs store', null],
        ])('refuses with popup + tricksters_transposition_refused log when %s', async (_label, buffs) => {
            setupBuffs(buffs);
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'test-map');

            // Byte-identical refusal popup (W13=A converts the ROW, not the popup).
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: "Trickster's Transposition",
                    automationType: 'temp_buff',
                    description: "Trickster's Transposition: Your Invoke Duplicity illusion is not active — there is no illusion to swap places with.",
                    automation: action.automation,
                },
            });
            // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804
            // fleet idiom): machine `reason` + abilityName + 'Nothing spent.';
            // automationType follows the <feature-slug>_refused law (the old
            // hand-rolled 'transposition_refused' abbreviation is gone).
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(
                CAMPAIGN_NAME,
                expect.objectContaining({
                    type: 'automation',
                    automationType: 'tricksters_transposition_refused',
                    reason: 'illusion_not_active',
                    characterName: PLAYER_NAME,
                    abilityName: "Trickster's Transposition",
                    description: "Trickster's Transposition refused: your Invoke Duplicity illusion is not active — there is no illusion to swap places with. Nothing spent.",
                }),
            );
            // Nothing spent — the refusal sits before the modal/spend.
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });

        it('opens the teleport swap modal while the create_illusion buff is active', async () => {
            setupBuffs([{ name: 'Invoke Duplicity', effect: 'create_illusion', duration: '1_minute' }]);
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, 'test-map');

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('teleport');
            expect(result.payload.action).toBe(action);
            expect(addEntry).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
        });
    });

    describe('confirmTeleport — swap persist + log', () => {
        // One parameterized table over both swap faces (plain swap + the
        // move-the-illusion variant): the exact te mirror shape, the single
        // ability_use row, and the byte-identical popup with the resolved
        // numeric distance (the authored '30 ft' token never leaks raw).
        it.each([
            ['a plain swap', {}, false,
                "Trickster's Transposition: Swapped places with your illusion (up to 30 feet).",
                'swapping places with their Invoke Duplicity illusion'],
            ['the move-the-illusion variant', { moveIllusion: true }, true,
                "Trickster's Transposition: Moved your Invoke Duplicity illusion up to 30 feet and swapped places with it.",
                'move their Invoke Duplicity illusion up to 30 feet and swap places'],
        ])('persists the te mirror + ability_use row and returns the popup for %s', async (_label, auto, movedIllusion, popupDescription, logFragment) => {
            const action = makeAction(auto);

            const result = await confirmTeleport(action, makePlayerStats(), CAMPAIGN_NAME, false);

            // The full te mirror shape — the swap was popup-only inert before
            // this: the state mirror + log ARE the behavior (CLA-357 model).
            expect(registerTargetEffect).toHaveBeenCalledWith(
                CAMPAIGN_NAME,
                PLAYER_NAME,
                'teleport_swap_with_illusion',
                "Trickster's Transposition",
                {
                    value: 30,
                    swappedDistanceFt: 30,
                    movedIllusion,
                    duration: 'instant',
                },
            );
            // Exactly one log row — the ability_use cast row, never a double.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(
                CAMPAIGN_NAME,
                expect.objectContaining({
                    type: 'ability_use',
                    characterName: PLAYER_NAME,
                    abilityName: "Trickster's Transposition",
                    description: expect.stringContaining(logFragment),
                }),
            );
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: "Trickster's Transposition",
                    automationType: 'temp_buff',
                    description: popupDescription,
                    automation: action.automation,
                },
            });
        });
    });
});