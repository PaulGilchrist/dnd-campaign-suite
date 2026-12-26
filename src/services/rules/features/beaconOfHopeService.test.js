// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// beaconOfHopeService lane — envelope builder + gate only (no healing mechanics here).
// Live dispatch: spellCastService/execution/triggerSpells.js:163 calls
// triggerBeaconOfHope(spell, { ...metaCtx, spellSaveDc }, playerStats, campaignName, mapName).
// spellSaveDc is composed upstream (producer lane) — this service never reads it; the slot
// tiers below pin sentinel FORWARDING (metaCtx.slotLevel → action.spellSlotLevel), not numbers.
// Disk canon (public/data/spells.json 'beacon-of-hope'): level 3, range '30 feet',
// automation { type: 'beacon_of_hope', range: '30 feet' } — matches the pinned envelope.
// Downstream own-lanes (NOT tested here): beaconOfHopeHandler.test.js (te stamp / apply /
// log), useSpellMetamagicFlow/confirm-payloads.test.js (picker), SavePromptModal /
// conditionEffects / restRules consumers of the written targetEffects.
// NOTE: confirmBeaconOfHope excised as a zero-caller dead export (#1338 dead-export batch) —
// the live picker lane goes straight to applyBeaconOfHopeEffect (useSimpleSpellHandlers.js:299),
// owned by the handler + confirm-payloads lanes cited above.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { triggerBeaconOfHope } from './beaconOfHopeService.js';

// ── Mocks (1:1 with the service's real imports) ───────────────────────────

vi.mock('../../automation/index.js', () => ({
    executeHandler: vi.fn(),
}));

import { executeHandler } from '../../automation/index.js';

// ── Fixtures ───────────────────────────────────────────────────────────────

const CAMPAIGN_NAME = 'test-campaign'; // lockdown convention: never a production campaign name
const MAP_NAME = 'testMap';
const PLAYER_STATS = { name: 'Cleric' };

// Shape of the disk canon row (public/data/spells.json), reduced to what the
// service actually reads; full-row apply semantics live in the handler lane.
const DISK_SPELL = { name: 'Beacon of Hope', level: 3, range: '30 feet' };

// Distinct sentinel returned by executeHandler — never rebuilt, so toBe pins
// identity-forwarding of the handler result through the service.
const HANDLER_RESULT = Object.freeze({ type: 'popup', sentinel: 'beacon-trigger' });

let consoleError;

beforeEach(() => {
    vi.clearAllMocks();
    // Re-seed explicitly: clearAllMocks retains prior mockResolvedValue impls.
    executeHandler.mockResolvedValue(HANDLER_RESULT);
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    consoleError.mockRestore();
});

// ── triggerBeaconOfHope ────────────────────────────────────────────────────

describe('triggerBeaconOfHope', () => {
    // Gate is (spell.name || '').toLowerCase() === 'beacon of hope' — one row per
    // distinct reject branch: a near-miss disk name (Beast Bond, prefix "Bea")
    // catches any broadened gate; a nameless spell exercises the || '' guard
    // (removing it would throw TypeError here).
    it.each([
        ['near-miss disk spell "Beast Bond" (prefix "Bea")', { name: 'Beast Bond', level: 1 }],
        ['missing name (|| \'\' guard, no TypeError)', {}],
    ])('returns null without dispatching for %s', async (_label, spell) => {
        const result = await triggerBeaconOfHope(spell, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME);

        expect(result).toBeNull();
        expect(executeHandler).not.toHaveBeenCalled();
    });

    // One row per distinct envelope branch: baseline disk cast (level/range read
    // off the spell — the mixed-case name already pins the case-insensitive
    // gate, since 'Beacon of Hope' only passes via .toLowerCase()),
    // metaCtx.slotLevel precedence (upcast sentinel), and the range fallback.
    // The retired `|| 3` slot fallback is a Class A B5-13 LOUD refusal
    // (pinned separately below).
    it.each([
        ['disk canon level-3 cast', DISK_SPELL, {}, { slot: 3, range: '30 feet' }],
        ['metamagic upcast forwards sentinel slot', DISK_SPELL, { slotLevel: 5 }, { slot: 5, range: '30 feet' }],
        ['missing range falls back to 30 feet', { name: 'Beacon of Hope', level: 3 }, {}, { slot: 3, range: '30 feet' }],
    ])('builds exact envelope and forwards args — %s', async (_label, spell, metaCtx, expected) => {
        const result = await triggerBeaconOfHope(
            spell, metaCtx, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME,
        );

        expect(executeHandler).toHaveBeenCalledTimes(1);
        expect(executeHandler).toHaveBeenCalledWith(
            {
                name: 'Beacon of Hope',
                automation: { type: 'beacon_of_hope', range: expected.range },
                spell,
                spellSlotLevel: expected.slot,
            },
            PLAYER_STATS,
            CAMPAIGN_NAME,
            MAP_NAME,
        );
        // identity pin: the caller's spell object is forwarded, not cloned
        expect(executeHandler.mock.calls[0][0].spell).toBe(spell);
        // identity pin: handler result forwarded untouched
        expect(result).toBe(HANDLER_RESULT);
    });

    // Class A B5-13 slot guard: both sources nullish -> LOUD refusal, zero dispatch
    // (the retired `|| 3` tail fabricated the disk canon for a level-less row).
    it('throws (and logs exact prefix) when slot level is absent everywhere', async () => {
        await expect(triggerBeaconOfHope({ name: 'Beacon of Hope', range: '30 feet' }, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME))
            .rejects.toThrow('slot level is required for beacon of hope');
        expect(consoleError).toHaveBeenCalledWith('[beaconOfHopeService] triggerBeaconOfHope: slot level is missing (metaCtx.slotLevel and spell.level)');
        expect(executeHandler).not.toHaveBeenCalled();
    });

    it('returns null and logs exact banner + identical Error when executeHandler rejects', async () => {
        const err = new Error('Handler failed');
        executeHandler.mockRejectedValue(err);

        const result = await triggerBeaconOfHope(
            DISK_SPELL, {}, PLAYER_STATS, CAMPAIGN_NAME, MAP_NAME,
        );

        expect(result).toBeNull();
        expect(consoleError).toHaveBeenCalledWith(
            '[beaconOfHope] Failed to execute Beacon of Hope handler:',
            err,
        );
    });
});