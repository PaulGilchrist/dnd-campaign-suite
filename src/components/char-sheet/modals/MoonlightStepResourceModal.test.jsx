// @maintained-by-ai 2026-12-13
// MoonlightStepResourceModal — the resource-POOL conversion modal mounted by
// CharActionModals.jsx (spell slot → Moonlight Step uses). This file pins the
// VACANCY face only: the level 2-9 census + clamp math, the selection →
// conversion flow with its log row, display clamps, shell chrome + dismissal,
// and missing-data robustness. Owned by siblings (NOT re-pinned here):
//   • MoonlightStepResourceModal.full-pool-refusal.test.jsx — the full-pool
//     gate (blocked copy, zero writes/logs) AND the honest level-2 regain
//     path with the exact log row.
//   • MoonlightStepResourceModal.stale-dwell-commit.test.jsx — live-adoption
//     echo lane + commit-time re-read (refuse-before-spend, live-value commits).
//   • MoonlightStepResourceModal.double-press.test.jsx — the same-tick
//     double-press latch lane (fixpass#548 fourth-key class, member 1).
// Consequence: every ladder/CTA assertion below seeds moonlightStepUses BELOW
// max — a full pool replaces ladder + CTA with the .resource-pool-blocked copy.
// Imports-first audit vs MoonlightStepResourceModal.jsx:1-4 — exactly
// getRuntimeValue, setRuntimeBatch (useRuntimeState.js) and addEntry
// (logService.js, async → Promise.resolve stub so handleConvert's .catch
// stays honest). No applyDamage/combatData carriers.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MoonlightStepResourceModal from './MoonlightStepResourceModal.jsx';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeBatch: vi.fn(),
  // The modal subscribes to bucket echoes for live face re-anchoring
  // (stale-dwell fix); stub the listener registration as a no-op remover.
  addStorageChangeListener: vi.fn(() => () => {}),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import * as useRuntimeState from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../services/ui/logService.js';

const makePlayerStats = (overrides = {}) => ({
  name: 'TestCleric',
  spellAbilities: {
    spell_slots_level_1: 4,
    spell_slots_level_2: 3,
    spell_slots_level_3: 3,
    spell_slots_level_4: 1,
    spell_slots_level_5: 1,
    spell_slots_level_6: 0,
    spell_slots_level_7: 0,
    spell_slots_level_8: 0,
    spell_slots_level_9: 0,
  },
  _trackedResources: {
    moonlightStepUses: { max: 2 },
  },
  ...overrides,
});

const makeProps = ({ stats = {}, onClose = vi.fn() } = {}) => ({
  playerStats: makePlayerStats(stats),
  campaignName: 'test-campaign',
  onClose,
});

function getRadios() {
  return document.querySelectorAll('input[type="radio"][name="slotLevel"]');
}

function getConvertBtn() {
  return screen.getByRole('button', { name: /Expend Level \d+ Slot/ });
}

function getSlotRows() {
  return Array.from(document.querySelectorAll('.resource-pool-table tbody tr'));
}

