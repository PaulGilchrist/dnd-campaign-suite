// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:18:42
// Backlog improve `at-will-reaction-chip-999` — component leg. An At Will reaction
// authored with the uses/maxUses:999 sentinel (Goblin Boss "Redirect Attack" — the
// live repro of the chip that printed "(999 left)") must render its gated-reaction
// chip with NO counter (monsterReactionUsesRemaining returns null via the
// centralized isAtWillUsesLimit helper; GatedReactionLink hides the em at null) —
// fresh AND after partial spends — while the row keeps its honest "(At Will)"
// usage echo. The genuine-limit leg (githzerai-monk "Psionic Defense" 2/Day disk
// row; its chip label comes from the feather_fall effect registry — "Feather
// Fall") keeps printing its live counter, decrementing after spends: the
// usage-economy display is unchanged for real limits.
// Owners cite-skipped here: sentinel + real-limit arithmetic (isAtWillUsesLimit /
// monsterReactionUsesRemaining, both disk rows) — services/encounters/
// monsterAbilityUses.at-will-sentinel.test.js; disk byte-shape locks (At Will 999
// / 2-uses-2) — services/encounters/monsterRedirectAttack.test.js and
// MonsterCardHelpers.ma0853-githzerai-psionic-defense.test.js; spent-at-0 chip
// ("(0 left)" + spent class + click refusal routing) —
// MonsterAction.gated-reaction.test.jsx.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MonsterAction } from './MonsterAction.jsx';
import monsters from '../../../public/data/monsters.json';

// Disk rows fetched live (never inlined): the ticket's offender + a real-limit sibling.
const REDIRECT_ROW = monsters.find(m => m.index === 'goblin-boss').reactions.find(a => a.name === 'Redirect Attack');
const LIMITED_ROW = monsters.find(m => m.index === 'githzerai-monk').reactions[0];

function rowElement(action, overrides = {}) {
  return (
    <MonsterAction
      action={action}
      index={0}
      attackerCannotAct={false}
      onAttack={vi.fn()}
      onDamage={vi.fn()}
      onSaveRoll={vi.fn()}
      onSpellCast={vi.fn()}
      reactionUsesUsed={{}}
      onGatedReaction={vi.fn()}
      {...overrides}
    />
  );
}

describe('reaction chip usage counter — At Will sentinel vs genuine limit', () => {
  it('at-will Redirect Attack chip reads bare "Redirect Attack" fresh AND after partial spends — no counter, no spent class — and the row keeps its "(At Will)" echo', () => {
    const { rerender } = render(rowElement(REDIRECT_ROW));
    let chip = screen.getByRole('button', { name: /^Redirect Attack/ });
    expect(chip.textContent.trim()).toBe('Redirect Attack');
    expect(chip.textContent).not.toMatch(/999|left|\(/);
    // The row-level honest usage echo stays (outside the chip label).
    expect(screen.getByText('(At Will)')).toBeTruthy();
    // Partial spends never revive a counter or arm the spent class.
    rerender(rowElement(REDIRECT_ROW, { reactionUsesUsed: { redirect_attack: 3 } }));
    chip = screen.getByRole('button', { name: /^Redirect Attack/ });
    expect(chip.textContent.trim()).toBe('Redirect Attack');
    expect(chip.className.includes('mc-dice-link-spell-spent')).toBe(false);
  });

  it('genuine-limit Psionic Defense chip keeps its counter — "(2 left)" fresh, "(1 left)" after one spend', () => {
    const { rerender } = render(rowElement(LIMITED_ROW));
    let chip = screen.getByRole('button', { name: /^Feather Fall/ });
    expect(chip.textContent).toContain('(2 left)');
    expect(chip.className.includes('mc-dice-link-spell-spent')).toBe(false);
    rerender(rowElement(LIMITED_ROW, { reactionUsesUsed: { feather_fall: 1 } }));
    chip = screen.getByRole('button', { name: /^Feather Fall/ });
    expect(chip.textContent).toContain('(1 left)');
    expect(chip.className.includes('mc-dice-link-spell-spent')).toBe(false);
  });
});