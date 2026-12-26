// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Charm/heal confirm routing for useSpellMetamagicFlow (SIMPLE_SPELL_SPECS lane).
// Owns: Charm Person / Charm Monster trigger threading (charmPersonTargets /
// charmMonsterTargets + characters + the SP-127 cast row), the object-target heal
// family (Healing Word / Heal) — base-level confirm payloads and their
// missing-target guards — plus two parked unique routings (Prismatic Spray
// onExecute hand-off, Protection from Evil and Good consume-then-apply). Owned
// elsewhere: popup payloads → confirm-payloads, selectors →
// useSimpleSpellHandlers.confirm-targets-sweep, no-pending guards →
// handler-guards, HW upcast lv3 slot stamp → cla086-upcast-slot, Cure Wounds lv1
// + its guard → complex-handlers.spells, gate arming → gate. NOTE: the
// same-named handlers useComplexSpellHandlers.js returns (charm/heal/prismatic/
// revivify/healing-word/cure-wounds) are dead shadow code — index.js only
// destructures animalShapes/truePolymorph/magicMissile from it (family already
// filed in cla086-upcast-slot's header). Spell levels/casting times/ranges are
// disk-derived from public/data/spells.json (Charm Person lv1, Charm Monster
// lv4, Healing Word lv1 bonus, Heal lv6, Prismatic Spray lv7, PEG lv1).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { addEntry } from '../../services/ui/logService.js';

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
// stub them so the riders seam stays out of this routing lane's assertions.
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

// Full factory mock: automation/index is statically imported by several handler
// modules. Runners reference members lazily (thunks), so only entries whose
// handlers execute here (none in this lane — all route through feature
// services) need meaningful return values.
vi.mock('../../services/automation/index.js', () => ({
  applyAidEffect: vi.fn(),
  applyHeroesFeastEffect: vi.fn(),
  applyLesserRestorationEffect: vi.fn(),
  applyMageArmorEffect: vi.fn(),
  applyProtectionFromEnergyHandler: vi.fn(),
  applyProtectionFromEvilAndGood: vi.fn(),
  applyProtectionFromPoisonHandler: vi.fn(() => Promise.resolve(null)),
  applyResistanceEffect: vi.fn(),
  executeHandler: vi.fn(() => Promise.resolve(null)),
  confirmGreaterRestoration: vi.fn(),
  applyHolyAuraEffect: vi.fn(() => Promise.resolve(null)),
  applyBaneEffect: vi.fn(),
  applyBlessEffect: vi.fn(),
  applyFaerieFire: vi.fn(() => Promise.resolve(null)),
  applyHaste: vi.fn(),
  applyEnhanceAbilityEffect: vi.fn(() => Promise.resolve(null)),
  applyBarkskinEffect: vi.fn(() => Promise.resolve(null)),
  applyInvisibility: vi.fn(),
  applyGreaterInvisibility: vi.fn(),
  applyFeignDeath: vi.fn(() => Promise.resolve(null)),
  applyLongstriderEffect: vi.fn(() => Promise.resolve(null)),
  applySpareTheDyingEffect: vi.fn(() => Promise.resolve(null)),
  applyBeaconOfHopeEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfLifeEffect: vi.fn(),
  applyAuraOfPurityEffect: vi.fn(),
  applyCircleOfPowerEffect: vi.fn(() => Promise.resolve(null)),
  applyCompulsionEffect: vi.fn(() => Promise.resolve(null)),
  applyAuraOfVitalityEffect: vi.fn(() => Promise.resolve(null)),
  applyDeathWardEffect: vi.fn(() => Promise.resolve(null)),
  applyHeroism: vi.fn(() => Promise.resolve(null)),
  applyStoneSkinHandler: vi.fn(() => Promise.resolve(null)),
  handleSanctuary: vi.fn(() => Promise.resolve(null)),
}));

// Feature-service mocks below mirror the static imports of useSimpleSpellHandlers
// / useComplexSpellHandlers — every statically-imported module must be covered by
// a factory even when only the charm/heal thunks run here.
vi.mock('../../services/rules/features/greaterRestorationService.js', () => ({
  confirmGreaterRestoration: vi.fn(),
}));

vi.mock('../../services/rules/features/removeCurseService.js', () => ({
  confirmRemoveCurse: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/regenerateService.js', () => ({
  confirmRegenerate: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/foresightService.js', () => ({
  triggerForesight: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/holdMonsterService.js', () => ({
  triggerHoldMonster: vi.fn(),
}));

vi.mock('../../services/rules/features/charmPersonService.js', () => ({
  triggerCharmPerson: vi.fn(),
}));

vi.mock('../../services/rules/features/charmMonsterService.js', () => ({
  triggerCharmMonster: vi.fn(),
}));

