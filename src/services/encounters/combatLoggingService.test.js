// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Lane: combatLoggingService.js — service-side log entry PRODUCTION bytes only.
// UI consumers (initiative handlers, CharConditions, LogEntryRendering #885, LogRoll #887)
// own call-site args + rendering and mock this service; exact entry bytes live ONLY here.
// Cites: #829/#1007 exact full-object entries, #934 campaign pinned every write,
// #951 one-write-exact, #1010 exact transport tuple, #903 it.each tables,
// #1065 interpolation-defect honesty, #1075 concentration-label defect pin,
// zero-network (addEntry fully mocked).
//
// 2026-12-11 pass:
//   - rejection guards: 6 per-logger it.each rows -> ONE consolidated test (all loggers
//     share the one .catch contract; a logger that loses its catch rejects the Promise.all)
//   - CLA-209 row: [8, 14] -> [8, 14, 10] so total=max kills take-first, take-last AND
//     take-min (the old 2-dice order left take-last surviving — old comment overclaimed)
//   - kept: 13 exact-byte rows — every branch covered (scalar vs array roll, spellName
//     absent, default vs explicit mode, nat20 vs nat1 flags) — each pinning the exact
//     one-write (campaign, entry) tuple
//
// 2026-12-15 deletion pass (owner item-8 sanction, backlog run2#2629):
//   - logInitiativeRoll / logHpChange / logNpcThreshold DELETED from the service
//     (zero production callers — npcCombatService.js carries its own local logger
//     that POSTs directly, bypassing addEntry); their 6 it.each rows retired and
//     their entries removed from the consolidated rejection test
//   - 7 exact-byte rows remain: logConditionEvent ×2, logConcentrationSave ×3
//     (incl. the #1075 honest-label pin), logConditionSave ×2 (incl. CLA-209)
//
// 2026-12-25 trim pass:
//   - B6-7 describe consolidated into the exact-byte it.each (12 -> 11 tests):
//     'disadvantage takes LOWER' and 'normal takes FIRST' rows now assert the
//     FULL entry (stronger than the old mode+total pair); 'explicit advantage
//     takes HIGHER' REMOVED as redundant — CLA-209 already drives the same
//     computeFinalRoll('advantage') path (only the resolvedMode derivation
//     differs, and the length-derived branch is covered by CLA-209 + scalar)
//   - corrupt-roll honesty test kept verbatim (no-fabricated-total guard)
import { describe, it, expect, vi, afterEach } from 'vitest';

const mockGuid = 'test-guid-1234';
vi.mock('../ui/utils.js', () => ({
    default: {
        guid: vi.fn(() => mockGuid),
    },
}));

const mockAddEntry = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../ui/logService.js', () => ({
    addEntry: mockAddEntry,
}));

import {
    logConditionEvent,
    logConcentrationSave,
    logConditionSave,
} from './combatLoggingService.js';

const campaignName = 'Dragonfall';

afterEach(() => {
    vi.clearAllMocks(); // clears call history; the rejection test consumes all its queued Once values
});

// Every write must be exactly ONE addEntry(campaignName, exactEntry) call (#934/#951/#1010).
function postedCall() {
    expect(mockAddEntry).toHaveBeenCalledTimes(1);
    return mockAddEntry.mock.calls[0];
}

