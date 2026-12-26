// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Quest row previews print the description as SANITIZED markdown via
// MarkdownPreview (the Notes-list pattern) while the edit modal keeps the raw
// source untouched — this file pins that single contrast. The 100-char clamp /
// Show-more toggle lane is owned by Quests.row-preview-toggle.test.jsx; the
// modal pre-populate lane is owned by Quests.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Quests from './Quests.jsx';

const mockUseQuestsManagement = vi.fn();

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: (campaignName, config) => mockUseQuestsManagement(campaignName, config),
}));

// Modal fields stubbed as raw textareas — the real MarkdownPreview rendering in
// the modal lane is owned by MarkdownPreview.test.jsx / sanitize.test.js; here
// we only need to prove Quests hands the description field the RAW source.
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

const MARKDOWN_DESCRIPTION = '**bold** text and [a link](https://example.com)';

function renderWithQuest(quest) {
  mockUseQuestsManagement.mockReturnValue({
    items: [quest],
    loading: false,
    loadItems: vi.fn(),
    saveItems: vi.fn().mockResolvedValue(undefined),
    deleteItem: vi.fn().mockResolvedValue(undefined),
  });
  return render(<Quests campaignName="test-campaign" isLocalhost />);
}

describe('Quests markdown description', () => {
  it('row preview renders sanitized markdown while the edit modal keeps the raw source', () => {
    const { container } = renderWithQuest({
      id: 'q-1',
      name: 'Markdown Quest',
      status: 'active',
      description: MARKDOWN_DESCRIPTION,
      rewards: '',
      notes: '',
    });

    // Row: markdown is rendered — the raw ** and []() syntax never appears
    // literally (the original QA bug printed it raw).
    const row = screen.getByRole('button', { name: 'Edit quest: Markdown Quest' });
    expect(row.textContent).not.toContain('**');
    expect(row.textContent).not.toContain('[a link](');
    // Bold + link become real elements with the correct href.
    const preview = container.querySelector('.quests-list-subtitle');
    expect(preview.querySelector('strong')).toHaveTextContent('bold');
    const anchor = preview.querySelector('a');
    expect(anchor).toHaveTextContent('a link');
    expect(anchor).toHaveAttribute('href', 'https://example.com');

    // Edit modal: the SAME description reaches the field as raw, unrendered source.
    fireEvent.click(row);
    expect(screen.getByTestId('field-quest-description')).toHaveValue(MARKDOWN_DESCRIPTION);
  });
});
