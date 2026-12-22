// @maintained-by-ai 2026-12-13
// SEARING VENGEANCE HANDLE/SKIP LANE (quad file 3/4). Canonical home of:
// - handle() routing truth tables, each full-shape pinned: exhausted-uses popup,
//   no-combat popup (the handle() twin — ConfirmPath owns the at-confirm one),
//   0-HP gate table (alive / dead-flagged / out-of-range → popup, no use consumed),
//   and the scan gate's caster-sourced range calls (strict (source,target) pairs).
// - modal-open payload: full-shape toEqual of the whole result (NPC heal target,
//   warlock + healed-target burst exclusion, out-of-range burst creature dropped).
// - RAW self-inclusion: the warlock at 0 HP is a valid heal target and is excluded
//   from its own burst (the max-HP placeholder math is heal-lane canonical).
// - addExpiration full-args pin at confirm (ConfirmPath pins counts only) and the
//   ability_use summary-log composition (handler :215-220) — pinned nowhere else.
// - skip/refusal flow: declined reaction — full-shape popup + log, zero side effects.
// NOT here (sibling-owned): confirm guards, uses/blinded ordered census, CHA
// resolution table, popup full-string composition (ConfirmPath); getRealMaxHp
// runtime-truth, source-keyed burst-center gate, real-applyHealingToTarget leg
// (searingVengeance.heal.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../ui/storage.js', () => ({
  default: {
    set: vi.fn(),
  },
}));

vi.mock('../../../dice/diceRoller.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, rollExpression: vi.fn() }
});

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

vi.mock('../../../rules/combat/rangeCheck.js', () => ({
  isWithinRange: vi.fn(async () => true),
}));

vi.mock('../../../rules/combat/applyDamage.js', () => ({
  applyDamageToTarget: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
  applyHealingToTarget: vi.fn(() => ({ actualHeal: 25, oldHp: 0, newHp: 25, maxHp: 50 })),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(async () => {}),
}));

import { handle, confirmSearingVengeance, skipSearingVengeance } from './searingVengeanceHandler.js';
import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as rangeCheck from '../../../rules/combat/rangeCheck.js';
import * as applyDamage from '../../../rules/combat/applyDamage.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as expirations from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestWarlock',
    level: 14,
    hitPoints: { max: 70 },
    currentHitPoints: 50,
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Searing Vengeance',
    automation: {
      healExpression: 'floor(target_max_hp / 2)',
      damageExpression: '2d8 + CHA modifier',
      damageType: 'Radiant',
      range: '30_ft',
      condition: 'blinded',
      conditionDuration: 'until_end_of_current_turn',
      uses: 1,
      usesMax: 1,
      recharge: 'long_rest',
      casting_time: '1 reaction',
      trigger: 'death_save_by_ally_or_self',
      allyRange: '60_ft',
      ...automation,
    },
  };
}

function mockRuntimeValues(values) {
  useRuntimeState.getRuntimeValue.mockImplementation((_subject, key) => {
    if (key === 'searingVengeanceUses') return values.searingVengeanceUses;
    return null;
  });
}

