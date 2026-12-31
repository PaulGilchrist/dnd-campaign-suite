// Phase 6 flight (owner ruling 2026-12-31: fly speed is LISTED on the
// movement): the authored fly-speed door on the wizard's race step — the
// character's own fly speed (feet, blank = ground-only) riding formData
// straight into the character JSON (useWizardForm merges characterData, so
// edit mode re-displays it). OWNED here: the input contract (value binds,
// blank writes null, a number writes a number). The seed lane that turns the
// stored field into the sheet's ", fly N ft." line is pinned in
// charSummaryCalc.authored-fly-speed.test.js.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import WizardStepRace from './WizardStepRace.jsx';

const RACE = { name: 'Human', speed: 30 };

const renderStep = (overrides = {}) => {
    const onInputChange = vi.fn();
    render(
        <WizardStepRace
            stepNumber={1}
            formData={{ race: { name: 'Human', subrace: { name: '' } }, ...overrides }}
            errors={{}}
            allRacesData={[RACE]}
            racesData={[RACE]}
            ruleset="5e"
            onInputChange={onInputChange}
        />,
    );
    return { onInputChange, input: screen.getByLabelText(/Fly speed/) };
};

describe('WizardStepRace — authored fly speed (Phase 6 flight)', () => {
    it('binds the stored flySpeed into the input', () => {
        const { input } = renderStep({ flySpeed: 60 });
        expect(input).toHaveValue(60);
    });

    it('a blank input writes null (ground-only — no field fabricated)', () => {
        const { onInputChange, input } = renderStep({ flySpeed: 60 });
        fireEvent.change(input, { target: { value: '' } });
        expect(onInputChange).toHaveBeenCalledWith('flySpeed', null);
    });

    it('a typed number writes a number (the seed lane reads numbers only)', () => {
        const { onInputChange, input } = renderStep();
        fireEvent.change(input, { target: { value: '45' } });
        expect(onInputChange).toHaveBeenCalledWith('flySpeed', 45);
    });

    it('an unset flySpeed renders blank, not 0 (absent stays absent on the face)', () => {
        const { input } = renderStep();
        expect(input).toHaveValue(null);
    });
});
