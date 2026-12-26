// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Complex-lane dispatch seam for useSpellMetamagicFlow: the two gate eligibility
// faces no sibling pins, plus the Stone Skin consume → apply → log → clear
// lifecycle through the FULL hook on the 2024 disk row.
// Owns: (1) TARGET ELIGIBILITY — Protection from Poison gates includeCaster (RAW
// touch spell: the caster is a valid target) while Stone Skin excludes the caster
// (willing-creature-only); the gate.test.js registry rows carry no caster flags
// for these two, so the faces are pinned here. (2) The Stone Skin confirm
// lifecycle: the Diamond Dust leg, the synthesized protection_from_energy
// automation payload (type + B/P/S damageTypes + the row-read duration + the
// willing_creature target token that routes buffHandler resolution to the chosen
// target instead of the caster), the cast row, and the pending clear.
// Removed as siblings' stronger coverage: the unarmed-lane no-op guards for all
// three complex lanes (handler-guards.test.js sweeps every guarded handler with
// the full zero-side-effect contract — dispatch/pay/log/refund/apply + exposure
// by name; Stone Skin's additionally pinned in useCustomHandlers.stoneSkin.
// test.js) and the Enhance Ability gate row (caster-inclusive pending →
// gate.test.js; stage 'ability' entry + full lifecycle → gate-two-stage.test.js).
// Stone Skin confirm internals (slot+dust pay seam, skip legs, corrupt-pending
// belt) → useCustomHandlers.stoneSkin.test.js; PFP confirm internals →
// useCustomHandlers.protectionFromPoison.test.js; popup payloads →
// confirm-payloads.test.js. Stone Skin fields are disk-derived from
// public/data/2024/spells.json (lv4, Action, Touch).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { addEntry } from '../../services/ui/logService.js';
import { applyStoneSkinHandler } from '../../services/automation/index.js';
import { consumeMaterial } from '../../services/rules/spells/materialComponents.js';

// ─── Mocks (only what the dispatch/gate lanes actually touch) ─────────────────

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// useConfirmableFlow.fireConfirmLaneRider imports both riders on every confirm —
// stub them so the riders seam stays out of this dispatch lane's assertions.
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
    creatures: [
      { name: 'Goblin A' },
      { name: 'Goblin B' },
      { name: 'Goblin C' },
    ],
  })),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../services/automation/index.js', () => ({
  applyEnhanceAbilityEffect: vi.fn(() => Promise.resolve(null)),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve(null)),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => 3),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../useAllySelection.js', () => ({
  getAllyList: vi.fn((casterName) => [casterName.toLowerCase()]),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {} })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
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

// ─── Fixtures ───────────────────────────────────────────────────────────────────

const CAMPAIGN = 'TestCampaign';

const SPELL_ROWS = Object.fromEntries(
  JSON.parse(readFileSync('public/data/2024/spells.json', 'utf8')).map((s) => [s.name, s])
);

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestSorcerer',
    class: { name: 'Sorcerer' },
    level: 5,
    ...overrides,
  };
}

// Render the flow and gate the spell so its lane pending arms.
async function renderGated(spell, { onExecute = vi.fn(), playerStats = makePlayerStats() } = {}) {
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({ playerStats, campaignName: CAMPAIGN, onExecute, setSecondaryTargetModal: null, characters: [], setPopupHtml: vi.fn() })
  );
  await act(async () => {
    await result.current.gateMetamagic(spell);
  });
  return { result, onExecute, spell };
}

// ─── Dispatch registry: the two target-eligibility faces no sibling pins ───────
// gate.test.js arms both pendings but its registry rows carry no caster flags
// for these two spells, so the includeCaster vs willing-only faces live here.

const ELIGIBILITY_ROWS = [
  // includeCaster gate (spellGates.js protectionFromPoison): RAW touch spell —
  // the caster is a valid target and leads the picker list.
  { spell: 'Protection from Poison', pending: 'pendingProtectionFromPoison', targets: ['TestSorcerer', 'Goblin A', 'Goblin B', 'Goblin C'] },
  // Caster-excluded gate: Stone Skin targets a WILLING creature other than the
  // caster — the picker lists the other combatants only.
  { spell: 'Stone Skin', pending: 'pendingStoneSkin', targets: ['Goblin A', 'Goblin B', 'Goblin C'] },
];

describe('useSpellMetamagicFlow — complex lane dispatch: target eligibility faces', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  for (const row of ELIGIBILITY_ROWS) {
    it(`${row.spell}: gateMetamagic arms ${row.pending} with the ${row.targets.includes('TestSorcerer') ? 'caster-inclusive' : 'willing-only (caster excluded)'} target list`, async () => {
      const { result } = await renderGated(SPELL_ROWS[row.spell]);

      expect(result.current[row.pending]).not.toBeNull();
      expect(result.current[row.pending].creatureTargets).toEqual(row.targets);
    });
  }
});

// ─── Stone Skin confirm: the consume → apply → log → clear lifecycle seam ─────
// The synthesized protection_from_energy payload (type + B/P/S damageTypes +
// the disk row's authored duration + the willing_creature target token) is
// pinned nowhere else end-to-end: useCustomHandlers.stoneSkin.test.js pins the
// module-unit seam (duration only) and confirm-payloads pins the apply call +
// popup on a synthetic row without automation. Skip rollback lives in
// special-paths.rollback; payment internals in useCustomHandlers.stoneSkin.

describe('useSpellMetamagicFlow — Stone Skin consume lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('consumes the diamond dust, applies the protection automation, logs the cast, clears pending', async () => {
    const spell = SPELL_ROWS['Stone Skin'];
    const { result } = await renderGated(spell);

    await act(async () => {
      await result.current.handleStoneSkinConfirm('Goblin A');
    });

    expect(consumeMaterial).toHaveBeenCalledWith(expect.any(Object), 'Diamond Dust (100 gp)', CAMPAIGN);

    expect(applyStoneSkinHandler).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Stone Skin',
        automation: expect.objectContaining({
          type: 'protection_from_energy',
          damageTypes: ['Bludgeoning', 'Piercing', 'Slashing'],
          // Class A #1089: the lane READS the 2024 disk row's authored
          // automation duration instead of hardcoding it.
          duration: 'Concentration, up to 1 hour',
          // buffHandler.js:311 — the willing_creature token routes the buff's
          // target resolution to the chosen creature instead of the caster.
          target: 'willing_creature',
        }),
      }),
      expect.any(Object),
      CAMPAIGN,
      'Goblin A',
    );

    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
      type: 'spell',
      characterName: 'TestSorcerer',
      targetName: 'Goblin A',
      targets: ['Goblin A'],
      spellName: 'Stone Skin',
      spellLevel: spell.level,
      castingTime: spell.casting_time,
      timestamp: expect.any(Number),
    });

    expect(result.current.pendingStoneSkin).toBeNull();
  });
});