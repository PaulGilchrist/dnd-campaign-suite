// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// CharBonusActions cast-lane host contract: spell-detail-popup → Hex ability
// chooser lifecycle (a Hex cast opens the chooser, Cancel dismisses without
// casting, an ability pick gates the cast with { hexAbility }), upcast-levels
// wiring into the detail popup, and the PP127 carrier delivery + payload on
// the bonus lane's useSpellMetamagicFlow onExecute seam. Pending-popup
// display/routing lives in CharBonusActions.spellCasting.test.jsx; row click
// lanes in CharBonusActions.interactive.test.jsx; the CharActions twin of the
// PP127 delivery pin lives in CharActions.automation.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharBonusActions from './CharBonusActions.jsx';

// Full shape of the mocked useSpellMetamagicFlow return — every key the
// component destructures from the hook. Tests override only what they assert.
// resetAllMocks in beforeEach restores these default implementations, so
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
    pendingGreaterRestoration: null,
    handleGreaterRestorationConfirm: vi.fn(),
    handleGreaterRestorationSkip: vi.fn(),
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

vi.mock('../../hooks/combat/useMetamagic.js', () => ({
  getCurrentSorceryPoints: vi.fn(() => 10),
  getMaxSorceryPoints: vi.fn(() => 10),
  spendSorceryPoints: vi.fn(),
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
}));

vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../hooks/combat/useActionPopup.js', () => ({
  showWeaponMasteryPopup: vi.fn(),
  buildFeatureDetailHtml: vi.fn((entity) => {
    if (entity.details) {
      return `<b>${entity.name}</b><br/>${entity.description}<br/><br/>${entity.details}`;
    }
    return null;
  }),
}));

vi.mock('../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: vi.fn(() => ({ popupHtml: null, setPopupHtml: vi.fn() })),
}));

vi.mock('./popups/MetamagicPopup.jsx', () => ({
  default: vi.fn((_props) => <div data-testid="metamagic-popup">MetamagicPopup</div>),
}));

vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
  default: vi.fn((props) => {
    return (
      <div data-testid="spell-detail-popup">
        <div data-testid="spell-name">{props.spell?.name}</div>
        <span data-testid="upcast-levels">{JSON.stringify(props.upcastLevels ?? null)}</span>
        {props.onClose && <button data-testid="close-btn" onClick={props.onClose}>Close</button>}
        {props.onCast && <button data-testid="cast-btn" onClick={() => props.onCast(props.spell, {})}>Cast</button>}
      </div>
    );
  }),
}));

vi.mock('./modals/HexAbilityModal.jsx', () => ({
  default: vi.fn((props) => (
    <div className="sp-overlay" data-testid="hex-ability-modal">
      <div className="sp-modal sp-modal--wide">
        <div className="sp-header">Hex — Choose Ability</div>
        <div className="sp-body">
          <p>Choose an ability check for the target to have disadvantage on:</p>
          <div className="hex-ability-buttons">
            <button className="hex-ability-btn" onClick={() => props.onAbilitySelected('STR')}>Strength (STR)</button>
            <button className="hex-ability-btn" onClick={() => props.onAbilitySelected('DEX')}>Dexterity (DEX)</button>
            <button className="hex-ability-btn" onClick={() => props.onAbilitySelected('CON')}>Constitution (CON)</button>
            <button className="hex-ability-btn" onClick={() => props.onAbilitySelected('INT')}>Intelligence (INT)</button>
            <button className="hex-ability-btn" onClick={() => props.onAbilitySelected('WIS')}>Wisdom (WIS)</button>
            <button className="hex-ability-btn" onClick={() => props.onAbilitySelected('CHA')}>Charisma (CHA)</button>
          </div>
        </div>
        <div className="sp-actions">
          <button className="sp-dismiss-btn" data-testid="hex-cancel-btn" onClick={props.onCancel}>
            <i className="fa-solid fa-times"></i> Cancel
          </button>
        </div>
      </div>
    </div>
  )),
}));

vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
  default: vi.fn((props) => <div data-testid="secondary-target-modal">{props.title}</div>),
}));

vi.mock('./ArcaneVigorModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="arcane-vigor-modal">Arcane Vigor</div>),
}));

