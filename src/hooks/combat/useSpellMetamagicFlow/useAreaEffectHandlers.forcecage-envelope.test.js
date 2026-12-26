// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// End-to-end regression pin for bug-5e-forcecage-stamps-2024-concentration-envelope:
// the ONLY lane a real sheet Forcecage cast rides is gateMetamagic →
// pendingForcecage → handleForcecageConfirm → forcecageService.triggerForcecage.
// The lane once HARDCODED the 2024 diskRow against executeHandler, so a '5e'
// host persisted the 2024 concentration envelope while disk (public/data/
// spells.json Forcecage: '1 hour', concentration FALSE) said 5e. Per-ruleset
// divergence is law (#1365): the 5e branch writes ZERO concentration.
// forcecageService is NOT mocked here — the bug lived at the lane×service
// seam, so the real forwarder runs and its mocked executeHandler terminal
// captures the committed action per host ruleset. Covered elsewhere, NOT here:
// service internals + disk canon (divergent disk rows, rules-absent default,
// name gate, slotLevel chain) by forcecageService.test.js; dispatch + popup by
// confirm-payloads.test.js; second-press no-op by useAreaEffectHandlers.
// slot-payment.test.js; unpaid refusal by useAreaEffectHandlers.unpaid-confirm
// .test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useSpellMetamagicFlow } from '../useSpellMetamagicFlow.js';
import { executeHandler } from '../../../services/automation/index.js';

vi.mock('../../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({
    creatures: [{ name: 'Goblin A' }, { name: 'Goblin B' }],
  })),
}));

vi.mock('../../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve(null)),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('../../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase()]),
}));

// Terminal capture: the handler-lane consumer receives exactly one action.
vi.mock('../../../services/automation/index.js', () => ({
  executeHandler: vi.fn(() => Promise.resolve(null)),
  applyAidEffect: vi.fn(),
  applyHeroesFeastEffect: vi.fn(),
  applyLesserRestorationEffect: vi.fn(),
  applyMageArmorEffect: vi.fn(),
  applyProtectionFromEvilAndGood: vi.fn(),
  applyShieldOfFaithEffect: vi.fn(),
  applyBaneEffect: vi.fn(),
  applyBlessEffect: vi.fn(),
  applyBeaconOfHopeEffect: vi.fn(),
  applyHolyAuraEffect: vi.fn(),
  applyHaste: vi.fn(),
  applyInvisibility: vi.fn(),
  applyGreaterInvisibility: vi.fn(),
  applyAuraOfLifeEffect: vi.fn(),
  applyAuraOfPurityEffect: vi.fn(),
  applyCircleOfPowerEffect: vi.fn(),
  applyCompulsionEffect: vi.fn(),
  applyAuraOfVitalityEffect: vi.fn(),
  applyDeathWardEffect: vi.fn(),
  applyFeignDeath: vi.fn(),
  applyHeroism: vi.fn(),
  applyLongstriderEffect: vi.fn(),
  applySpareTheDyingEffect: vi.fn(),
  applyEnhanceAbilityEffect: vi.fn(),
  applyResistanceEffect: vi.fn(),
  applyBarkskinEffect: vi.fn(),
  applyPassWithoutTraceEffect: vi.fn(),
  applyProtectionFromPoisonHandler: vi.fn(),
  applyStoneSkinHandler: vi.fn(),
  handleSanctuary: vi.fn(),
}));

global.fetch = vi.fn(() =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), text: () => Promise.resolve('') })
);

const CAMPAIGN = 'test-campaign';
const SPELL_ROWS = Object.fromEntries(
  JSON.parse(readFileSync('public/data/spells.json', 'utf8')).map((s) => [s.name, s])
);

function makePlayerStats(overrides = {}) {
  return { name: 'TestSorcerer', class: { name: 'Sorcerer' }, level: 20, proficiency: 6, spellAbilities: { saveDc: 14 }, ...overrides };
}

async function renderGated(spell, playerStats) {
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({
      playerStats,
      campaignName: CAMPAIGN,
      onExecute: vi.fn(),
      setSecondaryTargetModal: null,
      characters: [],
      setPopupHtml: vi.fn(),
    })
  );
  await act(async () => {
    await result.current.gateMetamagic(spell);
  });
  return result;
}

describe('useAreaEffectHandlers — Forcecage confirm-lane ruleset envelope (bug-5e-forcecage-stamps-2024-concentration-envelope)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // The committed envelope is the SERVICE's literal (forcecageService.js
  // hardcodes saveDc 'ability' + saveAbility 'CHA' — never read from disk;
  // those two faces intentionally diverge from the disk rows, documented in
  // forcecageService.test.js). The ruleset-DIVERGENT fields pinned here are
  // the bug's face: 5e ⇒ concentration false / '1 hour'; only a 2024 host may
  // carry the concentrated row. The rules-absent default arm is pinned at the
  // service seam (forcecageService.test.js) — the hook forwards playerStats
  // untouched, so it exercises no branch of its own.
  const ENVELOPE_ROWS = [
    {
      label: "rules:'5e' host",
      stats: makePlayerStats({ rules: '5e' }),
      auto: { type: 'forcecage', saveDc: 'ability', saveAbility: 'CHA', duration: '1 hour', concentration: false, ruleset: '5e', range: '100 feet' },
    },
    {
      label: "rules:'2024' host keeps its concentrated disk row",
      stats: makePlayerStats({ rules: '2024' }),
      auto: { type: 'forcecage', saveDc: 'ability', saveAbility: 'CHA', duration: 'Concentration, up to 1 hour', concentration: true, ruleset: '2024', range: '100 feet' },
    },
  ];

  for (const row of ENVELOPE_ROWS) {
    it(`${row.label}: committed action.automation is byte-equal to the host ruleset's envelope`, async () => {
      const result = await renderGated(SPELL_ROWS['Forcecage'], row.stats);
      expect(result.current.pendingForcecage).not.toBeNull();

      await act(async () => {
        await result.current.handleForcecageConfirm(['Goblin A']);
      });

      expect(executeHandler).toHaveBeenCalledTimes(1);
      const [action, stats, campaign, mapName] = executeHandler.mock.calls[0];
      // THE BROKEN FACE: pre-fix this block was the hardcoded 2024 envelope
      // for every host. Note the gate is armed with the 5e disk row even for
      // the 2024 host — the edition fields must come from the SERVICE's rules
      // branch, never from the spell row passed in.
      expect(action.automation).toEqual(row.auto);
      expect(action.name).toBe('Forcecage');
      expect(action.spell).toBe(SPELL_ROWS['Forcecage']);
      expect(action.spellSlotLevel).toBe(7);
      expect(action.metaCtx).toEqual({ creatures: ['Goblin A'] });
      expect(stats).toBe(row.stats);
      expect(campaign).toBe(CAMPAIGN);
      expect(mapName).toBeNull();
    });
  }
});
