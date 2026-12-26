// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// SP-056 WIRE IT lock (owner decision 2026-11-19): the grease/sleet zone
// clocks produced by greaseAreaSaveHandler.js / sleetStormHandler.js must
// reach a real EXPIRATION_HANDLERS consumer — pre-fix both types silently
// fell through as unknown, leaving the `_grease_<caster>` /
// `_sleetStorm_<caster>` tracking keys as ghosts forever (the recurring
// turn-start zone sweeps gate on them). Producer-side payloads are pinned in
// the handler tests; this file owns the consumer contract of the inline
// 'remove_grease_area' and 'remove_sleet_storm_area' entries
// (clearExpirationEffects.js), mirroring the dragon-wings-expiry.test.js
// shape. Grease nulls its tracking key and sweeps its own lane's `grease`
// tes (clear_silence_zone precedent — foreign casters' tes survive); sleet
// is a bare tracking-key null (its `sleet_storm` tes keep the
// concentration-break sweep lane). Neither leg logs.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
  default: { getName: vi.fn((val) => String(val)) },
}));

vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(),
}));

vi.mock('../../ui/storage.js', () => ({
  default: { set: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../../combat/concentration/concentrationService.js', () => ({
  breakConcentration: vi.fn(),
  cleanupConcentrationEffects: vi.fn(),
  restoreSuppressedConditions: vi.fn(),
}));

vi.mock('../../automation/handlers/spells/polymorphService.js', () => ({ revertPolymorph: vi.fn() }));
vi.mock('../../automation/handlers/spells/animalShapesService.js', () => ({ revertAnimalShapes: vi.fn() }));
vi.mock('../../automation/handlers/spells/truePolymorphService.js', () => ({ revertTruePolymorph: vi.fn() }));
vi.mock('../../automation/handlers/spells/shapechangeService.js', () => ({ revertShapechange: vi.fn() }));
vi.mock('../../combat/summons/summonedCreatureService.js', () => ({ removeSummonedCreatures: vi.fn() }));
vi.mock('../../combat/conditions/targetEffectDefinitions.js', () => ({ registerTargetEffect: vi.fn() }));
vi.mock('../../ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

import { clearExpirationEffects } from './clearExpirationEffects.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const campaignName = 'test-campaign';
const caster = 'TestWizard';
const GREASE_KEY = '_grease_TestWizard';
const SLEET_KEY = '_sleetStorm_TestWizard';

const GREASE_TE = { target: 'Goblin', effect: 'grease', source: caster, dc: 13, duration: '1_minute' };
const FOREIGN_GREASE_TE = { target: 'Goblin', effect: 'grease', source: 'OtherWizard', dc: 15, duration: '1_minute' };
const SLEET_TE = { target: 'Goblin', effect: 'sleet_storm', source: caster, dc: 13, duration: 'concentration' };

const greaseExpiry = [{ type: 'remove_grease_area', greaseKey: GREASE_KEY }];
const sleetExpiry = [{ type: 'remove_sleet_storm_area', sleetKey: SLEET_KEY }];

describe('SP-056 zone expiry legs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('remove_grease_area expiry', () => {
    it('nulls the tracking key and strips only this caster\'s grease tes (foreign twins survive)', () => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'targetEffects') return [GREASE_TE, FOREIGN_GREASE_TE, SLEET_TE];
        return null;
      });

      clearExpirationEffects(greaseExpiry, caster, caster, campaignName);

      // Exact write budget: tracking-key null + one filtered te rewrite.
      expect(setRuntimeValue).toHaveBeenCalledTimes(2);
      expect(setRuntimeValue).toHaveBeenCalledWith(caster, GREASE_KEY, null, campaignName);
      // Own grease te goes; the other caster's grease te and the sleet te stand.
      expect(setRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects', [FOREIGN_GREASE_TE, SLEET_TE], campaignName);
      // Silent expiry — sibling nullers (clear_runtime_value) log nothing.
      expect(addEntry).not.toHaveBeenCalled();
    });

    it.each([
      ['no grease te stands', [SLEET_TE]],
      ['the campaign targetEffects store is corrupt', 'not-an-array'],
    ])('nulls the tracking key with zero te writes when %s', (_case, targetEffects) => {
      getRuntimeValue.mockImplementation((name, key) => {
        if (name === 'campaign' && key === 'targetEffects') return targetEffects;
        return null;
      });

      clearExpirationEffects(greaseExpiry, caster, caster, campaignName);

      // Exact write budget: tracking-key null only — no te rewrite.
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith(caster, GREASE_KEY, null, campaignName);
    });
  });

  describe('remove_sleet_storm_area expiry', () => {
    it('nulls the sleet zone tracking key — one write, zero reads, no log', () => {
      clearExpirationEffects(sleetExpiry, caster, caster, campaignName);

      // Exact contract: the bare tracking-key null, nothing else. Zero
      // reads prove no te sweep — the sleet_storm tes keep their
      // concentration-break lane.
      expect(setRuntimeValue).toHaveBeenCalledTimes(1);
      expect(setRuntimeValue).toHaveBeenCalledWith(caster, SLEET_KEY, null, campaignName);
      expect(getRuntimeValue).not.toHaveBeenCalled();
      expect(addEntry).not.toHaveBeenCalled();
    });
  });
});
