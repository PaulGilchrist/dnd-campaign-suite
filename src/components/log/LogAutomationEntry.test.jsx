// Owner law 2027-01-01: the log is human English — no code identifiers, in ANY
// casing, ever. The automation row's title is the leak point this file pins: a
// row WITHOUT a human-authored `name` shows its automationType HUMANIZED
// ('party_joined_initiative' -> 'Party Joined Initiative'), never the raw
// snake_case key; a row WITH an authored name keeps the authored name verbatim.
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';
import { AutomationEntry } from './LogAutomationEntry.jsx';

afterEach(cleanup);

describe('AutomationEntry title law', () => {
    it('a raw automationType renders as separated English words, never the key', () => {
        render(
            <AutomationEntry
                entry={{
                    id: 'a1', type: 'automation', automationType: 'party_joined_initiative',
                    description: 'Party joined initiative (13 members).', timestamp: Date.now(),
                }}
            />,
        );
        expect(screen.getByText('Party Joined Initiative')).toBeInTheDocument();
        expect(screen.queryByText('party_joined_initiative')).not.toBeInTheDocument();
    });

    it('a camelCase automationType also reads as words', () => {
        render(
            <AutomationEntry
                entry={{ id: 'a2', type: 'automation', automationType: 'manualTakeover', timestamp: Date.now() }}
            />,
        );
        expect(screen.getByText('Manual Takeover')).toBeInTheDocument();
    });

    it('a human-authored name wins verbatim', () => {
        render(
            <AutomationEntry
                entry={{
                    id: 'a3', type: 'automation', automationType: 'party_joined_initiative',
                    name: 'The party joins the fight', timestamp: Date.now(),
                }}
            />,
        );
        expect(screen.getByText('The party joins the fight')).toBeInTheDocument();
        expect(screen.queryByText('Party Joined Initiative')).not.toBeInTheDocument();
    });

    it('no name and no type falls back to the honest word "Automation"', () => {
        const { container } = render(<AutomationEntry entry={{ id: 'a4', type: 'automation', timestamp: Date.now() }} />);
        // The character column carries its own 'Automation' fallback too —
        // scope the pin to the title.
        expect(container.querySelector('.log-name')).toHaveTextContent('Automation');
        expect(container.querySelector('.log-name').textContent).not.toContain('_');
    });
});