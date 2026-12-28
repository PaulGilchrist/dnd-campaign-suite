// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:22:57
// Lane: the Select-tool marquee exclusion cue on player tokens (backlog
// RH 2026-11-24). The marquee (useSelectMove) selects WALL CELLS +
// placedItems ONLY — players[] tokens are the documented lane split handed
// to usePlayerDragging (useSelectMove.test.js header). This file pins the
// spectacle that explains the split: armed → cue class + dashed ring +
// cause-naming <title> on EVERY token, and the ring is pointer-inert so it
// never eats the drag/menu lanes; ANY other tool state → cue DOM fully
// absent. The marquee law itself is pinned by useSelectMove.test.js; the
// toolbar arm/disarm wiring by Map.tool-interlock.test.jsx; token pointer
// routing, selection chrome and the fog cull by Players.test.jsx — none of
// those are re-pinned here.
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Players from './Players.jsx';
import { TOOL_NONE, TOOL_PAINT, TOOL_ERASE, TOOL_SELECT } from '../../config/mapConfig';

const CELL = 40;
const gridCenterX = (gx) => gx * CELL + CELL / 2;
const gridCenterY = (gy) => gy * CELL + CELL / 2;
const CUE_TITLE = 'Player tokens aren\u2019t group-selectable \u2014 drag them individually';

const players = [
  { id: 'p1', name: 'Thorin', gridX: 2, gridY: 3 },
  { id: 'p2', name: 'Gimli', gridX: 4, gridY: 3 },
];

const renderLayer = (props = {}) =>
  render(
    <svg>
      <Players
        players={players}
        characters={[]}
        gridCenterX={gridCenterX}
        gridCenterY={gridCenterY}
        isLocalhost
        handlePointerDown={vi.fn()}
        setSelectedPlayer={vi.fn()}
        campaignName="test-campaign"
        {...props}
      />
    </svg>
  );

describe('Players — Select-tool "not group-selectable" cue', () => {
  it('Select armed: every token carries the cue class, dashed ring and cause-naming title', () => {
    const { container } = renderLayer({ tool: TOOL_SELECT });
    const groups = container.querySelectorAll('g.creature-group');
    expect(groups).toHaveLength(players.length);
    for (const group of groups) {
      expect(group).toHaveClass('not-group-selectable');
      const ring = group.querySelector('circle.not-group-select-ring');
      expect(ring).toBeInTheDocument();
      // Decorative layer must never eat the drag/menu pointer lanes.
      expect(ring).toHaveAttribute('pointer-events', 'none');
      const title = group.querySelector('title');
      expect(title).toBeInTheDocument();
      expect(title.textContent).toBe(CUE_TITLE);
    }
  });

  it('any non-Select tool state (absent/none/paint/erase) leaves the cue DOM fully absent', () => {
    const states = [
      ['no tool prop', {}],
      [TOOL_NONE, { tool: TOOL_NONE }],
      [TOOL_PAINT, { tool: TOOL_PAINT }],
      [TOOL_ERASE, { tool: TOOL_ERASE }],
    ];
    for (const [label, props] of states) {
      const { container, unmount } = renderLayer(props);
      // The tokens themselves still render — absence is the tool gate, not a blank layer.
      expect(container.querySelectorAll('g.creature-group'), label).toHaveLength(players.length);
      expect(container.querySelectorAll('.not-group-selectable'), label).toHaveLength(0);
      expect(container.querySelectorAll('circle.not-group-select-ring'), label).toHaveLength(0);
      expect(container.querySelectorAll('title'), label).toHaveLength(0);
      unmount();
    }
  });
});
