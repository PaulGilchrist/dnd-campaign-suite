// @maintained-by-ai 2026-10-17
// Spells lane: Feign Death — touch, auto-success (no save). Modal target
// selection + buff/condition latch that persists until an event seam
// (initiative roll / short / long rest clears the expiration — never a clock).
// Resistance table is "all except psychic"; poisoned is actively stripped.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [
      { name: 'TestCaster' },
      { name: 'AllyB' },
      { name: 'EnemyC' },
    ],
  })),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(() => Promise.resolve({ attackerPos: { x: 0, y: 0 } })),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle, applyFeignDeath } from './feignDeathHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';

// ── Helpers ────────────────────────────────────────────────────

const campaignName = 'TestCampaign';

const APPEARS_DEAD = 'Target appears dead: Blinded, Incapacitated, Speed 0, Resistant to all damage except Psychic, Immune to Poisoned.';
const EXPIRES_ON = ' Expires on initiative roll, short rest, or long rest.';

// Rules table: resistant to everything except psychic.
const RESIST_ALL_BUT_PSYCHIC = [
  'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning',
  'necrotic', 'piercing', 'poison', 'radiant', 'slashing', 'thunder',
];

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestCaster',
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Feign Death',
    // Class A #1078: the honest disk row — the 2024 spells.json Feign Death
    // row authors duration '1 hour' (the 5e file carries no Feign Death row);
    // the retired `|| '1 hour'` tail fabricated it for rows without one, and
    // the corrupt face now refuses (see the refusal pins).
    // Class A #1110 fixture migration: the disk row also authors range 'Touch'
    // — the retired `|| 'Touch'` range tail is gone; a row without a range is
    // corrupt and the handle() guard refuses it (see the refusal pins).
    spell: { range: 'Touch', duration: '1 hour' },
    automation: {
      type: 'feign_death',
      ...automation,
    },
  };
}

// Keyed runtime stub mirroring the real store: writes are visible to the
// handler's later reads (condition-append then poisoned-strip reads the
// post-write state). Replaces brittle positional mockReturnValueOnce chains.
// seed: { '<targetName>': { activeBuffs: [...], activeConditions: [...] } }
function mockRuntimeStore(seed = {}) {
  const store = JSON.parse(JSON.stringify(seed));
  getRuntimeValue.mockImplementation((name, key) => store[name]?.[key] ?? null);
  setRuntimeValue.mockImplementation((name, key, value) => {
    store[name] = { ...store[name], [key]: value };
    return Promise.resolve();
  });
  return store;
}

function getConditionsCalls(targetName) {
  return setRuntimeValue.mock.calls.filter(
    call => call[0] === targetName && call[1] === 'activeConditions'
  );
}

// ── Tests ──────────────────────────────────────────────────────

