// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// ─── Lane: Players — Item 5 token cosmetics + the visitor opener gate ────────
// OWNED here: the render consumption of the canonical character-bucket row
// (config/tokenCosmetics.js) — personal RING COLOR applied via the palette
// CSS class on the disc (never an inline style), off-palette garbage
// normalizing away at render, LABEL visibility (hideLabel removes the
// .creature-name element), the UNSET default keeping the token bytes today's
// shape, and live SSE-echo adoption (the 2-arg replaceRuntimeObject is the
// exact call App.jsx applyStoreUpdate runs for `change-<campaign>-<name>`).
// OWNED here: the DERIVED class ring (audit item 16, config/tokenClassRings.js
// — that module has no dedicated unit test; these renders are its coverage):
// cosmetics win, unknown/absent class wears nothing.
// SOLE OWNER of the visitor opener gate (batch #334 deleted
// Players.context-menu-gate.test.jsx into these tests). The gate was born
// from bug-visitor-map-token-menu-phantom-authoring — a visitor could open
// the full authoring menu on ANY token and every edit was a phantom (the
// flushSave lane drops non-GM writes, the server 403s them); the Item 5
// amendment (rationale preserved at Players.jsx:128-137) lets a visitor
// open the cosmetics-only menu for THEIR OWN token (isTokenOwnedHere law),
// while foreign / no-identity tokens stay fully opener-less. The menu's own
// section gating is PlayerContextMenu's lane; the GM opener is pinned in
// Players.test.jsx, the ownership ring in Players.token-status.test.jsx,
// and fog cull in Players.test.jsx — none of those re-pinned here.
import { render, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Players from './Players.jsx';
import { getStore, notify, replaceRuntimeObject } from '../../hooks/runtime/useRuntimeState.js';
import { TOKEN_COSMETICS_KEY } from '../../config/tokenCosmetics.js';

const CAMPAIGN = 'test-campaign';
const gridCenterX = (gx) => gx * 50 + 25;
const gridCenterY = (gy) => gy * 50 + 25;

const PLAYER = { id: 'player-1', name: 'Thorin', gridX: 2, gridY: 3 };
const FOREIGN = { id: 'player-2', name: 'Gimli', gridX: 4, gridY: 4 };

const renderPlayers = (props = {}, players = [PLAYER]) =>
    render(
        <svg width={1200} height={800}>
            <Players
                players={players}
                characters={[]}
                gridCenterX={gridCenterX}
                gridCenterY={gridCenterY}
                isLocalhost
                campaignName={CAMPAIGN}
                handlePointerDown={vi.fn()}
                setSelectedPlayer={vi.fn()}
                {...props}
            />
        </svg>
    );

const seedCosmetics = (name, row) => {
    act(() => {
        getStore(name).set(TOKEN_COSMETICS_KEY, row);
        notify(name);
    });
};

const disc = (container, index = 0) =>
    container.querySelectorAll('circle.creature-circle')[index];

describe('Players — ring color from the palette class', () => {
    beforeEach(() => {
        getStore('Thorin').clear();
        getStore('Gimli').clear();
    });

    it('unset carries no token-ring class and keeps the label (default face)', () => {
        const { container } = renderPlayers();
        expect(disc(container).getAttribute('class')).not.toContain('token-ring');
        expect(container.querySelector('text.creature-name')).toBeInTheDocument();
    });

    it('applies the palette CSS class (no inline style) for a stored ring id', () => {
        seedCosmetics('Thorin', { ringColor: 'ember', hideLabel: false });
        const { container } = renderPlayers();
        expect(disc(container)).toHaveClass('token-ring-ember');
        expect(disc(container)).not.toHaveAttribute('style');
    });

    it('an off-palette stored id renders no ring class (the render normalizes the row)', () => {
        seedCosmetics('Thorin', { ringColor: 'neon', hideLabel: false });
        const { container } = renderPlayers();
        expect(disc(container).getAttribute('class')).not.toContain('token-ring');
    });

    it('live echo adoption: replaceRuntimeObject (the SSE lane) repaints the open board', () => {
        const { container } = renderPlayers();
        expect(disc(container)).not.toHaveClass('token-ring-leaf');
        expect(container.querySelector('text.creature-name')).toBeInTheDocument();
        // The 2-arg full-bucket replace is the exact mirror of App.jsx
        // applyStoreUpdate's `change-<campaign>-<name>` echo arm.
        act(() => replaceRuntimeObject('Thorin',
            { [TOKEN_COSMETICS_KEY]: { ringColor: 'leaf', hideLabel: true } }));
        expect(disc(container)).toHaveClass('token-ring-leaf');
        expect(container.querySelector('text.creature-name')).toBeNull();
    });
});

// Audit item 16 (map-visual-polish Phase 3): the DERIVED class ring — one ring
// per token, cosmetics winning over class, unknown classes wearing nothing.
describe('Players — derived class ring', () => {
    const ROSTER = [
        { name: 'Thorin', class: { name: 'Barbarian' } },
        { name: 'Gimli', class: { name: 'Mystery Order' } },
    ];

    // The runtime store outlives a single test in this file (the cosmetics
    // describes above seed Thorin); this lane pins the UNSET face, so clear
    // the row first.
    beforeEach(() => {
        act(() => {
            getStore('Thorin').set(TOKEN_COSMETICS_KEY, null);
            notify('Thorin');
        });
    });

    it('wears the class ring when no cosmetics ring is set', () => {
        const { container } = renderPlayers({ characters: ROSTER });
        expect(disc(container).getAttribute('class')).toContain('token-ring-class-barbarian');
    });

    it('a personal cosmetics ring wins over the derived class ring', () => {
        seedCosmetics('Thorin', { ringColor: 'ember', hideLabel: false });
        const { container } = renderPlayers({ characters: ROSTER });
        const cls = disc(container).getAttribute('class');
        expect(cls).toContain('token-ring-ember');
        expect(cls).not.toContain('token-ring-class-');
    });

    it.each([
        ['an unknown class name (the palette IS the domain)', { characters: ROSTER }, [FOREIGN]],
        ['a roster-less token (name absent from the campaign)', { characters: [] }, [PLAYER]],
    ])('no known class wears no ring: %s', (_label, props, players) => {
        const { container } = renderPlayers(props, players);
        expect(disc(container).getAttribute('class')).not.toContain('token-ring');
    });
});

describe('Players — label visibility', () => {
    beforeEach(() => {
        getStore('Thorin').clear();
    });

    it('hideLabel true removes the name element but keeps the art (initial)', () => {
        seedCosmetics('Thorin', { ringColor: null, hideLabel: true });
        const { container } = renderPlayers();
        expect(container.querySelector('text.creature-name')).toBeNull();
        expect(container.querySelector('text.creature-initial')).toBeInTheDocument();
    });

    it('hideLabel false (or garbage) keeps the label', () => {
        for (const hideLabel of [false, 'no']) {
            seedCosmetics('Thorin', { hideLabel });
            const { container, unmount } = renderPlayers();
            expect(container.querySelector('text.creature-name')).toBeInTheDocument();
            unmount();
        }
    });
});

describe('Players — visitor opener gate for the cosmetics menu', () => {
    beforeEach(() => {
        getStore('Thorin').clear();
        getStore('Gimli').clear();
    });

    const rightClick = (container, index) =>
        disc(container, index).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));

    it('a visitor opening THEIR OWN token arms the menu selection', () => {
        const setSelectedPlayer = vi.fn();
        const { container } = renderPlayers(
            { isLocalhost: false, localCharacterName: 'Thorin', setSelectedPlayer },
            [PLAYER, FOREIGN],
        );
        rightClick(container, 0);
        expect(setSelectedPlayer).toHaveBeenCalledWith(PLAYER);
    });

    it.each([
        ['a FOREIGN token (sidebar identity names another character)',
            { localCharacterName: 'Thorin' }, [FOREIGN]],
        ['any token with NO sidebar identity',
            { localCharacterName: undefined }, [PLAYER]],
    ])('a visitor right-clicking %s stays opener-less (honest read-only)',
        (_label, props, players) => {
            const setSelectedPlayer = vi.fn();
            const { container } = renderPlayers(
                { isLocalhost: false, ...props, setSelectedPlayer }, players);
            rightClick(container, 0);
            expect(setSelectedPlayer).not.toHaveBeenCalled();
        });
});