// @maintained-by-ai 2026-12-11
// Deterministic unit tests for the Oceanic Gift automation handler: pure control
// flow over fully-mocked runtime/log/combat boundaries. Pins the exact server-first
// runtime keys and full popup/log strings that form the stable contract consumed by
// the Wrath of the Sea lane and the modal wiring (tested separately at that layer
// in useCharActionsModalHandlers.oceanicGift.test.js / SecondaryTargetModals —
// both mock this module, so behavior is owned HERE only). refusalLog.js is
// deliberately NOT mocked: refusal rows run through the real helper into the
// mocked logService, pinning the W13=A fleet pattern end to end.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
}));

vi.mock('../../common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(),
    createSaveListener: vi.fn(() => ({ promptId: 'mock-p', promise: new Promise(() => {}) })),
}));

import { handle, confirmOceanicGift, clearOceanicGiftAllies } from './oceanicGiftHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { loadCombatSummary } from '../../../encounters/combatData.js';
import { buildSaveDc } from '../../common/savePrompt.js';

const campaignName = 'test-campaign';
const playerName = 'Maribelle';

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        level: 3,
        proficiency: 2,
        abilities: [{ name: 'Wisdom', bonus: 1 }],
        class: {
            class_levels: [{ level: 3, wild_shape: 2 }],
        },
        ...overrides,
    };
}

function makeAction(automation = {}) {
    return {
        name: 'Oceanic Gift',
        automation: {
            type: 'oceanic_gift',
            ...automation,
        },
    };
}

function makeAlly(overrides = {}) {
    return {
        name: 'AllyOne',
        type: 'player',
        ...overrides,
    };
}

function makeEnemy(overrides = {}) {
    return {
        name: 'Goblin',
        type: 'npc',
        ...overrides,
    };
}

// Router over getRuntimeValue so tests never depend on call order.
function mockRuntime(values = {}) {
    getRuntimeValue.mockImplementation((name, key) => values[`${name}.${key}`]);
}

function confirmArgs(overrides = {}) {
    return {
        action: makeAction(),
        playerStats: makePlayerStats(),
        campaignName,
        selectedAllyName: 'AllyOne',
        spellSaveDc: 13,
        wisMod: 1,
        doubleEmanation: false,
        ...overrides,
    };
}

