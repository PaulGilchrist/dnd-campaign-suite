// @maintained-by-ai 2026-12-13
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import * as useRuntimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as combatData from '../../../services/encounters/combatData.js';
import * as logService from '../../../services/ui/logService.js';
import ResourcePoolModal from './ResourcePoolModal.jsx';

// ── Mocked modules ──

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeBatch: vi.fn(),
  // The modal subscribes to bucket echoes for live face re-anchoring
  // (stale-dwell fix); stub the listener registration as a no-op remover.
  addStorageChangeListener: vi.fn(() => () => {}),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// ── Fixtures & helpers ──

// Druid template: 4/3/2 slots at levels 1-3, none higher; 2 max Wild Shape uses.
function makePlayerStats(overrides = {}) {
  return {
    name: 'Druid1',
    spellAbilities: {
      spell_slots_level_1: 4,
      spell_slots_level_2: 3,
      spell_slots_level_3: 2,
      spell_slots_level_4: 0,
      spell_slots_level_5: 0,
      spell_slots_level_6: 0,
      spell_slots_level_7: 0,
      spell_slots_level_8: 0,
      spell_slots_level_9: 0,
    },
    _trackedResources: {
      wildShapeUses: { max: 2 },
    },
    ...overrides,
  };
}

const FWD = { conversion: 'spell_slot_to_wild_shape' };
const REV = { reverseConversion: 'wild_shape_to_spell_slot' };
const ARCH = { conversion: 'wild_shape_to_spell_slot', conversionRate: '2_levels_per_use' };

function renderModal(playerStats, automation, onClose) {
  const handleClose = onClose ?? vi.fn();
  return {
    ...render(
      <ResourcePoolModal
        playerStats={playerStats ?? makePlayerStats()}
        campaignName="test-campaign"
        automation={automation ?? {}}
        onClose={handleClose}
      />
    ),
    handleClose,
  };
}

function setupRuntimeMock(returnValues) {
  useRuntimeState.getRuntimeValue.mockImplementation((name, key) => returnValues[key] ?? null);
}

function getSlotRows() {
  return [...document.querySelectorAll('.resource-pool-table tbody tr')];
}

function findRowByCell(cell, text) {
  return getSlotRows().find((row) => row.children[cell]?.textContent === String(text));
}

beforeEach(() => {
  vi.clearAllMocks();
  // Pin deterministic defaults (clearAllMocks alone would leak per-test impls).
  useRuntimeState.getRuntimeValue.mockImplementation(() => null);
  combatData.getCurrentCombatRound.mockReturnValue(1);
  logService.addEntry.mockImplementation(() => Promise.resolve());
});

// ── Dismissal ──

describe('ResourcePoolModal dismissal', () => {
  it('renders header and closes via Cancel or Escape, but ignores overlay and modal clicks', () => {
    const { handleClose } = renderModal();
    expect(screen.getByText('Wild Resurgence')).toBeInTheDocument();
    expect(screen.getByText(/Convert between Wild Shape uses and spell slots/i)).toBeInTheDocument();

    // Run-AB census pin: the mounted modal is found by the standard sheet-modal
    // overlay locator on the shared sp-overlay shell (sp-overlay adoption).
    const overlay = document.querySelector('.sp-overlay, .popup-overlay');
    expect(overlay?.querySelector('.sp-modal')).not.toBeNull();

    fireEvent.click(overlay);
    fireEvent.click(overlay.querySelector('.sp-modal'));
    expect(handleClose).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(handleClose).toHaveBeenCalledTimes(2);
  });
});

// ── Section visibility (automation mode wiring) ──

