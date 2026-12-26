// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import WizardSidebar from './WizardSidebar.jsx';

const createProps = (overrides = {}) => ({
  currentStep: 2,
  ruleset: '5e',
  getStepEnabled: () => true,
  goToStep: vi.fn(),
  isSaveEnabled: true,
  onSave: vi.fn(),
  ...overrides,
});

const renderSidebar = (overrides = {}) => render(<WizardSidebar {...createProps(overrides)} />);

// Tabs render as "<displayNumber><title>"; the save tab carries ✓ instead of a
// number and always sits last. Pinning the marker keeps tab NUMBERS (gap-free
// display numbers, ✓ on Save) covered alongside titles and order. DOM-order
// query (not a role query, whose order follows the tab-sorted accessibility
// tree) so DOCUMENT ORDER is what gets pinned.
const renderedTabs = () =>
  Array.from(document.querySelectorAll('.wizard-sidebar button')).map((btn) => {
    const [, marker, title] = btn.textContent.match(/^(\d+|✓)(.*)$/);
    return { marker, title };
  });

const tabByTitle = (title) => screen.getByRole('button', { name: new RegExp(title) });
const saveButton = () => screen.getByRole('button', { name: /Save/ });

const ALL_TITLES = [
  'Ruleset',
  'Basic Information',
  'Race',
  'Subrace',
  'Background',
  'Class',
  'Subclass / Major',
  'Feats',
  'Ability Scores',
  'Skill Proficiencies',
  'Tool Proficiencies',
  'Languages & Fighting Styles',
  'Resistances & Immunities',
  'Spells',
  'Magic Items',
  'Inventory',
  'Special Actions',
];

const expectedTabs = (titles) => [
  ...titles.map((title, index) => ({ marker: String(index + 1), title })),
  { marker: '✓', title: 'Save' },
];

