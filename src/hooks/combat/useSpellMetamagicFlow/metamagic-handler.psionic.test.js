// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Psionic handler UNIT seam (CLA-271): useMetamagicHandler.handleConfirm
// payment arithmetic only — metamagic-options SP spent once, the Psionic
// Sorcery payment forwarded to prepareSpellCast (which owns the slot skip),
// option/label application (Psionic Sorcery appended), and logged spCost
// totals. The three rows ARE the psionic matrix. The non-psionic baselines
// (pay once at options cost, exact flag mapping, zero-cost boundary) and the
// stamped-but-declined fold (a gate-stamped psionicCost > 0 ignored when
// psionicActive is off — useMetamagicHandler.js:103) are pinned END-TO-END in
// useSpellMetamagicFlow.spellConfirm.test.js, the stronger version (real gate
// stamping + full chain) — NOT duplicated here. The spell-detail checkbox UI
// lives in SpellDetailPopup.psionicPayment.test.jsx; this file owns the
// handler-side forwarding of its usePsionicPayment opt-in (row 3). Popup
// payload breadth: confirm-payloads.test.js.
// Pinned against public/data/2024 + rules source: Quickened Spell costs 2 SP
// (metamagicRules.js METAMAGIC_OPTIONS); Detect Thoughts is level 2 on the
// Aberrant Sorcery psionic list (2024 classes.json majors) ⇒ psionicCost 2
// (RAW: Psionic Sorcery SP cost = spell level).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useMetamagicHandler } from './useMetamagicHandler.js';
import { spendSorceryPoints, logMetamagicUse } from '../useMetamagic.js';
import { addEntry } from '../../../services/ui/logService.js';
import { prepareSpellCast } from '../../../services/rules/spells/spellPreparationService.js';

const CASTER = 'AberrantSorcerer';
const CAMPAIGN = 'test-campaign';
const SPELL = 'Detect Thoughts';

vi.mock('../useMetamagic.js', () => ({
  getMaxSorceryPoints: vi.fn(() => 6),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(async (spell, metaCtx) => ({
    modifiedSpell: spell,
    metaCtx: { ...metaCtx },
  })),
  isFreeCastAuthorized: vi.fn(() => false),
}));

vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
}));

function makePending(overrides = {}) {
  return {
    spell: { name: SPELL, level: 2 },
    spellName: SPELL,
    spellLevel: 2,
    castingTime: '1 Action',
    isPsionic: true,
    psionicCost: 2, // RAW: SP cost of Psionic Sorcery = spell level (2)
    _metaCtx: {},
    ...overrides,
  };
}

const playerStats = { name: CASTER, class: { name: 'Sorcerer' }, level: 6 };

function useHandler(pending) {
  const onExecute = vi.fn();
  const cfClearPending = vi.fn();
  const { handleConfirm } = useMetamagicHandler({
    playerStats, campaignName: CAMPAIGN, cfClearPending, getPending: () => pending, onExecute,
  });
  return { handleConfirm, onExecute, cfClearPending };
}

// Each row: popup selection + pending state → expected payment split. Every
// row pays psionically (popup psionicActive OR the spell-detail opt-in).
// `spend` = SP spent by the handler (null = never called; psionic SP is
// paid inside prepareSpellCast, so it never appears here);
// `metamagic`/`spCost` = the single canonical log entry payload.
const CASES = [
  {
    name: 'metamagic + psionic: options cost spent once, psionic cost folded into logs',
    pending: {},
    options: ['Quickened Spell'], totalCost: 2, psionicActive: true,
    spend: 2,
    metamagic: ['Quickened Spell', 'Psionic Sorcery'], spCost: 4,
  },
  {
    name: 'psionic-only cast: nothing spent here, prepareSpellCast gets usePsionicPayment (slot skipped)',
    pending: {},
    options: [], totalCost: 0, psionicActive: true,
    spend: null,
    metamagic: ['Psionic Sorcery'], spCost: 2,
  },
  {
    name: 'spell-detail opt-in (spell.usePsionicPayment) forwards even with popup checkbox off',
    pending: { spell: { name: SPELL, level: 2, usePsionicPayment: true } },
    options: [], totalCost: 0, psionicActive: false,
    spend: null,
    metamagic: ['Psionic Sorcery'], spCost: 2,
  },
];

describe('useMetamagicHandler — CLA-271 Psionic Sorcery payment (unit seam)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(CASES)('$name', async ({ pending, options, totalCost, psionicActive, spend, metamagic, spCost }) => {
    const { handleConfirm, onExecute, cfClearPending } = useHandler(makePending(pending));

    await handleConfirm({ options: [...options], totalCost, psionicActive, twinTarget: null });

    expect(cfClearPending).toHaveBeenCalledWith('metamagic');

    if (spend === null) {
      expect(spendSorceryPoints).not.toHaveBeenCalled();
    } else {
      // 6 = mocked getMaxSorceryPoints ceiling for this level-6 sorcerer.
      expect(spendSorceryPoints).toHaveBeenCalledTimes(1);
      expect(spendSorceryPoints).toHaveBeenCalledWith(CASTER, spend, CAMPAIGN, 6);
    }

    // The payment flag is forwarded to prepareSpellCast (which owns the slot
    // skip) and the psionicSpell flag lands on the metaCtx — EXACTLY, nothing
    // else leaks in.
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(prepareSpellCast).toHaveBeenCalledWith(
      expect.objectContaining({ name: SPELL }),
      { psionicSpell: true },
      expect.objectContaining({ usePsionicPayment: true }),
    );

    // One-row law (improve attack-spell-double-cast-row, 2026-12-03): the
    // chooser writes NO `type:'spell'` row of its own — the commit's single
    // canonical cast row lands via onExecute → executeSpellCast →
    // logGenericSpellCast. addEntry here would ONLY ever be a duplicate.
    expect(addEntry).not.toHaveBeenCalled();

    // The Psionic Sorcery label is appended to the chosen options and the
    // logged spCost folds the gate's psionicCost into the options cost.
    expect(logMetamagicUse).toHaveBeenCalledWith(CAMPAIGN, CASTER, SPELL, metamagic, spCost);

    // The commit hand-off carries the psionic flag through to execution.
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledWith(
      expect.objectContaining({ name: SPELL }),
      { psionicSpell: true },
    );
  });
});