// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-06
//
// ── CharBonusActions — Healing Word picker live-HP + vacancy-cue lane ──
// Run BK census: the spell-table host (TargetSpellPopups) armed the AO
// vacancy-cue pattern (reanchorTargetsToLiveBoard + liveHp + fullHpCue) on
// the heal pickers, but the BONUS-ACTION host's Healing Word mount — the
// live cast path for a bonus-action spell — stayed bare `Select <Name>`
// radios, so players could not see vacancy without closing the picker.
// This host now mirrors the Aura of Vitality pattern. Faces locked here:
//   1. every candidate row renders its live bucket HP (`7/11 HP (64%)`
//      chip + `N of M HP` aria segment), re-anchored at open + echoed live;
//   2. a full-HP candidate gains the informs-only `At full HP` cue and its
//      row stays SELECTABLE — commit still routes the chosen name to the
//      handler with the { targetName } shape;
//   3. a dead board candidate stays GATED (cb7d50729 face preserved): the
//      re-anchor stamps dead:true → `Dead` cue + disabled radio that never
//      selects (the cue-informs-only law never softens the dead gate).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharBonusActions from './CharBonusActions.jsx';

const { flowShape, buckets, board } = vi.hoisted(() => ({
  flowShape: () => ({
    pendingMetamagic: null,
    gateMetamagic: vi.fn(),
    handleConfirm: vi.fn(),
    handleSkip: vi.fn(),
    pendingAid: null,
    handleAidConfirm: vi.fn(),
    handleAidSkip: vi.fn(),
    pendingBarkskin: null,
    handleBarkskinConfirm: vi.fn(),
    handleBarkskinSkip: vi.fn(),
    pendingHealingWord: null,
    handleHealingWordConfirm: vi.fn(),
    handleHealingWordSkip: vi.fn(),
    pendingSanctuary: null,
    handleSanctuaryConfirm: vi.fn(),
    handleSanctuarySkip: vi.fn(),
    pendingHex: null,
    handleHexConfirm: vi.fn(),
    handleHexSkip: vi.fn(),
    pendingLesserRestoration: null,
    handleLesserRestorationConfirm: vi.fn(),
    handleLesserRestorationSkip: vi.fn(),
  }),
  // Character HP buckets (name → key → stored value).
  buckets: {},
  // Live combat board rows consumed by getCombatSummary.
  board: { creatures: [] },
}));

vi.mock('../../hooks/combat/useSpellMetamagicFlow.js', () => ({
  useSpellMetamagicFlow: vi.fn(() => flowShape()),
}));

vi.mock('../../hooks/combat/useSpellUpcastFlow.js', () => ({
  useSpellUpcastFlow: vi.fn(() => ({
    buildUpcastLevels: vi.fn(() => []),
  })),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasAutomation: vi.fn(() => false),
}));

vi.mock('../../services/automation/index.js', () => ({
  executeHandler: vi.fn(),
}));

vi.mock('../../services/automation/handlers/combat/saveAttackHandler.js', () => ({
  isExhausted: vi.fn(() => false),
}));

vi.mock('../../services/automation/handlers/buffs/tempHpService.js', () => ({
  setTempHp: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
  getMultiTargetSpreadForSpell: vi.fn(() => null),
  triggerPostCastRiderSaves: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => board),
  getCurrentCombatRound: vi.fn(() => 1),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/combat/buffs/buffService.js', () => ({
  getInnateSorceryBonus: vi.fn((_playerName, _campaignName) => ({ saveDcBonus: 0 })),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getStore: vi.fn(() => new Map()),
  useSyncedState: vi.fn(() => [null, vi.fn()]),
  listeners: new Map(),
  getRuntimeValue: vi.fn((name, key) => buckets[name]?.[key] ?? null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  useRuntimeValue: vi.fn((name, key) => buckets[name]?.[key] ?? null),
}));

vi.mock('../../services/maps/mapsService.js', () => ({
  loadMapData: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
  getTargetFromAttacker: vi.fn(() => null),
  getCombatContext: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('../../services/rules/combat/rangeValidation.js', () => ({
  getNearestPlacedItem: vi.fn(() => null),
  rangeToFeet: vi.fn(() => null),
}));

vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../hooks/combat/useActionPopup.js', () => ({
  showWeaponMasteryPopup: vi.fn(),
  buildFeatureDetailHtml: vi.fn(() => null),
}));

vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: vi.fn(() => ({ popupHtml: null, setPopupHtml: vi.fn() })),
}));

// The picker renders REAL here — this host test pins the prop plumbing onto
// the shared modal's liveHp/fullHpCue tiers, so the modal itself must not be
// mocked. Its map-distance lane is stubbed (no map in test).
const mockGetTargetMapStatuses = vi.fn(() => Promise.resolve(null));
vi.mock('../../services/maps/spellOverlayService.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getTargetMapStatuses: (...args) => mockGetTargetMapStatuses(...args),
  };
});