describe('searingVengeanceHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations set via mockImplementation — re-install
    // the default range truth so tests stay order-independent.
    rangeCheck.isWithinRange.mockImplementation(async () => true);
    addEntry.mockResolvedValue(undefined);
  });

  it('returns a popup when uses have been exhausted (short-circuits before any combat read)', async () => {
    mockRuntimeValues({ searingVengeanceUses: 0 });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Searing Vengeance',
        description: 'Searing Vengeance has no uses remaining. Must finish a Long Rest to regain.',
        automation: makeAction().automation,
      },
    });
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    // W13=G12c promotion (G11-a list): exactly one refusal row before the
    // combat read (nothing spent, nothing else logged).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'searing_vengeance_refused',
        reason: 'no_uses_remaining',
        description: 'Searing Vengeance refused: no uses remaining (must finish a Long Rest to regain). Nothing spent.',
    }));
  });

  // ── Corrupt uses bucket (validate-first, NaN-GATE family face) ───
  // fixpass#18 idiom (revivificationHandler run2#1831 precedent): `Number()`
  // coercion turns a non-numeric bucket into NaN, `NaN <= 0` is FALSE — pre-fix
  // the gate PASSED and the confirm lane's `currentUses - 1` spend would write
  // NaN into the runtime store. Validate-first: loud console.error, the
  // exhaustion popup, ZERO writes, no refusal-log row (a corrupt store is NOT
  // a W13=A exhaustion row). Finite faces untouched. (The confirm lane's own
  // re-read guard is pinned in searingVengeanceConfirmPath.test.js.)
  it.each([
    ['a non-numeric string', 'abc'],
    ['an object', {}],
    ['a literal NaN', NaN],
    ['an infinite number', Infinity],
  ])('refuses loudly with zero writes when searingVengeanceUses is %s', async (_label, corrupt) => {
    mockRuntimeValues({ searingVengeanceUses: corrupt });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Searing Vengeance',
          description: 'Searing Vengeance has no uses remaining. Must finish a Long Rest to regain.',
          automation: makeAction().automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[searingVengeance] Refusing uses spend — stored uses bucket is not a finite number:',
        'TestWarlock', 'searingVengeanceUses', corrupt,
      );
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      // Short-circuits before any combat read (same ordering as the exhaustion row).
      expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
      expect(addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite coercion faces are untouched: a numeric-string bucket rides the historical path to the modal, silently', async () => {
    // The guard checks FINITENESS, not typeof — '1' coerces finite and must ride
    // the historical path exactly (no over-refusal). handle() itself never writes
    // (the spend lives at confirm — the ConfirmPath lane pins that write census).
    mockRuntimeValues({ searingVengeanceUses: '1' });
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Ally', type: 'npc', currentHp: 0, maxHp: 50 }],
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('searingVengeance');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('returns a popup when no combat is active', async () => {
    mockRuntimeValues({ searingVengeanceUses: 1 });
    damageUtils.getCombatContext.mockResolvedValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Searing Vengeance',
        description: 'No combat active.',
        automation: makeAction().automation,
      },
    });
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  describe('creature at 0 HP gate table', () => {
    it.each([
      {
        label: 'no creatures are at 0 HP',
        creatures: [
          { name: 'Ally', type: 'player', currentHp: 10, maxHp: 50 },
          { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 20 },
        ],
        deadName: null,
        runtimeHp: null,
        inRange: true,
      },
      {
        label: 'the only creature at 0 HP is dead',
        creatures: [
          { name: 'Ally', type: 'player', currentHp: 0, maxHp: 50 },
        ],
        deadName: 'Ally',
        runtimeHp: null,
        inRange: true,
      },
      {
        label: 'all 0 HP creatures are out of range',
        creatures: [
          { name: 'Far Ally', type: 'player', currentHp: 0, maxHp: 50 },
        ],
        deadName: null,
        runtimeHp: 0,
        inRange: false,
      },
    ])('returns a popup when $label and consumes no use', async ({ creatures, deadName, runtimeHp, inRange }) => {
      useRuntimeState.getRuntimeValue.mockImplementation((subject, key) => {
        if (key === 'searingVengeanceUses') return 1;
        if (key === 'isDead') return subject === deadName ? 1 : null;
        if (key === 'currentHitPoints') return runtimeHp;
        return null;
      });
      damageUtils.getCombatContext.mockResolvedValue({ creatures });
      rangeCheck.isWithinRange.mockResolvedValue(inRange);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Searing Vengeance',
          description: 'No creatures within 60 feet are at 0 HP.',
          automation: makeAction().automation,
        },
      });
      // routing popup must not consume the use, touch the board, or log
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });
  });

  it('opens the modal with a full payload: NPC heal target picked, warlock/healed/burst-out-of-range excluded from creatureTargets', async () => {
    mockRuntimeValues({ searingVengeanceUses: 1 });
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'Ally', type: 'npc', currentHp: 0, maxHp: 50 },
        { name: 'TestWarlock', type: 'player', currentHp: 50, maxHp: 70 },
        { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 20 },
        { name: 'Far Goblin', type: 'npc', currentHp: 8, maxHp: 30 },
      ],
    });
    // strict (source, target) pairs: the 0-HP scan must be caster-sourced and the
    // burst gate healed-target-sourced; any other centre fails the pairs → popup.
    rangeCheck.isWithinRange.mockImplementation(async (source, target) => {
      if (source === 'TestWarlock') return true;
      if (source === 'Ally') return target === 'Goblin';
      return false;
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result).toEqual({
      type: 'modal',
      modalName: 'searingVengeance',
      payload: {
        name: 'Searing Vengeance',
        creatureTargets: [{ name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 20 }],
        targetName: 'Ally',
        targetMaxHp: 50,
        healAmount: 25,
        automation: makeAction().automation,
      },
    });
  });

  it('includes the warlock themselves as a 0 HP heal target (RAW: you or ally) and excludes self from the burst', async () => {
    useRuntimeState.getRuntimeValue.mockImplementation((subject, key) => {
      if (key === 'searingVengeanceUses') return 1;
      if (subject === 'TestWarlock' && key === 'currentHitPoints') return 0;
      if (subject === 'TestWarlock' && key === 'hitPoints') return 70;
      return null;
    });
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [
        { name: 'TestWarlock', type: 'player', currentHp: 1, maxHp: 1 },
        { name: 'Ally', type: 'player', currentHp: 30, maxHp: 50 },
      ],
    });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(result.type).toBe('modal');
    expect(result.modalName).toBe('searingVengeance');
    expect(result.payload.targetName).toBe('TestWarlock');
    // self-target resolves REAL max HP from runtime (70), not the 1/1 placeholder
    expect(result.payload.targetMaxHp).toBe(70);
    expect(result.payload.healAmount).toBe(35);
    // healed target (self) excluded from burst; healthy ally remains a valid burst target
    expect(result.payload.creatureTargets).toEqual([
      { name: 'Ally', type: 'player', currentHp: 30, maxHp: 50 },
    ]);
  });

  // ── Row data holes: the residual tail family (fixpass#1107, charter Class A) ───
  // The handle-lane faces: the `auto.usesMax || 1` cap tail (bucket-absent
  // face) and the two range tails (`auto.allyRange ? … : 60` / `auto.range ?
  // … : 30` caller ternaries + rangeToFeet's fabrication tails — the disk row
  // (2024/classes.json, the ONLY row) authors usesMax 1, allyRange "60_ft",
  // range "30_ft", so every tail only ever fired on a corrupt row).
  // Validate-first: loud console.error + refusal row + popup, ZERO writes,
  // BEFORE any combat read. The confirm-lane family guard is pinned in
  // searingVengeanceConfirmPath.test.js. No pre-existing pin blessed any
  // tail — this census is new.
  describe('handle row data holes (residual tail family)', () => {
    function makeRowWith(overrides, dropKeys = []) {
      const automation = { ...makeAction().automation, ...overrides };
      for (const key of dropKeys) delete automation[key];
      return automation;
    }

    it.each([
      ['missing', []],
      ['zero (the retired tail GRANTED a use from a zero cap)', [0]],
      ['a non-numeric string', ['abc']],
      ['a literal NaN', [NaN]],
    ])('refuses loudly with zero writes when automation.usesMax is %s (bucket absent)', async (_label, capArgs) => {
      const automation = capArgs.length === 0
        ? makeRowWith({}, ['usesMax'])
        : makeRowWith({ usesMax: capArgs[0] });
      mockRuntimeValues({ searingVengeanceUses: null }); // bucket absent — the cap face
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle({ name: 'Searing Vengeance', automation }, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: "Searing Vengeance refused: the automation row's uses cap could not be resolved. Nothing spent.",
            automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[searingVengeance] Refusing — automation row carries no usable uses cap (never fabricate):',
          automation,
        );
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'uses_cap_invalid',
          description: "Searing Vengeance refused: the automation row's uses cap could not be resolved Nothing spent.",
        }));
        // ZERO writes + fail fast before the combat read.
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it.each([
      ['missing', []],
      ['an unparseable string', ['somewhere']],
      ['a non-string', [60]],
    ])('refuses loudly with zero writes when automation.allyRange is %s', async (_label, rangeArgs) => {
      const automation = rangeArgs.length === 0
        ? makeRowWith({}, ['allyRange'])
        : makeRowWith({ allyRange: rangeArgs[0] });
      mockRuntimeValues({ searingVengeanceUses: 1 });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle({ name: 'Searing Vengeance', automation }, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: "Searing Vengeance refused: the automation row's ally range could not be resolved. Nothing spent.",
            automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[searingVengeance] Refusing — automation row carries no parseable allyRange (never fabricate):',
          automation,
        );
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'ally_range_unparseable',
          description: "Searing Vengeance refused: the automation row's ally range could not be resolved Nothing spent.",
        }));
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it.each([
      ['missing', []],
      ['an unparseable string', ['nearby']],
      ['a non-string', [30]],
    ])('refuses loudly with zero writes when automation.range is %s', async (_label, rangeArgs) => {
      const automation = rangeArgs.length === 0
        ? makeRowWith({}, ['range'])
        : makeRowWith({ range: rangeArgs[0] });
      mockRuntimeValues({ searingVengeanceUses: 1 });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle({ name: 'Searing Vengeance', automation }, makePlayerStats(), campaignName, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Searing Vengeance',
            description: "Searing Vengeance refused: the automation row's burst range could not be resolved. Nothing spent.",
            automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[searingVengeance] Refusing — automation row carries no parseable range (never fabricate):',
          automation,
        );
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
          type: 'automation',
          automationType: 'searing_vengeance_refused',
          reason: 'range_unparseable',
          description: "Searing Vengeance refused: the automation row's burst range could not be resolved Nothing spent.",
        }));
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // Healthy byte-identity controls (the disk row's authored values flow
    // through unchanged):
    it('the disk row authored ranges flow through unchanged: 60 ft ally scan, 30 ft burst (byte-identity control)', async () => {
      mockRuntimeValues({ searingVengeanceUses: 1 });
      damageUtils.getCombatContext.mockResolvedValue({
        creatures: [
          { name: 'Ally', type: 'npc', currentHp: 0, maxHp: 50 },
          { name: 'Goblin', type: 'npc', currentHp: 5, maxHp: 20 },
        ],
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('searingVengeance');
      // the 0-HP scan rides the row's allyRange (60), the burst gate the row's range (30)
      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('TestWarlock', 'Ally', 60);
      expect(rangeCheck.isWithinRange).toHaveBeenCalledWith('Ally', 'Goblin', 30);
    });

    it('the row-authored uses cap flows through when the bucket is absent — the modal opens, no write (byte-identity control)', async () => {
      // First-use face: the bucket has never been written (null). The disk
      // row's authored usesMax (1) is the only honest source — byte-identical
      // to the historical healthy path; the retired `|| 1` tail only ever
      // fabricated on a corrupt cap.
      mockRuntimeValues({ searingVengeanceUses: null });
      damageUtils.getCombatContext.mockResolvedValue({
        creatures: [{ name: 'Ally', type: 'npc', currentHp: 0, maxHp: 50 }],
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('searingVengeance');
      expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    });
  });
});

