// @maintained-by-ai 2026-10-21
// CLA-096 lane: the draconicFlightService.js retirement seam ITSELF —
// isDraconicFlightBuff matcher identity (the EFFECT KEY — both 2024 disk rows
// share fly_speed_equals_walk_speed; exported constants pinned to disk
// canon) and endDraconicFlightBuff's RETRACT-path retire write + retracted
// log copy (under the REAL buff name) + latch neutrality (retiring never
// refunds the long-rest use). Triage head #20 regression: the Aasimar
// "Heavenly Wings" row shape strips + logs its real name — the strip matches
// the same family identity the buffHandler retract gate admits.
// Owner ruling 2026-12-14 (item 3 = B): the zero-caller 'expired' /
// 'incapacitated' reason legs and the reason-parameter façade were DELETED —
// this service's actual coverage is the retract path only (CharSummary.jsx
// badge remove + buffHandler.js re-click, both 'retracted'). The RAW end
// clauses live in their inline seams, owned by the sibling lanes:
// Delegated away, cited from each sibling header:
//  - automation/handlers/buffs/buffHandler.draconic-flight.test.js owns
//    "the requiredLevel BLOCK branch refusal copy + side-effect-free gate,
//    and the long-rest-recharge popup copy"; it MOCKS this service so the
//    retract DISPATCH is pinned there — the Aasimar "Heavenly Wings" row and
//    the honored false return (head #20) included — the bytes written live
//    here. Its gate reads the latch `=== true` (buffHandler.js).
//  - clearExpirationEffects.draconic-flight-expiry.test.js owns the
//    "Direct-handler contract of handleFlySpeedEqualsWalkSpeed" — the
//    duration-clock seam; its copy "duration has expired" is independent of
//    this service (the dead 'expired' row that near-missed it is gone).
//  - turnStartEffects.draconic-flight-incapacitated.test.js owns the
//    turn-start incapacitated face — endDraconicFlightIfIncapacitated in
//    turnStartEffects.js, inline by design.
//  - restRules-constants.cla096-draconic-flight.test.js owns SR zero-write /
//    LR null re-arm and the disk recharge/duration canon, asserting
//    "(draconicFlightService never touches the latch)" — that neutrality is
//    pinned here; re-arm (null) is theirs, never this service's.
// The service stores NO clock/date and stamps NO expiry field: retire is a
// filtered activeBuffs write only (10_minutes ≥ 1min ⇒ combat-scoped, honest
// to #1302's note that the latch cannot ride the buff).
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
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const campaignName = 'test-campaign';
const PLAYER = 'DragonbornTest';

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

const BLESS = { name: 'Bless', effect: 'bless' };

// The single live end face: the retraction copy. (The 'expired' /
// 'incapacitated' rows were zero-caller dead legs, deleted per owner ruling
// 2026-12-14 item 3B — the inline seams in turnStartEffects.js /
// clearExpirationEffects.js own their own copies.)
const RETRACT_COPY = `${PLAYER} retracts the spectral wings (no action required) — Draconic Flight ends.`;

const envelope = (description) => ({
  type: 'ability_use',
  characterName: PLAYER,
  abilityName: diskFeature.name,
  description,
  timestamp: expect.any(Number),
});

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

  it('retires on retract via ONE campaign-scoped spread write and never touches the latch', () => {
    store.DragonbornTest.activeBuffs = [DISK_BUFF, BLESS];
    store.DragonbornTest.draconicFlightUsed = true; // spent use from activation

    const removed = endDraconicFlightBuff(PLAYER, campaignName, 'retracted');

    expect(removed).toBe(true);
    expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER, 'activeBuffs', campaignName);
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'activeBuffs', [BLESS], campaignName);
    expect(store.DragonbornTest.activeBuffs).toEqual([BLESS]);
    // Refund-lie guard: retiring the wings must not write (nor null-clear)
    // any runtime key besides the filtered buff list (buffHandler.js:255
    // gate reads draconicFlightUsed === true; only LONG_REST nulls it).
    expect(setRuntimeValue.mock.calls.every(([, key]) => key === 'activeBuffs')).toBe(true);
    expect(addEntry).toHaveBeenCalledWith(campaignName, envelope(RETRACT_COPY));
  });

  it('strips the Aasimar Heavenly Wings row and logs under its REAL name (head #20 regression)', () => {
    // The Aasimar row shares the fly effect under a different name — the
    // retraction must ACTUALLY remove the buff and log the real name, never
    // silently no-op behind a "toggled OFF" popup.
    store.DragonbornTest.activeBuffs = [BLESS, HEAVENLY_BUFF];
    store.DragonbornTest.heavenlyWingsUsed = true; // spent use from the commit lane

    const removed = endDraconicFlightBuff(PLAYER, campaignName, 'retracted');

    expect(removed).toBe(true);
    expect(getRuntimeValue).toHaveBeenCalledWith(PLAYER, 'activeBuffs', campaignName);
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(setRuntimeValue).toHaveBeenCalledWith(PLAYER, 'activeBuffs', [BLESS], campaignName);
    expect(store.DragonbornTest.activeBuffs).toEqual([BLESS]);
    // Latch neutrality (same refund-lie guard as the Dragonborn row): the
    // heavenlyWingsUsed flag must survive the retract (LONG_REST re-arms it).
    expect(setRuntimeValue.mock.calls.every(([, key]) => key === 'activeBuffs')).toBe(true);
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: PLAYER,
      abilityName: HEAVENLY_BUFF.name,
      description: `${PLAYER} retracts the spectral wings (no action required) — ${HEAVENLY_BUFF.name} ends.`,
      timestamp: expect.any(Number),
    });
  });

  it('is a no-op without a standing spectral-wing buff (no write, no log)', () => {
    // No activeBuffs key at all (getRuntimeValue yields null). The third
    // 'retracted' argument is the live call-site shape (CharSummary.jsx /
    // buffHandler.js) — the 2-param signature must tolerate it.
    expect(endDraconicFlightBuff(PLAYER, campaignName, 'retracted')).toBe(false);
    // Foreign buffs only. The fly effect IS the family identity (both disk
    // rows are spectral wings), so the no-op baits are WRONG-effect rows —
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
