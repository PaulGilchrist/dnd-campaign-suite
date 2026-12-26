// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Generic temp_buff tracked-uses lane of buffHandler.handle: the
// gateTrackedBuffUses / gateBuffUses / consumeBuffUse / resolveBuffUsesMax
// contract (Psychic Veil once-per-long-rest gate, psionic-energy-die escape
// hatch incl. both getPsionicEnergy sources, exhausted-refusal log row,
// OFF-leg no-refund/no-log, no-uses gate skip, all five resolveBuffUsesMax
// branches, stored-uses decrement). This lane never reaches buffDurationToExpiry (that
// duration-clock helper is flight-lane only) — no clock pin here.
// Adrenaline Rush's parallel uses lane (resolveAdrenalineUsesMax via the
// bonus_action_dash delegate — a DIFFERENT resolver without the
// numeric-string branch) and the no-uses long_rest popup are pinned in
// buffHandler.basic-effects.test.js; invisible / see_invisibility / haste
// side-effect copy lives in buffHandler.advanced-effects.test.js; the
// flight-lane refusal copy lives in buffHandler.draconic-flight.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../common/buffToggle.js', () => ({
  toggleBuff: vi.fn(),
  isBuffActive: vi.fn(),
}));

vi.mock('../class-warlock/tempTeleportHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('../class-cleric-paladin/vowOfEnmityHandler.js', () => ({
  handle: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  loadCombatSummary: vi.fn(),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
  evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/shared/abilityLookup.js', () => ({
  getAbilityModifier: vi.fn(),
}));

vi.mock('../class-druid/wildShapeCreatureBuilder.js', () => ({
  cleanupWildShape: vi.fn(),
}));

vi.mock('./tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

import { handle } from './buffHandler.js';
import * as buffToggle from '../../common/buffToggle.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';

const campaignName = 'test-campaign';

function makeSoulknife(overrides = {}) {
  return {
    name: 'AasimarTest',
    level: 14,
    proficiency: 5,
    ...overrides,
  };
}

function makePsychicVeil() {
  return {
    name: 'Psychic Veil',
    automation: {
      type: 'temp_buff',
      effect: 'invisible',
      duration: '1_hour',
      action: 'action',
      uses: '1',
      recharge: 'long_rest',
      resourceCost: 'psionic_energy',
      casting_time: '1 action',
    },
  };
}

// getRuntimeValue stub for a stored-uses scenario: given uses count is the
// runtime-stored psychicVeilUses value; everything else reads empty.
function stubUses(uses) {
  runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
    if (key === 'psychicVeilUses') return uses;
    if (key === 'activeBuffs') return [];
    if (key === 'activeConditions') return [];
    return undefined;
  });
}

