// @maintained-by-ai 2026-12-23
/**
 * CharSpells — Restoration spell popups (Greater Restoration / Lesser Restoration).
 *
 * Covers the two-step restoration flow CharSpells wires through TargetSpellPopups:
 * target picker → live detection of removable effects/conditions from the runtime
 * store and combat summary (dedup, case-insensitive merge, restoration-scope
 * filtering) → confirm payload shapes.
 *
 * The stage wiring BOTH spells share (target step, skip-at-selection, no-effects
 * dismissal) is exercised once per spell through SHARED_STAGE_FLOWS below; the
 * detection/payload tests are spell-specific. SecondaryTargetModal is stubbed with
 * a faithful minimal contract (radio row selects, confirm button dispatches
 * `onTargetSelected(selected)`, Skip closes) so tests exercise real user behavior
 * via accessible roles without reaching into modal internals. Other CharSpells
 * behaviors are covered by the sibling CharSpells.*.test.jsx files; handler
 * internals are covered by the useSpellMetamagicFlow.* hook tests.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockPlayerStats } from './CharSpells.test-utils.js';
import CharSpells from './CharSpells.jsx';

// Flow hook return values are plain closures over these per-test stubs, so no
// resetAllMocks games are needed to keep them stable across tests.
let flow;
let upcastFlow;

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  useRuntimeValue: () => [],
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: () => {},
}));

vi.mock('../../../hooks/combat/useActionPopup.js', () => ({
  default: () => ({}),
}));

vi.mock('../../../hooks/combat/useLoggedDiceRoll.js', () => ({
  default: () => ({ rollAttack: vi.fn(), rollDamage: vi.fn(), quickRollPlayerSave: vi.fn() }),
}));

vi.mock('../../../hooks/combat/DiceRollContext.js', () => ({
  useDiceRollPopup: () => ({ setPopupHtml: vi.fn() }),
}));

vi.mock('../../../hooks/combat/useSpellMetamagicFlow.js', () => ({
  useSpellMetamagicFlow: () => flow,
}));

vi.mock('../../../hooks/combat/useSpellUpcastFlow.js', () => ({
  useSpellUpcastFlow: () => upcastFlow,
}));

vi.mock('../../../hooks/combat/useSpellCastExecutor.js', () => ({
  useSpellCastExecutor: () => ({ castAction: vi.fn() }),
}));

vi.mock('../../../hooks/combat/useSpellPositionResolver.js', () => ({
  useSpellPositionResolver: () => ({
    resolvePositions: () => Promise.resolve(),
    cachedPosRef: { current: null },
  }),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
  getCombatContext: () => Promise.resolve(null),
  getTargetFromAttacker: () => null,
  getAttackerTargetName: () => null,
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => Promise.resolve({ creatures: [] })),
}));

vi.mock('../../../services/maps/mapsService.js', () => ({
  loadMapData: () => Promise.resolve({ players: [], placedItems: [] }),
}));

vi.mock('../../../services/rules/combat/rangeValidation.js', () => ({
  getNearestPlacedItem: () => null,
}));

vi.mock('../../../services/ui/dataLoader.js', () => ({
  loadMonsters: () => Promise.resolve([]),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
  isInnateSorceryActive: () => false,
}));

vi.mock('../../../services/automation/handlers/spells/shapechangeService.js', () => ({
  confirmShapechangeTransform: () => Promise.resolve(),
}));

vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  prepareSpellCast: () => Promise.resolve(),
  isFreeCastAuthorized: () => false,
  isWizardRitualAdeptSpell: () => false,
}));

vi.mock('../useAttackDamageResolution.js', () => ({
  normalizeAutoDamage: vi.fn(),
  resolveAttackDamageStandalone: () => Promise.resolve(),
}));

// Sub-components unrelated to the restoration stage — inert so they can neither
// fail nor pollute the queries these tests make.
vi.mock('./CharSpellSlots.jsx', () => ({ default: () => null }));
vi.mock('./SpellDetailPopup.jsx', () => ({ default: () => null }));
vi.mock('../popups/MetamagicPopup.jsx', () => ({ default: () => null }));
vi.mock('../popups/MultiTargetPopup.jsx', () => ({ default: () => null }));
vi.mock('../popups/MagicMissileTargetPopup.jsx', () => ({ default: () => null }));

// Faithful minimal stub of SecondaryTargetModal: mirrors the real modal's user
// contract — radio rows select, the confirm button dispatches the selection
// (label via `value` for option targets, `name` for creature targets), and
// `hideConfirm` with no targets suppresses the confirm button.
vi.mock('../modals/shared/SecondaryTargetModal.jsx', async () => {
  const { useState } = await import('react');
  return {
    default: function SecondaryTargetModalStub({ title, targets, onTargetSelected, onSkip, description, confirmLabel, hideConfirm }) {
      const [selected, setSelected] = useState(null);
      const keyOf = (t) => ('value' in t ? t.value : t.name);
      return (
        <div role="dialog" aria-label={title}>
          {description && <p dangerouslySetInnerHTML={{ __html: description }} />}
          {targets.map((t) => (
            <label key={keyOf(t)}>
              <input
                type="radio"
                name="secondary-target-option"
                checked={selected === keyOf(t)}
                onChange={() => setSelected(keyOf(t))}
              />
              {'value' in t ? t.label : t.name}
            </label>
          ))}
          {(!hideConfirm || targets.length > 0) && (
            <button type="button" disabled={!selected || targets.length === 0} onClick={() => onTargetSelected?.(selected)}>
              {confirmLabel || 'Attack'}
            </button>
          )}
          <button type="button" onClick={() => onSkip?.()}>Skip</button>
        </div>
      );
    },
  };
});

import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../services/encounters/combatData.js';

// ── Per-test fixtures / helpers ───────────────────────────────────────────

const CAMPAIGN = 'test-campaign';

// Every popup in CharSpells is guarded by its own `pending*` truthiness check,
// so only the restoration fields (plus the metamagic gate) need to exist here.
function createRestorationFlowStub() {
  return {
    gateMetamagic: vi.fn(),
    pendingGreaterRestoration: null,
    handleGreaterRestorationConfirm: vi.fn(),
    handleGreaterRestorationSkip: vi.fn(),
    handleGreaterRestorationNoEffects: vi.fn(),
    pendingLesserRestoration: null,
    handleLesserRestorationConfirm: vi.fn(),
    handleLesserRestorationSkip: vi.fn(),
  };
}

function castGreaterRestoration(creatureTargets = ['Orc'], range = '60 feet') {
  flow.pendingGreaterRestoration = { creatureTargets, range };
}

function castLesserRestoration(creatureTargets = ['Orc'], range = '30 feet') {
  flow.pendingLesserRestoration = { creatureTargets, range };
}

/** What the runtime store reports for the targeted creature during effect detection. */
function targetRuntimeState(state = {}) {
  vi.mocked(getRuntimeValue).mockImplementation((name, key) => state[key] ?? null);
}

