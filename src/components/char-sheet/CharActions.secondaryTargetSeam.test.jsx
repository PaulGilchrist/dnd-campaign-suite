// @maintained-by-ai 2026-12-19
// Q14/#731 (E1+E2) DOM-seam fulfillment pin: the CharActions
// PendingActionModalsHost seam for `secondaryTargetModal` must FULFILL the
// config the producers set. The potent-spellcasting listener
// (useCharActionsEventListeners.js, owner ruling W4(A) E2) carries
// `skipLabel: 'Grant to self'` + a zero-write `onDismiss` (the HoH
// gold-standard idiom), but the render seam used to drop BOTH — the DOM
// showed the raw `Skip` face and Escape fell through to the onSkip COMMIT
// (temp HP to self + audit row), breaking the picker's Escape = Cancel law
// at the seam. The config-side pins live in
// useCharActionsEventListeners.potentSkipLatch.test.jsx (the producer builds
// the face); THIS file pins the seam renders it — the sibling
// SecondaryTargetModals host fulfills the same config via spread
// (SecondaryTargetModals.tricksterSkip.test.jsx pins that host's DOM).
// Harness: the CharActions.rendering.test.jsx mock recipe + a STATEFUL
// useCharActionModals mock mirroring the real merge semantics, so the bus
// event's setModalState lands in the seam's modalState and the onDismiss
// clear unmounts the picker. The REAL SecondaryTargetModal mounts — the
// pins are DOM-level (button faces, Escape, commit economy).
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharActions from './CharActions.jsx';
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js';
import { addEntry } from '../../services/ui/logService.js';

// Shared backing Map: the real useSyncedState.js reads/writes it through the
// mocked getStore/setRuntimeValue primitives (rendering-harness recipe).
const _syncedStore = new Map();

// Captured from the useCharActionModals mock below: lets a test queue a
// producer-shaped secondaryTargetModal config through the hook's setModalState
// — the exact lane every producer writes (bus listener, automation handler,
// damage-resolution host) — so the seam's fulfillment is pinned at the DOM.
const { modalStateControls } = vi.hoisted(() => ({ modalStateControls: { setModalState: null } }));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  getStore: vi.fn(() => _syncedStore),
  useRuntimeValue: vi.fn((_, key) => (_syncedStore.has(key) ? _syncedStore.get(key) : null)),
  listeners: new Map(),
}));

vi.mock('../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: vi.fn(() => ({
    popupHtml: null, setPopupHtml: vi.fn(), rollAttack: vi.fn(), rollDamage: vi.fn(),
    rollSkillCheck: vi.fn(), rollAbilityCheck: vi.fn(), quickRollPlayerSave: vi.fn(),
  })),
}));

vi.mock('../../services/automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasAutomation: vi.fn(() => false),
  collectWeaponMastery: vi.fn(() => ({ baseMastery: null, extraMasteries: [] })),
  evaluateAutoExpression: vi.fn(() => null),
}));

vi.mock('../../hooks/combat/useActionSpellMetamagic.js', () => ({
  useActionSpellMetamagic: vi.fn(() => ({
    pendingActionMetamagic: null, handleActionMetamagicConfirm: vi.fn(), handleActionMetamagicSkip: vi.fn(),
    handleActionSpellDamageClick: vi.fn(), handleSpellAttackClick: vi.fn(), handleSpellDamageClick: vi.fn(),
  })),
}));

vi.mock('../../hooks/combat/useActionPopup.js', () => ({
  showWeaponMasteryPopup: vi.fn(),
  buildFeatureDetailHtml: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../hooks/combat/useSpellMetamagicFlow.js', () => ({
  useSpellMetamagicFlow: vi.fn(() => ({
    pendingMetamagic: null, gateMetamagic: vi.fn(), handleConfirm: vi.fn(), handleSkip: vi.fn(),
    pendingAid: null, handleAidConfirm: vi.fn(), handleAidSkip: vi.fn(),
    pendingGreaterRestoration: null, handleGreaterRestorationConfirm: vi.fn(), handleGreaterRestorationSkip: vi.fn(),
    pendingRemoveCurse: null, handleRemoveCurseConfirm: vi.fn(), handleRemoveCurseSkip: vi.fn(),
  })),
}));

