// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-05
/* Lane: Load-modal row pre-highlight for the starter-checklist "Join <wave>"
 * deep link (backlog 2026-12-05, run AT) — the builder hands EncounterModal
 * the step's exact wave name via `highlightName`; the matching row gains
 * .encounter-list-item--highlighted and is scrolled into view, so loading it
 * is ONE click on that row. Owned here (modal DOM): highlight class placement,
 * sibling unaffected, scrollIntoView fires, missing-row honest face (no match
 * → no highlight, no error), and no-highlight default. Builder-side signal
 * threading + toolbar no-bleed live in EncounterBuilder.auto-open-load.test.jsx. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

vi.mock('../common/MarkdownPreview.jsx', () => ({
    default: ({ text }) => <div data-testid="markdown-preview">{text}</div>,
}));

const WAVES = [
    { name: 'Dungeon Wave 1', effectiveXP: 100 },
    { name: 'Dungeon Wave 2', effectiveXP: 200 },
    { name: 'Dungeon Wave 3', effectiveXP: 300 },
];

const createProps = (overrides = {}) => ({
    isOpen: true,
    onClose: vi.fn(),
    mode: 'load',
    onSave: vi.fn(),
    onLoad: vi.fn(),
    onDelete: vi.fn(),
    onRename: vi.fn(),
    encounters: WAVES,
    loading: false,
    ...overrides,
});

const rowFor = (name) =>
    screen.getByRole('button', { name: `Load "${name}"` }).closest('li');

describe('EncounterModal — deep-link highlight of the named load row', () => {
    let scrollSpy;

    beforeEach(() => {
        // jsdom has no scrollIntoView; stub it so the scroll lane can run and
        // be observed (Initiative test-family precedent).
        scrollSpy = vi.fn();
        Element.prototype.scrollIntoView = scrollSpy;
    });

    afterEach(() => {
        delete Element.prototype.scrollIntoView;
    });

    it('highlights EXACTLY the named row and scrolls it into view', () => {
        render(<EncounterModal {...createProps({ highlightName: 'Dungeon Wave 2' })} />);

        expect(rowFor('Dungeon Wave 2')).toHaveClass('encounter-list-item--highlighted');
        expect(rowFor('Dungeon Wave 1')).not.toHaveClass('encounter-list-item--highlighted');
        expect(rowFor('Dungeon Wave 3')).not.toHaveClass('encounter-list-item--highlighted');
        expect(scrollSpy).toHaveBeenCalled();
        // The highlighted row's Load button stays a normal one-click lane.
        expect(screen.getByRole('button', { name: 'Load "Dungeon Wave 2"' })).toBeEnabled();
    });

    it('no highlightName (plain toolbar Load) — every row renders un-highlighted', () => {
        render(<EncounterModal {...createProps()} />);

        WAVES.forEach((enc) => {
            expect(rowFor(enc.name)).not.toHaveClass('encounter-list-item--highlighted');
        });
        expect(scrollSpy).not.toHaveBeenCalled();
    });

    it('a named row that no longer exists opens honestly: no highlight, no scroll, no error', () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<EncounterModal {...createProps({ highlightName: 'Dungeon Wave 9' })} />);

        WAVES.forEach((enc) => {
            expect(rowFor(enc.name)).not.toHaveClass('encounter-list-item--highlighted');
        });
        expect(scrollSpy).not.toHaveBeenCalled();
        expect(errorSpy).not.toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    it('a closed modal renders nothing and never throws with a pending highlight', () => {
        render(<EncounterModal {...createProps({ isOpen: false, highlightName: 'Dungeon Wave 1' })} />);
        expect(screen.queryByRole('button', { name: 'Load "Dungeon Wave 1"' })).not.toBeInTheDocument();
        expect(scrollSpy).not.toHaveBeenCalled();
    });
});
