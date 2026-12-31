// GMScreen.atlas-door.test.jsx — the Story Atlas door (visual-enhancement
// plan P3-01, owner ruling 2026-12-31: the Atlas is reached FROM the GM hub,
// not the sidebar — "the sidebar was getting crowded"; a rarely-accessed
// surface does not earn a nav slot). Pins the door contract: it renders and
// fires the host handler when onOpenAtlas is wired; it is ABSENT when the
// host drops the handler (the App gates arena campaigns exactly like the old
// arenaHidden nav intent). Kept in its own file — GMScreen.test.jsx is
// test-maintain-owned.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import GMScreen from './GMScreen.jsx';
import { clearDataCache } from '../../services/ui/dataLoader.js';
import { clearGMScreenStores, CAMPAIGN, makePartyMember } from './gm-test-utils.jsx';

vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => vi.fn()),
}));

function stubReferenceFetch() {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        if (String(url).includes('spell-overlay')) {
            return { ok: true, json: async () => ({ overlays: [] }) };
        }
        // The quick-reference /data JSONs (conditions/actions) — empty lists
        // render the section's empty face; this file pins the DOOR, not them.
        return { ok: true, json: async () => [] };
    });
}

afterEach(() => {
    clearGMScreenStores(['Aragorn']);
    clearDataCache();
    vi.restoreAllMocks();
});

describe('GMScreen — Story Atlas door (P3-01)', () => {
    it('renders the door and fires the host handler when onOpenAtlas is wired', () => {
        stubReferenceFetch();
        const onOpenAtlas = vi.fn();
        render(<GMScreen characters={[makePartyMember()]} campaignName={CAMPAIGN} onOpenAtlas={onOpenAtlas} />);
        const door = screen.getByRole('button', { name: /Atlas/ });
        fireEvent.click(door);
        expect(onOpenAtlas).toHaveBeenCalledTimes(1);
    });

    it('renders NO door when the host drops the handler (arena campaigns)', () => {
        stubReferenceFetch();
        render(<GMScreen characters={[makePartyMember()]} campaignName={CAMPAIGN} />);
        expect(screen.queryByRole('button', { name: /Atlas/ })).not.toBeInTheDocument();
    });
});
