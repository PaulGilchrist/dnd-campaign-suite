// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Dedicated lane for src/services/combat/steps/features/cantripBonuses.js
// (closes ledger rec "modal-interrupt branch pinned by NO lane", pass #298).
// Per the lane map in useAttackDamageResolution.advancedAutomations.test.js,
// this file owns the step-internal producer behaviors:
// 1. MODAL-INTERRUPT branch — applyCantripDamageBonusOption →
//    grantCantripTempHp returns { modal } when ctx.setSecondaryTargetModal is
//    armed and allies exist (the handler short-circuits via
//    `if (result.modal) return result.modal`). W4 ruling (artifact-678 rank
//    86): every picker face (confirm/skip/dismiss) COMMITS + closes + resumes
//    the paused pipeline; this file owns the config + commit economy, the
//    resume allow-list approval is pinned in
//    useAttackDamageResolution.cantripTempHpResume.test.js.
// 2. DIRECT self-grant lane (no interrupt) — tempHp = max(existing, thp) +
//    the dedicated temp_hp audit row (W-LOGFAMILY #7 / ruling 4.5), the Q13
//    signed WIS fold (owner ruling 2026-12-19: RAW-SIGNED, zero-floor REMOVED,
//    NONZERO gate; diceRoller.js:87 parses [+-]\d+ segments only) and the two
//    step-internal option gates (a stored NON-spellcasting choice refuses;
//    an upgrades-superseded rider never double-applies).

import { describe, it, expect, vi, beforeEach } from 'vitest';

const grv = vi.fn();
const srv = vi.fn();
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: (...args) => grv(...args),
  setRuntimeValue: (...args) => srv(...args),
}));

const getCombatContext = vi.fn();
vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: (...args) => getCombatContext(...args),
}));

const evaluateAutoExpression = vi.fn();
vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: (...args) => evaluateAutoExpression(...args),
}));

const addEntry = vi.fn(() => Promise.resolve());
vi.mock('../../../ui/logService.js', () => ({
  addEntry: (...args) => addEntry(...args),
}));

import { cantripBonuses } from './cantripBonuses.js';

const ally = { name: 'Thorin', type: 'player', currentHp: 20, maxHp: 26, size: 'M' };
const prevData = { formula: '1d8', total: 4, rolls: [{ dice: '1d8', value: 4 }] };

function ctxBase(extra = {}) {
  return {
    campaignName: 'test-campaign',
    isCantrip: true,
    attack: { name: 'Booming Blade' },
    playerStats: {
      name: 'Thorin',
      abilities: [{ name: 'Wisdom', bonus: 3 }],
      automation: {
        actions: [{
          name: 'Improved Blessed Strikes',
          type: 'damage_bonus',
          tempHpExpression: '1d8 + 3',
          options: ['Use Spellcasting ability modifier'],
        }],
        passives: [],
      },
    },
    ...extra,
  };
}