describe('buffHandler.handle - Psychic Veil once-per-long-rest gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buffToggle.toggleBuff.mockReturnValue({ wasActive: false });
    stubUses(undefined);
  });

  it('consumes the tracked use on activation, stores psychicVeilUses 0, and logs the activation', async () => {
    const ps = makeSoulknife();
    const action = makePsychicVeil();

    const result = await handle(action, ps, campaignName, null);

    // toggleBuff is THE activation seam: exact self-target arguments.
    expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
      ps.name,
      action.name,
      action.automation,
      campaignName,
      ps.name,
    );
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      ps.name,
      'psychicVeilUses',
      0,
      campaignName,
    );
    expect(result.payload.description).toBe(
      'Psychic Veil activated on yourself (1_hour) (0 uses remaining)',
    );
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        characterName: ps.name,
        abilityName: 'Psychic Veil',
        description: expect.stringContaining('activated Psychic Veil (0 uses remaining)'),
      }),
    );
  });

  // S316 — the veil never rides the Invisibility spell latch: the grant arms
  // NO `_activeInvisibility_` key (the 2024 PHB Soulknife 13 ender family is
  // damage dealt / forced save / dismiss / 1 hour — NOT the spell's attack /
  // cast / initiative ender seams, which the latch would arm). The grant still
  // lands whole: the Invisible condition is stamped. The latch stays for the
  // lane's other member whose book text IS attack/cast-ended (2014 Channel
  // Divinity: Cloak of Shadows — pinned in buffHandler.advanced-effects.test.js).
  it('grant arms no _activeInvisibility_ latch — the veil\'s own ender family governs', async () => {
    const ps = makeSoulknife();
    const action = makePsychicVeil();
    stubUses(1);

    await handle(action, ps, campaignName, null);

    expect(buffToggle.toggleBuff).toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      'campaign',
      expect.stringMatching(/^_activeInvisibility_/),
      expect.anything(),
      campaignName,
    );
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      ps.name,
      'activeConditions',
      ['invisible'],
      campaignName,
    );
  });

  // The tracked-uses refusal popup path in gateBuffUses logs a fleet refusal
  // row (logFeatureRefusal → <feature-slug>_refused, reason no_uses_remaining)
  // alongside the popup — every player-facing refusal leaves a log row.
  it('refuses re-activation at 0 uses with gate popup, refusal log row, and no buff write', async () => {
    const ps = makeSoulknife();
    const action = makePsychicVeil();
    runtimeState.getRuntimeValue.mockImplementation((name, key) => {
      if (key === 'psychicVeilUses') return 0;
      if (key === 'psionicEnergy') return 0;
      if (key === 'activeBuffs') return [];
      return undefined;
    });

    const result = await handle(action, ps, campaignName, null);

    expect(result.payload.description).toBe(
      'Psychic Veil has been used and cannot be used again until a Long Rest.',
    );
    expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
    // The refusal writes exactly ONE log row — the fleet refusal row, not an
    // activation and not a psionic restore (the escape hatch is exhausted too).
    expect(logService.addEntry).toHaveBeenCalledTimes(1);
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'automation',
        automationType: 'psychic_veil_refused',
        reason: 'no_uses_remaining',
        characterName: ps.name,
        abilityName: 'Psychic Veil',
        description: 'Psychic Veil refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
      }),
    );
  });

  // Escape hatch: at 0 uses, resourceCost 'psionic_energy' pays one die and
  // the buff activates anyway — the die count comes from the stored runtime
  // value, falling back to _trackedResources.psionicEnergy.max (getPsionicEnergy).
  // The exhausted psychicVeilUses is still rewritten as 0 (max(0, -1)): the
  // hatch is pay-per-activation, not a banked restore — pinned honestly.
  // The spend log names the die as the activation cost ("to use", the
  // healingHandler spend idiom): the gate returns the exhausted count and no
  // use is ever banked, so the old "restore a use" claim was false — flipped
  // with the fix, exact log bytes.
  it.each([
    ['stored runtime psionicEnergy 3', undefined, 3, 2],
    ['_trackedResources fallback max 10', 10, undefined, 9],
  ])('pays 1 Psionic Energy Die to activate at 0 uses (%s)', async (_label, trackedMax, stored, expectedAfter) => {
    const ps = makeSoulknife({
      _trackedResources: { psionicEnergy: { current: stored ?? 0, max: trackedMax ?? 0 } },
    });
    const action = makePsychicVeil();
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'psychicVeilUses') return 0;
      if (key === 'psionicEnergy') return stored;
      if (key === 'activeBuffs') return [];
      return undefined;
    });

    const result = await handle(action, ps, campaignName, null);

    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      ps.name,
      'psionicEnergy',
      expectedAfter,
      campaignName,
    );
    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      ps.name,
      'psychicVeilUses',
      0,
      campaignName,
    );
    expect(buffToggle.toggleBuff).toHaveBeenCalledWith(
      ps.name,
      action.name,
      action.automation,
      campaignName,
      ps.name,
    );
    expect(result.payload.description).toBe(
      'Psychic Veil activated on yourself (1_hour) (0 uses remaining)',
    );
    expect(logService.addEntry).toHaveBeenCalledWith(
      campaignName,
      expect.objectContaining({
        type: 'ability_use',
        characterName: ps.name,
        abilityName: 'Psychic Veil',
        description: `${ps.name} expended 1 Psionic Energy Die to use Psychic Veil. Psionic Energy: ${expectedAfter}.`,
      }),
    );
  });

  // NaN-GATE family PART 2(1) (fixpass⚠#360): a corrupt uses bucket coerces
  // through Number(), and pre-fix TWO DISTINCT fail faces existed — the NaN
  // face ('abc' / {} / literal NaN all coerce to NaN; `NaN > 0` is FALSE)
  // rode the psionic hatch (paying a die) into consumeBuffUse's
  // Math.max(0, NaN − 1) clamp, which RETURNS NaN and WROTE it to
  // psychicVeilUses; the Infinity face FAILED THE GATE OPEN (Infinity > 0 →
  // Infinity − 1 = Infinity written permanently). The validate-first guard
  // refuses before ANY spend on both faces: loud console.error, ZERO writes,
  // NO W13=A refusal row (a corrupt store is NOT a uses-exhausted row). Two
  // faces pin both pre-fix paths — the remaining corrupt faces coerce
  // identically to 'abc' through the same guard line (2026-12-25 trim).
  // Finiteness, not typeof.
  it.each([
    ['a non-numeric string (coerces NaN — rode the hatch into the clamp write)', 'abc'],
    ['an infinite number (Infinity > 0 rode the gate OPEN — fail-open face)', Infinity],
  ])('refuses loudly with zero writes when psychicVeilUses is %s and the psionic hatch could pay', async (_label, uses) => {
    const ps = makeSoulknife();
    const action = makePsychicVeil();
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'psychicVeilUses') return uses;
      if (key === 'psionicEnergy') return 3;
      if (key === 'activeBuffs') return [];
      return undefined;
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(action, ps, campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Psychic Veil',
          automationType: 'temp_buff',
          description: 'Psychic Veil has been used and cannot be used again until a Long Rest.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[buffHandler] Refusing tracked buff activation — stored uses bucket is not a finite number:',
        ps.name, 'psychicVeilUses',
      );
      // Zero writes: neither the die spend nor the clamped uses write fires.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
      // A corrupt store is NOT a uses-exhausted row: no W13=A refusal row.
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // No-fallback law (charter Class A — A10 psionic pool-fallback wave, the
  // hitResolution PART 2(5) two-operand gate template, fixpass⚠#371): a
  // corrupt STORED psionicEnergy bucket fed getPsionicEnergy, with TWO
  // DISTINCT pre-fix fail faces — the NaN face ('abc' / {} / literal NaN
  // coerce to NaN; `NaN > 0` fails the hatch's spend gate CLOSED) fell
  // through to a FALSE uses-exhausted refusal row, while +Infinity FAILED
  // OPEN (Infinity > 0 → the spend stamps Infinity − 1 = Infinity into the
  // store, permanently). The landed validate-first guard refuses ALL
  // non-finite present faces: loud console.error, ZERO writes, no
  // activation, and NO W13=A no_uses_remaining row (a corrupt store is NOT
  // a uses-exhausted face). Two faces pin both pre-fix paths — the
  // remaining corrupt faces coerce identically to 'abc' through the same
  // guard line (2026-12-25 trim). Finiteness, not typeof.
  it.each([
    ['a non-numeric string (coerces NaN — fell through to a false exhaustion row)', 'abc'],
    ['an infinite number (Infinity > 0 — the fail-OPEN face)', Infinity],
  ])('refuses loudly with zero writes when the stored psionicEnergy bucket is %s', async (_label, corrupt) => {
    const ps = makeSoulknife();
    const action = makePsychicVeil();
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'psychicVeilUses') return 0;
      if (key === 'psionicEnergy') return corrupt;
      if (key === 'activeBuffs') return [];
      return undefined;
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await handle(action, ps, campaignName, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Psychic Veil',
          automationType: 'temp_buff',
          description: 'Psychic Veil could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.',
          automation: action.automation,
        },
      });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[buffHandler] Refusing Psionic Energy spend — stored psionicEnergy is not a finite number:',
        ps.name, corrupt,
      );
      // Zero writes: neither the die spend nor the uses rewrite fires.
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(buffToggle.toggleBuff).not.toHaveBeenCalled();
      // A corrupt store is NOT a uses-exhausted row: no W13=A refusal row.
      expect(logService.addEntry).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('finite coercion faces are untouched: a numeric-string uses bucket still spends exactly 1', async () => {
    // The guard checks FINITENESS, not typeof — '1' coerces finite and passes
    // the `> 0` gate.
    const ps = makeSoulknife();
    const action = makePsychicVeil();
    stubUses('1');

    const result = await handle(action, ps, campaignName, null);

    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      ps.name,
      'psychicVeilUses',
      0,
      campaignName,
    );
    expect(result.payload.description).toBe(
      'Psychic Veil activated on yourself (1_hour) (0 uses remaining)',
    );
  });

  it('toggling OFF does not refund the consumed use and writes no log', async () => {
    const ps = makeSoulknife();
    const action = makePsychicVeil();
    buffToggle.toggleBuff.mockReturnValue({ wasActive: true });
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'psychicVeilUses') return 0;
      if (key === 'activeBuffs') return [{ name: 'Psychic Veil', effect: 'invisible' }];
      if (key === 'activeConditions') return ['invisible'];
      return undefined;
    });

    const result = await handle(action, ps, campaignName, null);

    expect(result.payload.description).toBe('Psychic Veil toggled OFF');
    // The invisibility side-effect legitimately writes condition state, so
    // the refund pin must target the uses key specifically.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalledWith(
      ps.name,
      'psychicVeilUses',
      expect.anything(),
      campaignName,
    );
    expect(logService.addEntry).not.toHaveBeenCalled();
  });

  it('leaves temp_buff features WITHOUT uses untouched (Invisibility regression guard)', async () => {
    const ps = makeSoulknife();
    const action = {
      name: 'Natural Revelation',
      automation: { type: 'temp_buff', effect: 'see_invisibility', duration: '1_hour' },
    };

    const result = await handle(action, ps, campaignName, null);

    expect(result.payload.description).toBe('Natural Revelation activated on yourself (1_hour)');
    // gateTrackedBuffUses skips entirely (uses/usesMax both null): no
    // *Uses write and no side-effect write for this effect — zero-write pin.
    expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
  });

  // All five resolveBuffUsesMax branches in the generic tracked-uses lane,
  // with no stored value. The Adrenaline Rush parallel
  // (resolveAdrenalineUsesMax via the bonus_action_dash delegate) is pinned
  // in buffHandler.basic-effects.test.js — this lane is generic temp_buff
  // and stays distinct from those pins.
  it.each([
    ['numeric string uses', { uses: '2' }, 1],
    ['numeric uses', { uses: 3 }, 2],
    ['proficiency_bonus uses', { uses: 'proficiency_bonus' }, 1],
    ['numeric usesMax with no uses', { usesMax: 2 }, 1],
    ['default 1 when uses unrecognizable and usesMax absent', { uses: 'half' }, 0],
  ])('resolves max uses from %s and consumes one', async (_label, automation, expectedWritten) => {
    const ps = makeSoulknife({ proficiency: 2 });
    const action = {
      name: 'Multi Buff',
      automation: { type: 'temp_buff', effect: 'some_effect', duration: '1_minute', ...automation },
    };

    const result = await handle(action, ps, campaignName, null);

    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      ps.name,
      'multiBuffUses',
      expectedWritten,
      campaignName,
    );
    expect(result.payload.description).toContain(`${expectedWritten} use${expectedWritten !== 1 ? 's' : ''} remaining`);
  });

  // The stored-uses leg of gateBuffUses (storedUses != null ? Number(storedUses)
  // : usesMax): a mid-rest activation decrements from the STORED count, not
  // from max — if the stored read broke, a 2-use feature would refill to max
  // on every activation instead of draining.
  it('decrements from the stored uses count on activation, not from max', async () => {
    const ps = makeSoulknife();
    const action = {
      name: 'Multi Buff',
      automation: { type: 'temp_buff', effect: 'some_effect', duration: '1_minute', uses: '2' },
    };
    runtimeState.getRuntimeValue.mockImplementation((_name, key) => {
      if (key === 'multiBuffUses') return 1;
      if (key === 'activeBuffs') return [];
      return undefined;
    });

    const result = await handle(action, ps, campaignName, null);

    expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
      ps.name,
      'multiBuffUses',
      0,
      campaignName,
    );
    expect(result.payload.description).toContain('0 uses remaining');
  });
});
