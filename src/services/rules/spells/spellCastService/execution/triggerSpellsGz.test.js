// LANE GZ (GX4=C owner ruling 2026-11-30) — cast-lane trigger legs
// (triggerSpellsGz.js). The five GZ disk rows carry NO automation block
// (and public/** is off-limits), so the automation token is SYNTHESIZED in
// code — the proven handleLongstrider/handleHeroism idiom — and dispatched
// through executeHandler → HANDLER_MAP. These pins cover the four BUILT
// lanes (True Seeing, Armor of Agathys, Guardian of Faith, Faithful Hound)
// plus the negative gates that keep every other spell's cast
// byte-identical. (Wind Walk is size-DEFERRED at this lane — no leg is
// registered for it; its cast keeps today's log-only behavior rather than a
// half-model.)
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

import {
  handleTrueSeeing,
  handleArmorOfAgathys,
  handleGuardianOfFaith,
  handleFaithfulHound,
} from './triggerSpellsGz.js';
import { executeHandler } from '../../../../automation/index.js';

const CAMPAIGN_NAME = 'TestCampaign';
const playerStats = { name: 'Hero' };

describe('lane GZ trigger legs (code-synthesized automation tokens)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    executeHandler.mockResolvedValue({ type: 'popup', payload: { type: 'automation_info' } });
  });

  it('True Seeing dispatches {type:"true_seeing"} and propagates the popup', async () => {
    const spell = { name: 'True Seeing', duration: '1 hour' };

    const r = await handleTrueSeeing(spell, playerStats, CAMPAIGN_NAME, null);

    expect(r).toEqual({ handled: true, result: { automationPopup: { type: 'popup', payload: { type: 'automation_info' } } } });
    expect(executeHandler).toHaveBeenCalledWith(
      { name: 'True Seeing', spell, automation: { type: 'true_seeing' } },
      playerStats, CAMPAIGN_NAME, null
    );
  });

  it('Armor of Agathys dispatches {type:"armor_of_agathys"} with the roster threaded', async () => {
    const spell = { name: 'Armor of Agathys', duration: '1 hour' };

    const r = await handleArmorOfAgathys(spell, playerStats, CAMPAIGN_NAME, null, ['Hero']);

    expect(r.handled).toBe(true);
    expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'armor_of_agathys' });
    expect(executeHandler.mock.calls[0][4]).toEqual(['Hero']);
  });

  it('Guardian of Faith dispatches {type:"guardian_of_faith"}', async () => {
    const spell = { name: 'Guardian of Faith', duration: '8 hours' };

    const r = await handleGuardianOfFaith(spell, playerStats, CAMPAIGN_NAME, null, []);

    expect(r.handled).toBe(true);
    expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'guardian_of_faith' });
  });

  it('Faithful Hound dispatches {type:"faithful_hound"}', async () => {
    const spell = { name: 'Faithful Hound', duration: '8 hours' };

    const r = await handleFaithfulHound(spell, playerStats, CAMPAIGN_NAME, null, []);

    expect(r.handled).toBe(true);
    expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'faithful_hound' });
  });

  it('a disk automation byte wins over the synthesized token (spell.automation respected)', async () => {
    const spell = { name: 'Guardian of Faith', automation: { type: 'future_disk_lane' } };

    await handleGuardianOfFaith(spell, playerStats, CAMPAIGN_NAME, null, []);

    expect(executeHandler.mock.calls[0][0].automation).toEqual({ type: 'future_disk_lane' });
  });

  it('null handler results stay consumed-but-silent (no fabricated popup)', async () => {
    executeHandler.mockResolvedValue(null);

    const r = await handleArmorOfAgathys({ name: 'Armor of Agathys' }, playerStats, CAMPAIGN_NAME, null, []);

    expect(r).toEqual({ handled: true });
  });

  it('NEGATIVE gates: every other spell name declines all four legs (byte-identical generic path)', async () => {
    const spell = { name: 'Fireball', damage: { damage_type: 'Fire', damage_at_slot_level: { '3': '8d6' } } };

    expect(await handleTrueSeeing(spell, playerStats, CAMPAIGN_NAME, null)).toEqual({ handled: false });
    expect(await handleArmorOfAgathys(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(await handleGuardianOfFaith(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(await handleFaithfulHound(spell, playerStats, CAMPAIGN_NAME, null, [])).toEqual({ handled: false });
    expect(executeHandler).not.toHaveBeenCalled();
  });
});
