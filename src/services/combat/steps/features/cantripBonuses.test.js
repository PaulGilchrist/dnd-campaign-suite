// @maintained-by-ai 2026-10-23
// Dedicated lane for src/services/combat/steps/features/cantripBonuses.js —
// closes ledger rec "modal-interrupt branch pinned by NO lane" (pass #298).
// The step-internal branch: applyCantripDamageBonusOption -> grantCantripTempHp
// returns { modal } when ctx.setSecondaryTargetModal is armed and allies exist
// (the handler then short-circuits via `if (result.modal) return result.modal`),
// and otherwise writes tempHp = max(existing, thp) with NO modal.
// W4 (artifact-678 rank 86): the picker's faces are WIRED (onTargetSelected/
// onSkip/onDismiss + the HoH relabel) and every face RESUMES the flow — the
// resume allow-list approval lives in useAttackDamageResolution.js and is
// pinned there (cantripTempHpResume.test.js); this file owns the config +
// commit economy.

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

describe('cantripBonuses — grantCantripTempHp modal-interrupt branch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grv.mockReturnValue(0);
    evaluateAutoExpression.mockReturnValue(7);
    getCombatContext.mockResolvedValue({ creatures: [ally] });
  });

  const prevData = { formula: '1d8', total: 4, rolls: [{ dice: '1d8', value: 4 }] };

  it('returns { modal } (secondaryTarget, Grant Temp HP) when the interrupt is armed — no tempHp write at press time', async () => {
    const setSecondaryTargetModal = vi.fn();
    const result = await cantripBonuses.handler(ctxBase({ setSecondaryTargetModal }), prevData);

    // handler returns the envelope `result.modal` = { data, modal }.
    expect(result.data).toEqual({ _cantripTempHp: 7 });
    expect(result.modal.type).toBe('secondaryTarget');
    expect(result.modal.props.confirmLabel).toBe('Grant Temp HP');
    expect(result.modal.props.targets).toEqual([
      { name: 'Thorin', currentHp: 20, maxHp: 26, size: 'M', type: 'player' },
    ]);
    // No direct write — the grant defers to the modal confirm.
    expect(srv).not.toHaveBeenCalled();
  });

  it('short-circuits the bonus loop: modal return skips the wisMod formula append', async () => {
    const result = await cantripBonuses.handler(
      ctxBase({ setSecondaryTargetModal: vi.fn() }), prevData);
    // Step returns the interrupt envelope (data carries the deferred THP),
    // NOT the summed { formula, total } shape — the pipeline pauses.
    expect(result.data).toEqual({ _cantripTempHp: 7 });
    expect(result.modal.type).toBe('secondaryTarget');
  });

  it('no modal armed → writes tempHp = max(existing, thp) and applies wisMod to the formula', async () => {
    grv.mockImplementation((_name, key) => (key === 'tempHp' ? 4 : 0));
    const result = await cantripBonuses.handler(
      ctxBase({ setSecondaryTargetModal: null }), prevData);

    expect(result.modal).toBeUndefined();
    expect(srv).toHaveBeenCalledWith('Thorin', 'tempHp', Math.max(4, 7), 'test-campaign');
    expect(result.data.formula).toBe('1d8 + 3 [Cantrip]');
    expect(result.data.total).toBe(4 + 3);
  });

  it('no allies in combat context → falls through to the direct tempHp write', async () => {
    getCombatContext.mockResolvedValue({ creatures: [] });
    const result = await cantripBonuses.handler(
      ctxBase({ setSecondaryTargetModal: vi.fn() }), prevData);

    expect(result.modal).toBeUndefined();
    expect(srv).toHaveBeenCalledWith('Thorin', 'tempHp', 7, 'test-campaign');
    // Ruling 4.5 conversion (2026-12-21): the no-allies SELF grant rides the
    // dedicated temp_hp row class (W-LOGFAMILY digest #7) — same shape as the
    // picker's commitTempHp rows (no timestamp; the server stamps).
    expect(addEntry).toHaveBeenCalledWith('test-campaign', {
      type: 'temp_hp',
      targetName: 'Thorin',
      amount: 7,
      sourceName: 'Potent Spellcasting',
      description: 'Thorin gains 7 temporary hit points from Potent Spellcasting.',
    });
  });
});

