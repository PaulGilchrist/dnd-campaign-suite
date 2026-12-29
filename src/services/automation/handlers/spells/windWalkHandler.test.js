// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:02:56
// LANE WW1 (W-WALK owner sanction 2026-11-30) — Wind Walk CAST-lane pins
// (windWalkHandler.js; the WW2 machine lane lives in windWalkService.test.js,
// which delegates these cast-lane pins here). Form-STATE lane (no creature
// record: gaseous is a form, not a monsters.json entry). Pins: the picker
// popup shape (disk maxTargets byte consumed), the per-target
// activeBuffs/targetEffects/windWalkForm stamps, the {4800,'rest'} ladder
// clock DERIVED off the disk '8 hours' duration text via the REAL
// clauseDurationClock parser (raw addExpiration args — never a per-spell
// constant), the multi-target loop, the re-cast idempotence legs, and the
// MA-1215 no-fabrication family (every disk hole logs LOUD; an unparseable
// duration arms NO clock). Drain-matrix semantics for the armed 'rest' class
// are pinned in expirationQueue.test.js — not re-pinned here. hover is
// authored on the 2024 row ONLY — the 5e prose grants 300 fly with no hover
// clause (prose law), pinned both ways below.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
  KEY: 'pendingExpirations',
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn(() => 30),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
  getCurrentCombatRound: vi.fn(() => 5),
}));

import { handle, applyWindWalk } from './windWalkHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as combatData from '../../../encounters/combatData.js';
import * as logPoster from '../../../ui/logService.js';

const CAMPAIGN_NAME = 'test-campaign';
const CASTER = 'Druid Alice';

// The sanctioned disk bytes (public/data/spells.json + 2024/spells.json,
// Wind Walk rows) — fixture mirrors them verbatim (WW2 W1 added
// resistanceTypes per each row's own prose).
const AUTO_5E = {
  type: 'wind_walk',
  target: 'multi_willing_creature',
  maxTargets: 10,
  form: 'gaseous',
  flySpeed: 300,
  resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
  conditionWhileReverting: 'incapacitated',
  revertRounds: 10,
  actionRestriction: 'dash_or_revert',
  descentOnEnd: '60ft_per_round_10_rounds',
};
const AUTO_2024 = { ...AUTO_5E, hover: true, conditionWhileReverting: 'stunned' };
const SPELL_ROW = { name: 'Wind Walk', range: '30 feet', duration: '8 hours', concentration: false, level: 6 };

const makeAction = (auto) => ({ name: 'Wind Walk', spell: SPELL_ROW, automation: auto });
const casterStats = { name: CASTER };

function runtimeByStore(stores) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => stores[`${name}.${key}`]);
}

const buffWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'activeBuffs');
const teWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'targetEffects');
const formWrites = () => runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'windWalkForm');

