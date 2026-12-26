// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CLA-096 lane: the draconicFlightService.js retirement seam ITSELF —
// isDraconicFlightBuff matcher identity (the EFFECT KEY: both 2024 disk rows
// share fly_speed_equals_walk_speed; exported constants pinned to disk canon)
// and endDraconicFlightBuff's RETRACT path — one filtered activeBuffs write,
// the real-name retract log, and latch neutrality (retiring never refunds the
// long-rest use; the service stores no clock and stamps no expiry field).
// Owner ruling 2026-12-14 (item 3 = B): the zero-caller 'expired' /
// 'incapacitated' reason legs and the reason-parameter façade were DELETED —
// the live callers (CharSummary.jsx badge remove, buffHandler.js re-click) are
// both on the retracted face, and the 'retracted' third argument is ignored.
// Lane borders (delegated away, cited from each sibling header):
//  - automation/handlers/buffs/buffHandler.draconic-flight.test.js owns the
//    activation/refusal gates and the retract DISPATCH (it MOCKS this service,
//    pinning the honored false return — the bytes written live here).
//  - clearExpirationEffects.draconic-flight-expiry.test.js owns the
//    duration-clock expiry copy.
//  - turnStartEffects.draconic-flight-incapacitated.test.js owns the
//    turn-start incapacitated face.
//  - restRules-constants.cla096-draconic-flight.test.js owns the SR zero-write /
//    LR null latch re-arm; this file pins that a retract never writes the
//    latch at all.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import races2024 from '../../../../public/data/2024/races.json' with { type: 'json' };

const store = { DragonbornTest: {} };

// Mock surface = the service's only two real imports, 1:1 (no dead mocks).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[name]?.[key] ?? null),
  setRuntimeValue: vi.fn((name, key, value) => { store[name] = { ...store[name], [key]: value }; }),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import {
  endDraconicFlightBuff,
  isDraconicFlightBuff,
  DRACONIC_FLIGHT_BUFF_NAME,
  DRACONIC_FLIGHT_EFFECT,
} from './draconicFlightService.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const campaignName = 'test-campaign';
const PLAYER = 'DragonbornTest';
const BLESS = { name: 'Bless', effect: 'bless' };

// Disk canon, derived programmatically (never transcribed): 2024 races.json
// Draconic Flight automation row (recharge long_rest + duration 10_minutes
// already pinned on disk by restRules-constants.cla096-draconic-flight.test.js).
function findFeature(node, name) {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findFeature(child, name);
      if (found) return found;
    }
    return null;
  }
  if (node && typeof node === 'object') {
    if (node.name === name && node.automation) return node;
    for (const child of Object.values(node)) {
      const found = findFeature(child, name);
      if (found) return found;
    }
  }
  return null;
}

const diskFeature = findFeature(races2024, 'Draconic Flight');
const DISK_BUFF = {
  name: diskFeature.name,
  effect: diskFeature.automation.effect,
  duration: diskFeature.automation.duration,
};

// Head #20 regression fixture: the Aasimar "Heavenly Wings" row shares the
// fly effect under a DIFFERENT name — its feature automation is an ARRAY
// (temp_buff + attack_rider); automation[0] is the temp_buff row the retract
// lane rides. Derived programmatically (never transcribed).
const heavenlyWingsFeature = findFeature(races2024, 'Heavenly Wings');
const HEAVENLY_WINGS_TEMP_BUFF = heavenlyWingsFeature.automation[0];
const HEAVENLY_BUFF = {
  name: heavenlyWingsFeature.name,
  effect: HEAVENLY_WINGS_TEMP_BUFF.effect,
  duration: HEAVENLY_WINGS_TEMP_BUFF.duration,
};

