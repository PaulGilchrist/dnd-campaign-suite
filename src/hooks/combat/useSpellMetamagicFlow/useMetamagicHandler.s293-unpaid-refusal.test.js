// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:42:53
// S293 / SP-005 family completion — the sorcerer METAMAGIC chooser lane's
// unpaid-refusal gate (useMetamagicHandler.handleConfirm + handleSkip). An
// honest slotConsumed:false from prepareSpellCast refuses the commit: no
// onExecute, no cast row, no rider — the refusal face (popup + ONE
// `<spell>_refused` audit row) is identical on BOTH legs. The shared SP-005
// gate leaves are pinned exhaustively at their hub
// (useConfirmableFlow.unpaid-confirm.test.js); the DIRECT lane's twin lives
// in useSpellMetamagicGates.s293-unpaid-refusal.test.js and the non-sorcerer
// immediate faces in useActionSpellMetamagic.s293-unpaid-refusal.test.js —
// this file pins ONLY the chooser lane's wiring: the gate consults
// prepareSpellCast's RESULT metaCtx on both legs, the free-cast exemption
// rides through it, and the paid face stays byte-identical (no narrowing).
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

// The chooser's two commit legs: confirm pays the popup's metamagic cost and
// hands off through commitMetamagicCast; skip pays nothing and gates inline.
const LEGS = [
  { leg: 'confirm', invoke: (h) => h.handleConfirm({ totalCost: 0, options: [] }) },
  { leg: 'skip', invoke: (h) => h.handleSkip() },
];

describe('S293 / SP-005 — metamagic chooser lane unpaid refusal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(LEGS)('an unpaid leveled cast refuses on the $leg leg — no commit, refusal row + popup', async ({ invoke }) => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: false },
      slotConsumed: false,
    });
    const handler = useHandler(makePending());

    await invoke(handler);

    // The cast never commits; the chooser's pending is cleared so the modal
    // closes and the player can re-open it.
    expect(handler.onExecute).not.toHaveBeenCalled();
    expect(handler.cfClearPending).toHaveBeenCalledWith('metamagic');
    // The refusal face: the shared SP-005 popup idiom.
    expect(handler.setPopupHtml).toHaveBeenCalledWith({
      type: 'automation_info',
      name: SPELL,
      automationType: 'unpaid_cast_refused',
      description: `No spell slot available at level 1 — ${SPELL} refused.`,
    });
    // The shared `<spell>_refused` audit row (addUnpaidCastRefusalRow shape).
    const rows = addEntry.mock.calls.map(c => c[1]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'automation',
      characterName: CASTER,
      automationType: 'faerie_fire_refused',
      name: SPELL,
    });
    expect(rows[0].description).toContain('No spell slot available at level 1');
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
    expect(confirm.setPopupHtml).not.toHaveBeenCalled();

    const skip = useHandler(makePending());
    await skip.handleSkip();
    expect(skip.onExecute).toHaveBeenCalledTimes(1);
    expect(skip.onExecute.mock.calls[0][1].slotConsumed).toBe(true);
    expect(skip.setPopupHtml).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('free-cast stamps stay exempt (freeCastUsed commits despite the slotless face)', async () => {
    prepareSpellCast.mockResolvedValue({
      modifiedSpell: { name: SPELL },
      metaCtx: { slotConsumed: false, freeCastUsed: true },
      slotConsumed: false,
    });
    const handler = useHandler(makePending());

    await handler.handleConfirm({ totalCost: 0, options: [] });

    // The race-grant free cast itself is never refused by this gate.
    expect(handler.onExecute).toHaveBeenCalledTimes(1);
    expect(handler.setPopupHtml).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});