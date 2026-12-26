// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-03
// Improvement 2026-12-03 (run AF backlog) — Blindness/Deafness must ride the
// REAL 2024 disk row, not a fixture: commit eb06097f7 had stripped the row's
// book-true higher_level block ("You can target one additional creature for
// each spell slot level above 2." — 2024 PHB p.248), leaving the spell-detail
// popup with radios: [] (base-level cast only) while both spell books ladder
// the target count. The fix restores higher_level and authors an
// upcast_at_slot_level targets ladder (the sibling 2024 convention — Animal
// Friendship/Bane rows) feeding the EXISTING buildUpcastLevels lane. Pins:
//  (a) the disk row itself: non-null higher_level with the book sentence +
//      ladder keys 2–9 with "N target(s)" rungs;
//  (b) the popup renders the ladder from that row: radios 2–9 with slot
//      counts, the drain face on a zero-slot rung (the 08ba70b15 `0 slots`
//      cue), and NO base-only "Slots Remaining" span (the ladder replaces it);
//  (c) the commit carries the chosen level onward ({ isUpcast, upcastLevel })
//      — the payload lane blindnessDeafnessHandler derives
//      maxTargets = 1 + (slotLevel − 2) from.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import SpellDetailPopup from './SpellDetailPopup.jsx';
import { useSpellUpcastFlow } from '../../../hooks/combat/useSpellUpcastFlow.js';
import spells2024 from '../../../../public/data/2024/spells.json';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
  getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../../services/ui/sanitize.js', () => ({
  sanitizeHtml: (html) => html,
}));

const CAMPAIGN = 'test-campaign';

const B_D_ROW = spells2024.find(s => s.index === 'blindness-deafness');

// lv20 full-caster slot bucket (wizard table): 4/4/4/4/4/3/3/2/1.
const makeFullCasterStats = () => ({
  name: 'DivinationWizard',
  rules: '2024',
  level: 20,
  class: { name: 'Wizard' },
  abilities: [{ name: 'Intelligence', bonus: 5 }],
  proficiency: 6,
  spellAbilities: {
    spell_slots_level_1: 4,
    spell_slots_level_2: 4,
    spell_slots_level_3: 4,
    spell_slots_level_4: 4,
    spell_slots_level_5: 4,
    spell_slots_level_6: 3,
    spell_slots_level_7: 3,
    spell_slots_level_8: 2,
    spell_slots_level_9: 1,
    saveDc: 19,
    toHit: 11,
    modifier: 5,
    spells: [],
  },
  automation: { passives: [], actions: [] },
});

describe('Blindness/Deafness — restored 2024 disk row', () => {
  it('carries the book-true higher_level sentence (eb06097f7 regression fixed)', () => {
    expect(B_D_ROW).toBeTruthy();
    expect(B_D_ROW.higher_level).toEqual([
      'You can target one additional creature for each spell slot level above 2.',
    ]);
  });

  it('authors the targets ladder rungs 2–9 (1 target at L2, +1 per level above 2)', () => {
    expect(B_D_ROW.upcast_at_slot_level).toEqual({
      2: '1 target', 3: '2 targets', 4: '3 targets', 5: '4 targets',
      6: '5 targets', 7: '6 targets', 8: '7 targets', 9: '8 targets',
    });
  });

  it('buildUpcastLevels turns the disk row into ladder rows 2–9 with slot counts', () => {
    const { result } = renderHook(() => useSpellUpcastFlow(makeFullCasterStats(), CAMPAIGN));
    const rows = result.current.buildUpcastLevels(B_D_ROW);
    expect(rows.map(r => r.level)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
    expect(rows.map(r => r.formula)).toEqual([
      '1 target', '2 targets', '3 targets', '4 targets',
      '5 targets', '6 targets', '7 targets', '8 targets',
    ]);
    expect(rows.map(r => r.availableSlots)).toEqual([4, 4, 4, 4, 3, 3, 2, 1]);
  });
});

describe('Blindness/Deafness — spell-detail popup ladder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderPopup = (upcastLevels) => {
    const onCast = vi.fn();
    const utils = render(
      <SpellDetailPopup
        spell={B_D_ROW}
        playerStats={makeFullCasterStats()}
        campaignName={CAMPAIGN}
        playerLevel={20}
        upcastLevels={upcastLevels}
        onClose={vi.fn()}
        onCast={onCast}
      />,
    );
    return { onCast, ...utils };
  };

  const radioFor = (level) =>
    screen.getAllByRole('radio').find(r => r.value === String(level));

  const ladderRows = (drainedLevel) =>
    [2, 3, 4, 5, 6, 7, 8, 9].map(level => ({
      level,
      formula: B_D_ROW.upcast_at_slot_level[String(level)],
      availableSlots: level === drainedLevel ? 0 : (level >= 6 ? (level >= 8 ? (level === 8 ? 2 : 1) : 3) : 4),
    }));

  it('renders radios 2–9 with the targets formulas and slot counts — the old radios: [] face is dead', () => {
    const { container } = renderPopup(ladderRows(null));

    for (const level of [2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(radioFor(level), `radio ${level}`).toBeTruthy();
    }
    const slotsFor = (level) =>
      radioFor(level).closest('.spell-detail-upcast-level').textContent;
    expect(slotsFor(2)).toContain('1 target');
    expect(slotsFor(2)).toContain('4 slots');
    expect(slotsFor(9)).toContain('8 targets');
    expect(slotsFor(9)).toContain('1 slot');

    // The base-only `Slots Remaining` meta span yields to the ladder.
    expect(container.textContent).not.toContain('Slots Remaining');
  });

  it('shows the zero-slot cue face on a drained rung (9th slot spent)', () => {
    renderPopup(ladderRows(9));

    const slotSpan = radioFor(9)
      .closest('.spell-detail-upcast-level')
      .querySelector('.spell-detail-upcast-slots');
    expect(slotSpan.textContent).toBe('0 slots');
    expect(radioFor(9)).toBeDisabled();
  });

  it('committing at level 3 carries isUpcast + upcastLevel: 3 into the cast payload', () => {
    const { onCast } = renderPopup(ladderRows(null));

    fireEvent.click(radioFor(3));
    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/i }));

    expect(onCast).toHaveBeenCalledTimes(1);
    const [castSpell] = onCast.mock.calls[0];
    expect(castSpell.name).toBe('Blindness/Deafness');
    expect(castSpell.isUpcast).toBe(true);
    expect(castSpell.upcastLevel).toBe(3);
  });

  it('base-level (2) commit stays byte-honest: no isUpcast flag', () => {
    const { onCast } = renderPopup(ladderRows(null));

    fireEvent.click(screen.getByRole('button', { name: /Cast Spell/i }));

    expect(onCast).toHaveBeenCalledTimes(1);
    const [castSpell] = onCast.mock.calls[0];
    expect(castSpell.isUpcast).toBe(false);
    expect(castSpell.upcastLevel).toBeUndefined();
  });
});
