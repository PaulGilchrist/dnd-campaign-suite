// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// Canonical primary suite for conditionHandler.handle (set_condition / channel_divinity seam).
// Fully mocked and deterministic. Scope boundaries — do NOT duplicate here:
//   • buildSaveDc arithmetic is owned by savePrompt.test.js; this file asserts only the
//     handler's saveDc default-injection / pass-through seam into it;
//   • the sweep-class ladder itself is owned by expirationQueue.test.js; this file asserts
//     only the handler's duration parsing + `?? null` payload normalization;
//   • Abjure Foes data ground-truth lives in conditionHandler.abjureFoesCD.test.js;
//   • the CLA-239 Necrotic Shroud contract lives in conditionHandler-necroticShroud.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mocks BEFORE imports ───────────────────────────────────────

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue({}),
}));

vi.mock('../../../maps/mapsService.js', () => ({
  loadMapData: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(),
}));

vi.mock('../../../shared/abilityLookup.js', () => ({
  getAbilityModifier: vi.fn(),
}));

vi.mock('../../../ui/dataLoader.js', () => ({
  loadMonsters: vi.fn().mockResolvedValue([]),
}));

// ── Imports ────────────────────────────────────────────────────

import { handle } from './conditionHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import * as mapsService from '../../../maps/mapsService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';
import * as dataLoader from '../../../ui/dataLoader.js';

// ── Constants ──────────────────────────────────────────────────

const CAMPAIGN_NAME = 'TestCampaign';
const MAP_NAME = 'tavern-map';

// ── Helpers ────────────────────────────────────────────────────

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestHero',
    level: 5,
    proficiency: 3,
    abilities: [
      { name: 'Wisdom', bonus: 2 },
      { name: 'Strength', bonus: 4 },
    ],
    class: {
      // Disk-shaped (fixpass#1259): level-matched entries authoring charges —
      // the retired terminal-default-2 no longer fabricates a max for rows that
      // author none, so a fixture must author what disk data authors.
      class_levels: [
        { level: 1 },
        { level: 2 },
        { level: 3 },
        { level: 4 },
        { level: 5, channel_divinity: 2 },
      ],
    },
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Divine Smite',
    automation: {
      type: 'channel_divinity',
      // Healthy-lane default: every disk set_condition producer authors a
      // range (Class A #16 census), so the fixture must too — the retired
      // `|| 60` fallback used to paper over a range-less fixture.
      range: '30ft',
      ...automation,
    },
  };
}

// ── Tests ──────────────────────────────────────────────────────

