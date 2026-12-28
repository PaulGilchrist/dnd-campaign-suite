// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 00:57:46
// Complex-spell routing table for the sheet-confirm metamagic flow.
// Owns: the area-lane executeHandler automation payload STAMPS (Globe /
// Antimagic Field — useAreaEffectHandlers; the cast row, slot payment, pending
// clear and the SP-005 unpaid refusal are shared-seam faces pinned with the
// REAL seam in useAreaEffectHandlers.unpaid-confirm.test.js), the save-DC lane
// payload pins (Stinking Cloud / Confusion runners runStinkingCloud/
// runConfusion in useSimpleSpellHandlers — saveDc = the cached book DC
// (8 + PB + ability mod) or the loud corrupt-row refusal, saveType, the
// Stinking Cloud roster 5th arg, the silent-handler popup leg), the Stinking
// Cloud Results popup mount (improve-condition-aoe-results-face), the
// single-target heal transport (Cure Wounds lv1 payload pin — the base
// slotLevel fallback cla086-upcast-slot cites; the lv3 upcast stamp lives
// there), the Cure Wounds missing-target guard, the trigger/apply payload
// shapes for Hold Monster / Polymorph (incl. the empty-selection guards),
// and the True Polymorph apply-payload halves of SP-124 (the popup-mount
// halves live in confirm-payloads.test.js).
// Not owned here (covered by siblings): skip clearing (skip.test.js), popup-html
// payloads incl. the Animal Shapes beast-picker routing (confirm-payloads),
// ALL no-pending confirm guards incl. Globe/AntimagicField (handler-guards
// GUARDED_KEYS), area-lane cast row + payment + refusal + double-press
// (useAreaEffectHandlers.unpaid-confirm / .slot-payment), upcast slot stamps
// (cla086-upcast-slot.test.js), two-stage path storage (multi-stage.test.js),
// TP claim-seam / unpaid legs (useComplexSpellHandlers.truePolymorph-*.test.js),
// animal-shapes beast stage (special-paths.animal-polymorph.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { useSpellMetamagicFlow } from './useSpellMetamagicFlow.js';
import { executeHandler } from '../../services/automation/index.js';
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';

// ─── Mocks (only what the tested lanes actually touch) ────────────────────────

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 5),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
  logMetamagicUse: vi.fn(),
}));

// Hermetic only — the real addEntry dispatches network/SSE side effects. The
// cast-row byte shape is NOT asserted here: the area lanes' rows are seam faces
// pinned with the REAL seam in useAreaEffectHandlers.unpaid-confirm.test.js.
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
  triggerPostCastRiderSaves: vi.fn(() => Promise.resolve()),
  triggerBewitchingMagic: vi.fn(() => Promise.resolve()),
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
  executeHandler: vi.fn(() => Promise.resolve(null)),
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

global.fetch = vi.fn((url) => {
  if (url && url.includes('combat-summary')) {
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ creatures: [] }),
    });
  }
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve({}),
    text: () => Promise.resolve(''),
  });
});

Object.defineProperty(window, 'dispatchEvent', {
  value: vi.fn(),
  writable: true,
});

// ─── Fixtures (spell rows read straight from public/data/spells.json) ─────────

const CAMPAIGN = 'TestCampaign';

const SPELL_ROWS = Object.fromEntries(
  JSON.parse(readFileSync('public/data/spells.json', 'utf8')).map((s) => [s.name, s])
);

function makePlayerStats(overrides = {}) {
  return {
    name: 'TestSorcerer',
    class: { name: 'Sorcerer' },
    level: 5,
    proficiency: 3,
    ...overrides,
  };
}

// Render the flow and gate the disk spell row so its sheet-confirm pending arms.
async function renderGated(spell, { onExecute = vi.fn(), setPopupHtml = vi.fn(), playerStats = makePlayerStats() } = {}) {
  const { result } = renderHook(() =>
    useSpellMetamagicFlow({ playerStats, campaignName: CAMPAIGN, onExecute, setSecondaryTargetModal: null, characters: [], setPopupHtml })
  );
  await act(async () => {
    await result.current.gateMetamagic(spell);
  });
  return { result, onExecute, setPopupHtml, playerStats, spell };
}