/** Combat summary reporting the given condition keys against the target creature. */
function combatSummaryConditions(targetName, ...conditionKeys) {
  vi.mocked(getCombatSummary).mockResolvedValue({
    creatures: [{ name: targetName, conditions: conditionKeys.map((key) => ({ key })) }],
  });
}

function renderCharSpells() {
  return render(<CharSpells playerStats={mockPlayerStats} campaignName={CAMPAIGN} />);
}

/** Real modal contract: pick a radio row, then press the stage's confirm button. */
function choose(optionName, confirmLabel) {
  fireEvent.click(screen.getByRole('radio', { name: optionName }));
  fireEvent.click(screen.getByRole('button', { name: confirmLabel }));
}

function clickSkip() {
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
}

// Per-spell wiring of the three stages BOTH restoration spells share. Handlers
// are read lazily (closures over the per-test `flow` stub). `cast` seeds two
// in-range creatures so the target step can prove the list + disabled-until-pick.
const SHARED_STAGE_FLOWS = [
  {
    title: 'Greater Restoration',
    range: '60 feet',
    cast: () => castGreaterRestoration(['Orc', 'Goblin']),
    targetConfirm: 'Cast Greater Restoration',
    targetSkip: () => flow.handleGreaterRestorationSkip,
    confirm: () => flow.handleGreaterRestorationConfirm,
    selectionRadio: 'Charmed condition',
    selectionConfirm: 'Remove Effect',
    noEffectsText: /No removable effects found on Orc/i,
    dismiss: () => flow.handleGreaterRestorationNoEffects,
  },
  {
    title: 'Lesser Restoration',
    range: '30 feet',
    cast: () => castLesserRestoration(['Orc', 'Goblin']),
    targetConfirm: 'Cast Lesser Restoration',
    targetSkip: () => flow.handleLesserRestorationSkip,
    confirm: () => flow.handleLesserRestorationConfirm,
    selectionRadio: 'Blinded condition',
    selectionConfirm: 'Remove Condition',
    noEffectsText: /No removable conditions found on Orc/i,
    dismiss: () => flow.handleLesserRestorationSkip,
  },
];

