// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:12:02
//
// ── MassCureWoundsModal — picker live-HP + vacancy-cue + dead-gate lane ──
// Backlog 2026-12-09 run CL: the MCW host rendered bare-name rows while the
// Aura of Vitality / Healing Word pickers showed `Name 50/103 HP (49%)` +
// `At full HP` cues. The host now mirrors that pattern (reanchorTargetsToLiveBoard
// + liveHp + fullHpCue), and the multi-select modal rides the shared
// SecondaryTargetModal laws. Faces locked here (mirror of
// CharBonusActions.healingWordVacancyCue.test.jsx on the single-target lane):
//   1. every candidate row renders its live bucket HP (`7/11 HP (64%)` chip +
//      `N of M HP` aria segment), bucket-first over the baked 1/1 cs row;
//   2. a full-HP candidate gains the informs-only `At full HP` cue and its
//      row stays SELECTABLE — confirm still routes the selected names array
//      to onConfirm unchanged;
//   3. a dead board candidate is stamped, cued `Dead`, GATED (checkbox
//      disabled, never selects), and sinks LAST via partitionDeadLast.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MassCureWoundsModal from './MassCureWoundsModal.jsx';

const { buckets, board } = vi.hoisted(() => ({
  // Character HP buckets (name → key → stored value).
  buckets: {},
  // Live combat board rows consumed by getCombatSummary.
  board: { creatures: [] },
}));

// Full mock factories (CharBonusActions.healingWordVacancyCue convention):
// an importOriginal SPREAD here captures the REAL getCombatSummary binding
// inside liveTargetHp.js through the component graph's module cycle — the
// re-anchor then sees an empty board and the rows strand bare-name. The
// explicit-shape factories keep the mocked boundary intact.
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((name, key) => buckets[name]?.[key] ?? null),
  useRuntimeValue: vi.fn((name, key) => buckets[name]?.[key] ?? null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => board),
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
  loadMapData: vi.fn(() => Promise.resolve({})),
}));

const CAMPAIGN = 'test-campaign';

function renderMassCurePicker(onConfirm = vi.fn()) {
  // Producer shape (massHealUtils): bare names. Goblin is rolled FIRST so a
  // dead-first board order proves the partitionDeadLast re-ordering.
  render(<MassCureWoundsModal
    creatureTargets={['Goblin', 'WoundedAlly', 'FullAlly']}
    maxTargets={6}
    campaignName={CAMPAIGN}
    onConfirm={onConfirm}
    onSkip={() => {}}
  />);
  return onConfirm;
}

describe('MassCureWoundsModal - picker live HP + At full HP cue + dead gate', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.keys(buckets).forEach(k => delete buckets[k]);
    Object.assign(buckets, {
      WoundedAlly: { currentHitPoints: 7, hitPoints: 11 },
      FullAlly: { currentHitPoints: 11, hitPoints: 11 },
    });
    // PC rows are campaign-select 1/1 placeholders — the bucket is the HP
    // truth (Known-Quirks law), so `7/11` below proves bucket-first resolution.
    board.creatures = [
      { name: 'Goblin', type: 'monster', currentHp: 0, maxHp: 7 },
      { name: 'WoundedAlly', type: 'player', currentHp: 1, maxHp: 1 },
      { name: 'FullAlly', type: 'player', currentHp: 1, maxHp: 1 },
    ];
  });

  it('renders each candidate row with its live bucket HP (same face as the AoV/Healing Word pickers)', () => {
    renderMassCurePicker();

    const wounded = screen.getByRole('checkbox', { name: 'WoundedAlly, 7 of 11 HP' });
    expect(wounded).toBeEnabled();
    expect(screen.getByText('7/11 HP (64%)')).toBeInTheDocument();
    // The wounded row carries no vacancy cue; only the full-HP row does.
    expect(document.querySelectorAll('.secondary-target-full-hp')).toHaveLength(1);
  });

  it('cues a full-HP candidate `At full HP` and keeps the row selectable — confirm still routes the names array', () => {
    const onConfirm = renderMassCurePicker();

    const full = screen.getByRole('checkbox', { name: 'FullAlly, 11 of 11 HP, At full HP' });
    const cue = screen.getByText('At full HP');
    expect(cue).toHaveClass('secondary-target-full-hp');
    expect(cue.getAttribute('title')).toContain('already at full HP');

    // Cue informs only: the row checks and the confirm commits the selected
    // names array — the commit/ledger payload shape is unchanged.
    const confirmBtn = screen.getByRole('button', { name: /Cure/ });
    expect(confirmBtn).toBeDisabled();
    fireEvent.click(full);
    fireEvent.click(screen.getByRole('button', { name: /Cure \(1\)/ }));
    expect(onConfirm).toHaveBeenCalledWith(['FullAlly']);
  });

  it('gates the dead candidate (disabled, `Dead` cue, never selects) and sinks it last via partitionDeadLast', () => {
    const onConfirm = renderMassCurePicker();

    const dead = screen.getByRole('checkbox', { name: 'Goblin, 0 of 7 HP, Dead' });
    expect(dead).toBeDisabled();
    const cue = screen.getByText('Dead');
    expect(cue).toHaveClass('secondary-target-dead');
    // The gate's honest disclosure rides the tooltip — this component's OWN
    // copy constant (the SecondaryTargetModal wording is pinned by dead-cue).
    expect(cue.getAttribute('title')).toContain('healing does not revive the dead');
    const row = cue.closest('.secondary-target-row');
    expect(row).toHaveClass('secondary-target-disabled');

    // Dead-last ordering: the board order was Goblin, WoundedAlly, FullAlly.
    const rows = [...document.querySelectorAll('.secondary-target-list .secondary-target-row')];
    expect(rows.map(r => r.querySelector('.secondary-target-name strong').textContent))
      .toEqual(['WoundedAlly', 'FullAlly', 'Goblin']);

    // Neither the label click nor the checkbox selects — the confirm stays
    // disabled, so a dead target can never be committed through this host.
    fireEvent.click(row);
    fireEvent.click(dead);
    expect(screen.getByRole('button', { name: /Cure/ })).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
