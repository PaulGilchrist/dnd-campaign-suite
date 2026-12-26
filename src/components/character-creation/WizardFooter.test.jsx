// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import WizardFooter from './WizardFooter.jsx';

// Owned truth-table for WizardFooter: the two ternaries (first-step
// Cancel/Previous, last-step Next/Create/Save) produce exactly six
// button-pair faces — each pinned once below with its exact label set,
// enabled state, and semantic classes. Inert-prop permutations are
// deliberately NOT repeated: isEditing never renders outside the last
// step and isSaveEnabled never gates the create branch, so those extra
// combinations render byte-identical trees. Gate overlays
// (isNextDisabled / isSaveEnabled) and their cause titles live in the
// dedicated tables further down. Flow-level gate interplay lives in
// CharacterCreationWizard.submission.test.jsx; do not restate it here.
const POSITION_CASES = [
  { name: 'first step', props: { isFirstStep: true, isLastStep: false },
    buttons: [['Cancel', false, 'btn btn-secondary'], ['Next', false, 'btn btn-primary']] },
  { name: 'middle step', props: { isFirstStep: false, isLastStep: false },
    buttons: [['Previous', false, 'btn btn-secondary'], ['Next', false, 'btn btn-primary']] },
  { name: 'last step (create)', props: { isFirstStep: false, isLastStep: true },
    buttons: [['Previous', false, 'btn btn-secondary'], ['Create Character', false, 'btn btn-success']] },
  { name: 'last step (edit)', props: { isFirstStep: false, isLastStep: true, isEditing: true },
    buttons: [['Previous', false, 'btn btn-secondary'], ['Save Changes', false, 'btn btn-success']] },
  { name: 'single step (create)', props: { isFirstStep: true, isLastStep: true },
    buttons: [['Cancel', false, 'btn btn-secondary'], ['Create Character', false, 'btn btn-success']] },
  { name: 'single step (edit)', props: { isFirstStep: true, isLastStep: true, isEditing: true },
    buttons: [['Cancel', false, 'btn btn-secondary'], ['Save Changes', false, 'btn btn-success']] },
];

const CLICK_CASES = [
  ['Cancel', { isFirstStep: true, isLastStep: false }, 'onCancel'],
  ['Previous', { isFirstStep: false, isLastStep: false }, 'onPrevious'],
  ['Next', { isFirstStep: false, isLastStep: false }, 'onNext'],
  ['Create Character', { isFirstStep: false, isLastStep: true }, 'onSubmit'],
  ['Save Changes', { isFirstStep: false, isLastStep: true, isEditing: true }, 'onSubmit'],
];

describe('WizardFooter', () => {
  const createProps = (overrides = {}) => ({
    onCancel: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    onSubmit: vi.fn(),
    ...overrides,
  });

  it.each(POSITION_CASES)('renders exactly the $name buttons', ({ props, buttons }) => {
    const { container } = render(<WizardFooter {...createProps()} {...props} />);
    // Exact button count — pins absence of every other label at once.
    expect(container.querySelectorAll('button')).toHaveLength(buttons.length);
    for (const [label, disabled, cls] of buttons) {
      const button = screen.getByRole('button', { name: label });
      if (disabled) {
        expect(button).toBeDisabled();
      } else {
        expect(button).toBeEnabled();
      }
      expect(button).toHaveClass(...cls.split(' '));
    }
  });

  // Cancel is clickable on the first step (its guard-prompting behavior is
  // owned by CharacterCreationWizard.close-guard.test.jsx — here we only pin
  // that the footer routes the click to onCancel and nothing else).
  it.each(CLICK_CASES)('clicking %s fires only that callback', (label, props, handler) => {
    const all = createProps();
    render(<WizardFooter {...all} {...props} />);
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(all[handler]).toHaveBeenCalledTimes(1);
    for (const [key, fn] of Object.entries(all)) {
      if (key !== handler) expect(fn).not.toHaveBeenCalled();
    }
  });

  // Edit-mode Save Changes gate (sidebar ✓ Save parity). Gating idiom: the
  // disabled STATE is the pin (repo law — assert the disabled attribute,
  // never click a disabled control). Cause-naming idiom the sidebar Save
  // ships (e8643bce3): a gated button names its cause — the combined
  // saveCauseTitle wins over the ladder fallback computed from
  // firstInvalidStep + ruleset; an open lane is never titled even with a
  // ladder gap. The fallback row doubles as the ruleset-passthrough pin:
  // step 5 ('Background') exists only in the 2024 flow, so a dropped
  // ruleset prop would silence the title.
  const SAVE_TITLE_CASES = [
    { name: 'ladder fallback names the blocking step in the current ruleset',
      props: { isSaveEnabled: false, ruleset: '2024', firstInvalidStep: 5 },
      enabled: false, title: 'Complete "Background" first' },
    { name: 'supplied saveCauseTitle wins over the ladder fallback',
      props: { isSaveEnabled: false, ruleset: '2024', firstInvalidStep: 5,
        saveCauseTitle: 'Feats/skills exceed the rules limit — fix highlighted steps' },
      enabled: false, title: 'Feats/skills exceed the rules limit — fix highlighted steps' },
    { name: 'stays silent when no cause is supplied at all (bare gated face)',
      props: { isSaveEnabled: false, firstInvalidStep: null },
      enabled: false, title: null },
    { name: 'no gate and no title when the Save lane is open despite a ladder gap',
      props: { ruleset: '2024', firstInvalidStep: 5 },
      enabled: true, title: null },
  ];

  it.each(SAVE_TITLE_CASES)('Save Changes gate: $name', ({ props, enabled, title }) => {
    render(
      <WizardFooter {...createProps()} isFirstStep={false} isLastStep isEditing {...props} />
    );
    const saveChanges = screen.getByRole('button', { name: 'Save Changes' });
    expect(saveChanges)[enabled ? 'toBeEnabled' : 'toBeDisabled']();
    if (title === null) {
      expect(saveChanges).not.toHaveAttribute('title');
    } else {
      expect(saveChanges).toHaveAttribute('title', title);
    }
  });

  // Next gate carries the same cause-naming idiom as both Save controls
  // (bug-wizard-next-silently-blocks-invalid-step): a gated Next names the
  // current step's validator message; an open lane is never titled even
  // with a stale title supplied. End-to-end lane lives in
  // CharacterCreationWizard.blocked-next.test.jsx; the contract rows here
  // pin the footer in isolation (the silent-gated and stale-title faces
  // are covered nowhere else).
  const NEXT_TITLE_CASES = [
    { name: 'disabled Next names the blocking step message',
      props: { isNextDisabled: true, nextDisabledTitle: 'Background is required' },
      enabled: false, title: 'Background is required' },
    { name: 'disabled Next without a cause stays silent (bare gated face)',
      props: { isNextDisabled: true },
      enabled: false, title: null },
    { name: 'enabled Next never carries the title',
      props: { isNextDisabled: false, nextDisabledTitle: 'Background is required' },
      enabled: true, title: null },
  ];

  it.each(NEXT_TITLE_CASES)('Next gate: $name', ({ props, enabled, title }) => {
    render(<WizardFooter {...createProps()} isFirstStep={false} isLastStep={false} {...props} />);
    const next = screen.getByRole('button', { name: 'Next' });
    expect(next)[enabled ? 'toBeEnabled' : 'toBeDisabled']();
    if (title === null) {
      expect(next).not.toHaveAttribute('title');
    } else {
      expect(next).toHaveAttribute('title', title);
    }
  });
});
