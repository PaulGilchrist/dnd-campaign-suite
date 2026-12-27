// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:53:33
// #38 (owner-ordered W-BUILDS resume-wiring — the B4-8 FACET-1 DEFERRED resume
// family): the CharSpecialActions HOST-side pin for the tacticalMaster RESUME
// pause on this lane's Riposte face. The pause fires POST-proceedToDamage (the
// hit's damage already landed), so the pre-fix `setModalState: () => {}` no-op
// stranded the DOWNSTREAM chain (the mastery rider / Topple confirm never
// opened). The seam mechanics (routing + the wired confirm/close legs + the
// Topple confirm lane) are pinned seam-side in
// useAttackDamageResolution.standaloneResumeFamily.test.js; this file pins the
// lane's host legs as ONE chain: the autoDamageRoll lane hands the damage seam
// its REAL setModalState (the local damageSeamModalState bag) — the whole-config
// spread (owner ruling 2026-12-19 :1121) renders the REAL TacticalMasterModal
// through it — and the Skip face fires the payload's wired onClose (the resume
// leg).
// The REAL TacticalMasterModal mounts (no modal mock); its service boundaries
// (loadWeaponMasteries, MASTERY_EFFECTS/applyMasteryEffect — the latter also
// the chain-root cut) are mocked.
// Harness: the CharSpecialActions.autoDamageRoll.test.jsx recipe (this lane's
// seam map) + the #819/#869 cantripPickerHost deps-capture twin.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharSpecialActions from './CharSpecialActions.jsx';
import { resolveAttackDamageStandalone } from './useAttackDamageResolution.js';

// Capture the autoDamageRoll callback the component wires into the hook.
let capturedOptions = null;
vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn((_name, _campaign, options) => {
    capturedOptions = options;
    return { rollAttack: vi.fn(), rollDamage: vi.fn() };
  }),
}));

// Isolate the component seam: damage-resolution internals are owned by the damage lanes.
vi.mock('./useAttackDamageResolution.js', () => ({
  normalizeAutoDamage: vi.fn(() => ({ attack: { name: 'Longsword' }, ctx: {} })),
  resolveAttackDamageStandalone: vi.fn(() => Promise.resolve()),
}));

// Avoid loading the automation handler hub and fighting-styles fetch (irrelevant to this seam).
vi.mock('../../services/automation/index.js', () => ({
  executeHandler: vi.fn(),
}));
vi.mock('../../services/ui/dataLoader.js', () => ({
  loadFightingStyles: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../../hooks/combat/useCombatSuperiorityModal.js', () => ({
  useCombatSuperiorityModal: vi.fn(() => ({
    combatSuperiorityModal: null,
    setCombatSuperiorityModal: vi.fn(),
    handleCombatSuperiorityConfirm: vi.fn(),
    handleCombatSuperiorityReopenSelection: vi.fn(),
  })),
}));

// #38 boundary mocks — the REAL TacticalMasterModal mounts, its service legs do
// not: loadWeaponMasteries resolves empty (no description fetch); the
// weaponMasteryHandler mock supplies MASTERY_EFFECTS ({} → raw option names)
// AND cuts the chain-root graph (executeManeuver → applyDamage → sleepService
// → automation/index) at the source.
vi.mock('../../hooks/combat/useActionPopup.js', () => ({
  default: vi.fn(() => ({})),
  buildFeatureDetailHtml: vi.fn(),
  loadWeaponMasteries: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
  applyMasteryEffect: vi.fn(() => Promise.resolve()),
  MASTERY_EFFECTS: {},
}));

const playerStats = {
  name: 'TestCharacter',
  specialActions: [],
  class: { fightingStyles: [] },
  actions: [],
  bonusActions: [],
  reactions: [],
  characterAdvancement: [],
};

const autoDamage = {
  name: 'Longsword Attack',
  formula: '2d6+3',
  damageType: 'Slashing',
  targetName: 'Goblin',
  attackerName: 'TestCharacter',
};

// The seam's buildTacticalMasterPayload output shape (the step's props + the
// lane's playerStats/campaignName + the wired legs) — the host fulfills it WHOLE.
function tacticalMasterConfig() {
  return {
    attackName: 'Longsword',
    baseMastery: 'Nick',
    replaceOptions: ['Push', 'Sap', 'Slow'],
    targetName: 'Goblin 1',
    isChoiceMode: true,
    featureName: null,
    playerStats,
    campaignName: 'test-campaign',
    onConfirm: vi.fn(async () => null),
    onClose: vi.fn(),
  };
}

function renderAndCaptureDeps() {
  render(<CharSpecialActions playerStats={playerStats} campaignName="test-campaign" characters={[]} />);
  expect(capturedOptions?.autoDamageRoll).toBeTypeOf('function');
  return capturedOptions.autoDamageRoll;
}

describe('CharSpecialActions — #38 tacticalMaster resume-pause host (the Riposte face)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedOptions = null;
  });

  it('hands the damage seam its REAL setter — the whole-config modal renders through it and Skip fires the wired onClose (the resume leg)', async () => {
    const autoDamageRoll = renderAndCaptureDeps();

    await autoDamageRoll(autoDamage, false);

    expect(resolveAttackDamageStandalone).toHaveBeenCalledTimes(1);
    const deps = resolveAttackDamageStandalone.mock.calls[0][2];

    // Leg 1 — the REAL setter (the local damageSeamModalState bag): driving it
    // with the payload mounts the REAL TacticalMasterModal from the whole-config
    // spread (header = the feature title + the weapon-row name the producer
    // stamped). The pre-fix `setModalState: () => {}` no-op mutant still IS a
    // function, but driving it renders NOTHING — the DOM pins below are what
    // make this leg falsifiable.
    const config = tacticalMasterConfig();
    act(() => {
      deps.setModalState({ tacticalMasterPending: config });
    });
    expect(screen.getByText(/Tactical Master — Longsword/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();

    // Leg 2 — the resume leg: the Skip face fires the payload's wired onClose.
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(config.onClose).toHaveBeenCalledTimes(1);
    expect(config.onConfirm).not.toHaveBeenCalled();
  });
});