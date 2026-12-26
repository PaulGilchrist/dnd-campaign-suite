// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// ─── Lane: PlayerContextMenu — Item 5 cosmetics section ───────────────────────
// OWNED here: the ownership/origin GATING of the menu's cosmetics section —
// four faces of menuModelFor (GM any token: author rows + cosmetics; visitor
// own-token: cosmetics only, authoring rows absent — those write the GM-only
// map doc and must never appear on a visitor tab,
// bug-visitor-map-token-menu-phantom-authoring; visitor foreign token
// misdirected straight at the menu: nothing renders; no campaignName: the
// legacy authoring-only face the sibling PlayerContextMenu tests pin) — the
// canonical ROW written to the character bucket (always the full
// { ringColor, hideLabel } shape; BOTH clear controls — the active swatch and
// Default — are the one way home; the label toggles in place keeping the ring
// field), and the keyboard lane (SwatchOption's LOCAL Enter/Space activation,
// Escape dismiss-never-activates).
// NOT OWNED — cited to owner lanes (do not re-cover here): MenuOption's
// shared Enter/Space seam → ItemContextMenu.keyboard.test.jsx; the PATCH
// transport itself → useSyncedState.test.js (only the component's lane
// wiring — right character URL — is pinned here); palette shape +
// normalizeTokenCosmetics → config/tokenCosmetics.test.js; render consumption
// of the stored row → Players.cosmetics.test.jsx; Remove/Light/✕ dispatch →
// PlayerContextMenu.test.jsx + PlayerContextMenu.light.test.jsx (their
// no-campaignName census renders byte-identically — the authoring-only face).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import PlayerContextMenu from './PlayerContextMenu';
import { getStore } from '../../hooks/runtime/useRuntimeState.js';
import { TOKEN_COSMETICS_KEY } from '../../config/tokenCosmetics.js';

const CAMPAIGN = 'test-campaign';
const gridCenterX = (gx) => gx * 40 + 20;
const gridCenterY = (gy) => gy * 40 + 20;

const OWN = { id: 'p1', name: 'Thorin', gridX: 1, gridY: 2 };
const FOREIGN = { id: 'p2', name: 'Gimli', gridX: 5, gridY: 5 };

const renderMenu = (props = {}) => render(
    <svg>
        <PlayerContextMenu
            selectedPlayer={OWN}
            players={[OWN, FOREIGN]}
            gridCenterX={gridCenterX}
            gridCenterY={gridCenterY}
            handleRemovePlayer={vi.fn()}
            handleCyclePlayerLight={vi.fn()}
            setSelectedPlayer={vi.fn()}
            campaignName={CAMPAIGN}
            {...props}
        />
    </svg>
);

const swatchFor = (label) => screen.getByRole('menuitem', { name: `Ring colour: ${label}` });

describe('section gating', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
        getStore('Thorin').clear();
    });
    afterEach(() => { vi.unstubAllGlobals(); getStore('Thorin').clear(); });

    it('GM sees the author rows AND the cosmetics controls for any token', () => {
        renderMenu({ isLocalhost: true, players: [FOREIGN], selectedPlayer: FOREIGN });
        expect(screen.getByText('Remove from Map')).toBeInTheDocument();
        expect(screen.getByText('Light: bright')).toBeInTheDocument();
        expect(swatchFor('Ember')).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Label: shown' })).toBeInTheDocument();
    });

    it('visitor own token: cosmetics only — no Remove, no Light (no phantom authoring)', () => {
        renderMenu({ isLocalhost: false, localCharacterName: 'Thorin' });
        expect(swatchFor('Default (clear)')).toBeInTheDocument();
        expect(screen.getByRole('menuitem', { name: 'Label: shown' })).toBeInTheDocument();
        expect(screen.queryByText('Remove from Map')).toBeNull();
        expect(screen.queryByText(/^Light: /)).toBeNull();
    });

    it('visitor foreign token misdirected straight at the menu renders nothing', () => {
        const { container } = renderMenu({ isLocalhost: false, localCharacterName: 'Thorin', selectedPlayer: FOREIGN, players: [FOREIGN] });
        expect(container.querySelector('.item-context-menu')).toBeNull();
    });

    it('no campaignName keeps the legacy authoring-only face (runtime lane unavailable)', () => {
        const { container } = renderMenu({ campaignName: undefined });
        expect(screen.getByText('Remove from Map')).toBeInTheDocument();
        expect(screen.queryByText(/^Label: /)).toBeNull();
        expect(container.querySelectorAll('[aria-label^="Ring colour"]').length).toBe(0);
    });
});

