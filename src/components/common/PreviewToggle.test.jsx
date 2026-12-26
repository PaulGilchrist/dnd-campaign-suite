// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PreviewToggle from './PreviewToggle.jsx';

// jsdom does not apply imported CSS, so display:none visibility cannot be
// asserted with toBeVisible(). The --hidden modifier classes below are this
// component's visibility contract with PreviewToggle.css; they are asserted
// only through these helpers so the class names live in exactly one place.
function expectEditMode() {
    expect(screen.getByRole('textbox')).not.toHaveClass('preview-toggle-textarea--hidden');
    expect(document.querySelector('.preview-toggle-preview')).toHaveClass('preview-toggle-preview--hidden');
    const button = screen.getByRole('button', { name: 'Switch to preview mode' });
    expect(button).toHaveTextContent('Preview');
}

function expectPreviewMode() {
    expect(screen.getByRole('textbox')).toHaveClass('preview-toggle-textarea--hidden');
    expect(document.querySelector('.preview-toggle-preview')).not.toHaveClass('preview-toggle-preview--hidden');
    const button = screen.getByRole('button', { name: 'Switch to edit mode' });
    expect(button).toHaveTextContent('Edit');
}

function toggleButton() {
    return screen.getByRole('button', { name: /switch to (preview|edit) mode/i });
}

describe('PreviewToggle', () => {
    it('starts in edit mode with the current value in a textarea, defaulting to 4 rows', () => {
        render(<PreviewToggle value="Hello world" onChange={() => {}} />);
        expect(screen.getByRole('textbox')).toHaveValue('Hello world');
        expect(screen.getByRole('textbox')).toHaveAttribute('rows', '4');
        expectEditMode();
    });

    it('forwards rows, className and placeholder to the textarea', () => {
        render(
            <PreviewToggle value="" onChange={() => {}} rows={8} className="custom-class" placeholder="Enter text..." />
        );
        const textarea = screen.getByRole('textbox');
        expect(textarea).toHaveAttribute('rows', '8');
        expect(textarea).toHaveClass('preview-toggle-textarea', 'custom-class');
        expect(textarea).toHaveAttribute('placeholder', 'Enter text...');
    });

    it('associates the label with the textarea when provided', () => {
        render(<PreviewToggle value="" onChange={() => {}} id="my-id" label="Description" />);
        // getByLabelText verifies the label<->textarea pairing without
        // depending on the label's class name or the for attribute directly.
        expect(screen.getByLabelText('Description')).toBe(screen.getByRole('textbox'));
    });

    it('never submits an enclosing form when the toggle is clicked', () => {
        const handleSubmit = vi.fn();
        render(
            <form onSubmit={handleSubmit}>
                <PreviewToggle value="" onChange={() => {}} />
            </form>
        );
        fireEvent.click(toggleButton());
        expect(handleSubmit).not.toHaveBeenCalled();
    });

    it('switches between edit and preview modes without firing onChange', () => {
        const handleChange = vi.fn();
        render(<PreviewToggle value="**bold text**" onChange={handleChange} />);

        expectEditMode();

        fireEvent.click(toggleButton());
        expectPreviewMode();

        fireEvent.click(toggleButton());
        expectEditMode();

        // Toggling is view-only: it must never mutate the value (no spurious
        // autosaves in the Notes/Settlements editors that host it).
        expect(handleChange).not.toHaveBeenCalled();
    });

    it('calls onChange with the new value when the textarea is edited', () => {
        const handleChange = vi.fn();
        render(<PreviewToggle value="initial" onChange={handleChange} />);
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'updated' } });
        expect(handleChange).toHaveBeenCalledWith('updated');
    });

    it('previews the latest value rendered as HTML after an edit', () => {
        // Controlled-component flow: onChange -> parent state -> rerender, so
        // the preview must reflect the CURRENT value, not the one at mount.
        // Markdown conversion/sanitization themselves live in
        // MarkdownPreview.test.jsx and sanitize.test.js; this verifies only
        // that the toggle wires the latest value into the preview.
        const handleChange = vi.fn();
        const view = render(<PreviewToggle value="first" onChange={handleChange} />);
        fireEvent.change(screen.getByRole('textbox'), { target: { value: '**bold**' } });
        view.rerender(<PreviewToggle value="**bold**" onChange={handleChange} />);

        fireEvent.click(toggleButton());

        const preview = document.querySelector('.preview-toggle-preview');
        // Rendered, not literal: emphasis becomes a semantic element and the
        // markdown syntax characters are gone; the stale mount value is gone.
        expect(preview.querySelector('strong')).toHaveTextContent('bold');
        expect(preview.textContent).not.toContain('**');
        expect(preview).not.toHaveTextContent('first');
    });

    it('applies minHeight to both panes only when provided', () => {
        const { rerender } = render(<PreviewToggle value="" onChange={() => {}} />);
        expect(screen.getByRole('textbox')).not.toHaveAttribute('style');

        rerender(<PreviewToggle value="text" onChange={() => {}} minHeight="200px" />);
        // Both panes share the height so switching modes does not jump.
        expect(screen.getByRole('textbox')).toHaveStyle({ minHeight: '200px' });
        expect(document.querySelector('.preview-toggle-preview')).toHaveStyle({ minHeight: '200px' });
    });

    // autofocus passthrough (2026-12-05 planner-dismiss backlog): the
    // Notes editor's first field takes focus on open so the
    // useModalDismiss Escape lanes have an in-panel target (the live leg
    // caught Escape dead when focus stayed on the toolbar button).
    it('focuses the textarea on mount when autoFocus is passed', () => {
        render(<PreviewToggle value="" onChange={() => {}} autoFocus />);
        expect(document.activeElement).toBe(screen.getByRole('textbox'));
    });
});
