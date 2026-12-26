// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// TvExitButton: the app-level TV escape hatch (mounted in App.jsx on every
// view, outside the outlet). Cold-loads from the per-client pref (localStorage
// `initiative-tv`), click exits through the shared store seam — the
// exitTvPresentation persist-OFF face pinned here (tvModeStore.test.js
// delegates it to this file, the seam's only production caller) — and re-arms
// reactively when the pref flips from ANY side without a remount.
// Integration-level coverage (tracker-TV exit + in-tracker-toggle re-arm,
// active-flag broadcast) lives in Initiative.tv.test.jsx; the pure store
// contract in tvModeStore.test.js.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import TvExitButton from './TvExitButton.jsx';
import { saveTvPref } from '../../../services/ui/tvModeStore.js';

describe('TvExitButton', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        saveTvPref(false);
        localStorage.clear();
    });

    it('cold-loads from the persisted pref: accessible button carrying the no-print class', () => {
        localStorage.setItem('initiative-tv', '1');
        const { container } = render(<TvExitButton />);
        // The accessible name is the QA-backlog escape contract (2026-11-08:
        // no nav-guessing trap on a cold tab); `.no-print` is the repo-wide
        // @media print suppression seam (jsdom cannot resolve the print sheet,
        // so the className is the testable observable).
        expect(screen.getByRole('button', { name: 'Exit TV mode' })).toBeInTheDocument();
        expect(container.querySelector('.tv-exit-button.no-print')).toBeInTheDocument();
    });

    it('click exits immediately: pref persists OFF and the button unmounts', () => {
        localStorage.setItem('initiative-tv', '1');
        render(<TvExitButton />);

        fireEvent.click(screen.getByRole('button', { name: 'Exit TV mode' }));

        expect(localStorage.getItem('initiative-tv')).toBe('0');
        expect(screen.queryByRole('button', { name: /exit tv/i })).not.toBeInTheDocument();
    });

    it('re-arms reactively when the pref flips from elsewhere (no remount)', () => {
        // Renders nothing by default (pref OFF).
        render(<TvExitButton />);
        expect(screen.queryByRole('button', { name: /exit tv/i })).not.toBeInTheDocument();

        // The in-tracker toggle's ON lane persists through saveTvPref.
        act(() => { saveTvPref(true); });
        expect(screen.getByRole('button', { name: 'Exit TV mode' })).toBeInTheDocument();

        // And the OFF lane retires it again without this component clicking.
        act(() => { saveTvPref(false); });
        expect(screen.queryByRole('button', { name: /exit tv/i })).not.toBeInTheDocument();
    });
});
