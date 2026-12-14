// @maintained-by-ai 2026-12-10
// Overchannel channel of SpellDetailPopup: checkbox eligibility, the live
// necrotic-damage notice driven by the REAL damage table in overchannelHandler
// (un-mocked on purpose — it is pure given the mocked runtime store), and the
// overchannel flag carried through the cast payload.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SpellDetailPopup from './SpellDetailPopup.jsx';
import { getRuntimeValue, useRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getActiveBuffs } from '../../../services/combat/buffs/buffService.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(),
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../../services/combat/buffs/buffService.js', () => ({
  getActiveBuffs: vi.fn(() => []),
}));

vi.mock('../../../services/ui/sanitize.js', () => ({
  sanitizeHtml: (html) => html,
}));

vi.mock('../../../services/rules/spells/spellPreparationService.js', () => ({
  isFreeCastAuthorized: vi.fn(() => false),
  isWizardRitualAdeptSpell: vi.fn(() => false),
  spentPerSpellFreeCastFeature: vi.fn(() => null),
  perSpellFreeCastLatchKey: vi.fn(() => null),
}));

vi.mock('../../../services/rules/spells/metamagicRules.js', () => ({
  isPsionicSpell: vi.fn(() => false),
  hasPsionicSorcery: vi.fn(() => false),
}));

vi.mock('../../../services/rules/spells/materialComponents.js', () => ({
  getConsumedMaterial: vi.fn(() => null),
  hasMaterial: vi.fn(() => true),
}));

const OVERCHANNEL = { type: 'overchannel' };

const wizardStats = (passives = [OVERCHANNEL]) => ({
  name: 'Elara',
  level: 5,
  class: { name: 'Wizard', major: { name: 'Wizard' } },
  abilities: [{ name: 'Intelligence', bonus: 3 }],
  proficiency: 3,
  spellAbilities: {
    spell_slots_level_1: 4,
    spell_slots_level_2: 3,
    spell_slots_level_3: 2,
    spells: [],
  },
  automation: { passives, actions: [] },
});

const damageSpell = (level, formula = '1d6') => ({
  name: 'Magic Missile',
  level,
  description: 'You create three twisting darts of magical force.',
  casting_time: '1 action',
  range: '120 feet',
  duration: 'Instantaneous',
  school: 'Evocation',
  damage: { damage_at_slot_level: { [String(level)]: formula } },
});

// Stored Overchannel_useCount from the runtime store (next use is count + 1).
function mockOverchannelUseCount(count) {
  vi.mocked(useRuntimeValue).mockImplementation((_name, key) =>
    key === 'Overchannel_useCount' ? count : null,
  );
}

function renderPopup({ spell = damageSpell(1), playerStats = wizardStats(), onCast = vi.fn() } = {}) {
  render(
    <SpellDetailPopup
      spell={spell}
      playerStats={playerStats}
      campaignName="test-campaign"
      onClose={vi.fn()}
      onCast={onCast}
    />,
  );
  return onCast;
}

const overchannelCheckbox = () => screen.getByRole('checkbox', { name: /overchannel/i });

const overchannelSection = () => overchannelCheckbox().closest('.spell-detail-upcast');

// run2#2373 detector: non-empty DIRECT text nodes of the Overchannel section.
// Rendered faces are elements; a leaked primitive (the stray "0" the old
// &&-gate short-circuited to) lands here as a bare text node.
const strayTextNodes = (section) => Array.from(section.childNodes)
  .filter((node) => node.nodeType === Node.TEXT_NODE)
  .map((node) => node.textContent.trim())
  .filter((text) => text !== '');

