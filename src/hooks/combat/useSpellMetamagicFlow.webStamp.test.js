// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — caller-liveness lane kept (index.webDispatch marker delegates to it); added roster-forwarding pin
// SP-126: the live Web confirmer must stamp the REACHABLE automation type
// 'web_area_save' (the pre-fix 'web' stamp fell through executeHandler to
// null — slot + concentration paid, no saves, no Restrained, no logs).
// 2026-12-24: also pins the 5-arg roster forward — webAreaSaveHandler.js:213-231
// consumes the characters roster for its cast-time condition-immunity gate, so a
// dropped 5th arg would silently re-apply Web to immune targets.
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
  getMaterialRequirementMessage: vi.fn(() => null),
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
  // Field values mirror the current Web entry in public/data/spells.json.
  return {
    name: 'Web',
    level: 2,
    range: '60 feet',
    casting_time: '1 action',
    duration: 'Up to 1 hour',
    concentration: true,
    school: 'Conjuration',
    ...overrides,
  };
}

// Non-empty so the roster-forwarding assertion discriminates: an empty array
// would also match a broken forward that passes a fresh [].
const ROSTER = [{ name: 'Ally 1' }];

describe('useSpellMetamagicFlow — Web confirm stamp (SP-126)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handleWebConfirm dispatches automation type web_area_save with the real save DC and forwards the roster', async () => {
    const { result } = renderHook(() =>
      useSpellMetamagicFlow({ playerStats: playerStats, campaignName: 'test-campaign', onExecute: vi.fn(), setSecondaryTargetModal: null, characters: ROSTER, setPopupHtml: vi.fn() })
    );

    act(() => {
      result.current.gateMetamagic(makeSpell());
    });

    expect(result.current.pendingWeb).toBeTruthy();

    await act(async () => {
      await result.current.handleWebConfirm(['Zombie 1', 'Thug 1']);
    });

    // useConfirmableFlow deletes the pending op before applying — the modal closes.
    expect(result.current.pendingWeb).toBeFalsy();

    expect(executeHandler).toHaveBeenCalledTimes(1);
    const [action, , campaignName, , roster] = executeHandler.mock.calls[0];
    expect(action.automation.type).toBe('web_area_save');
    // DC derived via computeSaveDc's spellAbilities.saveDc fallback, not hardcoded.
    expect(action.automation.saveDc).toBe(playerStats.spellAbilities.saveDc);
    expect(action.automation.saveType).toBe('DEX');
    expect(action.metaCtx.targets).toEqual(['Zombie 1', 'Thug 1']);
    expect(campaignName).toBe('test-campaign');
    // areaExecute forwards the App roster as the 5th arg — the handler's
    // cast-time immunity gate (webCastTargetIsImmune) resolves player stats
    // from it; a dropped forward silently ignores immunity.
    expect(roster).toEqual(ROSTER);
  });
});
