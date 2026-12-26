// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Ruleset-switch guard wiring (roadmap Item 2) through the REAL wizard tree —
 * CREATE mode. Boundaries of the family: the keep/drop CLASSIFICATION matrix
 * is pinned in services/character/rulesetSwitchPreview.test.js, the modal's
 * capped-row fold in RulesetSwitchConfirmModal.capped-rows.test.jsx, and the
 * EDIT-mode lane in CharacterCreationWizard.edit-ruleset-switch.test.jsx.
 *
 * Pinned here is only the wizard seam, in two contracts:
 *  1. the ruleset card applies straight through on a fresh draft and is a
 *     true no-op when already selected — nothing async may fire behind it;
 *  2. a switch with selections arms the confirm modal naming live rows (built
 *     by the real classifier over real public/data JSON served through the
 *     fetch stub); Cancel mutates nothing — the re-armed preview is identical
 *     and the ticked feats survive — while Confirm applies the previewed
 *     keep/drop ledger, verified where the data actually surfaces: the 2024
 *     Feats step shows the kept feat ticked and the level-gated drop unchecked.
 *
 * Boundaries mocked exactly like CharacterCreationWizard.integration.test.jsx
 * (useWizardData fixture); everything below the click stays real.
 */
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CharacterCreationWizard from './CharacterCreationWizard.jsx';

import realSpells2024 from '../../../public/data/2024/spells.json';
import realSpells5e from '../../../public/data/spells.json';
import realFeats2024 from '../../../public/data/2024/feats.json';
import realFeats5e from '../../../public/data/feats.json';
import realClasses2024 from '../../../public/data/2024/classes.json';
import realClasses5e from '../../../public/data/classes.json';
import realBackgrounds2024 from '../../../public/data/2024/backgrounds.json';
import realRulesValidation from '../../../public/data/rules-validation.json';
import realRulesValidation2024 from '../../../public/data/2024/rules-validation.json';
import realRaces5e from '../../../public/data/races.json';
import realRaces2024 from '../../../public/data/2024/races.json';

