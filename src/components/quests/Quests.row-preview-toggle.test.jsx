// @maintained-by-ai 2026-12-02
// QA backlog 2026-12-02 run T: GM planner rows hard-truncated descriptions
// at 100 chars with a bare '...' and NO Show-more affordance (the Edit modal
// was the only way to read the rest). Rows over the 100-char threshold now
// earn the player board's QuestBoardCard toggle: `… Show more` ⇄ `Show less`,
// per-row, revealing the FULL description in the row; the clamp breaks at a
// word boundary so no preview splits a word mid-letter.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Quests from './Quests.jsx';

const mockUseQuestsManagement = vi.fn();

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: (campaignName, config) => mockUseQuestsManagement(campaignName, config),
}));

// Modal fields stubbed as raw textareas — the editor lane is owned by
// Quests.test.jsx / Quests.preview-markdown.test.jsx.
vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange, placeholder, label }) => (
    <div data-testid={`preview-toggle-${id}`}>
      <label>{label}</label>
      <textarea
        data-testid={`field-${id}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  ),
}));

// ~165 chars of single-space vocabulary words plus a unique tail marker that
// lives far past the 100-char clamp — presence/absence of the marker proves
// clamp vs full text.
const VOCAB = new Set(['lorem', 'ipsum', 'dolor', 'sit', 'amet']);
const longDescription = (tail) =>
  `${'lorem ipsum dolor sit amet '.repeat(6)}UNIQUE-${tail}`;

const quest = (name, description) => ({
  id: `q-${name}`,
  name,
  status: 'active',
  description,
  rewards: '',
  notes: '',
});

function renderWithQuests(quests) {
  mockUseQuestsManagement.mockReturnValue({
    items: quests,
    loading: false,
    loadItems: vi.fn(),
    saveItems: vi.fn().mockResolvedValue(undefined),
    deleteItem: vi.fn().mockResolvedValue(undefined),
  });
  return render(<Quests campaignName="test-campaign" isLocalhost />);
}

const rowFor = (name) => screen.getByRole('button', { name: `Edit quest: ${name}` });
const previewIn = (row) => row.querySelector('.quests-list-subtitle');

describe('Quests planner row Show more / Show less toggle', () => {
  it('long description renders a word-boundary clamp ending in … plus a Show more toggle', () => {
    renderWithQuests([quest('Long One', longDescription('ONE'))]);

    const row = rowFor('Long One');
    const text = previewIn(row).textContent.trim();
    // Clamped: the tail past 100 chars is not in the collapsed preview.
    expect(text).not.toContain('UNIQUE-ONE');
    expect(text.endsWith('…')).toBe(true);
    // Word-boundary break: every surviving token is a whole vocabulary word
    // (the old substring(0,100) left a partial 'si'/'amet' fragment).
    expect(text.replace(/…$/, '').split(/\s+/).every(w => VOCAB.has(w))).toBe(true);

    const toggle = within(row).getByRole('button', { name: 'Show more' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('Show more reveals the FULL description and flips to Show less; Show less re-clamps', () => {
    renderWithQuests([quest('Long One', longDescription('ONE'))]);

    const row = rowFor('Long One');
    fireEvent.click(within(row).getByRole('button', { name: 'Show more' }));

    const preview = previewIn(row);
    expect(preview.textContent).toContain('UNIQUE-ONE');
    expect(preview).toHaveClass('quests-list-subtitle--expanded');
    expect(within(row).getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(within(row).getByRole('button', { name: 'Show less' }));
    expect(previewIn(row).textContent).not.toContain('UNIQUE-ONE');
    expect(previewIn(row)).not.toHaveClass('quests-list-subtitle--expanded');
    expect(within(row).getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('the toggle is per-row: expanding one row leaves every other row clamped', () => {
    renderWithQuests([
      quest('Long One', longDescription('ONE')),
      quest('Long Two', longDescription('TWO')),
    ]);

    const rowOne = rowFor('Long One');
    const rowTwo = rowFor('Long Two');
    fireEvent.click(within(rowOne).getByRole('button', { name: 'Show more' }));

    expect(previewIn(rowOne).textContent).toContain('UNIQUE-ONE');
    expect(within(rowOne).getByRole('button', { name: 'Show less' })).toBeInTheDocument();
    // Row Two untouched: still clamped, its tail hidden, still Show more.
    expect(previewIn(rowTwo).textContent).not.toContain('UNIQUE-TWO');
    expect(previewIn(rowTwo)).not.toHaveClass('quests-list-subtitle--expanded');
    expect(within(rowTwo).getByRole('button', { name: 'Show more' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('short descriptions (at or under 100 chars) render full text and no toggle', () => {
    const atThreshold = 'a'.repeat(100);
    renderWithQuests([
      quest('Short One', 'A brief hook.'),
      quest('Exact Hundred', atThreshold),
    ]);

    for (const name of ['Short One', 'Exact Hundred']) {
      const row = rowFor(name);
      expect(within(row).queryByRole('button', { name: /Show (more|less)/ })).not.toBeInTheDocument();
    }
    expect(previewIn(rowFor('Short One')).textContent.trim()).toBe('A brief hook.');
    expect(previewIn(rowFor('Exact Hundred')).textContent.trim()).toBe(atThreshold);
  });

  it('toggle clicks never open the editor; row clicks still do (actions unchanged)', () => {
    renderWithQuests([quest('Long One', longDescription('ONE'))]);

    const row = rowFor('Long One');
    fireEvent.click(within(row).getByRole('button', { name: 'Show more' }));
    expect(screen.queryByText('Edit Quest')).not.toBeInTheDocument();

    fireEvent.click(within(row).getByRole('button', { name: 'Show less' }));
    expect(screen.queryByText('Edit Quest')).not.toBeInTheDocument();

    // The row's own open-editor action is untouched.
    fireEvent.click(row);
    expect(screen.getByText('Edit Quest')).toBeInTheDocument();
  });
});
