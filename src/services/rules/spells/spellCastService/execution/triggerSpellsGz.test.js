// @maintained-by-ai 2026-12-10
// LANE GZ (GX4=C owner ruling 2026-11-30) — unit contract of the cast-lane
// trigger legs in ./triggerSpellsGz.js. The GZ disk rows carry NO automation
// block (public/** is off-limits), so each leg SYNTHESIZES its token in code
// (the handleLongstrider/handleHeroism idiom) and dispatches through
// executeHandler → HANDLER_MAP.
//
// Division of labor: hub-level chain placement (which leg sits on which
// chain, and that the generic damage/save paths never fire for these rows)
// is pinned end-to-end in ./execution.laneGz.test.js, which deliberately
// delegates the exact token/argument/result contract here. This file adds
// what the hub pins cannot see: the full action shape, characters-roster
// threading, the popup-wrapping result contract, disk-automation precedence,
// and the name-gate negatives. (Wind Walk is size-DEFERRED at this lane —
// no leg exists for it; its cast keeps today's log-only behavior.)
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

import {
  handleTrueSeeing,
  handleArmorOfAgathys,
  handleGuardianOfFaith,
  handleFaithfulHound,
  handleSymbol,
} from './triggerSpellsGz.js';
import { executeHandler } from '../../../../automation/index.js';

const CAMPAIGN_NAME = 'TestCampaign';
const playerStats = { name: 'Hero' };
const ROSTER = ['Hero'];

// The downstream handlers consume action.name / action.spell / the roster,
// so the full call shape is the behavioral contract, not an implementation
// detail. True Seeing is the 4-arg no-damage lane (no roster); the others
// thread `characters` through to executeHandler.
const LEGS = [
  { leg: handleTrueSeeing, spell: { name: 'True Seeing', duration: '1 hour' }, token: 'true_seeing', roster: false },
  { leg: handleArmorOfAgathys, spell: { name: 'Armor of Agathys', duration: '1 hour' }, token: 'armor_of_agathys', roster: true },
  { leg: handleGuardianOfFaith, spell: { name: 'Guardian of Faith', duration: '8 hours' }, token: 'guardian_of_faith', roster: true },
  { leg: handleFaithfulHound, spell: { name: 'Faithful Hound', duration: '8 hours' }, token: 'faithful_hound', roster: true },
  // THEME 3 (owner ruling 2026-12-21 — Symbol build): BOTH rows carry NO
  // automation block — the token is synthesized (this file's standing law).
  { leg: handleSymbol, spell: { name: 'Symbol', level: 7, duration: 'Until dispelled' }, token: 'symbol', roster: true },
];

describe('lane GZ trigger legs (code-synthesized automation tokens)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    executeHandler.mockResolvedValue({ type: 'popup', payload: { type: 'automation_info' } });
  });

  for (const { leg, spell, token, roster } of LEGS) {
    it(`${spell.name} dispatches the synthesized {type:"${token}"} token and wraps the handler popup`, async () => {
      const r = await leg(spell, playerStats, CAMPAIGN_NAME, null, ...(roster ? [ROSTER] : []));

      expect(r).toEqual({ handled: true, result: { automationPopup: { type: 'popup', payload: { type: 'automation_info' } } } });
      expect(executeHandler).toHaveBeenCalledWith(
        { name: spell.name, spell, automation: { type: token } },
        playerStats, CAMPAIGN_NAME, null,
        ...(roster ? [ROSTER] : [])
      );
    });
  }

  it('a disk automation byte wins over the synthesized token (spell.automation respected)', async () => {
    const spell = { name: 'Guardian of Faith', automation: { type: 'future_disk_lane' } };

    await handleGuardianOfFaith(spell, playerStats, CAMPAIGN_NAME, null, []);

    expect(executeHandler).toHaveBeenCalledWith(
      { name: 'Guardian of Faith', spell, automation: { type: 'future_disk_lane' } },
      playerStats, CAMPAIGN_NAME, null, []
    );
  });

  it('null handler results stay consumed-but-silent (no fabricated popup)', async () => {
    executeHandler.mockResolvedValue(null);

    const r = await handleArmorOfAgathys({ name: 'Armor of Agathys' }, playerStats, CAMPAIGN_NAME, null, []);

    expect(r).toEqual({ handled: true });
  });

  it('NEGATIVE gates: every other spell name declines all legs (byte-identical generic path)', async () => {
    const spell = { name: 'Fireball', damage: { damage_type: 'Fire', damage_at_slot_level: { '3': '8d6' } } };

    expect(await handleTrueSeeing(spell, playerStats, CAMPAIGN_NAME, null)).toEqual({ handled: false });
    expect(await handleArmorOfAgathys(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(await handleGuardianOfFaith(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(await handleFaithfulHound(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(await handleSymbol(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });
});
