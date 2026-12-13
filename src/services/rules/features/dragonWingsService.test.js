// @maintained-by-ai 2026-12-12
// CLA-099 dragonWingsService lane — owns the service internals the sibling lanes
// explicitly delegate here (scope maps: dragonWingsHandler.test.js:9-11,
// restRules-constants.cla099-dragon-wings.test.js:12,
// clearExpirationEffects.dragon-wings-expiry.test.js:16): endDragonWingsBuff
// writes + log copy, isDragonWingsBuff, formatWingsDuration, and the four
// name/key constants.
// Expiry duplication (verified 2026-12-12): the live 'expired' producer is the
// INLINE handler at clearExpirationEffects.js:554-566, which re-implements this
// service's retire (same flag false-write, same log bytes at :563). No
// production caller passes 'expired' (live call-sites: CharSummary.jsx:326 and
// dragonWingsHandler.js:146, both 'retracted'), so the 'expired' case below is
// an export-contract pin: a byte edit here fails this file, while the sibling
// expiry lane independently pins the inline copy.
// Buff row is DISK-DERIVED, not transcribed: 2024 classes.json:11316 automation
// row { type:'dragon_wings', duration:'1_hour', flySpeed:60, hover:true }.
// Latch contract: the handler writes uses=usesAfter + active=true
// (dragonWingsHandler.js:100-101); THIS service writes active=false ONLY —
// retirement never refunds the once-per-Long-Rest use.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const store = { AberrantSorcerer: {} };

// Mock 1:1 with the service's two imports; store-fake keeps read-after-write
// semantics real (no behavior mocked away).
vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((name, key) => store[name]?.[key] ?? null),
  setRuntimeValue: vi.fn((name, key, value) => { store[name] = { ...store[name], [key]: value }; }),
}));

vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import {
  endDragonWingsBuff,
  isDragonWingsBuff,
  formatWingsDuration,
  DRAGON_WINGS_BUFF_NAME,
  DRAGON_WINGS_EFFECT,
  DRAGON_WINGS_USES_KEY,
  DRAGON_WINGS_ACTIVE_KEY,
} from './dragonWingsService.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const campaignName = 'test-campaign';
const HOLDER = 'AberrantSorcerer';

// Disk-derived standing buff (see header: classes.json:11316 row bytes).
const WINGS_BUFF = { name: 'Dragon Wings', effect: 'dragon_wings', duration: '1_hour', flySpeed: 60, hover: true };
const BLESS = { name: 'Bless', effect: 'bless' };

