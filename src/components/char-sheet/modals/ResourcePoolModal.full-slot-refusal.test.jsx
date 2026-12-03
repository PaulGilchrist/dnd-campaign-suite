// @maintained-by-ai 2026-12-02
// Regression pin (bug-wildresurgence-reverse-conversion-wastes-use-at-full-slot):
// a regain-direction conversion that would regain NOTHING (target level at max)
// must be refused with ZERO bucket writes, ZERO log rows and no latch spend —
// mirroring the sibling sections' zero-write refusal pattern. The Archdruid
// rows share the vacancy law: block when FULL, allow when spent.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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

// ── Fixtures & helpers (mirror ResourcePoolModal.test.jsx conventions) ──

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

beforeEach(() => {
  vi.clearAllMocks();
  // Pin deterministic defaults (clearAllMocks alone would leak per-test impls).
  useRuntimeState.getRuntimeValue.mockImplementation(() => null);
  combatData.getCurrentCombatRound.mockReturnValue(1);
  logService.addEntry.mockImplementation(() => Promise.resolve());
});

// ── Reverse conversion: full level 1 slots refuse with zero writes ──

describe('ResourcePoolModal reverse conversion at full slots', () => {
  it('refuses the click face: explicit 4/4 runtime values write zero bucket keys and zero log rows', () => {
    setupRuntimeMock({ wildShapeUses: 1, spell_slots_level_1: 4 });
    const { handleClose } = renderModal(makePlayerStats(), REV);

    expect(screen.getByText('Your level 1 spell slots are already full.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Convert 1 Wild Shape.*Level 1 Slot/i })).not.toBeInTheDocument();
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('refuses the live repro face: fresh bucket (runtime null) defaults current slots to max, so the button never renders', () => {
    // Live repro 2026-12-02: no stored keys at all — currentWS defaults to max
    // (uses available) and spell_slots_level_1 defaults to 4/4 (full).
    setupRuntimeMock({});
    const { handleClose } = renderModal(makePlayerStats(), REV);

    expect(screen.getByText('Your level 1 spell slots are already full.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Convert .*Slot/i })).not.toBeInTheDocument();
    // The pre-fix face burned wildShapeUses + the once-per-Long-Rest latch and
    // logged a false "regain" row; nothing may be written or logged here.
    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('converts normally when a level 1 vacancy exists (adjacent behavior intact)', () => {
    setupRuntimeMock({ wildShapeUses: 1, spell_slots_level_1: 3 });
    const { handleClose } = renderModal(makePlayerStats(), REV);

    fireEvent.click(screen.getByRole('button', { name: /Convert 1 Wild Shape.*Level 1 Slot/i }));
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      expect.objectContaining({
        wildShapeUses: 0,
        spell_slots_level_1: 4,
        wildResurgenceReversedThisRest: true,
      }),
      'test-campaign'
    );
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'ability_use',
      characterName: 'Druid1',
      abilityName: 'Wild Resurgence',
      description: 'Druid1 expended one use of Wild Shape to regain a level 1 spell slot.',
      timestamp: expect.any(Number),
    });
    expect(handleClose).toHaveBeenCalled();
  });
});

// ── Archdruid Nature Magician: regain rows gate on VACANCY, not emptiness ──

describe('ResourcePoolModal archdruid regain vacancy semantics', () => {
  it('disables a row whose target level is FULL and refuses the forced click with zero writes', () => {
    // Level 2 at max 3 / runtime 3 — pre-fix this row was ENABLED and burned
    // two Wild Shape uses into a Math.min-clamped no-op.
    setupRuntimeMock({ wildShapeUses: 2, spell_slots_level_2: 3 });
    const { handleClose } = renderModal(makePlayerStats(), ARCH);

    const row1 = getSlotRows()[0]; // 1 use -> level 2
    expect(row1.querySelector('input[type="radio"]').disabled).toBe(true);

    const button = screen.getByRole('button', { name: /Convert 1 Wild Shape.*Level 2 Slot/i });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);

    expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('enables and converts into a fully EXPENDED level (0 / max is vacancy, pre-fix it was blocked)', () => {
    setupRuntimeMock({ wildShapeUses: 2, spell_slots_level_2: 0 });
    const { handleClose } = renderModal(makePlayerStats(), ARCH);

    const row1 = getSlotRows()[0]; // 1 use -> level 2
    const radio = row1.querySelector('input[type="radio"]');
    expect(radio.disabled).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Convert 1 Wild Shape.*Level 2 Slot/i }));
    expect(useRuntimeState.setRuntimeBatch).toHaveBeenCalledWith(
      'Druid1',
      expect.objectContaining({
        wildShapeUses: 1,
        spell_slots_level_2: 1,
      }),
      'test-campaign'
    );
    expect(logService.addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'ability_use',
      characterName: 'Druid1',
      abilityName: 'Nature Magician',
      description: 'Druid1 expended 1 Wild Shape use to regain a level 2 spell slot.',
      timestamp: expect.any(Number),
    });
    expect(handleClose).toHaveBeenCalled();
  });
});
