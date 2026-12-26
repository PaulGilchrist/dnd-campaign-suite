// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-138: confirm ARMS the latch at usesMax (never decrements at arm — arm-0 +
// cast-auth->0 was a dead free-cast). The discriminating pin: the custom-name
// test arms with stored=1 / usesMax=2 and demands the latch written AT 2. The
// spell row consumes the latch and honors the runtime no-Concentration choice
// stamped here (cast lane: spellPreparationService.cla138-fey-reinforcements).
// fixpass#842 NaN-GATE FENCE W (lanes 7+8): both lanes share readFreeCastCount —
// a PRESENT non-finite stored bucket is refused (loud console.error, zero
// writes, honest popup, no log row); an absent key keeps the rules-true
// auto.usesMax default. UI copy/stages: FeyReinforcementsModal.test.jsx.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { handle, confirmFeyReinforcement } from './feyReinforcementsHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve({})),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../ui/logService.js');

const campaignName = 'test-campaign';
const playerName = 'TestCharacter';

function makeAction(overrides = {}) {
    return {
        name: 'Fey Reinforcements',
        description: 'Cast Summon Fey without Material component.',
        automation: {
            type: 'fey_reinforcements',
            spell: 'Summon Fey',
            usesMax: 1,
            ...overrides.automation,
        },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        ...overrides,
    };
}

function mockFreeCastCount(value) {
    getRuntimeValue.mockImplementation((_name, key, _campaign) => {
        if (key.includes('_freeCastCount')) return value;
        return null;
    });
}

// The corrupt-bucket refusal shape (shared by both lanes — feyReinforcementsCorruptRefusal).
function expectCorruptRefusal(result, action) {
    expect(result).toEqual({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Fey Reinforcements',
            description: 'Fey Reinforcements could not be used — its stored _Fey_Reinforcements_freeCastCount counter is invalid. Nothing was spent.',
            automation: action.automation,
        },
    });
}

// ── handle ────────────────────────────────────────────────────────