describe('CLA-099 dragonWingsService', () => {
  beforeEach(() => {
    // clearAllMocks only (NOT restoreAllMocks — it would strip the store-fake
    // and addEntry's mockResolvedValue implementations from the module mocks).
    vi.clearAllMocks();
    for (const k of Object.keys(store)) delete store[k];
    store.AberrantSorcerer = {};
  });

  it('exports the exact bytes the inline expiry copy and rest lane read as literals', () => {
    // clearExpirationEffects.js:555-565 and the rest-rule key list match these
    // against their own literals; drift here silently orphans their rows.
    expect(DRAGON_WINGS_BUFF_NAME).toBe('Dragon Wings');
    expect(DRAGON_WINGS_EFFECT).toBe('dragon_wings');
    expect(DRAGON_WINGS_USES_KEY).toBe('dragonWingsUses');
    expect(DRAGON_WINGS_ACTIVE_KEY).toBe('dragonWingsActive');
  });

  it('matches only the Dragon Wings buff — REAL near-miss disk names isolate each side', () => {
    expect(isDragonWingsBuff(WINGS_BUFF)).toBe(true);
    // 'Draconic Flight': real buff name (races.json:244, draconicFlightService.js:10) — name side must fail
    expect(isDragonWingsBuff({ name: 'Draconic Flight', effect: 'dragon_wings' })).toBe(false);
    // CLA-096's real effect byte (fly_speed_equals_walk_speed) — effect side must fail
    expect(isDragonWingsBuff({ name: 'Dragon Wings', effect: 'fly_speed_equals_walk_speed' })).toBe(false);
    expect(isDragonWingsBuff(null)).toBe(false);
    expect(isDragonWingsBuff(undefined)).toBe(false);
  });

  it('formats every enum branch and passes non-enums through untouched', () => {
    // OWNER duration law display copy (lane-5/L1-2 + lane C class-aware):
    // ≥1-minute strings carry the finite round math + the CLASS-TRUE
    // earlier-drain note (minutes 'combat' wording, hours 'rest' wording);
    // 'N_rounds' stays plain.
    expect(formatWingsDuration('1_hour')).toBe('1 hour (600 rounds at 1 round = 6 seconds; a rest ends it earlier)');       // CLA-099 F6 raw-enum fix
    expect(formatWingsDuration('2_hours')).toBe('2 hours (1200 rounds at 1 round = 6 seconds; a rest ends it earlier)');
    expect(formatWingsDuration('10_minutes')).toBe('10 minutes (100 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier)');
    expect(formatWingsDuration('3_rounds')).toBe('3 rounds');
    expect(formatWingsDuration('concentration')).toBe('concentration');
    expect(formatWingsDuration('')).toBe('');
  });

  it.each([
    ['retracted', 'AberrantSorcerer dismisses the draconic wings — Dragon Wings deactivated.'],
    // Bytes MUST stay identical to the live inline producer copy at
    // clearExpirationEffects.js:563 (pinned by the sibling expiry lane).
    ['expired', "AberrantSorcerer's draconic wings dissolve — Dragon Wings' duration has expired."],
    // Unknown reason falls back to the retract copy — never silent, never a crash.
    ['gm-adjudicated', 'AberrantSorcerer dismisses the draconic wings — Dragon Wings deactivated.'],
  ])('endDragonWingsBuff("%s"): strips only the wings buff, clears the flag false, logs the exact envelope, refunds no use', (reason, description) => {
    store[HOLDER].activeBuffs = [WINGS_BUFF, BLESS];
    store[HOLDER].dragonWingsActive = true;   // byte-written true by handler.js:101
    store[HOLDER].dragonWingsUses = 0;

    const removed = endDragonWingsBuff(HOLDER, campaignName, reason);

    expect(removed).toBe(true);
    expect(store[HOLDER].activeBuffs).toEqual([BLESS]);        // foreign buff survives
    expect(store[HOLDER].dragonWingsActive).toBe(false);       // latch false-clear
    expect(store[HOLDER].dragonWingsUses).toBe(0);             // use never refunded
    // Exact write budget: ONE spread buff write + the flag clear, nothing else.
    expect(setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(setRuntimeValue).toHaveBeenCalledWith(HOLDER, 'activeBuffs', [BLESS], campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith(HOLDER, 'dragonWingsActive', false, campaignName);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(campaignName, {
      type: 'ability_use',
      characterName: HOLDER,
      abilityName: 'Dragon Wings',
      description,
      timestamp: expect.any(Number),
    });
  });

  it('no-op without a standing wings buff: no buff-write, no log — flag still cleared (even on a fresh store)', () => {
    store[HOLDER].activeBuffs = [BLESS];
    store[HOLDER].dragonWingsActive = true;

    expect(endDragonWingsBuff(HOLDER, campaignName, 'retracted')).toBe(false);
    // Fresh character: getRuntimeValue returns null — the Array.isArray guard must not crash.
    expect(endDragonWingsBuff('FreshSorcerer', campaignName, 'retracted')).toBe(false);

    expect(addEntry).not.toHaveBeenCalled();
    // Exactly two writes — both the unconditional flag clear; no buff write at all.
    expect(setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(setRuntimeValue).toHaveBeenCalledWith(HOLDER, 'dragonWingsActive', false, campaignName);
    expect(setRuntimeValue).toHaveBeenCalledWith('FreshSorcerer', 'dragonWingsActive', false, campaignName);
  });

  it('log rejection is swallowed with the prefixed console.error — retirement still succeeds', async () => {
    store[HOLDER].activeBuffs = [WINGS_BUFF];
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('log down');
    addEntry.mockRejectedValueOnce(err);

    const removed = endDragonWingsBuff(HOLDER, campaignName, 'retracted');
    await Promise.resolve(); // drain the service's .catch microtask
    const logged = errSpy.mock.calls;
    errSpy.mockRestore();

    expect(removed).toBe(true);
    expect(store[HOLDER].activeBuffs).toEqual([]);
    expect(logged).toEqual([['[dragonWingsService] Error:', err]]);
  });
});