vi.mock('./popups/MetamagicPopup.jsx', () => ({
  default: vi.fn(() => <div data-testid="metamagic-popup" />),
}));

vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
  default: vi.fn((props) => <div data-testid="spell-detail-popup">{props.spell?.name}</div>),
}));

vi.mock('./modals/HexAbilityModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="hex-ability-modal" />),
}));

vi.mock('./ArcaneVigorModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="arcane-vigor-modal">Arcane Vigor</div>),
}));

import { useSpellMetamagicFlow } from '../../hooks/combat/useSpellMetamagicFlow.js';

const CAMPAIGN = 'test-campaign';

const basePlayerStats = {
  name: 'TestCharacter',
  rules: '5e',
  level: 5,
  attacks: [],
  bonusActions: [],
  spellAbilities: {
    spells: [{ name: 'Healing Word', level: 1, range: '60 ft.', casting_time: '1 bonus action', prepared: 'Prepared', heal_at_slot_level: true }],
    modifier: 3,
    toHit: 7,
    saveDc: 15,
  },
};

function renderHealingWordPicker() {
  const flow = {
    ...flowShape(),
    pendingHealingWord: { creatureTargets: ['WoundedAlly', 'FullAlly', 'Goblin'] },
  };
  vi.mocked(useSpellMetamagicFlow).mockReturnValue(flow);
  render(<CharBonusActions playerStats={basePlayerStats} campaignName={CAMPAIGN} />);
  return flow;
}

describe('CharBonusActions - Healing Word picker live HP + At full HP cue', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    Object.keys(buckets).forEach(k => delete buckets[k]);
    Object.assign(buckets, {
      WoundedAlly: { currentHitPoints: 7, hitPoints: 11 },
      FullAlly: { currentHitPoints: 11, hitPoints: 11 },
    });
    board.creatures = [
      { name: 'WoundedAlly', type: 'player', currentHp: 7, maxHp: 11 },
      { name: 'FullAlly', type: 'player', currentHp: 11, maxHp: 11 },
      { name: 'Goblin', type: 'monster', currentHp: 0, maxHp: 7 },
    ];
  });

  it('renders each candidate row with its live HP readout (bucket-first, same shape as the AoV lane)', () => {
    renderHealingWordPicker();

    const wounded = screen.getByRole('radio', { name: 'Select WoundedAlly, 7 of 11 HP' });
    expect(wounded).toBeEnabled();
    expect(screen.getByText('7/11 HP (64%)')).toBeInTheDocument();
    // The wounded row carries no vacancy cue.
    expect(document.querySelectorAll('.secondary-target-full-hp')).toHaveLength(1);
  });

  it('cues a full-HP candidate `At full HP` and keeps the row selectable — commit still routes the pick', () => {
    const flow = renderHealingWordPicker();

    const full = screen.getByRole('radio', { name: 'Select FullAlly, 11 of 11 HP, At full HP' });
    const cue = screen.getByText('At full HP');
    expect(cue).toHaveClass('secondary-target-full-hp');
    expect(cue.getAttribute('title')).toContain('already at full HP');

    // Cue informs only: the row selects and the confirm commits with the
    // host's { targetName } payload shape.
    const confirmBtn = screen.getByRole('button', { name: /Cast Healing Word/ });
    expect(confirmBtn).toBeDisabled();
    fireEvent.click(full);
    fireEvent.click(screen.getByRole('button', { name: /Cast Healing Word/ }));
    expect(flow.handleHealingWordConfirm).toHaveBeenCalledWith({ targetName: 'FullAlly' });
    expect(flow.handleHealingWordSkip).not.toHaveBeenCalled();
  });

  it('keeps the cb7d50729 dead-row gate intact on this host: dead rows are stamped, cued, and never selectable', () => {
    const flow = renderHealingWordPicker();

    const dead = screen.getByRole('radio', { name: 'Select Goblin, 0 of 7 HP, Dead' });
    expect(dead).toBeDisabled();
    const cue = screen.getByText('Dead');
    expect(cue).toHaveClass('secondary-target-dead');
    const row = cue.closest('.secondary-target-row');
    expect(row).toHaveClass('secondary-target-disabled');

    // Neither the row click nor the radio selects — the confirm stays
    // disabled, so a dead target can never be committed through this host.
    fireEvent.click(row);
    fireEvent.click(dead);
    expect(screen.getByRole('button', { name: /Cast Healing Word/ })).toBeDisabled();
    expect(flow.handleHealingWordConfirm).not.toHaveBeenCalled();
  });
});
