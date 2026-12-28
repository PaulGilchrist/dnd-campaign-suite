// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import CharActionSpellPopups from './CharActionSpellPopups.jsx';

vi.mock('../common/popup.jsx', () => ({
  default: function TestPopup({ children }) {
    return <div data-testid="popup">{children}</div>;
  },
}));

vi.mock('./popups/MetamagicPopup.jsx', () => ({
  default: () => <div data-testid="metamagic-popup" />,
}));

vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
  default: () => <div data-testid="spell-detail-popup" />,
}));

vi.mock('./popups/MagicMissileTargetPopup.jsx', () => ({
  default: () => <div data-testid="magic-missile-popup" />,
}));

vi.mock('./modals/shared/CreatureSelectionModal.jsx', () => ({
  default: function TestCreatureSelectionModal({ title, targets, onConfirm, onSkip }) {
    return (
      <div data-testid={`creature-selection-${title}`}>
        {(targets || []).map((t, i) => (
          <span key={i} data-testid={`target-${i}`}>{typeof t === 'string' ? t : t.name}</span>
        ))}
        <button data-testid="confirm" onClick={() => onConfirm((targets || []).map(t => (typeof t === 'string' ? t : t.name)))}>Confirm</button>
        <button data-testid="skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));

// Touch-target specs always pass { name, type } objects; Greater Restoration's
// value/label effect step is owned by the greaterRestoration sibling file.
// The HP pair echoes as data-current-hp/data-max-hp so the fullHpCue reanchor
// wiring (present on fullHpCue lanes only) is observable per row.
vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
  default: function TestSecondaryTargetModal({ title, targets, onTargetSelected, onSkip, description, confirmLabel }) {
    return (
      <div data-testid={`secondary-modal-${title}`}>
        <span data-testid="title">{title}</span>
        <span data-testid="description">{description}</span>
        <span data-testid="confirm-label">{confirmLabel}</span>
        {(targets || []).map((t, i) => (
          <span key={i} data-testid={`target-${i}`} data-current-hp={t.currentHp} data-max-hp={t.maxHp} onClick={() => onTargetSelected(t.name)}>{t.name}</span>
        ))}
        <button data-testid="skip" onClick={onSkip}>Skip</button>
      </div>
    );
  },
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(() => null),
}));

const mockedCombatData = vi.hoisted(() => ({
  getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../services/encounters/combatData.js', () => mockedCombatData);

const runtimeStore = new Map();

// hpModifier.js (pulled in by the reanchor leaf) destructures setRuntimeValue
// from this module too — the mock must keep every named export its importers use.
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((key, prop) => runtimeStore.get(`${key}:${prop}`) ?? null),
  setRuntimeValue: vi.fn(),
}));

function createBaseProps(overrides) {
  return {
    playerStats: { name: 'Test Character', level: 5 },
    campaignName: 'test-campaign',
    selectedActionSpell: null,
    setSelectedActionSpell: vi.fn(),
    buildUpcastLevels: vi.fn(() => []),
    handleActionSpellCast: vi.fn(),
    actionPendingMetamagic: null,
    actionHandleConfirm: vi.fn(),
    actionHandleSkip: vi.fn(),
    actionPendingAid: null,
    actionHandleAidConfirm: vi.fn(),
    actionHandleAidSkip: vi.fn(),
    actionPendingBane: null,
    actionHandleBaneConfirm: vi.fn(),
    actionHandleBaneSkip: vi.fn(),
    actionPendingBless: null,
    actionHandleBlessConfirm: vi.fn(),
    actionHandleBlessSkip: vi.fn(),
    actionPendingFaerieFire: null,
    actionHandleFaerieFireConfirm: vi.fn(),
    actionHandleFaerieFireSkip: vi.fn(),
    actionPendingBeaconOfHope: null,
    actionHandleBeaconOfHopeConfirm: vi.fn(),
    actionHandleBeaconOfHopeSkip: vi.fn(),
    actionPendingPassWithoutTrace: null,
    actionHandlePassWithoutTraceConfirm: vi.fn(),
    actionHandlePassWithoutTraceSkip: vi.fn(),
    actionPendingHaste: null,
    actionHandleHasteConfirm: vi.fn(),
    actionHandleHasteSkip: vi.fn(),
    actionPendingBarkskin: null,
    actionHandleBarkskinConfirm: vi.fn(),
    actionHandleBarkskinSkip: vi.fn(),
    actionPendingHeal: null,
    actionHandleHealConfirm: vi.fn(),
    actionHandleHealSkip: vi.fn(),
    actionPendingGreaterRestoration: null,
    actionHandleGreaterRestorationConfirm: vi.fn(),
    actionHandleGreaterRestorationSkip: vi.fn(),
    actionHandleGreaterRestorationNoEffects: vi.fn(),
    actionPendingRemoveCurse: null,
    actionHandleRemoveCurseConfirm: vi.fn(),
    actionHandleRemoveCurseSkip: vi.fn(),
    actionPendingMagicMissile: null,
    actionHandleMagicMissileConfirm: vi.fn(),
    actionHandleMagicMissileSkip: vi.fn(),
    actionPendingMageArmor: null,
    actionHandleMageArmorConfirm: vi.fn(),
    actionHandleMageArmorSkip: vi.fn(),
    actionPendingCureWounds: null,
    actionHandleCureWoundsConfirm: vi.fn(),
    actionHandleCureWoundsSkip: vi.fn(),
    actionPendingRevivify: null,
    actionHandleRevivifyConfirm: vi.fn(),
    actionHandleRevivifySkip: vi.fn(),
    pendingActionMetamagic: null,
    handleActionMetamagicConfirm: vi.fn(),
    handleActionMetamagicSkip: vi.fn(),
    ...overrides,
  };
}

// Live board row the reanchor producer resolves against (armed in beforeEach
// for EVERY render): fullHpCue lanes must gain this HP pair, and every other
// touch-target lane must stay name-only even with the board present.
const LIVE_BOARD = { creatures: [{ name: 'Ally1', currentHp: 30, maxHp: 40 }] };

// One row per remaining touch-target spec: Remove Curse's range-interpolating
// function description is pinned by CharActionSpellPopups.test.jsx, and the
// Greater Restoration flow by .greaterRestoration.test.jsx. Each row pins the
// full pending→modal→handler wiring plus the two payload shapes (pick: 'array'
// sends [name], pick: 'object' sends { targetName }) and the fullHpCue
// reanchor opt-in via `liveHp` (the candidate gains its live board pair;
// null = name-only).
const TOUCH_TARGET_SPELLS = [
  // B5-7: the barkskin copy speaks the CASTER's floor — the base-props caster
  // carries no rules field, which defaults to the 5e floor of 16
  // (rulesFactory.js:27); the 2024 face is pinned by the dedicated test below.
  { name: 'Haste', pending: 'actionPendingHaste', confirm: 'actionHandleHasteConfirm', skip: 'actionHandleHasteSkip', pick: 'array', description: 'speed doubles', liveHp: null },
  { name: 'Barkskin', pending: 'actionPendingBarkskin', confirm: 'actionHandleBarkskinConfirm', skip: 'actionHandleBarkskinSkip', pick: 'array', description: "AC can't be less than 16", liveHp: null },
  { name: 'Mage Armor', pending: 'actionPendingMageArmor', confirm: 'actionHandleMageArmorConfirm', skip: 'actionHandleMageArmorSkip', pick: 'array', description: '13 + Dexterity modifier', liveHp: null },
  { name: 'Heal', pending: 'actionPendingHeal', confirm: 'actionHandleHealConfirm', skip: 'actionHandleHealSkip', pick: 'object', description: '70 hit points', liveHp: { current: '30', max: '40' } },
  { name: 'Cure Wounds', pending: 'actionPendingCureWounds', confirm: 'actionHandleCureWoundsConfirm', skip: 'actionHandleCureWoundsSkip', pick: 'object', description: 'touch range', liveHp: { current: '30', max: '40' } },
  { name: 'Revivify', pending: 'actionPendingRevivify', confirm: 'actionHandleRevivifyConfirm', skip: 'actionHandleRevivifySkip', pick: 'object', description: '0 Hit Points', liveHp: null },
];

function visibleTargetNames() {
  return screen.queryAllByTestId(/^target-\d+$/).map(el => el.textContent);
}

describe('CharActionSpellPopups - SecondaryTargetModal Spells', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runtimeStore.clear();
    mockedCombatData.getCombatSummary.mockReturnValue(LIVE_BOARD);
  });

  it.each(TOUCH_TARGET_SPELLS)(
    'runs $name target flow: metadata, $pick confirm payload, live-HP anchor opt-in, skip cancels',
    ({ name, pending, confirm, skip, pick, description, liveHp }) => {
      const confirmFn = vi.fn();
      const skipFn = vi.fn();
      render(
        <CharActionSpellPopups
          {...createBaseProps({ [confirm]: confirmFn, [skip]: skipFn })}
          {...{ [pending]: { creatureTargets: ['Ally1'] } }}
        />
      );

      expect(screen.getByTestId(`secondary-modal-${name}`)).toBeInTheDocument();
      expect(screen.getByTestId('title')).toHaveTextContent(name);
      expect(screen.getByTestId('confirm-label')).toHaveTextContent(`Cast ${name}`);
      expect(screen.getByTestId('description')).toHaveTextContent(description);
      expect(screen.getByTestId('target-0')).toHaveTextContent('Ally1');

      // fullHpCue lanes re-anchor onto the live board (the vacancy cue reads
      // current HP); every other touch-target lane stays name-only.
      if (liveHp) {
        expect(screen.getByTestId('target-0')).toHaveAttribute('data-current-hp', liveHp.current);
        expect(screen.getByTestId('target-0')).toHaveAttribute('data-max-hp', liveHp.max);
      } else {
        expect(screen.getByTestId('target-0')).not.toHaveAttribute('data-current-hp');
        expect(screen.getByTestId('target-0')).not.toHaveAttribute('data-max-hp');
      }

      screen.getByTestId('target-0').click();
      expect(confirmFn).toHaveBeenCalledTimes(1);
      expect(confirmFn).toHaveBeenCalledWith(pick === 'array' ? ['Ally1'] : { targetName: 'Ally1' });

      screen.getByTestId('skip').click();
      expect(skipFn).toHaveBeenCalledTimes(1);
    }
  );

  it('Barkskin copy speaks the 2024 floor (17) for a 2024 caster', () => {
    render(
      <CharActionSpellPopups
        {...createBaseProps({ actionPendingBarkskin: { creatureTargets: ['Ally1'] } })}
        playerStats={{ name: 'Test Character', level: 5, rules: '2024' }}
      />
    );
    expect(screen.getByTestId('secondary-modal-Barkskin')).toBeInTheDocument();
    expect(screen.getByTestId('description')).toHaveTextContent("AC can't be less than 17");
  });

  // Retired-claim guard (Class C family extension of the barkskin badge-copy
  // floor wording — mirrors the registry retired-claim guard in
  // targetEffectDefinitions.test.js #8B): barkskin is a FLOOR (5e "the
  // target's AC can't be less than 16"); the replace-era "AC becomes/set to
  // <floor>" framing is book-false for a target already above the floor and
  // must never return to the popup copy.
  it('the replace-era AC-becomes claim stays out of the Barkskin popup copy', () => {
    render(
      <CharActionSpellPopups
        {...createBaseProps({ actionPendingBarkskin: { creatureTargets: ['Ally1'] } })}
      />
    );
    const description = screen.getByTestId('description').textContent;
    expect(description).not.toContain('AC becomes');
    expect(description).not.toContain('AC set to');
  });
});