describe('SpellDetailPopup - Overchannel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRuntimeValue).mockReturnValue(null);
    vi.mocked(useRuntimeValue).mockReturnValue(null);
    vi.mocked(getActiveBuffs).mockReturnValue([]);
  });

  describe('checkbox eligibility', () => {
    it.each([1, 5])('offers an unchecked Overchannel checkbox for a level %i damage spell with the passive', (level) => {
      mockOverchannelUseCount(0);
      renderPopup({ spell: damageSpell(level) });

      const checkbox = overchannelCheckbox();
      expect(checkbox).toBeInTheDocument();
      expect(checkbox).not.toBeChecked();
    });

    it.each([
      { label: 'no overchannel passive', spell: damageSpell(1), passives: [] },
      { label: 'cantrip', spell: damageSpell(0, '1d4'), passives: [OVERCHANNEL] },
      { label: 'spell above level 5', spell: damageSpell(6, '8d6'), passives: [OVERCHANNEL] },
      { label: 'spell without damage', spell: { ...damageSpell(1), damage: undefined }, passives: [OVERCHANNEL] },
    ])('hides the checkbox for a $label', ({ spell, passives }) => {
      mockOverchannelUseCount(0);
      renderPopup({ spell, playerStats: wizardStats(passives) });

      expect(screen.queryByRole('checkbox', { name: /overchannel/i })).not.toBeInTheDocument();
    });
  });

  describe('necrotic damage notices', () => {
    it('shows the first-use notice only while ticked, with no warning on the first use', () => {
      mockOverchannelUseCount(0);
      renderPopup();

      // Silent until the checkbox is ticked.
      expect(overchannelCheckbox()).toBeInTheDocument();
      expect(screen.queryByText(/Warning: Using Overchannel/)).not.toBeInTheDocument();
      expect(screen.queryByText('First use: no necrotic damage')).not.toBeInTheDocument();

      // Tick: reassurance appears; untick: it disappears again.
      fireEvent.click(overchannelCheckbox());
      expect(screen.getByText('First use: no necrotic damage')).toBeInTheDocument();
      expect(screen.queryByText(/Warning: Using Overchannel/)).not.toBeInTheDocument();

      fireEvent.click(overchannelCheckbox());
      expect(overchannelCheckbox()).not.toBeChecked();
      expect(screen.queryByText('First use: no necrotic damage')).not.toBeInTheDocument();
    });

    // Two cases cover both wiring dimensions the popup adds on top of the
    // handler's unit-pinned table: level multiplication (2 dice × level 3)
    // and prior-use increment (use #3 → 3 dice × level 1).
    it.each([
      { level: 3, priorUses: 1, expectedUse: 'use #2', expectedDamage: '6d12' },
      { level: 1, priorUses: 2, expectedUse: 'use #3', expectedDamage: '3d12' },
    ])('warns of $expectedDamage Necrotic self-damage at $expectedUse after $priorUses prior use(s) on a level $level slot', ({ level, priorUses, expectedUse, expectedDamage }) => {
      mockOverchannelUseCount(priorUses);
      renderPopup({ spell: damageSpell(level) });

      fireEvent.click(overchannelCheckbox());

      const warning = screen.getByText(/Warning: Using Overchannel/);
      expect(warning).toHaveTextContent(expectedUse);
      expect(warning).toHaveTextContent(expectedDamage);
      expect(warning).toHaveTextContent('Necrotic');
      expect(screen.queryByText('First use: no necrotic damage')).not.toBeInTheDocument();
    });
  });

  // run2#2373 regression: the producer's first-use face is the NUMBER 0
  // (getOverchannelNecroticDamage returns 0 for use #1), and the old warning
  // gate `{overchannelDamage && overchannelDamage.expression && (...)}`
  // short-circuited to that 0 — React rendered a literal "0" text node beside
  // the Overchannel checkbox on first use. The gate must render NOTHING on the
  // 0/null faces; the zero-branch info owns the checked-first-use face.
  describe('stray-zero warning gate (run2#2373)', () => {
    it('renders no stray "0" on the first use — checkbox unticked (null face) or ticked (0 face)', () => {
      mockOverchannelUseCount(0);
      renderPopup();

      // Unticked face: overchannelDamage is null.
      expect(strayTextNodes(overchannelSection())).toEqual([]);

      fireEvent.click(overchannelCheckbox());
      // Ticked first-use face: overchannelDamage is the number 0 — the defect face.
      expect(strayTextNodes(overchannelSection())).toEqual([]);
    });

    it('still renders the full warning text on the object face (use #2, no stray text)', () => {
      mockOverchannelUseCount(1);
      renderPopup({ spell: damageSpell(2) });

      fireEvent.click(overchannelCheckbox());

      expect(screen.getByText(/Warning: Using Overchannel/)).toHaveTextContent(
        'Warning: Using Overchannel this time (use #2) will deal 4d12 Necrotic damage to you (ignores resistance/immunity). First use deals no damage.',
      );
      expect(strayTextNodes(overchannelSection())).toEqual([]);
    });

    it('keeps the zero-branch info face unchanged: hidden unticked, exact copy ticked', () => {
      mockOverchannelUseCount(0);
      renderPopup();

      expect(screen.queryByText('First use: no necrotic damage')).not.toBeInTheDocument();

      fireEvent.click(overchannelCheckbox());
      const info = screen.getByText('First use: no necrotic damage');
      expect(info.closest('.spell-detail-overchannel-info')).toBeInTheDocument();
      expect(info).toHaveTextContent('First use: no necrotic damage');
    });
  });

  describe('cast payload', () => {
    // Both directions of the mapping; the untick-to-false toggle mechanics
    // are already pinned by the notice test (checkbox unchecked after 2 clicks).
    it.each([
      { label: 'unticked', clicks: 0, expectedOverchannel: false },
      { label: 'ticked', clicks: 1, expectedOverchannel: true },
    ])('passes overchannel:$expectedOverchannel in the spell and metaCtx when $label', ({ clicks, expectedOverchannel }) => {
      mockOverchannelUseCount(0);
      const onCast = renderPopup();

      for (let i = 0; i < clicks; i += 1) {
        fireEvent.click(overchannelCheckbox());
      }
      fireEvent.click(screen.getByRole('button', { name: /Cast Spell/ }));

      expect(onCast).toHaveBeenCalledTimes(1);
      const [passedSpell, metaCtx] = onCast.mock.calls[0];
      expect(metaCtx.overchannel).toBe(expectedOverchannel);
      expect(passedSpell.overchannel).toBe(expectedOverchannel);
    });
  });
});
