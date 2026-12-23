// @maintained-by-ai 2026-11-28
// Base-render lane for StepsOfTheFeyTauntModal: chooser header title/featureName
// fallback, prompt copy, four step-card labels/descriptions, and mode-driven skip
// button labels — all rendered with uses available. Zero-uses gating is owned by
// noUses.test.jsx; skip/confirm seams by integration.test.jsx and the per-step
// lane files; the bewitchingMagic mode by bewitching.test.jsx.
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import StepsOfTheFeyTauntModal from './StepsOfTheFeyTauntModal.jsx';

const promptState = vi.hoisted(() => ({ n: 0 }));

// Honest savePrompt mock matching the REAL contract (savePrompt.js:105-145):
// createSaveListener(campaignName, config) => { promptId, promise } — the old
// stub flattened `...opts` into the return (fields the real service never
// returns) under a shared prompt-<targetName> id that latent-collides across
// listeners (fix#1426/#1431 family). Ids here are name-agnostic and unique
// per mint (mirrors utils.guid()); the promise routes event.detail BY its own
// promptId on a one-shot 'save-result' listener (savePrompt.js:121-131).
// This base-render lane never dispatches saves; the stub only isolates import.
vi.mock('../../../services/automation/common/savePrompt.js', () => ({
  // save-dismissed sweep (2026-11-05): components under test may now import the shared dismissal log helper.
  logSaveDismissed: vi.fn(() => Promise.resolve()),
  createSaveListener: vi.fn((_campaignName, _config) => {
    const promptId = `save-guid-${++promptState.n}`;
    const promise = new Promise((resolve) => {
      const handleSaveResult = (event) => {
        if (event.detail.promptId !== promptId) return;
        window.removeEventListener('save-result', handleSaveResult);
        resolve(event.detail);
      };
      window.addEventListener('save-result', handleSaveResult);
    });
    return { promptId, promise };
  }),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => []),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(),
}));

vi.mock('../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(() => Promise.resolve({ creatures: [] })),
    getTargetFromAttacker: vi.fn(() => null),
}));

const baseProps = {
    mode: 'normal',
    // Title differs from featureName so the fallback branch is distinguishable.
    title: 'Fey Shenanigans',
    targets: [
        { name: 'Goblin1', currentHp: 5, maxHp: 7 },
        { name: 'Orc1', currentHp: 12, maxHp: 15 },
    ],
    action: { name: 'Steps of the Fey', automation: { type: 'class_feature' } },
    playerStats: { name: 'FeyTrickster' },
    campaignName: 'test-campaign',
    saveDc: 14,
    featureName: 'Steps of the Fey',
    newCount: 3,
    onClose: vi.fn(),
};

function makeProps(overrides) {
    return { ...baseProps, ...(overrides || {}) };
}

const STEP_OPTIONS = [
    { key: 'refreshing', label: 'Refreshing Step', description: 'Gain 1d10 Temporary Hit Points.' },
    { key: 'taunting', label: 'Taunting Step', description: 'Creatures within 5 ft must make a WIS save or have Disadvantage on attack rolls against creatures other than you.' },
    { key: 'disappearing', label: 'Disappearing Step', description: 'You have the Invisible condition until the start of your next turn.' },
    { key: 'dreadful', label: 'Dreadful Step', description: 'Creatures within 5 ft must make a WIS save (DC 14) or take 2d10 Psychic damage.' },
];