describe('entry production', () => {
    it.each([
        {
            title: 'logConditionEvent (add with dc/ability)',
            invoke: () => logConditionEvent({ campaignName, action: 'add', creatureName: 'Orc', conditionLabel: 'charmed', dc: 12, ability: 'CHA' }),
            expected: {
                type: 'condition',
                action: 'add',
                characterName: 'Orc',
                condition: 'charmed',
                dc: 12,
                ability: 'CHA',
                timestamp: expect.any(Number),
                id: mockGuid,
            },
        },
        {
            title: 'logConditionEvent (remove without dc/ability)',
            invoke: () => logConditionEvent({ campaignName, action: 'remove', creatureName: 'Goblin', conditionLabel: 'stunned' }),
            expected: {
                type: 'condition',
                action: 'remove',
                characterName: 'Goblin',
                condition: 'stunned',
                timestamp: expect.any(Number),
                id: mockGuid,
            },
        },
        {
            title: 'logConcentrationSave (success, default mode)',
            invoke: () => logConcentrationSave({ campaignName, creatureName: 'Gortha', roll: 14, bonus: 2, bonusDetail: '+2 DEX', spellName: 'Fireball', dc: 15, success: true }),
            expected: {
                type: 'roll',
                rollType: 'concentration-save',
                characterName: 'Gortha',
                name: 'Constitution',
                rolls: [14],
                mode: 'normal',
                total: 14,
                bonus: 2,
                bonusDetail: '+2 DEX',
                condition: 'Concentration: Fireball',
                dc: 15,
                success: true,
                timestamp: expect.any(Number),
                id: mockGuid,
            },
        },
        {
            title: 'logConcentrationSave (failure, custom mode)',
            invoke: () => logConcentrationSave({ campaignName, creatureName: 'Gortha', roll: 5, bonus: 3, bonusDetail: '+3 CON', spellName: 'Bless', dc: 12, success: false, mode: 'disadvantage' }),
            expected: {
                type: 'roll',
                rollType: 'concentration-save',
                characterName: 'Gortha',
                name: 'Constitution',
                rolls: [5],
                mode: 'disadvantage',
                total: 5,
                bonus: 3,
                bonusDetail: '+3 CON',
                condition: 'Concentration: Bless',
                dc: 12,
                success: false,
                timestamp: expect.any(Number),
                id: mockGuid,
            },
        },
        {
            // Defect pin FLIPPED (fix#337S #1075): combatLoggingService.js:30 now emits the
            // honest bare 'Concentration' label when spellName is omitted — never the literal
            // 'Concentration: undefined' prose.
            title: 'logConcentrationSave (missing spellName -> honest "Concentration")',
            invoke: () => logConcentrationSave({ campaignName, creatureName: 'Gortha', roll: 10, bonus: 2, bonusDetail: '+2 CON', dc: 15, success: true }),
            expected: {
                type: 'roll',
                rollType: 'concentration-save',
                characterName: 'Gortha',
                name: 'Constitution',
                rolls: [10],
                mode: 'normal',
                total: 10,
                bonus: 2,
                bonusDetail: '+2 CON',
                condition: 'Concentration',
                dc: 15,
                success: true,
                timestamp: expect.any(Number),
                id: mockGuid,
            },
        },
        {
            title: 'logConditionSave (scalar roll, normal mode)',
            invoke: () => logConditionSave({ campaignName, creatureName: 'Gortha', roll: 13, bonus: 3, bonusDetail: '+3 WIS', conditionLabel: 'poisoned', abilityLabel: 'Wisdom', dc: 14, success: true }),
            expected: {
                type: 'roll',
                rollType: 'condition-save',
                characterName: 'Gortha',
                name: 'Wisdom',
                rolls: [13],
                mode: 'normal',
                total: 13,
                bonus: 3,
                bonusDetail: '+3 WIS',
                condition: 'poisoned',
                dc: 14,
                success: true,
                timestamp: expect.any(Number),
                id: mockGuid,
            },
        },
        {
            // CLA-209: multi-dice array logs ALL dice, mode 'advantage', total = max.
            // Max in the MIDDLE ([8, 14, 10] -> 14) kills take-first, take-last AND
            // take-min implementations at once; any 2-dice order kills only two of three.
            // Also covers the EXPLICIT-mode 'advantage' path: both derive resolvedMode
            // differently but share computeFinalRoll('advantage') — one row is enough.
            title: 'logConditionSave (multi-dice advantage array, CLA-209)',
            invoke: () => logConditionSave({ campaignName, creatureName: 'Gortha', roll: [8, 14, 10], bonus: 3, bonusDetail: '+3 STR', conditionLabel: 'grappled', abilityLabel: 'Strength', dc: 13, success: true }),
            expected: {
                type: 'roll',
                rollType: 'condition-save',
                characterName: 'Gortha',
                name: 'Strength',
                rolls: [8, 14, 10],
                mode: 'advantage',
                total: 14,
                bonus: 3,
                bonusDetail: '+3 STR',
                condition: 'grappled',
                dc: 13,
                success: true,
                timestamp: expect.any(Number),
                id: mockGuid,
            },
        },
        {
            // B6-7: the mode-blind defect — the old shape derived the mode from the
            // array length and ALWAYS took Math.max, so a disadvantage stamp (two
            // dice, the LOWER die governing) logged the HIGHER die. An explicitly
            // declared mode now governs the selection (computeFinalRoll).
            title: "logConditionSave (explicit 'disadvantage' takes the LOWER die, B6-7)",
            invoke: () => logConditionSave({ campaignName, creatureName: 'Gortha', roll: [17, 5], bonus: 3, conditionLabel: 'poisoned', abilityLabel: 'Wisdom', dc: 14, success: false, mode: 'disadvantage' }),
            expected: {
                type: 'roll',
                rollType: 'condition-save',
                characterName: 'Gortha',
                name: 'Wisdom',
                rolls: [17, 5],
                mode: 'disadvantage',
                total: 5,
                bonus: 3,
                condition: 'poisoned',
                dc: 14,
                success: false,
                timestamp: expect.any(Number),
                id: mockGuid,
            },
        },
        {
            title: "logConditionSave (explicit 'normal' takes the FIRST die even with two stamped, B6-7)",
            invoke: () => logConditionSave({ campaignName, creatureName: 'Gortha', roll: [17, 5], bonus: 3, conditionLabel: 'poisoned', abilityLabel: 'Wisdom', dc: 14, success: true, mode: 'normal' }),
            expected: {
                type: 'roll',
                rollType: 'condition-save',
                characterName: 'Gortha',
                name: 'Wisdom',
                rolls: [17, 5],
                mode: 'normal',
                total: 17,
                bonus: 3,
                condition: 'poisoned',
                dc: 14,
                success: true,
                timestamp: expect.any(Number),
                id: mockGuid,
            },
        },
    ])('$title posts one campaign-pinned entry with exact bytes', ({ invoke, expected }) => {
        invoke();
        expect(postedCall()).toEqual([campaignName, expected]);
    });
});

