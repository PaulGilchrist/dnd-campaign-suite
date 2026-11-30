// LANE WW2 W3 (owner dispatch 2026-11-30): gaseous/reverting SPELLCAST block.
// Two legs, one per machine phase, each riding an ESTABLISHED seam:
//  • gaseous minute — the disk-derived buff row carries blocksSpellcasting
//    (Wild Shape shape_shift twin), consumed by the existing
//    checkBlockedBySpellcastingBuff leg below; refusal type derives from the
//    buff effect → 'wind_walk_refused' (already the W13=A family name).
//  • reverting-to-CLOUD minute — the cloud buff is (correctly) not standing
//    while the authored condition still bars casting, so the WW2 leg in the
//    same function refuses via the refusalLog family + standard popup.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
  setRuntimeObject: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import * as runtimeState from '../../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../ui/logService.js';
import { checkBlockedBySpellcastingBuff } from './blockChecks.js';

const CAMPAIGN = 'test-campaign';
const PC = { name: 'Bard Bo' };
const SPELL = { name: 'Fireball', components: ['V', 'S'], level: 3 };

describe('WW2 W3 checkBlockedBySpellcastingBuff — Wind Walk legs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeState.getRuntimeValue.mockReturnValue(null);
  });

  it('gaseous buff (blocksSpellcasting byte) refuses via the existing leg: wind_walk_refused row + popup', async () => {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => (
      key === 'activeBuffs'
        ? [{ name: 'Wind Walk', effect: 'wind_walk', duration: '8 hours', flySpeed: 300, hover: false, resistanceTypes: ['Bludgeoning', 'Piercing', 'Slashing'], blocksSpellcasting: true, sourceCharacter: 'Druid Alice' }]
        : null
    ));

    const result = await checkBlockedBySpellcastingBuff(SPELL, PC, CAMPAIGN);

    expect(result?.automationPopup?.payload?.description).toContain('cannot be cast while Bard Bo is under Wind Walk');
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      automationType: 'wind_walk_refused',
    }));
  });

  it('reverting-to-cloud minute (no buff standing): refusalLog row + popup, cast refused', async () => {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => (
      key === 'windWalkForm'
        ? { phase: 'reverting', direction: 'to_cloud', source: 'Druid Alice', restriction: 'dash_or_revert' }
        : null
    ));

    const result = await checkBlockedBySpellcastingBuff(SPELL, PC, CAMPAIGN);

    expect(result?.automationPopup?.payload?.description).toContain('mid-Wind Walk transformation');
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'automation',
      automationType: 'wind_walk_refused',
      reason: 'wind_walk_transformation_in_progress',
      description: expect.stringContaining('Nothing spent.'),
    }));
  });

  it("'reverted' phase (normal form, spell clock live) casts freely — the restriction is a 'in this form' clause", async () => {
    runtimeState.getRuntimeValue.mockImplementation((name, key) => (
      key === 'windWalkForm'
        ? { phase: 'reverted', direction: null, source: 'Druid Alice', restriction: 'dash_or_revert' }
        : null
    ));

    const result = await checkBlockedBySpellcastingBuff(SPELL, PC, CAMPAIGN);
    expect(result).toBeNull();
    expect(addEntry).not.toHaveBeenCalled();
  });
});