describe('cantripBonuses — modal-interrupt branch: picker config + commit economy (W4)', () => {
  const legolas = { name: 'Legolas', type: 'player', currentHp: 10, maxHp: 20, size: 'M' };

  beforeEach(() => {
    vi.clearAllMocks();
    grv.mockReturnValue(0);
    evaluateAutoExpression.mockReturnValue(7);
    getCombatContext.mockResolvedValue({ creatures: [ally, legolas] });
  });

  async function openPicker() {
    const ctx = ctxBase({
      setSecondaryTargetModal: vi.fn(),
      resumeAttackPipeline: vi.fn(() => Promise.resolve()),
    });
    const result = await cantripBonuses.handler(ctx, prevData);
    return { ctx, props: result.modal.props };
  }

  it('press time returns the deferred-THP envelope + the secondaryTarget picker — no tempHp write, no audit row', async () => {
    const setSecondaryTargetModal = vi.fn();
    const result = await cantripBonuses.handler(ctxBase({ setSecondaryTargetModal }), prevData);

    // Strict data shape: the deferred THP, NOT the summed { formula, total,
    // rolls } — the wisMod fold never ran (the handler short-circuits on
    // `result.modal`; the pipeline pauses).
    expect(result.data).toEqual({ _cantripTempHp: 7 });
    expect(result.modal.type).toBe('secondaryTarget');
    // Picker contract — the consumer passes props through verbatim (W4(A) E2:
    // the skip face is honestly relabeled; Escape rides onDismiss = Cancel).
    expect(result.modal.props.title).toBe('Improved Blessed Strikes — Potent Spellcasting');
    expect(result.modal.props.confirmLabel).toBe('Grant Temp HP');
    expect(result.modal.props.skipLabel).toBe('Grant to self');
    expect(result.modal.props.targets).toEqual([
      { name: 'Thorin', currentHp: 20, maxHp: 26, size: 'M', type: 'player' },
      { name: 'Legolas', currentHp: 10, maxHp: 20, size: 'M', type: 'player' },
    ]);
    // Zero side effects at press time — the grant defers to the picker faces.
    expect(srv).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('confirm grants the temp HP to the chosen target, logs the temp_hp row, closes the picker, and resumes the pipeline', async () => {
    const { ctx, props } = await openPicker();

    await props.onTargetSelected('Legolas');

    // setTempHp (tempHpService) against the mocked runtime store: existing 0
    // → max(0, 7) = 7 on the CHOSEN target.
    expect(srv).toHaveBeenCalledWith('Legolas', 'tempHp', 7, 'test-campaign');
    // W-LOGFAMILY #7: the grant rides the dedicated temp_hp row class with the
    // family's canonical stamps.
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry.mock.calls[0][1]).toEqual({
      type: 'temp_hp',
      targetName: 'Legolas',
      amount: 7,
      sourceName: 'Potent Spellcasting',
      description: 'Legolas gains 7 temporary hit points from Potent Spellcasting.',
    });
    // The picker closes AND the paused pipeline resumes (the damage lands).
    expect(ctx.setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
    expect(ctx.resumeAttackPipeline).toHaveBeenCalledTimes(1);
  });

  it('skip commits to SELF under the #567 latch: a same-tick double-skip grants exactly once', async () => {
    const { ctx, props } = await openPicker();

    props.onSkip();
    props.onSkip();

    expect(srv).toHaveBeenCalledTimes(1);
    expect(srv).toHaveBeenCalledWith('Thorin', 'tempHp', 7, 'test-campaign');
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry.mock.calls[0][1]).toEqual({
      type: 'temp_hp',
      targetName: 'Thorin',
      amount: 7,
      sourceName: 'Potent Spellcasting',
      description: 'Thorin gains 7 temporary hit points from Potent Spellcasting.',
    });
    expect(ctx.setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
    expect(ctx.resumeAttackPipeline).toHaveBeenCalledTimes(1);
  });

  it('dismiss is the zero-write Cancel: no temp-HP write, no audit row — but the picker closes and the pipeline resumes (the cantrip damage still applies)', async () => {
    const { ctx, props } = await openPicker();

    props.onDismiss();

    expect(srv).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(ctx.setSecondaryTargetModal).toHaveBeenLastCalledWith(null);
    expect(ctx.resumeAttackPipeline).toHaveBeenCalledTimes(1);
  });

  it('the commit lanes catch a rejected audit row: loud console.error, no unhandled rejection', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      addEntry.mockRejectedValueOnce(new Error('log-down'));
      const { props } = await openPicker();

      props.onSkip();
      await new Promise((r) => setTimeout(r, 0)); // flush the discarded addEntry promise

      expect(errorSpy).toHaveBeenCalledWith('[cantripBonuses:log-error]', expect.any(Error));
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe('cantripBonuses — direct self-grant lane (no interrupt): max() write, self row, fold + gates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grv.mockReturnValue(0);
    evaluateAutoExpression.mockReturnValue(7);
    getCombatContext.mockResolvedValue({ creatures: [] });
  });

  // The interrupt gate is `ctx.setSecondaryTargetModal && allies.length > 0` —
  // either leg false falls through to the direct self-grant. Case 1 also pins
  // the max() SEMANTICS (existing 9 beats thp 7 — a raw thp write would fail).
  it.each([
    { case: 'no modal armed', extra: { setSecondaryTargetModal: null }, allies: [ally], existing: 9, written: 9 },
    { case: 'modal armed but no allies in combat', extra: { setSecondaryTargetModal: vi.fn() }, allies: [], existing: 0, written: 7 },
  ])('$case → tempHp = max(existing, thp) + the self temp_hp row', async ({ extra, allies, existing, written }) => {
    grv.mockImplementation((_name, key) => (key === 'tempHp' ? existing : 0));
    getCombatContext.mockResolvedValue({ creatures: allies });

    const result = await cantripBonuses.handler(ctxBase(extra), prevData);

    expect(result.modal).toBeUndefined();
    expect(srv).toHaveBeenCalledWith('Thorin', 'tempHp', written, 'test-campaign');
    // Ruling 4.5 conversion (2026-12-21) / W-LOGFAMILY #7: the grant rides the
    // dedicated temp_hp row class (amount = the granted thp; no timestamp —
    // the server stamps).
    expect(addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'temp_hp',
      targetName: 'Thorin',
      amount: 7,
      sourceName: 'Potent Spellcasting',
      description: 'Thorin gains 7 temporary hit points from Potent Spellcasting.',
    });
  });

  // Q13 signed fold (owner ruling 2026-12-19): RAW-SIGNED — no "minimum of 0"
  // clause in the book; the gate is NONZERO, never `> 0`.
  it.each([
    { case: 'a negative WIS folds " - N" (never clamps)', bonus: -2, formula: '1d8 - 2 [Cantrip]', total: 2 },
    { case: 'a WIS mod of 0 stays byte-inert', bonus: 0, formula: '1d8', total: 4 },
    { case: 'a positive WIS folds " + N"', bonus: 3, formula: '1d8 + 3 [Cantrip]', total: 7 },
  ])('signed WIS fold: $case', async ({ bonus, formula, total }) => {
    const ctx = ctxBase({ setSecondaryTargetModal: null });
    ctx.playerStats.abilities = [{ name: 'Wisdom', bonus }];

    const result = await cantripBonuses.handler(ctx, prevData);

    expect(result.modal).toBeUndefined();
    expect(result.data.formula).toBe(formula);
    expect(result.data.total).toBe(total);
  });

  // The two step-internal option gates (the sibling hook lane pins the
  // "no choice stored yet" refusal): a stored NON-spellcasting choice, and an
  // upgrades-superseded rider (the real disk shape — no double-apply).
  it.each([
    {
      case: 'the stored option is not the spellcasting half',
      chosen: 'Divine Strike',
      automation: {
        actions: [{ name: 'Improved Blessed Strikes', type: 'damage_bonus', tempHpExpression: '1d8 + 3', options: ['Divine Strike', 'Potent Spellcasting'] }],
        passives: [],
      },
    },
    {
      case: 'the rider is superseded by an upgrade (upgrades exclusion)',
      chosen: null,
      automation: {
        actions: [{ name: 'Blessed Strikes', type: 'damage_bonus', tempHpExpression: '1d8 + 3', options: ['Use Spellcasting ability modifier'] }],
        passives: [{ name: 'Improved Blessed Strikes', upgrades: 'Blessed Strikes' }],
      },
    },
  ])('refuses the fold and the temp-HP grant when $case', async ({ chosen, automation }) => {
    grv.mockImplementation((_name, key) => (key.endsWith('_option') ? chosen : 0));
    const ctx = ctxBase({ setSecondaryTargetModal: null });
    ctx.playerStats.automation = automation;

    const result = await cantripBonuses.handler(ctx, prevData);

    expect(result.modal).toBeUndefined();
    // Byte-inert pass-through of prevData — no fold, no grant, no log row.
    expect(result.data).toEqual(prevData);
    expect(srv).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});