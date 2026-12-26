// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-04
// Improvement 2026-12-04 run AJ backlog — MM ward warning on the DETAIL popup,
// one seam EARLIER than the distribute picker's pre-commit role=alert. The
// picker (MagicMissileTargetPopup) only mounts AFTER the slot is paid
// (pay-at-Cast-Spell law), so this lane mirrors the SAME side-effect-free gate
// leaf (blockChecks.getCastBlockReason) against the pre-assigned (Current)
// armed target BEFORE the commit. Faces pinned here (render + dispatch only —
// the leaf's gate-mirror/level-rungs/branch-order is owned by
// blockChecks.protection-cues.test.js):
//  (a) gated armed target → role=alert warning with the gate's verbatim
//      description, dispatch bytes = spell effective level, caster, armed
//      target, ruleset;
//  (b) control face silent (leaf null — no ward / ungated cast);
//  (c) lv6 rung honest-threshold face: the selector's effective level re-drives
//      the leaf (lv1 gated → lv6 silent, threshold law lives in the leaf);
//  (d) no armed target → leaf never read;
//  (e) MM-only scope (spellGates dispatch key): other spells never read it;
//  (f) INFORMS ONLY — the Cast Spell button stays enabled and still commits;
//  (g) ward removal while OPEN (targetEffects echo) drops the warning.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetCastBlockReason = vi.fn();
vi.mock('../../../services/rules/spells/spellCastService/execution/blockChecks.js', () => ({
  getCastBlockReason: (...args) => mockGetCastBlockReason(...args),
}));

// Armed-target seam: getCombatSummary is a cache read; feed it a board where the
// caster is armed on ElderPaladin. getTargetFromAttacker stays REAL.
let mockCombatSummary = {
  creatures: [
    { name: 'AberrantSorcerer', targetName: 'ElderPaladin' },
    { name: 'ElderPaladin' },
  ],
};
vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: () => mockCombatSummary,
}));

// campaign targetEffects lane drives the live-adoption trigger; the rest of the
// runtime reads keep the zeroSlotCue harness shape.
let mockWardTrigger = 0;
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn((name, key) =>
    name === 'campaign' && key === 'targetEffects' ? mockWardTrigger : null),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
  getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../../services/ui/sanitize.js', () => ({
  sanitizeHtml: (html) => html,
}));

import SpellDetailPopup from './SpellDetailPopup.jsx';

const CAMPAIGN = 'test-campaign';
const CASTER = 'AberrantSorcerer';
const WARDED = 'ElderPaladin';

// Disk-shaped Magic Missile row with the 1–9 damage ladder (upcastable).
const MM = {
  name: 'Magic Missile',
  level: 1,
  description: '<p>Three darts of force strike a creature.</p>',
  casting_time: 'Action',
  range: '120 feet',
  duration: 'Instantaneous',
  school: 'Evocation',
  damage: {
    damage_type: 'Force',
    damage_at_slot_level: {
      '1': '3d4+1', '2': '4d4+1', '3': '5d4+1', '4': '6d4+1',
      '5': '7d4+1', '6': '8d4+1', '7': '9d4+1', '8': '10d4+1', '9': '11d4+1',
    },
  },
};

const SHIELD = {
  name: 'Shield',
  level: 1,
  description: '<p>An invisible barrier of force springs into existence.</p>',
  casting_time: 'Reaction',
  range: 'Self',
  duration: '1 round',
  school: 'Abjuration',
};

const ladderRows = (levels) =>
  levels.map(level => ({ level, formula: '3d4+1', availableSlots: 2 }));

const playerStats = {
  name: CASTER,
  rules: '2024',
  level: 20,
  class: { name: 'Sorcerer' },
  abilities: [{ name: 'Charisma', bonus: 5 }],
  proficiency: 6,
  spellAbilities: { spell_slots_level_1: 4, spells: [] },
  automation: { actions: [], bonusActions: [], passives: [], specialActions: [] },
};

const GLOBE_REASON = {
  effect: 'globe_barrier',
  name: 'Globe of Invulnerability',
  description: `Magic Missile (level 1) is blocked by Globe of Invulnerability protecting ${WARDED}.`,
};

function renderPopup(spell = MM, props = {}) {
  const onCast = vi.fn();
  const utils = render(
    <SpellDetailPopup
      spell={spell}
      playerStats={playerStats}
      campaignName={CAMPAIGN}
      onClose={vi.fn()}
      onCast={onCast}
      upcastLevels={ladderRows([1, 2, 3, 4, 5, 6])}
      {...props}
    />,
  );
  return { onCast, ...utils };
}