vi.mock('../../hooks/wizard/useWizardData.js', () => {
  const FIXTURE = {
    backgrounds: [{ index: 'soldier', name: 'Soldier' }],
    racesData: [
      { name: 'Human', subraces: [], speed: 30, size: 'Medium', languages: ['Common'] },
      { name: 'Elf', subraces: ['High Elf'], speed: 30, size: 'Medium', languages: ['Elvish'] },
    ],
    allRacesData: [{ name: 'Human' }, { name: 'Elf' }],
    classSubtypes: [{ className: 'Fighter', subtypes: [] }],
    allClassesData: [{ name: 'Fighter' }],
    feats: [{ index: 'actor', name: 'Actor' }, { index: 'mobile', name: 'Mobile' }, { index: 'alert', name: 'Alert' }],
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

// Real ruleset data through the shared dataLoader's fetch lane, so the
// classification under test runs over the same bytes the app ships.
const REAL_DATA = {
  '/data/2024/spells.json': realSpells2024,
  '/data/spells.json': realSpells5e,
  '/data/2024/feats.json': realFeats2024,
  '/data/feats.json': realFeats5e,
  '/data/2024/classes.json': realClasses2024,
  '/data/classes.json': realClasses5e,
  '/data/2024/backgrounds.json': realBackgrounds2024,
  '/data/rules-validation.json': realRulesValidation,
  '/data/2024/rules-validation.json': realRulesValidation2024,
  // getFeatLimits' Versatile-race lane (2024 Human Origin-feat slot at
  // level 1) reads the shipped races too.
  '/data/races.json': realRaces5e,
  '/data/2024/races.json': realRaces2024,
  '/data/alignments.json': ['Lawful Good', 'True Neutral', 'Chaotic Evil'],
};

beforeEach(() => {
  global.fetch = vi.fn((path) => jsonResponse(REAL_DATA[path] ?? []));
});

function renderWizard() {
  render(
    <CharacterCreationWizard
      onComplete={vi.fn()}
      onCancel={vi.fn()}
      allClasses={[]}
      characterData={null}
      isEditing={false}
      campaignName="test-campaign"
      existingCharacters={[]}
    />
  );
}

const next = () => screen.getByRole('button', { name: 'Next' });
const previous = () => screen.getByRole('button', { name: 'Previous' });

async function clickNextWhenEnabled() {
  await waitFor(() => expect(next()).toBeEnabled());
  fireEvent.click(next());
}

// 5e create flow: nothing selected yet — the ruleset card applies directly
// (no choices can vanish, no modal arms), then a name unlocks the walk to
// the Feats step (canonical step 8 on the 5e ladder, displayed as "Step 7" —
// 5e skips Background).
async function walkToFeats5e() {
  renderWizard();
  fireEvent.click(screen.getByTestId('rules-option-5e'));
  await screen.findByText('Step 2: Basic Information');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Aragorn' } });
  await clickNextWhenEnabled(); // → Race
  await clickNextWhenEnabled(); // → Subrace
  await clickNextWhenEnabled(); // → Class (5e walk skips Background)
  await clickNextWhenEnabled(); // → Subclass
  await clickNextWhenEnabled(); // → Feats
  await screen.findByText('Step 7: Feats');
}

// Feats→Subclass→Class→Subrace→Race→Basic→Ruleset: six Previous clicks land
// back on the ruleset step from either Feats step.
function backToRulesetStep() {
  for (let i = 0; i < 6; i += 1) {
    fireEvent.click(previous());
  }
}

function featItem(name) {
  return Array.from(document.querySelectorAll('.feat-item'))
    .find(el => el.querySelector('.list-item-name')?.textContent.includes(name));
}

function tickFeat(name) {
  fireEvent.click(featItem(name).querySelector('.list-item-checkbox'));
}

const featIsTicked = (name) => Boolean(featItem(name)?.querySelector('.list-item-checkbox.checked'));

describe('CharacterCreationWizard — ruleset-switch confirm guard (create mode)', () => {
  it('ruleset card lanes: a fresh draft commits straight through (no modal), re-clicking the already-selected card is a no-op', async () => {
    renderWizard();
    // Fresh draft: no choice can vanish, so the card applies directly.
    fireEvent.click(screen.getByTestId('rules-option-5e'));
    await screen.findByText('Step 2: Basic Information');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Already-selected card: the guard must return synchronously. Flush the
    // event loop so a removed guard cannot slip past a synchronous check —
    // without it, the empty draft would silently commit a few microtasks
    // later (no modal, but a jump to Step 2).
    fireEvent.click(previous());
    await screen.findByText('Select Rules System');
    fireEvent.click(screen.getByTestId('rules-option-5e'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Select Rules System')).toBeInTheDocument();
    expect(screen.getByTestId('rules-option-5e')).toHaveClass('selected');
  });

  it('the switch guard end-to-end: an honest data-derived ledger preview, inert Cancel, and Confirm that applies exactly the previewed ledger', async () => {
    await walkToFeats5e();
    tickFeat('Actor');
    tickFeat('Mobile');
    tickFeat('Alert');

    backToRulesetStep();
    await screen.findByText('Select Rules System');
    fireEvent.click(screen.getByTestId('rules-option-2024'));

    // Preview: byte-honest, data-derived copy over the shipped 2024 data —
    // Alert has no prerequisite → kept; Actor is level-4 gated on a level-1
    // draft and Mobile was retired from the 2024 data → both named removed.
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Switch to 2024 Rules?');
    expect(dialog).toHaveTextContent('1 kept, 2 removed');
    expect(dialog.textContent).toContain('Alert');
    expect(dialog.textContent).toContain('Actor');
    expect(dialog.textContent).toContain('not in the 2024 Rules feat data');
    expect(screen.getByRole('button', { name: 'Yes, switch ruleset' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    // Still on the ruleset step underneath: nothing has mutated yet.
    expect(screen.getByText('Select Rules System')).toBeInTheDocument();

    // Cancel closes inertly: ruleset is still 5e (the Background sidebar tab
    // only exists under 2024) and the ticked feat survived the aborted switch.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Select Rules System')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Background/ })).not.toBeInTheDocument();
    for (let i = 0; i < 6; i += 1) {
      await clickNextWhenEnabled();
    }
    await screen.findByText('Step 7: Feats');
    expect(featIsTicked('Actor')).toBe(true);

    // Re-arm and Confirm: the re-armed preview is byte-identical (Cancel left
    // the draft untouched), and its ledger is the state — Alert (no prereq)
    // survives ticked; Actor exists in the 2024 list but its level-4 gate
    // dropped it, so it renders UNticked; Mobile is absent from the 2024 feat
    // data, which is exactly why the ledger named it removed.
    backToRulesetStep();
    await screen.findByText('Select Rules System');
    fireEvent.click(screen.getByTestId('rules-option-2024'));
    const confirmDialog = await screen.findByRole('dialog');
    expect(confirmDialog).toHaveTextContent('1 kept, 2 removed');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Yes, switch ruleset' }));

    // Lands on Basic Information with the ruleset flipped (Background tab now
    // part of the 2024 walk), the pre-existing draft name preserved, no dialog.
    await screen.findByText('Step 2: Basic Information');
    expect(screen.getByDisplayValue('Aragorn')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Background/ })).toBeInTheDocument();

    // Walk the 2024 flow (Race→Subrace→Background→Class→Subclass→Feats).
    await clickNextWhenEnabled(); // → Race
    await clickNextWhenEnabled(); // → Subrace
    await clickNextWhenEnabled(); // → Background
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'Soldier' } });
    await clickNextWhenEnabled(); // → Class
    await clickNextWhenEnabled(); // → Subclass
    await clickNextWhenEnabled(); // → Feats
    await screen.findByText('Step 8: Feats');

    expect(featIsTicked('Alert')).toBe(true);
    expect(featIsTicked('Actor')).toBe(false);
  });
});