// Q13 signed fold (owner ruling 2026-12-19, #798 residual): "add your Wisdom modifier"
// is RAW-SIGNED — no "minimum of 0" clause in the book. The WIS zero-floor is REMOVED
// and the handler's append gate is NONZERO (never `> 0`), so a negative WIS folds ' - N'
// (diceRoller.js:87 parses [+-]\d+ segments only; '+-N' never rolls). The lv14
// twice-your-WIS temp-HP sub-lane is a SEPARATE negative-temp-HP RAW question — untouched.
describe('cantripBonuses — Q13 signed WIS fold (zero-floor REMOVED)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grv.mockReturnValue(0);
    evaluateAutoExpression.mockReturnValue(7);
    getCombatContext.mockResolvedValue({ creatures: [] });
  });

  const prevData = { formula: '1d8', total: 4, rolls: [{ dice: '1d8', value: 4 }] };

  it('a negative WIS mod subtracts from the formula and the total (renders " - N", never clamps)', async () => {
    const ctx = ctxBase({ setSecondaryTargetModal: null });
    ctx.playerStats.abilities = [{ name: 'Wisdom', bonus: -2 }];

    const result = await cantripBonuses.handler(ctx, prevData);

    expect(result.modal).toBeUndefined();
    expect(result.data.formula).toBe('1d8 - 2 [Cantrip]');
    expect(result.data.total).toBe(4 - 2);
  });

  it('a WIS mod of 0 stays byte-inert (NONZERO gate — formula and total untouched)', async () => {
    const ctx = ctxBase({ setSecondaryTargetModal: null });
    ctx.playerStats.abilities = [{ name: 'Wisdom', bonus: 0 }];

    const result = await cantripBonuses.handler(ctx, prevData);

    expect(result.data.formula).toBe('1d8');
    expect(result.data.total).toBe(4);
  });
});

// W4 ruling (artifact-678 rank 86): the temp-HP picker is legitimate — its
// faces are WIRED and every face RESUMES the flow. The picker consumer passes
// the config through verbatim (CharActions.jsx secondaryTargetModal seam —
// skipLabel/onDismiss landed under #807), so the config IS the picker's
// contract. Mirror of the bus-lane twin (useCharActionsEventListeners.js
// potent-spellcasting-temp-hp listener — same picker, same faces).
describe('cantripBonuses — W4 picker wiring: callbacks wired + flow resumed', () => {
  const legolas = { name: 'Legolas', type: 'player', currentHp: 10, maxHp: 20, size: 'M' };

  beforeEach(() => {
    vi.clearAllMocks();
    grv.mockReturnValue(0);
    evaluateAutoExpression.mockReturnValue(7);
    getCombatContext.mockResolvedValue({ creatures: [ally, legolas] });
  });

  const prevData = { formula: '1d8', total: 4, rolls: [{ dice: '1d8', value: 4 }] };

  async function openPicker() {
    const ctx = ctxBase({
      setSecondaryTargetModal: vi.fn(),
      resumeAttackPipeline: vi.fn(() => Promise.resolve()),
    });
    const result = await cantripBonuses.handler(ctx, prevData);
    return { ctx, props: result.modal.props };
  }

  it('the config carries every face the consumer passes through: wired confirm/Escape/Skip + the HoH relabel + the disclosure copy', async () => {
    const { props } = await openPicker();

    // The pre-W4 stranding face: confirm/Escape threw on the undefined
    // callbacks, Skip was dead. Every face is now a real function.
    expect(typeof props.onTargetSelected).toBe('function');
    expect(typeof props.onSkip).toBe('function');
    expect(typeof props.onDismiss).toBe('function');

    // HoH gold-standard face (owner ruling W4(A) E2, bus-lane twin).
    expect(props.skipLabel).toBe('Grant to self');
    expect(props.confirmLabel).toBe('Grant Temp HP');
    expect(props.title).toBe('Improved Blessed Strikes — Potent Spellcasting');
    expect(props.featureDescription).toContain('7');
    expect(props.description).toBeTruthy();
    expect(props.targets).toEqual([
      { name: 'Thorin', currentHp: 20, maxHp: 26, size: 'M', type: 'player' },
      { name: 'Legolas', currentHp: 10, maxHp: 20, size: 'M', type: 'player' },
    ]);
  });

  it('confirm grants the temp HP to the chosen target, logs the audit row, closes the picker, and resumes the pipeline', async () => {
    const { ctx, props } = await openPicker();

    await props.onTargetSelected('Legolas');

    // setTempHp (tempHpService) against the mocked runtime store: existing 0
    // → max(0, 7) = 7 on the CHOSEN target.
    expect(srv).toHaveBeenCalledWith('Legolas', 'tempHp', 7, 'test-campaign');
    expect(addEntry).toHaveBeenCalledTimes(1);
    // #7 family conversion (owner ruling 2026-12-20 W-LOGFAMILY): the grant
    // rides the dedicated temp_hp row class — canonical stamps.
    expect(addEntry.mock.calls[0][1]).toEqual(expect.objectContaining({
      type: 'temp_hp',
      sourceName: 'Potent Spellcasting',
      targetName: 'Legolas',
      amount: 7,
      description: 'Legolas gains 7 temporary hit points from Potent Spellcasting.',
    }));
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
    // #7 family conversion: the self-commit rides the dedicated temp_hp row class.
    expect(addEntry.mock.calls[0][1]).toEqual(expect.objectContaining({
      type: 'temp_hp',
      sourceName: 'Potent Spellcasting',
      targetName: 'Thorin',
      amount: 7,
      description: 'Thorin gains 7 temporary hit points from Potent Spellcasting.',
    }));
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

  it('the commit lanes catch a rejected audit row (bus-lane #572 parity): loud console.error, no unhandled rejection', async () => {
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
