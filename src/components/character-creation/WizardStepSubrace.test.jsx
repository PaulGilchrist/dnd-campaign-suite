// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import WizardStepSubrace from './WizardStepSubrace.jsx';
import races5e from '../../../public/data/races.json';
import races2024 from '../../../public/data/2024/races.json';
import { LEGACY_SPELLCASTING_ABILITIES } from '../../services/automation/handlers/class-other/fiendishLegacyHandler.js';

// Disk anchors — verbatim public/data/races.json and public/data/2024/races.json
// (disk facts re-verified 2026-12-24; trait-key census per F-993-D).
// The prod feed is useWizardData.js: 5e → races.json, 2024 → 2024/races.json,
// passed straight through as racesData.
// Disk facts: 5e Half-Elf/Half-Orc/Human/Tiefling and 2024 Aasimar/Halfling/
// Human/Orc carry NO subraces field → the no-subraces empty state is genuinely
// reachable. F-993-D trait-key census: 5e subrace trait text lives under
// `racial_traits` (13 rows; Dragonborn rows carry NO trait key at all), 2024
// subrace trait text lives under `traits` (the 6 Goliath giant-ancestry rows
// only) — the keys are DISJOINT per row, so the reader dispatches on the
// ruleset prop (steps-config.js step 4 threads it) with ONE canonical read per
// edition, never a dual-read. 5e subraces never carry a `traits` array; 2024
// subraces never carry `racial_traits`.
// Disk facts: the HTML-sanitize branch IS reachable via the prod feed — 5e
// Rock Gnome's Tinker trait description carries <br/><ul><li> markup (every
// other disk row is '<'-free) and is pinned by its own test below; and every
// disk subrace has a non-empty description except 2024 Hill Dwarf/Mountain
// Dwarf, so the missing-description branch pins on Hill Dwarf.
const DRAGONBORN_5E = races5e.find(r => r.name === 'Dragonborn');
const ELF_5E = races5e.find(r => r.name === 'Elf');
const RED_5E = DRAGONBORN_5E.subraces.find(s => s.name === 'Red Dragonborn');
const HIGH_ELF_5E = ELF_5E.subraces.find(s => s.name === 'High Elf');
const CLOUD_2024 = races2024.find(r => r.name === 'Goliath').subraces.find(s => s.name === 'Cloud Giant');
// Disk census races.json: only Earth Genasi (:495-499, ["Bludgeoning",
// "Piercing","Slashing"]) and Water Genasi (:567-570) carry ARRAY
// damage_resistance; Fire/Air Genasi and all Dragonborn/2024 rows are STRINGS.
// Both shapes must render as the house human-list join(', ') (as in
// ClassDetailCard.jsx:20, SpellDetails.jsx:10), never the join-less
// 'Bludgeoning,Piercing,Slashing' disk-array stringification. The array branch
// pins on Earth Genasi with the raw joined literal (Water Genasi exercises the
// identical branch — shed); the string branch pins on Red Dragonborn.

// Fresh props (incl. fresh vi.fn) per test — no shared mock state (#362).
// ruleset defaults to '5e' (the prod wizard's step-4 feed; steps-config.js
// threads the wizard's live ruleset here — F-993-D reads dispatch on it).
function makeProps({ formData, errors = {}, racesData = races5e, ruleset = '5e' } = {}) {
  return {
    stepNumber: 4,
    formData,
    errors,
    racesData,
    ruleset,
    onInputChange: vi.fn(),
  };
}

const renderStep = (props = {}) => {
  const p = makeProps(props);
  render(<WizardStepSubrace {...p} />);
  return p;
};

const optionTexts = () => screen.getAllByRole('option').map(o => o.textContent);
const traitItems = () => Array.from(document.querySelectorAll('.trait-item'));
const selectDragonRed = { race: { name: 'Dragonborn', subrace: { name: 'Red Dragonborn' } } };
const unselected = name => ({ race: { name, subrace: { name: '' } } });

