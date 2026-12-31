// CampaignAdmin.toolbelt.test.jsx — the toolbelt opener moved INTO Admin
// (visual-enhancement plan P3-04, owner ruling 2026-12-31: "the sidebar was
// getting crowded"; a rarely-used control does not earn a permanent sidebar
// slot). Pins the new home: the "Sidebar Views…" button in the Appearance
// section opens the toolbelt dialog seeded from the stored hidden set, and the
// dialog stays absent until pressed (a closed toolbelt never mounts the
// journey-choices lane). The dialog's own checkbox/save behavior is pinned in
// ToolbeltSettings.test.jsx; the "Admin is never hideable" law is pinned in
// sidebarNav.test.js; the sidebar footer dropping its gear is pinned in
// Sidebar.toolbelt.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import CampaignAdmin from './CampaignAdmin.jsx';

vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => vi.fn()),
}));

const CAMPAIGN = 'test-campaign';
const jsonResponse = (body, ok = true) => ({
    ok,
    status: ok ? 200 : 500,
    json: () => Promise.resolve(body),
});

// Permissive mount stub: every lane the panel probes returns neutral OK JSON;
// the dialog's journey-choices meta read lands on {} (the ON default).
function stubFetch() {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({}))));
}

afterEach(() => vi.unstubAllGlobals());

describe('CampaignAdmin — toolbelt opener (P3-04)', () => {
    it('the Sidebar Views button opens the toolbelt dialog seeded from the stored hidden set', async () => {
        stubFetch();
        render(<CampaignAdmin campaignName={CAMPAIGN} hiddenViews={['music']} onSaveHiddenViews={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /Sidebar Views/ }));
        // The dialog mounts (portal) with the stored set: hidden Music unticked.
        expect(await screen.findByLabelText(/^Music$/)).not.toBeChecked();
        expect(screen.getByLabelText(/^Log$/)).toBeChecked();
    });

    it('the dialog is absent until the button is pressed (a closed toolbelt mounts no lane)', () => {
        stubFetch();
        render(<CampaignAdmin campaignName={CAMPAIGN} hiddenViews={[]} onSaveHiddenViews={vi.fn()} />);
        expect(screen.queryByLabelText(/^Music$/)).not.toBeInTheDocument();
    });
});
