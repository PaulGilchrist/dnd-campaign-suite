/**
 * Regression lock for the 2024 background 3-point-pool Save gate of
 * `bug-2024-wizard-background-pool-unvalidated`.
 *
 * Live bug face: the wizard's Ability Scores step stated the pool law in its
 * own copy ("Increase one ability by 2 and another by 1, or increase all
 * three by 1") while permitting ANY distribution 0-6 — an over-alloc pool
 * (+2/+2/+1 = 5 points) showed ZERO warnings, left Next and ✓Save fully
 * enabled, and saved to the character file byte-exact. The stored-draft
 * adoption leg was silent too (a `_background_abilities_*` residue with an
 * illegal total adopted on wizard entry with no warning).
 *
 * Pinned here through the real wizard tree (harness mirrors
 * CharacterCreationWizard.over-cap-save-gate.test.jsx — real
 * useWizardBackgroundAbility hook + real validators over real public/data
 * bytes), as ONE continuous gate walk plus the adoption face:
 *  1. the ranked default seed (+2/+1/+0) is silent and never gates (no false
 *     belt on a legal pool);
 *  2. an over-alloc pool (+2/+2/+1) renders the pinned over-3 warning and
 *     closes BOTH save controls with the background cause sentence;
 *  3. the under-alloc face (+0/+0/+0) swaps in the pinned under-3 warning —
 *     still gated (the half-fix is not an escape hatch);
 *  4. a legal pool (+2/+1/+0) re-arms both controls and the payload that
 *     reaches the save lane carries the legal increases;
 *  5. the adoption leg: a stored single-bonus-above-2 draft (total exactly
 *     3 — the total check alone misses it) is no longer silent: the max-2
 *     warning renders and Save stays gated.
 *
 * Lane split: the warning COMPUTATION + gate flag live in
 * src/hooks/wizard/useWizardBackgroundAbility.test.js (the hook is the
 * single source); the panel RENDERING of host-supplied warnings in
 * WizardStepAbilities.test.jsx; the cause sentences in steps-config.test.js;
 * the footer/sidebar title plumbing in WizardFooter/WizardSidebar tests.
 * This lane pins ONLY the real-data wiring between them.
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import cloneDeep from 'lodash/cloneDeep';
import CharacterCreationWizard from './CharacterCreationWizard.jsx';
import { DEFAULT_FORM_DATA } from '../../config/constants.js';

import realBackgrounds2024 from '../../../public/data/2024/backgrounds.json';
import realRulesValidation2024 from '../../../public/data/2024/rules-validation.json';
import realRulesValidation from '../../../public/data/rules-validation.json';
import realAbilityScores from '../../../public/data/ability-scores.json';

vi.mock('../../hooks/wizard/useWizardData.js', () => {
  const FIXTURE = {
    backgrounds: [],
    racesData: [{ name: 'Human', subraces: [], speed: 30, size: 'Medium', languages: ['Common'] }],
    allRacesData: [{ name: 'Human' }],
    // The 2024 wizard's majors (the 2024 field name for subclasses).
    classSubtypes: [{ className: 'Wizard', subtypes: ['Abjurer', 'Diviner', 'Evoker', 'Illusionist'] }],
    allClassesData: [{ name: 'Wizard' }],
    feats: [],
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
  '/data/2024/backgrounds.json': realBackgrounds2024,
  '/data/2024/rules-validation.json': realRulesValidation2024,
  '/data/rules-validation.json': realRulesValidation,
  '/data/ability-scores.json': realAbilityScores,
};

beforeEach(() => {
  localStorage.clear();
  global.fetch = vi.fn((path) => jsonResponse(REAL_DATA[path] ?? []));
});

// The exact shape witnessed live in the bug repro: a 2024 level-1 Human
// Wizard (Evoker) with the Acolyte background — the Int/Wis/Cha pool.
const BG_POOL_CHARACTER = {
  ...cloneDeep(DEFAULT_FORM_DATA),
  id: 'bg-pool-probe-1',
  name: 'BgPoolProbe',
  rules: '2024',
  level: 1,
  alignment: 'True Neutral',
  race: { name: 'Human', subrace: { name: '' } },
  class: { name: 'Wizard', subclass: { name: 'Evoker' }, divineOrder: '', primalOrder: '' },
  background: 'Acolyte',
  feats: [],
  skillProficiencies: [],
};

function renderEditWizard(character = BG_POOL_CHARACTER) {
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

function goToStep(name) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(name) }));
}

// The panel's three selects render in host-choice order: Int, Wis, Cha.
function poolSelects() {
  return Array.from(document.querySelectorAll('.bg-ability-assignment select'));
}

function setPool(intValue, wisValue, chaValue) {
  const [intSel, wisSel, chaSel] = poolSelects();
  fireEvent.change(intSel, { target: { value: intValue } });
  fireEvent.change(wisSel, { target: { value: wisValue } });
  fireEvent.change(chaSel, { target: { value: chaValue } });
}

const OVER_CAUSE = 'Background ability points exceed the rules limit — fix highlighted steps';
const OVER_COPY = 'You have assigned 5 points to background abilities. The maximum is 3 (+2 and +1, or +1 to all three).';
const UNDER_COPY = 'You must assign at least 3 points to your background abilities (+2 and +1, or +1 to all three). Currently assigned: 0.';
const MAX2_COPY = 'No single ability can receive more than +2 from your background.';

async function openAbilityScores() {
  await screen.findByText('Step 2: Basic Information');
  goToStep('Ability Scores');
  await screen.findByText('Step 9: Ability Scores');
}

describe('CharacterCreationWizard — 2024 background pool gate', () => {
  it('legal default seed is silent; over/under-alloc pools warn and gate both Save controls; a legal pool re-arms and saves', async () => {
    const { onComplete } = renderEditWizard();
    await openAbilityScores();

    // 1. The hook's ranked default (+2/+1/+0 for Wizard) totals exactly 3:
    // no warnings, no gate — the belt never false-fires on a legal pool.
    await waitFor(() => expect(poolSelects().map((s) => s.value)).toEqual(['2', '1', '0']));
    expect(document.querySelectorAll('.bg-ability-warning')).toHaveLength(0);
    await waitFor(() => expect(saveButton()).toBeEnabled());

    // 2. Over-alloc (+2/+2/+1 = 5): the pinned warning renders and BOTH save
    // controls close with the background cause sentence.
    setPool('2', '2', '1');
    await waitFor(() => expect(document.querySelector('.bg-ability-warning')).toHaveTextContent(OVER_COPY));
    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(saveButton()).toHaveAttribute('title', OVER_CAUSE);

    // The footer tracks the SAME gate: last-step Save Changes mirrors it.
    goToStep('Special Actions');
    const footerSave = await screen.findByRole('button', { name: 'Save Changes' });
    expect(footerSave).toBeDisabled();
    expect(footerSave).toHaveAttribute('title', OVER_CAUSE);

    // 3. Under-alloc (+0/+0/+0): the pinned under-3 warning swaps in — still
    // gated (fixing neither face is not an escape hatch).
    goToStep('Ability Scores');
    await screen.findByText('Step 9: Ability Scores');
    setPool('0', '0', '0');
    await waitFor(() => expect(document.querySelector('.bg-ability-warning')).toHaveTextContent(UNDER_COPY));
    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(saveButton()).toHaveAttribute('title', OVER_CAUSE);

    // 4. Legal pool (+2/+1/+0): warnings retire, both controls re-arm, and
    // the save lane receives the legal increases byte-exact.
    setPool('2', '1', '0');
    await waitFor(() => expect(document.querySelectorAll('.bg-ability-warning')).toHaveLength(0));
    await waitFor(() => expect(saveButton()).toBeEnabled());
    goToStep('Special Actions');
    const armedFooterSave = await screen.findByRole('button', { name: 'Save Changes' });
    expect(armedFooterSave).toBeEnabled();
    fireEvent.click(saveButton());
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    const payload = onComplete.mock.calls[0][0];
    const increases = Object.fromEntries(
      payload.abilities.map((a) => [a.name, a.backgroundIncrease])
    );
    expect(increases).toMatchObject({ Intelligence: 2, Wisdom: 1, Charisma: 0 });
  });

  it('adoption leg: a stored single-bonus-above-2 draft (total exactly 3) warns and gates instead of adopting silently', async () => {
    // The selects clamp to 0-2, so a >2 single bonus is only reachable
    // through a stored `_background_abilities_*` draft — the exact residue
    // the bug file witnessed adopting silently at wizard entry.
    localStorage.setItem('_background_abilities_Acolyte', JSON.stringify({ Intelligence: 3, Wisdom: 0, Charisma: 0 }));

    renderEditWizard();
    await openAbilityScores();

    await waitFor(() => expect(document.querySelector('.bg-ability-warning')).toHaveTextContent(MAX2_COPY));
    expect(document.querySelectorAll('.bg-ability-warning')).toHaveLength(1);
    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(saveButton()).toHaveAttribute('title', OVER_CAUSE);
    // The card badge shows the adopted illegal increase honestly.
    expect(document.querySelector('.bg-ability-score .bg-ability-badge')).toHaveTextContent('Background: +3');
  });
});