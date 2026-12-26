// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// sacredWeaponHandler.js internal contract (handle / applyDamageTypeChoice /
// cancelSacredWeapon). Side-effect seams (runtime store, expirations, log
// service) are mocked, so the suite is stable as the app moves. Seam split:
// row→dispatcher delegation, the picker-modal open + pre-spend, zero-charge
// refusal and picker-cancel refund are pinned STRONGER through the real
// executeHandler + verbatim disk row in ../../sacredWeaponRowActivation.test.js
// — deliberately NOT duplicated here (that file also owns the buff duration
// stamp and the ability_use row shape). CLA-301 prose assertions pin the
// specified activation-log content by design (disk row
// public/data/2024/classes.json: "minimum +1", 20-foot bright light).
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
  KEY: 'pendingExpirations',
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle, applyDamageTypeChoice, cancelSacredWeapon } from './sacredWeaponHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'test-campaign';

// automation overrides MERGE into the disk-shaped defaults (a bare `...overrides`
// spread would clobber the whole automation object — the old fixture's latent bug).
function makeAction(overrides = {}) {
  const { automation: automationOverrides, ...rest } = overrides;
  return {
    name: 'Sacred Weapon',
    automation: {
      type: 'temp_buff',
      effect: 'sacred_weapon',
      duration: '10_minutes',
      resourceCost: 'channel_divinity',
      options: [
        { name: 'Normal Damage Type', damageType: 'normal' },
        { name: 'Radiant Damage', damageType: 'Radiant' },
      ],
      casting_time: '1_action',
      ...automationOverrides,
    },
    ...rest,
  };
}

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHero',
    level: 5,
    class: {
      // find()-compatible: a level-matched entry (the handler resolves via
      // find(cl => cl.level === level), which throws on sparse undefined holes).
      class_levels: [{ level: 5, channel_divinity: 2 }],
    },
    abilities: [
      { name: 'Charisma', bonus: 3 },
    ],
    ...overrides,
  };
}

function mockRuntime(map = {}) {
  getRuntimeValue.mockImplementation((name, key) => (key in map ? map[key] : null));
}

