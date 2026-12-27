// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:46:36
// Trim 2026-12-26 — this lane owns ONE thing: the REAL 2024 disk row for
// Blindness/Deafness (public/data/2024/spells.json) and its flow through the
// real upcast pipeline. Commit eb06097f7 had stripped the row's book-true
// higher_level block ("You can target one additional creature for each spell
// slot level above 2." — 2024 PHB p.248), leaving the spell-detail popup with
// radios: [] (base-level cast only) while both spell books ladder the target
// count; the fix restored higher_level and authored the upcast_at_slot_level
// targets ladder (the sibling 2024 convention) feeding buildUpcastLevels.
//
// Not duplicated here (covered elsewhere — verified 2026-12-26):
// - buildUpcastLevels upcast_at_slot_level fallback lane + slot caps:
//   hooks/combat/useSpellUpcastFlow.test.js
// - ladder radio rendering / slots-row swap / "Slots Remaining" removal:
//   SpellDetailPopup.rendering.test.jsx
// - zero-slot "0 slots" cue + disabled radio: SpellDetailPopup.zeroSlotCue.test.jsx
// - upcast commit payload (isUpcast/upcastLevel): SpellDetailPopup.sp-sp015-summon-upcast.test.jsx
// - base-level commit payload (isUpcast:false): SpellDetailPopup.nonUpcastableSlots.test.jsx
// - slot-level → maxTargets derivation downstream: blindnessDeafnessHandler.test.js
import { render, screen, renderHook } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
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

describe('Blindness/Deafness — 2024 disk row', () => {
  it('carries the book-true higher_level sentence and the slot 2–9 targets ladder (eb06097f7 regression)', () => {
    expect(B_D_ROW, 'blindness-deafness row must exist on disk').toBeTruthy();
    expect(B_D_ROW.higher_level).toEqual([
      'You can target one additional creature for each spell slot level above 2.',
    ]);
    expect(B_D_ROW.upcast_at_slot_level).toEqual({
      2: '1 target', 3: '2 targets', 4: '3 targets', 5: '4 targets',
      6: '5 targets', 7: '6 targets', 8: '7 targets', 9: '8 targets',
    });
  });
});

describe('Blindness/Deafness — disk row through the real upcast pipeline into the popup', () => {
  it('builds the full 2–9 ladder and renders one radio per rung with slot counts, replacing the base-only slots row', () => {
    // The REAL hook transforms the REAL disk row — no fixture ladder anywhere.
    const { result } = renderHook(() => useSpellUpcastFlow(makeFullCasterStats(), CAMPAIGN));
    const rows = result.current.buildUpcastLevels(B_D_ROW);
    expect(rows.map(r => r.level)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
    expect(rows.map(r => r.formula)).toEqual([
      '1 target', '2 targets', '3 targets', '4 targets',
      '5 targets', '6 targets', '7 targets', '8 targets',
    ]);
    expect(rows.map(r => r.availableSlots)).toEqual([4, 4, 4, 4, 3, 3, 2, 1]);

    const { container } = render(
      <SpellDetailPopup
        spell={B_D_ROW}
        playerStats={makeFullCasterStats()}
        campaignName={CAMPAIGN}
        playerLevel={20}
        upcastLevels={rows}
        onClose={vi.fn()}
        onCast={vi.fn()}
      />,
    );

    // The eb06097f7 failure face was radios: [] — every rung must render.
    const radioFor = (level) =>
      screen.getAllByRole('radio').find(r => r.value === String(level));
    for (const level of [2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(radioFor(level), `radio ${level}`).toBeTruthy();
    }
    const rowText = (level) =>
      radioFor(level).closest('.spell-detail-upcast-level').textContent;
    expect(rowText(2)).toContain('1 target');
    expect(rowText(2)).toContain('4 slots');
    expect(rowText(9)).toContain('8 targets');
    expect(rowText(9)).toContain('1 slot');

    // The base-only `Slots Remaining` meta span yields to the ladder.
    expect(container.textContent).not.toContain('Slots Remaining');
  });
});
