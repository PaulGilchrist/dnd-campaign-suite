// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 01:12:54
// S136 (owner "WIRE IT" 2026-11-19 dispatch wiring — 9d9bd0c01 follow-on):
// the grease confirm leg must stamp the REACHABLE automation type
// 'grease_area_save' through the gated chooser lane — the webStamp.test.js
// twin. Pre-wiring the grease cast fell through to executeSpellCast, whose
// lanes consume only the SAVE half of the two-entry [save_only,
// grease_area_save] disk row (the generic gate's `!row.automation.type`
// screen skips arrays; executeHandler's array branch filters both halves),
// so handleGreaseAreaSave.handle() — the sole writer of the `_grease_`
// tracking key the turn-start reader lane consumes — never ran. This file
// owns the DISPATCH face: gate → pending → confirm → executeHandler envelope
// (type / DC / saveType / targets / roster) + the one canonical spell row.
// Owned elsewhere — do NOT re-add here:
//  - the reader leg: expireStaleEffects.grease.test.js; the handler's own
//    cast log + area-save mechanics: greaseAreaSaveHandler.handle.test.js /
//    .areaSave.test.js;
//  - the unpaid-SKIP face (armed unpaid → dismiss, zero writes): the
//    every-gated-spell sweep in useSpellMetamagicFlow.skip.test.js — Grease
//    is a table row there, disk-projected and non-vacuity-guarded, with a
//    strictly stronger census (log + slot ledger + free-cast + dispatch +
//    pay). This file's former per-spell skip pin was a strict subset of that
//    sweep and was removed in the 2026-12-28 maintenance pass;
//  - the unpaid-CONFIRM refusal face (slotConsumed:false): the s293 family
//    (useSpellMetamagicGates / useMetamagicHandler .s293-unpaid-refusal);
//  - confirm breadth (executeHandler called once, no popup): confirm-payloads
//    .test.js — this file pins the grease PAYLOAD CONTENTS the table row
//    does not.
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

// The confirm-lane rider seam (fireConfirmLaneRider) fires for every gated
// confirm — the house mock shape (skip.test.js / confirm-payloads.test.js)
// so the seam resolves instead of erroring into its own catch.
vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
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

// Non-empty so the roster-forwarding assertion discriminates (the webStamp /
// SP-126 rationale): an empty array would also match a broken forward that
// passes a fresh []. greaseAreaSaveHandler.handle resolves cast-time
// condition immunity from this roster (greaseCastTargetIsImmune →
// resolveCastTargetStats) — a dropped 5th arg would silently re-apply Grease
// to immune targets.
const ROSTER = [{ name: 'Ally 1' }];

const playerStats = {
  name: 'DivinationWizard',
  level: 20,
  class: { name: 'Wizard' },
  proficiency: 6,
  abilities: [{ name: 'Intelligence', bonus: 5 }],
  // 17 ≠ 8+5+6 — a fabricated or formula-derived DC cannot satisfy the pin;
  // it forces the pass-through of the caster's cached spellAbilities.saveDc,
  // the only face gateGrease leaves (it stamps no pending.spellSaveDc).
  spellAbilities: { saveDc: 17 },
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

  it('handleGreaseConfirm dispatches automation type grease_area_save with the real save DC, the picker targets, the roster and one canonical spell row', async () => {
    const { result } = renderHook(() =>
      useSpellMetamagicFlow({ playerStats: playerStats, campaignName: CAMPAIGN, onExecute: vi.fn(), setSecondaryTargetModal: null, characters: ROSTER, setPopupHtml: vi.fn() })
    );

    await act(async () => {
      await result.current.gateMetamagic(makeSpell());
    });

    expect(result.current.pendingGrease).toBeTruthy();

    await act(async () => {
      await result.current.handleGreaseConfirm(['Zombie 1', 'Thug 1']);
    });

    // useConfirmableFlow deletes the pending op before applying — the modal closes.
    expect(result.current.pendingGrease).toBeFalsy();

    expect(executeHandler).toHaveBeenCalledTimes(1);
    const [action, , campaignName, , roster] = executeHandler.mock.calls[0];
    expect(action.automation.type).toBe('grease_area_save');
    // DC passes through the caster's cached spellAbilities.saveDc (computeSaveDc's
    // fallback — gateGrease stamps no pending.spellSaveDc), not a fabricated one.
    expect(action.automation.saveDc).toBe(playerStats.spellAbilities.saveDc);
    expect(action.automation.saveType).toBe('DEX');
    expect(action.metaCtx.targets).toEqual(['Zombie 1', 'Thug 1']);
    expect(campaignName).toBe(CAMPAIGN);
    // areaExecute forwards the App roster as the 5th arg — the handler's
    // cast-time immunity gate resolves player stats from it.
    expect(roster).toEqual(ROSTER);

    // The log row lands: exactly one canonical type:'spell' cast row for the
    // gated cast (the confirm lane's 'pre' stamp — the areaExecute leg itself
    // publishes no second row).
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'spell',
      characterName: playerStats.name,
      spellName: 'Grease',
      targets: ['Zombie 1', 'Thug 1'],
    }));
  });
});