describe('StepsOfTheFeyTauntModal - base chooser render', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('shows the title in the wand-icon header and falls back to featureName only when title is absent', () => {
        const { container, rerender } = render(<StepsOfTheFeyTauntModal {...makeProps()} />);
        const header = container.querySelector('.sp-header');
        expect(header).toHaveTextContent('Fey Shenanigans');
        // Proves the header renders title, not the featureName fallback.
        expect(header).not.toHaveTextContent('Steps of the Fey');
        expect(header.querySelector('.fa-solid.fa-wand-sparkles')).toBeInTheDocument();

        rerender(<StepsOfTheFeyTauntModal {...makeProps({ title: undefined })} />);
        expect(container.querySelector('.sp-header')).toHaveTextContent('Steps of the Fey');
    });

    it('renders the prompt with the interpolated name and exactly four step cards with exact labels and descriptions', () => {
        render(<StepsOfTheFeyTauntModal {...makeProps()} />);

        expect(screen.getByText(/Choose how you use/)).toHaveTextContent('Choose how you use Fey Shenanigans:');
        expect(screen.getAllByTestId(/step-option-/)).toHaveLength(4);

        for (const { key, label, description } of STEP_OPTIONS) {
            const card = within(screen.getByTestId(`step-option-${key}`));
            expect(card.getByText(label)).toBeInTheDocument();
            expect(card.getByText(description)).toBeInTheDocument();
        }
    });

    it.each([
        { mode: 'normal', title: 'Fey Shenanigans', expected: 'Skip', other: 'Misty Step only (free cast)', playerStats: { name: 'FeyTrickster' } },
        // S273: the step-chooser + free-cast exit are the 2024 Steps-of-the-Fey
        // economy — this label case pins the 2024 mistyEscape leg (rules '2024');
        // the 2014 mistyEscape leg renders the book-true invisibility+teleport
        // face instead (pinned in the S273 group below).
        { mode: 'mistyEscape', title: 'Fey Shenanigans', expected: 'Misty Step only (free cast)', other: 'Skip', playerStats: { name: 'FeyTrickster', rules: '2024' } },
        { mode: 'normal', title: 'Bewitching Magic', expected: 'Misty Step only (free cast)', other: 'Skip', playerStats: { name: 'FeyTrickster' } },
    ])('labels the exit button "$expected" for mode $mode with title "$title"', ({ mode, title, expected, other, playerStats }) => {
        render(<StepsOfTheFeyTauntModal {...makeProps({ mode, title, playerStats })} />);
        expect(screen.getByRole('button', { name: expected })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: other })).toBeNull();
    });

    it('marks cards clickable with uses available and disabled at zero uses, with zero inline styles in the chooser', () => {
        // fix#313 recipe pin: renderChoiceStep styles via scoped classes only
        // (the old inline styles migrated to StepsOfTheFeyTauntModal.css); the
        // hasUses dimming state rides the .disabled modifier class, never a
        // style attribute. Scoped to the chooser body on purpose — the
        // disappearing/refreshing confirm views (:538/:558) still carry inline
        // styles and belong to their own step lanes.
        const { rerender } = render(<StepsOfTheFeyTauntModal {...makeProps()} />);

        let cards = screen.getAllByTestId(/step-option-/);
        expect(cards).toHaveLength(4);
        for (const card of cards) {
            expect(card).toHaveClass('clickable');
            expect(card).not.toHaveClass('disabled');
        }
        // Uses available: no-uses note absent; zero inline styles in the body.
        expect(document.querySelector('.fey-taunt-no-uses')).toBeNull();
        expect(document.querySelectorAll('.sp-body [style]')).toHaveLength(0);

        // Zero-uses state: cards gain .disabled, lose .clickable, note appears
        // — still zero inline styles.
        rerender(<StepsOfTheFeyTauntModal {...makeProps({ newCount: 0 })} />);
        cards = screen.getAllByTestId(/step-option-/);
        for (const card of cards) {
            expect(card).toHaveClass('disabled');
            expect(card).not.toHaveClass('clickable');
        }
        expect(document.querySelector('.fey-taunt-no-uses')).toBeTruthy();
        expect(document.querySelectorAll('.sp-body [style]')).toHaveLength(0);
    });
});

describe('StepsOfTheFeyTauntModal - 2014 Misty Escape book-true face (S273)', () => {
    // The 2014 book's Misty Escape (two mirrors verbatim — sage5e.wikidot.com/
    // subclass:the-archfey + dnd5e.wikidot.com/warlock:archfey): "When you take
    // damage, you can use your reaction to turn invisible and teleport up to 60
    // feet to an unoccupied space you can see. You remain invisible until the
    // start of your next turn or until you attack or cast a spell." — NO save,
    // NO damage rider, NO step options. The B2-9 ruleset gate (the same idiom
    // S265 landed in mistyEscapeHandler.js) splits the lanes: 2014 gets this
    // face; 2024 keeps the four-step chooser (the Steps-of-the-Fey economy).
    const mistyEscapeProps = {
        mode: 'mistyEscape',
        title: 'Misty Step',
        featureName: 'Misty Escape',
        action: { name: 'Misty Escape', automation: { type: 'misty_escape' } },
        // rules absent → '5e' (rulesFactory.js:27 app-wide canonical).
        playerStats: { name: 'FeyTrickster' },
        newCount: 1,
        // The S265 2014-leg shape: the handler owns the spend (null key).
        freeCastCountKey: null,
    };

    it('renders the book-true face — invisibility + 60-ft teleport copy and a single Vanish action, with no chooser, no free-cast exit, and no Cancel', () => {
        const { container } = render(<StepsOfTheFeyTauntModal {...makeProps(mistyEscapeProps)} />);

        // Book-true header: the feature name, not the handler's 2024-framed title.
        const header = container.querySelector('.sp-header');
        expect(header).toHaveTextContent('Misty Escape');
        expect(header).not.toHaveTextContent('Misty Step');

        // No 2024 chooser machinery.
        expect(screen.queryAllByTestId(/step-option-/)).toHaveLength(0);
        expect(screen.queryByText(/Choose how you use/)).toBeNull();
        expect(screen.queryByRole('button', { name: 'Misty Step only (free cast)' })).toBeNull();
        // No decline face — the handler spent the use at activation (S265), so
        // a Cancel would strand the spent use with no effect.
        expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

        // Book-true copy + the single action.
        expect(screen.getByText('Turn invisible and teleport up to 60 feet to an unoccupied space you can see. You remain invisible until the start of your next turn or until you attack or cast a spell.')).toBeInTheDocument();
        expect(screen.getByTestId('misty-escape-5e-btn')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Vanish/ })).toBeEnabled();
    });

    it('keeps the four-step chooser for the 2024 leg (rules "2024") — no book-true face', () => {
        render(<StepsOfTheFeyTauntModal {...makeProps({ ...mistyEscapeProps, playerStats: { name: 'FeyTrickster', rules: '2024' } })} />);

        expect(screen.getAllByTestId(/step-option-/)).toHaveLength(4);
        expect(screen.getByRole('button', { name: 'Misty Step only (free cast)' })).toBeInTheDocument();
        expect(screen.queryByTestId('misty-escape-5e-btn')).toBeNull();
    });
});