describe('feyReinforcementsHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('handle', () => {
        it('opens the arm modal with the full payload when free casts remain', async () => {
            mockFreeCastCount(1);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result).toEqual({
                type: 'modal',
                modalName: 'feyReinforcements',
                payload: {
                    action: expect.objectContaining({ name: 'Fey Reinforcements' }),
                    playerStats: expect.objectContaining({ name: playerName }),
                    campaignName,
                    noConcentrationOption: true,
                },
            });
        });

        it('refuses with the exhaustion popup when no free casts remain', async () => {
            mockFreeCastCount(0);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Fey Reinforcements',
                    description: 'No free casts remaining. Finish a Long Rest to regain them.',
                    automation: makeAction().automation,
                },
            });
        });

        it('reads the free-cast bucket derived from the feature name', async () => {
            mockFreeCastCount(1);
            const action = makeAction({ name: 'Custom Fey Power' });

            await handle(action, makePlayerStats(), campaignName);

            expect(getRuntimeValue).toHaveBeenCalledWith(
                playerName,
                '_Custom_Fey_Power_freeCastCount',
                campaignName
            );
        });

        it('refuses with a full-shape popup, one console.error, and zero writes when the stored free-cast bucket is corrupt (NaN-GATE FENCE W lane 7)', async () => {
            // Validate-first (fixpass#842 census): 'abc' coerces to NaN through
            // Number(), `NaN <= 0` is FALSE — pre-fix the zero gate PASSED and
            // the modal opened over a corrupt counter. Finiteness, not typeof.
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockFreeCastCount('abc');
            const action = makeAction();

            const result = await handle(action, makePlayerStats(), campaignName);

            expectCorruptRefusal(result, action);
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    // ── confirmFeyReinforcement ────────────────────────────────────

    describe('confirmFeyReinforcement', () => {
        it.each([false, true])('arms the latch at usesMax, stamps noConcentration=%s, logs the arm and shows the armed popup (CLA-138)', async (skipConc) => {
            mockFreeCastCount(1);

            const result = await confirmFeyReinforcement(makeAction(), makePlayerStats(), campaignName, skipConc);

            // CLA-138: latch armed AT usesMax (never decremented at arm), then
            // the no-Concentration choice stamped for the spell row at cast time.
            expect(setRuntimeValue.mock.calls).toEqual([
                [playerName, '_Fey_Reinforcements_freeCastCount', 1, campaignName],
                [playerName, '_Fey_Reinforcements_noConcentration', skipConc, campaignName],
            ]);

            // One ability_use row per the automation logging convention.
            expect(addEntry).toHaveBeenCalledTimes(1);
            const row = addEntry.mock.calls[0][1];
            expect(row).toEqual(expect.objectContaining({
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Fey Reinforcements',
                spellName: 'Summon Fey',
            }));
            expect(row.note).toContain('no spell slot');
            expect(row.note).toContain('1 free cast available');
            if (skipConc) expect(row.note).toContain('Concentration skipped');

            // Armed popup: free-cast copy, no slot consumption; the
            // no-Concentration face appears only when checked; automation echoed
            // back unmodified (noConcentration is a runtime write, not cosmetics).
            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Fey Reinforcements');
            expect(result.payload.description).toContain('free cast armed');
            expect(result.payload.description).toContain('no spell slot will be consumed');
            expect(result.payload.automation.type).toBe('fey_reinforcements');
            expect(result.payload.automation.spell).toBe('Summon Fey');
            if (skipConc) {
                expect(result.payload.description).toContain('Concentration skipped');
                expect(result.payload.description).toContain('duration 1 minute');
            } else {
                expect(result.payload.description).not.toContain('Concentration skipped');
                expect(result.payload.description).not.toContain('duration 1 minute');
            }
            expect(result.payload.automation.noConcentration).toBeUndefined();
        });

        it('returns info popup and writes nothing when no free casts remain', async () => {
            mockFreeCastCount(0);

            const result = await confirmFeyReinforcement(makeAction(), makePlayerStats(), campaignName, false);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Fey Reinforcements',
                    description: 'No free casts remaining. Finish a Long Rest to regain them.',
                    automation: makeAction().automation,
                },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('derives keys from a custom feature name and arms AT usesMax over a lower stored bucket (CLA-138 discriminating pin)', async () => {
            // Stored bucket holds 1, automation demands usesMax 2 — the arm must
            // stamp the latch AT usesMax (never currentCount, never decremented).
            mockFreeCastCount(1);
            const action = makeAction({ name: 'Custom Fey Power', automation: { spell: 'Summon Greater Fey', usesMax: 2 } });

            const result = await confirmFeyReinforcement(action, makePlayerStats(), campaignName, false);

            expect(setRuntimeValue.mock.calls).toEqual([
                [playerName, '_Custom_Fey_Power_freeCastCount', 2, campaignName],
                [playerName, '_Custom_Fey_Power_noConcentration', false, campaignName],
            ]);
            expect(result.payload.description).toContain('Summon Greater Fey free cast armed');
            expect(result.payload.description).toContain('2 free casts available');
            expect(result.payload.automation.spell).toBe('Summon Greater Fey');
        });

        it('refuses with a full-shape popup, one console.error, and zero writes when the stored free-cast bucket is corrupt (NaN-GATE FENCE W lane 8)', async () => {
            // The confirm leg guards its OWN read of the same key — the arm
            // (latch stamp + noConcentration stamp) and the ability_use log row
            // must never run on a corrupt counter.
            const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockFreeCastCount('abc');
            const action = makeAction();

            const result = await confirmFeyReinforcement(action, makePlayerStats(), campaignName, false);

            expectCorruptRefusal(result, action);
            expect(consoleError).toHaveBeenCalledTimes(1);
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('flows the auto.usesMax default when the stored bucket is unset and arms from it (NaN-GATE FENCE W lane 8 unset pin)', async () => {
            // The key is genuinely absent — the rules-true auto.usesMax default
            // (1) flows through the gate and the arm stamps it. The UNSET
            // baseline the guard must never refuse.
            getRuntimeValue.mockReturnValue(null);

            const result = await confirmFeyReinforcement(makeAction(), makePlayerStats(), campaignName, false);

            expect(setRuntimeValue).toHaveBeenCalledWith(playerName, '_Fey_Reinforcements_freeCastCount', 1, campaignName);
            expect(result.type).toBe('popup');
            expect(result.payload.description).toContain('free cast armed');
        });
    });
});