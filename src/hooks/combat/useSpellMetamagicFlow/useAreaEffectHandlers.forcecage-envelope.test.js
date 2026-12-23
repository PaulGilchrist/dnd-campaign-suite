// @maintained-by-ai 2026-12-04
// Envelope authority for the RAW area-helper Forcecage confirm lane — the live
// regression pin for bug-5e-forcecage-stamps-2024-concentration-envelope.
// The gate flow (sheet cast → spellGates.gateForcecage → CreatureSelectionModal
// area helper → handleForcecageConfirm) is the ONLY lane a real sheet cast
// rides; it previously HARDCODED the 2024 diskRow (duration 'Concentration, up
// to 1 hour', concentration true, ruleset '2024') straight against
// executeHandler, so a caster whose rules field is '5e' persisted the 2024
// concentration envelope: te row {duration:'concentration', concentration:true}
// + a board-row addConcentration object — while disk (public/data/spells.json
// Forcecage: '1 hour', concentration FALSE, SRD non-concentrated), the served
// file, and the sheet's own popup all said 5e. Per-ruleset divergence is law
// (#1365 / owner ruling D3=B-then-A): the 5e branch writes ZERO concentration.
// The lane now delegates to forcecageService.triggerForcecage (the sole branch
// producer, sibling idiom useComplexSpellHandlers.js:183 handleBanishmentConfirm
// → triggerBanishment); this file pins the END-TO-END action bytes the
// handler-lane consumer receives per host ruleset — the exact shape that was
// broken. forcecageService is NOT mocked here: the bug lived at the
// lane×service seam, so the real forwarder runs and its mocked executeHandler
// terminal captures the committed action. Payment/material/log ownership is
// pinned by the sibling useAreaEffectHandlers.slot-payment.test.js; the service
// internals by forcecageService.test.js.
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
const SPELL_ROWS_2024 = (() => {
  const data = JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8'));
  return Object.fromEntries((data.spells || data).map((s) => [s.name, s]));
})();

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

  // Disk canon re-read (never trusted from literals): the rows DIVERGE.
  it('disk precondition: 5e row is NON-concentrated, 2024 row concentrated', () => {
    expect(SPELL_ROWS['Forcecage'].automation).toMatchObject({ duration: '1 hour', concentration: false });
    expect(SPELL_ROWS_2024['Forcecage'].automation).toMatchObject({ duration: 'Concentration, up to 1 hour', concentration: true });
  });

  // The committed envelope is the SERVICE's literal (forcecageService.js:32-38
  // hardcodes saveDc 'ability' + saveAbility 'CHA' — never read from disk).
  // Since S138 (#1233, 2026-12-23) these literals DIVERGE from the disk rows on
  // the saveDc face: disk carries the book-true 'spell_save_dc' token (the
  // book's general rule grants the CASTER's spellcasting ability; 'CHA' fits
  // only Bard/Warlock, never Wizard/INT), while the service keeps the pre-S117
  // literal — forcecageHandler's resolveForcecageDc overrides it to
  // spellAbilities.saveDc, so the player-lane DC resolves book-true on both
  // shapes (see forcecageService.test.js's AUTO comment). The ruleset-DIVERGENT
  // fields (duration/concentration/ruleset) below still mirror disk byte-for-
  // byte — that is the face this file's bug-pin owns.
  // S213 #1240 face (b) adds a THIRD divergent face: the disk rows now author
  // saveType 'CHA' (the book's target save — "must first make a Charisma saving
  // throw", both editions; the live lane hardcodes it at forcecageHandler.js
  // :235 save listener + :370 te stamp) while the SERVICE envelope carries no
  // saveType field at all (the disk block stays consumer-dead; service
  // alignment = the same filed owner follow-on as the saveDc face).
  const ENVELOPE_ROWS = [
    {
      label: "rules:'5e' host",
      stats: makePlayerStats({ rules: '5e' }),
      auto: { type: 'forcecage', saveDc: 'ability', saveAbility: 'CHA', duration: '1 hour', concentration: false, ruleset: '5e', range: '100 feet' },
    },
    {
      label: 'rules-absent host defaults to the 5e branch (rulesFactory.js:27 idiom)',
      stats: makePlayerStats(),
      auto: { type: 'forcecage', saveDc: 'ability', saveAbility: 'CHA', duration: '1 hour', concentration: false, ruleset: '5e', range: '100 feet' },
    },
    {
      label: "rules:'2024' host keeps its concentrated disk row",
      stats: makePlayerStats({ rules: '2024' }),
      auto: { type: 'forcecage', saveDc: 'ability', saveAbility: 'CHA', duration: 'Concentration, up to 1 hour', concentration: true, ruleset: '2024', range: '100 feet' },
    },
  ];

  for (const row of ENVELOPE_ROWS) {
    it(`${row.label}: committed action.automation is byte-equal to the ruleset's SERVICE envelope (edition fields mirror disk; the saveDc face diverged at S138 #1233 and the saveType face at S213 #1240 — see the ENVELOPE_ROWS comment)`, async () => {
      const result = await renderGated(SPELL_ROWS['Forcecage'], row.stats);
      expect(result.current.pendingForcecage).not.toBeNull();

      await act(async () => {
        await result.current.handleForcecageConfirm(['Goblin A']);
      });

      expect(executeHandler).toHaveBeenCalledTimes(1);
      const [action, stats, campaign, mapName] = executeHandler.mock.calls[0];
      // THE BROKEN FACE: pre-fix this block was the hardcoded 2024 envelope for
      // every host. 5e ⇒ concentration false / '1 hour'; only 2024 may carry true.
      expect(action.automation).toEqual(row.auto);
      if (row.auto.ruleset === '5e') {
        expect(action.automation.concentration).toBe(false);
        expect('concentration' in action.automation).toBe(true); // false byte, not absent
      }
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