describe('sacredWeaponHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handle', () => {
    it('toggle-off: removes only the Sacred Weapon buff, cancels its queued expiry, and logs the end', async () => {
      mockRuntime({
        activeBuffs: [
          { name: 'Other Buff', effect: 'other' },
          { name: 'Sacred Weapon', effect: 'sacred_weapon' },
        ],
        pendingExpirations: [
          { target: 'TestHero', effects: [{ type: 'remove_active_buff', buffName: 'Sacred Weapon' }], appliedRound: 1, expiryRounds: 100 },
          { target: 'TestHero', effects: [{ type: 'remove_active_buff', buffName: 'Other Buff' }], appliedRound: 2, expiryRounds: 10 },
        ],
      });

      const result = await handle(makeAction(), makePlayerStats(), campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('Sacred Weapon ended');
      expect(result.payload.automationType).toBe('temp_buff');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestHero',
        'activeBuffs',
        [{ name: 'Other Buff', effect: 'other' }],
        campaignName,
      );
      // Queued remove_active_buff expiry must not survive to kill a future re-activation
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestHero',
        'pendingExpirations',
        [expect.objectContaining({ effects: [{ type: 'remove_active_buff', buffName: 'Other Buff' }] })],
        campaignName,
      );
      expect(addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({ type: 'ability_use', description: expect.stringContaining('ended Sacred Weapon') }),
      );
    });

    it('respects an AUTHORED channel_divinity: 0 (?? not ||) — refuses with zero writes and never falls through to class_specific (disk-shaped 2024 Cleric L1)', async () => {
      // The `||` falsy quirk is FIXED: the authored 0 is no longer treated as
      // absent, so the class_specific 3 does NOT win — the ?? chain respects the
      // authored 0 → max 0 → refusal, zero spend. Fixture is find()-compatible.
      mockRuntime({ activeBuffs: [], channelDivinityCharges: null });

      const playerStats = makePlayerStats({
        level: 3,
        class: {
          class_levels: [
            { level: 3, channel_divinity: 0, class_specific: { channel_divinity_charges: 3 } },
          ],
        },
      });

      const result = await handle(makeAction({ automation: { options: [] } }), playerStats, campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
      // Zero-spend census: authored 0 max → refusal halts before any write.
      expect(setRuntimeValue).not.toHaveBeenCalled();
      // W13=A (owner ruling 2026-11-30): table-visible refusal row.
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        automationType: 'sacred_weapon_refused',
        reason: 'no_channel_divinity_charges',
      }));
    });

    // B5-13 no-fallback guard (fixpass#1259): a class row authoring NEITHER
    // channel_divinity NOR class_specific charges is a corrupt row, not a grant —
    // loud console.error + max 0 → the exhaustion gate refuses, zero writes.
    // Per-handler family pin (peerlessAthleteHandler / conditionHandler /
    // spellCastHandler / healingPoolHandler each pin their own copy).
    it('a class row authors no channel_divinity at all: loud refusal guard, never a fabricated default', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockRuntime({ activeBuffs: [], channelDivinityCharges: null });

        const playerStats = makePlayerStats({ level: 3, class: { class_levels: [{ level: 3 }] } });

        const result = await handle(makeAction({ automation: { options: [] } }), playerStats, campaignName);

        expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
        expect(consoleError).toHaveBeenCalledWith(
          '[sacredWeaponHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:',
          'TestHero',
          3,
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
      } finally {
        consoleError.mockRestore();
      }
    });

    it('activates immediately with NO damage type when the row has no options: charge spent, buff stamped damageTypeChoice null', async () => {
      mockRuntime({ activeBuffs: [], channelDivinityCharges: 3 });

      const result = await handle(makeAction({ automation: { options: [] } }), makePlayerStats(), campaignName);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toContain('Sacred Weapon activated');
      expect(result.payload.description).not.toContain('Damage type set to');
      expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'channelDivinityCharges', 2, campaignName);
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestHero',
        'activeBuffs',
        [expect.objectContaining({ name: 'Sacred Weapon', effect: 'sacred_weapon', damageTypeChoice: null, duration: '10_minutes' })],
        campaignName,
      );
    });

    // NaN-GATE family PART 2(1) (fixpass⚠#360): getRemainingCharges coerces a
    // non-numeric channelDivinityCharges bucket to NaN through Number(), and
    // `NaN <= 0` is FALSE — pre-fix a corrupt bucket sailed the gate and the
    // spend wrote NaN−1. The guard refuses with the leg's own popup: loud
    // console.error, ZERO writes, NO W13=A refusal row (a corrupt store is NOT
    // a uses-exhausted row). Finiteness, not typeof.
    it.each([
      ['a non-numeric string', 'abc'],
      ['a literal NaN', NaN],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when stored channelDivinityCharges is %s — NaN would sail past `<= 0` into the spend', async (_label, charges) => {
      mockRuntime({ activeBuffs: [], channelDivinityCharges: charges });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction({ automation: { options: [] } });

        const result = await handle(action, makePlayerStats(), campaignName);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Sacred Weapon',
            automationType: 'temp_buff',
            description: 'No Channel Divinity charges remaining.',
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[sacredWeaponHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
          'TestHero',
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // A corrupt store is NOT a uses-exhausted row: no W13=A refusal row.
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('finite coercion faces are untouched: a numeric-string charge bucket still spends exactly 1', async () => {
      // The guard checks FINITENESS, not typeof — '3' coerces finite and spends.
      mockRuntime({ activeBuffs: [], channelDivinityCharges: '3' });

      const result = await handle(makeAction({ automation: { options: [] } }), makePlayerStats(), campaignName);

      expect(result.payload.description).toContain('Sacred Weapon activated');
      expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'channelDivinityCharges', 2, campaignName);
    });
  });

  describe('applyDamageTypeChoice', () => {
    it('replaces an existing Sacred Weapon buff without duplicating it, preserving other buffs', async () => {
      mockRuntime({
        activeBuffs: [
          { name: 'Other Buff', effect: 'other' },
          { name: 'Sacred Weapon', effect: 'sacred_weapon', damageTypeChoice: 'normal' },
        ],
      });

      await applyDamageTypeChoice(makeAction(), makePlayerStats(), campaignName, 'Radiant Damage');

      expect(setRuntimeValue).toHaveBeenCalledWith(
        'TestHero',
        'activeBuffs',
        [
          expect.objectContaining({ name: 'Other Buff', effect: 'other' }),
          expect.objectContaining({ name: 'Sacred Weapon', damageTypeChoice: 'Radiant' }),
        ],
        campaignName,
      );
    });

    // G5 (owner ruling W4=A-fallback-kill 2026-11-30): the `|| '10_minutes'`
    // fallback is DELETED — the disk byte (2024/classes.json, always authored
    // '10_minutes') is the single authority. An absent byte goes LOUD (G4 idiom)
    // and stamps honestly (undefined); nothing silently inherits a code-side
    // duration.
    it('absent disk duration byte: LOUD console.error, buff stamped with NO duration (no fallback)', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockRuntime({ activeBuffs: [], channelDivinityCharges: 2 });

        await applyDamageTypeChoice(
          makeAction({ automation: { duration: undefined } }),
          makePlayerStats(),
          campaignName,
          'Radiant Damage'
        );

        expect(consoleError).toHaveBeenCalledWith(
          expect.stringContaining('Missing disk automation.duration byte on Sacred Weapon')
        );
        const buffWrite = setRuntimeValue.mock.calls.find(call => call[1] === 'activeBuffs');
        expect(buffWrite).toBeDefined();
        expect(buffWrite[2][0].duration).toBeUndefined();
        // The 100-round clock is the sweep-contract lane, unaffected by the stamp.
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ rounds: 100, until: 'combat' }));
      } finally {
        consoleError.mockRestore();
      }
    });

    // CLA-301 activation-log prose: the computed Charisma modifier with the disk
    // row's "minimum +1" floor and the chosen damage-type text. The buff shape,
    // the duration stamp and the ability_use row shape are pinned in
    // sacredWeaponRowActivation.test.js (picker-confirm leg) — not re-pinned here.
    it.each([
      ['Charisma +3 with Radiant chosen', 3, 'Radiant Damage', '+3 to attack rolls', 'hits deal Radiant damage'],
      ['Charisma −1 floors to the rule minimum +1 with the normal-damage text', -1, 'Normal Damage Type', '+1 to attack rolls', "hits deal the weapon's normal damage type"],
    ])('activation log carries the CHA-modifier floor(+1) and the chosen damage-type text: %s', async (_label, chaBonus, choiceName, attackText, damageText) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        mockRuntime({ activeBuffs: [], channelDivinityCharges: 2 });

        const playerStats = makePlayerStats({ abilities: [{ name: 'Charisma', bonus: chaBonus }] });
        await applyDamageTypeChoice(makeAction(), playerStats, campaignName, choiceName);

        // Healthy disk row: the missing-duration guard stays silent.
        expect(consoleError).not.toHaveBeenCalled();
        const desc = addEntry.mock.calls.at(-1)[1].description;
        expect(desc).toContain(attackText);
        expect(desc).toContain(damageText);
      } finally {
        consoleError.mockRestore();
      }
    });
  });

  describe('cancelSacredWeapon', () => {
    it('writes nothing when the charges store is untouched (nothing was spent)', async () => {
      mockRuntime({});

      await cancelSacredWeapon(makeAction(), makePlayerStats(), campaignName);

      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    // NaN-GATE family PART 2(1) (fixpass⚠#360): a corrupt bucket coerces to
    // NaN through Number(), and Math.min(max, NaN + 1) RETURNS NaN (Math.min
    // with a NaN argument is NaN) into the refund write. The guard refuses
    // the refund loudly, ZERO writes. Finiteness, not typeof.
    it.each([
      ['a non-numeric string', 'abc'],
      ['a literal NaN', NaN],
      ['an infinite number', Infinity],
    ])('refuses the refund loudly with zero writes when stored channelDivinityCharges is %s', async (_label, charges) => {
      mockRuntime({ channelDivinityCharges: charges });
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        await cancelSacredWeapon(makeAction(), makePlayerStats(), campaignName);

        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[sacredWeaponHandler] Refusing charge refund — stored channelDivinityCharges is not a finite number:',
          'TestHero',
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // The guard checks FINITENESS, not typeof — '1' coerces finite and refunds;
    // an at-max bucket pins the Math.min cap (uncapped it would write max+1).
    it.each([
      ['a numeric-string bucket coerces and refunds +1', '1', 2],
      ['an at-max bucket stays at max — the refund is capped', 2, 2],
    ])('finite coercion faces are untouched: %s', async (_label, stored, expected) => {
      mockRuntime({ channelDivinityCharges: stored });

      await cancelSacredWeapon(makeAction(), makePlayerStats(), campaignName);

      expect(setRuntimeValue).toHaveBeenCalledWith('TestHero', 'channelDivinityCharges', expected, campaignName);
    });
  });
});