// The inside/outside-the-cage rule matrix is ALSO unit-tested against the
// canonical forcecageHandler.isForcecageBlocked export; these rows pin the
// component's own inlined filter copy AND its wiring into both modal lanes.
describe('CharActionSpellPopups - Forcecage blocking filter', () => {
  const forcecage = (target, source) => ({ effect: 'forcecage', target, source });

  const blockedCases = [
    { name: 'allows all targets when no targetEffects exist', effects: null, expected: ['Ally1', 'Ally2'] },
    { name: 'ignores non-forcecage target effects', effects: [{ effect: 'bless', target: 'Ally1', source: 'Cleric' }], expected: ['Ally1', 'Ally2'] },
    { name: 'blocks a target trapped in another caster\'s cage', effects: [forcecage('Ally1', 'Cage1')], expected: ['Ally2'] },
    { name: 'blocks free targets when the caster is trapped', effects: [forcecage('Test Character', 'Cage1')], expected: [] },
    { name: 'allows a co-trapped ally in the same cage but not free outsiders', effects: [forcecage('Test Character', 'Cage1'), forcecage('Ally1', 'Cage1')], expected: ['Ally1'] },
    { name: 'blocks targets trapped in a different cage than the caster', effects: [forcecage('Test Character', 'Cage1'), forcecage('Ally1', 'Cage2')], expected: [] },
  ];

  it.each(blockedCases)('Haste target list: $name', ({ effects, expected }) => {
    if (effects) runtimeStore.set('campaign:targetEffects', effects);
    render(
      <CharActionSpellPopups
        {...createBaseProps({ actionPendingHaste: { creatureTargets: ['Ally1', 'Ally2'] } })}
      />
    );
    // Modal presence, not just the (possibly empty) list: an absent modal
    // would vacuously satisfy the empty-expected rows.
    expect(screen.getByTestId('secondary-modal-Haste')).toBeInTheDocument();
    expect(visibleTargetNames()).toEqual(expected);
  });

  it('applies the same filter to the CreatureSelectionModal lane and its confirm payload', () => {
    const confirmFn = vi.fn();
    runtimeStore.set('campaign:targetEffects', [forcecage('Ally1', 'Cage1')]);
    render(
      <CharActionSpellPopups
        {...createBaseProps({
          actionPendingBless: { creatureTargets: ['Ally1', 'Ally2'], maxTargets: 3 },
          actionHandleBlessConfirm: confirmFn,
        })}
      />
    );
    expect(visibleTargetNames()).toEqual(['Ally2']);
    screen.getByTestId('confirm').click();
    expect(confirmFn).toHaveBeenCalledWith(['Ally2']);
  });
});