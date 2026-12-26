// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// S293 / SP-005 family completion — the ATTACK-SPELL lane's unpaid-refusal gate
// (useActionSpellMetamagic.castKnownSpell, the non-sorcerer immediate path —
// the 2024 Tiefling Ray of Sickness / Ray of Enfeeblement flow). An honest
// slotConsumed:false from prepareSpellCast refuses before executeSpellCast:
// no cast, no effects, zero slot bytes. The paid face stays byte-identical
// (no narrowing). The sorcerer queued-action lane had no prepareSpellCast seam
// when this gate was filed (cited in the S293 report) — S304 BUILT that seam
// (payQueuedActionSpellCast + the same SP-005 refusal face on both queued
// actions); its refusal semantics are pinned in the sibling confirm/attackClick
// suites, this file stays the non-sorcerer lane's authority.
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

const SPELL = 'Ray of Sickness';

async function clickAttack(propsOverrides = {}, attackOverrides = {}) {
  const props = makeHookProps(propsOverrides);
  const attack = makeAttack({ name: SPELL, spellLevel: 1, ...attackOverrides });
  const { result } = renderHook(() => useActionSpellMetamagic(props));

  await act(async () => {
    await result.current.handleSpellAttackClick(attack);
  });

  return { props, attack };
}

const nonSorcererWithSpell = () => ({
  playerStats: makeNonSorcererStats({ spellAbilities: { spells: [makeSpell({ name: SPELL, level: 1 })] } }),
});

describe('useActionSpellMetamagic — S293 / SP-005 unpaid attack-spell refusal', () => {
  setupBeforeEach();

  it('an honest slotConsumed:false REFUSES before executeSpellCast — popup + audit row, no cast', async () => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: false },
      slotConsumed: false,
    });
    const { props } = await clickAttack(nonSorcererWithSpell());

    expect(executeSpellCast).not.toHaveBeenCalled();
    expect(props.setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: SPELL,
      automationType: 'unpaid_cast_refused',
      description: 'No spell slot available at level 1 — Ray of Sickness refused.',
    });
    const { addEntry } = await import('../../services/ui/logService.js');
    const rows = addEntry.mock.calls.map(c => c[1]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'automation',
      characterName: 'TestWizard',
      automationType: 'ray_of_sickness_refused',
      name: SPELL,
    });
  });

  it('NO NARROWING: the paid face (slotConsumed:true) executes byte-identically', async () => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: true },
      slotConsumed: true,
    });
    const { props } = await clickAttack(nonSorcererWithSpell());

    expect(executeSpellCast).toHaveBeenCalledTimes(1);
    expect(props.setPopupHtml).not.toHaveBeenCalledWith(expect.objectContaining({ automationType: 'unpaid_cast_refused' }));
  });

  it('free-cast stamps stay exempt (freeCastUsed executes despite the slotless face)', async () => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: false, freeCastUsed: true },
      slotConsumed: false,
    });
    await clickAttack(nonSorcererWithSpell());

    expect(executeSpellCast).toHaveBeenCalledTimes(1);
  });
});