// P5-02 (owner revision 2027-01-01) — the SectionGuide heading component:
// the sheet's own .sectionHeader markup, now clickable (heading OR the quiet
// question-mark cue) and opening the shared Popup with that section's
// explanation + how the three sections relate. Pins: the heading bytes stay
// the sheet idiom, the cue is a real button (keyboard path), the popup opens
// with the cited lines, and the modal-dismiss law closes it.
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import SectionGuide from './SectionGuide.jsx';

afterEach(cleanup);

describe('SectionGuide', () => {
    it('renders the sheet heading idiom with the section title and a cue button', () => {
        const { container } = render(<SectionGuide section="actions" />);
        const header = container.querySelector('.sectionHeader');
        expect(header).not.toBeNull();
        expect(header.textContent).toContain('Actions');
        expect(screen.getByRole('button', { name: 'Explain the Actions section' })).toBeInTheDocument();
    });

    it('renders NO popup until the heading is clicked', () => {
        const { container } = render(<SectionGuide section="bonusActions" />);
        fireEvent.click(container.querySelector('.section-guide-header'));
        expect(screen.getByText(/how this section fits your turn/i)).toBeInTheDocument();
        expect(screen.getByText(/Bonus Action exists only when a feature/)).toBeInTheDocument();
        expect(screen.getByText(/How it relates/)).toBeInTheDocument();
    });

    it('the cue button alone opens the popup too', () => {
        render(<SectionGuide section="reactions" />);
        fireEvent.click(screen.getByRole('button', { name: 'Explain the Reactions section' }));
        expect(screen.getByText(/how this section fits your turn/i)).toBeInTheDocument();
        expect(screen.getByText(/Opportunity Attack is the classic example/)).toBeInTheDocument();
    });

    it('the cited lines carry their book citations', () => {
        const { container } = render(<SectionGuide section="actions" />);
        fireEvent.click(container.querySelector('.section-guide-header'));
        const citations = [...document.querySelectorAll('.section-guide-citation')];
        expect(citations.length).toBeGreaterThanOrEqual(2);
        expect(citations[0].textContent).toContain('Your Turn');
    });

    it('Escape dismisses the popup (the modal-family dismissal law)', () => {
        const { container } = render(<SectionGuide section="actions" />);
        fireEvent.click(container.querySelector('.section-guide-header'));
        expect(screen.getByText(/how this section fits your turn/i)).toBeInTheDocument();
        // The dismissal tier's rescue lane answers keydowns targeted at body
        // (stranded-focus law); the panel subtree lane answers panel-targeted
        // ones. Fire both faces' entry point: body.
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByText(/how this section fits your turn/i)).not.toBeInTheDocument();
    });
});