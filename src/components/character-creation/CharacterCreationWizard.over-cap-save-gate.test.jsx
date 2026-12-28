// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:09:18
/**
 * Regression lock for the Save-gate belt of
 * `bug-ruleset-switch-ledger-persists-overcap-feats-skills`.
 *
 * Live bug face: an EDIT-mode wizard loaded a saved 5e level-1 draft whose
 * Feats step honestly printed "You have selected 1 of 0 allowed feat(s)"
 * and whose Skills step printed "3 of 2 allowed skill proficiency/ies" — and the
 * sidebar ✓ Save stayed ENABLED, persisting the invalid build to the
 * character file with 200 PUTs, forever re-savable.
 *
 * Pinned here through the real wizard tree (harness mirrors
 * CharacterCreationWizard.edit-ruleset-switch.test.jsx — real classifier/
 * validators over real public/data bytes), as ONE continuous gate walk plus
 * one control render:
 *  1. a loaded over-cap draft DISABLES both save controls — the sidebar ✓
 *     Save and the last-step footer Save Changes (one gate, same caps cause
 *     title) — while the steps keep printing the honest over-cap faces;
 *  2. fixing only the feat lane keeps BOTH gated (the skill row is still
 *     3-of-2 — the half-fix is not an escape hatch);
 *  3. once both lanes sit within cap, both controls re-arm and the payload
 *     that reaches the edit-save PUT lane is clean;
 *  4. control: a compliant loaded draft (at-cap skills, no feats) is never
 *     gated — no false belt.
 *
 * Lane split: the cap MATH lives in config/utils.feat-cap.test.js +
 * utils.skill-cap.test.js (mocked limits services); the cause-title
 * sentences in steps-config.test.js; the footer/sidebar title RENDERING in
 * WizardFooter/WizardSidebar tests; step-level checkbox refusals in
 * WizardStepSkills.skill-cap.test.jsx; submit-handler wiring under mocked
 * validators in CharacterCreationWizard.submission.test.jsx. This lane pins
 * ONLY the real-data wiring between them.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import cloneDeep from 'lodash/cloneDeep';
import CharacterCreationWizard from './CharacterCreationWizard.jsx';
import { DEFAULT_FORM_DATA } from '../../config/constants.js';

import realFeats5e from '../../../public/data/feats.json';
import realClasses5e from '../../../public/data/classes.json';
import realRaces5e from '../../../public/data/races.json';
import realRulesValidation from '../../../public/data/rules-validation.json';
import realAbilityScores from '../../../public/data/ability-scores.json';

vi.mock('../../hooks/wizard/useWizardData.js', () => {
  const FIXTURE = {
    backgrounds: [],
    racesData: [{ name: 'Human', subraces: [], speed: 30, size: 'Medium', languages: ['Common'] }],
    allRacesData: [{ name: 'Human' }],
    classSubtypes: [{ className: 'Fighter', subtypes: [] }],
    allClassesData: [{ name: 'Fighter' }],
    feats: [{ index: 'savage-attacker', name: 'Savage Attacker' }],
    magicItems: [],
    isDataLoading: false,
  };
  return { default: () => FIXTURE };
});

const jsonResponse = (body) => Promise.resolve({
  ok: true,
  status: 200,
  headers: { get: () => 'application/json' },
  json: () => Promise.resolve(body),
});

const REAL_DATA = {
  '/data/feats.json': realFeats5e,
  '/data/classes.json': realClasses5e,
  '/data/races.json': realRaces5e,
  '/data/rules-validation.json': realRulesValidation,
  '/data/ability-scores.json': realAbilityScores,
  '/data/alignments.json': ['Lawful Good', 'True Neutral', 'Chaotic Evil'],
};

beforeEach(() => {
  global.fetch = vi.fn((path) => jsonResponse(REAL_DATA[path] ?? []));
});

// The exact shape witnessed live: a 5e level-1 Fighter carrying the 2024
// origin feat row plus the Soldier-folded third skill (the state the
// un-fixed ledger used to leave behind).
const OVER_CAP_CHARACTER = {
  ...cloneDeep(DEFAULT_FORM_DATA),
  id: 'over-cap-probe-1',
  name: 'OverCapProbe',
  rules: '5e',
  level: 1,
  alignment: 'True Neutral',
  race: { name: 'Human', subrace: { name: '' } },
  class: { name: 'Fighter', subclass: { name: 'Champion' }, divineOrder: '', primalOrder: '' },
  background: '',
  feats: ['Savage Attacker'],
  skillProficiencies: ['Athletics', 'Acrobatics', 'Intimidation'],
};

function renderEditWizard(character = OVER_CAP_CHARACTER) {
  const onComplete = vi.fn();
  const utils = render(
    <CharacterCreationWizard
      onComplete={onComplete}
      onCancel={vi.fn()}
      allClasses={[]}
      characterData={cloneDeep(character)}
      isEditing={true}
      campaignName="test-campaign"
      existingCharacters={[]}
    />
  );
  return { onComplete, ...utils };
}

const saveButton = () => document.querySelector('.sidebar-save');

const featItem = (name) =>
  Array.from(document.querySelectorAll('.feat-item'))
    .find(el => el.querySelector('.list-item-name')?.textContent.includes(name));

function goToStep(name) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
}

function skillCheckbox(name) {
  const label = Array.from(document.querySelectorAll('.multi-select-item'))
    .find(el => el.textContent.trim().startsWith(name));
  return label?.querySelector('input[type=checkbox]');
}

const CAPS_CAUSE = 'Feats/skills exceed the rules limit — fix highlighted steps';

describe('CharacterCreationWizard — loaded over-cap feats/skills gate the Save lane', () => {
  it('loaded 1-of-0 feats + 3-of-2 skills: both Save controls stay gated until both lanes are repaired, then the payload is clean', async () => {
    const { onComplete } = renderEditWizard();
    await screen.findByText('Step 2: Basic Information');

    // The belt lands async (same validators, same fetch lane the steps use).
    await waitFor(() => expect(saveButton()).toBeDisabled());
    // The disabled Save names the caps cause instead of staying silent.
    expect(saveButton()).toHaveAttribute('title', CAPS_CAUSE);

    // The caps belt is NOT a ladder break: the last-step tab stays reachable
    // and the footer submit mirrors the sidebar gate exactly — same disable,
    // same cause title (run-AZ backlog fix: the belt used to be silent).
    const specialTab = await screen.findByRole('button', { name: /Special Actions/ });
    await waitFor(() => expect(specialTab).toBeEnabled());
    fireEvent.click(specialTab);
    const footerSave = await screen.findByRole('button', { name: 'Save Changes' });
    expect(footerSave).toBeDisabled();
    expect(footerSave).toHaveAttribute('title', CAPS_CAUSE);

    // Feat lane face is real: the step still renders the row as selected.
    goToStep('Feats');
    await screen.findByText('Step 7: Feats');
    expect(featItem('Savage Attacker').querySelector('.list-item-checkbox.checked')).toBeTruthy();

    // Deselect the over-cap feat…
    fireEvent.click(featItem('Savage Attacker').querySelector('.list-item-checkbox'));
    await waitFor(() => expect(featItem('Savage Attacker').querySelector('.list-item-checkbox.checked')).toBeNull());
    // …Save stays GATED — the skill lane is still 3 selected of 2 allowed.
    await waitFor(() => expect(saveButton()).toBeDisabled());

    // Skill lane: render the honest 3-of-2 counter, then deselect one.
    goToStep('Skill Proficiencies');
    await screen.findByText('Step 9: Skill Proficiencies');
    expect(document.querySelector('.skill-count-summary').textContent.replace(/\s+/g, ' '))
      .toMatch(/selected 3 of 2 allowed skill proficiency/);
    fireEvent.click(skillCheckbox('Intimidation'));

    // Both lanes within cap → the sidebar Save gate opens again.
    await waitFor(() => expect(saveButton()).toBeEnabled());

    // The footer tracks the SAME live gate, not a constant: it re-arms too.
    goToStep('Special Actions');
    const armedFooterSave = await screen.findByRole('button', { name: 'Save Changes' });
    expect(armedFooterSave).toBeEnabled();

    // The bug's lane (sidebar ✓ Save) now submits the clean build.
    fireEvent.click(saveButton());
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    const payload = onComplete.mock.calls[0][0];
    expect(payload.feats).toEqual([]);
    expect(payload.skillProficiencies).toEqual(['Athletics', 'Acrobatics']);
  });

  it('control: a compliant loaded draft (0 feats of 0, 2 skills of 2) saves freely on the plain ladder', async () => {
    const { onComplete } = renderEditWizard({
      ...cloneDeep(OVER_CAP_CHARACTER),
      feats: [],
      skillProficiencies: ['Athletics', 'Acrobatics'],
    });
    await screen.findByText('Step 2: Basic Information');
    // No false gate: the belt settles clean and Save rides the plain ladder.
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
  });
});