describe('ResourcePoolModal section visibility', () => {
  it('shows each conversion section only for its configured automation mode', () => {
    // Forward + reverse without archdruid rate: both plain sections, no Nature Magician.
    const fwdRev = renderModal(
      makePlayerStats(),
      { conversion: FWD.conversion, reverseConversion: REV.reverseConversion }
    );
    expect(screen.getByRole('heading', { name: /Spell Slot.*Wild Shape/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Wild Shape.*Spell Slot/i })).toBeInTheDocument();
    expect(screen.queryByText('Nature Magician')).not.toBeInTheDocument();
    fwdRev.unmount();

    // Archdruid rate replaces the plain reverse section with Nature Magician.
    const arch = renderModal(makePlayerStats(), { ...ARCH, reverseConversion: REV.reverseConversion });
    expect(screen.getByText('Nature Magician')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Wild Shape.*Spell Slot/i })).not.toBeInTheDocument();
    arch.unmount();

    // Unconfigured automation shows no conversion sections at all.
    const empty = renderModal();
    expect(screen.queryByRole('heading', { name: /Spell Slot.*Wild Shape/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Wild Shape.*Spell Slot/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Nature Magician')).not.toBeInTheDocument();
    empty.unmount();
  });
});

// ── Forward conversion: Wild Resurgence (spell slot -> Wild Shape) ──

describe('ResourcePoolModal forward conversion', () => {
  it('blocks conversion until every Wild Shape use is spent, with correct singular/plural count', () => {
    setupRuntimeMock({ wildShapeUses: 3 });
    const first = renderModal(makePlayerStats(), FWD);
    expect(screen.getByText(/You have 3 Wild Shape uses remaining\. Use must be 0 to convert/i)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    first.unmount();

    setupRuntimeMock({ wildShapeUses: 1 });
    renderModal(makePlayerStats(), FWD);
    expect(screen.getByText(/You have 1 Wild Shape use remaining\. Use must be 0 to convert/i)).toBeInTheDocument();
  });

  it('renders the level table with available-from-runtime counts, disables empty levels, and tracks radio selection on the button', () => {
    setupRuntimeMock({ wildShapeUses: 0, spell_slots_level_1: 2, spell_slots_level_4: 0 });
    renderModal(makePlayerStats(), FWD);

    const rows = getSlotRows();
    expect(rows.length).toBe(9);
    expect(findRowByCell(0, 1).children[1].textContent).toBe('2 / 4');

    // Level 4 has no slots at all: its row renders 0 / 0 and its radio is disabled.
    const level4 = findRowByCell(0, 4);
    expect(level4.children[1].textContent).toBe('0 / 0');
    expect(level4.querySelector('input[type="radio"]').disabled).toBe(true);

    const checked = document.querySelector('input[name="slotLevel"]:checked');
    expect(findRowByCell(0, 1).contains(checked)).toBe(true);

    const button = screen.getByRole('button', { name: /Expend Level 1 Slot/i });
    expect(button.disabled).toBe(false);

    fireEvent.click(findRowByCell(0, 3).querySelector('input[type="radio"]'));
    expect(screen.getByRole('button', { name: /Expend Level 3 Slot/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Expend Level 1 Slot/i })).not.toBeInTheDocument();
  });

  it('spends the runtime slot value, gains a use, stamps the live round, logs ability_use, and closes', () => {
    combatData.getCurrentCombatRound.mockReturnValue(2);
    setupRuntimeMock({ wildShapeUses: 0, spell_slots_level_1: 1 });
    const { handleClose } = renderModal(makePlayerStats(), FWD);

    // Runtime (1) shown, not max (4) — spending must come from the live value.
    expect(findRowByCell(0, 1).children[1].textContent).toBe('1 / 4');
    fireEvent.click(findRowByCell(0, 1).querySelector('input[type="radio"]'));
    fireEvent.click(screen.getByRole('button', { name: /Expend Level 1 Slot/i }));

    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      expect.objectContaining({
        spell_slots_level_1: 0,
        wildShapeUses: 1,
        wildResurgenceFwdUsedRound: 2,
      }),
      'test-campaign'
    );
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'ability_use',
      characterName: 'Druid1',
      abilityName: 'Wild Resurgence',
      description: 'Druid1 expended a level 1 spell slot to regain one use of Wild Shape.',
      timestamp: expect.any(Number),
    });
    expect(handleClose).toHaveBeenCalled();
    // Campaign is threaded into the round lookup that gates once-per-round reuse.
    expect(combatData.getCurrentCombatRound).toHaveBeenCalledWith('test-campaign');
  });

  it('refuses a second forward conversion in the same round it was used, then re-arms the next round', () => {
    combatData.getCurrentCombatRound.mockReturnValue(2);
    setupRuntimeMock({ wildShapeUses: 0, spell_slots_level_2: 3, wildResurgenceFwdUsedRound: 2 });
    const blocked = renderModal(makePlayerStats(), FWD);
    expect(screen.getByText(/Already used this conversion this round/i)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    blocked.unmount();

    combatData.getCurrentCombatRound.mockReturnValue(3);
    renderModal(makePlayerStats(), FWD);
    expect(screen.queryByText(/Already used this conversion this round/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Expend Level 1 Slot/i }).disabled).toBe(false);
  });

  it('keeps the Expend button disabled when the default-selected level has no slots left', () => {
    setupRuntimeMock({ wildShapeUses: 0, spell_slots_level_1: 0 });
    const { handleClose } = renderModal(makePlayerStats(), FWD);

    // The default selection (level 1) is empty: the row radio is disabled (see
    // the table-render test) and the Expend button gates the same predicate.
    const button = screen.getByRole('button', { name: /Expend Level 1 Slot/i });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);

    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });
});

