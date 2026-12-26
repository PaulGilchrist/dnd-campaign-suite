// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// twinklingConstellationHandler: CLA-368 chooser lane (distinct from
// starryFormHandler's assume-form modal and starryFormArrowHandler's attack_roll seam).
// Deterministic seam: handle() → level gate → Starry Form prerequisite gate (own
// buff stamp OR own campaign target-effect — a foreign caster's starry_form te does
// NOT count) → turn-owner gate → once-per-turn press latch → chooser modal;
// applyConstellationOption() → validation, buff replacement (exact array pin), te mirror
// (skipSync), one merged combat-scoped sentinel expiration clock, exactly one ability_use log.
// SF3: this lane pins ONLY its own revert-then-arm WIRING (cancel before arm); the
// cancelStarryFormClock helper's internal law (foreign entries survive, missing/corrupt
// queue fabricates no write) and the disk BY-name anchor are owned by
// starryFormHandler.test.js — not re-proven here.
// targetEffectDefinitions.test.js owns registry internals; automationService.interactive.
// twinkling.test.js owns isInteractive dispatch; component suites mock this handler.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  getActiveCreatureName: vi.fn(() => null),
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../../rules/effects/expirationQueue.js', () => ({
  addExpiration: vi.fn(),
}));

import { handle, applyConstellationOption } from './twinklingConstellationHandler.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import { getCombatSummary, getActiveCreatureName, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addExpiration } from '../../../rules/effects/expirationQueue.js';

const campaignName = 'TestCampaign';
const playerName = 'TestSorcerer';

function starryBuff(constellation = 'Archer') {
  return { name: 'Starry Form', effect: 'starry_form', constellation };
}

// Key-aware runtime router: handle()'s gates read activeBuffs, campaign
// targetEffects, top-level activeCreatureName and the CLA-368 press latch.
function runtimeWith({ buffs, targetEffects, activeCreature, latch } = {}) {
  getRuntimeValue.mockImplementation((store, key) => {
    if (key === 'activeBuffs') return buffs !== undefined ? buffs : [];
    if (key === 'targetEffects') return targetEffects !== undefined ? targetEffects : [];
    if (key === 'activeCreatureName') return activeCreature !== undefined ? activeCreature : null;
    if (key === '_Twinkling_Constellations_usedRound') return latch !== undefined ? latch : null;
    return [];
  });
}

function makePlayerStats(overrides = {}) {
  return {
    name: playerName,
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Wisdom', bonus: 3 }],
    ...overrides,
  };
}

function makeAction(automation = {}) {
  return {
    name: 'Twinkling Constellations',
    automation: { type: 'twinkling_constellation', ...automation },
  };
}

// Full popup-payload pin (own composition — the refusal() helper is this handler's).
function expectRefusalPopup(result, action, reason) {
  expect(result).toEqual({
    type: 'popup',
    payload: {
      type: 'automation_info',
      name: action.name,
      automationType: action.automation.type,
      description: `${action.name}: ${reason}`,
      automation: action.automation,
    },
  });
}

function expectRefusalLogged(reason) {
  expect(logService.addEntry).toHaveBeenCalledTimes(1);
  const entry = logService.addEntry.mock.calls[0][1];
  expect(entry.type).toBe('automation');
  expect(entry.automationType).toBe('twinkling_constellations_refused');
  expect(entry.description).toBe(`Twinkling Constellations refused — ${reason}`);
}

