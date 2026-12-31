// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:44:44
// ─── Lane: Players — core token face ──────────────────────────────────────────
// Owned here: token count/geometry, portrait-vs-initial rendering, the image
// URL law, selection + drag state chrome, the fog cull law (visitor hides,
// GM sees all), and the per-token pointer wiring (drag opener + right-click
// opener receive the CORRECT player and the token swallows the native menu).
// Owned in sibling files (not re-pinned here): visitor/owned opener GATE law +
// ring color + hideLabel cosmetics → Players.cosmetics.test.jsx (its header:
// SOLE OWNER of the gate — batch #334 deleted Players.context-menu-gate.test.jsx
// into these tests); same-cell stacking transform/fade →
// Players.token-stacking.test.jsx; zero-chip DOM + ownership ring →
// Players.token-status.test.jsx; Select-tool exclusion cue →
// Players.select-armed-cue.test.jsx.
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Players from './Players.jsx';

const CELL_SIZE = 50;
const RADIUS = 20;

const makePlayer = (overrides = {}) => ({
    id: 'player-1',
    name: 'Thorin',
    gridX: 2,
    gridY: 3,
    ...overrides,
});

const makeCharacter = (overrides = {}) => ({
    name: 'Thorin',
    imagePath: 'images/thorin.png',
    ...overrides,
});

const gridCenterX = (gx) => gx * CELL_SIZE + CELL_SIZE / 2;
const gridCenterY = (gy) => gy * CELL_SIZE + CELL_SIZE / 2;

const renderComponent = (props = {}, players = [makePlayer()], characters = []) =>
    render(
        <svg width={1200} height={800}>
            <Players
                players={players}
                characters={characters}
                gridCenterX={gridCenterX}
                gridCenterY={gridCenterY}
                isLocalhost={true}
                campaignName="test-campaign"
                handlePointerDown={vi.fn()}
                setSelectedPlayer={vi.fn()}
                {...props}
            />
        </svg>
    );