// ─── Area lane: executeHandler automation payload stamps ──────────────────────
// Globe / Antimagic Field confirm (useAreaEffectHandlers) rides the shared
// confirm seam (useConfirmableFlow.createConfirmHandler — the 2026-12-09
// consolidation): the cast row bytes, slot payment, pending clear and the
// SP-005 unpaid refusal are seam faces pinned with the REAL seam in
// useAreaEffectHandlers.unpaid-confirm.test.js (paid twin + refusal leg) and
// useAreaEffectHandlers.slot-payment.test.js (double-press no-op). This lane
// pins what no sibling sees: the automation payload stamp — type + the gated
// spell's range + the chosen roster in metaCtx.creatures. The no-pending
// guard leg is owned by handler-guards (GUARDED_KEYS 'Globe'/'AntimagicField').
// NOTE: an EMPTY confirm is picker-unreachable (CreatureSelectionModal gates
// the confirm button at selected.length === 0) and the seam stamps the
// null-target row face either way — no lane-local leg to pin here.

const AREA_ROWS = [
  { spell: 'Globe of Invulnerability', pending: 'pendingGlobe', handler: 'handleGlobeConfirm', automationType: 'globe_of_invulnerability' },
  { spell: 'Antimagic Field', pending: 'pendingAntimagicField', handler: 'handleAntimagicFieldConfirm', automationType: 'antimagic_field' },
];

describe('useSpellMetamagicFlow — area confirm lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  for (const row of AREA_ROWS) {
    it(`${row.spell}: stamps the automation payload (type + range) and executes the chosen roster`, async () => {
      const spell = SPELL_ROWS[row.spell];
      const { result } = await renderGated(spell);
      expect(result.current[row.pending]).not.toBeNull();

      await act(async () => {
        await result.current[row.handler](['Goblin A', 'Goblin B']);
      });

      expect(executeHandler).toHaveBeenCalledWith(
        expect.objectContaining({
          automation: { type: row.automationType, range: spell.range },
          metaCtx: { creatures: ['Goblin A', 'Goblin B'] },
        }),
        expect.any(Object),
        CAMPAIGN,
        null,
      );

      expect(result.current[row.pending]).toBeNull();
    });
  }
});

// ─── Save-DC lane: createConfirmHandler pays the slot, runner builds the
// area action at the caster's save DC (useSimpleSpellHandlers.areaExecute).

const SAVE_DC_ROWS = [
  // Stinking Cloud threads the roster (executeHandler 5th arg → cast-time
  // immunity gate, bug-stinking-cloud-cast-applies-poison-to-immune-creature);
  // Confusion's runConfusion stays 4-arg.
  { spell: 'Stinking Cloud', pending: 'pendingStinkingCloud', handler: 'handleStinkingCloudConfirm', automationType: 'stinking_cloud', saveType: 'CON', roster: true },
  { spell: 'Confusion', pending: 'pendingConfusion', handler: 'handleConfusionConfirm', automationType: 'confusion', saveType: 'WIS' },
];