describe('twinklingConstellationHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRuntimeValue.mockReturnValue([]);
    getCombatSummary.mockReturnValue(null);
    getActiveCreatureName.mockReturnValue(null);
    getCurrentCombatRound.mockReturnValue(1);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('handle', () => {
    it('returns automation_info popup and logs the refusal when player is below level 10', async () => {
      const action = makeAction({ customField: 'test' });

      const result = await handle(action, makePlayerStats({ level: 9 }), campaignName);

      expect(result).toEqual({
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Twinkling Constellations',
          description: 'Twinkling Constellations requires level 10.',
          automation: action.automation,
        },
      });
      expect(setRuntimeValue).not.toHaveBeenCalled();
      // W13=A (unlogged-refusal fix 2026-12-15): the level gate now leaves
      // exactly one campaign-log refusal row (popup unchanged). The sibling
      // gates log via this file's local logRefusal; the level gate carries the
      // fleet logFeatureRefusal machine reason token.
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
        type: 'automation',
        automationType: 'twinkling_constellations_refused',
        reason: 'insufficient_level',
        characterName: playerName,
        abilityName: 'Twinkling Constellations',
        description: 'Twinkling Constellations refused: requires level 10. Nothing spent.',
      }));
    });

    // CLA-368: pressing with no active Starry Form must never open the
    // chooser (previously it bootstrapped the constellation benefit for free).
    // The prerequisite is the player's OWN form: a FOREIGN caster's
    // starry_form target-effect must not satisfy the gate (a broken
    // source/target-blind check would let a party member switch for free).
    it('refuses with zero state when no own Starry Form is active (foreign te does not count)', async () => {
      runtimeWith({
        buffs: null,
        targetEffects: [{ effect: 'starry_form', source: 'OtherSorcerer', target: 'OtherSorcerer' }],
      });

      const result = await handle(makeAction(), makePlayerStats({ level: 20 }), campaignName);

      expectRefusalPopup(result, makeAction(), 'Starry Form is not active. Assume Starry Form first.');
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expectRefusalLogged('Starry Form is not active. Assume Starry Form first.');
    });

    it('accepts an active starry_form campaign target-effect as the prerequisite', async () => {
      runtimeWith({
        buffs: [],
        targetEffects: [{ effect: 'starry_form', source: playerName, target: playerName }],
      });

      const result = await handle(makeAction(), makePlayerStats({ level: 20 }), campaignName);

      expect(result.type).toBe('modal');
      expect(result.modalName).toBe('twinklingConstellation');
    });

    it('opens the chooser outside initiative with an advisory note and no writes', async () => {
      runtimeWith({ buffs: [starryBuff()] });

      const playerStats = makePlayerStats({ level: 20 });
      const action = makeAction();
      const result = await handle(action, playerStats, campaignName);

      expect(result).toEqual({
        type: 'modal',
        modalName: 'twinklingConstellation',
        payload: { action, playerStats, campaignName },
      });
      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry.mock.calls[0][1].automationType).toBe('twinkling_constellations_advisory');
      expect(setRuntimeValue).not.toHaveBeenCalled();
    });

    it('refuses when it is another creature\'s turn', async () => {
      runtimeWith({ buffs: [starryBuff()], activeCreature: 'Goblin 1' });

      const action = makeAction();
      const result = await handle(action, makePlayerStats({ level: 20 }), campaignName);

      const reason = 'You can only change constellation at the start of your turn — it is Goblin 1\'s turn.';
      expectRefusalPopup(result, action, reason);
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expectRefusalLogged(reason);
    });

    it('refuses a second press in the same round (turn latch)', async () => {
      runtimeWith({ buffs: [starryBuff()], activeCreature: playerName, latch: { round: 3, activeCreature: playerName } });
      getCurrentCombatRound.mockReturnValue(3);

      const action = makeAction();
      const result = await handle(action, makePlayerStats({ level: 20 }), campaignName);

      expectRefusalPopup(result, action, 'You have already changed constellation this turn.');
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expectRefusalLogged('You have already changed constellation this turn.');
    });

    // Both latch states that must allow the press: never-pressed (null → first
    // press opens the chooser) and a stale latch from an earlier round
    // (re-arm law — the latch is a round comparison, not a presence check).
    it.each([
      { label: 'never pressed (latch null)', latch: null },
      { label: 're-arms on a later round (stale latch < round)', latch: { round: 3, activeCreature: 'TestSorcerer' } },
    ])('stamps the press latch at the current round: $label', async ({ latch }) => {
      runtimeWith({ buffs: [starryBuff()], activeCreature: playerName, latch });
      getCurrentCombatRound.mockReturnValue(4);

      const result = await handle(makeAction(), makePlayerStats({ level: 20 }), campaignName);

      expect(result.type).toBe('modal');
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        '_Twinkling_Constellations_usedRound',
        { round: 4, activeCreature: playerName },
        campaignName,
      );
    });

    // NaN-GATE FENCE S lane 15 — the #361-identical LATCH DECISION-LEAK face:
    // a corrupt stamp (non-record face, or a record whose .round is
    // non-finite) resolves to NaN, and `NaN >= round` is FALSE — the old read
    // failed the gate open and admitted same-turn re-use. The damageReduction
    // mirror now FAILS CLOSED: loud console.error + defect-naming popup, zero
    // writes (no latch stamp), no refusal row (a corrupt latch is NOT an
    // already-used row). The unset baseline (latch null → 0 default → press
    // allowed) stays pinned above.
    it.each([
      { label: 'non-record latch face (string)', latch: 'abc' },
      { label: 'record with corrupt .round', latch: { round: 'abc', activeCreature: playerName } },
    ])('refuses a corrupt press latch — $label', async ({ latch }) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      runtimeWith({ buffs: [starryBuff()], activeCreature: playerName, latch });
      getCurrentCombatRound.mockReturnValue(4);

      const action = makeAction();
      const result = await handle(action, makePlayerStats({ level: 20 }), campaignName);

      expectRefusalPopup(result, action, 'could not be used — its stored round latch is invalid. Nothing was spent.');
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).not.toHaveBeenCalled();
      expect(logService.addEntry).not.toHaveBeenCalled();
    });
  });

  describe('applyConstellationOption', () => {
    // Invalid option is inert: popup only, zero state writes, zero logs, zero clocks.
    it('returns error popup for invalid constellation names without writing, logging, or clocking', async () => {
      for (const name of ['Invalid', null, '']) {
        const action = makeAction();

        const result = await applyConstellationOption(action, makePlayerStats({ level: 10 }), campaignName, name);

        expect(result).toEqual({
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Twinkling Constellations',
            automationType: 'twinkling_constellation',
            description: `Invalid constellation: ${name}`,
            automation: action.automation,
          },
        });
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(logService.addEntry).not.toHaveBeenCalled();
        expect(addExpiration).not.toHaveBeenCalled();
      }
    });

    // Dice-tier law at the level-10 boundary, both projectile/spill options
    // (each option has its own isTwinkled branch in the description builder).
    it.each([
      ['Archer', 9, 'Archer constellation chosen (Twinkling Constellations). Ranged Spell Attack: 1d8 + Wisdom Modifier Radiant damage.'],
      ['Archer', 10, 'Archer constellation chosen (Twinkling Constellations). Ranged Spell Attack: 2d8 + Wisdom Modifier Radiant damage.'],
      ['Chalice', 9, 'Chalice constellation chosen (Twinkling Constellations). Healing Spell Ally Buff: 1d8 + Wisdom Modifier HP to ally within 30 feet.'],
      ['Chalice', 10, 'Chalice constellation chosen (Twinkling Constellations). Healing Spell Ally Buff: 2d8 + Wisdom Modifier HP to ally within 30 feet.'],
    ])('describes %s at level %d (full string)', async (option, level, expected) => {
      const result = await applyConstellationOption(makeAction(), makePlayerStats({ level }), campaignName, option);

      expect(result.payload.description).toBe(expected);
    });

    it('gives Dragon the concentration benefit only below level 10, plus fly speed at level 10+ (full-string + buff stamp)', async () => {
      const low = await applyConstellationOption(makeAction(), makePlayerStats({ level: 9 }), campaignName, 'Dragon');
      expect(low.payload.description).toBe('Dragon constellation chosen (Twinkling Constellations). Concentration Benefit: Treat d20 rolls of 9 or lower on Concentration checks/saves as 10.');
      // Below 10 the buff entry keeps the base starry_form effect — the fly
      // stamp is a level-10-ONLY rider (pin the negative, not just the positive).
      const lowBuffs = setRuntimeValue.mock.calls.find(call => call[1] === 'activeBuffs')[2];
      expect(lowBuffs[0]).toMatchObject({ name: 'Starry Form', constellation: 'Dragon', effect: 'starry_form' });
      expect(lowBuffs[0]).not.toHaveProperty('flySpeed');

      const high = await applyConstellationOption(makeAction(), makePlayerStats({ level: 10 }), campaignName, 'Dragon');
      expect(high.payload.description).toBe('Dragon constellation chosen (Twinkling Constellations). Concentration Benefit: Treat d20 rolls of 9 or lower on Concentration checks/saves as 10. Fly Speed 20 feet (hover).');
      // CLA-368: at level 10+ the buff entry itself carries the fly stamp.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        expect.arrayContaining([
          expect.objectContaining({
            name: 'Starry Form',
            constellation: 'Dragon',
            effect: 'fly_speed_20_hover',
            flySpeed: 20,
          }),
        ]),
        campaignName,
      );
    });

    it('replaces the Starry Form buff exactly: preserves unrelated buffs, writes the full new entry', async () => {
      const otherBuff = { name: 'Other Buff', effect: 'other' };
      runtimeWith({ buffs: [starryBuff('Archer'), otherBuff] });

      await applyConstellationOption(makeAction(), makePlayerStats({ level: 10 }), campaignName, 'Chalice');

      // Exact-array pin: stale Starry Form removed, unrelated buff preserved,
      // new entry carries the full shape (never splice the store's reference).
      // Q8 (2026-11-29, L5-3 CLOSED): the display stamp cites the migrated
      // disk row byte '10_minutes', not the stale '1_minute'.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        playerName,
        'activeBuffs',
        [
          otherBuff,
          {
            name: 'Starry Form',
            effect: 'starry_form',
            constellation: 'Chalice',
            duration: '10_minutes',
            hasAutomation: true,
            resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
          },
        ],
        campaignName,
      );
    });

    it('mirrors the starry_form target-effect on campaign with skipSync, replacing only this source\'s entries', async () => {
      const selfStale = { effect: 'starry_form', source: playerName, target: playerName, constellation: 'Archer', duration: '10_minutes' };
      const otherStarry = { effect: 'starry_form', source: 'OtherSorcerer', target: 'OtherSorcerer', constellation: 'Dragon', duration: '10_minutes' };
      runtimeWith({ buffs: [starryBuff('Archer')], targetEffects: [selfStale, otherStarry] });

      await applyConstellationOption(makeAction(), makePlayerStats({ level: 10 }), campaignName, 'Chalice');

      // Exact pin: self-stale replaced, other sources preserved, skipSync=true
      // (SSE-echoed data must never re-POST — see AGENTS.md gotcha).
      // Q8: the te stamp rides the migrated disk byte too.
      expect(setRuntimeValue).toHaveBeenCalledWith(
        'campaign',
        'targetEffects',
        [
          otherStarry,
          {
            effect: 'starry_form',
            source: playerName,
            target: playerName,
            constellation: 'Chalice',
            duration: '10_minutes',
          },
        ],
        campaignName,
        true,
      );
    });

    // CLA-368: one Choose = exactly one ability_use entry (the modal/lane
    // double-apply previously wrote two 13ms apart).
    it('writes exactly one ability_use log with the full description on successful apply', async () => {
      await applyConstellationOption(makeAction(), makePlayerStats({ level: 10 }), campaignName, 'Archer');

      expect(logService.addEntry).toHaveBeenCalledTimes(1);
      expect(logService.addEntry).toHaveBeenCalledWith(
        campaignName,
        expect.objectContaining({
          type: 'ability_use',
          characterName: playerName,
          abilityName: 'Twinkling Constellations',
          description: 'TestSorcerer changed Starry Form constellation to Archer with Twinkling Constellations. Ranged Spell Attack: 2d8 + Wisdom Modifier Radiant damage.',
          timestamp: expect.any(Number),
        }),
      );
    });

    // CLA-368 (2026-11-29 OWNER-LAW reversion): disk BY-name 2024 classes.json
    // Starry Form "lasts for 10 minutes" — the switch rides that duration ⇒
    // finite 100 rounds at 1 round = 6 seconds + until:'combat' sweep marker
    // (the fix#28-era rounds:Infinity sentinel is RETIRED).
    it('registers one merged combat-scoped 100-round expiration clock matching the stamps', async () => {
      await applyConstellationOption(makeAction(), makePlayerStats({ level: 10 }), campaignName, 'Dragon');

      expect(addExpiration).toHaveBeenCalledTimes(1);
      expect(addExpiration).toHaveBeenCalledWith({
        attackerName: playerName,
        targetName: playerName,
        effects: [
          { type: 'remove_active_buff', buffName: 'Starry Form' },
          { type: 'remove_target_effect', effectKey: 'starry_form', source: playerName, target: playerName },
        ],
        campaignName,
        rounds: 100,
        until: 'combat',
      });
    });

    it('handles null, undefined, or non-array runtime storage gracefully', async () => {
      for (const val of [null, undefined, 'not-an-array']) {
        getRuntimeValue.mockReturnValue(val);

        const action = makeAction();
        const result = await applyConstellationOption(action, makePlayerStats({ level: 10 }), campaignName, 'Archer');

        expect(result.payload.description).toBe('Archer constellation chosen (Twinkling Constellations). Ranged Spell Attack: 2d8 + Wisdom Modifier Radiant damage.');
        expect(setRuntimeValue).toHaveBeenCalledWith(playerName, 'activeBuffs', [
          expect.objectContaining({ name: 'Starry Form', constellation: 'Archer' }),
        ], campaignName);
        vi.clearAllMocks();
      }
    });

    // ══ SF3 RE-CHOOSE CLOCK WIRING (lane G10, owner ruling 2026-11-30) ══
    // The Twinkling switch re-arms the shared Starry Form ceiling clock, so
    // it must REVERT-THEN-ARM via the base handler's exported
    // cancelStarryFormClock. This lane pins ONLY its own wiring: the cancel
    // write lands BEFORE the fresh addExpiration. The helper's internal law
    // (foreign-caster entries survive byte-identical, missing/corrupt queue
    // fabricates no queue write) and the disk BY-name anchor are owned by
    // starryFormHandler.test.js's SF3 suite — not re-proven here; the te
    // mode swap is pinned end-to-end by the exact te-mirror test above.
    it('SF3: switch cancels the prior-mode clock BEFORE arming (revert-then-arm wiring)', async () => {
      const ownClock = {
        target: playerName,
        effects: [
          { type: 'remove_active_buff', buffName: 'Starry Form' },
          { type: 'remove_target_effect', effectKey: 'starry_form', source: playerName, target: playerName },
        ],
        appliedRound: 1,
        expiryRounds: 100,
        expireOnCreatureName: null,
        until: 'combat',
      };
      let queue = [ownClock];
      const seq = [];
      getRuntimeValue.mockImplementation((store, key) => {
        if (key === 'activeBuffs') return [starryBuff('Archer')];
        if (key === 'targetEffects') return [];
        if (key === 'pendingExpirations') return queue;
        return null;
      });
      setRuntimeValue.mockImplementation((store, key, value) => {
        if (key === 'pendingExpirations') { queue = value; seq.push('cancel'); }
        return Promise.resolve();
      });
      addExpiration.mockImplementationOnce(() => { seq.push('arm'); });

      await applyConstellationOption(makeAction(), makePlayerStats({ level: 10 }), campaignName, 'Chalice');

      expect(seq).toEqual(['cancel', 'arm']);
      expect(queue).toEqual([]); // the prior-mode entry was cancelled
      expect(addExpiration).toHaveBeenCalledTimes(1);
    });
  });
});
