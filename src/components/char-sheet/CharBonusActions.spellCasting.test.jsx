// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:41:57
// CharBonusActions host: pending-popup DISPLAY + routing contract.
// When useSpellMetamagicFlow arms a pending state, this host must surface the
// right popup/modal with the right display data (spell identity, sorcery
// points, chooser title + targets) and route the presses back to the matching
// handler — the metamagic popup's confirm/skip straight to handleConfirm/
// handleSkip, and the chooser's target/skip to the lane handler with the
// per-spell arg shape — staying popup-free when idle.
// Action/spell-row click lanes live in CharBonusActions.interactive.test.jsx;
// the Hex/upcast detail-popup host is covered in
// CharBonusActions.spellCastFlow.test.jsx; Lesser Restoration/Hex target
// popups in CharBonusActions.lesserRestoration.test.jsx. The per-lane
// Barkskin/Healing Word/Sanctuary confirm arg shapes are additionally
// re-pinned end-to-end through the REAL modal in
// CharBonusActions.wrapperPromise.test.jsx (and Healing Word in
// CharBonusActions.healingWordVacancyCue.test.jsx) — this file pins the
// host wiring itself (display mapping + press routing) at the unit level.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharBonusActions from './CharBonusActions.jsx';

// Full shape of the mocked useSpellMetamagicFlow return — every key the
// component destructures from the hook. Tests override only what they assert.
// resetAllMocks in beforeEach restores this default implementation, so
// per-test mockReturnValue overrides never leak.
const { flowShape } = vi.hoisted(() => ({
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
  getCombatSummary: vi.fn(() => ({ creatures: [] })),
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
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  useRuntimeValue: vi.fn(() => null),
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

// Echo the display data the host must pass through: spell identity on the
// metamagic popup, title + creature targets on the shared chooser modal. The
// metamagic mock also renders confirm/skip buttons wired to the host's
// onConfirm/onSkip props so its press routing is observable at the DOM.
vi.mock('./popups/MetamagicPopup.jsx', () => ({
  default: vi.fn((props) => (
    <div data-testid="metamagic-popup">
      {props.spell?.name} L{props.spell?.level} SP {props.playerStats?._metamagicCurrentSP}
      <button onClick={() => props.onConfirm()}>Confirm</button>
      <button onClick={() => props.onSkip()}>Skip</button>
    </div>
  )),
}));

vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
  default: vi.fn((props) => <div data-testid="spell-detail-popup">{props.spell?.name}</div>),
}));

vi.mock('./modals/HexAbilityModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="hex-ability-modal" />),
}));

// Echo modal mock: renders title + description + each mapped target as a
// pressable option and a skip button so the host's target/skip routing AND
// the chooser copy (barkskinCastDescription) are observable at the DOM.
vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
  default: vi.fn((props) => (
    <div data-testid="secondary-target-modal">
      {props.title}
      <span data-testid="description">{props.description}</span>
      {(props.targets || []).map((t) => (
        <button key={t.name} data-testid={`target-${t.name}`} onClick={() => props.onTargetSelected(t.name)}>
          {t.name}
        </button>
      ))}
      <button data-testid="modal-skip" onClick={() => props.onSkip()}>Skip</button>
    </div>
  )),
}));

vi.mock('./ArcaneVigorModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="arcane-vigor-modal">Arcane Vigor</div>),
}));

import { useSpellMetamagicFlow } from '../../hooks/combat/useSpellMetamagicFlow.js';

const CAMPAIGN = 'test-campaign';

const bonusSpell = (spell) => ({
  casting_time: '1 bonus action',
  prepared: 'Prepared',
  ...spell,
});

const basePlayerStats = {
  name: 'TestCharacter',
  rules: '5e',
  level: 5,
  attacks: [],
  bonusActions: [],
  spellAbilities: { spells: [], modifier: 3, toHit: 7, saveDc: 15 },
};

function createStats(overrides = {}) {
  return { ...basePlayerStats, ...overrides };
}

function renderWithSpells(spells) {
  render(<CharBonusActions playerStats={createStats({ spellAbilities: { ...basePlayerStats.spellAbilities, spells } })} campaignName={CAMPAIGN} />);
}

// Override the metamagic-flow host with stable mocks for the keys under test.
function mockFlow(overrides = {}) {
  vi.mocked(useSpellMetamagicFlow).mockReturnValue({ ...flowShape(), ...overrides });
}