describe('Players', () => {
    // Canonical array read (no-legacy law, fixpass#49 method): the server
    // write seam refuses any non-array players (erasure-guard players arm +
    // create-leg container gate) and every indoor creation path stamps the
    // key, so the backlog 2026-10-27-M stripping-PUT lane is closed
    // server-side and the client carries no fallback.
    it('renders an empty token list for [] players; non-array undefined/null fails loudly (fallback removed)', () => {
        const { container, unmount } = renderComponent({ players: [] });
        expect(container.querySelectorAll('g.creature-group').length).toBe(0);
        unmount();
        // The removed `|| []` must never come back: a non-array players prop
        // is a contract violation, so the render path throws instead of
        // silently degrading.
        expect(() => renderComponent({ players: undefined })).toThrow();
        expect(() => renderComponent({ players: null })).toThrow();
    });

    it('renders one token face per player: grab-cursor group, per-id clip path, and disc + name centered on the player cell', () => {
        const players = [
            makePlayer({ id: 'p1', name: 'Thorin', gridX: 1, gridY: 1 }),
            makePlayer({ id: 'p2', name: 'Gimli', gridX: 3, gridY: 4 }),
            makePlayer({ id: 'p3', name: 'Legolas', gridX: 5, gridY: 2 }),
        ];
        const { container } = renderComponent({}, players);
        const groups = container.querySelectorAll('g.creature-group');
        expect(groups.length).toBe(3);
        players.forEach((player, i) => {
            const cx = gridCenterX(player.gridX);
            const cy = gridCenterY(player.gridY);
            const group = groups[i];
            // Batch-8 inline-style sweep: the grab cursor lives in Map.css's
            // `.map .creature-group` family rule (the group ALWAYS carries
            // creature-group), not an inline style. jsdom does not evaluate
            // imported CSS, so the pin is the owning class + the absence of
            // any inline style override on the group.
            expect(group, player.name).toHaveClass('creature-group');
            expect(group, player.name).not.toHaveAttribute('style');
            // The clip path is per-player-id and circles that player's cell.
            const clipCircle = group.querySelector(`clipPath[id="creature-clip-${player.id}"] circle`);
            expect(clipCircle, player.name).toBeInTheDocument();
            expect(clipCircle).toHaveAttribute('cx', String(cx));
            expect(clipCircle).toHaveAttribute('cy', String(cy));
            expect(clipCircle).toHaveAttribute('r', String(RADIUS));
            // Disc and name land on the same center (the name rides RADIUS-4 below it).
            const disc = group.querySelector('circle.creature-circle');
            expect(disc).toHaveAttribute('cx', String(cx));
            expect(disc).toHaveAttribute('cy', String(cy));
            expect(disc).toHaveAttribute('r', String(RADIUS));
            // P2-01: the name label is HOISTED above every disc (the container's
            // two-pass render — the hoisted status-layer occlusion law), so it
            // no longer lives inside the token group; roster names are unique,
            // so the label is found by name.
            const nameText = [...container.querySelectorAll('text.creature-name')]
                .find((t) => t.textContent === player.name);
            expect(nameText, player.name).toBeInTheDocument();
            expect(nameText).toHaveAttribute('x', String(cx));
            expect(nameText).toHaveAttribute('y', String(cy + RADIUS - 4));
            expect(nameText.textContent).toBe(player.name);
        });
    });

    // The ONE image-URL law (getPlayerImage): relative paths take the campaign
    // prefix, http(s) URLs pass through unchanged, and every token clips its
    // portrait to its OWN clip path.
    it('paints the campaign portrait matched by NAME: relative paths take the campaign prefix, http(s) URLs pass through, each image clipped to its own token', () => {
        // Phase 1 — relative paths: Thorin's portrait is matched by NAME
        // (Gimli is deliberately listed FIRST in the roster), prefixed with
        // the campaign, and each of two tokens clips to its own clip path
        // (no cross-token clip bleed).
        const characters = [
            makeCharacter({ name: 'Gimli', imagePath: 'images/gimli.png' }),
            makeCharacter(),
        ];
        const players = [
            makePlayer({ id: 'pa', name: 'Thorin', gridX: 2, gridY: 3 }),
            makePlayer({ id: 'pb', name: 'Gimli', gridX: 6, gridY: 7 }),
        ];
        const { container } = renderComponent({}, players, characters);
        const images = container.querySelectorAll('image.creature-image');
        expect(images.length).toBe(2);
        const [thorin, gimli] = images;
        const cx = gridCenterX(2);
        const cy = gridCenterY(3);
        expect(thorin).toHaveAttribute('xlink:href', 'campaigns/test-campaign/images/thorin.png');
        expect(thorin).toHaveAttribute('x', String(cx - RADIUS + 2));
        expect(thorin).toHaveAttribute('y', String(cy - RADIUS + 2));
        expect(thorin).toHaveAttribute('width', String(RADIUS * 2 - 4));
        expect(thorin).toHaveAttribute('height', String(RADIUS * 2 - 4));
        expect(thorin).toHaveAttribute('preserveAspectRatio', 'xMidYMid slice');
        expect(thorin).toHaveAttribute('clip-path', 'url(#creature-clip-pa)');
        expect(gimli).toHaveAttribute('xlink:href', 'campaigns/test-campaign/images/gimli.png');
        expect(gimli).toHaveAttribute('clip-path', 'url(#creature-clip-pb)');
        expect(container.querySelector('text.creature-initial')).toBeNull();

        // Phase 2 — http(s) URLs pass through unchanged (no campaign prefix).
        for (const url of ['https://example.com/thorin.png', 'http://example.com/thorin.png']) {
            const { container: remote, unmount } = renderComponent(
                {},
                [makePlayer()],
                [makeCharacter({ imagePath: url })]
            );
            expect(remote.querySelector('image.creature-image'), url).toHaveAttribute('xlink:href', url);
            unmount();
        }
    });

    it('falls back to the uppercase initial at token center when no portrait is available', () => {
        const cases = [
            { label: 'no matching character', characters: [] },
            { label: 'character has no imagePath', characters: [makeCharacter({ imagePath: null })] },
            { label: 'campaignName is missing', characters: [makeCharacter()], props: { campaignName: '' } },
            { label: 'a lowercase name uppercases the initial', characters: [], players: [makePlayer({ name: 'thorin' })], initial: 'T' },
            { label: 'player name is empty', characters: [], players: [makePlayer({ name: '' })], initial: '' },
        ];
        const cx = gridCenterX(2);
        const cy = gridCenterY(3);
        for (const { label, characters, props = {}, players, initial = 'T' } of cases) {
            const { container } = renderComponent(props, players ?? [makePlayer()], characters);
            expect(container.querySelector('image.creature-image'), label).toBeNull();
            const token = container.querySelector('text.creature-initial');
            expect(token, label).toBeInTheDocument();
            expect(token).toHaveAttribute('x', String(cx));
            expect(token).toHaveAttribute('y', String(cy));
            expect(token.textContent, label).toBe(initial);
        }
    });

    it('highlights the selected token with class and dashed rect, and nothing else', () => {
        const { container } = renderComponent({ selectedPlayer: { id: 'player-1' } });
        const cx = gridCenterX(2);
        const cy = gridCenterY(3);
        expect(container.querySelector('circle.creature-circle')).toHaveClass('selected');
        const rect = container.querySelector('rect[stroke="#FFD700"]');
        expect(rect).toBeInTheDocument();
        expect(rect).toHaveAttribute('x', String(cx - RADIUS - 3));
        expect(rect).toHaveAttribute('y', String(cy - RADIUS - 3));
        expect(rect).toHaveAttribute('width', String((RADIUS + 3) * 2));
        expect(rect).toHaveAttribute('height', String((RADIUS + 3) * 2));
        expect(rect).toHaveAttribute('fill', 'none');
        expect(rect).toHaveAttribute('stroke-dasharray', '4 2');
        expect(rect).toHaveAttribute('pointer-events', 'none');

        // Negative path: a different selection or none paints no chrome.
        for (const selectedPlayer of [{ id: 'player-2' }, null]) {
            const { container: other, unmount } = renderComponent({ selectedPlayer });
            expect(other.querySelector('circle.creature-circle')).not.toHaveClass('selected');
            expect(other.querySelector('rect[stroke="#FFD700"]')).toBeNull();
            unmount();
        }
    });

    it('marks exactly the dragged disc with the right state classes', () => {
        const players = [
            makePlayer({ id: 'p1', gridX: 0, gridY: 0 }),
            makePlayer({ id: 'p2', gridX: 1, gridY: 1 }),
        ];
        const STATE_CLASSES = ['dragging', 'selected', 'drag-invalid'];
        const cases = [
            {
                label: 'drag and selection classes stack on one disc',
                dragging: { playerId: 'p1', pointerId: 1 },
                selectedPlayer: { id: 'p1' },
                expected: { p1: ['dragging', 'selected'], p2: [] },
            },
            {
                label: 'invalid cell flags the dragged disc (stacked on dragging)',
                dragging: { playerId: 'p1', invalid: true },
                expected: { p1: ['dragging', 'drag-invalid'], p2: [] },
            },
            {
                label: 'valid drag paints dragging without the invalid flag',
                dragging: { playerId: 'p1', invalid: false },
                expected: { p1: ['dragging'], p2: [] },
            },
            {
                label: 'dragging another player flags that disc, not this one',
                dragging: { playerId: 'p2', invalid: true },
                expected: { p1: [], p2: ['dragging', 'drag-invalid'] },
            },
        ];
        for (const { label, dragging, selectedPlayer, expected } of cases) {
            const { container, unmount } = renderComponent({ dragging, selectedPlayer }, players);
            const discs = container.querySelectorAll('circle.creature-circle');
            expect(discs.length).toBe(2);
            ['p1', 'p2'].forEach((id, i) => {
                for (const cls of STATE_CLASSES) {
                    if (expected[id].includes(cls)) {
                        expect(discs[i], `${label}: ${id}`).toHaveClass(cls);
                    } else {
                        expect(discs[i], `${label}: ${id}`).not.toHaveClass(cls);
                    }
                }
            });
            unmount();
        }
    });

    it('culls fogged tokens for visitors while the GM sees every token', () => {
        const players = [
            makePlayer({ id: 'p1', gridX: 1, gridY: 1 }),
            makePlayer({ id: 'p2', gridX: 2, gridY: 2 }),
            makePlayer({ id: 'p3', gridX: 3, gridY: 3 }),
        ];
        const fog = new Set(['1,1', '3,3']);
        const visitor = renderComponent({ isLocalhost: false, fog }, players);
        const groups = visitor.container.querySelectorAll('g.creature-group');
        expect(groups.length).toBe(1);
        expect(groups[0].querySelector('circle.creature-circle')).toHaveAttribute('cx', String(gridCenterX(2)));
        visitor.unmount();

        // The GM (localhost) sees all tokens, including fully-fogged ones.
        const gm = renderComponent({ isLocalhost: true, fog }, players);
        expect(gm.container.querySelectorAll('g.creature-group').length).toBe(3);
    });

    it('routes pointerdown and contextmenu to the correct player on every token', () => {
        const players = [
            makePlayer({ id: 'p1', name: 'Thorin', gridX: 0, gridY: 0 }),
            makePlayer({ id: 'p2', name: 'Gimli', gridX: 1, gridY: 1 }),
        ];
        const handlePointerDown = vi.fn();
        const setSelectedPlayer = vi.fn();
        const { container } = renderComponent({ handlePointerDown, setSelectedPlayer }, players);
        const groups = container.querySelectorAll('g.creature-group');
        expect(groups.length).toBe(2);
        groups.forEach((group, i) => {
            handlePointerDown.mockClear();
            setSelectedPlayer.mockClear();
            group.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            expect(handlePointerDown).toHaveBeenCalledWith(expect.any(Object), players[i].id);
            // The opener swallows the NATIVE menu (preventDefault — the
            // phantom-authoring face: a browser context menu on a token is
            // the authoring lane this component replaced).
            const menuEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
            group.querySelector('circle.creature-circle').dispatchEvent(menuEvent);
            expect(menuEvent.defaultPrevented).toBe(true);
            expect(setSelectedPlayer).toHaveBeenCalledWith(players[i]);
        });
    });
});
