// YourTurnCue (player-experience-polish P7) — the device-side "Your turn!"
// pill. Gate law: never on the GM device (the tracker spotlight IS its GM
// face); shown for a creature this device CONTROLS (delegation lane) or for
// its OWN character (the sheet-adjacent leg passes ownTurn).
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import YourTurnCue from './YourTurnCue.jsx';

describe('YourTurnCue gate', () => {
  it('shows for an active controlled creature on a player device', () => {
    render(<YourTurnCue isActive isLocalhost={false} controlled ownTurn={false} />);
    expect(screen.getByRole('status')).toHaveTextContent('Your turn!');
  });

  it('shows for the player device OWN active character (P7 own-turn leg)', () => {
    render(<YourTurnCue isActive isLocalhost={false} controlled={false} ownTurn />);
    expect(screen.getByRole('status')).toHaveTextContent('Your turn!');
  });

  it('stays silent on the GM device even for its own active turn', () => {
    render(<YourTurnCue isActive isLocalhost controlled={false} ownTurn />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('stays silent for another creature\'s turn on a player device', () => {
    render(<YourTurnCue isActive={false} isLocalhost={false} controlled ownTurn />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('stays silent for an uncontrolled creature on a player device', () => {
    render(<YourTurnCue isActive isLocalhost={false} controlled={false} ownTurn={false} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});