// ── Archdruid: Nature Magician (Wild Shape -> spell slot, 2 levels per use) ──

describe('ResourcePoolModal archdruid conversion', () => {
  it('maps one use to two spell levels and caps the table at four rows', () => {
    setupRuntimeMock({ wildShapeUses: 3 });
    const three = renderModal(makePlayerStats(), ARCH);
    expect(getSlotRows().map((row) => row.children[1].textContent)).toEqual(['2', '4', '6']);
    three.unmount();

    setupRuntimeMock({ wildShapeUses: 6 });
    renderModal(makePlayerStats(), ARCH);
    expect(getSlotRows().length).toBe(4);
  });

  // The singular conversion face (1 use -> level 2, log + close) is pinned in
  // ResourcePoolModal.full-slot-refusal.test.jsx; only the plural path lives here.
  it('converts two uses into a level 4 slot from runtime values, logging the plural use count, and closes', () => {
    // The level 4 row needs VACANCY (max 2, runtime 1): a full target level is
    // refused in the regain direction, so the honest gain face is 1 -> 2.
    setupRuntimeMock({ wildShapeUses: 2, spell_slots_level_4: 1 });
    const stats = makePlayerStats({
      spellAbilities: { ...makePlayerStats().spellAbilities, spell_slots_level_4: 2 },
    });
    const { handleClose } = renderModal(stats, ARCH);

    const row2 = getSlotRows()[1]; // 2 uses -> level 4
    fireEvent.click(row2.querySelector('input[type="radio"]'));
    fireEvent.click(screen.getByRole('button', { name: /Convert 2 Wild Shape.*Level 4 Slot/i }));

    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      expect.objectContaining({
        wildShapeUses: 0,
        spell_slots_level_4: 2, // runtime 1 + 1 into a vacancy of max 2
      }),
      'test-campaign'
    );
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'ability_use',
      characterName: 'Druid1',
      abilityName: 'Nature Magician',
      description: 'Druid1 expended 2 Wild Shape uses to regain a level 4 spell slot.',
      timestamp: expect.any(Number),
    });
    expect(handleClose).toHaveBeenCalled();
  });
});

// ── Archdruid same-tick double-press latch (fixpass#546, B-sev-1 member 1;
// re-shaped by owner ruling W11(a) to the modal-side ref latch) ──
// The arm omitted its siblings' re-entry guard, so a same-tick double-press
// re-read the stale archdruidUses selection and DOUBLE-CONSUMED Wild Shape
// uses (the second commit would take uses 1→0 plus a second slot fill).
// #546 landed the round-scoped ARCHDRUID_USED_KEY sync-mirror guard; ruling
// W11(a) removed that round cap (Nature Magician carries NO frequency limit
// in the 2024 PHB) and moved the re-entry guard to a modal-side ref (#532/
// #536 held-latch idiom). The harness mirrors production's synchronous
// mirror: setRuntimeBatch writes the bucket in-tick
// (useRuntimeState.js:545-552). Mutant-discriminating: without the ref guard
// the second press re-commits (times(2) + wildShapeUses 0). Raw-
// dispatchEvent shape (#511/#521): both clicks dispatch BEFORE React can
// re-render — the ref latch is the only guard in this window.

describe('ResourcePoolModal archdruid same-tick double-press', () => {
  it('commits ONE conversion — the second press stands down on the ref latch', () => {
    // Mirror bucket: 2 uses, level 2 at runtime 1 / max 3 (vacancy for the gain).
    const mirror = { wildShapeUses: 2, spell_slots_level_2: 1 };
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) => mirror[key] ?? null);
    useRuntimeState.setRuntimeBatch.mockImplementation((name, updates) => {
      Object.assign(mirror, updates);
    });

    const { handleClose } = renderModal(makePlayerStats(), ARCH);
    const button = screen.getByRole('button', { name: /Convert 1 Wild Shape.*Level 2 Slot/i });

    act(() => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE conversion: uses 2→1 (not 2→0), one slot fill — and the payload is
    // EXACT: the removed round marker must not ride the write (ruling W11(a)).
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      {
        wildShapeUses: 1,
        spell_slots_level_2: 2,
      },
      'test-campaign'
    );
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(handleClose).toHaveBeenCalledTimes(1);

    // User-face re-click after the flush — the HELD latch stands it down too
    // (the #532 held-latch leg; the host's unmount is outside this island).
    fireEvent.click(button);
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(1);
  });
});