describe('WizardSidebar', () => {
  // The Ruleset tab is part of BOTH flows (edit switches rulesets through the
  // ledger-guarded lane), so only the 2024-only Background step varies here.
  // 5e is the shifted flow: renumbered 1..16 with no gap at Background.
  it.each([
    ['5e', ALL_TITLES.filter((t) => t !== 'Background')],
    ['2024', ALL_TITLES],
  ])('renders the exact numbered step list and ✓ Save for ruleset %s', (ruleset, titles) => {
    renderSidebar({ ruleset });
    expect(renderedTabs()).toEqual(expectedTabs(titles));
  });

  it('marks only the current step tab as active', () => {
    renderSidebar({ currentStep: 3 });
    expect(tabByTitle('Race')).toHaveClass('active');
    expect(tabByTitle('Basic Information')).not.toHaveClass('active');
  });

  // Pending-error mirror (wizard-sidebar-error-affordance): only the step the
  // wizard flags as failing gets the red circle class; every other circle —
  // and the whole sidebar when nothing is pending — stays plain.
  describe('error-step circle (errorStep)', () => {
    const circleOf = (title) => tabByTitle(title).querySelector('.sidebar-tab-number');

    it('paints only the flagged step circle with the error class', () => {
      renderSidebar({ ruleset: '2024', currentStep: 5, errorStep: 5 });
      expect(circleOf('Background')).toHaveClass('sidebar-tab-number-error');
      expect(circleOf('Class')).not.toHaveClass('sidebar-tab-number-error');
      expect(circleOf('Basic Information')).not.toHaveClass('sidebar-tab-number-error');
    });

    // The wizard always passes errorStep explicitly (null when nothing is
    // pending), so null is the real "no pending" face.
    it('paints no circle when nothing is pending (null) or the flagged step is outside the visible flow', () => {
      const { unmount } = renderSidebar({ ruleset: '2024', currentStep: 5, errorStep: null });
      expect(document.querySelector('.sidebar-tab-number-error')).toBeNull();
      unmount();

      // Stale-5e face: Background (canonical 5) is not rendered in the 5e
      // flow, so a pending error on it must not light any circle.
      renderSidebar({ ruleset: '5e', currentStep: 4, errorStep: 5 });
      expect(document.querySelector('.sidebar-tab-number-error')).toBeNull();
    });
  });

  it('clicking an enabled tab navigates to its canonical step number', () => {
    const props = createProps();
    render(<WizardSidebar {...props} />);
    fireEvent.click(tabByTitle('Basic Information'));
    // Class is the 5th visible tab in the 5e flow but must emit canonical step 6.
    fireEvent.click(tabByTitle('Class'));
    expect(props.goToStep).toHaveBeenCalledTimes(2);
    expect(props.goToStep).toHaveBeenNthCalledWith(1, 2);
    expect(props.goToStep).toHaveBeenNthCalledWith(2, 6);
  });

  it('disables tabs the wizard has not enabled, leaving enabled tabs clickable', () => {
    renderSidebar({ currentStep: 2, getStepEnabled: (step) => step <= 2 });
    expect(tabByTitle('Basic Information')).not.toBeDisabled();
    expect(tabByTitle('Race')).toBeDisabled();
    expect(tabByTitle('Special Actions')).toBeDisabled();
    // With no ladder step blocking, disabled tabs stay silent and enabled
    // ones stay bare.
    expect(tabByTitle('Basic Information')).not.toHaveAttribute('title');
    expect(tabByTitle('Special Actions')).not.toHaveAttribute('title');
  });

  it('arms Save for clicks when enabled and pins it disabled otherwise, titleless when nothing blocks', () => {
    const props = createProps();
    const { unmount } = render(<WizardSidebar {...props} />);
    expect(saveButton()).not.toBeDisabled();
    expect(saveButton()).not.toHaveAttribute('title');
    fireEvent.click(saveButton());
    expect(props.onSave).toHaveBeenCalledTimes(1);
    unmount();

    renderSidebar({ isSaveEnabled: false, firstInvalidStep: null });
    expect(saveButton()).toBeDisabled();
    expect(saveButton()).not.toHaveAttribute('title');
  });

  describe('ladder cause titles (firstInvalidStep)', () => {
    // Mirror of the NPC list's disabled Add-to-Initiative chip: the cause is
    // named on the disabled control itself, never on an enabled one.
    it('names the blocking step on every ladder-disabled tab and on Save, leaving enabled tabs titleless', () => {
      // The 5e→2024 switch face: Background (step 5) is the new requirement.
      // Save's title here also pins the ladder-cause fallback when the wizard
      // supplies no saveCauseTitle sentence.
      renderSidebar({
        ruleset: '2024',
        currentStep: 2,
        getStepEnabled: (step) => step <= 5,
        isSaveEnabled: false,
        firstInvalidStep: 5,
      });
      const cause = 'Complete "Background" first';
      expect(tabByTitle('Class')).toHaveAttribute('title', cause);
      expect(tabByTitle('Special Actions')).toHaveAttribute('title', cause);
      expect(saveButton()).toHaveAttribute('title', cause);
      // Enabled tabs stay bare — including the first invalid step itself,
      // which remains navigable.
      expect(tabByTitle('Basic Information')).not.toHaveAttribute('title');
      expect(tabByTitle('Background')).not.toHaveAttribute('title');
    });

    // Save owns a second blocker besides the ladder — the caps belt — so it
    // rides the wizard's single getSaveCauseTitle sentence when supplied:
    // that sentence wins over the ladder fallback AND shows even when the
    // ladder is fully valid (the block is never silent). Tabs have no caps
    // stake: they name only the ladder step they wait on, never the sentence.
    it.each([
      {
        face: 'the ladder is also broken',
        props: { ruleset: '2024', currentStep: 2, getStepEnabled: (step) => step <= 5, firstInvalidStep: 5 },
        classTabTitle: 'Complete "Background" first',
      },
      {
        face: 'the ladder is clean (caps block Save alone)',
        props: { firstInvalidStep: null },
        classTabTitle: null,
      },
    ])('Save names the wizard sentence when $face', ({ props, classTabTitle }) => {
      const caps = 'Feats/skills exceed the rules limit — fix highlighted steps';
      renderSidebar({ isSaveEnabled: false, saveCauseTitle: caps, ...props });
      expect(saveButton()).toHaveAttribute('title', caps);
      const classTab = tabByTitle('Class');
      if (classTabTitle === null) {
        expect(classTab).not.toHaveAttribute('title');
      } else {
        expect(classTab).toHaveAttribute('title', classTabTitle);
      }
    });

    it('omits the title when the blocking step is not part of the visible flow', () => {
      // Defensive face: a stale step number from a mid-switch render must not
      // name a step the sidebar does not show. Also pins that the sidebar
      // feeds `ruleset` into the cause lookup — a default (all-steps) flow
      // would wrongly find Background here. Cause-title unit logic itself
      // lives in steps-config.test.js.
      renderSidebar({
        ruleset: '5e',
        currentStep: 2,
        getStepEnabled: (step) => step !== 5 && step <= 6,
        isSaveEnabled: false,
        firstInvalidStep: 5,
      });
      expect(tabByTitle('Class')).not.toHaveAttribute('title');
      expect(saveButton()).not.toHaveAttribute('title');
    });
  });
});
