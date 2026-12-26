// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Unit tier for useOverlayEntranceFocus (backlog 2026-11-17: sp-overlay choosers
// left document.activeElement on BODY while open). Locks the composed house
// idioms: DeleteConfirmModal first-focusable entrance pull (disabled skipped,
// focus already inside never fought), ready gating for the loading face,
// useMenuRoving open-capture/close-restore (usable anchor wins, otherwise the
// tabindex="-1"-stamped parent fallback), and the deferred stranded-only
// restore check so a surface that pulled focus while closing is never fought.
// Shape mirrors the app lanes: a persistent .sheet parent that keeps living
// while closing UNMOUNTS the chooser child entirely (state-flip close) and an
// always-mounted owner that unmounts the overlay inside its own render
// (ready-fall close, the SSE-listener shape). Modal-level focus behavior is
// owned by component tests (e.g. PolymorphSelectionModal.focus.test.jsx) —
// this file owns the hook mechanics.
import React, { useRef } from 'react';
import { describe, it, expect } from 'vitest';
import { render, act } from '@testing-library/react';
import { useOverlayEntranceFocus } from './useOverlayEntranceFocus.js';

function ChooserHost({ ready = true, withFocusables = true }) {
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef, ready);
    return (
        <div className="sp-overlay" ref={overlayRef}>
            {withFocusables ? (
                <>
                    <button disabled>Disabled first</button>
                    <input aria-label="first" />
                    <input aria-label="second" />
                </>
            ) : (
                <p>Loading available creatures...</p>
            )}
        </div>
    );
}

// Toggle-shaped owner: permanently mounted, overlay div mounts/unmounts
// INSIDE its render with the flag — exactly the SSE listener shape
// (InlineChoiceModals).
function ListenerHost({ open }) {
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef, open);
    return (
        <div className="sheet">
            <p>listener never unmounts</p>
            {open ? (
                <div className="sp-overlay" ref={overlayRef}>
                    <input aria-label="first" />
                </div>
            ) : null}
        </div>
    );
}

function Sheet({ open = true, ...chooserProps }) {
    return (
        <div className="sheet">
            <p>sheet content stays mounted</p>
            {open ? <ChooserHost {...chooserProps} /> : null}
        </div>
    );
}

// Settle past the microtask restore and React's concurrent close work
// (benign test-only timer).
const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

// Every test starts from a known focus state (jsdom can keep a detached
// element as activeElement across RTL's auto-cleanup).
const clearFocus = () => document.activeElement?.blur();

describe('useOverlayEntranceFocus', () => {
    it('pulls the first focusable, non-disabled element on open (BODY entrance closed)', () => {
        clearFocus();
        const { getByLabelText } = render(<Sheet />);
        // The disabled button sorts first in DOM order and must be skipped.
        expect(document.activeElement).toBe(getByLabelText('first'));
    });

    it('does not grab while not ready, then grabs when ready flips', async () => {
        clearFocus();
        const { getByLabelText, rerender } = render(<Sheet ready={false} />);
        clearFocus();
        await flush();
        expect(document.activeElement).toBe(document.body);
        rerender(<Sheet ready={true} />);
        expect(document.activeElement).toBe(getByLabelText('first'));
    });

    it('never fights focus already inside the overlay', () => {
        clearFocus();
        const { getByLabelText, rerender } = render(<Sheet ready={false} />);
        getByLabelText('second').focus();
        rerender(<Sheet ready={true} />);
        // Entrance would have picked 'first'; the already-inside 'second' wins.
        expect(document.activeElement).toBe(getByLabelText('second'));
    });

    it('no-ops without focusables (loading face) instead of throwing', async () => {
        clearFocus();
        render(<Sheet withFocusables={false} />);
        await flush();
        expect(document.activeElement).toBe(document.body);
    });

    it('falls back to the tabindex-stamped parent sheet when no anchor exists (pointer open)', async () => {
        clearFocus(); // pointer open: focus lives on BODY
        const { container, rerender } = render(<Sheet />);
        const sheet = container.querySelector('.sheet');
        expect(sheet.getAttribute('tabindex')).toBe('-1');
        rerender(<Sheet open={false} />);
        await flush();
        expect(document.activeElement).toBe(sheet);
    });

    it('never fights a surface that claims focus during the close deferral window', async () => {
        clearFocus();
        const { rerender } = render(<ListenerHost open />);
        rerender(<ListenerHost open={false} />);
        const popupBtn = document.createElement('button');
        document.body.appendChild(popupBtn);
        popupBtn.focus(); // wins before the restore microtask
        await flush();
        expect(document.activeElement).toBe(popupBtn);
    });

    // Both close triggers run the SAME stranded-only restore cleanup — the
    // trigger (owner unmount vs ready true→false with the owner still
    // mounted) is the only difference — so both documented lanes pin the
    // identical contract in one parameterized test.
    describe.each([
        { lane: 'state-flip close (chooser unmounts)', Host: Sheet },
        { lane: 'ready-fall close (owner stays mounted, SSE listener lane)', Host: ListenerHost },
    ])('close restore — $lane', ({ Host }) => {
        it('restores focus to the usable pre-open anchor', async () => {
            clearFocus();
            const opener = document.createElement('button');
            document.body.appendChild(opener);
            opener.focus();
            const { rerender } = render(<Host open />);
            expect(document.activeElement.tagName).toBe('INPUT'); // entrance pulled inside
            rerender(<Host open={false} />);
            await flush();
            expect(document.activeElement).toBe(opener);
        });
    });
});