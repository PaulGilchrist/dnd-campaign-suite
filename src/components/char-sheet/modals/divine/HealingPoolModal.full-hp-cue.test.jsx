// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:14:14
//
// Q13 rules-fidelity lane (owner ruling 2026-12-19, item 7 — the #686 HoH
// precedent applied to the Lay On Hands / Healing Light / Preserve Life
// family): HealingPoolModal's target picker ARMS the heal-lane vacancy cue
// (`fullHpCue`), because its commit lane refuses at full HP — the amount
// clamp (`amount <= 0` → `already at full HP. No pool spent.`) pays zero
// there. RAW: a creature's HP never exceeds its maximum, so healing a
// full-HP target restores nothing — the cue INFORMS BEFORE the commit CTA
// (chip + aria segment), exactly like every sibling heal picker
// (HandOfHealingModal/TargetSpellPopups/CharBonusActions/MassCureWoundsModal).
// Owns (seam-level only):
//   1. the armed per-row cue on full-HP candidates (informs, never gates —
//      the cued row still selects and the commit door still dispatches);
//   2. the canonical producer fold — the picker rides reanchorTargetsToLiveBoard
//      (the strict superset of the old markDeadHealTargets call: live
//      bucket-first HP pair + the dead stamp folded in), witnessed through the
//      snapshot-less-candidate and dead-row faces.
// Deferred to owners (do NOT re-add here):
//   - chip/aria COMPOSITION internals (chip classes, title copy, wounded-row
//     chrome) → SecondaryTargetModal.full-hp-cue.test.jsx;
//   - dead-row gated chrome (cue class / disabled-row chrome) →
//     SecondaryTargetModal.dead-cue.test.jsx;
//   - the full-HP commit refusal (note text + .healing-restriction-note +
//     the zero-commit census) → HealingPoolModal.amount-capacity.test.jsx.
//
// Mock set mirrors HealingPoolModal.test.jsx (BASE lane) for the loaded
// render graph (HealingPoolModal.jsx + the real SecondaryTargetModal);
// combatData.js is mocked HERE (the base lane rides the real cache-read
// no-op) so the producer fold gets a deterministic live board.

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HealingPoolModal from './HealingPoolModal.jsx';

// ── Mocked modules ──

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null), // display-echo subscription seam (return value unused by the heal modals)
}));

vi.mock('../../../../hooks/runtime/useTrackedResource.js', () => ({
  default: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../../services/rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(),
}));

