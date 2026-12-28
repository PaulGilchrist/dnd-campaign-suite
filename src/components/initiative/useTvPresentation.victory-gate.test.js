// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:51:37
// Lane: useTvPresentation VICTORY-BANNER gating (backlog 2026-11-18).
// Law: trackerHasFoes counts REAL foes only — a bare "+NPC" placeholder row is
// bookkeeping, never a combatant, so it must not keep the gate truthy and
// silently kill a celebrated win (the pre-fix face: a real 6-kill Clear went
// banner-less while the placeholder held the board). Real foes keep gating
// honestly: an EB-joined monster, an index-less species-named NPC, or a
// renamed custom NPC on the board outranks the old result (a new fight beats
// the old banner). The gate's suppression faces — no stamp at all,
// celebrated:false (IMP-1), and the mount-time per-client dismissal pref —
// pin the negative side. Scope notes: the dismiss-ACTION leg (dismissVictory
// stamps + hides) is pinned end-to-end through the real VictoryBanner wiring
// in Initiative.tv.test.jsx ("victory banner shows the stamped result, dismiss
// persists..."); sibling-tab retirement via storage events lives in
// useTvPresentation.cross-tab-dismiss.test.js; the celebrated:false WRITE side
// lives in createCreatureHandlers.test.jsx.
import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useTvPresentation } from './useTvPresentation.js';

let lastCombatResult = null;

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn((_key, prop) => (prop === 'lastCombatResult' ? lastCombatResult : null)),
}));

const STAMP = { stamp: 7, rounds: 3, foes: 2, defeated: 2, survivors: 2, partySize: 2, wipe: false, celebrated: true, attackEvidence: '{"attackerName":"Alice"}' };

const player = { name: 'Alice', type: 'player', initiative: '18' };
const visibleWith = (displayCreatures) => renderHook(() => useTvPresentation({
    campaignName: 'test-campaign',
    displayCreatures,
    activeCreatureName: 'Alice',
    showToast: vi.fn(),
})).result.current.victoryVisible;

beforeEach(() => {
    localStorage.clear();
    lastCombatResult = STAMP;
});

describe('useTvPresentation — victory banner gate', () => {
    it('a bare +NPC placeholder on the board does NOT gate the celebrated banner', () => {
        // Real foes all wiped/removed at the Clear seam; only the bookkeeping
        // slot remains. Pre-fix: trackerHasFoes truthy ⇒ silent victory.
        expect(visibleWith([
            player,
            { name: 'NPC 1', type: 'npc', initiative: '', ac: 10, maxHp: 10, currentHp: 10 },
        ])).toBe(true);
    });

    it('real foes still outrank the old result (the gate keeps its job)', () => {
        // EB-joined monster (monsterIndex stamped).
        expect(visibleWith([player, { name: 'Goblin', type: 'npc', monsterIndex: 'goblin', currentHp: 7, maxHp: 7 }])).toBe(false);
        // Index-less species-named NPC — real, never-attacked foe included.
        expect(visibleWith([player, { name: 'Goblin', type: 'npc', currentHp: 7, maxHp: 7 }])).toBe(false);
        // Renamed custom NPC.
        expect(visibleWith([player, { name: 'Steve', type: 'npc', currentHp: 9, maxHp: 9 }])).toBe(false);
    });

    it('suppression faces — no stamp, celebrated:false, and the mount-time dismissal pref all hide the banner', () => {
        // No combat result at all: the banner never appears and the gate must
        // not crash reading fields off null.
        lastCombatResult = null;
        expect(visibleWith([player])).toBe(false);

        // IMP-1: a prep-time board clear with zero attacks stamps
        // celebrated:false — a tracker tidy never masquerades as a victory.
        lastCombatResult = { ...STAMP, celebrated: false };
        expect(visibleWith([player])).toBe(false);

        // Per-client dismissal pref already stamped for THIS result at mount time.
        lastCombatResult = STAMP;
        localStorage.setItem('initiative-victory-dismissed', '7');
        expect(visibleWith([player])).toBe(false);
    });
});