vi.mock('../../hooks/combat/useSpellUpcastFlow.js', () => ({
  useSpellUpcastFlow: vi.fn(() => ({ buildUpcastLevels: vi.fn(() => []) })),
}));

vi.mock('../../services/automation/handlers/combat/saveAttackHandler.js', () => ({
  isExhausted: vi.fn(() => false),
}));

vi.mock('../../services/combat/buffs/buffService.js', () => ({
  getInnateSorceryBonus: vi.fn(() => ({ saveDcBonus: 0 })),
}));

// The potent listener awaits getCombatContext for the ally roster before it
// queues the picker config — a real-shaped board keeps the lane honest.
vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(() => null),
  getCombatContext: vi.fn(() => Promise.resolve({
    creatures: [
      { name: 'TestCharacter', type: 'player', currentHp: 30, maxHp: 32 },
      { name: 'Ally1', type: 'player', currentHp: 8, maxHp: 10 },
    ],
  })),
}));

// The commit economy pin target (the onSkip lane's temp-HP write).
vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
  getCurrentCombatRound: vi.fn(() => 1),
  getActiveCreatureName: vi.fn(() => 'TestCharacter'),
  loadCombatSummary: vi.fn(() => Promise.resolve({ lastAttack: null })),
}));

vi.mock('../../services/npcs/monsterUtils.js', () => ({
  getMonsterData: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/core/attackCalc.js', () => ({
  parseMagicItemName: vi.fn((name) => ({ baseName: name })),
}));

vi.mock('../../services/character/classFeatures.js', () => ({
  getClassFeatures: vi.fn(() => ({ maxFocusPoints: 2 })),
}));

vi.mock('../../services/character/featRangeService.js', () => ({
  computeFeatRangeEffects: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/dice/diceRoller.js', () => ({
  rollExpression: vi.fn(() => ({ total: 5, rolls: [3, 2], modifier: 0 })),
  rollExpressionDoubled: vi.fn(() => ({ total: 10, rolls: [3, 2, 3, 2], modifier: 0 })),
}));

vi.mock('../../services/rules/features/friendsService.js', () => ({
  endFriendsOnHostileAction: vi.fn(),
}));