describe('WizardStepSubrace', () => {
  it('render contract: lists Dragonborn subraces from disk in order, unselected and unerrored, no detail card', () => {
    renderStep({ formData: unselected('Dragonborn') });
    expect(screen.getByText('Step 4: Subrace')).toBeInTheDocument();
    expect(screen.getByText('Subrace *')).toBeInTheDocument();
    const select = screen.getByRole('combobox');
    expect(select).toHaveValue('');
    expect(select).not.toHaveClass('error');
    expect(optionTexts()).toEqual(['Select a subrace', ...DRAGONBORN_5E.subraces.map(s => s.name)]);
    expect(screen.queryByText(/Details/)).not.toBeInTheDocument();
  });

  it.each([
    ['race has no subraces on disk', { formData: unselected('Human') }],
    ['racesData not yet loaded', { formData: unselected('Dragonborn'), racesData: [] }],
  ])('shows the no-subrace notice with no combobox when %s', (_label, props) => {
    renderStep(props);
    const raceName = props.formData.race.name;
    expect(screen.getByText(new RegExp(`Your selected race \\(${raceName}\\) has no subraces\\. You can proceed to the next step\\.`))).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText(/Details/)).not.toBeInTheDocument();
  });

  it('selecting and clearing a subrace each report ("race", { ...race, subrace }) once', () => {
    const { onInputChange, formData } = renderStep({ formData: unselected('Dragonborn') });
    const select = screen.getByRole('combobox');

    fireEvent.change(select, { target: { value: 'Blue Dragonborn' } });
    expect(onInputChange).toHaveBeenCalledTimes(1);
    expect(onInputChange).toHaveBeenCalledWith('race', { ...formData.race, subrace: { name: 'Blue Dragonborn' } });

    fireEvent.change(select, { target: { value: '' } });
    expect(onInputChange).toHaveBeenCalledTimes(2);
    expect(onInputChange).toHaveBeenLastCalledWith('race', { ...formData.race, subrace: { name: '' } });
  });

  it('expands and collapses the selected Red Dragonborn card verbatim from disk; button and header row both toggle', () => {
    renderStep({ formData: selectDragonRed });
    expect(screen.getByRole('combobox')).toHaveValue('Red Dragonborn');
    const header = screen.getByRole('heading', { name: 'Red Dragonborn Details' });
    const toggle = screen.getByRole('button', { name: 'Show Details' });
    expect(screen.queryByText('Description')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide Details' })).toBeInTheDocument();
    expect(screen.getByText('Description')).toBeInTheDocument();
    expect(screen.getByText(RED_5E.description)).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Show Details' })).toBeInTheDocument();
    expect(screen.queryByText('Description')).not.toBeInTheDocument();

    fireEvent.click(header); // header row itself also toggles
    expect(screen.getByText('Description')).toBeInTheDocument();
  });

  it.each([
    // String-shaped damage_resistance branch (Fire Genasi's identical row shed).
    // 5e Dragonborn rows carry NO trait key at all — Damage Resistance only.
    ['5e Red Dragonborn', races5e, '5e', 'Dragonborn', 'Red Dragonborn', true, ['Damage Resistance'], 'You have resistance to Fire damage.'],
    // Array-shaped branch, byte-exact raw literal: fails on the join-less
    // 'Bludgeoning,Piercing,Slashing' disk-array stringification (pre-fix bug).
    // F-993-D: the 5e racial_traits now render alongside the resistance row —
    // Earth Walk + Merge With Stone (the pre-fix card shed both).
    ['5e Earth Genasi (array disk shape + racial_traits)', races5e, '5e', 'Genasi', 'Earth Genasi', true, ['Damage Resistance', 'Earth Walk', 'Merge With Stone'], 'You have resistance to Bludgeoning, Piercing, Slashing damage.'],
    // F-993-D 2024 face — BYTE-IDENTICAL (the `traits` key was the reader's
    // only key before; the edition dispatch reads it unchanged for 2024).
    ['2024 Cloud Giant', races2024, '2024', 'Goliath', 'Cloud Giant', true, ['Cloud\'s Jaunt'], CLOUD_2024.traits[0].description],
    // F-993-D PRIMARY pin: the 5e subrace trait text renders — High Elf
    // Cantrip, disk-verbatim (the pre-fix card pinned [] here, shedding the
    // whole racial_traits face).
    ['5e High Elf', races5e, '5e', 'Elf', 'High Elf', true, ['High Elf Cantrip'], HIGH_ELF_5E.racial_traits[0].description],
    // No-traits faces honest: 2024 subraces carry no trait key (Hill Dwarf's
    // disk description is empty), and the 5e Mountain Dwarf row carries an
    // EMPTY racial_traits array — neither renders a traits section.
    ['2024 Hill Dwarf', races2024, '2024', 'Dwarf', 'Hill Dwarf', false, [], null], // disk: empty description
    ['5e Mountain Dwarf (empty racial_traits array)', races5e, '5e', 'Dwarf', 'Mountain Dwarf', true, [], null],
  ])('%s: detail card shows description and traits exactly as disk', (_label, racesData, ruleset, race, subrace, hasDescription, expectedNames, verbatimTrait) => {
    renderStep({ formData: { race: { name: race, subrace: { name: subrace } } }, racesData, ruleset });
    fireEvent.click(screen.getByRole('button', { name: 'Show Details' }));
    expect(!!screen.queryByText('Description')).toBe(hasDescription);
    expect(!!screen.queryByText('Subrace Traits')).toBe(expectedNames.length > 0);
    expect(traitItems().map(i => i.querySelector('.trait-name').textContent)).toEqual(expectedNames);
    if (verbatimTrait) {
      expect(traitItems()[0].querySelector('.trait-description').textContent).toBe(verbatimTrait);
    }
  });

  // The HTML-sanitize branch of TraitDescription — every it.each row above is
  // '<'-free plain text; 5e Rock Gnome's Tinker description is the one disk
  // row carrying <br/><ul><li> markup. The HTML path must render it as real
  // elements: a plain-text regression would leak literal "<br/>" into text.
  it('renders the HTML-bearing Tinker trait sanitized — markup becomes elements, no literal tags in text', () => {
    renderStep({ formData: { race: { name: 'Gnome', subrace: { name: 'Rock Gnome' } } } });
    fireEvent.click(screen.getByRole('button', { name: 'Show Details' }));
    const tinker = traitItems().find(i => i.querySelector('.trait-name').textContent === 'Tinker');
    expect(tinker).toBeDefined();
    const text = tinker.querySelector('.trait-description').textContent;
    expect(text).toContain("artisan's tools");
    expect(text).toContain('Clockwork Toy'); // list-item text survived
    expect(text).not.toContain('<'); // <br/><ul> did not leak as literal markup
  });

  it('changing race repopulates options from the new race and drops the stale detail card', () => {
    const props = makeProps({ formData: selectDragonRed });
    const { rerender } = render(<WizardStepSubrace {...props} />);
    expect(screen.getByText('Red Dragonborn Details')).toBeInTheDocument();

    const wizard = makeProps({ formData: unselected('Elf') });
    rerender(<WizardStepSubrace {...wizard} />);
    expect(screen.getByRole('combobox')).toHaveValue('');
    expect(optionTexts()).toEqual(['Select a subrace', ...ELF_5E.subraces.map(s => s.name)]);
    expect(screen.queryByText(/Details/)).not.toBeInTheDocument();
    expect(props.onInputChange).not.toHaveBeenCalled(); // repopulation is prop-derived — no auto-report
  });

  it('renders the subrace error message and flags the select with the error class', () => {
    renderStep({ formData: unselected('Dragonborn'), errors: { subrace: 'Subrace is required' } });
    expect(screen.getByText('Subrace is required')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveClass('error');
  });

  // ── B1 — 2024 Tiefling Fiendish-Legacy ability choice ──
  // 2024 PHB: "Intelligence, Wisdom, or Charisma is your spellcasting ability
  // for the spells you cast with this trait (choose the ability when you select
  // the legacy)." The radio group renders for the legacy race ONCE the legacy
  // (subrace) is chosen — the gate is the handler's shared predicate (the race
  // row's fiendish_legacy trait; racesData is the active ruleset's feed, so the
  // 5e lane never renders it — the 2014 book fixes Charisma with no choice).
  // The vocabulary is the handler's exported validated set (ONE source — the
  // step never hand-copies a list).
  describe('B1 Fiendish-Legacy ability choice', () => {
    const tiefling2024 = (subraceName, ability) => ({
      race: { name: 'Tiefling', subrace: { name: subraceName } },
      fiendishLegacyAbility: ability,
    });

    it('renders the book choices as radios once the legacy is chosen; the current choice is checked; picking reports the field', () => {
      const { onInputChange } = renderStep({
        formData: tiefling2024('Infernal', 'Wisdom'),
        racesData: races2024,
        ruleset: '2024',
      });
      expect(screen.getByText('Fiendish Legacy Spellcasting Ability *')).toBeInTheDocument();
      expect(screen.getByText(/choose the ability when you select the legacy/)).toBeInTheDocument();
      expect(screen.getAllByRole('radio')).toHaveLength(LEGACY_SPELLCASTING_ABILITIES.length);
      expect(screen.getByRole('radio', { name: 'Wisdom' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'Intelligence' })).not.toBeChecked();

      fireEvent.click(screen.getByRole('radio', { name: 'Charisma' }));
      expect(onInputChange).toHaveBeenCalledWith('fiendishLegacyAbility', 'Charisma');
    });

    it.each([
      // No legacy chosen yet — the detail-card gate (selectedSubrace) holds.
      ['before the legacy is chosen', { formData: tiefling2024('', undefined), racesData: races2024, ruleset: '2024' }],
      // Non-legacy race with a subrace chosen — the fiendish_legacy trait gate holds.
      ['on a non-legacy race (2024 Goliath)', { formData: { race: { name: 'Goliath', subrace: { name: 'Cloud Giant' } } }, racesData: races2024, ruleset: '2024' }],
      // 5e lane — the 5e Tiefling row carries no subraces, so the choice can
      // never render there (the 2014 book fixes Charisma with no choice).
      ['on the 5e lane (5e Tiefling carries no subraces)', { formData: { race: { name: 'Tiefling' } }, racesData: races5e, ruleset: '5e' }],
    ])('renders no radio group %s', (_label, props) => {
      renderStep(props);
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    });

    it('prints the validation error when the choice is missing', () => {
      renderStep({
        formData: tiefling2024('Infernal', undefined),
        errors: { fiendishLegacyAbility: 'Choose a spellcasting ability for your Fiendish Legacy spells (Intelligence, Wisdom, or Charisma)' },
        racesData: races2024,
        ruleset: '2024',
      });
      expect(screen.getByText(/Choose a spellcasting ability/)).toBeInTheDocument();
    });
  });
});
