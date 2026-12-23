// @maintained-by-ai 2026-12-13
// CharBonusActions rendering lane: bonus-action section visibility, attack /
// feature / spell row display (level, range, to-hit, save DC, exhaustion,
// badges, Mastery column), the absent-numeric ?? 0 collapse (NaN class), and
// the qualified roll-chip accessible names.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharBonusActions from './CharBonusActions.jsx';

// Full shape of the mocked useSpellMetamagicFlow return — every key the
// component destructures from the hook (22 keys; the old 10-key inline mock
// arrived 15 undefined silently and pinned three keys the flow no longer even
// returns — run2#1826 class).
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
  default: vi.fn((props) => <div data-testid="metamagic-popup">{props.spell?.name || 'MetamagicPopup'}</div>),
}));

vi.mock('./char-spells/SpellDetailPopup.jsx', () => ({
  default: vi.fn(() => <div data-testid="spell-detail-popup">SpellDetailPopup</div>),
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

// importOriginal: the REAL isHealOnlySpell (fixpass#300 #22 — the heal-vs-
// damage row rule the component now imports); the stubs below keep their
// exact per-test behavior.
vi.mock('../../services/rules/core/spellDamageUtils.js', async (importOriginal) => ({
  ...(await importOriginal()),
  resolveSpellDamageAtLevel: vi.fn(() => null),
  isAutoHitSpell: vi.fn(() => false),
  resolveHealExpression: vi.fn(() => ''),
}));

vi.mock('../../services/ui/spellSectionUtils.js', () => ({
  getBonusActionSpellNames: vi.fn(() => new Set()),
  applyPotentSpellcasting: vi.fn((damage) => damage),
}));

vi.mock('../../services/character/featureCategories.js', () => ({
  getCategories: vi.fn(() => ({ featuresToIgnore: [] })),
}));

vi.mock('../../hooks/combat/useSimpleDamageRoll.js', () => ({
  useSimpleDamageRoll: vi.fn(() => vi.fn()),
}));

vi.mock('../../hooks/combat/useSpellPositionResolver.js', () => ({
  useSpellPositionResolver: vi.fn(() => ({ resolvePositions: vi.fn(), cachedPosRef: {} })),
}));

vi.mock('../../hooks/combat/useSpellCastExecutor.js', () => ({
  useSpellCastExecutor: vi.fn(() => ({ castAction: vi.fn() })),
}));

vi.mock('../../services/ui/formatUtils.js', () => ({
  // Mirrors the real contract for the values this lane renders: plain numbers
  // get " ft.", string ranges ('Touch') pass through unchanged.
  formatRange: vi.fn((range) => {
    if (!range && range !== 0) return '';
    return /^\d+$/.test(String(range)) ? `${range} ft.` : String(range);
  }),
  signFormatter: { format: (n) => (n >= 0 ? `+${n}` : `${n}`) },
  // Real lookup contract (formatUtils.js): find the spell entry by attack
  // name and return its level, else null — fixtures drive the result.
  getAttackSpellLevel: vi.fn((spellAbilities, attackName) => {
    const spell = spellAbilities?.spells?.find(s => s.name === attackName);
    return spell ? spell.level : null;
  }),
}));

import { getInnateSorceryBonus } from '../../services/combat/buffs/buffService.js';
import { hasAutomation } from '../../services/combat/automation/automationService.js';
import { getBonusActionSpellNames } from '../../services/ui/spellSectionUtils.js';
import { getCategories } from '../../services/character/featureCategories.js';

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

describe('CharBonusActions - Rendering', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('section visibility', () => {
    it('returns null when there are no bonus actions, bonus action attacks, or bonus action spells', () => {
      const stats = createStats({
        bonusActions: [],
        attacks: [{ name: 'Longsword', range: 5, hitBonus: 5, damage: '1d8+3', damageType: 'Slashing', type: 'Action' }],
        spellAbilities: { spells: [] },
      });

      const { container } = render(<CharBonusActions playerStats={stats} />);
      expect(container.firstChild).toBeNull();
    });

    it.each([
      {
        label: 'bonusActions array has entries',
        stats: createStats({ bonusActions: [{ name: 'Cunning Action', description: 'Dash, Hide, or Disengage.' }] }),
      },
      {
        label: 'bonus action attacks exist',
        stats: createStats({ attacks: [{ name: 'Main Gauche', range: 5, hitBonus: 5, damage: '1d4+3', damageType: 'Piercing', type: 'Bonus Action' }] }),
      },
      {
        label: 'bonus action spells exist',
        spell: { name: 'Shocking Grasp', level: 0, range: 'Touch', casting_time: '1 bonus action', prepared: 'Prepared' },
        stats: createStats({ spellAbilities: { spells: [{ name: 'Shocking Grasp', level: 0, range: 'Touch', casting_time: '1 bonus action', prepared: 'Prepared' }] } }),
      },
    ])('renders section when $label', ({ stats, spell }) => {
      if (spell) {
        vi.mocked(getBonusActionSpellNames).mockImplementation(() => new Set([spell.name]));
      }
      render(<CharBonusActions playerStats={stats} />);
      expect(screen.getByText('Bonus Actions')).toBeInTheDocument();
      if (spell) {
        // The spell lane must actually render the row, not just the header.
        expect(screen.getByText(spell.name)).toBeInTheDocument();
      }
    });
  });

  describe('bonus action attacks rendering', () => {
    const bonusActionAttack = {
      name: 'Main Gauche',
      range: 5,
      hitBonus: 5,
      damage: '1d4+3',
      damageType: 'Piercing',
      type: 'Bonus Action',
    };

    it('displays name, range, hit bonus, damage, and damage type', () => {
      render(<CharBonusActions playerStats={createStats({ attacks: [bonusActionAttack] })} exhaustionPenalty={0} />);
      expect(screen.getByText('Main Gauche')).toBeInTheDocument();
      expect(screen.getByText('5 ft.')).toBeInTheDocument();
      expect(screen.getByText('+5')).toBeInTheDocument();
      expect(screen.getByText('1d4+3')).toBeInTheDocument();
      expect(screen.getByText('Piercing')).toBeInTheDocument();
    });

    it('reduces the displayed hit bonus by exhaustionPenalty', () => {
      render(<CharBonusActions playerStats={createStats({ attacks: [bonusActionAttack] })} exhaustionPenalty={3} />);
      expect(screen.getByText('+2')).toBeInTheDocument();
      expect(screen.queryByText('+5')).not.toBeInTheDocument();
    });

    it.each([
      {
        label: 'with sorcery bonus 1',
        arm: () => vi.mocked(getInnateSorceryBonus).mockReturnValue({ saveDcBonus: 1 }),
        expected: 'DC 15 CON',
      },
      {
        label: 'with saveDcBonus absent (?? 0 collapse)',
        arm: () => vi.mocked(getInnateSorceryBonus).mockReturnValue({}),
        expected: 'DC 14 CON',
      },
    ])('save DC attacks show $expected $label without a to-hit bonus or attack-roll chip', ({ arm, expected }) => {
      arm();
      const saveDcAttack = { name: 'Cone of Cold', range: 60, saveDc: 14, saveType: 'CON', damage: '8d8', damageType: 'Cold', type: 'Bonus Action' };
      render(<CharBonusActions playerStats={createStats({ attacks: [saveDcAttack] })} exhaustionPenalty={0} />);
      expect(screen.getByText(expected)).toBeInTheDocument();
      // A save DC row never shows a to-hit bonus or an attack-roll chip.
      expect(screen.queryByText('+5')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Cone of Cold bonus action attack roll')).toBeNull();
      expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    });

    it.each([
      { label: 'Cantrip for a level-0 spell attack', attackName: 'Minor Illusion Attack', spellLevel: 0, expected: 'Cantrip' },
      { label: 'the level number for a leveled spell attack', attackName: 'Ice Knife', spellLevel: 2, expected: '2' },
      { label: 'empty for a weapon attack with no spell level', attackName: 'Main Gauche', spellLevel: null, expected: null },
    ])('attack level column: $label', ({ attackName, spellLevel, expected }) => {
      // The faithful getAttackSpellLevel mock looks the entry up in
      // spellAbilities.spells by attack name, so the fixture drives the level.
      const stats = createStats({
        attacks: [{ name: attackName, range: 60, hitBonus: 5, damage: '1d8', damageType: 'Psychic', type: 'Bonus Action' }],
        spellAbilities: { toHit: 5, spells: [{ name: attackName, level: spellLevel }] },
      });
      render(<CharBonusActions playerStats={stats} getWeaponMastery={() => null} exhaustionPenalty={0} />);
      if (expected) {
        expect(screen.getByText(expected)).toBeInTheDocument();
      } else {
        // The row renders; the level cell stays empty (no Cantrip, no number).
        expect(screen.getByText(attackName)).toBeInTheDocument();
        expect(screen.queryByText('Cantrip')).not.toBeInTheDocument();
      }
    });
  });

  describe('bonus feature rows rendering', () => {
    it('renders bonus feature rows with name and description', () => {
      const bonusAction = {
        name: 'Cunning Action',
        description: 'You can take a bonus action.',
        details: 'Dash, Hide, or Disengage.',
      };
      render(<CharBonusActions playerStats={createStats({ bonusActions: [bonusAction] })} />);
      expect(screen.getByText('Cunning Action:')).toBeInTheDocument();
      expect(screen.getByText(/You can take a bonus action/)).toBeInTheDocument();
    });

    it('filters out bonus actions listed in featuresToIgnore', () => {
      vi.mocked(getCategories).mockReturnValue({ featuresToIgnore: ['Spellcasting'] });
      const bonusActions = [
        { name: 'Spellcasting', description: 'Cast spells.' },
        { name: 'Cunning Action', description: 'Dash, Hide, or Disengage.', details: 'Quick movement.' },
      ];
      render(<CharBonusActions playerStats={createStats({ bonusActions })} />);
      expect(screen.queryByText(/Spellcasting:/)).not.toBeInTheDocument();
      expect(screen.getByText(/Cunning Action:/)).toBeInTheDocument();
    });

    it('shows the healing-pool and damage automation badges on bonus action rows', () => {
      vi.mocked(hasAutomation).mockReturnValue(true);
      const bonusActions = [
        { name: 'Life Cleric', description: 'Feature with a healing pool.', automation: { type: 'healing_pool', pool: 15 } },
        { name: 'Strike Feature', description: 'Feature with bonus-action damage.', automation: { type: 'bonus_action_attack', damage: '1d8+3', damageType: 'Slashing' } },
      ];
      render(<CharBonusActions playerStats={createStats({ bonusActions })} />);
      expect(screen.getByText(/Pool: 15 HP/)).toBeInTheDocument();
      expect(screen.getByText(/1d8\+3 Slashing/)).toBeInTheDocument();
    });
  });

  // fixpass#1243 (S217 — display-honesty family completion, #1238 follow-on 2):
  // the bonus-channel DC badge. Mirrors the landed CharActions surface — the
  // badge resolves through the SAME buildSaveDc the save lanes roll
  // (saveAttackHandler.js:551; CharActions.jsx:189's alignment), the same
  // save_attack/warping_implosion type gate, the same badge text. Strongest
  // form (#1216/#1238 precedent): the authored face, the caster's SPELL DC,
  // and the 0-modifier fallback are decisively decoupled — three different
  // wrong implementations render three different wrong numbers (18 / 11 vs 15).
  describe('bonus action automation DC badges', () => {
    it.each([
      {
        label: 'shows the numeric save DC badge alongside the damage badge',
        automation: { type: 'save_attack', saveDc: 15, saveType: 'CHA', damage: '2d6', damageType: 'Fire' },
        expectedBadges: [/DC 15 CHA/, /2d6 Fire/],
      },
      {
        label: "resolves the 'ability' save DC to the rolled DC (8 + authored saveAbility + proficiency)",
        automation: { type: 'save_attack', saveDc: 'ability', saveAbility: 'CON', saveType: 'CON' },
        statsOverrides: {
          abilities: [{ name: 'Constitution', bonus: 4 }],
          proficiency: 3,
          spellAbilities: { spells: [], saveDc: 18 },
        },
        expectedBadges: [/DC 15 CON/],
      },
      {
        label: 'renders no DC badge for a save_attack row without a save DC',
        automation: { type: 'save_attack', saveType: 'CON' },
        expectedBadges: [],
      },
    ])('$label', ({ automation, expectedBadges, statsOverrides }) => {
      vi.mocked(hasAutomation).mockReturnValue(true);
      const stats = createStats({
        bonusActions: [{ name: 'Bonus Save Feature', description: 'Do the thing.', automation }],
        ...statsOverrides,
      });

      render(<CharBonusActions playerStats={stats} />);

      expect(screen.getByText(/Bonus Save Feature:/)).toBeInTheDocument();
      for (const badge of expectedBadges) {
        expect(screen.getByText(badge)).toBeInTheDocument();
      }
      if (expectedBadges.length === 0) {
        expect(screen.queryByText(/DC \d/)).not.toBeInTheDocument();
      }
    });
  });

  describe('2024 rules Mastery column', () => {
    const bonusActionAttack = { name: 'Main Gauche', range: 5, hitBonus: 5, damage: '1d4+3', damageType: 'Piercing', type: 'Bonus Action' };

    it.each([
      { label: 'with', passives: [{ type: 'weapon_kind_mastery', name: 'Weapon Kind Mastery' }], shown: true },
      { label: 'without', passives: [], shown: false },
    ])('shows the Mastery column header only $label a weapon_kind_mastery passive', ({ passives, shown }) => {
      render(<CharBonusActions
        playerStats={createStats({ rules: '2024', attacks: [bonusActionAttack], automation: { passives } })}
        getWeaponMastery={() => null}
      />);
      if (shown) {
        expect(screen.getByText('Mastery')).toBeInTheDocument();
      } else {
        expect(screen.queryByText('Mastery')).not.toBeInTheDocument();
      }
    });
  });

  describe('bonus action spells - level display', () => {
    it('spell rows show Cantrip for level 0 and the level number for leveled spells', () => {
      const cantrip = { name: 'Shocking Grasp', level: 0, range: 'Touch', casting_time: '1 bonus action', prepared: 'Prepared' };
      const leveled = { name: 'Hideous Laughter', level: 1, range: '60 ft.', casting_time: '1 bonus action', prepared: 'Prepared' };
      vi.mocked(getBonusActionSpellNames).mockImplementation(() => new Set([cantrip.name, leveled.name]));
      render(<CharBonusActions playerStats={createStats({ spellAbilities: { spells: [cantrip, leveled] } })} />);
      expect(screen.getByText('Cantrip')).toBeInTheDocument();
      expect(screen.getByText('Shocking Grasp')).toBeInTheDocument();
      expect(screen.getByText('1')).toBeInTheDocument();
      expect(screen.getByText('Hideous Laughter')).toBeInTheDocument();
    });
  });

  describe('omitted numeric props collapse to zero (Run2 #27 NaN class)', () => {
    const bonusActionAttack = { name: 'Main Gauche', range: 5, hitBonus: 5, damage: '1d4+3', damageType: 'Piercing', type: 'Bonus Action' };

    it('weapon hit cell renders +5 (not NaN) when exhaustionPenalty prop is omitted', () => {
      // ?? 0 at the signFormatter call site — absent exhaustion is the lawful
      // no-exhaustion penalty (RAW exhaustion level 0); zero already rendered
      // (see 'exhaustionPenalty={0}' pin above), so absent collapses to the
      // identical zero render.
      render(<CharBonusActions playerStats={createStats({ attacks: [bonusActionAttack] })} />);
      expect(screen.getByText('+5')).toBeInTheDocument();
      expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    });

    it('spell hit cell renders +7 with no NaN when exhaustionPenalty is omitted and carries the qualified aria-label', () => {
      // One cell, two pins: the ?? 0 to-hit collapse (Run2 #27) and the
      // run-C accessible name for the spell-hit lane.
      const spell = { name: 'Shocking Grasp', level: 0, range: 'Touch', casting_time: '1 bonus action', attack_type: 'Melee Spell Attack', prepared: 'Prepared' };
      vi.mocked(getBonusActionSpellNames).mockImplementation(() => new Set([spell.name]));
      render(<CharBonusActions playerStats={createStats({ spellAbilities: { toHit: 7, spells: [spell] } })} />);
      const hitChip = screen.getByLabelText('Shocking Grasp bonus action attack roll');
      expect(hitChip).toHaveClass('clickable');
      expect(hitChip).toHaveTextContent('+7');
      expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    });

    it('bonus spell DC cell renders without NaN when spellAbilities.saveDc and saveDcBonus are absent', () => {
      // Absent spellAbilities.saveDc collapses to 0 via the same ?? 0 guard
      // (the save-DC attack row's absent-saveDcBonus arm is pinned in the
      // save DC it.each above).
      vi.mocked(getInnateSorceryBonus).mockReturnValue({});
      const spell = { name: 'Hex', level: 1, range: '90 ft.', casting_time: '1 bonus action', dc: { dc_type: 'CON' } };
      vi.mocked(getBonusActionSpellNames).mockImplementation(() => new Set([spell.name]));
      render(<CharBonusActions playerStats={createStats({ spellAbilities: { spells: [spell] } })} />);
      expect(screen.getByText('DC 0 CON')).toBeInTheDocument();
      expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    });
  });

  // Improvement backlog 2026-11-30 run C: the bonus grid mounts in the SAME view
  // as the Abilities block and the Actions attacks grid, so its bare `+N` chips
  // carried the same mis-press ambiguity. Bonus chips take the "<name> bonus
  // action attack/damage roll" wording — the lane qualifier keeps the accessible
  // name unique even when the same weapon appears in both grids. (The spell-hit
  // lane's label is pinned in the NaN-collapse describe above; the save-DC
  // lane's negative — no attack-roll chip — in the save-DC it.each.)
  describe('roll-chip accessible names', () => {
    const bonusActionAttack = { name: 'Main Gauche', range: 5, hitBonus: 5, damage: '1d4+3', damageType: 'Piercing', type: 'Bonus Action' };

    it('bonus weapon row hit and damage chips carry the qualified labels with unchanged text', () => {
      render(<CharBonusActions playerStats={createStats({ attacks: [bonusActionAttack] })} exhaustionPenalty={0} />);

      const hitChip = screen.getByLabelText('Main Gauche bonus action attack roll');
      expect(hitChip).toHaveClass('clickable');
      expect(hitChip).toHaveTextContent('+5');
      expect(screen.getByLabelText('Main Gauche bonus action damage roll')).toHaveTextContent('1d4+3');
    });
  });
});