// importOriginal: the REAL isHealOnlySpell (fixpass#300 #22 — the heal-vs-
// damage row rule the component now imports); the stubs below keep their
// exact per-test behavior.
vi.mock('../../services/rules/core/spellDamageUtils.js', async (importOriginal) => ({
  ...(await importOriginal()),
  resolveSpellDamageAtLevel: vi.fn(() => null),
  isAutoHitSpell: vi.fn(() => false),
  resolveHealExpression: vi.fn(() => ''),
}));

// Carrier payload deps for the PP127 pin below: the bonus lane's
// buildBonusSpellRollFlags chains buildAttackContext → applyAttackFeatureContext,
// and nothing else in this component's graph imports either, so the stubs are
// inert for every other test in this file (the carrier is lazy — only the PP127
// test fires it).
vi.mock('../../services/automation/contextBuilder.js', () => ({
  buildAttackContext: vi.fn(() => Promise.resolve({ built: true })),
}));

vi.mock('./CharActions.attackFeatureContext.js', () => ({
  applyAttackFeatureContext: vi.fn((ctx, effects) => ({ ...ctx, foldedEffects: effects })),
}));

vi.mock('../../services/ui/spellSectionUtils.js', () => ({
  getBonusActionSpellNames: vi.fn(() => new Set(['Hex', 'Shocking Grasp'])),
}));

vi.mock('../../services/character/featureCategories.js', () => ({
  getCategories: vi.fn(() => ({ featuresToIgnore: ['Spellcasting'] })),
}));

vi.mock('../../hooks/combat/useSimpleDamageRoll.js', () => ({
  useSimpleDamageRoll: vi.fn(() => vi.fn()),
}));

vi.mock('../../hooks/combat/useSpellPositionResolver.js', () => ({
  useSpellPositionResolver: vi.fn(() => ({ resolvePositions: vi.fn().mockResolvedValue(undefined), cachedPosRef: {} })),
}));

vi.mock('../../hooks/combat/useSpellCastExecutor.js', () => ({
  useSpellCastExecutor: vi.fn(() => ({ castAction: vi.fn() })),
}));

vi.mock('../../services/ui/formatUtils.js', () => ({
  formatRange: vi.fn((range) => range || ''),
  signFormatter: { format: (n) => (n >= 0 ? `+${n}` : `${n}`) },
  getAttackSpellLevel: vi.fn(() => null),
}));

import { useSpellMetamagicFlow } from '../../hooks/combat/useSpellMetamagicFlow.js';
import { useSpellCastExecutor } from '../../hooks/combat/useSpellCastExecutor.js';
import { useSpellUpcastFlow } from '../../hooks/combat/useSpellUpcastFlow.js';
import { buildAttackContext } from '../../services/automation/contextBuilder.js';
import { applyAttackFeatureContext } from './CharActions.attackFeatureContext.js';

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

// Override the metamagic-flow host with stable mocks for the keys under test.
function mockFlow(overrides = {}) {
  vi.mocked(useSpellMetamagicFlow).mockReturnValue({ ...flowShape(), ...overrides });
}

// Shared spell fixtures — the exact object references the lane must thread
// through (row → detail popup → cast seam), asserted by identity below.
const hexSpell = { name: 'Hex', level: 1, range: '90 ft.', casting_time: '1 bonus action', prepared: 'Prepared' };
const shockingGrasp = { name: 'Shocking Grasp', level: 0, range: 'Touch', casting_time: '1 bonus action', prepared: 'Prepared' };

async function openSpellDetail(spell) {
  render(<CharBonusActions playerStats={createStats({ spellAbilities: { spells: [spell] } })} />);
  fireEvent.click(screen.getByText(spell.name));
  await waitFor(() => {
    expect(screen.getByTestId('spell-detail-popup')).toBeInTheDocument();
  });
}