describe('conditionHandler.handle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReset();
    getAbilityModifier.mockReset();
    getCombatContext.mockReset().mockResolvedValue({});
    rangeToFeet.mockReset();
    // FAITHFUL scalar-band parse (the #1141 precedent — attacksVsAlly.test.js:280):
    // a bare vi.fn() hands the resolver undefined and silently refuses every
    // healthy leg (Class A #16 removed the `|| 60` tail that used to mask it).
    // Mirrors the real rangeToFeet for the shapes the fixtures author
    // ('30ft' → 30, '0ft' → 0, garbage/non-string → null = the resolver's
    // corrupt face), so the 'range handling' block's corrupt faces ride these
    // faithful returns with no per-test mockReturnValue.
    rangeToFeet.mockImplementation((range) => {
      if (typeof range === 'number') return range;
      if (!range || typeof range !== 'string') return null;
      const match = range.toLowerCase().trim().replace(/_/g, ' ').match(/^(-?\d+(?:\.\d+)?)\s*(feet|foot|ft\.?)?$/);
      return match ? parseFloat(match[1]) : null;
    });
    mapsService.loadMapData.mockReset();
    addEntry.mockReset().mockResolvedValue({});
    dataLoader.loadMonsters.mockReset().mockResolvedValue([]);
  });

  describe('saveDc defaults and pass-through', () => {
    it('defaults a missing saveDc to an ability-based DC on WIS (non-CD feature)', async () => {
      const ps = makePlayerStats();
      getAbilityModifier.mockReturnValue(2);

      const result = await handle(makeAction({}), ps, CAMPAIGN_NAME, null);

      expect(result.payload.saveDc).toBe(13); // 8 + WIS 2 + prof 3
      expect(getAbilityModifier).toHaveBeenCalledWith(ps.abilities, 'WIS');
    });

    it('CLA-238: Channel Divinity cost shapes (cost string or resourceCost) default the DC ability to CHA', async () => {
      const ps = makePlayerStats({ proficiency: 6 });
      getAbilityModifier.mockImplementation((abilities, ability) => (ability === 'CHA' ? 5 : -1));

      for (const automation of [
        { saveType: 'STR', cost: '1 Channel Divinity' },
        { saveType: 'STR', resourceCost: 'channel_divinity' },
      ]) {
        const result = await handle(makeAction(automation), ps, CAMPAIGN_NAME, null);

        expect(result.payload.saveDc).toBe(19); // 8 + CHA 5 + prof 6
      }
      expect(getAbilityModifier).toHaveBeenCalledWith(ps.abilities, 'CHA');
      expect(getAbilityModifier).not.toHaveBeenCalledWith(ps.abilities, 'WIS');
    });

    it('CLA-238: explicit saveAbility overrides the Channel Divinity CHA default', async () => {
      const ps = makePlayerStats({ proficiency: 6 });
      getAbilityModifier.mockImplementation((abilities, ability) => (ability === 'CHA' ? 5 : 2));

      const result = await handle(
        makeAction({ saveType: 'STR', cost: '1 Channel Divinity', saveAbility: 'CON' }),
        ps,
        CAMPAIGN_NAME,
        null,
      );

      expect(result.payload.saveDc).toBe(16); // 8 + CON 2 + prof 6
      expect(getAbilityModifier).toHaveBeenCalledWith(ps.abilities, 'CON');
    });

    // ?? not || contract face (buildSaveDc savePrompt.js pins "numeric saveDc
    // returns as-is, including 0 — never a truthiness demotion"): an authored
    // numeric saveDc rides through untouched — 0 is the sharp falsifier (a
    // truthiness demotion would recompute an ability DC instead; buildSaveDc
    // only calls getAbilityModifier on the 'ability' path). Latent only — no
    // authored saveDc row exists in public/data/** today.
    it.each([
      [16, 16],
      [0, 0],
    ])('passes an authored numeric saveDc of %i through untouched — never demoted to an ability DC', async (authored, expected) => {
      const ps = makePlayerStats(); // prof 3, modifier mocked to 4 — any recompute would yield 8 + 4 + 3 = 15
      getAbilityModifier.mockReturnValue(4);

      const result = await handle(makeAction({ saveDc: authored }), ps, CAMPAIGN_NAME, null);

      expect(result.payload.saveDc).toBe(expected);
      expect(getAbilityModifier).not.toHaveBeenCalledWith(ps.abilities, 'WIS');
    });
  });

  describe('Channel Divinity charge gate', () => {
    it('refuses with a popup at 0 stored charges and opens the modal above zero', async () => {
      const ps = makePlayerStats();
      const action = makeAction({});

      // One `currentCharges <= 0` branch: stored 0 is the boundary falsifier
      // (a `< 0` typo would open the modal). String-coercion and corrupt faces
      // are pinned by the '2' modal case and the corrupt-bucket family below.
      getRuntimeValue.mockReturnValue(0);

      const refused = await handle(action, ps, CAMPAIGN_NAME, null);

      expect(refused.type).toBe('popup');
      expect(refused.payload.type).toBe('automation_info');
      expect(refused.payload.description).toBe('No Channel Divinity charges remaining.');
      expect(refused.payload.name).toBe('Divine Smite');
      expect(refused.payload.automationType).toBe('channel_divinity');

      getRuntimeValue.mockReturnValue(3);

      const result = await handle(action, ps, CAMPAIGN_NAME, null);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('setCondition');
    });

    // ── Corrupt channelDivinityCharges bucket (validate-first, NaN-GATE family face) ───
    // fixpass#18 idiom (revivificationHandler run2#1831 precedent): the private
    // resolver coerces a non-numeric bucket to NaN through Number(), `NaN <= 0`
    // is FALSE — pre-fix the gate PASSED and the modal payload would carry NaN
    // into SetConditionModal's confirm spend. Validate-first: loud console.error,
    // the exhaustion popup, ZERO writes, no refusal-log row (a corrupt store is
    // NOT a W13=A exhaustion row). Finite faces untouched.
    // The two distinct Number() outcomes — NaN via string coercion and literal
    // Infinity — cover the one `!Number.isFinite` branch; {} and a literal NaN
    // coerce to the same NaN as 'abc' and add no face.
    it.each([
      ['a non-numeric string', 'abc'],
      ['an infinite number', Infinity],
    ])('refuses loudly with zero writes when channelDivinityCharges is %s', async (_label, corrupt) => {
      getRuntimeValue.mockReturnValue(corrupt);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction({});
        const result = await handle(action, makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Divine Smite',
            automationType: 'channel_divinity',
            description: 'No Channel Divinity charges remaining.',
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[conditionHandler] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:',
          'TestHero',
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // Gate ORDER: the refusal short-circuits before the combat-context read.
        expect(getCombatContext).not.toHaveBeenCalled();
        // A corrupt store is NOT a W13=A exhaustion row — no campaign-log row.
        expect(addEntry).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('finite coercion faces are untouched: a numeric-string bucket still opens the modal, silently', async () => {
      // The guard checks FINITENESS, not typeof — '2' coerces finite and must
      // ride the historical path exactly (no over-refusal).
      getRuntimeValue.mockReturnValue('2');
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeAction({}), makePlayerStats(), CAMPAIGN_NAME, null);

        expect(result.type).toBe('modal');
        expect(result.modalName).toBe('setCondition');
        expect(result.payload.channelDivinityCharges).toBe(2);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('falls back to class charge data when no stored count exists (level-matched find())', async () => {
      const cases = [
        ['class_levels[].channel_divinity', { class_levels: [{ level: 1 }, { level: 2 }, { level: 3 }, { level: 4, channel_divinity: 3 }] }, 3],
        ['class_specific.channel_divinity_charges', { class_levels: [{ level: 1 }, { level: 2 }, { level: 3 }, { level: 4, class_specific: { channel_divinity_charges: 5 } }] }, 5],
      ];

      for (const [label, klass, expected] of cases) {
        const ps = makePlayerStats({ level: 4, class: klass });
        getRuntimeValue.mockReturnValue(undefined);

        const result = await handle(makeAction({}), ps, CAMPAIGN_NAME, null);

        expect(result.payload.channelDivinityCharges, label).toBe(expected);
      }
    });

    // B5-13 falsifier (fixpass#1259): the retired `?? 2` default FABRICATED 2
    // charges on rows that author none — levels the book grants none (5e
    // Paladin L1-2) received a fake grant. Absent authorship must refuse
    // loudly: never a silent 2, never a modal.
    it('refuses loudly with zero writes when the class row authors no channel-divinity charges — never a fabricated 2', async () => {
      getRuntimeValue.mockReturnValue(undefined);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const ps = makePlayerStats({ level: 4, class: null });
        const result = await handle(makeAction({}), ps, CAMPAIGN_NAME, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[conditionHandler] Refusing Channel Divinity max — class row authors no channel_divinity charges:',
          'TestHero',
          4,
        );
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // W13=A: the honest absence rides the standard exhaustion refusal row.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
          reason: 'no_channel_divinity_charges',
        }));
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });
  });

  describe('configuration defaults', () => {
    it('defaults conditionName to frightened and saveType to WIS, honoring auto overrides', async () => {
      getRuntimeValue.mockReturnValue(2);

      const def = await handle(makeAction({}), makePlayerStats(), CAMPAIGN_NAME, null);
      expect(def.payload.conditionName).toBe('frightened');
      expect(def.payload.saveType).toBe('WIS');

      const custom = await handle(makeAction({ condition: 'paralyzed', saveType: 'CON' }), makePlayerStats(), CAMPAIGN_NAME, null);
      expect(custom.payload.conditionName).toBe('paralyzed');
      expect(custom.payload.saveType).toBe('CON');
    });
  });

  // Class A #16 (B5-13 no-fallback — the #1222 face (c) push-distance twin):
  // the retired `rangeToFeet(auto.range) || 60` tail is DELETED. No book row
  // states a universal default range (every condition feature authors its own —
  // Turn Undead 30 ft, Abjure Foes 60 ft, Nature's Wrath 15 ft), and all five
  // producers author a positive-finite range, so an absent/unparseable/zero
  // face is corrupt-only: loud console.error + the W13=A 'range_missing'
  // refusal row + popup, ZERO writes (the activation log and the modal never
  // run — the retired `|| 60` would have sailed both through on a fabricated
  // 60-ft gate). Corrupt faces ride the faithful beforeEach parse (#1141
  // precedent): 'somewhere' → null, '0ft' → 0; the no-range face refuses in
  // the resolver before rangeToFeet is even called. Healthy control: the
  // authored range rides into the payload.
  describe('range handling', () => {
    it.each([
      { title: 'no range declared', automation: { range: undefined } },
      { title: 'unparseable range', automation: { range: 'somewhere' } },
    ])('refuses loudly with zero writes when the automation block carries no usable range — never a fabricated 60 ft ($title)', async ({ automation }) => {
      const ps = makePlayerStats();
      getRuntimeValue.mockReturnValue(2);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const action = makeAction(automation);
        const result = await handle(action, ps, CAMPAIGN_NAME, null);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Divine Smite',
            automationType: 'channel_divinity',
            description: 'Divine Smite refused: the automation block carries no usable range. Nothing spent.',
            automation: action.automation,
          },
        });
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(consoleErrorSpy).toHaveBeenCalledWith(
          '[conditionHandler] Refusing Divine Smite — automation block carries no usable range; corrupt row, zero writes (never fabricate):',
          action.automation,
        );
        // The refusal row (fleet refusalLog seam) fires and NOTHING else — no
        // activation log (the fabricated-60 path), no state writes.
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
          type: 'automation',
          automationType: 'divine_smite_refused',
          reason: 'range_missing',
          characterName: 'TestHero',
          abilityName: 'Divine Smite',
          description: 'Divine Smite refused: the automation block carries no usable range. Nothing spent.',
        }));
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // Validate-first placement: the guard fires before the combat-context
        // read (a fabricated 60 would have let the modal path run).
        expect(getCombatContext).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    // The sharp falsifier of the retired `|| 60`: a resolved 0 is falsy, so the
    // old tail laundered it into 60. Positive-finite validation refuses it.
    it('refuses loudly with zero writes when the resolved range is zero — never laundered into 60 ft', async () => {
      const ps = makePlayerStats();
      getRuntimeValue.mockReturnValue(2);
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const result = await handle(makeAction({ range: '0ft' }), ps, CAMPAIGN_NAME, null);

        expect(result.type).toBe('popup');
        expect(result.payload.description).toBe('Divine Smite refused: the automation block carries no usable range. Nothing spent.');
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({ reason: 'range_missing' }));
        expect(setRuntimeValue).not.toHaveBeenCalled();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('threads the resolved range into the payload when positive-finite', async () => {
      const ps = makePlayerStats();
      getRuntimeValue.mockReturnValue(2);

      const result = await handle(makeAction({ range: '30ft' }), ps, CAMPAIGN_NAME, null);

      expect(result.type).toBe('modal');
      expect(result.payload.rangeFeet).toBe(30);
    });
  });

  describe('map and attacker position', () => {
    it('resolves attackerPos/mapData when the attacker is on the map, and skips the lookup entirely when mapName is null', async () => {
      const ps = makePlayerStats();
      getRuntimeValue.mockReturnValue(2);

      // Null face FIRST — the not-called assertion must precede any lookup.
      const noMap = await handle(makeAction({}), ps, CAMPAIGN_NAME, null);
      expect(mapsService.loadMapData).not.toHaveBeenCalled();
      expect(noMap.payload.attackerPos).toBeNull();

      const mapData = { players: [{ name: 'TestHero', gridX: 5, gridY: 10 }] };
      mapsService.loadMapData.mockResolvedValue(mapData);

      const result = await handle(makeAction({}), ps, CAMPAIGN_NAME, MAP_NAME);

      expect(result.payload.attackerPos).toEqual({ gridX: 5, gridY: 10 });
      expect(result.payload.mapData).toEqual(mapData);
    });

    it('yields null attackerPos when the attacker is absent from map data or the map fails to load', async () => {
      const ps = makePlayerStats();
      getRuntimeValue.mockReturnValue(2);

      mapsService.loadMapData.mockResolvedValue({ players: [{ name: 'OtherHero', gridX: 1, gridY: 2 }] });
      const absent = await handle(makeAction({}), ps, CAMPAIGN_NAME, MAP_NAME);
      expect(absent.payload.attackerPos).toBeNull();

      mapsService.loadMapData.mockRejectedValue(new Error('Map not found'));
      const failed = await handle(makeAction({}), ps, CAMPAIGN_NAME, MAP_NAME);
      expect(failed.payload.attackerPos).toBeNull();
      expect(failed.payload.mapData).toBeNull();
    });
  });

  describe('logging', () => {
    it('writes the activation row with saveType, DC, target cap, and range', async () => {
      const ps = makePlayerStats();
      const action = makeAction({ saveType: 'DEX', range: '30ft' });

      getRuntimeValue.mockReturnValue(2);
      rangeToFeet.mockReturnValue(30);
      getAbilityModifier.mockReturnValue(2);

      await handle(action, ps, CAMPAIGN_NAME, null);

      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, {
        type: 'ability_use',
        characterName: 'TestHero',
        abilityName: 'Divine Smite',
        description: 'Divine Smite activated — DEX save DC 13, up to 2 targets within 30 ft.',
      });
    });

    it('writes exactly one refusal row when no charges remain (W13=A)', async () => {
      const ps = makePlayerStats();

      getRuntimeValue.mockReturnValue(0);

      await handle(makeAction({}), ps, CAMPAIGN_NAME, null);

      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        type: 'automation',
        automationType: 'divine_smite_refused',
        reason: 'no_channel_divinity_charges',
        characterName: 'TestHero',
        abilityName: 'Divine Smite',
        description: 'Divine Smite refused: no Channel Divinity charges remaining. Nothing spent.',
      }));
    });

    it('respects an AUTHORED channel_divinity: 0 (?? not ||) — refuses and never falls through to class_specific (disk-shaped 2024 Cleric L1 / 5e Cleric L1)', async () => {
      // The `||` falsy quirk is FIXED: an authored 0 is no longer treated as
      // absent, so the class_specific 5 does NOT win — the ?? chain respects the
      // authored 0 → max 0 → refusal. Fixture is level-matched for find().
      const ps = makePlayerStats({
        level: 4,
        class: { class_levels: [{ level: 1 }, { level: 2 }, { level: 3 }, { level: 4, channel_divinity: 0, class_specific: { channel_divinity_charges: 5 } }] },
      });

      getRuntimeValue.mockReturnValue(undefined);

      const result = await handle(makeAction({}), ps, CAMPAIGN_NAME, null);

      // The popup IS the falsifier: a `||` chain would let class_specific 5 win
      // → modal. The W13=A refusal row for this trigger is the same single
      // logFeatureRefusal call site, pinned in full by the refusal-row test above.
      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
    });
  });

  describe('modal payload', () => {
    it('threads the combat summary and carries attacker identity, campaign, and additionalCondition', async () => {
      getRuntimeValue.mockReturnValue(2);
      getCombatContext.mockResolvedValue({ round: 3, initiative: [] });

      const result = await handle(
        makeAction({ additionalCondition: 'prone' }),
        makePlayerStats({ name: 'CustomHero' }),
        CAMPAIGN_NAME,
        null,
      );

      expect(result.payload.combatSummary).toEqual({ round: 3, initiative: [] });
      expect(result.payload.attackerName).toBe('CustomHero');
      expect(result.payload.featureName).toBe('Divine Smite');
      expect(result.payload.campaignName).toBe(CAMPAIGN_NAME);
      expect(result.payload.additionalCondition).toBe('prone');
    });

    // LANE 6 FACET 2 (2026-11-29): the VALUES stay law-correct ('1_minute'
    // → 10 at 1 round = 6 seconds); the SetConditionModal entry the payload
    // feeds must ALSO carry until:'combat' when the authored duration is
    // ≥1 minute (combat duration — AGENTS.md duration policy), stay plain
    // finite for sub-minute counts, and never marker a row with no parsed
    // count (Nature's Wrath restrained: no duration byte — no boundary
    // fabricated, MA-1215).
    // One case per parser branch: startsWith('1_minute') → 10, the N_round
    // regex → N, startsWith('until_end_of_next_turn') → 2, no-match →
    // undefined → null. ('1_minute_30s' re-hits the 1_minute branch and
    // '0_rounds' is a regex edge with no disk row — both dropped in the
    // 2026-12-25 trim.) Marker values ride sweepClassForRounds, owned by
    // expirationQueue.test.js; asserted here only as the handler's
    // pass-through + `?? null` normalization face.
    it.each([
      ['1_minute', 10, 'combat'],
      ['3_rounds', 3, null],
      ['until_end_of_next_turn', 2, null],
      ['until_end_of_combat', undefined, null],
    ])('parses duration %s to %s rounds with sweep marker %s', async (duration, rounds, marker) => {
      getRuntimeValue.mockReturnValue(2);

      const result = await handle(makeAction({ duration }), makePlayerStats(), CAMPAIGN_NAME, null);

      expect(result.payload.durationRounds).toBe(rounds);
      expect(result.payload.expirationUntil).toBe(marker);
    });

    it('threads the monsters list from loadMonsters and degrades to [] on failure', async () => {
      const ps = makePlayerStats();
      getRuntimeValue.mockReturnValue(2);

      const mockMonsters = [{ name: 'Goblin' }, { name: 'Skeleton' }];
      dataLoader.loadMonsters.mockResolvedValue(mockMonsters);
      const loaded = await handle(makeAction({}), ps, CAMPAIGN_NAME, null);
      expect(loaded.payload.monsters).toEqual(mockMonsters);

      dataLoader.loadMonsters.mockRejectedValue(new Error('Data unavailable'));
      const failed = await handle(makeAction({}), ps, CAMPAIGN_NAME, null);
      expect(failed.payload.monsters).toEqual([]);
    });
  });

  describe('maxTargets handling', () => {
    it('caps maxTargets at the CHA modifier with a floor of 1', async () => {
      const ps = makePlayerStats();
      getRuntimeValue.mockReturnValue(2);

      for (const [chaMod, expected] of [[3, 3], [0, 1], [-1, 1]]) {
        getAbilityModifier.mockReturnValue(chaMod);

        const result = await handle(makeAction({}), ps, CAMPAIGN_NAME, null);

        expect(result.payload.maxTargets).toBe(expected);
      }
      expect(getAbilityModifier).toHaveBeenCalledWith(ps.abilities, 'CHA');
    });

    it('CLA-303: maxTargets "all" (Turn Undead RAW) opens the cap to Infinity and logs it', async () => {
      const ps = makePlayerStats();
      const action = {
        name: 'Turn Undead',
        automation: {
          type: 'set_condition',
          saveType: 'WIS',
          saveAbility: 'WIS',
          resourceCost: 'channel_divinity',
          maxTargets: 'all',
          range: '30 ft',
        },
      };

      getRuntimeValue.mockReturnValue(2);
      getAbilityModifier.mockReturnValue(1);

      const result = await handle(action, ps, CAMPAIGN_NAME, null);

      expect(result.payload.maxTargets).toBe(Infinity);
      const logDesc = addEntry.mock.calls.find(c => String(c[1]?.description).includes('activated'))[1].description;
      expect(logDesc).toContain('up to all targets');
    });

    it('CLA-303: resourceCost channel_divinity gates set_condition features at 0 charges', async () => {
      const ps = makePlayerStats();
      const action = {
        name: 'Turn Undead',
        automation: {
          type: 'set_condition',
          saveType: 'WIS',
          saveAbility: 'WIS',
          resourceCost: 'channel_divinity',
          maxTargets: 'all',
          range: '30 ft',
        },
      };

      getRuntimeValue.mockImplementation((name, key) => (key === 'channelDivinityCharges' ? 0 : null));

      const result = await handle(action, ps, CAMPAIGN_NAME, null);

      expect(result.type).toBe('popup');
      expect(result.payload.description).toBe('No Channel Divinity charges remaining.');
    });
  });
});