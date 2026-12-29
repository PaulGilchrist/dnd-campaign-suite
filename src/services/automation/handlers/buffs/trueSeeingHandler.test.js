// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:02:56
// LANE GZ (GX4=C owner ruling 2026-11-30) — True Seeing handler pins.
// Hour-scale truesight lane: disk rows quote '1 hour', concentration FALSE
// (both rulesets). Pins: picker popup shape, exact activeBuffs stamp, the
// {600,'rest'} ladder clock DERIVED from the disk duration text (the seam/
// maturity semantics of that clock are owned by expirationQueue.test.js and
// expirations_expireStaleEffects.test.js — this lane pins only that the
// handler arms exactly that clock), multi-target fan-out, the re-cast
// refresh + stale-expiry drop, and the MA-1215 no-fabrication leg for
// unparseable duration.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  getAllStoreKeys: vi.fn(() => []),
}));

vi.mock('../../../rules/effects/expirations.js', () => ({
  addExpiration: vi.fn(),
  KEY: 'pendingExpirations',
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { handle, applyTrueSeeing } from './trueSeeingHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as expirations from '../../../rules/effects/expirations.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as logPoster from '../../../ui/logService.js';

const CAMPAIGN_NAME = 'TestCampaign';
const PLAYER_NAME = 'TestCharacter';

const makeAction = () => ({
  name: 'True Seeing',
  spell: { name: 'True Seeing', range: 'Touch', duration: '1 hour', concentration: false, level: 6 },
});

function runtimeByStore(stores) {
  runtimeState.getRuntimeValue.mockImplementation((name, key) => stores[`${name}.${key}`]);
}

function buffWriteCalls() {
  return runtimeState.setRuntimeValue.mock.calls.filter(call => call[1] === 'activeBuffs');
}

describe('trueSeeingHandler (lane GZ)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('handle — picker lane (longstrider twin)', () => {
    it('returns the true_seeing_target_selection popup for a combat context', async () => {
      damageUtils.getCombatContext.mockResolvedValue({ creatures: [{ name: 'Ally1' }, { name: PLAYER_NAME }] });

      const result = await handle(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'true_seeing_target_selection',
          name: 'True Seeing',
          creatureTargets: ['Ally1', PLAYER_NAME],
          range: 'Touch',
          // Real rangeToFeet('Touch') — MELEE_RANGE_FT 8 is the canonical
          // value pinned by rangeValidation.test.js.
          rangeFt: 8,
          duration: '1 hour',
          attackerPos: null,
        },
      });
    });

    it('refuses with automation_info when no combat context exists', async () => {
      damageUtils.getCombatContext.mockResolvedValue(null);

      const result = await handle(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'True Seeing',
          description: 'No combat context found. Cannot apply True Seeing.',
        },
      });
    });

    // Class A #1078 → S98/#1163 (the #1062 duration sibling): the retired
    // `spell.duration || '1 hour'` tail is DELETED — a missing/blank duration
    // refuses LOUD with the honest popup, NO spend claim (POST-spend site: the
    // W13=A "Nothing spent." row would be a FALSE claim,
    // #1119/#1157/#1163 doctrine — the disk rows author '1 hour' on BOTH
    // rulesets, so this face only ever fired on corrupt rows). Strongest form:
    // addEntry NOT called.
    it.each([
      { label: 'absent spell object', action: { name: 'True Seeing' } },
      { label: 'empty spell object', action: { name: 'True Seeing', spell: {} } },
      { label: 'blank duration', action: { name: 'True Seeing', spell: { range: 'Touch', duration: '  ' } } },
    ])('refuses with zero writes when the $label', async ({ action }) => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'True Seeing',
          description: "True Seeing refused: the spell row's duration could not be resolved — zero writes.",
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[trueSeeingHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        action.spell,
      );
      // Post-spend site: the false "Nothing spent." W13=A row is GONE — the
      // guard writes NOTHING (cast log AND refusal log both absent).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    // Class A #1110 (S35 — the #1092 range-guard fleet twin): the retired
    // `spell.range || 'Touch'` tail is DELETED — a row with duration but no
    // range refuses LOUD with the refusal popup + loud console.error (the
    // disk rows author 'Touch' on BOTH rulesets, so this face only ever fired
    // on corrupt rows). Class C W13-A alignment (owner ruling 2026-12-29):
    // developer data-hole guard — console-only, NO true_seeing_refused row
    // (the 'range_missing' machine token retired with the row). Healthy
    // control: the picker tests above pin the authored range riding verbatim.
    it('refuses with zero writes when the spell row carries no range', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = { name: 'True Seeing', spell: { duration: '1 hour' } };
      const result = await handle(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'True Seeing',
          description: "True Seeing refused: the spell row's range could not be resolved. Nothing spent.",
        },
      });
      expect(errSpy).toHaveBeenCalledWith(
        '[trueSeeingHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):',
        action.spell,
      );
      // W13-A (refusalLog.js:7-8): a corrupt spell row is NOT a rules
      // refusal row — console-only, NO true_seeing_refused row (owner ruling
      // 2026-12-29; the 'range_missing' machine token retired with the row).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });
  });

  describe('applyTrueSeeing — cast recipe', () => {
    it('stamps the exact truesight buff, arms the raw-arg {600,"rest"} clock, and logs the cast', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });

      const result = await applyTrueSeeing(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null, ['Ally1']);

      expect(buffWriteCalls()).toEqual([[
        'Ally1',
        'activeBuffs',
        [{
          name: 'True Seeing',
          effect: 'true_seeing',
          seeInvisibleRange: 120,
          duration: '1_hour',
          sourceCharacter: PLAYER_NAME,
        }],
        CAMPAIGN_NAME,
      ]]);

      // Owner duration law: authored '1 hour' ⇒ FINITE 600 rounds (1 round =
      // 6 s) + DERIVED sweep class 'rest' via clauseDurationClock. Seam and
      // maturity semantics for that clock live in expirationQueue.test.js
      // (law ladder + seam table) and expirations_expireStaleEffects.test.js
      // (maturity truth table) — this lane pins the handler arms exactly it.
      expect(expirations.addExpiration).toHaveBeenCalledWith({
        attackerName: PLAYER_NAME,
        targetName: 'Ally1',
        effects: [{ type: 'remove_active_buff', buffName: 'True Seeing' }],
        campaignName: CAMPAIGN_NAME,
        rounds: 600,
        until: 'rest',
      });

      expect(logPoster.addEntry).toHaveBeenCalledWith(CAMPAIGN_NAME, expect.objectContaining({
        type: 'ability_use',
        characterName: PLAYER_NAME,
        abilityName: 'True Seeing',
      }));
      expect(logPoster.addEntry.mock.calls[0][1].description).toContain('1 hour');
      expect(logPoster.addEntry.mock.calls[0][1].description).toContain('120 feet');

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'True Seeing',
          description: 'Ally1 gains truesight out to 120 feet for 1 hour.',
        },
      });
    });

    it('fans out one buff write and one clock per target, with plural copy', async () => {
      runtimeByStore({
        [`${PLAYER_NAME}.activeBuffs`]: [],
        'Ally1.activeBuffs': [],
        'Ally2.activeBuffs': [],
      });

      const result = await applyTrueSeeing(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null, ['Ally1', 'Ally2']);

      expect(buffWriteCalls().map(call => call[0])).toEqual(['Ally1', 'Ally2']);
      expect(expirations.addExpiration.mock.calls.map(call => call[0].targetName)).toEqual(['Ally1', 'Ally2']);
      expect(result.payload.description).toBe('Ally1, Ally2 gain truesight out to 120 feet for 1 hour.');
    });

    it('refreshes a standing True Seeing in place (no stacking, stale fields overwritten) and drops the stale queued clock first', async () => {
      runtimeByStore({
        // Standing row carries STALE values (60-ft range, old caster) so the
        // refresh is observable, not just "length stayed 1".
        [`${PLAYER_NAME}.activeBuffs`]: [{ name: 'True Seeing', effect: 'true_seeing', seeInvisibleRange: 60, duration: '1_hour', sourceCharacter: 'OldCaster' }],
        [`${PLAYER_NAME}.pendingExpirations`]: [
          { target: PLAYER_NAME, effects: [{ type: 'remove_active_buff', buffName: 'True Seeing' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
          { target: PLAYER_NAME, effects: [{ type: 'remove_active_buff', buffName: 'Longstrider' }], appliedRound: 1, expiryRounds: 600, expireOnCreatureName: null, until: 'rest' },
        ],
      });

      await applyTrueSeeing(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null, [PLAYER_NAME]);

      const writes = buffWriteCalls();
      expect(writes).toHaveLength(1);
      expect(writes[0][2]).toEqual([{
        name: 'True Seeing',
        effect: 'true_seeing',
        seeInvisibleRange: 120,
        duration: '1_hour',
        sourceCharacter: PLAYER_NAME,
      }]);
      // Stale-clock drop wrote the kept-foreign-entry list back to the store.
      const expiryWrite = runtimeState.setRuntimeValue.mock.calls.find(c => c[1] === 'pendingExpirations');
      expect(expiryWrite[2]).toHaveLength(1);
      expect(expiryWrite[2][0].effects[0].buffName).toBe('Longstrider');
      expect(expirations.addExpiration).toHaveBeenCalledTimes(1);
    });

    it('MA-1215: unparseable duration text arms NO clock (LOUD) but still stamps the buff', async () => {
      runtimeByStore({ [`${PLAYER_NAME}.activeBuffs`]: [] });
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const action = { name: 'True Seeing', spell: { name: 'True Seeing', range: 'Touch', duration: 'until the next blue moon' } };
      const result = await applyTrueSeeing(action, { name: PLAYER_NAME }, CAMPAIGN_NAME, null, ['Ally1']);

      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Unparseable authored duration'));
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // The buff still stamps exactly (MA-1215 refuses the CLOCK, not the buff).
      expect(buffWriteCalls()).toHaveLength(1);
      expect(buffWriteCalls()[0][2][0]).toEqual({
        name: 'True Seeing',
        effect: 'true_seeing',
        seeInvisibleRange: 120,
        duration: '1_hour',
        sourceCharacter: PLAYER_NAME,
      });
      expect(result.payload.description).toContain('Ally1 gains truesight out to 120 feet');
      errSpy.mockRestore();
    });

    // Class A #1078 → S98/#1163 (the #1062 duration sibling): the apply face
    // refuses LOUD with ZERO writes on a missing/blank duration — the MA-1215
    // leg above (authored-but-unparseable) is untouched by this guard.
    it('refuses with zero writes when the spell row carries no duration', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await applyTrueSeeing({ name: 'True Seeing' }, { name: PLAYER_NAME }, CAMPAIGN_NAME, null, ['Ally1']);

      expect(result.payload.description).toBe("True Seeing refused: the spell row's duration could not be resolved — zero writes.");
      expect(errSpy).toHaveBeenCalledWith(
        '[trueSeeingHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):',
        undefined,
      );
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      // Post-spend site (the confirm lane pays BEFORE applyFn): the false
      // "Nothing spent." W13=A row is GONE — ZERO log rows (cast log AND
      // refusal log both absent).
      expect(logPoster.addEntry).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('returns null with zero writes when no targets arrive (chooser decline shape)', async () => {
      const result = await applyTrueSeeing(makeAction(), { name: PLAYER_NAME }, CAMPAIGN_NAME, null, []);
      expect(result).toBeNull();
      expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
      expect(expirations.addExpiration).not.toHaveBeenCalled();
      expect(logPoster.addEntry).not.toHaveBeenCalled();
    });
  });
});