// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
// commandService lane — the CONFIRM-side forwarder of the Command modal lane.
// Created by #1002 (Class C transport wiring): the service leg of the command
// dispatch had NO test file before; this lane owns the #1002 roster-transport
// face — metaCtx.characters (the commandChoice modal payload rides it in;
// CommandModal.jsx forwards metaCtx verbatim to triggerCommand) rides through
// to executeHandler's 5th arg, the commandHandler grovel-prone immunity-gate
// input (Ruling 5.7 — #995's landed gate). The handleStinkingCloud lane
// precedent, mirrored byte-shape: same-reference transport, no-roster face
// stays undefined (never fabricated). The wrapper leg (handleCommand payload
// metaCtx spread) is pinned in triggerSpells.transport.test.js; the hub leg
// (execution/index.js call site) in earlyReturns-noDamage.test.js.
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
const playerStats = { name: 'Wizard', spellAbilities: { saveDc: 15 }, proficiency: 4 };
const SPELL = { name: 'Command', level: 1 };

describe('commandService', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        executeHandler.mockResolvedValue({ type: 'popup' });
    });

    it('threads metaCtx.characters to executeHandler as the 5th arg (the grovel-prone immunity gate roster)', async () => {
        const roster = Object.freeze([{ name: 'Goblin', computedStats: { immunities: ['prone'] } }]);

        await triggerCommand({
            spell: SPELL,
            commandChoice: 'Grovel',
            metaCtx: { spellSaveDc: 15, characters: roster },
            playerStats,
            campaignName,
            mapName,
        });

        expect(executeHandler).toHaveBeenCalledTimes(1);
        const [action, stats, campaign, map, characters] = executeHandler.mock.calls[0];
        // Same-reference roster transport (the handler's 5th arg).
        expect(characters).toBe(roster);
        expect(stats).toBe(playerStats);
        expect(campaign).toBe(campaignName);
        expect(map).toBe(mapName);
        // The command envelope: exact automation + the metaCtx pass-through the
        // modal payload rides in (characters inside it, by reference).
        expect(action.name).toBe('Command');
        expect(action.automation).toEqual({ type: 'command', commandChoice: 'Grovel', saveDc: 15, saveType: 'WIS' });
        expect(action.metaCtx.characters).toBe(roster);
    });

    it('no roster in metaCtx → the 5th arg stays undefined (never fabricated)', async () => {
        await triggerCommand({
            spell: SPELL,
            commandChoice: 'Approach',
            metaCtx: { spellSaveDc: 15 },
            playerStats,
            campaignName,
            mapName,
        });

        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(executeHandler.mock.calls[0][4]).toBeUndefined();
    });
});
