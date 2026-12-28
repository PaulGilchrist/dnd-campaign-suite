// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 12:21:11
// Lane: the placed-creature-token lane after the chip hoist (backlog
// RG 2026-11-19 occlusion fix). Monster/NPC status chips moved to the shared
// hoisted TokenStatusLayer (chip laws + visibility/ghost cull pinned by
// TokenStatusLayer.test.jsx). This file pins that PlacedItems itself keeps
// ZERO chip DOM on its LIVE faces — creature AND prop rows, with conditions
// seeded under BOTH item names so a chip mechanism re-keyed to any placed
// item would have rows to paint. The ghost face (conditions seeded, fogged +
// ghostCells pass, zero chips) is pinned once in PlacedItems.last-known.test
// .jsx ("a ghost clones no live status chips") and is NOT duplicated here.
import { render } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import PlacedItems, { baseProps } from './PlacedItems.test-utils';
import { getStore, setRuntimeObject } from '../../hooks/runtime/useRuntimeState.js';

const CAMPAIGN = 'test-campaign';

const monster = () => ({
  id: 'token-1', name: 'Goblin 2', type: 'monster',
  gridX: 3, gridY: 3, visible: true,
});

const barrel = () => ({
  id: 'barrel-1', name: 'Barrel', type: 'barrel',
  gridX: 1, gridY: 1, visible: true,
});

describe('PlacedItems — no chip DOM in the token lane (chips hoisted)', () => {
  beforeEach(() => {
    getStore('Goblin 2').clear();
    getStore('Barrel').clear();
    getStore('campaign').clear();
  });

  it('live faces paint no status chip DOM: creature + prop rows both render, neither carries indicators', () => {
    // Conditions seeded under BOTH item names: a chip mechanism re-keyed to
    // any placed item (creature or prop) would have rows to paint.
    setRuntimeObject('Goblin 2', { activeConditions: ['blinded'] }, CAMPAIGN, true);
    setRuntimeObject('Barrel', { activeConditions: ['poisoned'] }, CAMPAIGN, true);
    setRuntimeObject('campaign', { targetEffects: [{ target: 'Goblin 2', effect: 'sanctuary', source: 'Cleric' }] }, CAMPAIGN, true);
    const { container } = render(
      <PlacedItems {...baseProps} placedItems={[monster(), barrel()]} />
    );
    // Both faces actually paint, so the zero-counts below are not vacuous.
    expect(container.querySelectorAll('g.npc-group')).toHaveLength(1);
    expect(container.querySelectorAll('g.placed-item')).toHaveLength(1);
    // Zero chip DOM — the hoisted TokenStatusLayer owns all of it.
    expect(container.querySelectorAll('g.token-status-indicators')).toHaveLength(0);
    expect(container.querySelectorAll('g.token-status-chip')).toHaveLength(0);
  });
});