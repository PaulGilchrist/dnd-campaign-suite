// @maintained-by-ai 2026-12-21
// #38 (owner-ordered W-BUILDS resume-wiring — the B4-8 FACET-1 DEFERRED resume
// family): the CharSpells HOST-side pin for the shieldBash RESUME pause on this
// lane's melee spell-cast face (the B4-8 census's primary shieldBash assignment;
// the pause fires POST-proceedToDamage — the shieldBashRider step subscribes
// 'damage:applied'). The pre-fix `setModalState: () => {}` no-op stranded the
// DOWNSTREAM chain (the Push/Prone chooser never opened; the post-bash steps
// never ran). The seam mechanics (routing + the wired onClose + the resume
// allow-list) are pinned seam-side in
// useAttackDamageResolution.standaloneResumeFamily.test.js; this file pins the
// lane's two host legs:
//   1. the auto-damage lane hands the damage seam its REAL setModalState (the
//      LOCAL damageSeamModalState bag — never the prop-controlled CharSheet
//      state, which would route the resume to the wrong lane's pipeline);
//   2. the ShieldBashChoiceModal host fulfills the config WHOLE (owner ruling
//      2026-12-19 :1121 spread idiom) and the Skip face dispatches the skip leg
//      + fires the payload's wired onClose (the resume leg).
// The REAL ShieldBashChoiceModal mounts (no modal mock); its applyShieldBash-
// Effect boundary is mocked (the modal's own suite pins its internals).
// Harness: the CharSpells.Popups.spellCast.test.jsx recipe (this lane's
// auto-damage seam map) + the #819/#869 cantripPickerHost deps-capture twin.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharSpells from './CharSpells.jsx';
import { mockPlayerStats } from './CharSpells.test-utils.js';
import { normalizeAutoDamage, resolveAttackDamageStandalone } from '../useAttackDamageResolution.js';

const { applyShieldBashEffect } = vi.hoisted(() => ({
  applyShieldBashEffect: vi.fn(() => Promise.resolve(null)),
}));

// Captures of callbacks CharSpells passes INTO hooks — tests drive these
// directly to exercise the component's wiring (auto-damage).
const seams = vi.hoisted(() => ({
  autoDamageRoll: null,
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: () => [],
  // Enforcement off ⇒ assertCanAct takes its deterministic allow fast-path.
  getRuntimeValue: () => null,
  setRuntimeValue: () => {},
}));

vi.mock('../../../hooks/combat/useActionPopup.js', () => ({
  default: () => ({}),
}));

vi.mock('../../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: () => ({ setPopupHtml: vi.fn() }),
}));

vi.mock('../../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn((name, campaignName, options) => {
    seams.autoDamageRoll = options?.autoDamageRoll ?? null;
    return {
      popupHtml: null,
      setPopupHtml: vi.fn(),
      rollAttack: vi.fn(),
      rollDamage: vi.fn(),
      quickRollPlayerSave: vi.fn(),
    };
  }),
}));

vi.mock('../../../hooks/combat/useSpellMetamagicFlow.js', () => ({
  useSpellMetamagicFlow: vi.fn(() => ({ gateMetamagic: vi.fn() })),
}));

vi.mock('../../../hooks/combat/useSpellUpcastFlow.js', () => ({
  useSpellUpcastFlow: () => ({
    pendingUpcast: null,
    buildUpcastLevels: () => [],
    handleUpcastConfirm: () => {},
    handleUpcastCancel: () => {},
  }),
}));

vi.mock('../../../hooks/combat/useSpellCastExecutor.js', () => ({
  useSpellCastExecutor: () => ({ castAction: () => {} }),
}));

vi.mock('../../../hooks/combat/useSpellPositionResolver.js', () => ({
  useSpellPositionResolver: () => ({
    resolvePositions: vi.fn(async () => {}),
    cachedPosRef: { current: null },
  }),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: () => Promise.resolve(null),
  getTargetFromAttacker: () => null,
  getAttackerTargetName: () => null,
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: () => ({ creatures: [] }),
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
  loadMapData: () => Promise.resolve({ players: [], placedItems: [] }),
}));

vi.mock('../../../services/rules/combat/rangeValidation.js', () => ({
  getNearestPlacedItem: () => null,
  rangeToFeet: () => null,
}));

vi.mock('../../../services/ui/dataLoader.js', () => ({
  loadMonsters: () => Promise.resolve([]),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: vi.fn(() => false),
}));

vi.mock('../../../services/automation/handlers/spells/shapechangeService.js', () => ({
  confirmShapechangeTransform: () => Promise.resolve(),
}));

vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: vi.fn(() => Promise.resolve()),
  isFreeCastAuthorized: () => false,
  isWizardRitualAdeptSpell: () => false,
}));

// Stable shape so the auto-damage test can assert exactly what CharSpells
// forwards downstream after normalization.
const NORMALIZED_AUTO_DAMAGE = { attack: { name: 'Fire Bolt' }, ctx: { targetName: 'Orc' } };

vi.mock('../useAttackDamageResolution.js', () => ({
  normalizeAutoDamage: vi.fn(),
  resolveAttackDamageStandalone: vi.fn(() => Promise.resolve()),
}));

// #38 boundary mock — the REAL ShieldBashChoiceModal mounts; its apply leg's
// dispatch is the modal's OWN boundary (pinned in modals/ShieldBashChoiceModal.test.jsx).
vi.mock('../../../services/combat/steps/features/shieldBash.js', () => ({
  applyShieldBashEffect: (...args) => applyShieldBashEffect(...args),
}));

// Sub-components unrelated to the resume host — inert.
vi.mock('./CharSpellSlots.jsx', () => ({ default: () => null }));
vi.mock('../popups/MetamagicPopup.jsx', () => ({ default: () => null }));
vi.mock('../popups/MultiTargetPopup.jsx', () => ({ default: () => null }));
vi.mock('../popups/MagicMissileTargetPopup.jsx', () => ({ default: () => null }));
vi.mock('./UpcastPopup.jsx', () => ({ default: () => null }));

const CAMPAIGN = 'test-campaign';

// The seam's buildShieldBashPayload output shape (the shieldBashRider step's
// props — shieldBash.js:199-211 — + the wired onClose) — the host fulfills it WHOLE.
function shieldBashConfig() {
  return {
    action: {
      name: 'Shield Bash',
      options: [
        { name: 'Push', effect: 'push', value: 5 },
        { name: 'Prone', effect: 'prone' },
      ],
    },
    playerStats: mockPlayerStats,
    campaignName: CAMPAIGN,
    targetName: 'Goblin 1',
    saveDc: 15,
    onClose: vi.fn(),
  };
}

function renderCharSpells() {
  return render(<CharSpells playerStats={mockPlayerStats} campaignName={CAMPAIGN} />);
}

describe('CharSpells — #38 shieldBash resume-pause host (the melee-cast face)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seams.autoDamageRoll = null;
    normalizeAutoDamage.mockReturnValue(NORMALIZED_AUTO_DAMAGE);
  });

  it('the auto-damage lane hands the damage seam its REAL setter — the shieldBash config renders through it', async () => {
    renderCharSpells();
    expect(seams.autoDamageRoll, 'CharSpells should wire an autoDamageRoll callback').toBeTypeOf('function');

    await seams.autoDamageRoll({ autoAttack: 'spell-hit-1' }, true);

    expect(resolveAttackDamageStandalone).toHaveBeenCalledTimes(1);
    const deps = resolveAttackDamageStandalone.mock.calls[0][2];
    // Mutant (the pre-fix `setModalState: () => {}`): the handed setter is still
    // a function, but driving it renders NOTHING — the DOM pins below are what
    // make this leg falsifiable.
    expect(typeof deps.setModalState).toBe('function');

    const config = shieldBashConfig();
    act(() => {
      deps.setModalState({ shieldBashModal: config });
    });

    // The REAL modal mounted from the whole-config spread (the step's props:
    // the chooser options + the target + the already-resolved STR save DC).
    expect(screen.getByText('Shield Bash')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply Effect' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip (do not consume use)' })).toBeInTheDocument();
    expect(screen.getByText(/Choose an effect for/)).toBeInTheDocument();
  });

  it('the host\'s Skip face dispatches the skip leg + fires the payload\'s wired onClose — the resume leg reaches the DOM', async () => {
    renderCharSpells();

    await seams.autoDamageRoll({ autoAttack: 'spell-hit-1' }, true);

    const deps = resolveAttackDamageStandalone.mock.calls[0][2];
    const config = shieldBashConfig();
    act(() => {
      deps.setModalState({ shieldBashModal: config });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Skip (do not consume use)' }));
    expect(applyShieldBashEffect).toHaveBeenCalledWith(expect.objectContaining({
      chosenOption: 'skip',
      targetName: 'Goblin 1',
      saveDc: 15,
    }));
    expect(config.onClose).toHaveBeenCalledTimes(1);
  });

  it('no shieldBash overlay renders when its modal key is absent — no stray overlay', () => {
    renderCharSpells();
    expect(screen.queryByText('Shield Bash')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Skip (do not consume use)' })).not.toBeInTheDocument();
  });
});