vi.mock('../../services/rules/features/banishmentService.js', () => ({
  triggerBanishment: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/faerieFireService.js', () => ({
  triggerFaerieFire: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/healService.js', () => ({
  triggerHeal: vi.fn(),
}));

vi.mock('../../services/rules/features/healingWordService.js', () => ({
  triggerHealingWord: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/features/revivifyService.js', () => ({
  triggerRevivify: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/spells/polymorphService.js', () => ({
  applyPolymorph: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/automation/handlers/spells/animalShapesService.js', () => ({
  applyAnimalShapes: vi.fn(() => Promise.resolve({ ok: false })),
}));

vi.mock('../../services/automation/handlers/spells/truePolymorphService.js', () => ({
  applyTruePolymorph: vi.fn(() => Promise.resolve(null)),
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

const CAMPAIGN = 'TestCampaign';

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestSorcerer',
    class: { name: 'Sorcerer' },
    level: 5,
    ...overrides,
  };
}

// Render the flow and gate the spell so its sheet-confirm pending opens.
// Spell fields default to the Charm Person disk record; callers override
// per-spell values straight from public/data/spells.json.
async function renderGated(spellOverrides = {}, playerOverrides = {}) {
  const playerStats = makePlayerStats(playerOverrides);
  const onExecute = vi.fn();
  const setPopupHtml = vi.fn();
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({ playerStats, campaignName: CAMPAIGN, onExecute, setPopupHtml })
  );
  const spell = {
    name: 'Charm Person',
    level: 1,
    casting_time: '1 action',
    range: '30 feet',
    ...spellOverrides,
  };
  await act(async () => {
    await result.current.gateMetamagic(spell);
  });
  return { result, onExecute, setPopupHtml, playerStats, spell };
}

// ─── Charm confirm lanes ─────────────────────────────────────────────────────
// Both charms ride the same triggerSpell spec factory (SIMPLE_SPELL_SPECS) with
// per-spec metaCtx keys — one parameterized lane pins each spec's threading,
// the SP-127 cast row, and the pending clear. No sibling executes these
// confirms (confirm-payloads has no charm row; the sweep file pins the
// selectors only, not the runner).

const CHARM_ROWS = [
  {
    spell: { name: 'Charm Person', level: 1, casting_time: '1 action', range: '30 feet' },
    pending: 'pendingCharmPerson',
    handler: 'handleCharmPersonConfirm',
    service: '../../services/rules/features/charmPersonService.js',
    trigger: 'triggerCharmPerson',
    metaKey: 'charmPersonTargets',
    creatureTargets: ['Goblin A', 'Goblin B', 'Goblin C'],
    log: { spellName: 'Charm Person', spellLevel: 1, castingTime: '1 action' },
  },
  {
    spell: { name: 'Charm Monster', level: 4, casting_time: '1 action', range: '30 feet' },
    pending: 'pendingCharmMonster',
    handler: 'handleCharmMonsterConfirm',
    service: '../../services/rules/features/charmMonsterService.js',
    trigger: 'triggerCharmMonster',
    metaKey: 'charmMonsterTargets',
    creatureTargets: ['Goblin A', 'Goblin B', 'Goblin C'],
    log: { spellName: 'Charm Monster', spellLevel: 4, castingTime: '1 action' },
  },
];

describe('useSpellMetamagicFlow — charm confirm lanes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  for (const row of CHARM_ROWS) {
    it(`${row.log.spellName} confirm threads ${row.metaKey} to the trigger, logs the chooser selection, clears pending`, async () => {
      const { result, spell } = await renderGated(row.spell);

      // The gate resolves humanoid candidates (monsterUtils mock) into the pending.
      expect(result.current[row.pending]).not.toBeNull();
      expect(result.current[row.pending].creatureTargets).toEqual(row.creatureTargets);

      const service = await import(row.service);
      const trigger = service[row.trigger];

      await act(async () => {
        await result.current[row.handler](['Goblin A']);
      });

      // CLA-219 shape: charm targets + characters ride the trigger metaCtx.
      expect(trigger).toHaveBeenCalledWith(
        spell,
        expect.objectContaining({ [row.metaKey]: ['Goblin A'], characters: [] }),
        expect.objectContaining({ name: 'TestSorcerer' }),
        CAMPAIGN,
        null,
      );
      // SP-127 sweep (2026-12-06): the cast row reports ONLY the chooser
      // selection — the old allTargets default stamped every gate candidate.
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
        type: 'spell',
        characterName: 'TestSorcerer',
        targetName: 'Goblin A',
        targets: ['Goblin A'],
        ...row.log,
        timestamp: expect.any(Number),
      });
      expect(result.current[row.pending]).toBeNull();
    });
  }
});

// ─── Object-target heal family: Healing Word + Heal ─────────────────────────
// Both take the { targetName } object payload and guard a missing targetName
// (per-runner lines in useSimpleSpellHandlers.js). Healing Word's lv3 upcast
// stamp is owned by cla086-upcast-slot; this lane pins the BASE-level payload
// (bare spell first arg + healSlotLevel fallback) and Heal's wrapper shape —
// neither is asserted with the full call in any sibling.

