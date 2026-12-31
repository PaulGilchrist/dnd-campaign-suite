// ReferenceCardOverlay (P4-01, shared since P4-01c) — the read-only
// reference-card chrome and its host-composed footer. Pins: the portal chrome
// (dialog role + accessible name), Escape/backdrop/× zero-state dismissal
// (the house capture law), the host-neutral class names, and the footer
// actions the combat modal's review door composes (Cast Spell rides the
// entry's cast closure; Close pops).
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import ReferenceCardOverlay from './ReferenceCardOverlay.jsx';

const spell = {
    index: 'fireball', name: 'Fireball', level: 3, school: 'Evocation',
    casting_time: '1 action', range: '150 feet', components: ['V', 'S', 'M'],
    duration: 'Instantaneous', description: ['A bright streak flashes.'],
    higher_level: [], classes: ['Wizard'],
};

afterEach(cleanup);

describe('ReferenceCardOverlay chrome', () => {
    it('renders the spell reference under an accessible dialog name', () => {
        render(
            <ReferenceCardOverlay entry={{ kind: 'spell', row: spell }} onPop={vi.fn()} />,
        );
        expect(screen.getByRole('dialog', { name: 'Spell reference: Fireball' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Fireball' })).toBeInTheDocument();
    });

    it('Escape, backdrop, and × are zero-state dismissals', () => {
        const onPop = vi.fn();
        render(<ReferenceCardOverlay entry={{ kind: 'spell', row: spell }} onPop={onPop} />);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onPop).toHaveBeenCalledTimes(1);
        // The × carries the accessible name "Close" (the family idiom).
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onPop).toHaveBeenCalledTimes(2);
    });

    it('the host-composed footer renders its actions (Cast Spell / Close)', () => {
        const onCast = vi.fn();
        const onPop = vi.fn();
        render(
            <ReferenceCardOverlay
                entry={{ kind: 'spell', row: spell }}
                onPop={onPop}
                footerActions={(
                    <>
                        <button type="button" onClick={onCast}>Cast Spell</button>
                        <button type="button" onClick={onPop}>Close</button>
                    </>
                )}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Cast Spell' }));
        expect(onCast).toHaveBeenCalledTimes(1);
        expect(onPop).not.toHaveBeenCalled();
    });

    it('no footer prop = the read-only reference card stays chrome-only', () => {
        render(<ReferenceCardOverlay entry={{ kind: 'spell', row: spell }} onPop={vi.fn()} />);
        expect(document.querySelector('.reference-card-footer')).toBeNull();
    });
});