vi.mock('../../../../services/ui/utils.js', () => ({
  default: { getName: vi.fn((n) => n?.toLowerCase().trim()) },
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

// ── Re-imports ──

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import useTrackedResource from '../../../../hooks/runtime/useTrackedResource.js';
import * as damageUtils from '../../../../services/rules/combat/damageUtils.js';
import * as logService from '../../../../services/ui/logService.js';
import * as combatData from '../../../../services/encounters/combatData.js';

// ── Fixtures ──

const CAMPAIGN = 'test-campaign';

const basePlayerStats = {
  name: 'Cleric1',
  level: 3,
  hitPoints: 30,
  abilities: { CHA: 14 },
};

// Live mutable store — the picker rows (liveHp tier) and the post-commit
// heading both resolve bucket-first through this map.
let hpStore;

function makeProps(overrides = {}) {
  return {
    playerStats: basePlayerStats,
    campaignName: CAMPAIGN,
    alsoCures: [],
    cureCost: 3,
    restoringTouchConditions: null,
    onClose: vi.fn(),
    ...overrides,
  };
}

async function renderPicker(overrides = {}) {
  const rendered = render(<HealingPoolModal {...makeProps(overrides)} />);
  // Flush the async getCombatContext effect: the picker's Heal confirm only
  // exists once loaded (≥2 creatureTargets arms the chooser branch).
  await screen.findByRole('button', { name: 'Heal' });
  return rendered;
}

describe('HealingPoolModal - picker vacancy cue + canonical producer (Q13/#686)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: vi.fn() });
    hpStore = {
      Cleric1: { currentHitPoints: 30, hitPoints: 30 },
      FullAlly: { currentHitPoints: 25, hitPoints: 25 },
      WoundedAlly: { currentHitPoints: 10, hitPoints: 25 },
    };
    useRuntimeState.getRuntimeValue.mockImplementation((name, key) => {
      const entry = hpStore[name];
      return entry && key in entry ? entry[key] : null;
    });
    useTrackedResource.mockImplementation(() => ({ current: 10, max: 20, update: vi.fn() }));
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Cleric1', type: 'player' },
        { name: 'FullAlly', type: 'player' },
        { name: 'WoundedAlly', type: 'player' },
      ],
    });
    // Default: no live board — the producer is a snapshot no-op (candidates
    // carry their own pairs; the liveHp rows resolve bucket-first).
    combatData.getCombatSummary.mockReturnValue(null);
  });

  afterEach(() => {
    useRuntimeState.getRuntimeValue.mockReset();
    useTrackedResource.mockReset();
    damageUtils.getCombatContext.mockReset();
    combatData.getCombatSummary.mockReset();
  });

  it('arms the At full HP vacancy cue on full-HP candidates only — per-row, informs and never gates', async () => {
    // Candidates carry NO snapshot HP pair — the rows ride the live buckets
    // (liveHp tier) and the cue resolves on the same bucket-first truth.
    await renderPicker({
      creatureTargets: [
        { name: 'FullAlly', type: 'player' },
        { name: 'WoundedAlly', type: 'player' },
      ],
    });

    // Full-HP candidate (FullAlly 25/25): the visible chip + radio aria
    // segment ride the row BEFORE the commit CTA — the armed per-row face.
    // (Chip/aria COMPOSITION — classes, title copy — belongs to
    // SecondaryTargetModal; this seam pins the armed face, not the chrome.)
    expect(screen.getByText('At full HP')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Select FullAlly, 25 of 25 HP, At full HP' })).toBeInTheDocument();

    // Wounded candidate (WoundedAlly 10/25): exact name — no cue segment.
    expect(screen.getByRole('radio', { name: 'Select WoundedAlly, 10 of 25 HP' })).toBeInTheDocument();

    // Display-side arming: zero writes, zero log rows before any commit.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();

    // The cue NEVER gates: the cued row still selects and the Heal CTA
    // dispatches into the main modal (the commit door's own full-HP refusal
    // — note + zero-commit census — is pinned harder in amount-capacity).
    fireEvent.click(screen.getByRole('radio', { name: 'Select FullAlly, 25 of 25 HP, At full HP' }));
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));

    expect(await screen.findByRole('heading', { level: 4, name: 'Heal — FullAlly (25 / 25 HP)' })).toBeInTheDocument();
  });

  it('rides the canonical reanchorTargetsToLiveBoard producer: snapshot-less candidates gain their live board pair and the dead stamp folds in', async () => {
    combatData.getCombatSummary.mockReturnValue({
      creatures: [
        { name: 'Goblin', type: 'monster', currentHp: 3, maxHp: 7 },
        { name: 'DeadRat', type: 'monster', currentHp: 0, maxHp: 5 },
        { name: 'FullOrc', type: 'monster', currentHp: 30, maxHp: 30 },
      ],
    });

    await renderPicker({
      creatureTargets: [
        { name: 'Goblin', type: 'monster' }, // no snapshot pair — the live row must supply it
        { name: 'DeadRat', type: 'monster' }, // board row at 0 HP — dead-to-healing
        { name: 'FullOrc', type: 'monster', currentHp: 30, maxHp: 30 }, // full — cue on the percent face
      ],
    });

    // Monster rows carry the percent face (no HP chip) — the aria segment
    // proves the fold: WITHOUT reanchorTargetsToLiveBoard the snapshot-less
    // Goblin candidate would render the bare-name face (no resolvable pair).
    expect(screen.getByRole('radio', { name: 'Select Goblin, 43% HP' })).toBeInTheDocument();

    // Dead row: the stamp folds in (reanchorTargetsToLiveBoard calls
    // markDeadHealTargets internally — the producer is a strict superset) —
    // the exact aria proves BOTH halves of the fold in one observable: the
    // board pair (0/5 percent face) AND the Dead segment, with the radio
    // gated. (Dead-row chrome is SecondaryTargetModal.dead-cue.test.jsx's.)
    expect(screen.getByRole('radio', { name: 'Select DeadRat, 0% HP, Dead' })).toBeDisabled();

    // The armed cue reaches the monster percent face too.
    expect(screen.getByRole('radio', { name: 'Select FullOrc, 100% HP, At full HP' })).toBeInTheDocument();

    // Producer pass is display-side only: zero writes, zero log rows.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });
});