describe('feignDeathHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps explicit return values/impls — fully reset the
    // stateful runtime mocks so per-test stubs never leak forward.
    getRuntimeValue.mockReset().mockReturnValue(null);
    setRuntimeValue.mockReset();
  });

  describe('handle (target selection modal)', () => {
    it('returns feignDeathTargetSelection modal with the disk row (Touch/8ft, 1 hour)', async () => {
      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('feignDeathTargetSelection');
      expect(result.payload).toEqual({
        name: 'Feign Death',
        creatureTargets: ['TestCaster', 'AllyB', 'EnemyC'],
        range: 'Touch',
        rangeFt: 8, // rangeToFeet('Touch') = MELEE_RANGE_FT
        duration: '1 hour',
        attackerPos: null,
      });
    });

    // Class A #1078 → S98/#1163 (the #1062 duration sibling): the retired
    // `|| '1 hour'` tail is DELETED — a missing/blank duration refuses LOUD
    // with the honest popup, NO spend claim (POST-spend site: the W13=A
    // "Nothing spent." row would be a FALSE claim, #1119/#1157/#1163 doctrine);
    // the modal never carries a fabricated duration. Strongest form: addEntry
    // NOT called.
    it.each([
      { label: 'spell object is absent', action: { name: 'Feign Death', automation: { type: 'feign_death' } } },
      { label: 'spell object is empty', action: { name: 'Feign Death', spell: {}, automation: { type: 'feign_death' } } },
      { label: 'duration is blank', action: { name: 'Feign Death', spell: { duration: '  ' }, automation: { type: 'feign_death' } } },
    ])('refuses with zero writes when the $label', async ({ action }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(action, makePlayerStats(), campaignName, null, []);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Feign Death',
          description: "Feign Death refused: the spell row's duration could not be resolved — zero writes.",
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[feignDeathHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        action.spell,
      );
      // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
      // guard writes NOTHING (cast log AND refusal log both absent).
      expect(addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    // Class A #1110 (S35 — the #1092 range-guard fleet twin): the retired
    // `spell.range || 'Touch'` tail is DELETED — a row with duration but no
    // range refuses LOUD with the refusal popup + refusal row (the 2024 disk
    // row authors 'Touch', so this face only ever fired on corrupt rows).
    // Healthy control: the disk-row modal test above pins the authored range
    // riding verbatim.
    it('refuses with zero writes when the spell row carries no range', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = { name: 'Feign Death', spell: { duration: '1 hour' }, automation: { type: 'feign_death' } };
      const result = await handle(action, makePlayerStats(), campaignName, null, []);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Feign Death',
          description: "Feign Death refused: the spell row's range could not be resolved. Nothing spent.",
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[feignDeathHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
        action.spell,
      );
      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        automationType: 'feign_death_refused',
        reason: 'range_missing',
      }));
      errSpy.mockRestore();
    });

    it('spell overrides default range and duration', async () => {
      const action = {
        name: 'Feign Death',
        automation: { type: 'feign_death' },
        spell: { range: '60 feet', duration: '8 hours' },
      };

      const result = await handle(action, makePlayerStats(), campaignName, null, []);

      expect(result.payload.range).toBe('60 feet');
      expect(result.payload.rangeFt).toBe(60);
      expect(result.payload.duration).toBe('8 hours');
    });

    it('no combat summary: empty creatureTargets', async () => {
      vi.mocked(getCombatSummary).mockReturnValueOnce(null);

      const result = await handle(makeAction(), makePlayerStats(), campaignName, null, []);

      expect(result.payload.creatureTargets).toEqual([]);
    });
  });

  describe('applyFeignDeath (activation)', () => {
    it('no valid targets (empty array or non-array): null, zero side effects', async () => {
      const ps = makePlayerStats();
      const action = makeAction();

      expect(await applyFeignDeath(action, ps, campaignName, null, [])).toBeNull();
      expect(await applyFeignDeath(action, ps, campaignName, null, 'AllyB')).toBeNull();

      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });

    it('applies Feign Death buff: all-but-psychic resistances, poison immunity', async () => {
      mockRuntimeStore();

      const result = await applyFeignDeath(makeAction(), makePlayerStats(), campaignName, null, ['AllyB']);

      expect(result.type).toBe('popup');
      expect(result.payload.type).toBe('automation_info');
      expect(setRuntimeValue).toHaveBeenCalledWith('AllyB', 'activeBuffs', [{
        name: 'Feign Death',
        effect: 'feign_death',
        duration: '1 hour',
        resistanceTypes: RESIST_ALL_BUT_PSYCHIC,
        conditionImmunity: ['poisoned'],
        sourceCharacter: 'TestCaster',
      }], campaignName);
    });

    it('applies exact condition table blinded, incapacitated, speed_zero', async () => {
      mockRuntimeStore();

      await applyFeignDeath(makeAction(), makePlayerStats(), campaignName, null, ['AllyB']);

      expect(getConditionsCalls('AllyB')).toEqual([
        ['AllyB', 'activeConditions', ['blinded', 'incapacitated', 'speed_zero'], campaignName],
      ]);
    });

    it('registers expiration on event seam (expireOnCreatureName), never a clock', async () => {
      mockRuntimeStore();

      await applyFeignDeath(makeAction(), makePlayerStats(), campaignName, null, ['AllyB']);

      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: 'TestCaster',
        targetName: 'AllyB',
        effects: [{ type: 'remove_feign_death_buff', buffName: 'Feign Death' }],
        campaignName,
        rounds: undefined,
        expireOnCreatureName: 'AllyB',
      });
    });

    it('logs ability_use with full description and popup for other target', async () => {
      mockRuntimeStore();

      const result = await applyFeignDeath(makeAction(), makePlayerStats(), campaignName, null, ['AllyB']);

      expect(result.payload.description).toBe(
        `TestCaster cast Feign Death on AllyB. ${APPEARS_DEAD}`
      );
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(campaignName, {
        type: 'ability_use',
        characterName: 'TestCaster',
        abilityName: 'Feign Death',
        description: `TestCaster cast Feign Death on AllyB. ${APPEARS_DEAD}${EXPIRES_ON}`,
      });
    });

    it('logs "themself" when caster targets self', async () => {
      mockRuntimeStore();

      await applyFeignDeath(makeAction(), makePlayerStats(), campaignName, null, ['TestCaster']);

      expect(addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        description: `TestCaster cast Feign Death on themself. ${APPEARS_DEAD}${EXPIRES_ON}`,
      }));
    });

    it('custom spell duration lands on the buff', async () => {
      mockRuntimeStore();
      const action = {
        name: 'Feign Death',
        automation: { type: 'feign_death' },
        spell: { duration: '8 hours' },
      };

      await applyFeignDeath(action, makePlayerStats(), campaignName, null, ['AllyB']);

      const buffsCall = setRuntimeValue.mock.calls.find(
        call => call[0] === 'AllyB' && call[1] === 'activeBuffs'
      );
      expect(buffsCall[2][0].duration).toBe('8 hours');
    });

    // Class A #1078 → S98/#1163 (the #1062 idiom — the apply face refuses LOUD
    // with ZERO writes when the spell row carries no duration; the retired
    // `|| '1 hour'` tail launders the fabrication into the buff row).
    it('refuses with zero writes when the spell row carries no duration', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await applyFeignDeath(
        { name: 'Feign Death', automation: { type: 'feign_death' } },
        makePlayerStats(), campaignName, null, ['AllyB'],
      );

      expect(result.payload.description).toBe("Feign Death refused: the spell row's duration could not be resolved — zero writes.");
      expect(errSpy).toHaveBeenCalledWith(
        '[feignDeathHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        undefined,
      );
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(addExpiration).not.toHaveBeenCalled();
      // Post-spend site (the confirm lane pays BEFORE applyFn): the false
      // "Nothing spent." W13=A row is GONE — ZERO log rows (cast log AND
      // refusal log both absent).
      expect(addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('already-active buff is not re-added, but latch still enforced', async () => {
      mockRuntimeStore({
        AllyB: { activeBuffs: [{ name: 'Feign Death', effect: 'feign_death' }] },
      });

      await applyFeignDeath(makeAction(), makePlayerStats(), campaignName, null, ['AllyB']);

      expect(setRuntimeValue).not.toHaveBeenCalledWith('AllyB', 'activeBuffs', expect.anything(), campaignName);
      // conditions and expiration still applied even when buff was a dupe
      expect(getConditionsCalls('AllyB')).toEqual([
        ['AllyB', 'activeConditions', ['blinded', 'incapacitated', 'speed_zero'], campaignName],
      ]);
      expect(addExpiration).toHaveBeenCalledTimes(1);
    });

    it('does not duplicate conditions already present', async () => {
      mockRuntimeStore({
        AllyB: { activeConditions: ['blinded', 'incapacitated'] },
      });

      await applyFeignDeath(makeAction(), makePlayerStats(), campaignName, null, ['AllyB']);

      expect(getConditionsCalls('AllyB')).toEqual([
        ['AllyB', 'activeConditions', ['blinded', 'incapacitated', 'speed_zero'], campaignName],
      ]);
    });

    it('strips poisoned post-apply (two-write sequence)', async () => {
      mockRuntimeStore({
        AllyB: { activeConditions: ['poisoned', 'blinded'] },
      });

      await applyFeignDeath(makeAction(), makePlayerStats(), campaignName, null, ['AllyB']);

      // Write 1: append latch conditions; write 2: filtered re-read strips poisoned.
      expect(getConditionsCalls('AllyB')).toEqual([
        ['AllyB', 'activeConditions', ['poisoned', 'blinded', 'incapacitated', 'speed_zero'], campaignName],
        ['AllyB', 'activeConditions', ['blinded', 'incapacitated', 'speed_zero'], campaignName],
      ]);
    });

    it('multiple targets: per-target buff/expiration/log, plural popup', async () => {
      mockRuntimeStore();

      const result = await applyFeignDeath(makeAction(), makePlayerStats(), campaignName, null, ['AllyB', 'EnemyC']);

      expect(result.payload.description).toBe(
        'TestCaster cast Feign Death on AllyB, EnemyC. Targets appear dead: Blinded, Incapacitated, Speed 0, Resistant to all damage except Psychic, Immune to Poisoned.'
      );
      for (const target of ['AllyB', 'EnemyC']) {
        const buffsCall = setRuntimeValue.mock.calls.find(
          call => call[0] === target && call[1] === 'activeBuffs'
        );
        expect(buffsCall[2]).toHaveLength(1);
        expect(buffsCall[2][0]).toEqual(expect.objectContaining({ effect: 'feign_death', sourceCharacter: 'TestCaster' }));
        expect(addExpiration).toHaveBeenCalledWith(expect.objectContaining({ targetName: target, expireOnCreatureName: target }));
      }
      expect(addEntry).toHaveBeenCalledTimes(2);
    });
  });
});
