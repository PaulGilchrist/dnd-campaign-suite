// @maintained-by-ai 2026-12-18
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
// Full adjudication at the latch comments in CharBonusActions.jsx.
// Harness: raw-dispatchEvent same-tick double-press (#511/#521/#526 mutant-
// discriminating discipline; #548/#555 template). #553 honesty note: the
// handler has NO await — no commit can hang, so the deferred-promise variant
// has no reachable lane here; the honest pin is the same-tick window itself
// (both dispatches inside ONE act, before any microtask drain or re-render) +
// the settle-rearm leg (the act flush drains the release microtask — a later
// deliberate press consumes again; a forgotten release wedges that leg). The
// mirror store reproduces production's synchronous mirror contract:
// setRuntimeValue writes the bucket in-tick (ResourcePoolModal.test.jsx:306-313
// discipline). Mutant (no latch): dispatch 2 re-runs the whole commit —
// decrement + audit row + slot charge times(2).
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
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

describe('CharBonusActions consumable-face same-tick double-press latch (fixpass#580)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  describe('Apply Poison row', () => {
    const poisonStats = () => createStats({
      name: 'PoisonCharacter',
      proficiency: 3,
      abilities: [{ name: 'Dexterity', bonus: 3 }, { name: 'Intelligence', bonus: 1 }],
      automation: { bonusActions: [{ type: 'apply_poison', name: 'Apply Poison' }] },
      bonusActions: [{ name: 'TestFeature', description: 'test' }],
    });

    it('same-tick double-press consumes ONE dose — the second dispatch stands down with zero writes', () => {
      const mirror = { poisonDoses: 3 };
      mockMirrorRuntime(mirror);
      render(<CharBonusActions playerStats={poisonStats()} campaignName={CAMPAIGN} />);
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
      expect(setRuntimeValue).toHaveBeenCalledWith('PoisonCharacter', 'poisonDoses', 2, CAMPAIGN);
      expect(addEntry).toHaveBeenCalledTimes(1);
      expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
        type: 'ability_use',
        abilityName: 'Apply Poison',
      }));
    });

    it('the settle releases the latch — a later deliberate press consumes again (never wedged)', async () => {
      const mirror = { poisonDoses: 3 };
      mockMirrorRuntime(mirror);
      render(<CharBonusActions playerStats={poisonStats()} campaignName={CAMPAIGN} />);
      const label = screen.getByText('Apply Poison:');

      act(() => {
        label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(mirror.poisonDoses).toBe(2);

      // Settle: the act flush drains the microtask queue — the unconditional
      // release ran (nothing in the commit path can reject: sync mirror-writes,
      // .catch'd addEntry, sync popup — #519 reject-trace).
      await act(async () => { });
      await waitFor(() => {
        expect(setPopupHtmlMock).toHaveBeenCalledTimes(1);
      });

      // A LATER deliberate press is a SECOND user action — it consumes again
      // (a forgotten release wedges this leg: the press stands down forever).
      fireEvent.click(label);
      expect(mirror.poisonDoses).toBe(1);
      expect(countWrites('poisonDoses')).toBe(2);
      expect(addEntry).toHaveBeenCalledTimes(2);
    });
  });

  describe('Eat Bolstering Treat row', () => {
    const treatStats = () => createStats({
      proficiency: 3,
      bonusActions: [{ name: 'TestFeature', description: 'test' }],
    });

    it.each([
      { label: 'bolsteringTreat lane', bolstering: 2, chef: 0, usesKey: 'bolsteringTreat', expectedRemaining: 1 },
      { label: 'chefBolsteringTreats precedence lane', bolstering: 2, chef: 2, usesKey: 'chefBolsteringTreats', expectedRemaining: 1 },
    ])('same-tick double-press eats ONE treat — $label: the second dispatch stands down with zero writes', ({ bolstering, chef, usesKey, expectedRemaining }) => {
      const mirror = { bolsteringTreat: bolstering, chefBolsteringTreats: chef };
      mockMirrorRuntime(mirror);
      render(<CharBonusActions playerStats={treatStats()} campaignName={CAMPAIGN} />);
      const label = screen.getByText('Eat Bolstering Treat:');

      // Same-tick double-press (#553: no await exists to hang — the honest
      // lane is the same-tick window itself). Mutant (no latch): dispatch 2's
      // fresh read sees the POST-decrement mirror and passes the `<= 0` gate —
      // DOUBLE-CONSUME (a second decrement + audit row + temp-HP grant).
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

    it('the settle releases the latch — a later deliberate press eats again (never wedged)', async () => {
      const mirror = { bolsteringTreat: 2, chefBolsteringTreats: 0 };
      mockMirrorRuntime(mirror);
      render(<CharBonusActions playerStats={treatStats()} campaignName={CAMPAIGN} />);
      const label = screen.getByText('Eat Bolstering Treat:');

      act(() => {
        label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(setTempHp).toHaveBeenCalledTimes(1);

      // Settle: the act flush drains the release microtask.
      await act(async () => { });
      await waitFor(() => {
        expect(setPopupHtmlMock).toHaveBeenCalledTimes(1);
      });

      // The later deliberate press consumes again (the second, deliberate use).
      fireEvent.click(label);
      expect(setTempHp).toHaveBeenCalledTimes(2);
      expect(mirror.bolsteringTreat).toBe(0);
      expect(countWrites('bolsteringTreat')).toBe(2);
      expect(addEntry).toHaveBeenCalledTimes(2);
    });
  });
});
