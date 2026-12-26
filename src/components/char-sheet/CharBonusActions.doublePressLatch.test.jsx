// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression pin (fixpass#580 — #576 census §4.3 NUMERIC-DECREMENT consume-face
// adjudication, verdict EXPOSED): CharBonusActions handleApplyPoison /
// handleEatBolsteringTreat. The fresh-read `current <= 0` gate closes the
// NEGATIVE/exhaustion axis only — both dispatches of a same-tick double-press
// run the FULLY-SYNCHRONOUS handler body (no await), so dispatch 2's fresh
// getRuntimeValue read sees dispatch 1's synchronous mirror-write
// (useRuntimeState.js:177 store.set) and passes the gate whenever uses ≥ 2:
// TWO doses consumed / TWO audit rows / (treat) DOUBLE temp-HP grant by ONE
// misfired press — the #546 doctrine's misfire double-consume class (a same-tick
// double-press is ONE user action and must consume once).
// Fix: the #561 component-local ref latch ADAPTED to the synchronous handler —
// claimed after every refuse gate, released via microtask deferral (the release
// cannot land at the synchronous body's end: dispatch 2 runs only after
// dispatch 1's handler returns, so an inline release would land BEFORE it).
// Carrier is ONE ref with PER-LANE fields — a poison press must not stand down
// a treat press (pinned by the settle/lane-independence test below).
// Full adjudication at the latch comments in CharBonusActions.jsx.
// Harness: raw-dispatchEvent same-tick double-press (#511/#521/#526 mutant-
// discriminating discipline; #548/#555 template). #553 honesty note: the
// handler has NO await — no commit can hang, so the honest pin is the same-tick
// window itself (both dispatches inside ONE act, before any microtask drain or
// re-render) + the settle-rearm leg (a later deliberate press consumes again;
// a forgotten release wedges it). The mirror store reproduces production's
// synchronous mirror contract (ResourcePoolModal.test.jsx discipline).
// Mutants caught here: no latch (dispatch 2 re-runs the whole commit);
// shared single-boolean latch (treat stands down after a poison press);
// forgotten release (later deliberate presses wedge forever).
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharBonusActions from './CharBonusActions.jsx';

const { setPopupHtmlMock } = vi.hoisted(() => ({ setPopupHtmlMock: vi.fn() }));

vi.mock('../../hooks/combat/useSpellMetamagicFlow.js', () => ({
  useSpellMetamagicFlow: vi.fn(() => ({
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
  })),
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
  useDiceRollPopup: vi.fn(() => ({ popupHtml: null, setPopupHtml: setPopupHtmlMock })),
}));

vi.mock('./popups/MetamagicPopup.jsx', () => ({
  default: vi.fn((props) => <div data-testid="metamagic-popup">{props.spell?.name || 'MetamagicPopup'}</div>),
}));

vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
  default: vi.fn((props) => <div data-testid="spell-detail-popup">{props.spell?.name || 'SpellDetailPopup'}</div>),
}));

vi.mock('./modals/HexAbilityModal.jsx', () => ({
  default: vi.fn((props) => <div data-testid="hex-ability-modal"><button onClick={props.onCancel}>Cancel</button></div>),
}));

vi.mock('./modals/shared/SecondaryTargetModal.jsx', () => ({
  default: vi.fn((props) => <div data-testid="secondary-target-modal">{props.title}</div>),
}));

vi.mock('./ArcaneVigorModal.jsx', () => ({
  default: vi.fn(() => <div data-testid="arcane-vigor-modal">Arcane Vigor</div>),
}));

vi.mock('../../services/rules/core/spellDamageUtils.js', () => ({
  resolveSpellDamageAtLevel: vi.fn(() => null),
  isAutoHitSpell: vi.fn(() => false),
  resolveHealExpression: vi.fn(() => ''),
}));

vi.mock('../../services/ui/spellSectionUtils.js', () => ({
  getBonusActionSpellNames: vi.fn(() => new Set()),
}));