vi.mock('../../services/rules/features/invisibilityService.js', () => ({
  endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('./useInitiativeEffects.js', () => ({
  default: vi.fn(),
}));

vi.mock('./CharBonusActions.jsx', () => ({
  default: vi.fn(() => <div data-testid="char-bonus-actions">CharBonusActions</div>),
}));

vi.mock('./CharActionModals.jsx', () => ({
  default: vi.fn(() => <div data-testid="char-action-modals">CharActionModals</div>),
}));

vi.mock('./CharActionSpellPopups.jsx', () => ({
  default: vi.fn(() => <div data-testid="char-action-spell-popups">CharActionSpellPopups</div>),
}));

// STATEFUL modal-state mirror of useCharActionModals.js — the real merge
// semantics (falsy updates reset, object updates merge) so the bus event's
// setModalState lands in the seam's modalState and the onDismiss clear
// unmounts the picker.
vi.mock('./useCharActionModals.js', async () => {
  const { useState, useCallback } = await import('react');
  return {
    default: vi.fn(() => {
      // Test double: the mock hook IS the component's hook call site, called
      // at the same position every render (stateful-mirror shape).
      const [modalState, setModalStateRaw] = useState({});
      const setModalState = useCallback((updates) => {
        if (!updates) {
          setModalStateRaw({});
          return;
        }
        setModalStateRaw(prev => ({ ...prev, ...updates }));
      }, []);
      modalStateControls.setModalState = setModalState;
      return {
        pendingDamage: null, modalState, setModalState,
        resolveAttackDamage: vi.fn(), resumeAttackPipeline: vi.fn(),
        handleMasteryClose: vi.fn(), handleWeaponMasteryChoice: vi.fn(),
        handleWeaponKindMasteryClose: vi.fn(), handleDivineFuryDamageType: vi.fn(), handleDivineFurySkip: vi.fn(),
        handleGenericDamageTypeChoice: vi.fn(), handleGenericDamageTypeSkip: vi.fn(),
        handleDamageTypeModifierChoice: vi.fn(), handleDamageTypeModifierSkip: vi.fn(),
        handleEnhancedUnarmedChoice: vi.fn(), handleEnhancedUnarmedSkip: vi.fn(),
        handleFeatureChoiceConfirm: vi.fn(), handleFeatureChoiceSkip: vi.fn(),
        handleConstellationSelect: vi.fn(),
        combatSuperiorityModal: null, setCombatSuperiorityModal: vi.fn(),
        handleCombatSuperiorityConfirm: vi.fn(), handleAttackRiderManeuverUse: vi.fn(), handleAttackRiderManeuverSkip: vi.fn(),
        handleFlurryOfBlowsConfirm: vi.fn(), handleFlurryOfBlowsSkip: vi.fn(),
        handleFlurryElementalStrikesChoice: vi.fn(), handleFlurryElementalStrikesSkip: vi.fn(),
        handleOpenHandFromFlurryConfirm: vi.fn(), handleOpenHandFromFlurrySkip: vi.fn(),
      };
    }),
  };
});

// NO mock of ./modals/shared/SecondaryTargetModal.jsx — the REAL picker
// mounts so the pins are DOM-level (the whole point: the seam's prop
// pass-through reaches the rendered buttons and the Escape lane).

vi.mock('./modals/TacticalMasterModal.jsx', async () => {
  const { createTacticalMasterModalMock } = await import('./CharActions.test-utils.jsx');
  return createTacticalMasterModalMock();
});

vi.mock('../../services/automation/handlers/combat/weaponMasteryHandler.js', () => ({
  applyMasteryEffect: vi.fn(() => Promise.resolve()),
}));

vi.mock('./useAttackDamageResolution.js', () => ({
  normalizeAutoDamage: vi.fn((autoDamage) => ({ attack: autoDamage, ctxOverrides: {} })),
}));

vi.mock('../../services/automation/contextBuilder.js', () => ({
  buildAttackContext: vi.fn(() => Promise.resolve({ hitBonus: 5 })),
  buildAttackContextSync: vi.fn(() => ({ hitBonus: 5 })),
}));

const CAMPAIGN = 'test-campaign';

const playerStats = {
  name: 'TestCharacter', rules: '5e', level: 5, attacks: [], actions: [],
  automation: { passives: [] },
  spellAbilities: { spells: [], toHit: 5, saveDc: 13 },
  abilities: [{ name: 'STR', bonus: 3 }], proficiency: 3,
};

// Render the sheet, then fire the potent-spellcasting bus event (the door
// CharSpecialActions bridges): the listener awaits the mocked combat context,
// then queues the picker config (skipLabel `Grant to self` + zero-write
// onDismiss) through setModalState — the stateful hook mock lands it in the
// seam's modalState and the REAL SecondaryTargetModal renders the DOM.
async function renderAndOpenPotentPicker() {
  await act(async () => {
    render(<CharActions playerStats={playerStats} campaignName={CAMPAIGN} />);
  });
  await act(async () => {
    window.dispatchEvent(new CustomEvent('potent-spellcasting-temp-hp', {
      detail: { title: 'Potent Spellcasting', tempHp: 5, campaignName: CAMPAIGN, attackerName: 'TestCharacter' },
    }));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

// Queue a producer-shaped secondaryTargetModal config straight through the
// hook's setModalState (the lane every producer writes) — the REAL
// SecondaryTargetModal renders whatever the seam fulfills, so the pins are
// DOM-level. Config shapes below are copied from the (report-only) producers:
// Telepathic Speech (useCharActionsAutomation.js), the Flurry Hand-of-Healing
// picker (useModalHandlers.js), Maneuvering Ally (useAttackDamageResolution.js).
async function renderWithSecondaryTargetConfig(config) {
  await act(async () => {
    render(<CharActions playerStats={playerStats} campaignName={CAMPAIGN} />);
  });
  act(() => {
    modalStateControls.setModalState({ secondaryTargetModal: config });
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe('CharActions — secondaryTargetModal seam fulfills the config (Q14/#731 E1+E2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    _syncedStore.clear();
    globalThis.fetch = vi.fn().mockResolvedValue({ json: () => Promise.resolve(['Hide', 'Dash', 'Disengage', 'Dodge', 'Grapple']) });
  });

  it('E1: the seam passes skipLabel through — the commit face renders `Grant to self`, never the raw `Skip`', async () => {
    await renderAndOpenPotentPicker();
    // Mutant (seam drops skipLabel): the button reads the default `Skip` — a
    // misread dismiss on what is actually a temp-HP commit face.
    expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Grant to self' })).toBeInTheDocument();
  });

  it('E2: the seam passes onDismiss through — the zero-write Cancel tier renders', async () => {
    await renderAndOpenPotentPicker();
    // Mutant (seam drops onDismiss): the modal's dismiss tier never renders —
    // only the confirm + skip faces exist.
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('E2 rider: Escape = Cancel — Escape answers the zero-write onDismiss, never the onSkip commit', async () => {
    await renderAndOpenPotentPicker();
    // Mutant (seam drops onDismiss): the picker's Escape lane falls through to
    // onSkip — the raw face COMMITS (temp HP to self + audit row) contrary to
    // the Escape = Cancel law the config's onDismiss exists to enforce.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Grant to self' })).not.toBeInTheDocument();
    expect(setTempHp).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('the relabeled commit face still commits: `Grant to self` pays temp HP to self + one audit row', async () => {
    await renderAndOpenPotentPicker();
    fireEvent.click(screen.getByRole('button', { name: 'Grant to self' }));
    expect(setTempHp).toHaveBeenCalledTimes(1);
    expect(setTempHp).toHaveBeenCalledWith('TestCharacter', 5, CAMPAIGN);
    expect(addEntry).toHaveBeenCalledTimes(1);
  });

  it('the Cancel tier closes zero-write: the picker unmounts, no temp-HP write, no audit row', async () => {
    await renderAndOpenPotentPicker();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Grant to self' })).not.toBeInTheDocument();
    expect(setTempHp).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });
});

// Owner ruling 2026-12-19 (:1121): COMPLETE THE SEAM — the config spreads
// through WHOLE (the sibling SecondaryTargetModals host's idiom), so EVERY
// config field reaches the DOM. Render-level pins per dropped-field family,
// with the producer config shapes copied from the (report-only, already
// correct) producers: Telepathic Speech (useCharActionsAutomation.js), the
// Flurry Hand-of-Healing picker (useModalHandlers.js), Maneuvering Ally
// (useAttackDamageResolution.js). Note: SecondaryTargetModal's contract
// reads `confirmIcon` for the icon face (header + confirm CTA); the
// producers' extra `icon` key rides the spread and is ignored by the
// component — the DOM face of the "icon" family IS confirmIcon (the
// producers set both keys to the same value).
describe('CharActions — secondaryTargetModal seam fulfills ALL config fields (owner ruling 2026-12-19 :1121)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    _syncedStore.clear();
    globalThis.fetch = vi.fn().mockResolvedValue({ json: () => Promise.resolve(['Hide', 'Dash', 'Disengage', 'Dodge', 'Grapple']) });
  });

  it('Telepathic Speech: the icon family reaches the DOM — fa-brain renders on the header + confirm, never the fa-crosshairs default', async () => {
    await renderWithSecondaryTargetConfig({
      title: 'Telepathic Speech',
      icon: 'fa-brain',
      targets: [{ name: 'Ally1', type: 'player', currentHp: 8, maxHp: 10 }],
      confirmLabel: 'Establish Link',
      confirmIcon: 'fa-brain',
      description: 'Choose one creature within 30 feet to communicate with telepathically.',
      featureDescription: 'Range: 1 mile(s) | Duration: 5 minute(s)',
      onTargetSelected: vi.fn(),
      onSkip: vi.fn(),
    });
    // Mutant (seam drops confirmIcon): iconClass falls back to fa-crosshairs.
    expect(document.querySelectorAll('i.fa-solid.fa-brain')).toHaveLength(2); // header + confirm CTA
    expect(document.querySelector('i.fa-solid.fa-crosshairs')).toBeNull();
  });

  it('Flurry Hand-of-Healing picker: confirmIcon reaches the DOM and showHp renders the full HP chips on the rows', async () => {
    await renderWithSecondaryTargetConfig({
      title: 'Select Target for Hand of Healing',
      // Producer shape (useModalHandlers.js): combatSummary creatures mapped
      // WITHOUT a `type` field — the row's HP gating reads exactly this shape.
      targets: [{ name: 'Ally1', currentHp: 8, maxHp: 10 }],
      description: 'Choose a creature to heal with Hand of Healing. Subsequent strikes will use Hand of Harm.',
      confirmLabel: 'Heal',
      confirmIcon: 'fa-heart',
      showHp: true,
      onTargetSelected: vi.fn(),
      onSkip: vi.fn(),
    });
    // Mutant (seam drops confirmIcon): fa-crosshairs default.
    expect(document.querySelectorAll('i.fa-solid.fa-heart')).toHaveLength(2);
    expect(document.querySelector('i.fa-solid.fa-crosshairs')).toBeNull();
    // The showHp:true leg renders the full chips. (A dropped showHp is
    // DOM-MASKED in this direction — the modal's `showHp !== false` default
    // treats undefined as "show" — so the discriminating direction is pinned
    // in the next test.)
    expect(screen.getByText('8/10 HP (80%)')).toBeInTheDocument();
  });

  it('showHp passage is live in both directions: showHp: false SUPPRESSES the full HP chip', async () => {
    await renderWithSecondaryTargetConfig({
      title: 'Select Target for Hand of Healing',
      targets: [{ name: 'Ally1', currentHp: 8, maxHp: 10 }],
      description: 'Choose a creature to heal with Hand of Healing. Subsequent strikes will use Hand of Harm.',
      confirmLabel: 'Heal',
      confirmIcon: 'fa-heart',
      showHp: false,
      onTargetSelected: vi.fn(),
      onSkip: vi.fn(),
    });
    // Mutant (seam drops showHp): undefined !== false → the modal default
    // renders the full chip anyway. A dropped field cannot fake THIS
    // direction, so the pin fails on any re-introduced per-field list that
    // omits showHp — the ruling's "prevents future silent drops" guard.
    expect(screen.queryByText('8/10 HP (80%)')).not.toBeInTheDocument();
    // The percent-only fallback chip still renders (the modal's default face).
    expect(screen.getByText('80%')).toBeInTheDocument();
  });

  it('Maneuvering Ally: the icon family reaches the DOM — fa-person-walking renders on the header + confirm, never the fa-crosshairs default', async () => {
    await renderWithSecondaryTargetConfig({
      title: 'Maneuvering — Choose Ally',
      icon: 'fa-person-walking',
      targets: [{ name: 'Ally1', currentHp: 8, maxHp: 10, type: 'player' }],
      confirmLabel: 'Grant Movement',
      confirmIcon: 'fa-person-walking',
      description: 'Choose a willing creature within 30 feet who can see or hear you.',
      onTargetSelected: vi.fn(),
      onSkip: vi.fn(),
    });
    // Mutant (seam drops confirmIcon): iconClass falls back to fa-crosshairs.
    expect(document.querySelectorAll('i.fa-solid.fa-person-walking')).toHaveLength(2);
    expect(document.querySelector('i.fa-solid.fa-crosshairs')).toBeNull();
  });
});