describe('oceanicGiftHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('handle', () => {
        // Both cost/pluralization variants of the activation-seam refusal, each with
        // the full popup payload + W13=A refusal row + zero-spend assertions.
        it.each([
            { doubleEmanation: false, uses: 0, required: 1, unit: 'use' },
            { doubleEmanation: true, uses: 1, required: 2, unit: 'uses' },
        ])('blocks activation with popup + refusal row, spending nothing (cost $required, $unit)', async ({ doubleEmanation, uses, required, unit }) => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: uses });

            const action = makeAction({ doubleEmanation });
            const result = await handle(action, makePlayerStats(), campaignName);

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Oceanic Gift',
                    description: `Oceanic Gift: Not enough Wild Shape uses remaining. ${required} ${unit} required.`,
                    // The refusal popup echoes the action's automation object verbatim.
                    automation: action.automation,
                },
            });
            expect(loadCombatSummary).not.toHaveBeenCalled();
            expect(buildSaveDc).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=A (owner ruling 2026-11-30): table-visible refusal row, zero spend.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'oceanic_gift_refused',
                reason: 'not_enough_wild_shape_uses',
                characterName: playerName,
                abilityName: 'Oceanic Gift',
                description: `Oceanic Gift refused: not enough Wild Shape uses remaining (${required} ${unit} required). Nothing spent.`,
            }));
        });

        it('returns the oceanicGiftTarget modal with the full strict payload, filtering allies only', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: 3 });
            loadCombatSummary.mockResolvedValue({
                creatures: [
                    { name: playerName, type: 'player' },
                    makeAlly(),
                    makeAlly({ name: 'AllyTwo' }),
                    makeEnemy(),
                    makeEnemy({ name: 'Orc' }),
                ],
            });
            buildSaveDc.mockReturnValue(17);

            const stats = makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: 3 }] });
            const result = await handle(makeAction(), stats, campaignName);

            expect(result.type).toBe('modal');
            expect(result.modalName).toBe('oceanicGiftTarget');
            expect(buildSaveDc).toHaveBeenCalledWith({ type: 'oceanic_gift' }, stats);
            expect(result.payload).toEqual({
                action: makeAction(),
                playerStats: stats,
                campaignName,
                creatureTargets: [makeAlly(), makeAlly({ name: 'AllyTwo' })],
                spellSaveDc: 17,
                wisMod: 3,
                doubleEmanation: false,
                cost: 1,
                availableUses: 3,
            });
        });

        it('returns an empty target list when combatSummary is null or has no creatures', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: 2 });
            buildSaveDc.mockReturnValue(13);

            loadCombatSummary.mockResolvedValue(null);
            const nullResult = await handle(makeAction(), makePlayerStats(), campaignName);
            expect(nullResult.type).toBe('modal');
            expect(nullResult.payload.creatureTargets).toEqual([]);

            loadCombatSummary.mockResolvedValue({});
            const emptyResult = await handle(makeAction(), makePlayerStats(), campaignName);
            expect(emptyResult.payload.creatureTargets).toEqual([]);
        });

        it('falls back to class_levels wild_shape when the runtime value is undefined or null', async () => {
            loadCombatSummary.mockResolvedValue({ creatures: [] });
            buildSaveDc.mockReturnValue(13);

            mockRuntime({});
            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('modal');
            expect(result.payload.availableUses).toBe(2);

            mockRuntime({ [`${playerName}.wildShapeUses`]: null });
            const nullResult = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(nullResult.type).toBe('modal');
            expect(nullResult.payload.availableUses).toBe(2);
        });

        it.each([
            { doubleEmanation: false, uses: 1 },
            { doubleEmanation: true, uses: 2 },
        ])('allows activation when uses exactly equal cost and round-trips the double flag (double=$doubleEmanation)', async ({ doubleEmanation, uses }) => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: uses });
            loadCombatSummary.mockResolvedValue({ creatures: [makeAlly()] });
            buildSaveDc.mockReturnValue(13);

            const result = await handle(makeAction({ doubleEmanation }), makePlayerStats(), campaignName);

            expect(result.type).toBe('modal');
            expect(result.payload.cost).toBe(uses);
            expect(result.payload.availableUses).toBe(uses);
            expect(result.payload.doubleEmanation).toBe(doubleEmanation);
        });

        it('uses Wisdom bonus from abilities and falls back to 1 when the ability is missing', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: 2 });
            loadCombatSummary.mockResolvedValue({ creatures: [] });
            buildSaveDc.mockReturnValue(13);

            const withWis = await handle(makeAction(), makePlayerStats({ abilities: [{ name: 'Wisdom', bonus: 5 }] }), campaignName);
            expect(withWis.payload.wisMod).toBe(5);

            const withoutWis = await handle(makeAction(), { name: playerName }, campaignName);
            expect(withoutWis.payload.wisMod).toBe(1);
        });

        // fixpass⚠#573 follow-on (NaN-GATE family, HANDLE-seam mirror — sibling
        // canon: naturesSanctuaryHandler.js:62-83 gates its handle read the same
        // way): a corrupt non-numeric wildShapeUses bucket coerces to NaN through
        // Number(), and `NaN < cost` is FALSE — pre-fix the bucket sailed the
        // cost check and the modal opened with `availableUses: NaN` (a DISPLAY
        // leak; the confirm write choke point is gated, so no corrupt WRITE
        // lands). The guard refuses with this seam's own cost-gate popup: loud
        // console.error, ZERO writes, NO refusal-log row (a corrupt store is NOT
        // a uses-exhausted row — contrast the refusal test above, which logs
        // one). Finiteness, not typeof. Mutant-discriminating: removing the
        // guard lands the NaN modal payload and swaps the popup away.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses loudly with the cost-gate popup when wildShapeUses is %s', async (_label, uses) => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: uses });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await handle(makeAction(), makePlayerStats(), campaignName);

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Oceanic Gift',
                        description: 'Oceanic Gift: Not enough Wild Shape uses remaining. 1 use required.',
                        automation: { type: 'oceanic_gift' },
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[oceanicGiftHandler] Refusing activation — stored wildShapeUses is not a finite number:',
                    playerName,
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                // The gate precedes the combat-summary load: no modal, no NaN payload.
                expect(loadCombatSummary).not.toHaveBeenCalled();
                expect(buildSaveDc).not.toHaveBeenCalled();
                // A corrupt store is NOT a uses-exhausted row — no campaign-log row.
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // The guard checks FINITENESS, not typeof — '2' coerces finite and must
        // ride the historical modal path exactly (no over-refusal).
        it('finite coercion faces are untouched: a numeric-string wildShapeUses still opens the modal with availableUses 2', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: '2' });
            loadCombatSummary.mockResolvedValue({ creatures: [makeAlly()] });
            buildSaveDc.mockReturnValue(13);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('modal');
            expect(result.payload.availableUses).toBe(2);
        });
    });

    describe('confirmOceanicGift', () => {
        it('single variant: spends 1 use, writes exactly the four ally wrath keys, and pops the grant message', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: 3 });

            const result = await confirmOceanicGift(confirmArgs({ spellSaveDc: 14, wisMod: 2 }));

            expect(setRuntimeValue.mock.calls).toEqual([
                [playerName, 'wildShapeUses', 2, campaignName],
                ['AllyOne', 'wrathOfTheSeaActive', true, campaignName],
                ['AllyOne', 'wrathOfTheSeaDc', 14, campaignName],
                ['AllyOne', 'wrathOfTheSeaWisMod', 2, campaignName],
                ['AllyOne', 'wrathOfTheSeaSource', playerName, campaignName],
            ]);
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Oceanic Gift',
                description: 'Maribelle used Oceanic Gift to grant Wrath of the Sea to AllyOne.',
                timestamp: expect.any(Number),
            });
            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Oceanic Gift',
                    automationType: 'oceanic_gift',
                    description: 'Oceanic Gift — Wrath of the Sea granted to AllyOne. ',
                    automation: { type: 'oceanic_gift' },
                },
            });
        });

        // run2#2449 face (a) fix (2026-12-17): the confirm seam now reads
        // `?? maxWS` — the sibling canon. Both production faces of the unset
        // counter are spent from the class-derived max, never from 0 into -1:
        // null = rest re-arm (restRules nulls SHORT_REST_RESOURCES), undefined =
        // never stamped (no lane writes an initial wildShapeUses).
        // Mutant-discriminating: reverting `?? maxWS` to `?? 0` spends -1.
        it.each([
            { label: 'null (rest re-arm)', stored: null },
            { label: 'undefined (never stamped)', stored: undefined },
        ])('spends an unset wildShapeUses — $label — from the class max at the confirm seam', async ({ stored }) => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: stored });

            await confirmOceanicGift(confirmArgs());

            // maxWS = 2 (class_levels lv3 wild_shape: 2), cost 1 → 1.
            expect(setRuntimeValue.mock.calls[0]).toEqual([playerName, 'wildShapeUses', 1, campaignName]);
        });

        // run2#2449 face (b) fix (2026-12-17): the SINGLE variant now re-checks
        // cost at the confirm seam, mirroring the double variant's existing
        // check. A counter that dropped below cost between handle and confirm
        // (a concurrent spend lane on this character's key) is refused with
        // popup + W13=A row and spends nothing — pre-fix this spent 0-1 = -1.
        // Mutant-discriminating: removing the re-check makes the spend -1 and
        // skips the refusal popup + row.
        it('single variant: refuses with popup + refusal row and spends nothing when the counter dropped below cost at confirm', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: 0 });

            const result = await confirmOceanicGift(confirmArgs());

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Oceanic Gift',
                    description: 'Oceanic Gift: Not enough Wild Shape uses remaining. 1 use required.',
                    automation: { type: 'oceanic_gift' },
                },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'oceanic_gift_refused',
                reason: 'not_enough_wild_shape_uses',
                characterName: playerName,
                abilityName: 'Oceanic Gift',
                description: 'Oceanic Gift refused: not enough Wild Shape uses remaining (1 use required). Nothing spent.',
            }));
        });

        // fixpass⚠#569 follow-on 1 (NaN-GATE family PART 2(3) idiom,
        // naturesSanctuaryHandler.js:232 / wrathOfTheSeaHandler.js:70 templates):
        // a corrupt non-numeric wildShapeUses bucket coerces to NaN through
        // Number(), and `NaN < cost` is FALSE — pre-fix the bucket sailed the
        // cost check and the spend wrote NaN−cost straight into the runtime
        // store (plus the ally wrath keys behind it). The guard refuses with
        // this seam's own cost-gate popup: loud console.error, ZERO writes,
        // NO refusal-log row (a corrupt store is NOT a uses-exhausted row —
        // contrast the refusal tests above, which log one). Finiteness, not
        // typeof. Mutant-discriminating: removing the guard lands the NaN
        // write and swaps the popup for the grant message.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('refuses loudly with zero writes when wildShapeUses is %s', async (_label, uses) => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: uses });
            const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            try {
                const result = await confirmOceanicGift(confirmArgs());

                expect(result).toEqual({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: 'Oceanic Gift',
                        description: 'Oceanic Gift: Not enough Wild Shape uses remaining. 1 use required.',
                        automation: { type: 'oceanic_gift' },
                    },
                });
                expect(consoleErrorSpy).toHaveBeenCalledWith(
                    '[oceanicGiftHandler] Refusing Wild Shape spend — stored wildShapeUses is not a finite number:',
                    playerName,
                );
                expect(setRuntimeValue).not.toHaveBeenCalled();
                // A corrupt store is NOT a uses-exhausted row — no campaign-log row.
                expect(addEntry).not.toHaveBeenCalled();
            } finally {
                consoleErrorSpy.mockRestore();
            }
        });

        // The guard checks FINITENESS, not typeof — '2' coerces finite and must
        // ride the historical spend path exactly (no over-refusal).
        it('finite coercion faces are untouched: a numeric-string wildShapeUses still spends 1', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: '2' });

            await confirmOceanicGift(confirmArgs());

            expect(setRuntimeValue.mock.calls[0]).toEqual([playerName, 'wildShapeUses', 1, campaignName]);
        });

        it.each([null, ''])('skips ally grants and the log when selectedAllyName is %s', async (selectedAllyName) => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: 2 });

            const result = await confirmOceanicGift(confirmArgs({ selectedAllyName }));

            expect(setRuntimeValue.mock.calls).toEqual([
                [playerName, 'wildShapeUses', 1, campaignName],
            ]);
            expect(addEntry).not.toHaveBeenCalled();
            expect(result.payload.description).toBe('Oceanic Gift skipped.');
        });

        it('returns the popup even when addEntry rejects', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: 2 });
            addEntry.mockRejectedValueOnce(new Error('log error'));

            const result = await confirmOceanicGift(confirmArgs());

            expect(result.payload.description).toContain('Wrath of the Sea granted to AllyOne');
            expect(setRuntimeValue).toHaveBeenCalledWith('AllyOne', 'wrathOfTheSeaActive', true, campaignName);
        });

        it('double variant (CLA-240): blocks with popup + refusal row and spends nothing when only 1 use remains', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: 1 });

            const result = await confirmOceanicGift(confirmArgs({ doubleEmanation: true, spellSaveDc: 17, wisMod: 3 }));

            expect(result).toEqual({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: 'Oceanic Gift',
                    description: 'Oceanic Gift: Not enough Wild Shape uses remaining. 2 uses required.',
                    automation: { type: 'oceanic_gift' },
                },
            });
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // W13=A: the confirm-seam block also lands its refusal row.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'oceanic_gift_refused',
                reason: 'not_enough_wild_shape_uses',
                characterName: playerName,
                abilityName: 'Oceanic Gift',
                description: 'Oceanic Gift refused: not enough Wild Shape uses remaining (2 uses required). Nothing spent.',
            }));
        });

        it('double variant (CLA-240): spends 2 uses, grants druid and ally in full, and logs both entries', async () => {
            mockRuntime({ [`${playerName}.wildShapeUses`]: 2 });

            const result = await confirmOceanicGift(confirmArgs({
                action: makeAction({ doubleEmanation: true }),
                doubleEmanation: true,
                spellSaveDc: 17,
                wisMod: 3,
            }));

            expect(setRuntimeValue.mock.calls).toEqual([
                [playerName, 'wildShapeUses', 0, campaignName],
                ['AllyOne', 'wrathOfTheSeaActive', true, campaignName],
                ['AllyOne', 'wrathOfTheSeaDc', 17, campaignName],
                ['AllyOne', 'wrathOfTheSeaWisMod', 3, campaignName],
                ['AllyOne', 'wrathOfTheSeaSource', playerName, campaignName],
                [playerName, 'wrathOfTheSeaActive', true, campaignName],
                [playerName, 'wrathOfTheSeaDc', 17, campaignName],
                [playerName, 'wrathOfTheSeaWisMod', 3, campaignName],
            ]);
            expect(addEntry).toHaveBeenCalledTimes(2);
            expect(addEntry).toHaveBeenNthCalledWith(2, campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Oceanic Gift',
                description: 'Maribelle manifested Wrath of the Sea around both themselves and AllyOne.',
                timestamp: expect.any(Number),
            });
            expect(result.payload.description).toBe(
                'Oceanic Gift — Wrath of the Sea granted to AllyOne. You also gain the Emanation.'
            );
        });
    });

    describe('clearOceanicGiftAllies', () => {
        it('delegates a single null write of the oceanicGiftAllies key', () => {
            clearOceanicGiftAllies(playerName, campaignName);

            expect(setRuntimeValue.mock.calls).toEqual([
                [playerName, 'oceanicGiftAllies', null, campaignName],
            ]);
        });
    });
});
