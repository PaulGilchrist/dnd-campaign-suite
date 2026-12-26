// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-23
// S136 (owner "WIRE IT" 2026-11-19 dispatch wiring — 9d9bd0c01 follow-on):
// the grease confirm leg must stamp the REACHABLE automation type
// 'grease_area_save' through the gated chooser lane — the webStamp.test.js
// twin. Pre-wiring the grease cast fell through to executeSpellCast, whose
// lanes consume only the SAVE half of the two-entry [save_only,
// grease_area_save] disk row (the generic gate's `!row.automation.type`
// screen skips arrays; executeHandler's array branch filters both halves),
// so handleGreaseAreaSave.handle() — the sole writer of the `_grease_`
// tracking key the turn-start reader lane consumes — never ran. This pin
// owns the DISPATCH leg (gate → pending → confirm → executeHandler envelope
// + the canonical spell row); the reader leg is owned by
// expireStaleEffects.grease.test.js and the handler's own cast log by
// greaseAreaSaveHandler.handle.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(() => Promise.resolve({ type: 'humanoid' })),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [{ name: 'Zombie 1', type: 'monster' }, { name: 'Thug 1', type: 'monster' }],
  })),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => ''),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase()]),
}));

vi.mock('../../services/automation/index.js', () => ({
  executeHandler: vi.fn(() => Promise.resolve(null)),
}));

global.fetch = vi.fn(() => Promise.resolve({
  ok: true,
  status: 200,
  json: () => Promise.resolve({ creatures: [] }),
  text: () => Promise.resolve(''),
}));

Object.defineProperty(window, 'dispatchEvent', {
  value: vi.fn(),
  writable: true,
});

import { executeHandler } from '../../services/automation/index.js';
import { addEntry } from '../../services/ui/logService.js';

const CAMPAIGN = 'test-campaign';

const playerStats = {
  name: 'DivinationWizard',
  level: 20,
  class: { name: 'Wizard' },
  proficiency: 6,
  abilities: [{ name: 'Intelligence', bonus: 5 }],
  spellAbilities: { saveDc: 19 },
  spellcastingAbility: 'intelligence',
};

function makeSpell(overrides = {}) {
  // Field values mirror the current Grease entry in public/data/spells.json.
  return {
    name: 'Grease',
    level: 1,
    range: '60 feet',
    casting_time: '1 action',
    duration: '1 minute',
    concentration: false,
    school: 'Conjuration',
    ...overrides,
  };
}

describe('useSpellMetamagicFlow — Grease confirm stamp (S136 dispatch wiring)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handleGreaseConfirm dispatches automation type grease_area_save with the real save DC + one canonical spell row', async () => {
    const { result } = renderHook(() =>
      useSpellMetamagicFlow({ playerStats: playerStats, campaignName: CAMPAIGN, onExecute: vi.fn(), setSecondaryTargetModal: null, characters: [], setPopupHtml: vi.fn() })
    );

    act(() => {
      result.current.gateMetamagic(makeSpell());
    });

    expect(result.current.pendingGrease).toBeTruthy();

    await act(async () => {
      await result.current.handleGreaseConfirm(['Zombie 1', 'Thug 1']);
    });

    // useConfirmableFlow deletes the pending op before applying — the modal closes.
    expect(result.current.pendingGrease).toBeFalsy();

    expect(executeHandler).toHaveBeenCalledTimes(1);
    const [action, , campaignName] = executeHandler.mock.calls[0];
    expect(action.automation.type).toBe('grease_area_save');
    // DC derived via computeSaveDc's spellAbilities.saveDc fallback, not hardcoded.
    expect(action.automation.saveDc).toBe(playerStats.spellAbilities.saveDc);
    expect(action.automation.saveType).toBe('DEX');
    expect(action.metaCtx.targets).toEqual(['Zombie 1', 'Thug 1']);
    expect(campaignName).toBe(CAMPAIGN);

    // The log row lands: exactly one canonical type:'spell' cast row for the
    // gated cast (the confirm lane's stampCastRow — the areaExecute leg itself
    // publishes no second row).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      characterName: playerStats.name,
      spellName: 'Grease',
      targets: ['Zombie 1', 'Thug 1'],
    }));
  });

  it('handleGreaseSkip on an unpaid pending dispatches nothing and logs nothing', async () => {
    const { result } = renderHook(() =>
      useSpellMetamagicFlow({ playerStats: playerStats, campaignName: CAMPAIGN, onExecute: vi.fn(), setSecondaryTargetModal: null, characters: [], setPopupHtml: vi.fn() })
    );

    act(() => {
      result.current.gateMetamagic(makeSpell());
    });
    expect(result.current.pendingGrease).toBeTruthy();

    await act(async () => {
      result.current.handleGreaseSkip();
    });

    // The gate arms UNPAID (createConfirmHandler pays at CONFIRM) — the skip
    // dismisses with NO phantom cast row and NO refund (the 2026-11-15
    // pay-state gate family).
    expect(executeHandler).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(result.current.pendingGrease).toBeFalsy();
  });
});