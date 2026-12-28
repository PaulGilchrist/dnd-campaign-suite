// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:28:06
// Missing-material cast refusal on the gateMetamagic lane (useSpellMetamagicGates.js):
// the refuse-must-log-and-popup law (2026-11-10 improve). A registry-gated spell whose
// exact MATERIAL_REGISTRY itemName is NOT in the caster's backpack must (a) popup with
// explicit REFUSAL framing naming the spell + item + backpack — not merely the spell's
// verbatim material sentence with a lone Done — and (b) write a material_refused audit
// row to the campaign log (mirrors the maze_refused / warding_bond_refused /
// enforcement_denied refusal-row conventions; same automation/addEntry channel).
// Zero-cost refusal: no slot spend, no consumeMaterial backpack write, no chooser
// queue, and the material gate keeps precedence over the enforcement gate (the
// enforcement-denial matrix is owned by
// useSpellMetamagicGates.enforcement-denial-no-spend.test.js).
//
// SCOPE MAP — this file owns the FULL refusal bytes + audit-row shape on ONE registry
// row (Animate Dead). Adjacent coverage lives elsewhere and is deliberately not
// duplicated here:
//   • registry data census (all rows, the Stoneskin alias fold, requirement-message
//     classes, hasMaterial matching) — materialComponents.test.js;
//   • hook-seam wiring (campaign/sink/itemName threading into gateMetamagic) —
//     useSpellMetamagicFlow.gate-material.test.js;
//   • Revivify material precedence + revivify_refused row census —
//     useSpellMetamagicGates.revivify-material-precedence.test.js;
//   • the Wild Companion (CLA-388) waiver — useSpellMetamagicGates.wildCompanionMaterials.test.js.
// getConsumedMaterial keys ONLY on spell.name, so the refusal path is spell-independent:
// one refusal face + the carried-reagent control (same spell) pin the whole behavior.
//
// Like the wildCompanion/gate-material siblings, the material service is ONLY partially
// mocked — getConsumedMaterial, hasMaterial, and getMaterialRequirementMessage run for
// REAL against MATERIAL_REGISTRY, so these tests validate actual gate data. Only
// consumeMaterial is stubbed (it PATCHes the character file).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { gateMetamagic } from './useSpellMetamagicGates.js';
import { hasMaterial, consumeMaterial } from '../../services/rules/spells/materialComponents.js';
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';
import { addEntry } from '../../services/ui/logService.js';
import { assertCanAct } from '../../services/combat/assertCanAct.js';

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/combat/assertCanAct.js', () => ({
  assertCanAct: vi.fn(() => ({ allowed: true, reason: null })),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/materialComponents.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, consumeMaterial: vi.fn(() => Promise.resolve(true)) };
});

// Real MATERIAL_REGISTRY loads the module's runtime-store import — stub it (PATCH side effects).
vi.mock('../runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve({ modifiedSpell: {}, metaCtx: {}, slotConsumed: false })),
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  incrementFreeCastResource: vi.fn(),
}));

vi.mock('./useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 0),
  getMaxSorceryPoints: vi.fn(() => 0),
}));

vi.mock('../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('./spellGates.js', () => ({
  tryGateSpell: vi.fn(() => false),
}));

vi.mock('./useSpellMetamagicHelpers.js', () => ({
  getCreatureTargets: vi.fn(() => []),
}));

const CAMPAIGN = 'test-campaign';
const CASTER = 'DivinationWizard';

// Disk-shaped fixture: Animate Dead is registry-gated with a multi-component itemName
// (commas included — the richest copy pin) and a ', which the spell consumes.'
// requirement-message tail. Its success face opens the .sp-overlay confirm modal
// downstream, but at THIS seam the refusal happens before any modal logic, so one
// spell pins the refusal path; the control below re-uses it (absent → refuse,
// carried → pay).
const animateDead = {
  name: 'Animate Dead',
  level: 3,
  casting_time: 'Action',
  range: '60 feet',
  concentration: false,
  automation: { type: 'animate_dead' },
};
// 5e disk-canonical spelling — resolves the shared 'Stone Skin' registry row via the
// exact-match alias edge (dual-ruleset coverage: both rows gate through this one lane).
const stoneskin5e = { name: 'Stoneskin', level: 4, casting_time: 'Action', range: 'Touch' };

const ITEM = 'Drop of Blood, Piece of Flesh, Pinch of Bone Dust';
const REQUIREMENT = 'Animate Dead requires a drop of blood, a piece of flesh, and a pinch of bone dust, which the spell consumes.';

function makeWizard(backpack = []) {
  return {
    name: CASTER,
    class: { name: 'Wizard' },
    level: 20,
    inventory: { backpack },
    spellAbilities: { spell_slots_level_3: 3, spell_slots_level_4: 3 },
  };
}