describe('canonical row writes to the character bucket', () => {
    let fetchMock;
    beforeEach(() => {
        fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
        vi.stubGlobal('fetch', fetchMock);
        getStore('Thorin').clear();
    });
    afterEach(() => { vi.unstubAllGlobals(); getStore('Thorin').clear(); });

    const readRow = () => getStore('Thorin').get(TOKEN_COSMETICS_KEY);

    it('pressing a swatch writes the full canonical row { ringColor, hideLabel }', () => {
        renderMenu({ isLocalhost: true });
        fireEvent.click(swatchFor('Ember'));
        expect(readRow()).toEqual({ ringColor: 'ember', hideLabel: false });
        // The write rides the character runtime lane with the campaign +
        // character threaded (the transport itself is useSyncedState.test.js's
        // lane — this pins THIS component's wiring onto it).
        expect(fetchMock).toHaveBeenCalledWith(
            `/api/campaigns/${CAMPAIGN}/Thorin`,
            expect.objectContaining({ method: 'PATCH' }),
        );
        // The pressed swatch now reads active (the row re-reads live truth in
        // place — the menu stays open), and the Label row stayed honest.
        expect(swatchFor('Ember (selected — press to clear)')).toBeInTheDocument();
    });

    it.each([
        ['the active palette swatch', { ringColor: 'violet', hideLabel: false }, 'Violet (selected — press to clear)'],
        ['the Default swatch', { ringColor: 'gold', hideLabel: false }, 'Default (clear)'],
    ])('%s clears a stored ring back to null (one way home)', (_label, seed, pressName) => {
        getStore('Thorin').set(TOKEN_COSMETICS_KEY, seed);
        renderMenu({ isLocalhost: true });
        fireEvent.click(swatchFor(pressName));
        expect(readRow()).toEqual({ ringColor: null, hideLabel: false });
    });

    it('the Label row toggles and relabels in place, keeping the ring field', () => {
        getStore('Thorin').set(TOKEN_COSMETICS_KEY, { ringColor: 'leaf', hideLabel: false });
        renderMenu({ isLocalhost: true });
        // MenuOption puts the click handler on the <text> (the g wrapper owns
        // keyboard activation) — click the row's label, like a pointer does.
        fireEvent.click(screen.getByText('Label: shown'));
        expect(readRow()).toEqual({ ringColor: 'leaf', hideLabel: true });
        fireEvent.click(screen.getByText('Label: hidden'));
        expect(readRow()).toEqual({ ringColor: 'leaf', hideLabel: false });
    });
});

describe('keyboard lane', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
        getStore('Thorin').clear();
    });
    afterEach(() => { vi.unstubAllGlobals(); getStore('Thorin').clear(); });

    // SwatchOption is LOCAL to PlayerContextMenu (a <circle> row is not a
    // MenuOption), so both activation literals are pinned here — MenuOption's
    // shared seam is ItemContextMenu.keyboard.test.jsx's lane.
    it.each(['Enter', ' '])('pressing %s on a focused swatch applies the ring color (same action as click)', (key) => {
        renderMenu({ isLocalhost: true });
        const swatch = swatchFor('Azure');
        swatch.focus();
        fireEvent.keyDown(swatch, { key });
        expect(getStore('Thorin').get(TOKEN_COSMETICS_KEY)).toEqual({ ringColor: 'azure', hideLabel: false });
    });

    it('Escape from a focused swatch dismisses via setSelectedPlayer(null) and never activates the focused option', () => {
        const setSelectedPlayer = vi.fn();
        renderMenu({ isLocalhost: true, setSelectedPlayer });
        const swatch = swatchFor('Azure');
        swatch.focus();
        // The dismiss listener rides window, so a keydown from the focused
        // row reaches it by bubbling — modal-family law of 3f41dc16b: Escape
        // routes to the plain close seam, never the focused option (zero
        // writes), unlike the Enter/Space activation lane above.
        fireEvent.keyDown(swatch, { key: 'Escape' });
        expect(setSelectedPlayer).toHaveBeenCalledWith(null);
        expect(getStore('Thorin').has(TOKEN_COSMETICS_KEY)).toBe(false);
    });
});