// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { MagicInitiateModal, createProps } from './MagicInitiateModal.test-utils.js';

// Core lane: render/close contract, ruleset class list, add/edit/remove flows,
// class-based spell filtering + option label faces, duplicate auto-clear.
// Save gates live in -validation, persistence in -save, summary-row content in
// -summary, details lane in -SpellDetails. (No sanitize mock needed: SpellDetails
// only calls renderMarkdown when expanded, and this lane never expands.)

const selectFor = (labelText) =>
  screen.getByText(labelText).closest('.mi-selector').querySelector('select');

const optionValues = (select) =>
  Array.from(select.querySelectorAll('option')).map(o => o.value).filter(v => v !== '');

const optionTexts = (labelText) =>
  Array.from(selectFor(labelText).querySelectorAll('option')).map(o => o.textContent);

describe('MagicInitiateModal', () => {
  it('renders header and description; Close and Skip route to onClose; shells never dismiss; renders with null spell data', () => {
    const props = createProps();
    const { container, unmount } = render(<MagicInitiateModal {...props} />);

    expect(screen.getByText('Magic Initiate')).toBeInTheDocument();
    expect(screen.getByText(/Choose a class and select spells from its spell list/)).toBeInTheDocument();
    expect(screen.queryByText(/^Instance \d+/)).not.toBeInTheDocument();

    // Owner decision 15eb96d46 removed overlay-click dismissal app-wide:
    // clicking the shells (used to hit an overlay onClose) must be inert.
    fireEvent.click(container.querySelector('.mi-overlay'));
    fireEvent.click(container.querySelector('.mi-modal'));
    expect(props.onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(props.onClose).toHaveBeenCalledTimes(2);
    unmount();

    // Crash-guard: modal still renders before spell data is loaded
    const nullSpellProps = createProps({ allSpells: null });
    render(<MagicInitiateModal {...nullSpellProps} />);
    expect(screen.getByText('Magic Initiate')).toBeInTheDocument();
    expect(screen.getByText('Add Another Instance')).toBeInTheDocument();
  });

  it.each([
    { rules: '5e', classes: ['Bard', 'Cleric', 'Druid', 'Sorcerer', 'Warlock', 'Wizard'] },
    { rules: '2024', classes: ['Cleric', 'Druid', 'Wizard'] },
  ])('offers exactly the $rules class list, defaulting to the first class', ({ rules, classes }) => {
    const props = createProps({ formData: { rules } });
    render(<MagicInitiateModal {...props} />);

    fireEvent.click(screen.getByText('Add Another Instance'));

    const classSelect = selectFor('Class:');
    expect(optionValues(classSelect)).toEqual(classes);
    expect(classSelect.value).toBe(classes[0]);
  });

  it('opens a numbered editor per add and keeps cancelled adds as summaries', () => {
    const props = createProps();
    render(<MagicInitiateModal {...props} />);

    fireEvent.click(screen.getByText('Add Another Instance'));
    expect(screen.getByRole('heading', { name: 'Instance 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Instance' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Instance 1: Bard')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Add Another Instance'));
    expect(screen.getByRole('heading', { name: 'Instance 2' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Instance 1: Bard')).toBeInTheDocument();
    expect(screen.getByText('Instance 2: Bard')).toBeInTheDocument();
  });

  it('prefills the editor byte-exactly, hides summary controls, and restores the summary on Cancel', () => {
    const props = createProps({
      formData: {
        magicInitiateInstances: [
          { class: 'Wizard', cantrips: ['Acid Splash', 'Chill Touch'], level1Spell: 'Burning Hands' },
        ],
        spells: [],
      },
    });
    render(<MagicInitiateModal {...props} />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

    expect(screen.getByRole('heading', { name: 'Instance 1' })).toBeInTheDocument();
    expect(selectFor('Class:').value).toBe('Wizard');
    expect(selectFor('Cantrip 1:').value).toBe('Acid Splash');
    expect(selectFor('Cantrip 2:').value).toBe('Chill Touch');
    expect(selectFor('Level 1 Spell:').value).toBe('Burning Hands');
    expect(screen.queryByText('Instance 1: Wizard')).not.toBeInTheDocument();
    expect(screen.queryByText('Add Another Instance')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save All/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText('Instance 1: Wizard')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save All/ })).toBeInTheDocument();
    expect(screen.getByText('Add Another Instance')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  // Re-filtering and option label faces in one pass — same execution path, and
  // exact option text pins both: which spells appear per class, and the label
  // format. fixpass#38 regression (naive 'rd' suffix: "Animal Friendship (1rd)")
  // stays pinned: the only non-cantrip face is level 1, rendered '(1st)'; the
  // Cantrip face must stay byte-identical '(Cantrip)'.
  it('re-filters spell lists per class and labels options with level ordinals', () => {
    const props = createProps();
    render(<MagicInitiateModal {...props} />);

    fireEvent.click(screen.getByText('Add Another Instance'));

    // Default class Bard; nothing pre-selected.
    expect(selectFor('Cantrip 1:').value).toBe('');
    expect(optionTexts('Cantrip 1:')).toEqual(['Select a spell...', 'Dancing Lights (Cantrip)']);
    expect(optionTexts('Level 1 Spell:')).toEqual([
      'Select a spell...',
      'Animal Friendship (1st)', 'Charm Person (1st)', 'Cure Wounds (1st)', 'Disguise Self (1st)',
      'Feather Fall (1st)', 'Healing Word (1st)', 'Heroism (1st)', 'Identify (1st)', 'Silence (1st)',
      'Sleep (1st)', 'Thunderwave (1st)',
    ]);

    fireEvent.change(selectFor('Class:'), { target: { value: 'Cleric' } });

    expect(optionTexts('Cantrip 1:')).toEqual(['Select a spell...', 'Guidance (Cantrip)']);
    expect(optionTexts('Cantrip 2:')).toEqual(['Select a spell...', 'Guidance (Cantrip)']);
    expect(optionTexts('Level 1 Spell:')).toEqual([
      'Select a spell...',
      'Animal Friendship (1st)', 'Bless (1st)', 'Command (1st)', 'Cure Wounds (1st)',
      'Healing Word (1st)', 'Thunderwave (1st)',
    ]);
  });

  it('clears the other cantrip slot when a duplicate is selected', () => {
    const props = createProps();
    render(<MagicInitiateModal {...props} />);

    fireEvent.click(screen.getByText('Add Another Instance'));
    fireEvent.change(selectFor('Class:'), { target: { value: 'Wizard' } });
    fireEvent.change(selectFor('Cantrip 1:'), { target: { value: 'Acid Splash' } });
    fireEvent.change(selectFor('Cantrip 2:'), { target: { value: 'Acid Splash' } });

    // The newly selected slot keeps its value; the duplicate in the other slot is auto-cleared
    expect(selectFor('Cantrip 2:').value).toBe('Acid Splash');
    expect(selectFor('Cantrip 1:').value).toBe('');
    // Auto-clear is silent — validation errors stay reserved for the save gate
    expect(screen.queryByText('Must be different from Cantrip 1')).not.toBeInTheDocument();
  });

  // The Remove-when->1 gate itself (no Remove on the last instance) is pinned
  // in .test.summary; this lane owns the removal action + renumber behavior.
  it('removing an instance deletes it and renumbers the survivor', () => {
    const props = createProps({
      formData: {
        magicInitiateInstances: [
          { class: 'Wizard', cantrips: ['Acid Splash', 'Chill Touch'], level1Spell: 'Burning Hands' },
          { class: 'Sorcerer', cantrips: ['Dancing Lights', 'Chill Touch'], level1Spell: 'Shield' },
        ],
        spells: [],
      },
    });
    render(<MagicInitiateModal {...props} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);

    expect(screen.queryByText('Instance 1: Wizard')).not.toBeInTheDocument();
    expect(screen.getByText('Instance 1: Sorcerer')).toBeInTheDocument();
  });
});