vi.mock('../../services/character/featureCategories.js', () => ({
  getCategories: vi.fn(() => ({ featuresToIgnore: ['Spellcasting'] })),
}));

vi.mock('../../hooks/combat/useSpellPositionResolver.js', () => ({
  useSpellPositionResolver: vi.fn(() => ({ resolvePositions: vi.fn(), cachedPosRef: {} })),
}));

vi.mock('../../hooks/combat/useSpellCastExecutor.js', () => ({
  useSpellCastExecutor: vi.fn(() => ({ castAction: vi.fn() })),
}));

vi.mock('../../services/ui/formatUtils.js', () => ({
  formatRange: vi.fn((range) => range || ''),
  signFormatter: { format: (n) => (n >= 0 ? `+${n}` : `${n}`) },
  getAttackSpellLevel: vi.fn(() => null),
}));

import { getRuntimeValue, setRuntimeValue, useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js';

const CAMPAIGN = 'test-campaign';

const basePlayerStats = {
  name: 'TestCharacter',
  rules: '5e',
  level: 5,
  attacks: [],
  bonusActions: [],
  spellAbilities: { spells: [] },
};

function createStats(overrides = {}) {
  return { ...basePlayerStats, ...overrides };
}

// Mirror-runtime harness: the mock trio reproduces production's synchronous
// mirror contract — setRuntimeValue writes the bucket IN-TICK (the real
// useRuntimeState.js:177 store.set precedes the fire-and-forget PATCH), so
// dispatch 2's fresh getRuntimeValue read honestly sees dispatch 1's decrement.
// Enforcement stays OFF (mirror['enforcement'] → null): the real chargeSlot /
// assertCanAct fast-path to zero writes, keeping the census channel-pure.
function mockMirrorRuntime(mirror) {
  vi.mocked(useRuntimeValue).mockImplementation((name, key) => mirror[key] ?? null);
  vi.mocked(getRuntimeValue).mockImplementation((name, key) => mirror[key] ?? null);
  vi.mocked(setRuntimeValue).mockImplementation((name, key, value) => {
    mirror[key] = value;
    return Promise.resolve();
  });
}

const countWrites = (key) => setRuntimeValue.mock.calls.filter(c => c[1] === key).length;

// Stats carrying BOTH consume faces: the Apply Poison automation row and a
// visible Eat Bolstering Treat row (proficiency ≥ 1 + mirror pool > 0).
const bothFacesStats = () => createStats({
  proficiency: 3,
  automation: { bonusActions: [{ type: 'apply_poison', name: 'Apply Poison' }] },
  bonusActions: [{ name: 'TestFeature', description: 'test' }],
});

describe('CharBonusActions consumable-face same-tick double-press latch (fixpass#580)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  it('Apply Poison: same-tick double-press consumes ONE dose — the second dispatch stands down with zero writes', () => {
    const mirror = { poisonDoses: 3 };
    mockMirrorRuntime(mirror);
    render(<CharBonusActions playerStats={bothFacesStats()} campaignName={CAMPAIGN} />);
    const label = screen.getByText('Apply Poison:');

    // Same-tick double-press: both raw clicks dispatch BEFORE React can
    // re-render and before any microtask drain (the handler is fully
    // synchronous — no commit hangs, #553). The ref latch is the only guard
    // in this window: dispatch 2's fresh read sees the POST-decrement mirror
    // (2 > 0), so the `<= 0` gate PASSES — the mutant (no latch) re-runs the
    // whole commit (poisonDoses 3→1, a second audit row, a second slot
    // charge). The latch's microtask release is still QUEUED at this point.
    act(() => {
      label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // ONE consumption: 3→2, one poisonedWeaponsActive arm, one audit row.
    expect(mirror.poisonDoses).toBe(2);
    expect(countWrites('poisonDoses')).toBe(1);
    expect(countWrites('poisonedWeaponsActive')).toBe(1);
    expect(addEntry).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
      type: 'ability_use',
      abilityName: 'Apply Poison',
    }));
  });

  describe('Eat Bolstering Treat row', () => {
    it.each([
      { label: 'bolsteringTreat lane', bolstering: 2, chef: 0, usesKey: 'bolsteringTreat', expectedRemaining: 1 },
      { label: 'chefBolsteringTreats precedence lane', bolstering: 2, chef: 2, usesKey: 'chefBolsteringTreats', expectedRemaining: 1 },
    ])('same-tick double-press eats ONE treat — $label: the second dispatch stands down with zero writes', ({ bolstering, chef, usesKey, expectedRemaining }) => {
      const mirror = { bolsteringTreat: bolstering, chefBolsteringTreats: chef };
      mockMirrorRuntime(mirror);
      render(<CharBonusActions playerStats={bothFacesStats()} campaignName={CAMPAIGN} />);
      const label = screen.getByText('Eat Bolstering Treat:');

      // Same-tick double-press (#553: no await exists to hang — the honest
      // lane is the same-tick window itself). Mutant (no latch): dispatch 2's
      // fresh read sees the POST-decrement mirror and passes the `<= 0` gate —
      // DOUBLE-CONSUME (a second decrement + audit row + temp-HP grant). The
      // chef-precedence lane also pins the isChef uses-key selection (the
      // only chef-consumption pin — the interactive file delegates here).
      act(() => {
        label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      expect(setTempHp).toHaveBeenCalledTimes(1);
      expect(setTempHp).toHaveBeenCalledWith('TestCharacter', 3, CAMPAIGN);
      expect(countWrites(usesKey)).toBe(1);
      expect(setRuntimeValue).toHaveBeenCalledWith('TestCharacter', usesKey, expectedRemaining, CAMPAIGN);
      expect(addEntry).toHaveBeenCalledTimes(1);
      // #7 family conversion: the treat grant rides the dedicated temp_hp row
      // class — canonical stamps.
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'temp_hp',
        targetName: 'TestCharacter',
        amount: 3,
        sourceName: 'Bolstering Treat',
      }));
    });
  });

  it('lanes stay independent AND the settle releases both latches — later deliberate presses consume again (never wedged)', async () => {
    const mirror = { poisonDoses: 2, bolsteringTreat: 2, chefBolsteringTreats: 0 };
    mockMirrorRuntime(mirror);
    render(<CharBonusActions playerStats={bothFacesStats()} campaignName={CAMPAIGN} />);
    const poisonLabel = screen.getByText('Apply Poison:');
    const treatLabel = screen.getByText('Eat Bolstering Treat:');

    // Same-tick: a double-press on EACH face inside ONE act. Lane
    // independence: the treat dispatches run while the poison latch is
    // claimed — a shared single-boolean latch mutant stands the treat press
    // down (setTempHp never fires), while the per-lane fields let both faces
    // consume exactly once.
    act(() => {
      poisonLabel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      poisonLabel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      treatLabel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      treatLabel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(mirror.poisonDoses).toBe(1);
    expect(mirror.bolsteringTreat).toBe(1);
    expect(setTempHp).toHaveBeenCalledTimes(1);
    expect(addEntry).toHaveBeenCalledTimes(2); // one row per face

    // Settle: the act flush drains the release microtasks (nothing in the
    // commit path can reject: sync mirror-writes, .catch'd addEntry, sync
    // popup — #519 reject-trace).
    await act(async () => { });

    // A LATER deliberate press on each face is a SECOND user action — each
    // consumes again (a forgotten release wedges these legs: the press
    // stands down forever).
    fireEvent.click(poisonLabel);
    fireEvent.click(treatLabel);
    expect(mirror.poisonDoses).toBe(0);
    expect(mirror.bolsteringTreat).toBe(0);
    expect(countWrites('poisonDoses')).toBe(2);
    expect(countWrites('bolsteringTreat')).toBe(2);
    expect(setTempHp).toHaveBeenCalledTimes(2);
  });
});