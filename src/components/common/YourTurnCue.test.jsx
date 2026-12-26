// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// YourTurnCue (player-experience-polish P7) — the device-side "Your turn!"
// pill. Gate law: never on the GM device (the tracker spotlight IS its GM
// face); shown for a creature this device CONTROLS (delegation lane) or for
// its OWN character (the sheet-adjacent leg passes ownTurn).
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import YourTurnCue from './YourTurnCue.jsx';

describe('YourTurnCue gate', () => {
  // Show only when: turn active AND device is not the GM's AND the creature
  // is one this device cares about (controlled OR own). One row per clause —
  // each row kills a distinct mutant of the gate condition.
  it.each([
    {
      name: 'shows for a controlled creature\'s active turn (delegation lane)',
      props: { isActive: true, isLocalhost: false, controlled: true, ownTurn: false },
      shown: true,
    },
    {
      name: 'shows for the device OWN character\'s active turn',
      props: { isActive: true, isLocalhost: false, controlled: false, ownTurn: true },
      shown: true,
    },
    {
      name: 'stays silent on the GM device even for its own active turn',
      props: { isActive: true, isLocalhost: true, controlled: false, ownTurn: true },
      shown: false,
    },
    {
      name: 'stays silent while another creature\'s turn is active',
      props: { isActive: false, isLocalhost: false, controlled: true, ownTurn: true },
      shown: false,
    },
    {
      name: 'stays silent for an uncontrolled creature on a player device',
      props: { isActive: true, isLocalhost: false, controlled: false, ownTurn: false },
      shown: false,
    },
  ])('$name', ({ props, shown }) => {
    render(<YourTurnCue {...props} />);
    if (shown) {
      expect(screen.getByRole('status')).toHaveTextContent('Your turn!');
    } else {
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    }
  });
});