beforeEach(() => {
  mockWardTrigger = 0;
  mockCombatSummary = {
    creatures: [
      { name: CASTER, targetName: WARDED },
      { name: WARDED },
    ],
  };
  mockGetCastBlockReason.mockReset().mockResolvedValue(null);
});

describe('SpellDetailPopup — pre-pay MM ward warning on the armed (Current) target', () => {
  it('surfaces the gate reason against the armed target before any commit, dispatched with the cast bytes', async () => {
    mockGetCastBlockReason.mockResolvedValue(GLOBE_REASON);
    renderPopup();

    const warning = await screen.findByTestId('mm-armed-target-blocked');
    expect(warning).toHaveAttribute('role', 'alert');
    expect(warning.textContent).toContain(
      `Current target ${WARDED}: Magic Missile (level 1) is blocked by Globe of Invulnerability protecting ${WARDED}.`,
    );
    expect(warning.textContent).toContain('Close before the slot is spent');
    expect(warning.querySelector('.fa-triangle-exclamation')).toBeInTheDocument();
    expect(mockGetCastBlockReason).toHaveBeenCalledWith(
      { name: 'Magic Missile', level: 1 },
      CASTER,
      WARDED,
      '2024',
    );
  });

  it('control face: an ungated armed-target cast renders nothing', async () => {
    renderPopup();
    await waitFor(() => expect(mockGetCastBlockReason).toHaveBeenCalled());
    expect(screen.queryByTestId('mm-armed-target-blocked')).not.toBeInTheDocument();
  });

  it('lv6 rung stays silent — the selected upcast level re-drives the leaf (threshold honesty)', async () => {
    // Threshold law mirrors the leaf's callers: lv ≤5 gated, lv6 passes.
    mockGetCastBlockReason.mockImplementation(spell =>
      Promise.resolve(spell.level <= 5 ? GLOBE_REASON : null));
    renderPopup();

    await screen.findByTestId('mm-armed-target-blocked');

    const lv6 = screen.getAllByRole('radio').find(r => r.value === '6');
    await userEvent.click(lv6);

    await waitFor(() => expect(mockGetCastBlockReason).toHaveBeenCalledWith(
      { name: 'Magic Missile', level: 6 },
      CASTER,
      WARDED,
      '2024',
    ));
    await waitFor(() =>
      expect(screen.queryByTestId('mm-armed-target-blocked')).not.toBeInTheDocument());
  });

  it('no armed target: the leaf is never read and nothing renders', async () => {
    mockCombatSummary = { creatures: [{ name: CASTER }, { name: WARDED }] };
    renderPopup();
    await waitFor(() => expect(screen.getByRole('button', { name: /Cast Spell/ })).toBeEnabled());
    expect(mockGetCastBlockReason).not.toHaveBeenCalled();
    expect(screen.queryByTestId('mm-armed-target-blocked')).not.toBeInTheDocument();
  });

  it('MM-only scope (spellGates dispatch key): other spells never read the ward leaf', async () => {
    mockGetCastBlockReason.mockResolvedValue({ ...GLOBE_REASON, description: 'x' });
    renderPopup(SHIELD);
    await waitFor(() => expect(screen.getByRole('button', { name: /Cast Spell/ })).toBeEnabled());
    expect(mockGetCastBlockReason).not.toHaveBeenCalled();
    expect(screen.queryByTestId('mm-armed-target-blocked')).not.toBeInTheDocument();
  });

  it('informs only — the gated face keeps Cast Spell enabled and still commits', async () => {
    mockGetCastBlockReason.mockResolvedValue(GLOBE_REASON);
    const { onCast } = renderPopup();

    const warning = await screen.findByTestId('mm-armed-target-blocked');
    expect(warning).toBeInTheDocument();

    const cast = screen.getByRole('button', { name: /Cast Spell/ });
    expect(cast).toBeEnabled();
    await userEvent.click(cast);
    expect(onCast).toHaveBeenCalled();
  });

  it('a ward removed while OPEN (targetEffects echo) drops the warning', async () => {
    mockGetCastBlockReason.mockResolvedValue(GLOBE_REASON);
    const { rerender } = renderPopup();
    await screen.findByTestId('mm-armed-target-blocked');

    mockGetCastBlockReason.mockResolvedValue(null);
    mockWardTrigger = 1;
    rerender(
      <SpellDetailPopup
        spell={MM}
        playerStats={playerStats}
        campaignName={CAMPAIGN}
        onClose={vi.fn()}
        onCast={vi.fn()}
        upcastLevels={ladderRows([1, 2, 3, 4, 5, 6])}
      />,
    );
    await waitFor(() =>
      expect(screen.queryByTestId('mm-armed-target-blocked')).not.toBeInTheDocument());
  });
});
