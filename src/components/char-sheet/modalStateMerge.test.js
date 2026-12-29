// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:09:52
// Lane map: host mounting under these merge rules →
// CharActionModals.sneak-chooser-rearm.test.jsx; precedence for OPEN
// collisions pinned upstream by CharActionModals.rendering.test.jsx.
import { describe, it, expect } from 'vitest';
import { mergeModalStates } from './modalStateMerge.js';

const PROPS_A = { action: { name: 'Devious Strikes' }, targetName: 'ElderPaladin' };
const PROPS_B = { action: { name: 'Devious Strikes' }, targetName: 'War_Cleric' };

describe('mergeModalStates — two-channel char-sheet modal merge', () => {
  it('a stale close-null in the spell channel never vetoes a live local open (sneak-cycle re-arm)', () => {
    // Cycle-1 close forwarded { attackRiderModal: null } into the parent
    // mirror; cycle-2 pipeline opened the chooser in modalState only.
    const merged = mergeModalStates(
      { attackRiderModal: PROPS_A },
      { attackRiderModal: null }
    );
    expect(merged.attackRiderModal).toBe(PROPS_A);
  });

  it('spell-channel opens still win collisions with local opens (precedence kept)', () => {
    const merged = mergeModalStates(
      { attackRiderModal: PROPS_A },
      { attackRiderModal: PROPS_B }
    );
    expect(merged.attackRiderModal).toBe(PROPS_B);
  });

  it('closes land and uncollided keys pass through from either channel untouched', () => {
    // Both channels closed → the close lands (close paths write both).
    const closed = mergeModalStates(
      { attackRiderModal: null },
      { attackRiderModal: null }
    );
    expect(closed.attackRiderModal).toBeNull();

    // Spell-only opens mount; spell-only closes stay closed.
    const mounted = mergeModalStates({}, { wildMagicSurgeModal: { mode: 'roll' } });
    expect(mounted.wildMagicSurgeModal).toEqual({ mode: 'roll' });
    expect(mergeModalStates({}, { wildMagicSurgeModal: null }).wildMagicSurgeModal).toBeNull();

    // Local-only keys are preserved even when the spell channel carries others.
    const merged = mergeModalStates({ secondaryTargetModal: PROPS_A }, { teleportModal: null });
    expect(merged.secondaryTargetModal).toBe(PROPS_A);
    expect(merged.teleportModal).toBeNull();
  });
});
