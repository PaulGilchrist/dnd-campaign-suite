// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:57:52
/* Lane: sidebar dice tray → 3D stage wiring + campaign log.
 * The stage is mocked at its module (the real DiceScene needs WebGL); the
 * stub records its props so tests drive the settle callback directly. The log
 * row is stamped WHEN THE DIE SETTLES (the scene reports the face value), so
 * the logged value is always the face the table saw — this file locks that
 * contract for every die label (d20 + d100 share the one wiring path; the
 * d100 pair-sum math itself is owned by dice-roller/diceUtils.test.js), plus
 * the retired auto-hide: the die stays until dismissed (the old DicePopup
 * auto-hide lane is gone; a re-roll swaps the die in place).
 * Author attribution (log-honesty standard — no characterName → empty author
 * slot, never fabricated): an active character's roll stamps THAT character's
 * name; no character on the GM machine keeps the documented 'GM'; no character
 * on a visitor stamps NO characterName at all (the misattribution fix).
 * React.lazy mounts the stub a microtask after the click — every mount
 * assertion goes through findByTestId. */
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Sidebar from './Sidebar.jsx';

// Stub logService so Sidebar.addEntry stays off the network.
const { mockAddEntry, stage } = vi.hoisted(() => ({
  mockAddEntry: vi.fn().mockResolvedValue({ id: 'r1' }),
  stage: { current: null },
}));
vi.mock('../../services/ui/logService.js', () => ({
  getLog: vi.fn().mockResolvedValue([]),
  addEntry: mockAddEntry,
}));
// The lazy DiceStage resolves to this stub: it records the latest props and
// renders a dismiss button riding the real onDismiss lane.
vi.mock('../dice-roller/DiceStage.jsx', () => ({
  default: (props) => {
    stage.current = props;
    return (
      <div data-testid="dice-stage-stub" data-die-type={props.dieType}>
        <button data-testid="dice-hit" onClick={props.onDismiss}>dismiss</button>
      </div>
    );
  },
}));

function renderSidebar({ activeCharacter = null, isLocalhost = true } = {}) {
  return render(
    <Sidebar
      campaignName="test-campaign"
      characters={[]}
      activeCharacter={activeCharacter}
      isLocalhost={isLocalhost}
      activeView="charSheet"
    />
  );
}

function fireResult(value) {
  act(() => {
    stage.current.onResult(value);
  });
}

beforeEach(() => {
  mockAddEntry.mockClear();
  stage.current = null;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Sidebar dice tray → campaign log', () => {
  it('mounts the 3D stage with the clicked die type and logs NOTHING yet', async () => {
    renderSidebar();
    fireEvent.click(screen.getByTitle('Roll d20'));
    expect(await screen.findByTestId('dice-stage-stub')).toHaveAttribute('data-die-type', 'd20');
    // The value does not exist until the die settles — no click-time row.
    expect(mockAddEntry).not.toHaveBeenCalled();
  });

  it.each([
    ['d20', 17],
    ['d100', 37],
  ])('no active character on the GM machine: keeps the documented %s GM roll entry stamped with the SETTLED face value (%i)', async (die, value) => {
    renderSidebar(); // activeCharacter=null, isLocalhost — the GM branch
    fireEvent.click(screen.getByTitle(`Roll ${die}`));
    expect(await screen.findByTestId('dice-stage-stub')).toHaveAttribute('data-die-type', die);
    fireResult(value);
    expect(mockAddEntry).toHaveBeenCalledTimes(1);
    expect(mockAddEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'roll',
      rollType: 'dice',
      characterName: 'GM',
      name: `Dice Tray ${die}`,
      rolls: [value],
      total: value,
      formula: die,
    });
  });

  it("an active character rolls: stamps THAT character's name, never the GM", async () => {
    renderSidebar({ activeCharacter: { name: 'AasimarTest' } });
    fireEvent.click(screen.getByTitle('Roll d20'));
    expect(await screen.findByTestId('dice-stage-stub')).toHaveAttribute('data-die-type', 'd20');
    fireResult(14);
    expect(mockAddEntry).toHaveBeenCalledTimes(1);
    expect(mockAddEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'roll',
      rollType: 'dice',
      characterName: 'AasimarTest',
      name: 'Dice Tray d20',
      rolls: [14],
      total: 14,
      formula: 'd20',
    });
  });

  it('a VISITOR with no active character: NO characterName key — the honest empty author slot, never a fabricated GM', async () => {
    renderSidebar({ activeCharacter: null, isLocalhost: false });
    fireEvent.click(screen.getByTitle('Roll d20'));
    expect(await screen.findByTestId('dice-stage-stub')).toHaveAttribute('data-die-type', 'd20');
    fireResult(9);
    expect(mockAddEntry).toHaveBeenCalledTimes(1);
    const entry = mockAddEntry.mock.calls[0][1];
    expect(entry).not.toHaveProperty('characterName');
    expect(entry).toEqual({
      type: 'roll',
      rollType: 'dice',
      name: 'Dice Tray d20',
      rolls: [9],
      total: 9,
      formula: 'd20',
    });
  });

  it('a re-roll swaps the die in place and logs one row per settle', async () => {
    renderSidebar();
    fireEvent.click(screen.getByTitle('Roll d20'));
    await screen.findByTestId('dice-stage-stub');
    fireResult(20);
    fireEvent.click(screen.getByTitle('Roll d6'));
    expect(screen.getByTestId('dice-stage-stub')).toHaveAttribute('data-die-type', 'd6');
    expect(mockAddEntry).toHaveBeenCalledTimes(1); // the d6 has not settled yet
    fireResult(4);
    expect(mockAddEntry).toHaveBeenCalledTimes(2);
    expect(mockAddEntry).toHaveBeenLastCalledWith('test-campaign', expect.objectContaining({
      name: 'Dice Tray d6',
      total: 4,
    }));
  });

  it('clicking the die dismisses it — no extra log row', async () => {
    renderSidebar();
    fireEvent.click(screen.getByTitle('Roll d20'));
    await screen.findByTestId('dice-stage-stub');
    fireResult(9);
    fireEvent.click(screen.getByTestId('dice-hit'));
    expect(screen.queryByTestId('dice-stage-stub')).not.toBeInTheDocument();
    expect(mockAddEntry).toHaveBeenCalledTimes(1);
  });

  it('the die stays until dismissed — the retired popup auto-hide never fires', async () => {
    vi.useFakeTimers();
    try {
      renderSidebar();
      fireEvent.click(screen.getByTitle('Roll d20'));
      // The lazy mount microtask must flush under fake timers too.
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByTestId('dice-stage-stub')).toBeInTheDocument();
      fireResult(13);
      // Far past the old 4s popup window: the stage is still up, one row.
      act(() => {
        vi.advanceTimersByTime(30000);
      });
      expect(screen.getByTestId('dice-stage-stub')).toBeInTheDocument();
      expect(mockAddEntry).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});