describe('confirmSearingVengeance/skip quad pins', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // re-install: mockRejectedValue setImplementations survive clearAllMocks
    // (run2#1755 prophylaxis) — keeps tests order-independent.
    addEntry.mockResolvedValue(undefined);
  });

  it('registers the blinded expiration with full args and logs the ability_use summary with heal + burst amounts', async () => {
    mockRuntimeValues({ searingVengeanceUses: 1 });
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'npc', currentHp: 10, maxHp: 20 }],
    });
    diceRoller.rollExpression.mockReturnValue({ total: 12, rolls: [6, 6] });
    applyDamage.applyDamageToTarget.mockResolvedValue({ finalDamage: 12 });

    const automation = {
      damageExpression: '2d8 + CHA modifier',
      damageType: 'Radiant',
      usesMax: 1,
    };

    await confirmSearingVengeance({
      automation,
      playerStats: makePlayerStats(),
      campaignName,
      mapName: null,
      characters: [],
      payload: {
        name: 'Searing Vengeance',
        targetName: 'Ally',
        healAmount: 25,
        selectedTargets: ['Goblin'],
      },
    });

    // quad-canonical full-args expiration pin (ConfirmPath pins counts only)
    expect(expirations.addExpiration).toHaveBeenCalledWith({
      attackerName: 'TestWarlock',
      targetName: 'Goblin',
      effects: [{ type: 'condition', condition: 'blinded' }],
      campaignName,
      rounds: 1,
    });
    // ability_use summary log composition (handler :215-220) — full-shape
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestWarlock',
      abilityName: 'Searing Vengeance',
      description: 'Searing Vengeance used on Ally — healed for 25 HP. 1 creatures take 12 Radiant damage and are Blinded until end of the current turn.',
    });
    // per-target condition log (sibling censuses pin writes and roll logs, not this)
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'condition',
      characterName: 'Goblin',
      condition: 'blinded',
      source: 'Searing Vengeance',
      description: 'Goblin is Blinded until end of the current turn.',
    });
  });

  // fixpass#630 (census :1163 regression): the engine's own condition writes
  // (removeCombatConditionsOnDamage strips frightened/charmed on damage —
  // applyDamage.js:762) used to race the handler's read-modify-write of
  // activeConditions: the handler read conditions BEFORE the engine's strip
  // landed and its write RESURRECTED the stripped condition (the #1207
  // last-writer-wins class). The async mock below strips frightened AFTER a
  // microtask boundary (the engine's real timing): under the un-awaited shape
  // the handler read ['frightened'] and wrote ['frightened','blinded'] (the pin
  // below fails); awaited, the handler sees the post-strip [] and writes ['blinded'].
  it('does not resurrect a condition the engine stripped during the damage application', async () => {
    let stripped = false;
    useRuntimeState.getRuntimeValue.mockImplementation((_subject, key) => {
      if (key === 'searingVengeanceUses') return 1;
      if (key === 'activeConditions') return stripped ? [] : ['frightened'];
      return null;
    });
    damageUtils.getCombatContext.mockResolvedValue({
      creatures: [{ name: 'Goblin', type: 'npc', currentHp: 10, maxHp: 20 }],
    });
    diceRoller.rollExpression.mockReturnValue({ total: 12, rolls: [6, 6] });
    applyDamage.applyDamageToTarget.mockImplementation(async () => {
      await Promise.resolve(); // engine-side async boundary before its condition write
      stripped = true;
      return { finalDamage: 12 };
    });

    await confirmSearingVengeance({
      automation: { damageExpression: '2d8 + CHA modifier', damageType: 'Radiant', usesMax: 1 },
      playerStats: makePlayerStats(),
      campaignName,
      mapName: null,
      characters: [],
      payload: {
        name: 'Searing Vengeance',
        targetName: 'Ally',
        healAmount: 25,
        selectedTargets: ['Goblin'],
      },
    });

    expect(applyDamage.applyDamageToTarget).toHaveBeenCalled();
    expect(useRuntimeState.setRuntimeValue).toHaveBeenCalledWith('Goblin', 'activeConditions', ['blinded'], campaignName);
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalledWith('Goblin', 'activeConditions', ['frightened', 'blinded'], campaignName);
  });

  it('declining (skip) returns the full-shape popup, logs the refusal, and touches nothing', async () => {
    const automation = {
      damageExpression: '2d8 + CHA modifier',
      damageType: 'Radiant',
      usesMax: 1,
    };

    const result = await skipSearingVengeance(
      automation,
      makePlayerStats(),
      campaignName,
      { name: 'Searing Vengeance', targetName: 'Ally', healAmount: 25 }
    );

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Searing Vengeance',
        description: 'TestWarlock declined Searing Vengeance — no use expended.',
        automation,
      },
    });
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: 'TestWarlock',
      abilityName: 'Searing Vengeance',
      description: 'TestWarlock declined Searing Vengeance — reaction not taken, no use expended.',
    });
    // declined reaction: no combat read, no roll, no heal, no damage, no use, no expiration
    expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
    expect(damageUtils.getCombatContext).not.toHaveBeenCalled();
    expect(diceRoller.rollExpression).not.toHaveBeenCalled();
    expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
    expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
    expect(expirations.addExpiration).not.toHaveBeenCalled();
  });
});