const HEAL_ROWS = [
  {
    spell: { name: 'Healing Word', level: 1, casting_time: '1 bonus action', range: '60 feet' },
    handler: 'handleHealingWordConfirm',
    pending: 'pendingHealingWord',
    service: '../../services/rules/features/healingWordService.js',
    trigger: 'triggerHealingWord',
    // runHealingWord passes the pending spell bare; slotLevel falls back to the
    // base makePending level (no upcast stamp) via healSlotLevel.
    expected: (spell) => [
      spell,
      { targetName: 'Goblin A', slotLevel: 1 },
      expect.objectContaining({ name: 'TestSorcerer' }),
      CAMPAIGN,
      null,
    ],
  },
  {
    spell: { name: 'Heal', level: 6, casting_time: '1 action', range: '60 feet' },
    handler: 'handleHealConfirm',
    pending: 'pendingHeal',
    service: '../../services/rules/features/healService.js',
    trigger: 'triggerHeal',
    // runHeal wraps { name, spell, level: pending.spellLevel } for the trigger.
    expected: (spell) => [
      expect.objectContaining({ name: 'Heal', spell, level: 6 }),
      { targetName: 'Goblin A' },
      expect.objectContaining({ name: 'TestSorcerer' }),
      CAMPAIGN,
      null,
    ],
  },
];

describe('useSpellMetamagicFlow — object-target heal confirm family', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  for (const row of HEAL_ROWS) {
    it(`${row.spell.name} confirm routes the target at the base slot level and clears pending`, async () => {
      const { result, spell } = await renderGated(row.spell);

      expect(result.current[row.pending]).not.toBeNull();

      const service = await import(row.service);
      const trigger = service[row.trigger];

      await act(async () => {
        await result.current[row.handler]({ targetName: 'Goblin A' });
      });

      expect(trigger).toHaveBeenCalledWith(...row.expected(spell));
      expect(result.current[row.pending]).toBeNull();
    });

    it(`${row.spell.name} confirm without a targetName does not trigger the heal`, async () => {
      const { result } = await renderGated(row.spell);

      const service = await import(row.service);
      const trigger = service[row.trigger];

      await act(async () => {
        await result.current[row.handler]({});
      });

      expect(trigger).not.toHaveBeenCalled();
      expect(result.current[row.pending]).toBeNull();
    });
  }
});

// Non-charm/heal routings with no happy-path test in any sibling file —
// parked here until the spells lanes claim them (they run the same
// SIMPLE_SPELL_SPECS infra asserted above).
describe('useSpellMetamagicFlow — retained unique confirm routings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const routings = [
    {
      spell: { name: 'Prismatic Spray', level: 7, range: 'Self' },
      pending: 'pendingPrismaticSpray',
      handler: 'handlePrismaticSprayConfirm',
      arg: ['Goblin A'],
      // prismatic_spray spec: run = onExecute(spell, { selectedTargets });
      // castLogOwnedByExecution — the execution pipeline owns the cast row,
      // the seam stamps NOTHING (one-canonical-row law).
      assert: async ({ onExecute, spell }) => {
        expect(onExecute).toHaveBeenCalledWith(spell, { selectedTargets: ['Goblin A'] });
        expect(addEntry).not.toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ type: 'spell' }));
      },
    },
    {
      spell: { name: 'Protection from Evil and Good', level: 1, range: 'Touch' },
      pending: 'pendingProtectionFromEvilAndGood',
      handler: 'handleProtectionFromEvilAndGoodConfirm',
      arg: ['Goblin A'],
      // consumeThenApply spec: the holy-water material is consumed, then the
      // automation applies with the selection threaded through.
      assert: async ({ playerStats }) => {
        const automation = await import('../../services/automation/index.js');
        const { consumeMaterial } = await import('../../services/rules/spells/materialComponents.js');
        expect(consumeMaterial).toHaveBeenCalledWith(playerStats, 'Flask of Holy Water (25 gp)', CAMPAIGN);
        expect(automation.applyProtectionFromEvilAndGood).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Protection from Evil and Good',
            automation: { type: 'protection_from_evil_and_good' },
          }),
          playerStats,
          CAMPAIGN,
          null,
          ['Goblin A'],
        );
      },
    },
  ];

  for (const tc of routings) {
    it(`${tc.spell.name} confirm applies its effect and clears pending`, async () => {
      const { result, onExecute, spell, playerStats } = await renderGated(tc.spell);

      expect(result.current[tc.pending]).not.toBeNull();

      await act(async () => {
        await result.current[tc.handler](tc.arg);
      });

      await tc.assert({ onExecute, spell, playerStats });
      expect(result.current[tc.pending]).toBeNull();
    });
  }
});