// withPopupSink: false passes the sink as literally undefined — do NOT express this
// via a `setPopupHtml = vi.fn()` destructuring default (a default re-fires on an
// explicit undefined and silently re-arms the sink, faking the absent-sink case).
async function gate(spell, { backpack = [], isSorcerer = false, withPopupSink = true } = {}) {
  const setPopupHtml = withPopupSink ? vi.fn() : undefined;
  const onExecute = vi.fn();
  const cfSetPending = vi.fn();
  const setSecondaryTargetModal = vi.fn();
  await gateMetamagic(spell, {}, {
    hasMaterial,
    setPopupHtml,
    isSorcerer,
    playerStats: makeWizard(backpack),
    campaignName: CAMPAIGN,
    cfSetPending,
    setSecondaryTargetModal,
    characters: [],
    onExecute,
  });
  return { onExecute, cfSetPending, setPopupHtml };
}

const expectedRefusal = (spell, itemName) =>
  `${spell.name} refused: material component ${itemName} is not in ${CASTER}'s backpack. Nothing spent.`;

describe('missing-material cast refusal — refusal copy + audit row (gate lane)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    assertCanAct.mockReturnValue({ allowed: true, reason: null });
  });

  it('missing reagent refuses atomically: refusal popup + material_refused row, zero spend, enforcement gate preempted', async () => {
    // isSorcerer: true — had the gate passed, the sorcerer lane would queue the
    // metamagic chooser via cfSetPending; the refusal must preempt that too.
    const { onExecute, cfSetPending, setPopupHtml } = await gate(animateDead, { isSorcerer: true });

    // Popup face: explicit REFUSAL framing (spell + item + backpack), never the bare
    // verbatim material sentence with a lone Done.
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    const popup = setPopupHtml.mock.calls[0][0];
    expect(popup).toEqual({
      type: 'automation_info',
      name: 'Animate Dead',
      automationType: 'material_refused',
      description: `${expectedRefusal(animateDead, ITEM)} ${REQUIREMENT}`,
    });
    // Defensive copy pins: the framing survives even if the sentence is re-worded.
    expect(popup.description).toContain('refused');
    expect(popup.description).toContain(ITEM);
    expect(popup.description).toContain('backpack');
    expect(popup.automationType).not.toBe('material_required');

    // Audit-row face: the row and the popup always ship together, never either alone.
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe(CAMPAIGN);
    expect(entry).toEqual({
      type: 'automation',
      automationType: 'material_refused',
      reason: 'material_missing',
      characterName: CASTER,
      abilityName: 'Animate Dead',
      spellName: 'Animate Dead',
      material: ITEM,
      description: expectedRefusal(animateDead, ITEM),
      timestamp: expect.any(Number),
    });

    // Zero-cost face: the gate sits before every payment lane — no slot spend, no
    // consumeMaterial disk write, no execution, no chooser queue — and the material
    // gate keeps precedence over the enforcement gate (assertCanAct never runs).
    expect(prepareSpellCast).not.toHaveBeenCalled();
    expect(consumeMaterial).not.toHaveBeenCalled();
    expect(onExecute).not.toHaveBeenCalled();
    expect(cfSetPending).not.toHaveBeenCalled();
    expect(assertCanAct).not.toHaveBeenCalled();
  });

  it('refusal row lands even when the popup sink is absent', async () => {
    const { onExecute } = await gate(animateDead, { withPopupSink: false });

    // The refusal does not depend on the UI sink: the audit row still lands, and the
    // cast still never executes.
    expect(onExecute).not.toHaveBeenCalled();
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      automationType: 'material_refused',
      description: expectedRefusal(animateDead, ITEM),
    }));
  });

  it('5e Stoneskin spelling refuses through the canonical Stone Skin registry row, naming the CAST spelling', async () => {
    const { setPopupHtml } = await gate(stoneskin5e);

    // The alias fold resolves the row (Diamond Dust), but the refusal must name the
    // spell as CAST ('Stoneskin'), never the canonical registry key ('Stone Skin').
    expect(setPopupHtml).toHaveBeenCalledTimes(1);
    expect(setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
      automationType: 'material_refused',
      description: `${expectedRefusal(stoneskin5e, 'Diamond Dust (100 gp)')} Stoneskin requires diamond dust worth 100+ GP, which the spell consumes.`,
    }));
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      automationType: 'material_refused',
      abilityName: 'Stoneskin',
      material: 'Diamond Dust (100 gp)',
    }));
  });

  it('control: carried reagent — no refusal popup or row, the paid lane pays slot + consumes as before', async () => {
    const { onExecute, setPopupHtml } = await gate(animateDead, { backpack: [ITEM] });

    expect(setPopupHtml).not.toHaveBeenCalled();
    const refusalRows = addEntry.mock.calls.filter(([, e]) => e.automationType === 'material_refused');
    expect(refusalRows).toHaveLength(0);
    expect(prepareSpellCast).toHaveBeenCalledTimes(1);
    expect(consumeMaterial).toHaveBeenCalledTimes(1);
    expect(consumeMaterial).toHaveBeenCalledWith(
      expect.objectContaining({ name: CASTER }),
      ITEM,
      CAMPAIGN,
    );
    expect(onExecute).toHaveBeenCalledTimes(1);
  });
});
