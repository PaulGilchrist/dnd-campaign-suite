// P5-01 — the shared RollWhyNotes component: renders the builder's lines as
// quiet cited notes, and renders NOTHING for an absent/unknown surface (the
// builder's console refusal is the programming-error signal; the DOM stays
// clean — a stray surface never paints a fabricated rule).
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import RollWhyNotes from './RollWhyNotes.jsx';

afterEach(cleanup);

describe('RollWhyNotes', () => {
    it('renders the base rule line with its citation for an attack', () => {
        const { container } = render(<RollWhyNotes surface="attack" />);
        const notes = container.querySelector('.roll-why-notes');
        expect(notes).not.toBeNull();
        expect(notes.textContent).toContain('attack roll');
        expect(notes.textContent).toContain('Making an Attack');
        expect(container.querySelectorAll('.roll-why-line')).toHaveLength(1);
    });

    it('adds the mode line when the mode fired', () => {
        const { container } = render(<RollWhyNotes surface="save" mode="advantage" />);
        expect(container.querySelectorAll('.roll-why-line')).toHaveLength(2);
        expect(container.textContent).toContain('two d20s');
    });

    it('renders NOTHING when the surface is absent', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = render(<RollWhyNotes />);
        expect(container.querySelector('.roll-why-notes')).toBeNull();
        expect(container.textContent).toBe('');
        expect(err).not.toHaveBeenCalled();
    });

    it('renders NOTHING for an unknown surface — and the builder refuses loudly', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = render(<RollWhyNotes surface="damage" />);
        expect(container.querySelector('.roll-why-notes')).toBeNull();
        expect(err).toHaveBeenCalledTimes(1);
    });

    it('every line carries the book-open icon (the quiet citation idiom)', () => {
        const { container } = render(<RollWhyNotes surface="attack" mode="disadvantage" />);
        expect(container.querySelectorAll('.roll-why-line .fa-book-open')).toHaveLength(2);
        expect(screen.queryByRole('button')).toBeNull(); // quiet ink — no affordance to miss
    });
});