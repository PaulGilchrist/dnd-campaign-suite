// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: src/services/rules/features/regenerateService.js — sole real-body owner
// of confirmRegenerate, a thin pass-through: five-arg identity forward to
// applyRegenerateEffect, catch -> console.error -> null. This file pins that
// contract ONLY (arity/identity forwarding, unchanged result, error lane).
// History: the former second export triggerRegenerate — a dead forwarder into
// executeHandler with ZERO prod callers — was excised by dead-export census
// #1398 (2026-10-23). The live regenerate lane (fix#211) never wired it:
// spellGates.gateRegenerate -> useSimpleSpellHandlers.runRegenerate ->
// confirmRegenerate -> applyRegenerateEffect DIRECTLY; confirm never
// dispatches via executeHandler (no import remains, so no pin is needed here).
// Adjacent behavior lives elsewhere — do NOT re-grow it in this file:
//   • regen tick healing ('start of each turn'): inline in turnStartEffects.js,
//     pinned by applyTurnStartEffects.test.js + expirations_additional.test.js.
//   • applyRegenerateEffect's own behavior (clamp, heal, stamp, logs): owned by
//     ../../automation/handlers/spells/regenerateHandler.apply.test.js.
// No clocks by policy: the 'start of each turn' seam is upstream, not here.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { confirmRegenerate } from './regenerateService.js';
import { applyRegenerateEffect } from '../../automation/index.js';

vi.mock('../../automation/index.js', () => ({
    applyRegenerateEffect: vi.fn(),
}));

describe('regenerateService', () => {
    const campaignName = 'TestCampaign';
    const playerStats = { name: 'Cleric', proficiency: 4 };

    beforeEach(() => {
        vi.resetAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // LIVE lane. Mirror production caller bytes (runRegenerate): mapName=null
    // forwarded exactly, targetName STRING, five-arg arity, no re-wrapping.
    it('forwards all five args identically and returns the applied result unchanged', async () => {
        const action = {
            name: 'Regenerate',
            spell: { name: 'Regenerate', level: 7 },
            automation: { type: 'regenerate', range: 'Touch' },
        };
        const sentinel = { applied: true, healAmount: 33 };
        applyRegenerateEffect.mockResolvedValue(sentinel);

        const result = await confirmRegenerate(action, playerStats, campaignName, null, 'Goblin');

        expect(result).toBe(sentinel);
        expect(applyRegenerateEffect).toHaveBeenCalledTimes(1);
        const args = applyRegenerateEffect.mock.calls[0];
        expect(args).toHaveLength(5);
        expect(args[0]).toBe(action);
        expect(args[1]).toBe(playerStats);
        expect(args[2]).toBe(campaignName);
        expect(args[3]).toBeNull(); // mapName null preserved, not coerced
        expect(args[4]).toBe('Goblin'); // targetName STRING, not the selection object
        // Input purity: action untouched. Expected shape is an independent
        // literal (not shared references) so nested mutation would fail too.
        expect(action).toEqual({
            name: 'Regenerate',
            spell: { name: 'Regenerate', level: 7 },
            automation: { type: 'regenerate', range: 'Touch' },
        });
    });

    // Failure lane, source L25-28: null + exact prefix + identical error
    // instance, logged exactly once.
    it('logs the exact rejection once and returns null when the effect throws', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const err = new Error('Database error');
        applyRegenerateEffect.mockRejectedValue(err);
        const action = { name: 'Regenerate', automation: { type: 'regenerate', range: 'Touch' } };

        const result = await confirmRegenerate(action, playerStats, campaignName, null, 'Goblin');

        expect(result).toBeNull();
        expect(consoleSpy).toHaveBeenCalledTimes(1);
        expect(consoleSpy).toHaveBeenCalledWith('[regenerate] Failed to apply Regenerate effect:', err);
        expect(consoleSpy.mock.calls[0][1]).toBe(err); // identical instance, not re-wrapped
    });
});
