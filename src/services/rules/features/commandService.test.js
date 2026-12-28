// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:33:37
// commandService lane — the CONFIRM-side forwarder of the Command modal lane.
// Created by #1002 (Class C transport wiring): the service leg of the command
// dispatch had NO test file before; the roster-transport face remains the
// lane's namesake — metaCtx.characters (the commandChoice modal payload rides
// it in; CommandModal.jsx forwards metaCtx verbatim to triggerCommand) rides
// through to executeHandler's 5th arg, the commandHandler grovel-prone
// immunity-gate input (Ruling 5.7 — #995's landed gate).
//
// 2026-12-27 IMPROVE-AND-TRIM pass: 2→5 tests (7 cases), stinking-cloud shape.
// The envelope test absorbed the no-roster undefined leg and gained the
// missing faces: the saveDc ladder is now unambiguous (metaCtx leg 18 ≠
// playerStats 15 — the old 15/15 pin passed even with the preference leg
// broken); the Class A B5-13 slot guard (loud refusal, zero dispatch); and
// the handler-rejection swallow — the try/catch face commandHandler.test.js
// explicitly delegates here ("out-of-file, by design"). The saveDc ladder is
// live behavior: buildSaveDc passes a numeric auto.saveDc straight through to
// the save. Cross-lane pins (unchanged): the wrapper leg (handleCommand
// payload metaCtx spread) in triggerSpells.transport.test.js; the hub leg
// (execution/index.js call site) in earlyReturns-noDamage.test.js; handle()
// in automation/handlers/spells/commandHandler.test.js.
//
// Export census: triggerCommand is the module's ONLY export (source :3); the
// sole production caller is CommandModal.jsx handleCast (grep-verified).
// executeHandler is the ONLY collaborator (mocked here — plain factory covers
// the module's exact import surface).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { triggerCommand } from './commandService.js';
import { executeHandler } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

const campaignName = 'TestCampaign';
const mapName = 'testMap';
// Only the fields this lane reads: spellAbilities.saveDc + proficiency.
const playerStats = { name: 'Wizard', spellAbilities: { saveDc: 15 }, proficiency: 4 };
const SPELL = Object.freeze({ name: 'Command', level: 1 });

describe('commandService', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        vi.resetAllMocks();
        // Explicit re-seed: vitest clearAllMocks retains implementations;
        // reset clears them, so re-arm the default dispatch outcome here.
        executeHandler.mockResolvedValue({ type: 'popup' });
    });

    it('dispatches the exact command action envelope positionally, inputs untouched', async () => {
        // Frozen inputs: any mutation attempt by the service would throw (strict mode).
        const metaCtx = Object.freeze({ spellSaveDc: 18 });
        const result = Object.freeze({ type: 'popup' });
        executeHandler.mockResolvedValue(result);

        const returned = await triggerCommand({
            spell: SPELL,
            commandChoice: 'Grovel',
            metaCtx,
            playerStats,
            campaignName,
            mapName,
        });

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action, forwardedStats, forwardedCampaign, forwardedMap, forwardedCharacters] = executeHandler.mock.calls[0];
        expect(action).toEqual({
            name: 'Command',
            automation: { type: 'command', commandChoice: 'Grovel', saveDc: 18, saveType: 'WIS' },
            spell: SPELL,
            spellSlotLevel: 1,
            metaCtx,
        });
        // Same-reference forwarding (aliasing contract, not deep copies).
        expect(action.spell).toBe(SPELL);
        expect(action.metaCtx).toBe(metaCtx);
        expect(forwardedStats).toBe(playerStats);
        expect(forwardedCampaign).toBe(campaignName);
        expect(forwardedMap).toBe(mapName);
        // No roster in metaCtx → the 5th arg stays undefined (never fabricated).
        expect(forwardedCharacters).toBeUndefined();
        // Handler outcome passes through by identity.
        expect(returned).toBe(result);
    });

    it('threads metaCtx.characters to executeHandler as the 5th arg (the grovel-prone immunity gate roster)', async () => {
        const roster = Object.freeze([{ name: 'Goblin', computedStats: { immunities: ['prone'] } }]);

        await triggerCommand({
            spell: SPELL,
            commandChoice: 'Grovel',
            metaCtx: { spellSaveDc: 18, characters: roster },
            playerStats,
            campaignName,
            mapName,
        });

        expect(executeHandler).toHaveBeenCalledTimes(1);
        // Same-reference roster transport (the handler's 5th arg)...
        expect(executeHandler.mock.calls[0][4]).toBe(roster);
        // ...and inside the metaCtx the modal payload rides in.
        expect(executeHandler.mock.calls[0][0].metaCtx.characters).toBe(roster);
    });

    it('saveDc ladder: falls back to playerStats.spellAbilities.saveDc (book-true tier)', async () => {
        await triggerCommand({
            spell: SPELL,
            commandChoice: 'Approach',
            metaCtx: {},
            playerStats,
            campaignName,
            mapName,
        });

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action] = executeHandler.mock.calls[0];
        // Full-set automation object: type and saveType are constants of this
        // lane. (The metaCtx.spellSaveDc preference leg is pinned by the
        // envelope test above.)
        expect(action.automation).toEqual({ type: 'command', commandChoice: 'Approach', saveDc: 15, saveType: 'WIS' });
    });

    it.each([
        { label: 'corrupt row: no cached saveDc, proficiency 3 — the retired `8 + proficiency` rung fabricated 11', stats: { name: 'Wizard', proficiency: 3 } },
        { label: 'corrupt row: empty stats — the retired `8 + 2` rung fabricated 10', stats: {} },
    ])('saveDc corrupt row: refuses a fabricated DC — $label (Class A, gated item 2)', async ({ stats }) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            await expect(triggerCommand({
                spell: SPELL,
                commandChoice: 'Approach',
                metaCtx: {},
                playerStats: stats,
                campaignName,
                mapName,
            })).rejects.toThrow('spell save DC is required for command');
            expect(executeHandler).not.toHaveBeenCalled();
            expect(errorSpy).toHaveBeenCalled();
        } finally {
            errorSpy.mockRestore();
        }
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero
    // dispatch (validate-first; the service never fabricates a slot level).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        await expect(triggerCommand({
            spell: { name: 'Command' },
            commandChoice: 'Grovel',
            metaCtx: {},
            playerStats,
            campaignName,
            mapName,
        })).rejects.toThrow('slot level is required for command');
        expect(consoleSpy).toHaveBeenCalledWith('[commandService] triggerCommand: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // The try/catch face commandHandler.test.js delegates here ("out-of-file,
    // by design"): a handler rejection must not escape to the modal — it logs
    // loudly and resolves null.
    it('swallows a handler rejection: logs exact bytes, returns null', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockReturnValue();
        const err = new Error('dispatch failure');
        executeHandler.mockRejectedValue(err);

        const result = await triggerCommand({
            spell: SPELL,
            commandChoice: 'Grovel',
            metaCtx: { spellSaveDc: 18 },
            playerStats,
            campaignName,
            mapName,
        });

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledWith('[commandService] Failed to execute Command handler:', err);
        expect(consoleSpy).toHaveBeenCalledTimes(1);
    });
});
