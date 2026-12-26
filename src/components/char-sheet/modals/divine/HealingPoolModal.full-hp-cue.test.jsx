// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
//
// Q13 rules-fidelity lane (owner ruling 2026-12-19, item 7 — the #686 HoH
// precedent applied to the Lay On Hands / Healing Light / Preserve Life
// family): HealingPoolModal's target picker ARMS the heal-lane vacancy cue
// (`fullHpCue`), because its commit lane refuses at full HP — the amount
// clamp (`amount <= 0` → `already at full HP. No pool spent.`), the
// noHealCapacity render gate, and the dice lane's die refund all pay zero
// there. RAW: a creature's HP never exceeds its maximum, so healing a
// full-HP target restores nothing — the cue INFORMS BEFORE the commit CTA
// (chip + aria segment), exactly like every sibling heal picker
// (HandOfHealingModal/TargetSpellPopups/CharBonusActions/MassCureWoundsModal).
// Owns: the armed cue on full-HP candidates only (informs, never gates — the
// row still selects and the commit door still dispatches), and the canonical
// producer fold — the picker rides reanchorTargetsToLiveBoard (the strict
// superset of the old markDeadHealTargets call: live bucket-first HP pair +
// the dead stamp folded in), witnessed through the snapshot-less-candidate
// and dead-row faces. The per-row chip/aria COMPOSITION internals stay
// SecondaryTargetModal's (its own full-hp-cue suite); this lane pins only
// HealingPoolModal's arming decision + producer shape at the seam.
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

  it('discloses the At full HP vacancy cue on full-HP candidates only — informs, never gates', async () => {
    // Candidates carry NO snapshot HP pair — the rows ride the live buckets
    // (liveHp tier) and the cue resolves on the same bucket-first truth.
    await renderPicker({
      creatureTargets: [
        { name: 'FullAlly', type: 'player' },
        { name: 'WoundedAlly', type: 'player' },
      ],
    });

    // Full-HP candidate (FullAlly 25/25): the visible chip + radio aria
    // segment ride the row BEFORE the commit CTA — the sibling idiom pinned
    // face-for-face at SecondaryTargetModal.full-hp-cue.test.jsx.
    const cue = screen.getByText('At full HP');
    expect(cue).toHaveClass('secondary-target-full-hp');
    expect(cue.getAttribute('title')).toContain('already at full HP');
    expect(screen.getByRole('radio', { name: 'Select FullAlly, 25 of 25 HP, At full HP' })).toBeInTheDocument();

    // Wounded candidate (WoundedAlly 10/25): no cue — it reflects the pair.
    expect(screen.getByRole('radio', { name: 'Select WoundedAlly, 10 of 25 HP' })).toBeInTheDocument();
    expect(screen.getByText('WoundedAlly').closest('.secondary-target-row')).not.toHaveTextContent('At full HP');

    // Zero silence before a commit: nothing fires, nothing writes.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();

    // The cue NEVER gates: the full-HP row still selects and the Heal CTA
    // dispatches into the main modal — whose own full-HP gate (noHealCapacity
    // → the refusal note) agrees with the cue face-for-face.
    fireEvent.click(screen.getByRole('radio', { name: 'Select FullAlly, 25 of 25 HP, At full HP' }));
    fireEvent.click(screen.getByRole('button', { name: 'Heal' }));

    expect(await screen.findByRole('heading', { level: 4, name: 'Heal — FullAlly (25 / 25 HP)' })).toBeInTheDocument();
    expect(screen.getByText('FullAlly is already at full HP. No pool spent.')).toHaveClass('healing-restriction-note');
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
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
    // disabled radio + Dead cue.
    expect(screen.getByRole('radio', { name: /Select DeadRat/ })).toBeDisabled();
    expect(screen.getByText('Dead')).toHaveClass('secondary-target-dead');

    // The armed cue reaches the monster percent face too.
    expect(screen.getByRole('radio', { name: 'Select FullOrc, 100% HP, At full HP' })).toBeInTheDocument();

    // Producer pass is display-side only: zero writes, zero log rows.
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(logService.addEntry).not.toHaveBeenCalled();
  });
});