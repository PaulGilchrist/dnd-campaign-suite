// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 18:36:28
// S293 / SP-005 family completion — the non-sorcerer IMMEDIATE faces' unpaid-refusal
// gate, on BOTH immediate lanes of useActionSpellMetamagic:
//   • handleSpellAttackClick → castSpellAttackWithoutMetamagic (attack lane —
//     the 2024 Tiefling Ray of Sickness / Ray of Enfeeblement flow),
//   • handleActionSpellDamageClick → castKnownSpell (damage lane).
// An honest slotConsumed:false from prepareSpellCast refuses before
// executeSpellCast: no cast, no effects, zero slot bytes — the automation_info
// popup plus ONE `<spell>_refused` audit row. The shared gate leaves
// (resolveUnpaidConfirmRefusal / addUnpaidCastRefusalRow) are pinned
// exhaustively at their hub (useConfirmableFlow.unpaid-confirm.test.js);
// this file pins the LANE WIRING: the gate consults prepareSpellCast's
// RESULT metaCtx, and the free-cast exemption rides through it. The
// sorcerer queued-action faces (S304 payQueuedActionSpellCast) are pinned in
// the sibling confirm/attackClick suites; the PAID faces of these two lanes
// are pinned there too (castClick / attackClick immediate-cast tests) —
// not re-tested here.
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useActionSpellMetamagic } from './useActionSpellMetamagic.js';
import {
  makeHookProps,
  makeAttack,
  makeSpell,
  makeNonSorcererStats,
  setupBeforeEach,
} from './useActionSpellMetamagic.test-utils.js';

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/spellCastService.js', () => ({
  executeSpellCast: vi.fn(() => Promise.resolve(null)),
}));

const { executeSpellCast } = await import('../../services/rules/spells/spellCastService.js');
const { prepareSpellCast } = await import('../../services/rules/spells/spellPreparationService.js');
const { addEntry } = await import('../../services/ui/logService.js');

const SPELL = 'Ray of Sickness';

const nonSorcererWithSpell = () => ({
  playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell({ name: SPELL, level: 1 })] } }),
});

// Renders the hook and drives one of the two non-sorcerer immediate entry points.
async function clickNonSorcererCast(handler, attackOverrides = {}) {
  const props = makeHookProps(nonSorcererWithSpell());
  const attack = makeAttack({ name: SPELL, spellLevel: 1, ...attackOverrides });
  const { result } = renderHook(() => useActionSpellMetamagic(props));

  await act(async () => {
    await result.current[handler](attack);
  });

  return props;
}

describe('useActionSpellMetamagic — S293 / SP-005 non-sorcerer immediate unpaid refusal', () => {
  setupBeforeEach();

  it.each([
    ['attack lane (handleSpellAttackClick → castSpellAttackWithoutMetamagic)', 'handleSpellAttackClick'],
    ['damage lane (handleActionSpellDamageClick → castKnownSpell)', 'handleActionSpellDamageClick'],
  ])('an honest slotConsumed:false REFUSES before executeSpellCast — %s: popup + one audit row, no cast', async (_label, handler) => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: false },
    });
    const props = await clickNonSorcererCast(handler);

    expect(executeSpellCast).not.toHaveBeenCalled();
    expect(props.setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: SPELL,
      automationType: 'unpaid_cast_refused',
      description: 'No spell slot available at level 1 — Ray of Sickness refused.',
    });
    const rows = addEntry.mock.calls.map(c => c[1]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'automation',
      characterName: 'TestWizard',
      automationType: 'ray_of_sickness_refused',
      name: SPELL,
    });
  });

  it('free-cast stamps stay exempt — freeCastUsed executes through the lane (no refusal, no audit row)', async () => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: false, freeCastUsed: true },
    });
    await clickNonSorcererCast('handleSpellAttackClick');

    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    expect(addEntry).not.toHaveBeenCalled();
  });
});