describe('MoonlightStepResourceModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useRuntimeState.getRuntimeValue.mockReturnValue(null);
  });

  it('renders the vacancy face: exact level 2-9 census clamped to stored max, never level 1, with title, hint and CTA', () => {
    // Vacancy seed: a FULL pool swaps the ladder + CTA for the blocked copy,
    // so the convertible face needs an open slot. Character holds 4 level-1
    // slots; a level-1 row would mean the deleted all-levels fantasy path
    // leaked back (disk authors only 'level_2_plus' — test-maintain 🗑 #145).
    useRuntimeState.getRuntimeValue.mockImplementation((charKey, prop) => {
      if (prop === 'spell_slots_level_2') return '1';
      if (prop === 'spell_slots_level_3') return '999';
      if (prop === 'moonlightStepUses') return '1';
      return null;
    });
    render(<MoonlightStepResourceModal {...makeProps()} />);
    expect(screen.getByText('Moonlight Step — Restore Uses')).toBeInTheDocument();
    expect(
      screen.getByText(/Expend a level 2\+ spell slot to regain 1 use of Moonlight Step/)
    ).toBeInTheDocument();
    expect(screen.getByText(/Current uses: 1\/2/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expend Level 2 Slot' })).toBeInTheDocument();
    // Full-text row census: `${level}${available} / ${max}`. Level 2 is the
    // runtime override ('1'), level 3 the 999→max clamp, level 4/5 pass-through
    // stored, 6-9 untouched empties. Ordering + count pin the 2-9 range.
    expect(getSlotRows().map((row) => row.textContent)).toEqual([
      '21 / 3',
      '33 / 3',
      '41 / 1',
      '51 / 1',
      '60 / 0',
      '70 / 0',
      '80 / 0',
      '90 / 0',
    ]);
    // Availability truth: exactly the funded levels are selectable.
    const radios = getRadios();
    expect(Array.from(radios).map((r) => r.disabled)).toEqual([
      false, false, false, false, true, true, true, true,
    ]);
  });

  it('clamps a stale over-max runtime uses count at display (stored 5 > max 2 renders 2/2, never 5/2)', () => {
    // Writers census: no writer exceeds max at write time, but max is dynamic
    // (wisGatedPool over WIS) — a WIS drop can leave stored > max transiently.
    // Display must never render the nonsense uses>max shape.
    useRuntimeState.getRuntimeValue.mockImplementation((charKey, prop) =>
      prop === 'moonlightStepUses' ? '5' : null
    );
    render(<MoonlightStepResourceModal {...makeProps()} />);
    expect(screen.getByText(/Current uses: 2\/2/)).toBeInTheDocument();
    expect(screen.queryByText(/Current uses: 5\/2/)).not.toBeInTheDocument();
  });

  it('defaults to level 2, relabels the CTA on selection, and expends exactly the selected level with the matching log row', () => {
    const onClose = vi.fn();
    // Vacancy seed (full-pool gate era): uses 1/2 so the ladder renders.
    useRuntimeState.getRuntimeValue.mockImplementation((charKey, prop) =>
      prop === 'moonlightStepUses' ? '1' : null
    );
    render(<MoonlightStepResourceModal {...makeProps({ onClose })} />);
    const radios = getRadios();
    expect(radios[0]).toBeChecked(); // level 2 default (conversionRate 'level_2_plus')
    fireEvent.click(radios[2]); // level 4
    expect(getConvertBtn()).toHaveTextContent('Expend Level 4 Slot');
    fireEvent.click(getConvertBtn());
    // Full-shape payload: exactly two writes, nothing else (single-spend pin).
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith('TestCleric', {
      spell_slots_level_4: 0,
      moonlightStepUses: 2, // min(max, live 1 + 1) — restore clamps, never overflows
    }, 'test-campaign');
    // The log interpolates the SELECTED level, not a hardcoded 2 (the sibling
    // full-pool-refusal test pins the level-2 happy path with its own row).
    expect(addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'ability_use',
      characterName: 'TestCleric',
      abilityName: 'Moonlight Step',
      description:
        'TestCleric expended a level 4 spell slot to restore 1 use of Moonlight Step (2/2).',
      timestamp: expect.any(Number),
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens inert on the checked-but-unfunded default when level 2 is exhausted, then converts from a funded level', () => {
    // selectedLevel is hardcoded 2 in source regardless of funding — the modal
    // must open disabled-and-selected on level 2 and only arm once a funded
    // radio wins. Vacancy seed (full-pool gate era) so the ladder renders.
    useRuntimeState.getRuntimeValue.mockImplementation((charKey, prop) =>
      prop === 'moonlightStepUses' ? '1' : null
    );
    const onClose = vi.fn();
    render(<MoonlightStepResourceModal {...makeProps({
      onClose,
      stats: { spellAbilities: {
        spell_slots_level_1: 4,
        spell_slots_level_2: 0, // exhausted — the hardcoded default selection
        spell_slots_level_3: 3,
        spell_slots_level_4: 1,
        spell_slots_level_5: 1,
        spell_slots_level_6: 0,
        spell_slots_level_7: 0,
        spell_slots_level_8: 0,
        spell_slots_level_9: 0,
      } },
    })} />);
    const radios = getRadios();
    expect(radios[0]).toBeDisabled();
    expect(radios[0]).toBeChecked();
    const convertBtn = getConvertBtn();
    expect(convertBtn).toHaveTextContent('Expend Level 2 Slot');
    expect(convertBtn).toBeDisabled();
    fireEvent.click(radios[1]); // level 3 is funded (3/3)
    expect(getConvertBtn()).toHaveTextContent('Expend Level 3 Slot');
    fireEvent.click(getConvertBtn());
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith('TestCleric', {
      spell_slots_level_3: 2,
      moonlightStepUses: 2,
    }, 'test-campaign');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('mounts on the shared sp-overlay shell; Escape/Cancel close, overlay click does not, and the key listener detaches on unmount', () => {
    // Vacancy seed so the ladder (inside the shell body) renders.
    useRuntimeState.getRuntimeValue.mockImplementation((charKey, prop) =>
      prop === 'moonlightStepUses' ? '1' : null
    );
    const onClose = vi.fn();
    const { container, unmount } = render(<MoonlightStepResourceModal {...makeProps({ onClose })} />);
    // Census pin (run-AC sibling port of 603e86717): the standard sheet-modal
    // overlay locator FINDS this modal (the old INLINE `.resource-pool-overlay`
    // root false-cleared it), and the resource-pool-* content classes survive
    // inside the shell. Entrance-focus adoption itself is pinned by the
    // sp-overlay-entrance-focus-census lock + the hook's own unit tests.
    const overlay = document.querySelector('.sp-overlay, .popup-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay).toHaveClass('no-print');
    expect(document.querySelector('.resource-pool-overlay')).toBeNull();
    expect(overlay.querySelector('.sp-modal > .sp-header')).not.toBeNull();
    expect(overlay.querySelector('.sp-modal > .sp-body')).not.toBeNull();
    expect(overlay.querySelector('.sp-modal > .sp-actions')).not.toBeNull();
    expect(overlay.querySelector('.resource-pool-table')).not.toBeNull();
    // Dismissal: overlay click is inert; Escape and Cancel close; the key
    // listener is removed on unmount (no zombie handler).
    fireEvent.click(container.querySelector('.sp-overlay'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders the honest blocked face when optional slot/resource data is missing', () => {
    // The optional-chaining reads must not crash on absent data; maxUses 0
    // defaults the pool to full (0/0), so the ladder is replaced by the
    // blocked copy entirely (full-pool gate era).
    render(<MoonlightStepResourceModal {...makeProps({
      stats: { spellAbilities: undefined, _trackedResources: undefined },
    })} />);
    expect(screen.getByText(/Current uses: 0\/0/)).toBeInTheDocument();
    expect(screen.getByText('Your Moonlight Step uses are already full.')).toBeInTheDocument();
    expect(document.querySelector('.resource-pool-table')).toBeNull();
    expect(screen.queryByRole('button', { name: /Expend Level \d+ Slot/ })).not.toBeInTheDocument();
  });
});
