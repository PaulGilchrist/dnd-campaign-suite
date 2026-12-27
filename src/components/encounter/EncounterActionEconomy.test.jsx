// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:34:12
// EncounterActionEconomy lane: the strip's render contract — party side fed
// by the (mocked) usePartyAttacks hook, monster side driven through the REAL
// totalMonsterAttacks service over small stat-block fixtures (the service and
// the hook are pinned in their own files; this file owns the composition and
// the honesty faces: em-dash while unresolved, dagger over unknown rows).
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import EncounterActionEconomy from './EncounterActionEconomy.jsx';
import usePartyAttacks from '../../hooks/ui/usePartyAttacks.js';

vi.mock('../../hooks/ui/usePartyAttacks.js', () => ({ default: vi.fn() }));

const GOBLIN = {
  index: 'goblin', name: 'Goblin',
  actions: [{ name: 'Scimitar', description: 'Melee Weapon Attack: +4 to hit, reach 5 ft.', attack_bonus: 4 }],
};
const ARCHMAGE = {
  index: 'archmage', name: 'Archmage',
  actions: [{ name: 'Multiattack', description: 'The archmage makes four Arcane Burst attacks.' }],
};
const HYDRA = {
  index: 'hydra', name: 'Hydra',
  actions: [{ name: 'Multiattack', description: 'The hydra makes as many Bite attacks as it has heads.' }],
};

function renderStrip(overrides = {}) {
  const props = {
    characters: [{ name: 'Thorin', level: 5 }],
    selectedMonsters: [],
    ...overrides,
  };
  const utils = render(<EncounterActionEconomy {...props} />);
  return { props, ...utils };
}

describe('EncounterActionEconomy', () => {
  it('forwards the party to the hook and renders both resolved totals', () => {
    usePartyAttacks.mockReturnValue(6);
    renderStrip({ selectedMonsters: [{ ...GOBLIN, qty: 2 }, { ...ARCHMAGE, qty: 1 }] });
    expect(usePartyAttacks).toHaveBeenCalledWith([{ name: 'Thorin', level: 5 }]);
    expect(screen.getByTestId('summary-action-economy')).toBeInTheDocument();
    expect(screen.getByText('Action Economy')).toBeInTheDocument();
    // 2 goblins × 1 + archmage × 4 = 6 monsters vs party 6 — resolved rows
    // carry no dagger.
    expect(screen.getByTestId('action-economy-party')).toHaveTextContent('6');
    expect(screen.getByTestId('action-economy-monsters')).toHaveTextContent('6');
    expect(screen.getByTestId('action-economy-monsters')).not.toHaveTextContent('†');
  });

  it('shows the em-dash party face while the class tables are unresolved (null)', () => {
    usePartyAttacks.mockReturnValue(null);
    renderStrip();
    expect(screen.getByTestId('action-economy-party')).toHaveTextContent('—');
  });

  it.each([
    // One unknown row (Hydra's variable Multiattack) and several unknown rows
    // (Hydra + unresolvable stub ref) are honest unknowns — excluded from the
    // total, disclosed through the dagger + title, with singular/plural grammar.
    { label: 'one unknown row', monsters: [{ ...HYDRA, qty: 1 }], title: '1 selected monster has no determinate attack count' },
    { label: 'several unknown rows', monsters: [{ ...HYDRA, qty: 1 }, { index: 'gone', name: 'Gone', qty: 2 }], title: '2 selected monsters have no determinate attack count' },
  ])('marks the monster total with a dagger and a $label note', ({ monsters, title }) => {
    usePartyAttacks.mockReturnValue(3);
    renderStrip({ selectedMonsters: monsters });
    expect(screen.getByTestId('action-economy-monsters')).toHaveTextContent('0†');
    expect(screen.getByText('Monsters').closest('.action-economy-side')).toHaveAttribute('title', title);
  });

  it('renders the honest zero for an empty selection (no dagger, default title)', () => {
    usePartyAttacks.mockReturnValue(0);
    renderStrip({ selectedMonsters: [] });
    expect(screen.getByTestId('action-economy-monsters')).toHaveTextContent('0');
    expect(screen.getByText('Monsters').closest('.action-economy-side'))
      .toHaveAttribute('title', 'Attacks the selected monsters make per round');
  });
});
