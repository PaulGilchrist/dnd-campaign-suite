// SheetMiniStatBar (player-experience-polish P5) — pure render of the sheet's
// existing stats: AC / live HP / effective speed / condition count. The live
// HP leg is the contract that matters (verification: a change from another
// tab must update the bar — here the currentHp prop IS the runtime read, so
// the fallback face is the only pure branch to pin).
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import SheetMiniStatBar from './SheetMiniStatBar.jsx';

const STATS = { armorClass: 12, hitPoints: 59, speed: 30 };

describe('SheetMiniStatBar', () => {
  it('renders AC, live/max HP, the effective speed and the condition count', () => {
    render(<SheetMiniStatBar playerStats={STATS} currentHp={55} conditions={['Poisoned', 'Frightened']} speed={25} />);
    const bar = screen.getByTestId('sheet-mini-statbar');
    expect(bar).toHaveTextContent('AC 12');
    expect(bar).toHaveTextContent('HP 55/59');
    expect(bar).toHaveTextContent('Spd 25');
    expect(bar).toHaveTextContent('Cond 2');
  });

  it('falls back to the file max when no live HP key exists yet, and to zero conditions for a non-array', () => {
    render(<SheetMiniStatBar playerStats={STATS} currentHp={null} conditions={null} speed={30} />);
    const bar = screen.getByTestId('sheet-mini-statbar');
    expect(bar).toHaveTextContent('HP 59/59');
    expect(bar).toHaveTextContent('Cond 0');
  });
});