async function castUntilHexModal(spell) {
  await openSpellDetail(spell);
  fireEvent.click(screen.getByTestId('cast-btn'));
  await waitFor(() => {
    expect(screen.getByTestId('hex-ability-modal')).toBeInTheDocument();
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
});

describe('CharBonusActions - Spell Cast Flow', () => {
  it('casting Hex opens the ability chooser; Cancel dismisses it without casting', async () => {
    const gateMetamagic = vi.fn();
    mockFlow({ gateMetamagic });
    // The chooser appearing at all is the Hex intercept in handleBonusSpellCast:
    // a cast that fell through to the direct gate path would never mount it.
    await castUntilHexModal(hexSpell);
    fireEvent.click(screen.getByTestId('hex-cancel-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('hex-ability-modal')).not.toBeInTheDocument();
    });
    expect(gateMetamagic).not.toHaveBeenCalled();
  });

  it('choosing an ability closes the chooser and gates the Hex cast with the chosen ability', async () => {
    const gateMetamagic = vi.fn();
    mockFlow({ gateMetamagic });
    await castUntilHexModal(hexSpell);
    fireEvent.click(screen.getByText(/Dexterity \(DEX\)/));
    // Exact args: the clicked spell reference and the literal chooser payload —
    // kills clones, wrong-ability hardcoding, and extra-field drift.
    await waitFor(() => {
      expect(gateMetamagic).toHaveBeenCalledWith(hexSpell, { hexAbility: 'DEX' });
    });
    expect(screen.queryByTestId('hex-ability-modal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('spell-detail-popup')).not.toBeInTheDocument();
  });

  it('feeds the selected spell into buildUpcastLevels and surfaces the built levels in the detail popup', async () => {
    const buildUpcastLevels = vi.fn(() => [1, 2, 3]);
    vi.mocked(useSpellUpcastFlow).mockReturnValue({ buildUpcastLevels });
    await openSpellDetail(shockingGrasp);
    expect(buildUpcastLevels).toHaveBeenCalledWith(shockingGrasp);
    expect(screen.getByTestId('upcast-levels')).toHaveTextContent('[1,2,3]');
  });
});

// PP127 carrier delivery (owner ruling 2026-12-19 [2] — hub-side fold):
// CharBonusActions' cast seam — the useSpellMetamagicFlow onExecute handoff —
// delivers the LAZY roll-flags carrier (metaCtx.attackRollFlags) to the
// executor for EVERY bonus-spell gate path (damage cell, spellbook modal,
// Hex chooser). The hub (noSavePath.js) folds it at the roll decision point
// (pinned in noSavePath.test.js); this pin owns the delivery wiring — the
// carrier is attached, NOT fired by the component (#820 latch-theft law) —
// plus the payload the carrier produces WHEN the hub fires it: the cast
// spell's roll context, built in the canonical bonus-lane shape
// (featRangeEffects stays null — the documented un-wired face), with the
// character's condition effects folded onto it.
describe('CharBonusActions - PP127 carrier delivery', () => {
  it('the cast seam hands the executor a metaCtx carrying the lazy roll-flags carrier, which builds the cast spell context when fired', async () => {
    const playerStats = createStats({ spellAbilities: { spells: [shockingGrasp] } });
    const conditionEffects = { autoRerollForAttack: true, autoRerollCondition: 'roll_equals_1' };
    render(<CharBonusActions playerStats={playerStats} conditionEffects={conditionEffects} />);

    const flowProps = vi.mocked(useSpellMetamagicFlow).mock.calls.at(-1)[0];
    const castAction = vi.mocked(useSpellCastExecutor).mock.results.at(-1).value.castAction;

    const spell = { name: 'Shocking Grasp', level: 0 };
    flowProps.onExecute(spell, {});

    // Delivery: the carrier is attached to metaCtx, NOT fired here.
    expect(castAction).toHaveBeenCalledWith(
      spell,
      expect.objectContaining({ attackRollFlags: expect.any(Function) }),
    );

    // Payload: firing the carrier (as the hub does at the roll decision
    // point) builds the roll context for THE CAST SPELL in the canonical
    // bonus-lane shape and folds the character's condition effects onto it.
    const flags = await castAction.mock.calls.at(-1)[1].attackRollFlags();
    expect(buildAttackContext).toHaveBeenCalledWith(
      expect.objectContaining({ attack: spell, playerStats, featRangeEffects: null }),
    );
    expect(applyAttackFeatureContext).toHaveBeenCalledWith({ built: true }, conditionEffects);
    expect(flags).toEqual({ built: true, foldedEffects: conditionEffects });
  });
});