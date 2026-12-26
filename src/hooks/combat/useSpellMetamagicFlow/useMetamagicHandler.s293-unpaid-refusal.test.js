// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// S293 / SP-005 family completion — the sorcerer METAMAGIC chooser lane's
// unpaid-refusal gate (useMetamagicHandler.handleConfirm + handleSkip). An
// honest slotConsumed:false from prepareSpellCast refuses the commit: no
// onExecute, no cast row, no rider — the shared SP-005 gate (the confirm-seam
// sibling) keeps the free/psionic/quick-ritual exemptions. The paid face stays
// byte-identical (no narrowing).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useMetamagicHandler } from './useMetamagicHandler.js';
import { addEntry } from '../../../services/ui/logService.js';
import { prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js';

const CASTER = 'RaceGrantSorcerer';
const CAMPAIGN = 'test-campaign';
const SPELL = 'Faerie Fire';

vi.mock('../useMetamagic.js', () => ({
  getMaxSorceryPoints: vi.fn(() => 6),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(),
  isFreeCastAuthorized: vi.fn(() => false),
}));

vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
}));

function makePending(overrides = {}) {
  return {
    spell: { name: SPELL, level: 1 },
    spellName: SPELL,
    spellLevel: 1,
    castingTime: '1 Action',
    _metaCtx: {},
    ...overrides,
  };
}

function useHandler(pending, setPopupHtml = vi.fn()) {
  const onExecute = vi.fn();
  const cfClearPending = vi.fn();
  const { handleConfirm, handleSkip } = useMetamagicHandler({
    playerStats: { name: CASTER, class: { name: 'Sorcerer' }, level: 5 },
    campaignName: CAMPAIGN,
    cfClearPending,
    getPending: () => pending,
    onExecute,
    setPopupHtml,
  });
  return { handleConfirm, handleSkip, onExecute, cfClearPending, setPopupHtml };
}

describe('S293 / SP-005 — metamagic chooser lane unpaid refusal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handleConfirm: an unpaid leveled cast refuses — no commit, refusal row + popup', async () => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: false },
      slotConsumed: false,
    });
    const pending = makePending();
    const { handleConfirm, onExecute, setPopupHtml } = useHandler(pending);

    await handleConfirm({ totalCost: 0, options: [] });

    expect(onExecute).not.toHaveBeenCalled();
    expect(setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: SPELL,
      automationType: 'unpaid_cast_refused',
      description: 'No spell slot available at level 1 — Faerie Fire refused.',
    });
    const rows = addEntry.mock.calls.map(c => c[1]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'automation',
      characterName: CASTER,
      automationType: 'faerie_fire_refused',
      name: SPELL,
    });
  });

  it('handleSkip: the same unpaid refusal face on the skip leg', async () => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: false },
      slotConsumed: false,
    });
    const { handleSkip, onExecute } = useHandler(makePending());

    await handleSkip();

    expect(onExecute).not.toHaveBeenCalled();
    expect(addEntry.mock.calls.map(c => c[1].automationType)).toEqual(['faerie_fire_refused']);
  });

  it('NO NARROWING: the paid face commits byte-identically on both legs', async () => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: true },
      slotConsumed: true,
    });
    const confirm = useHandler(makePending());
    await confirm.handleConfirm({ totalCost: 0, options: [] });
    expect(confirm.onExecute).toHaveBeenCalledTimes(1);
    expect(confirm.onExecute.mock.calls[0][1].slotConsumed).toBe(true);

    const skip = useHandler(makePending());
    await skip.handleSkip();
    expect(skip.onExecute).toHaveBeenCalledTimes(1);
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('free-cast stamps stay exempt (freeCastUsed commits despite the slotless face)', async () => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: false, freeCastUsed: true },
      slotConsumed: false,
    });
    const { handleConfirm, onExecute } = useHandler(makePending());
    await handleConfirm({ totalCost: 0, options: [] });
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(addEntry).not.toHaveBeenCalled();
  });
});