// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerMaze } from './mazeService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

// Lane map (re-verified 2026-12-20, E2 wave):
// - mazeService.js is the SOLE producer of the automation.type:'maze' trigger
//   envelope in non-test src. Its only consumer chain is executeHandler's type
//   dispatch → mazeHandler.handle (reads action.name only), whose escape-check
//   rolls, targetEffect stamps (dc:20, concentration), storage reads/writes and
//   logs are covered by the sibling mazeHandler suites — NOT here.
// - This suite pins ONLY the envelope triggerMaze produces: name gate, slot
//   coercion tier, exact action shape, arg identity, result passthrough, and
//   the loud-refusal/catch behavior. Sibling spellCastService suites only MOCK
//   triggerMaze (caller-side routing + falsy-name guard), so nothing else
//   covers these rows.
// - Zero-store lane: mazeService imports only executeHandler (no
//   getRuntimeValue/setRuntimeValue/storage/localStorage) → no store fake.
//   Dice unreachable (no roll call) → no roll stub. No timers/Date.now → no
//   fake timers (no-clock policy clean).
// - Live caller triggerSpells.js:120 spreads { ...metaCtx, spellSaveDc }, but
//   the service IGNORES metaCtx.spellSaveDc: the DC coercion tier was removed
//   inert (E2 wave 2026-12-20, D1 follow-on #1 — its only consumer was the
//   envelope saveDc write feeding the buildSaveDc reader D1 removed). Row 1
//   feeds a caller DC to pin the ignore.

const POPUP = { type: 'popup', payload: { type: 'automation_info' } };
const CAMPAIGN = 'TestCampaign';
const MAP = 'testMap';
const FULL_STATS = {
    name: 'Wizard',
    spellAbilities: { saveDc: 17, modifier: 4 },
    proficiency: 6,
};

describe('triggerMaze', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // Slot coercion census: metaCtx?.slotLevel || spell.level — Class A B5-13
    // guarded (both-nullish refuses loudly). Rows use mutually-distinguishable
    // slot bytes (9/8/8/7) so every tier is separately observable. The former
    // spellSaveDc DC tier was REMOVED inert: no live reader of a maze
    // automation saveDc exists repo-wide. The strict envelope toEqual pins the
    // action as exactly { name, automation: { type: 'maze' }, spell,
    // spellSlotLevel } — no saveType (B2-3: Maze grants no saving throw,
    // SRD-verified) and no saveDc; row 1's caller-injected spellSaveDc 20
    // proves it is ignored, not forwarded.
    it.each([
        {
            label: 'metaCtx.slotLevel wins; caller-injected spellSaveDc is ignored (no saveDc in envelope)',
            spell: { name: 'Maze', level: 8 },
            metaCtx: { spellSaveDc: 20, slotLevel: 9 },
            stats: FULL_STATS,
            slot: 9,
        },
        {
            label: 'missing slotLevel falls through to spell.level (name gate is case-insensitive)',
            spell: { name: 'MAZE', level: 8 },
            metaCtx: {},
            stats: FULL_STATS,
            slot: 8,
        },
        {
            label: 'null metaCtx + spell.level 8 (disk canon) flows through',
            spell: { name: 'maze', level: 8 },
            metaCtx: null,
            stats: { name: 'Wizard' },
            slot: 8,
        },
        {
            label: 'slotLevel 0 (falsy) falls through to spell.level',
            spell: { name: 'maze', level: 7 },
            metaCtx: { slotLevel: 0 },
            stats: { name: 'Wizard' },
            slot: 7,
        },
    ])('$label', async ({ spell, metaCtx, stats, slot }) => {
        executeHandler.mockResolvedValue(POPUP);

        const result = await triggerMaze(spell, metaCtx, stats, CAMPAIGN, MAP);

        const [action, gotStats, gotCampaign, gotMap] = executeHandler.mock.calls[0];
        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(action).toEqual({
            name: spell.name,
            automation: { type: 'maze' },
            spell,
            spellSlotLevel: slot,
        });
        expect(action.spell).toBe(spell);
        expect(gotStats).toBe(stats);
        expect(gotCampaign).toBe(CAMPAIGN);
        expect(gotMap).toBe(MAP);
        expect(result).toBe(POPUP);
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 8` tail fabricated the disk canon for a level-less row).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        const consoleSpy = vi.spyOn(console, 'error');
        await expect(triggerMaze({ name: 'maze' }, null, { name: 'Wizard' }, CAMPAIGN, MAP))
            .rejects.toThrow('slot level is required for maze');
        expect(consoleSpy).toHaveBeenCalledWith('[mazeService] triggerMaze: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // Gate is exact lowercase-set membership ('maze' only). Rows are
    // behaviorally-distinct: substring near-miss, empty name, and missing name
    // (the only pin on the `(spell.name || '')` fallback — graceful null, never
    // a crash; the caller-level falsy-name guard is covered in
    // spellCastService.noformula-services.test.js).
    it.each([
        { label: 'substring near-miss', spell: { name: 'Mazes', level: 8 } },
        { label: 'empty name', spell: { name: '', level: 8 } },
        { label: 'missing name', spell: { level: 8 } },
    ])('returns null without touching the handler for $label', async ({ spell }) => {
        const result = await triggerMaze(spell, {}, FULL_STATS, CAMPAIGN, MAP);

        expect(result).toBeNull();
        expect(executeHandler).not.toHaveBeenCalled();
    });

    it('throws native TypeError for malformed inputs — guards live OUTSIDE the try, console.error untouched (#1360 class)', async () => {
        const consoleSpy = vi.spyOn(console, 'error');

        await expect(triggerMaze(null, {}, FULL_STATS, CAMPAIGN, MAP)).rejects.toThrow(TypeError);
        await expect(triggerMaze(undefined, {}, FULL_STATS, CAMPAIGN, MAP)).rejects.toThrow(TypeError);

        expect(executeHandler).not.toHaveBeenCalled();
        expect(consoleSpy).not.toHaveBeenCalled();
    });

    it('returns null and logs exact prefix with the identical Error when the handler rejects', async () => {
        const err = new Error('Handler failed');
        executeHandler.mockRejectedValue(err);
        const consoleSpy = vi.spyOn(console, 'error');

        const result = await triggerMaze({ name: 'Maze', level: 8 }, {}, FULL_STATS, CAMPAIGN, MAP);

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy.mock.calls[0][0]).toBe('[mazeService] Failed to execute Maze handler:');
        expect(consoleSpy.mock.calls[0][1]).toBe(err); // identical Error reference, not a re-wrap
    });
});