describe('CLA-096 draconicFlightService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    addEntry.mockResolvedValue(undefined); // re-seed the Promise contract
    store.DragonbornTest = {};
  });

  it('exports matcher constants equal to the disk canon; the matcher is the EFFECT KEY (the whole spectral-wing family)', () => {
    expect(DRACONIC_FLIGHT_BUFF_NAME).toBe(diskFeature.name);
    expect(DRACONIC_FLIGHT_EFFECT).toBe(diskFeature.automation.effect);
    // The disk-derived row itself must match.
    expect(isDraconicFlightBuff(DISK_BUFF)).toBe(true);
    // Head #20 regression: the Aasimar "Heavenly Wings" row shares the fly
    // effect under a DIFFERENT name — the strip must match it; a name-locked
    // matcher silently no-oped every non-Dragonborn retraction.
    expect(isDraconicFlightBuff(HEAVENLY_BUFF)).toBe(true);
    // Wrong-effect baits, REAL names: dragon_wings is dragonWingsService.js
    // (DRAGON_WINGS_EFFECT) — the effect side must fail even for the
    // service's own namesake.
    expect(isDraconicFlightBuff({ name: DRACONIC_FLIGHT_BUFF_NAME, effect: 'dragon_wings' })).toBe(false);
    expect(isDraconicFlightBuff(null)).toBe(false);
    expect(isDraconicFlightBuff(undefined)).toBe(false);
  });

  // Both disk rows ride the one retraction path (same execution shape, two
  // fixtures): the strip removes the family buff, preserves foreign buffs in
  // ONE campaign-scoped write, logs under the REAL buff name, and never
  // touches the spent long-rest latch.
  it.each([
    { label: 'Dragonborn Draconic Flight row', buff: DISK_BUFF, latchKey: 'draconicFlightUsed' },
    { label: 'Aasimar Heavenly Wings row (head #20: same fly effect, other name)', buff: HEAVENLY_BUFF, latchKey: 'heavenlyWingsUsed' },
  ])('retires the standing $label: one filtered write, real-name retract log, latch untouched', ({ buff, latchKey }) => {
    store.DragonbornTest.activeBuffs = [BLESS, buff];
    store.DragonbornTest[latchKey] = true; // spent use from activation

    const removed = endDraconicFlightBuff(PLAYER, campaignName);

    expect(removed).toBe(true);
    // One write only: the filtered survivor list, campaign-scoped.
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'activeBuffs', [BLESS], campaignName);
    expect(store.DragonbornTest.activeBuffs).toEqual([BLESS]);
    // Refund-lie guard: the spent latch survives the retract (only the
    // Long Rest batch re-arms it — restRules-constants.cla096 owns that leg).
    expect(store.DragonbornTest[latchKey]).toBe(true);
    // The retract log names the REAL buff (head #20: never a hardcoded
    // 'Draconic Flight' behind the Aasimar row).
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: PLAYER,
      abilityName: buff.name,
      description: `${PLAYER} retracts the spectral wings (no action required) — ${buff.name} ends.`,
      timestamp: expect.any(Number),
    });
  });

  it('is a no-op without a standing spectral-wing buff (no write, no log)', () => {
    // No activeBuffs key at all (the store yields null).
    expect(endDraconicFlightBuff(PLAYER, campaignName)).toBe(false);
    // Foreign buffs only. The fly effect IS the family identity (both disk
    // rows are spectral wings), so the no-op bait is a WRONG-effect row —
    // dragon_wings is dragonWingsService.js's effect.
    const DRAGON_WINGS_BUFF = { name: 'Dragon Wings', effect: 'dragon_wings' };
    store.DragonbornTest.activeBuffs = [BLESS, DRAGON_WINGS_BUFF];
    expect(endDraconicFlightBuff(PLAYER, campaignName)).toBe(false);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(store.DragonbornTest.activeBuffs).toEqual([BLESS, DRAGON_WINGS_BUFF]);
  });

  it('still strips the buff when the log write rejects, reporting the prefixed error', async () => {
    store.DragonbornTest.activeBuffs = [DISK_BUFF];
    addEntry.mockRejectedValueOnce(new Error('SSE down'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(endDraconicFlightBuff(PLAYER, campaignName)).toBe(true);
    expect(store.DragonbornTest.activeBuffs).toEqual([]);
    await Promise.resolve(); // let the service's addEntry().catch(...) microtask run
    expect(errSpy).toHaveBeenCalledWith('[draconicFlightService] Error:', expect.any(Error));

    errSpy.mockRestore();
  });
});