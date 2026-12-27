// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:12:23
/**
 * Regression lane for bug-wizard-next-silently-blocks-invalid-step: a step
 * that fails validation used to block Next with zero feedback anywhere in
 * the wizard — the navigation hook collapsed the computed stepErrors into a
 * boolean and handleNext only ever called resetErrors().
 *
 * Harness mirrors CharacterCreationWizard.integration.test.jsx: the REAL
 * wizard tree (form hook, navigation hook, sidebar, footer, background step,
 * config/utils validators); the only mocks are the data-loading boundary and
 * fetch. Pins, on the exact filed face (edit a 2024 character, sidebar to
 * Step 5: Background, no background):
 *  - the disabled Next names its cause ('Background is required') — the
 *    cause-title idiom the sidebar steps and both Save controls ship;
 *  - a blocked Next attempt surfaces the validator's message INLINE (the
 *    race-window lane: navigateNext's errors reach setErrors);
 *  - picking a background clears the block and Next advances to Class —
 *    the adjacent flow stays intact.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cloneDeep } from 'lodash';
import CharacterCreationWizard from './CharacterCreationWizard.jsx';
import { DEFAULT_FORM_DATA } from '../../config/constants.js';

const BACKGROUND_REQUIRED_ERROR = 'Background is required';

// Data-load boundary only (same fixture shape as the integration lane): a
// Human with no subraces and a Fighter with no subclasses keeps every other
// ladder step valid, so Background is the ONLY thing blocking the walk.
vi.mock('../../hooks/wizard/useWizardData.js', () => {
  const FIXTURE = {
    backgrounds: [{ name: 'Soldier' }],
    racesData: [
      { name: 'Human', subraces: [], speed: 30, size: 'Medium', languages: ['Common'] },
    ],
    allRacesData: [{ name: 'Human' }],
    classSubtypes: [{ className: 'Fighter', subtypes: [] }],
    allClassesData: [{ name: 'Fighter' }],
    feats: [],
    magicItems: [],
    isDataLoading: false,
  };
  return { default: () => FIXTURE };
});

beforeEach(() => {
  global.fetch = vi.fn(() => Promise.resolve({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    json: () => Promise.resolve([]),
  }));
});

const editFixture2024 = () => ({
  ...cloneDeep(DEFAULT_FORM_DATA),
  id: 'qa-2024-1',
  name: 'QAFighter24',
  rules: '2024',
  // Background intentionally absent: the exact filed state.
});

function renderEditWizard2024() {
  render(
    <CharacterCreationWizard
      onComplete={vi.fn()}
      onCancel={vi.fn()}
      allClasses={[]}
      characterData={editFixture2024()}
      isEditing
      campaignName="test-campaign"
      existingCharacters={[]}
    />
  );
}

const nextButton = () => screen.getByRole('button', { name: 'Next' });
const backgroundStep = async () => screen.findByText('Step 5: Background');

describe('CharacterCreationWizard - blocked Next feedback', () => {
  it('arriving on the 2024 Background step with none picked gates Next with a cause-naming title (no eager field nag)', async () => {
    renderEditWizard2024();
    await screen.findByDisplayValue('QAFighter24');
    await waitFor(() => expect(nextButton()).toBeEnabled());

    fireEvent.click(screen.getByRole('button', { name: /Background/ }));
    await backgroundStep();

    // The block is self-explanatory at rest: disabled + exact validator
    // message as title, while the pristine select stays nag-free (a53f4361b
    // touched-gate law — an unattempted field never self-fires).
    await waitFor(() => expect(nextButton()).toBeDisabled());
    expect(nextButton()).toHaveAttribute('title', BACKGROUND_REQUIRED_ERROR);
    expect(document.querySelector('.wizard-step-background .error-message')).toBeNull();
  });

  it('a blocked Next attempt on the empty 2024 Background step surfaces the error inline and stays put', async () => {
    renderEditWizard2024();
    await screen.findByDisplayValue('QAFighter24');
    await waitFor(() => expect(nextButton()).toBeEnabled());

    // Jump to the step and press Next in the same synchronous tick — inside
    // the revalidation window the button is still clickable, and this is the
    // lane the bug left silent: navigateNext's computed errors must reach
    // setErrors instead of being discarded.
    fireEvent.click(screen.getByRole('button', { name: /Background/ }));
    fireEvent.click(nextButton());

    // Inline error under the dropdown, wizard stays on Step 5, and the
    // settled face then gates the button with the same cause named.
    expect(await screen.findByText(BACKGROUND_REQUIRED_ERROR)).toBeInTheDocument();
    expect(document.querySelector('.wizard-step-background .error-message')).toHaveTextContent(
      BACKGROUND_REQUIRED_ERROR
    );
    await backgroundStep();
    expect(screen.queryByText('Step 6: Class')).not.toBeInTheDocument();
    await waitFor(() => expect(nextButton()).toBeDisabled());
    expect(nextButton()).toHaveAttribute('title', BACKGROUND_REQUIRED_ERROR);

    // Fixing the field clears both the inline error and the gate, and the
    // adjacent flow advances normally.
    fireEvent.change(document.querySelector('.wizard-step-background select'), {
      target: { value: 'Soldier' },
    });
    await waitFor(() => expect(nextButton()).toBeEnabled());
    expect(nextButton()).not.toHaveAttribute('title');
    expect(document.querySelector('.wizard-step-background .error-message')).toBeNull();

    fireEvent.click(nextButton());
    expect(await screen.findByText('Step 6: Class')).toBeInTheDocument();
  });

  // Sidebar mirror (wizard-sidebar-error-affordance): the red circle rides
  // the SAME errors set the inline message renders from — it appears only
  // once a blocked Next has surfaced the message, marks exactly that step,
  // and clears when the field is fixed.
  it('mirrors a pending Background error onto that step circle, marks no other step, and clears on recovery', async () => {
    renderEditWizard2024();
    await screen.findByDisplayValue('QAFighter24');
    await waitFor(() => expect(nextButton()).toBeEnabled());

    // Untouched steps never light up.
    expect(document.querySelector('.sidebar-tab-number-error')).toBeNull();

    const backgroundTab = () => screen.getByRole('button', { name: /Background/ });
    const circleOfBackground = () =>
      backgroundTab().querySelector('.sidebar-tab-number');

    fireEvent.click(backgroundTab());
    // Merely arriving on an invalid step (settled face: disabled Next) is NOT
    // a pending error — the circle stays plain until the message mounts.
    expect(circleOfBackground()).not.toHaveClass('sidebar-tab-number-error');

    // Blocked Next mounts the inline error: the circle goes red, and it is
    // the ONLY red circle in the sidebar.
    fireEvent.click(nextButton());
    await screen.findByText(BACKGROUND_REQUIRED_ERROR);
    expect(circleOfBackground()).toHaveClass('sidebar-tab-number-error');
    expect(document.querySelectorAll('.sidebar-tab-number-error')).toHaveLength(1);

    // Recovery: fixing the field clears the inline message and the circle
    // together, and Next proceeds normally with no red left anywhere.
    fireEvent.change(document.querySelector('.wizard-step-background select'), {
      target: { value: 'Soldier' },
    });
    await waitFor(() => expect(nextButton()).toBeEnabled());
    expect(document.querySelector('.wizard-step-background .error-message')).toBeNull();
    expect(circleOfBackground()).not.toHaveClass('sidebar-tab-number-error');

    fireEvent.click(nextButton());
    expect(await screen.findByText('Step 6: Class')).toBeInTheDocument();
    expect(document.querySelector('.sidebar-tab-number-error')).toBeNull();
  });
});
