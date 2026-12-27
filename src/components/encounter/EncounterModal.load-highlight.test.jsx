// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:55:31
/* Lane: Load-modal row pre-highlight for the starter-checklist "Join <wave>"
 * deep link (backlog 2026-12-05, run AT) — the builder hands EncounterModal
 * the step's exact wave name via `highlightName`; the matching row gains
 * .encounter-list-item--highlighted and is scrolled into view, so loading it
 * is ONE click on that row. Owned here (modal DOM): highlight class placement
 * on EXACTLY the named row (siblings untouched), the scroll target being the
 * highlighted row itself, and the honest face for both no-name and stale-name
 * (no match → no highlight, no scroll, no error). Builder-side signal
 * threading + toolbar no-bleed live in EncounterBuilder.auto-open-load.test.jsx;
 * the closed-modal render gate lives in EncounterModal.test.jsx. */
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

    it('highlights EXACTLY the named row, scrolls THAT row into view, and keeps it one-click loadable', () => {
        render(<EncounterModal {...createProps({ highlightName: 'Dungeon Wave 2' })} />);

        const target = rowFor('Dungeon Wave 2');
        expect(target).toHaveClass('encounter-list-item--highlighted');
        expect(rowFor('Dungeon Wave 1')).not.toHaveClass('encounter-list-item--highlighted');
        expect(rowFor('Dungeon Wave 3')).not.toHaveClass('encounter-list-item--highlighted');
        // The scroll lane targets the highlighted row itself — not a sibling.
        expect(scrollSpy).toHaveBeenCalledTimes(1);
        expect(scrollSpy.mock.contexts[0]).toBe(target);
        // The highlighted row's Load button stays a normal one-click lane.
        expect(screen.getByRole('button', { name: 'Load "Dungeon Wave 2"' })).toBeEnabled();
    });

    it.each([
        [undefined, 'no highlightName (plain toolbar Load)'],
        ['Dungeon Wave 9', 'a stale highlightName whose row no longer exists'],
    ])('honest face — %s: no row highlighted, no scroll, no error', (highlightName) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<EncounterModal {...createProps({ highlightName })} />);

        WAVES.forEach((enc) => {
            expect(rowFor(enc.name)).not.toHaveClass('encounter-list-item--highlighted');
        });
        expect(scrollSpy).not.toHaveBeenCalled();
        expect(errorSpy).not.toHaveBeenCalled();
        errorSpy.mockRestore();
    });
});
