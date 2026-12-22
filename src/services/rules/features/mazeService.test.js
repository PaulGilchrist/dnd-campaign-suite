// @maintained-by-ai 2026-10-21
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerMaze } from './mazeService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

// Lane map (re-verified 2026-12-20, E2 wave):
// - mazeService.js is the SOLE producer of the automation.type:'maze' trigger
//   envelope in non-test src. Its only consumer chain is executeHandler's type
//   dispatch → mazeHandler.handle (reads action.name only; the router's ROUTES
//   carry no 'maze' token; useSpellMetamagicGates reads automation.type only).
// - Escape-check dice rolls, targetEffect stamps (dc:20, concentration), storage
//   reads/writes, and logs all live in mazeHandler.js — covered by its sibling
//   suites (mazeHandler.test.js, mazeHandler.edgeCases.test.js). This suite pins
//   ONLY the envelope this service produces: name gate, slot coercion tier,
//   stamps, arg identity, passthrough, and catch behavior.
// - Zero-store lane: mazeService imports only executeHandler (grep: no
//   getRuntimeValue/setRuntimeValue/storage/localStorage) → stateful-store fake N/A.
// - Dice: unreachable in this lane (no roll call) → stub N/A.
// - No timers/Date.now in this lane → no fake timers needed (no-clock policy clean).
// - Live caller triggerSpells.js:120 still spreads { ...metaCtx, spellSaveDc }, but
//   the service IGNORES metaCtx.spellSaveDc: the DC coercion tier was removed inert
//   (E2 wave 2026-12-20, D1 follow-on #1 — its only consumer was the envelope
//   saveDc write feeding the buildSaveDc reader D1 removed). Census row 1 feeds a
//   caller DC to pin the ignore.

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

    // Slot coercion census (slot tier of the #1374 spectrum): metaCtx?.slotLevel ||
    // spell.level — Class A B5-13 guarded (both-nullish refuses loudly). Rows use
    // mutually-distinguishable slot bytes (9/8/8/7) so
    // every tier is separately observable. The former spellSaveDc DC tier was REMOVED
    // inert (E2 wave 2026-12-20, D1 follow-on #1): its only consumer — the envelope
    // saveDc write feeding the buildSaveDc reader D1 removed — is gone, and no live
    // reader of a maze automation saveDc exists repo-wide (executeHandler dispatches
    // on type only; mazeHandler reads action.name only; the gates hook reads
    // automation.type; the router never routed 'maze'). The strict envelope toEqual
    // pins automation as exactly { type: 'maze' }; row 1's metaCtx.spellSaveDc 20
    // proves the caller-injected DC is ignored, not forwarded.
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
        // B2-3: no saveType — Maze grants no saving throw (SRD-verified); the
        // service no longer synthesizes one into the action.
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

    it('stamps exactly the four documented action keys', async () => {
        executeHandler.mockResolvedValue(POPUP);

        await triggerMaze({ name: 'maze', level: 8 }, {}, FULL_STATS, CAMPAIGN, MAP);

        expect(Object.keys(executeHandler.mock.calls[0][0]).sort()).toEqual(
            ['automation', 'name', 'spell', 'spellSlotLevel']
        );
    });

    // Gate is exact lowercase-set membership ('maze' only). Rows keep only
    // behaviorally-distinct near-misses: substring, multi-word, empty, neighbor control spell.
    it.each(['Mazes', 'maze spell', '', 'Hold Monster'])(
        'returns null without touching the handler for non-maze name %j',
        async (name) => {
            const result = await triggerMaze({ name, level: 8 }, {}, FULL_STATS, CAMPAIGN, MAP);

            expect(result).toBeNull();
            expect(executeHandler).not.toHaveBeenCalled();
        }
    );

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
        expect(consoleSpy).toHaveBeenCalledWith('[mazeService] Failed to execute Maze handler:', err);
    });
});
