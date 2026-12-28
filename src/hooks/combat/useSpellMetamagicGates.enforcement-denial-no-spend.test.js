// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:25:25
// Owner ruling 2026-11-10 (bug-turnlock-spell-denial-pays-slot-and-material):
// an enforcement turn-lock DENIAL on the sheet spell-cast lane must cost
// NOTHING — the gateMetamagic entry gate (mirroring the attack lane's
// runAttackClick placement) runs BEFORE every payment lane below it:
// prepareSpellCast slot spend, consumeMaterial backpack write, and the
// chooser/metamagic queues that pay on confirm. Denial faces write ONLY the
// enforcement_denied row (FV2 clean-denial witness law, extended to all
// lanes; the row itself is pinned in assertCanAct.test.js).
//
// Seam map — this file owns the DENIAL law only; the allowed-path controls
// live in stronger siblings and are deliberately NOT re-added here:
//   • allowed cast pays slot + material → material-refused.test.js
//     ("control: carried reagent" — REAL MATERIAL_REGISTRY) + the sp079
//     control (ordinary non-sorcerer paid lane);
//   • missing-material refusal precedes the enforcement gate →
//     material-refused.test.js ("costs nothing … preempts the enforcement
//     gate" + the exact material_refused popup pin);
//   • allowed sorcerer queues the metamagic chooser → sp079 control
//     (cfSetPending('metamagic', …) through this same direct lane) +
//     useSpellMetamagicFlow.gate-sorcerer.test.js (pendingMetamagic payload).
// Harness mirrors the shared no-spend family (sp079-mass-suggestion /
// sp080-maze / sp125-warding-bond): module-mocked siblings, one gate() helper,
// assertCanAct mocked at the seam (its own matrix lives in assertCanAct.test.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { gateMetamagic } from './useSpellMetamagicGates.js';
import { assertCanAct } from '../../services/combat/assertCanAct.js';
import { prepareSpellCast } from '../../services/rules/spells/spellPreparationService.js';
import { consumeMaterial, getConsumedMaterial } from '../../services/rules/spells/materialComponents.js';
import { addEntry } from '../../services/ui/logService.js';
import { tryGateSpell } from './spellGates.js';

vi.mock('../../services/combat/assertCanAct.js', () => ({
  assertCanAct: vi.fn(() => ({ allowed: true, reason: null })),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
  consumeMaterial: vi.fn(() => Promise.resolve(true)),
  getMaterialRequirementMessage: vi.fn(() => null),
}));

vi.mock('../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(),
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
  getCreatureTargets: vi.fn(() => ['Bandit 1', 'Bandit 2']),
}));

const CAMPAIGN = 'test-campaign';

function makeWizard() {
  return {
    name: 'DivinationWizard',
    class: { name: 'Wizard' },
    level: 20,
  };
}

// Fixture mirrors the live repro row: Animate Dead — a lv3 Action spell whose
// consumed material arms the consumeMaterial disk-write lane below the gate.
function makeAnimateDead() {
  return {
    name: 'Animate Dead',
    level: 3,
    casting_time: 'Action',
    automation: { type: 'animate_dead' },
  };
}

// Fixture: Dispel Magic — lv3 Action, V/S (no consumed material).
function makeDispelMagic() {
  return {
    name: 'Dispel Magic',
    level: 3,
    casting_time: 'Action',
    automation: { type: 'dispel_magic' },
  };
}

async function gate(spell, { isSorcerer = false, setPopupHtml = vi.fn() } = {}) {
  const playerStats = makeWizard();
  const onExecute = vi.fn();
  const cfSetPending = vi.fn();
  await gateMetamagic(spell, {}, {
    hasMaterial: () => true,
    setPopupHtml,
    isSorcerer,
    playerStats,
    campaignName: CAMPAIGN,
    cfSetPending,
    setSecondaryTargetModal: vi.fn(),
    characters: [],
    onExecute,
  });
  return { onExecute, cfSetPending, setPopupHtml };
}

const TURN_LOCK_REASON = "It is Goblin's turn — DivinationWizard cannot act now.";

describe('enforcement denial on the sheet spell lane pays nothing (owner ruling 2026-11-10)', () => {
  // EVERY test in this file is a denial run — the denial is the file's law.
  beforeEach(() => {
    vi.clearAllMocks();
    getConsumedMaterial.mockReturnValue(null);
    assertCanAct.mockReturnValue({ allowed: false, reason: TURN_LOCK_REASON });
  });

  it('gates at the entry with the spell-classified bucket — and taps NO economy at this site', async () => {
    await gate(makeDispelMagic());

    expect(assertCanAct).toHaveBeenCalledTimes(1);
    expect(assertCanAct).toHaveBeenCalledWith(expect.objectContaining({
      campaignName: CAMPAIGN,
      creatureName: 'DivinationWizard',
      bucket: 'action',
      source: 'useSpellMetamagicGates',
    }));
    // charge stays unset at this site — the executor chokepoint owns the
    // economy tap; charging here would double-charge actionEconomy.
    expect(assertCanAct.mock.calls[0][0].charge).toBeUndefined();
  });

  it('a denied cast pays NOTHING: slot, material write, chooser queue, execution and log rows all untouched', async () => {
    // Arm BOTH payment lanes: the cast carries a consumed material, so the
    // consumeMaterial disk-write lane is live below the gate.
    getConsumedMaterial.mockReturnValue({
      itemName: 'Drop of Blood, Piece of Flesh, Pinch of Bone Dust',
      required: 'a drop of blood…',
    });
    const { onExecute, cfSetPending, setPopupHtml } = await gate(makeAnimateDead());

    expect(prepareSpellCast).not.toHaveBeenCalled(); // slot spend
    expect(consumeMaterial).not.toHaveBeenCalled(); // material disk write
    expect(cfSetPending).not.toHaveBeenCalled(); // chooser/metamagic queues
    expect(onExecute).not.toHaveBeenCalled(); // cast execution
    expect(tryGateSpell).not.toHaveBeenCalled(); // denial precedes the spell gates
    expect(addEntry).not.toHaveBeenCalled(); // zero rows from this lane — the enforcement_denied row belongs to assertCanAct
    expect(setPopupHtml).not.toHaveBeenCalled(); // zero popups from this lane
  });

  it('a denied sorcerer cast queues NO metamagic chooser — the SP payment seam stays behind the gate', async () => {
    const { onExecute, cfSetPending } = await gate(makeDispelMagic(), { isSorcerer: true });

    expect(cfSetPending).not.toHaveBeenCalled();
    expect(onExecute).not.toHaveBeenCalled();
    expect(prepareSpellCast).not.toHaveBeenCalled();
  });
});
