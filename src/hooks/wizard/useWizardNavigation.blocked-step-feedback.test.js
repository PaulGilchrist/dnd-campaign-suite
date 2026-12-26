// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
// Regression pins for bug-wizard-next-silently-blocks-invalid-step: an
// invalid step used to block Next with ZERO feedback — the effect collapsed
// the computed stepErrors into a boolean and navigateNext returned a bare
// false, discarding the validator's message. Now the block is
// self-explanatory twice over:
//  - nextDisabledTitle carries the current step's error messages for the
//    disabled Next button's cause-naming title (sidebar-steps/Save idiom);
//  - navigateNext hands its computed errors back so handleNext can surface
//    them inline during the revalidation window.
// validateStep is mocked at the same module boundary as
// useWizardNavigation.test.js (validator business logic lives in
// src/config/utils.test.js).
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import useWizardNavigation from './useWizardNavigation.js';
import { validateStep } from '../../config/utils.js';

vi.mock('../../config/utils.js', () => {
  const validateStep = vi.fn(() => Promise.resolve({}));
  return { validateStep };
});

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

const formDataWith = (overrides = {}) => ({
  name: 'Test Character',
  level: 1,
  race: { name: 'Human' },
  class: { name: 'Fighter' },
  ...overrides,
});

describe('useWizardNavigation - blocked step feedback', () => {
  const mockRacesData = [{ name: 'Human', subraces: [] }];
  const mockClassSubtypes = [{ className: 'Fighter', subtypes: [] }];

  beforeEach(() => {
    vi.clearAllMocks();
    validateStep.mockResolvedValue({});
  });

  function renderWizard(step, formData = formDataWith(), ruleset = '2024') {
    return renderHook(
      ({ step: s, formData: f, rl }) =>
        useWizardNavigation(s, f, mockRacesData, { classSubtypes: mockClassSubtypes, ruleset: rl }),
      { initialProps: { step, formData, ruleset } }
    );
  }

  it('nextDisabledTitle names the blocking message while Next is gated and clears once the step is fixed', async () => {
    // The exact filed face: 2024 Background step with no background picked.
    validateStep.mockImplementation((step, formData) =>
      Promise.resolve(step === 5 && !formData.background ? { background: 'Background is required' } : {})
    );
    const { result, rerender } = renderWizard(5, formDataWith());
    await flush();
    expect(result.current.isNextDisabled).toBe(true);
    expect(result.current.nextDisabledTitle).toBe('Background is required');

    rerender({ step: 5, formData: formDataWith({ background: 'Soldier' }), ruleset: '2024' });
    await flush();
    expect(result.current.isNextDisabled).toBe(false);
    expect(result.current.nextDisabledTitle).toBeUndefined();
  });

  it('joins every current-step message into the title (multi-error step never collapses to a bare gate)', async () => {
    validateStep.mockResolvedValue({
      background: 'Background is required',
      extra: 'Something else is required',
    });
    const { result } = renderWizard(5);
    await flush();
    expect(result.current.nextDisabledTitle).toBe('Background is required\nSomething else is required');
  });

  it('leaves an unblocked step titleless (an enabled Next never carries a stale cause)', async () => {
    const { result } = renderWizard(5, formDataWith({ background: 'Soldier' }));
    await flush();
    expect(result.current.isNextDisabled).toBe(false);
    expect(result.current.nextDisabledTitle).toBeUndefined();
  });

  it('navigateNext hands the failing validateStep result back with the refusal', async () => {
    validateStep.mockResolvedValue({ background: 'Background is required' });
    const { result } = renderWizard(5);

    let outcome;
    await act(async () => {
      outcome = await result.current.navigateNext();
    });

    expect(outcome.success).toBe(false);
    expect(outcome.errors).toEqual({ background: 'Background is required' });
    expect(result.current.currentStep).toBe(5);
  });
});
