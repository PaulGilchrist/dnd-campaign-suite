// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Clear Change Data stale-sessions advisory (backlog XY 2026-11-23): the
 * success strip must carry an honest per-lane note that only the initiative
 * board retires live in open tabs — every other cleared key keeps its local
 * mirror until each tab reloads. The note rides the existing success strip
 * (no new modal tier), is scoped to the change-data lane (Clear Campaign
 * Log stays bare), and never appears on the error face (a refused clear
 * wiped nothing — a stale-state warning there would be a lie).
 *
 * The wipe trio's dialog/POST/success/error/busy/reload mechanics are pinned
 * by CampaignAdmin.data-management.test.jsx — only the advisory's presence,
 * verbatim copy, and lane scoping live here.
 */
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignAdmin from './CampaignAdmin.jsx';

const CAMPAIGN = 'test-campaign';

// Verbatim copy of the source advisory (STALE_SESSIONS_ADVISORY in
// CampaignAdmin.jsx). Exact-equality pinned: the copy must never claim the
// board stays stale, and must never fabricate a connected-session count
// (the copy carries no numbers) — any wording drift is forced into a
// conscious test edit.
const ADVISORY = 'The initiative board retires live in every open tab, but other cleared state (HP, conditions, spell slots, effects) may keep showing on all open tabs — including this one — until each tab reloads.';

const jsonResponse = (body, ok = true) => ({ ok, json: () => Promise.resolve(body) });

// Per-response stubs for the two wipe lanes under test; the snapshots/census
// mount fetches get their honest empty faces and unrelated child-section
// endpoints neutral OK JSON (their own test files own those lanes).
function stubFetch({ changeData = jsonResponse({ message: 'Cleared' }), log = jsonResponse({ message: 'Cleared' }) } = {}) {
    vi.stubGlobal('fetch', vi.fn((url) => {
        if (url.endsWith('/admin/snapshots')) {
            return Promise.resolve(jsonResponse({ snapshots: [] }));
        }
        if (url.endsWith('/admin/change-data-census')) {
            return Promise.resolve(jsonResponse({ totalKeys: 0, unknownKeys: [] }));
        }
        if (url.endsWith('/admin/clear-change-data')) {
            return Promise.resolve(changeData);
        }
        if (url.endsWith('/admin/clear-log')) {
            return Promise.resolve(log);
        }
        return Promise.resolve(jsonResponse({}));
    }));
}

const createDefaultProps = (overrides = {}) => ({
    campaignName: CAMPAIGN,
    theme: 'dark',
    toggleTheme: vi.fn(),
    onRenameCampaign: vi.fn(),
    ...overrides,
});

// Arm the shared wipe dialog from the toolbar button and confirm it.
function confirmWipe(button, dialogName, yesLabel) {
    fireEvent.click(screen.getByRole('button', { name: button }));
    const dialog = screen.getByRole('dialog', { name: dialogName });
    fireEvent.click(within(dialog).getByRole('button', { name: yesLabel }));
}

beforeEach(() => {
    // QA backlog 2026-11-24: the wipe trio rides the shared role="dialog"
    // tier — a native confirm firing here is a regression.
    vi.spyOn(window, 'confirm').mockImplementation(() => {
        throw new Error('native window.confirm fired on an admin data-wipe path');
    });
    vi.stubGlobal('location', { href: 'http://localhost/', reload: vi.fn() });
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('Clear Change Data stale-sessions advisory', () => {
    it('carries the honest stale-sessions advisory verbatim on the success strip', async () => {
        stubFetch();
        render(<CampaignAdmin {...createDefaultProps()} />);

        confirmWipe('Clear Change Data', 'Clear Change Data', 'Yes, Clear Change Data');

        const success = await screen.findByText('Cleared');
        // Scoped to the success strip: the note rides the existing status
        // tier, never a separate modal.
        const strip = success.closest('.admin-status');
        expect(strip).not.toBeNull();
        const advisory = strip.querySelector('.admin-status-advisory');
        expect(advisory).not.toBeNull();
        expect(advisory.textContent).toBe(ADVISORY);
    });

    it('keeps the Clear Campaign Log success strip bare (advisory is change-data scoped)', async () => {
        stubFetch();
        render(<CampaignAdmin {...createDefaultProps()} />);

        confirmWipe('Clear Campaign Log', 'Clear Campaign Log', 'Yes, Clear Log');

        await screen.findByText('Cleared'); // the success face really rendered
        expect(document.querySelector('.admin-status-advisory')).toBeNull();
    });

    it('shows no advisory on the error face when the clear is refused', async () => {
        stubFetch({ changeData: jsonResponse({ error: 'Only available on localhost' }, false) });
        render(<CampaignAdmin {...createDefaultProps()} />);

        confirmWipe('Clear Change Data', 'Clear Change Data', 'Yes, Clear Change Data');

        await screen.findByText('Only available on localhost');
        expect(document.querySelector('.admin-status-advisory')).toBeNull();
    });
});