describe('CharSpells - Restoration Spells', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    flow = createRestorationFlowStub();
    upcastFlow = {
      buildUpcastLevels: () => [],
    };
    targetRuntimeState();
    vi.mocked(getCombatSummary).mockResolvedValue({ creatures: [] });
  });

  for (const spell of SHARED_STAGE_FLOWS) {
    describe(`${spell.title} — shared stage wiring`, () => {
      it('lists creatures in range on the target step, keeps confirm disabled until one is picked, and Skip cancels the cast', () => {
        spell.cast();
        renderCharSpells();

        expect(screen.getByRole('dialog', { name: spell.title })).toHaveTextContent(new RegExp(`within ${spell.range}`, 'i'));
        expect(screen.getByRole('radio', { name: 'Orc' })).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: 'Goblin' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: spell.targetConfirm })).toBeDisabled();

        clickSkip();

        expect(spell.targetSkip()).toHaveBeenCalledTimes(1);
        expect(spell.confirm()).not.toHaveBeenCalled();
      });

      it('returns to the target step when skipped at the selection step, without casting', async () => {
        spell.cast();
        // Charmed feeds Greater's restoration set, Blinded feeds Lesser's — one
        // seed gives each spell a non-empty selection step to skip out of.
        targetRuntimeState({ activeConditions: ['Charmed', 'Blinded'] });
        renderCharSpells();

        choose('Orc', spell.targetConfirm);
        await screen.findByRole('radio', { name: spell.selectionRadio });
        clickSkip();

        expect(screen.getByRole('radio', { name: 'Orc' })).toBeInTheDocument();
        expect(screen.queryByRole('radio', { name: spell.selectionRadio })).not.toBeInTheDocument();
        expect(spell.confirm()).not.toHaveBeenCalled();
        expect(spell.targetSkip()).not.toHaveBeenCalled();
      });

      it('reports no removable effects and routes dismissal to the spell dismissal handler', async () => {
        spell.cast();
        renderCharSpells();

        choose('Orc', spell.targetConfirm);

        await screen.findByText(spell.noEffectsText);
        expect(screen.queryByRole('button', { name: spell.selectionConfirm })).not.toBeInTheDocument();

        clickSkip();

        expect(spell.dismiss()).toHaveBeenCalledTimes(1);
      });
    });
  }

  describe('Greater Restoration — effect detection and confirm payloads', () => {
    it('detects every removable effect once, merging runtime store and combat summary case-insensitively', async () => {
      castGreaterRestoration();
      targetRuntimeState({
        activeConditions: ['CHARMED', 'petrified', 'frightened'],
        exhaustionLevel: 2,
        activeBuffs: [{ type: 'cursed', name: 'Armor of Invulnerability' }, { cursed: true }],
        abilityReductions: { str: 1 },
        hpMaxReduction: 5,
      });
      combatSummaryConditions('Orc', 'charmed');
      renderCharSpells();

      choose('Orc', 'Cast Greater Restoration');

      // The effect stage names the target it detected effects for.
      await screen.findByText(/Choose one effect to remove from Orc/i);
      expect(screen.getByRole('radio', { name: 'Charmed condition' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Petrified condition' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Exhaustion level (current: 2)' })).toBeInTheDocument();
      expect(screen.getAllByRole('radio', { name: 'Curse (including attunement to cursed magic item)' })).toHaveLength(1);
      expect(screen.getByRole('radio', { name: 'Ability score reduction' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Hit Point maximum reduction' })).toBeInTheDocument();
      // Only Greater Restoration's removable set is offered — other conditions stay out.
      expect(screen.queryByRole('radio', { name: /Frightened/i })).not.toBeInTheDocument();
    });

    it('confirms the chosen effect with the right selection payload and returns to the target step', async () => {
      castGreaterRestoration();
      targetRuntimeState({ activeConditions: ['Charmed'], exhaustionLevel: 3 });
      renderCharSpells();

      choose('Orc', 'Cast Greater Restoration');
      await screen.findByRole('radio', { name: 'Charmed condition' });
      choose('Charmed condition', 'Remove Effect');

      expect(flow.handleGreaterRestorationConfirm).toHaveBeenCalledWith({
        targetName: 'Orc',
        selections: [{ type: 'condition', condition: 'charmed' }],
      });
      // Confirming closes the effect stage back to the target step.
      expect(screen.queryByRole('radio', { name: 'Charmed condition' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cast Greater Restoration' })).toBeInTheDocument();

      // Second pass proves the detail-free exhaustion shape.
      choose('Orc', 'Cast Greater Restoration');
      await screen.findByRole('radio', { name: 'Exhaustion level (current: 3)' });
      choose('Exhaustion level (current: 3)', 'Remove Effect');

      expect(flow.handleGreaterRestorationConfirm).toHaveBeenLastCalledWith({
        targetName: 'Orc',
        selections: [{ type: 'exhaustion' }],
      });
    });
  });

  describe('Lesser Restoration — condition detection and confirm', () => {
    it('offers only the four removable conditions, deduplicated, and confirms the chosen one', async () => {
      castLesserRestoration();
      targetRuntimeState({ activeConditions: ['Blinded', 'DEAFENED', 'Paralyzed', 'Charmed', 'Petrified'] });
      combatSummaryConditions('Orc', 'blinded', 'poisoned');
      renderCharSpells();

      choose('Orc', 'Cast Lesser Restoration');

      await screen.findByText(/Choose one condition to remove from Orc/i);
      expect(screen.getAllByRole('radio', { name: 'Blinded condition' })).toHaveLength(1);
      expect(screen.getAllByRole('radio', { name: 'Deafened condition' })).toHaveLength(1);
      expect(screen.getByRole('radio', { name: 'Paralyzed condition' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Poisoned condition' })).toBeInTheDocument();
      // Conditions beyond Lesser Restoration's scope stay out.
      expect(screen.queryByRole('radio', { name: 'Charmed condition' })).not.toBeInTheDocument();
      expect(screen.queryByRole('radio', { name: 'Petrified condition' })).not.toBeInTheDocument();

      choose('Blinded condition', 'Remove Condition');

      expect(flow.handleLesserRestorationConfirm).toHaveBeenCalledWith({ targetName: 'Orc', condition: 'blinded' });
    });

    it('still offers runtime conditions when the combat summary lookup fails', async () => {
      castLesserRestoration();
      targetRuntimeState({ activeConditions: ['Poisoned'] });
      vi.mocked(getCombatSummary).mockRejectedValue(new Error('combat summary unavailable'));
      renderCharSpells();

      choose('Orc', 'Cast Lesser Restoration');
      await screen.findByRole('radio', { name: 'Poisoned condition' });
      choose('Poisoned condition', 'Remove Condition');

      expect(flow.handleLesserRestorationConfirm).toHaveBeenCalledWith({ targetName: 'Orc', condition: 'poisoned' });
    });
  });
});