describe('useSpellMetamagicFlow — save-DC confirm lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  for (const row of SAVE_DC_ROWS) {
    it(`${row.spell}: pays the slot, executes with the cached book save DC 15 (8 + PB 3 + CHA 4) / ${row.saveType}, and a silent handler mounts no popup`, async () => {
      const spell = SPELL_ROWS[row.spell];
      // Book-true spellcasting face (#2 formula family / SP-103): the builder
      // caches the book DC — 8 + PB 3 + CHA 4 = 15 — and the runner threads
      // that cached face into the automation payload (computeSaveDc), never a
      // re-derived or fabricated number.
      const stats = makePlayerStats({
        abilities: [{ name: 'Charisma', bonus: 4 }],
        spellAbilities: { saveDc: 15, modifier: 4, spellCastingAbility: 'Charisma' },
      });
      // Explicit null resolve — self-contained: the Results-payload test below
      // re-stamps executeHandler's implementation and vi.clearAllMocks keeps
      // implementations (mockClear), so ordering must never decide this leg.
      executeHandler.mockResolvedValue(null);
      const { result, setPopupHtml } = await renderGated(spell, { playerStats: stats });
      expect(result.current[row.pending]).not.toBeNull();

      await act(async () => {
        await result.current[row.handler](['Goblin A', 'Goblin B']);
      });

      const executeArgs = [
        expect.objectContaining({
          automation: {
            type: row.automationType,
            saveDc: 15, // 8 + PB 3 + CHA 4 — the book formula baked into the cached builder DC
            saveType: row.saveType,
          },
          metaCtx: expect.objectContaining({ targets: ['Goblin A', 'Goblin B'] }),
        }),
        expect.any(Object),
        CAMPAIGN,
        null,
      ];
      // Stinking Cloud additionally threads the roster (cast-time immunity gate).
      if (row.roster) executeArgs.push(expect.any(Array));
      expect(executeHandler).toHaveBeenCalledWith(...executeArgs);
      expect(prepareSpellCast).toHaveBeenCalled();
      // showPopupIfPayload guard: a null handler result touches no popup.
      expect(setPopupHtml).not.toHaveBeenCalled();
      expect(result.current[row.pending]).toBeNull();
    });
  }

  // Class A (gated item 2 — #2 formula family): the retired `|| 8 + (proficiency || 2)`
  // tail FABRICATED a DC on a corrupt row (the builder caches spellAbilities.saveDc
  // for EVERY spellcaster — absence is corrupt-only). Validate-first: loud
  // console.error + the DC rides through ABSENT (the handler's buildSaveDc
  // no-saveDc contract is the downstream loud face) — never a fabricated number.
  it('a row with NO cached spellcasting face refuses a fabricated DC — loud console.error, saveDc rides ABSENT, execution still proceeds', async () => {
    const spell = SPELL_ROWS['Stinking Cloud'];
    const stats = makePlayerStats(); // proficiency 3 but NO spellAbilities — corrupt-only face
    executeHandler.mockResolvedValue(null);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { result } = await renderGated(spell, { playerStats: stats });
      expect(result.current.pendingStinkingCloud).not.toBeNull();

      await act(async () => {
        await result.current.handleStinkingCloudConfirm(['Goblin A']);
      });

      expect(errSpy).toHaveBeenCalledWith(
        '[useSimpleSpellHandlers] "Stinking Cloud": spell save DC is missing (pending.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):',
        'TestSorcerer'
      );
      // The DC rides ABSENT — never a fabricated 8+prof rung.
      const [action] = executeHandler.mock.calls[0];
      expect(action.automation.saveDc).toBeUndefined();
      expect(prepareSpellCast).toHaveBeenCalled();
      expect(result.current.pendingStinkingCloud).toBeNull();
    } finally {
      errSpy.mockRestore();
    }
  });

  // improve-condition-aoe-results-face (2026-11-24): the chooser lane used to
  // DROP the handler's resolved popup — the condition chain closed silently
  // after the last sequential save prompt. runStinkingCloud now stamps the
  // Results payload on the shared popup transport (renderPopup mounts the
  // `.abjure-result` Results face — routing pinned by
  // CharSheet.modals.aoe-condition-results.test.jsx). The silent (null) leg is
  // owned by the parameterized lane above — both faces of showPopupIfPayload
  // are pinned.
  it('Stinking Cloud: mounts the Results payload on the popup transport after the chain resolves', async () => {
    const spell = SPELL_ROWS['Stinking Cloud'];
    const resultsPayload = {
      type: 'aoe_condition_results',
      name: 'Stinking Cloud',
      description: 'Stinking Cloud affects 1 creature(s).',
      conditionLabel: 'Poisoned',
      saveDc: 15,
      results: [
        { targetName: 'Goblin A', success: false, roll: 4, saveBonus: -1, total: 3, conditionApplied: true },
      ],
    };
    executeHandler.mockResolvedValue({ type: 'popup', payload: resultsPayload });
    const { result, setPopupHtml } = await renderGated(spell);

    await act(async () => {
      await result.current.handleStinkingCloudConfirm(['Goblin A']);
    });

    expect(setPopupHtml).toHaveBeenCalledWith(resultsPayload);
    expect(result.current.pendingStinkingCloud).toBeNull();
  });
});

// ─── Cure Wounds: single-target heal transport to onExecute.
// Pins the lv1 slotLevel payload (cited by complex-handlers.charm-heal);
// the lv3 upcast stamp is owned by cla086-upcast-slot.test.js.

describe('useSpellMetamagicFlow — Cure Wounds confirm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls onExecute with the pending spell and the paid lv1 slot', async () => {
    const { result, onExecute, spell } = await renderGated(SPELL_ROWS['Cure Wounds']);

    await act(async () => {
      await result.current.handleCureWoundsConfirm({ targetName: 'Ally One' });
    });

    expect(onExecute).toHaveBeenCalledWith(spell, { targetName: 'Ally One', slotLevel: 1 });
    expect(result.current.pendingCureWounds).toBeNull();
  });

  it('does not call onExecute when targetName is missing', async () => {
    const { result, onExecute } = await renderGated(SPELL_ROWS['Cure Wounds']);

    await act(async () => {
      await result.current.handleCureWoundsConfirm({});
    });

    expect(onExecute).not.toHaveBeenCalled();
  });
});