// ── Archdruid unlimited re-conversion (owner ruling W11(a), SESSION 25) ──
// The fixpass#546 round-scoped marker capped re-conversion within a round —
// and out of combat getCurrentCombatRound returns 1, so the cap persisted
// until combat advanced. Nature Magician carries NO frequency limit in the
// 2024 PHB: the cap is REMOVED, the re-entry guard is the modal-side ref
// latch (#532/#536 idiom), and the host unmounts the modal on onClose — a
// fresh open is a fresh latch, so re-conversion is unlimited.

describe('ResourcePoolModal archdruid unlimited re-conversion', () => {
  it('converts again in the SAME round from a fresh modal open — no round cap, no marker in either payload', () => {
    // Out-of-combat round: getCurrentCombatRound stays 1 — the pre-fix
    // round-scoped marker refused this second conversion.
    combatData.getCurrentCombatRound.mockReturnValue(1);
    const mirror = { wildShapeUses: 2, spell_slots_level_2: 0 };
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) => mirror[key] ?? null);
    useRuntimeState.setRuntimeBatch.mockImplementation((name, updates) => {
      Object.assign(mirror, updates);
    });

    // First open + conversion (1 use -> level 2); the host unmounts on close.
    const first = renderModal(makePlayerStats(), ARCH);
    fireEvent.click(screen.getByRole('button', { name: /Convert 1 Wild Shape.*Level 2 Slot/i }));
    expect(mirror.wildShapeUses).toBe(1);
    first.unmount();

    // Second open, SAME round, 1 use left: the fresh modal carries a fresh
    // ref latch — the conversion is unlimited (matches the 2024 PHB).
    renderModal(makePlayerStats(), ARCH);
    fireEvent.click(screen.getByRole('button', { name: /Convert 1 Wild Shape.*Level 2 Slot/i }));

    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledTimes(2);
    expect(mirror.wildShapeUses).toBe(0);
    expect(mirror.spell_slots_level_2).toBe(2);
    expect(logService.addEntry).toHaveBeenCalledTimes(2);
    // Neither commit payload carries the removed round marker.
    for (const call of useRuntimeState.setRuntimeBatch.mock.calls) {
      expect(call[1]).not.toHaveProperty('wildResurgenceArchdruidUsedRound');
    }
  });
});

// ── Reverse conversion render-time gates ──
// The happy-path commit and the full-slots refusal face are pinned in
// ResourcePoolModal.full-slot-refusal.test.jsx (the sibling's vacancy case
// exercises the Math.min cap 3 -> 4); only the render-time gates live here.

describe('ResourcePoolModal reverse conversion', () => {
  it('hides the convert button at render time when there are no uses or the Long Rest latch is set', () => {
    setupRuntimeMock({ wildShapeUses: 0 });
    const noUses = renderModal(makePlayerStats(), REV);
    expect(screen.getByText(/you have no Wild Shape uses remaining/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Convert .*Slot/i })).not.toBeInTheDocument();
    noUses.unmount();

    setupRuntimeMock({ wildShapeUses: 1, wildResurgenceReversedThisRest: true });
    renderModal(makePlayerStats(), REV);
    expect(screen.getByText(/Already used this conversion this Long Rest/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Convert .*Slot/i })).not.toBeInTheDocument();
  });
});

// ── Data integrity ──

describe('ResourcePoolModal data integrity', () => {
  it('derives slot counts defensively: clamps oversized runtime values, zeroes missing data', () => {
    setupRuntimeMock({ wildShapeUses: 0, spell_slots_level_1: 100 });
    const clamped = renderModal(makePlayerStats(), FWD);
    expect(findRowByCell(0, 1).children[1].textContent).toBe('4 / 4');
    clamped.unmount();

    // Missing spellAbilities and tracked resources render as 0 / 0, fully disabled.
    setupRuntimeMock({});
    const stats = makePlayerStats({ spellAbilities: undefined, _trackedResources: undefined });
    const { handleClose } = renderModal(stats, FWD);

    expect(screen.getByText('Wild Resurgence')).toBeInTheDocument();
    const rows = getSlotRows();
    expect(rows.length).toBe(9);
    for (const row of rows) {
      expect(row.children[1].textContent).toBe('0 / 0');
      expect(row.querySelector('input[type="radio"]').disabled).toBe(true);
    }
    fireEvent.click(screen.getByRole('button', { name: /Expend Level 1 Slot/i }));
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });
});