describe('windWalkHandler (lane WW1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handle — picker lane (greaterInvisibility/trueSeeing twin)', () => {
    it('returns the wind_walk_target_selection popup with the disk maxTargets byte', async () => {
      combatData.getCombatSummary.mockReturnValue({ creatures: [{ name: 'Ally1' }, { name: CASTER }] });

      const result = await handle(makeAction(AUTO_5E), casterStats, CAMPAIGN_NAME, null);

      expect(result).toStrictEqual({
        type: 'popup',
        payload: {
          type: 'wind_walk_target_selection',
          name: 'Wind Walk',
          creatureTargets: ['Ally1', CASTER],
          maxTargets: 10,
          range: '30 feet',
          rangeFt: 30,
          duration: '8 hours',
          attackerPos: null,
        },
      });
    });

    it('LOUD default on a missing maxTargets byte (prose "up to ten"), never a silent guess', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      combatData.getCombatSummary.mockReturnValue({ creatures: [] });
      const noCap = { ...AUTO_5E };
      delete noCap.maxTargets;

      const result = await handle(makeAction(noCap), casterStats, CAMPAIGN_NAME, null);

      expect(result.payload.maxTargets).toBe(10);
      expect(spy).toHaveBeenCalledWith(expect.stringContaining('no numeric maxTargets'));
      spy.mockRestore();
    });

    // Class A #1078 → S98/#1163 (the #1062 duration sibling): the retired silent
    // `spell.duration || WIND_WALK_DURATION` ('8 hours') tail is DELETED — a
    // missing/blank duration refuses LOUD with the honest popup, NO spend claim
    // (POST-spend site: the W13=A "Nothing spent." row would be a FALSE claim,
    // #1119/#1157/#1163 doctrine — both disk rows author '8 hours', so this
    // face only ever fired on corrupt rows). Strongest form: addEntry NOT
    // called. One case per face: the blank-duration trim branch is pinned here;
    // the absent-spell face rides the shared guard on the applyWindWalk leg.
    it('refuses with zero writes when the duration is blank (trim branch)', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Wind Walk', spell: { range: '30 feet', duration: '  ' }, automation: AUTO_5E };

      const result = await handle(action, casterStats, CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Wind Walk',
          description: "Wind Walk refused: the spell row's duration could not be resolved — zero writes.",
        },
      });
      expect(spy).toHaveBeenCalledWith(
        '[windWalkHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        action.spell,
      );
      // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
      // guard writes NOTHING (cast log AND refusal log both absent).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    // Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2): the
    // retired silent `spell.range || WIND_WALK_RANGE` ('30 feet') tail is
    // DELETED — a missing/blank/non-string range refuses LOUD with the refusal
    // popup + loud console.error (both disk rows author top-level '30 feet',
    // so this face only ever fired on corrupt rows). Class C W13-A alignment
    // (owner ruling 2026-12-29): developer data-hole guard — console-only,
    // NO wind_walk_refused row (the 'range_missing' machine token retired
    // with the row). The healthy control is the full-payload pin above
    // (disk SPELL_ROW range '30 feet' → byte-identical picker payload). ONE
    // case per guard shape: the MISSING input is the historically meaningful
    // one — it is the only shape a re-introduced `|| '30 feet'` fabrication
    // tail would launder (blank/non-string were covered by the same shared
    // guard's trim/typeof legs).
    it('refuses with zero writes when the range is missing (Class A #1115 — the fabricated 30-feet tail is DELETED)', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const action = { name: 'Wind Walk', spell: { duration: '8 hours' }, automation: AUTO_5E };

      const result = await handle(action, casterStats, CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Wind Walk',
          description: "Wind Walk refused: the spell row's range could not be resolved. Nothing spent.",
        },
      });
      expect(spy).toHaveBeenCalledWith(
        '[windWalkHandler] Spell row carries no range — refusing the picker with zero writes (never fabricate):',
        action.spell,
      );
      // W13-A (refusalLog.js:7-8): a corrupt spell row is NOT a rules
      // refusal row — console-only, NO wind_walk_refused row (owner ruling
      // 2026-12-29; the 'range_missing' machine token retired with the row).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  describe('applyWindWalk — form stamps + {4800,rest} law clock', () => {
    it('stamps the exact gaseous buff per target — 5e row pins hover FALSE (prose law); the 2024 hover:true byte rides the same write', () => {
      runtimeByStore({ [`${CASTER}.activeBuffs`]: null, 'campaign.targetEffects': [] });

      const popup = applyWindWalk(makeAction(AUTO_5E), casterStats, CAMPAIGN_NAME, null, ['Bard Bo']);

      expect(buffWrites()[0]).toStrictEqual([
        'Bard Bo',
        'activeBuffs',
        [{
          name: 'Wind Walk',
          effect: 'wind_walk',
          duration: '8 hours',
          flySpeed: 300,
          hover: false,
          // WW2 W1: disk resistanceTypes byte rides the stamp (applyDamage
          // addBuffResistances + charSummaryCalc display consume it).
          resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
          // WW2 W3: the actionRestriction byte drives the established
          // blocksSpellcasting leg (checkBlockedBySpellcastingBuff).
          blocksSpellcasting: true,
          sourceCharacter: CASTER,
        }],
        CAMPAIGN_NAME,
      ]);
      expect(popup).toStrictEqual({
        type: 'popup',
        payload: { type: 'automation_info', name: 'Wind Walk', description: 'Bard Bo assumes gaseous cloud form (Wind Walk).' },
      });

      // The 2024-only hover byte reaches the SAME buff write shape (an absent
      // byte honestly means false — pinned by the 5e row above).
      applyWindWalk(makeAction(AUTO_2024), casterStats, CAMPAIGN_NAME, null, ['Bard Bo']);
      expect(buffWrites()[1][2][0].hover).toBe(true);
    });

    it('stamps the campaign targetEffects mirror: foreign and other-caster rows kept, the same caster+target row replaced exactly once', () => {
      runtimeByStore({
        'campaign.targetEffects': [
          { target: 'Other Guy', source: 'Shady Sam', effect: 'hex' },
          { target: 'Bard Bo', source: 'Shady Sam', effect: 'wind_walk' }, // different caster — kept
          // stale same-caster row — replaced. DELIBERATELY byte-different from
          // the fresh row (duration/flySpeed/hover) so the pin proves the NEW
          // row landed, not merely that one row was left standing.
          { target: 'Bard Bo', source: CASTER, effect: 'wind_walk', duration: '1 hour', flySpeed: 0, hover: true },
        ],
      });

      applyWindWalk(makeAction(AUTO_5E), casterStats, CAMPAIGN_NAME, null, ['Bard Bo']);

      expect(teWrites()[0]).toStrictEqual([
        'campaign',
        'targetEffects',
        [
          { target: 'Other Guy', source: 'Shady Sam', effect: 'hex' },
          { target: 'Bard Bo', source: 'Shady Sam', effect: 'wind_walk' },
          { target: 'Bard Bo', source: CASTER, effect: 'wind_walk', duration: '8 hours', flySpeed: 300, hover: false },
        ],
        CAMPAIGN_NAME,
      ]);
    });

    it('arms ONE ladder clock per target derived off the disk duration byte: raw addExpiration args {rounds:4800, until:rest} + the three inverse legs', () => {
      runtimeByStore({});

      applyWindWalk(makeAction(AUTO_5E), casterStats, CAMPAIGN_NAME, null, ['Bard Bo', 'Rogue Roz']);

      expect(expirations.addExpiration.mock.calls).toHaveLength(2);
      expect(expirations.addExpiration.mock.calls[0]).toStrictEqual([{
        attackerName: CASTER,
        targetName: 'Bard Bo',
        effects: [
          { type: 'wind_walk_cloud_end' },
          { type: 'remove_active_buff', buffName: 'Wind Walk' },
          { type: 'remove_target_effect', effectKey: 'wind_walk', source: CASTER, target: 'Bard Bo' },
        ],
        campaignName: CAMPAIGN_NAME,
        rounds: 4800,
        until: 'rest',
      }]);
      expect(expirations.addExpiration.mock.calls[1][0].targetName).toBe('Rogue Roz');
      expect(expirations.addExpiration.mock.calls[1][0].rounds).toBe(4800);
    });

    it('logs one ability_use row per target naming form, fly speed and the 1-minute revert', () => {
      runtimeByStore({});

      applyWindWalk(makeAction(AUTO_2024), casterStats, CAMPAIGN_NAME, null, ['Bard Bo', 'Rogue Roz']);

      const rows = logPoster.addEntry.mock.calls.map(c => c[1]);
      expect(rows).toHaveLength(2);
      expect(rows[0].type).toBe('ability_use');
      expect(rows[0].characterName).toBe(CASTER);
      expect(rows[0].abilityName).toBe('Wind Walk');
      expect(rows[0].description).toContain('Bard Bo assumes a gaseous cloud form (Wind Walk, 8 hours) — Fly Speed 300 feet (hover)');
      expect(rows[1].description).toContain('Rogue Roz assumes a gaseous cloud form');
    });

    it('refuses an empty or non-array target list with zero writes and no popup', () => {
      expect(applyWindWalk(makeAction(AUTO_5E), casterStats, CAMPAIGN_NAME, null, [])).toBeNull();
      expect(applyWindWalk(makeAction(AUTO_5E), casterStats, CAMPAIGN_NAME, null, undefined)).toBeNull();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
    });

    // Class A #1078 → S98/#1163 (the #1062 idiom — the apply face refuses LOUD
    // with ZERO writes when the spell row carries no duration; the retired silent
    // `|| WIND_WALK_DURATION` tail launders the fabrication into the
    // clock/buff/anchor writes). An authored-but-unparseable duration keeps
    // the MA-1215 leg below (loud, no clock) — untouched by this guard.
    it('refuses with zero writes when the spell row carries no duration', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = applyWindWalk(
        { name: 'Wind Walk', automation: AUTO_5E },
        casterStats, CAMPAIGN_NAME, null, ['Bard Bo'],
      );

      expect(result.payload.description).toBe("Wind Walk refused: the spell row's duration could not be resolved — zero writes.");
      expect(spy).toHaveBeenCalledWith(
        '[windWalkHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        undefined,
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // Post-spend site (the confirm lane pays BEFORE applyFn): the false
      // "Nothing spent." W13=A row is GONE — ZERO log rows (cast log AND
      // refusal log both absent).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    it('MA-1215: unparseable duration text is LOUD and arms NO clock (stamps still land)', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      runtimeByStore({});
      const action = { name: 'Wind Walk', spell: { ...SPELL_ROW, duration: 'Until dispelled' }, automation: AUTO_5E };

      applyWindWalk(action, casterStats, CAMPAIGN_NAME, null, ['Bard Bo']);

      expect(spy).toHaveBeenCalledWith(expect.stringContaining('Unparseable authored duration "Until dispelled"'));
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(buffWrites()).toHaveLength(1);
      expect(teWrites()).toHaveLength(1);
      spy.mockRestore();
    });

    // The prose-backed fallback family: a hole in ANY of the three bytes the
    // prose authors identically on BOTH rows (flySpeed 300, resistance B/P/S,
    // actionRestriction dash_or_revert) logs LOUD and lands the prose value.
    // Dropped together to prove the holes are handled independently.
    it('prose-backed disk holes (flySpeed, resistanceTypes, actionRestriction): each logs LOUD and lands the prose value, never a silent guess', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      runtimeByStore({});
      const hole = { ...AUTO_5E };
      delete hole.flySpeed;
      delete hole.resistanceTypes;
      delete hole.actionRestriction;

      applyWindWalk(makeAction(hole), casterStats, CAMPAIGN_NAME, null, ['Bard Bo']);

      expect(spy).toHaveBeenCalledWith(expect.stringContaining('no numeric flySpeed'));
      expect(spy).toHaveBeenCalledWith(expect.stringContaining('no resistanceTypes array'));
      expect(spy).toHaveBeenCalledWith(expect.stringContaining('no actionRestriction byte'));
      expect(buffWrites()[0][2][0].flySpeed).toBe(300);
      expect(buffWrites()[0][2][0].resistanceTypes).toStrictEqual(['Bludgeoning', 'Piercing', 'Slashing']);
      expect(formWrites()[0][2].restriction).toBe('dash_or_revert');
      spy.mockRestore();
    });

    it('conditionWhileReverting disk hole: logs LOUD and arms NO condition (rulesets disagree 5e/2024 — never a guessed one)', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      runtimeByStore({});
      const hole = { ...AUTO_5E };
      delete hole.conditionWhileReverting;

      applyWindWalk(makeAction(hole), casterStats, CAMPAIGN_NAME, null, ['Bard Bo']);

      expect(spy).toHaveBeenCalledWith(expect.stringContaining('no conditionWhileReverting byte'));
      expect(formWrites()[0][2].condition).toBeNull();
      spy.mockRestore();
    });

    it('re-cast on an already-formed target does not duplicate the buff', () => {
      runtimeByStore({
        'Bard Bo.activeBuffs': [{ name: 'Wind Walk', effect: 'wind_walk', duration: '8 hours', flySpeed: 300, hover: false, sourceCharacter: CASTER }],
      });

      applyWindWalk(makeAction(AUTO_5E), casterStats, CAMPAIGN_NAME, null, ['Bard Bo']);

      // No second buff write (clock + te mirror still refresh).
      expect(buffWrites()).toHaveLength(0);
      expect(teWrites()).toHaveLength(1);
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    });

    it('WW2: stamps the machine anchor with the full byte set (phase gaseous)', () => {
      runtimeByStore({});

      applyWindWalk(makeAction(AUTO_2024), casterStats, CAMPAIGN_NAME, null, ['Bard Bo']);

      expect(formWrites()[0]).toStrictEqual(['Bard Bo', 'windWalkForm', {
        phase: 'gaseous',
        direction: null,
        target: 'Bard Bo',
        source: CASTER,
        duration: '8 hours',
        flySpeed: 300,
        hover: true,
        resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
        condition: 'stunned',
        revertRounds: 10,
        restriction: 'dash_or_revert',
        descent: '60ft_per_round_10_rounds',
      }, CAMPAIGN_NAME]);
    });

    it('WW2 SF3: a re-cast cancels the target\u2019s stale caster-store cloud clock before re-arming', () => {
      const stale = { target: 'Bard Bo', effects: [{ type: 'wind_walk_cloud_end' }, { type: 'remove_active_buff', buffName: 'Wind Walk' }], expiryRounds: 4800, until: 'rest' };
      const foreign = { target: 'Rogue Roz', effects: [{ type: 'remove_active_buff', buffName: 'Wind Walk' }], expiryRounds: 4800, until: 'rest' };
      runtimeByStore({ [`${CASTER}.pendingExpirations`]: [stale, foreign] });

      applyWindWalk(makeAction(AUTO_5E), casterStats, CAMPAIGN_NAME, null, ['Bard Bo']);

      const clockWrites = runtimeState.setRuntimeValue.mock.calls.filter(c => c[1] === 'pendingExpirations');
      expect(clockWrites).toHaveLength(1);
      expect(clockWrites[0][2]).toStrictEqual([foreign]);
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    });
  });
});