// ─── Hold Monster: trigger payload ────────────────────────────────────────────
// The production transport is the CreatureSelectionModal multi-select, which
// ALWAYS emits its `selected` ARRAY (CreatureSelectionModal.jsx:603 onConfirm(
// selected)) — the spec's toArray string-normalization branch is a defensive
// tail no picker exercises, so one array-transport test owns the lane.

describe('useSpellMetamagicFlow — Hold Monster confirm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('threads the chosen roster to triggerHoldMonster and clears pending', async () => {
    const { triggerHoldMonster } = await import('../../services/rules/features/holdMonsterService.js');
    const { result } = await renderGated(SPELL_ROWS['Hold Monster']);

    await act(async () => {
      await result.current.handleHoldMonsterConfirm(['Goblin A', 'Goblin B']);
    });

    expect(triggerHoldMonster).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Hold Monster' }),
      { holdMonsterTargets: ['Goblin A', 'Goblin B'] },
      expect.any(Object),
      CAMPAIGN,
      null,
    );
    expect(result.current.pendingHoldMonster).toBeNull();
  });
});

// ─── Polymorph: apply payload + empty-target guard ────────────────────────────

describe('useSpellMetamagicFlow — Polymorph confirm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('applies polymorph with the first target and clears pending', async () => {
    const { applyPolymorph } = await import('../../services/automation/handlers/spells/polymorphService.js');
    const { result } = await renderGated(SPELL_ROWS['Polymorph']);

    await act(async () => {
      await result.current.handlePolymorphConfirm(['Goblin A']);
    });

    expect(applyPolymorph).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Polymorph' }),
      { polymorphTarget: 'Goblin A', characters: [] },
      expect.any(Object),
      CAMPAIGN,
      null,
    );
    expect(result.current.pendingPolymorph).toBeNull();
  });

  it('does nothing when the target list is empty', async () => {
    const { applyPolymorph } = await import('../../services/automation/handlers/spells/polymorphService.js');
    const { result } = await renderGated(SPELL_ROWS['Polymorph']);

    await act(async () => {
      await result.current.handlePolymorphConfirm([]);
    });

    expect(applyPolymorph).not.toHaveBeenCalled();
  });
});

// ─── True Polymorph: two-stage chooser lanes (SP-124) ─────────────────────────
// Path storage is owned by multi-stage.test.js; the TP skip legs by
// special-paths.animal-polymorph.test.js (pre-select skip: skip.test.js);
// popup payloads by confirm-payloads.test.js. This lane pins transport +
// slot payment timing.

describe('useSpellMetamagicFlow — True Polymorph', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('SP-124: target confirm injects the pending spell (not the names array) and pays the lv9 slot', async () => {
    const { applyTruePolymorph } = await import('../../services/automation/handlers/spells/truePolymorphService.js');
    const spell = SPELL_ROWS['True Polymorph'];
    const { result } = await renderGated(spell);

    await act(async () => {
      await result.current.handleTruePolymorphPathSelect('creature_to_creature');
    });
    await act(async () => {
      await result.current.handleTruePolymorphTargetConfirm(['Goblin A']);
    });

    // Regression: the modal emits onConfirm(names) — the wrapper must inject pending
    // so applyTruePolymorph gets the real spell object, not undefined (the old crash).
    expect(applyTruePolymorph.mock.calls[0][0]).toBe(spell);
    expect(applyTruePolymorph).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        truePolymorphTarget: 'Goblin A',
        truePolymorphPath: 'creature_to_creature',
        slotLevel: 9,
      }),
      expect.any(Object),
      CAMPAIGN,
      null,
    );
    // DEFECT D: slot pays at confirm on this modal chain.
    expect(prepareSpellCast).toHaveBeenCalled();
    expect(result.current.pendingTruePolymorph).toBeNull();
  });

  it('SP-124: object_into_creature pays the slot at path-select and applies with a null target', async () => {
    const { applyTruePolymorph } = await import('../../services/automation/handlers/spells/truePolymorphService.js');
    const { result } = await renderGated(SPELL_ROWS['True Polymorph']);

    await act(async () => {
      await result.current.handleTruePolymorphPathSelect('object_into_creature');
    });

    expect(prepareSpellCast).toHaveBeenCalled();
    expect(applyTruePolymorph).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'True Polymorph' }),
      { truePolymorphTarget: null, truePolymorphPath: 'object_into_creature', characters: [] },
      expect.any(Object),
      CAMPAIGN,
      null,
    );
    expect(result.current.pendingTruePolymorph).toBeNull();
  });
});

// Animal Shapes target-confirm popup routing lives in
// useSpellMetamagicFlow/confirm-payloads.test.js (same gate → confirm →
// payload → pending-clear chain; that file owns the popup-payload lane).