describe('logConditionSave — corrupt roll honesty', () => {
    it('omits the total (never a fabricated 0) and logs loudly when the roll carries no honest d20', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            logConditionSave({ campaignName, creatureName: 'Gortha', roll: undefined, bonus: 3, conditionLabel: 'poisoned', abilityLabel: 'Wisdom', dc: 14, success: false });
            const [, entry] = postedCall();
            // The entry stands (the save happened) — the arithmetic is omitted,
            // not invented: computeFinalRoll's `|| 0` would launder the missing
            // die into a fabricated total of 0.
            expect(entry.total).toBeUndefined();
            expect(entry.mode).toBe('normal');
            expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('no honest d20'));
        } finally {
            consoleError.mockRestore();
        }
    });
});

describe('rejection guards', () => {
    // All three remaining loggers share ONE contract: a rejected addEntry must never
    // surface to the caller (resolves undefined) and must be logged loudly. One test
    // exercises all three .catch clauses; a logger that loses its catch rejects the
    // Promise.all and fails here.
    it('every logger resolves undefined and console.errors when addEntry rejects', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        for (let i = 0; i < 3; i += 1) mockAddEntry.mockRejectedValueOnce(new Error('network down'));
        try {
            const results = await Promise.all([
                logConditionEvent({ campaignName, action: 'add', creatureName: 'Orc', conditionLabel: 'charmed', dc: 12, ability: 'CHA' }),
                logConcentrationSave({ campaignName, creatureName: 'Gortha', roll: 14, bonus: 2, bonusDetail: '+2 CON', spellName: 'Fireball', dc: 15, success: true }),
                logConditionSave({ campaignName, creatureName: 'Gortha', roll: 13, bonus: 3, bonusDetail: '+3 WIS', conditionLabel: 'poisoned', abilityLabel: 'Wisdom', dc: 14, success: true }),
            ]);
            expect(results).toStrictEqual(Array(3).fill(undefined)); // swallowed, resolves undefined
            expect(mockAddEntry).toHaveBeenCalledTimes(3); // one attempt per logger — no retry storm
            expect(consoleError).toHaveBeenCalledTimes(3); // each rejection swallowed loudly, not silently
        } finally {
            consoleError.mockRestore();
        }
    });
});