describe('CharBonusActions - pending popup display', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it.each([
    {
      label: 'surfaces the MetamagicPopup mapped from pendingMetamagic (name, level, SP)',
      pending: { spellName: 'Fireball', spellLevel: 3, _currentSP: 5 },
      shown: true,
    },
    {
      label: 'renders no popup and no chooser when the flow is idle',
      pending: null,
      shown: false,
    },
  ])('$label', ({ pending, shown }) => {
    mockFlow({ pendingMetamagic: pending });
    renderWithSpells([bonusSpell({ name: 'Shocking Grasp', level: 0, range: 'Touch' })]);

    const popup = screen.queryByTestId('metamagic-popup');
    expect(!!popup).toBe(shown);
    if (shown) {
      // Pins the host→popup data mapping, not just the popup's presence:
      // spellName/spellLevel → spell.{name,level}, _currentSP → _metamagicCurrentSP.
      expect(popup).toHaveTextContent('Fireball L3 SP 5');
    } else {
      expect(screen.queryByTestId('secondary-target-modal')).not.toBeInTheDocument();
      expect(screen.queryByTestId('spell-detail-popup')).not.toBeInTheDocument();
      // Idle row still renders and carries the cross-component castable-row
      // testid contract ('Shocking Grasp' → 'shocking-grasp' slug).
      expect(screen.getByTestId('castable-row-shocking-grasp')).toHaveTextContent('Shocking Grasp');
    }
  });

  // The metamagic popup's own press routing: the host wires onConfirm/onSkip
  // straight from the flow hook (CharBonusActions.jsx SpellCastPopups), so a
  // swapped or dropped wire is caught here at the unit level.
  it('routes the metamagic popup confirm/skip presses to the flow handlers', () => {
    const handlers = { handleConfirm: vi.fn(), handleSkip: vi.fn() };
    mockFlow({ pendingMetamagic: { spellName: 'Fireball', spellLevel: 3, _currentSP: 5 }, ...handlers });
    renderWithSpells([bonusSpell({ name: 'Shocking Grasp', level: 0, range: 'Touch' })]);

    const popup = within(screen.getByTestId('metamagic-popup'));
    fireEvent.click(popup.getByRole('button', { name: 'Confirm' }));
    fireEvent.click(popup.getByRole('button', { name: 'Skip' }));
    expect(handlers.handleConfirm).toHaveBeenCalledTimes(1);
    expect(handlers.handleSkip).toHaveBeenCalledTimes(1);
  });

// One chooser per armed pending lane, armed simultaneously so cross-lane
  // isolation is pinned too: the host maps each lane's raw creatureTargets
  // onto { name, type } rows under the lane's title, and a press reaches
  // ONLY the chooser it was made in, wrapped in that lane's arg shape
  // (Barkskin array, Healing Word { targetName }, Sanctuary raw name).
  it('routes each armed chooser\'s target/skip presses to only that lane\'s handler with the per-spell arg shape', () => {
    const handlers = {
      handleBarkskinConfirm: vi.fn(), handleBarkskinSkip: vi.fn(),
      handleHealingWordConfirm: vi.fn(), handleHealingWordSkip: vi.fn(),
      handleSanctuaryConfirm: vi.fn(), handleSanctuarySkip: vi.fn(),
    };
    mockFlow({
      pendingBarkskin: { creatureTargets: ['BarkAlly'] },
      pendingHealingWord: { creatureTargets: ['HealAlly'] },
      pendingSanctuary: { creatureTargets: ['SancAlly'] },
      ...handlers,
    });
    renderWithSpells([bonusSpell({ name: 'Shocking Grasp', level: 0, range: 'Touch' })]);

    const chooserFor = (title) => {
      const modal = screen.getAllByTestId('secondary-target-modal').find(m => m.textContent.includes(title));
      expect(modal, `no chooser titled ${title}`).toBeTruthy();
      return within(modal);
    };

    // Display: each lane's target renders under its own title.
    expect(chooserFor('Barkskin').getByRole('button', { name: 'BarkAlly' })).toBeInTheDocument();
    expect(chooserFor('Healing Word').getByRole('button', { name: 'HealAlly' })).toBeInTheDocument();
    expect(chooserFor('Sanctuary').getByRole('button', { name: 'SancAlly' })).toBeInTheDocument();

    // Target presses: each reaches only its lane's confirm handler, with the
    // per-spell arg shape; no skip fires.
    fireEvent.click(chooserFor('Barkskin').getByRole('button', { name: 'BarkAlly' }));
    fireEvent.click(chooserFor('Healing Word').getByRole('button', { name: 'HealAlly' }));
    fireEvent.click(chooserFor('Sanctuary').getByRole('button', { name: 'SancAlly' }));
    expect(handlers.handleBarkskinConfirm).toHaveBeenCalledTimes(1);
    expect(handlers.handleBarkskinConfirm).toHaveBeenCalledWith(['BarkAlly']);
    expect(handlers.handleHealingWordConfirm).toHaveBeenCalledTimes(1);
    expect(handlers.handleHealingWordConfirm).toHaveBeenCalledWith({ targetName: 'HealAlly' });
    expect(handlers.handleSanctuaryConfirm).toHaveBeenCalledTimes(1);
    expect(handlers.handleSanctuaryConfirm).toHaveBeenCalledWith('SancAlly');
    expect(handlers.handleBarkskinSkip).not.toHaveBeenCalled();
    expect(handlers.handleHealingWordSkip).not.toHaveBeenCalled();
    expect(handlers.handleSanctuarySkip).not.toHaveBeenCalled();

    // Skip presses: each reaches only its lane's skip handler; the confirms
    // from above stay at exactly 1.
    fireEvent.click(chooserFor('Barkskin').getByRole('button', { name: 'Skip' }));
    fireEvent.click(chooserFor('Healing Word').getByRole('button', { name: 'Skip' }));
    fireEvent.click(chooserFor('Sanctuary').getByRole('button', { name: 'Skip' }));
    expect(handlers.handleBarkskinSkip).toHaveBeenCalledTimes(1);
    expect(handlers.handleHealingWordSkip).toHaveBeenCalledTimes(1);
    expect(handlers.handleSanctuarySkip).toHaveBeenCalledTimes(1);
    expect(handlers.handleBarkskinConfirm).toHaveBeenCalledTimes(1);
    expect(handlers.handleHealingWordConfirm).toHaveBeenCalledTimes(1);
    expect(handlers.handleSanctuaryConfirm).toHaveBeenCalledTimes(1);
  });

  // Retired-claim guard (Class C family extension of the barkskin badge-copy
  // floor wording — ledger #476 / gated.md item 5): CharBonusActions renders
  // its OWN barkskin cast-confirm string (barkskinCastDescription,
  // CharBonusActions.jsx:132), separate from the CharActionSpellPopups lane
  // pinned in CharActionSpellPopups.secondaryTargets.test.jsx — a regression
  // to the replace-era framing must fail a pin HERE, not only in the shared
  // guard. Barkskin is a FLOOR (5e "the target's AC can't be less than 16");
  // the "AC becomes/set to <floor>" replacement is book-false for a target
  // already above the floor and must never return to this host's chooser copy.
  it('the Barkskin chooser copy speaks the FLOOR — the replace-era AC-becomes claim stays out', () => {
    mockFlow({ pendingBarkskin: { creatureTargets: ['BarkAlly'] } });
    renderWithSpells([bonusSpell({ name: 'Shocking Grasp', level: 0, range: 'Touch' })]);

    const description = screen.getByTestId('description').textContent;
    expect(description).toContain("AC can't be less than 16");
    expect(description).not.toContain('AC becomes');
    expect(description).not.toContain('AC set to');
  });

  // One render, three rows: the Type column branch family (heal face →
  // 'Healing', damage face → its damage type, neither → 'Utility'). The
  // healing spell must not fall through to the default 'Utility' label.
  it('labels each bonus spell row by its damage/heal face — Healing, damage type, or Utility', () => {
    renderWithSpells([
      bonusSpell({ name: 'Healing Word', level: 1, range: '60 ft.', heal_at_slot_level: true }),
      bonusSpell({ name: 'Flaming Sphere', level: 1, range: '60 ft.', dc: { dc_type: 'DEX' }, damage: { damage_at_slot_level: { 1: '8d6' }, damage_type: 'Fire' } }),
      bonusSpell({ name: 'Misty Step', level: 2, range: 'Self' }),
    ]);
    expect(screen.getByText('Healing Word')).toBeInTheDocument();
    expect(screen.getByText('Healing')).toBeInTheDocument();
    expect(screen.getByText('Flaming Sphere')).toBeInTheDocument();
    expect(screen.getByText('Fire')).toBeInTheDocument();
    expect(screen.getByText('Misty Step')).toBeInTheDocument();
    expect(screen.getByText('Utility')).toBeInTheDocument();
  });

  // fixpass#300 (#22 warMagic trio — ruling A): consumer alignment. The
  // damage+heal row (disk Vampiric Touch shape) is NOT an auto-hit heal on
  // the bonus lane either: the DAMAGE face wins the chip and the Type column
  // (the 'half_damage' heal is a post-damage capability, not the display).
  it('damage+heal row (Vampiric Touch) shows its damage formula and damage type — never the raw token or Healing', () => {
    renderWithSpells([bonusSpell({
      name: 'Vampiric Touch', level: 3, range: 'Self', attack_type: 'melee',
      damage: { damage_at_slot_level: { 3: '3d6' }, damage_type: 'Necrotic' },
      heal_at_slot_level: { 3: 'half_damage' },
    })]);

    expect(screen.getByLabelText('Vampiric Touch bonus action damage roll')).toHaveTextContent('3d6');
    expect(screen.getByText('Necrotic')).toBeInTheDocument();
    expect(screen.queryByText('half_damage')).not.toBeInTheDocument();
    expect(screen.queryByText('Healing')).not.toBeInTheDocument();
  });
});
