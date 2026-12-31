// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 10:57:35
// ─── Lane: PlayerContextMenu — Light cycle row (PC-token light lane) ──────────
// The PC row MIRRORS the creature-side Light row in ItemContextMenu.jsx:
//   • label bytes `Light: <setting>`, absent = canonical bright default
//     (the same normalizeLightSetting the creature row reads — its own
//     mapping table is unit-owned by services/maps/lighting.test.js);
//   • cycle order bright → dim → none → bright through the ONE LIGHT_CYCLE
//     table in hooks/usePlacedItems.js (no parallel implementation);
//   • the press keeps the menu open and the label re-reads the stored row
//     through the players[] lookup (mirror of the placedItems lookup).
// OWNED here: the row-presence/label census and the full live cycle through
// the REAL usePlacedItems handler — the exact players[] bytes handed to
// setMapData (the map-doc autosave PUT lane 'Remove from Map' rides), one
// write per press, and zero removal/close dispatches across the presses (the
// menu staying open is proven by the label re-query each iteration: once the
// row unmounts, getByText throws).
// Dispatch of Remove/✕ stays in PlayerContextMenu.test.jsx; section gating →
// PlayerContextMenu.cosmetics.test.jsx; the creature-row seam and the
// player-lane unknown-id no-op → hooks/usePlacedItems.test.js; veil math is
// services/maps/lighting.test.js.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useState, useRef } from 'react';
import PlayerContextMenu from './PlayerContextMenu';
import usePlacedItems from './hooks/usePlacedItems.js';

const gridCenterX = (gx) => gx * 40 + 20;
const gridCenterY = (gy) => gy * 40 + 20;

const PLAYER = { id: 'feyranger', name: 'FeyRanger', gridX: 1, gridY: 2 };
const OTHER = { id: 'aberrantsorcerer', name: 'AberrantSorcerer', gridX: 5, gridY: 5 };

const menuLabels = (container) =>
    Array.from(container.querySelectorAll('text')).map(t => t.textContent);

// ── Row presence + label (static renders) ──────────────────────

const renderMenu = (player) => render(
    <PlayerContextMenu
        selectedPlayer={player}
        players={[player, OTHER]}
        gridCenterX={gridCenterX}
        gridCenterY={gridCenterY}
        handleRemovePlayer={vi.fn()}
        handleCyclePlayerLight={vi.fn()}
        setSelectedPlayer={vi.fn()}
    />
);

describe('Light row label mirrors the creature-side row', () => {
    it.each([
        ['absent = bright default', { ...PLAYER }, 'Light: bright'],
        ['stored dim', { ...PLAYER, light: 'dim' }, 'Light: dim'],
        ['stored none', { ...PLAYER, light: 'none' }, 'Light: none'],
        ['stored bright', { ...PLAYER, light: 'bright' }, 'Light: bright'],
    ])('%s → %s', (_label, player, expected) => {
        const { container } = renderMenu(player);
        expect(screen.getByText(expected)).toBeInTheDocument();
        // Exact ordered census: Remove row, Light row, the Phase-6 altitude
        // display + the two step rows, close glyph — every row rides the
        // authoring face regardless of the stored light shape (the fixture
        // token is ground, so the display reads 0 ft).
        expect(menuLabels(container)).toEqual([
            'Remove from Map', expected,
            'Altitude: 0 ft', 'Altitude +5 ft', 'Altitude −5 ft',
            '✕',
        ]);
    });
});

// ── Live cycle through the REAL hook + write payload ───────────

// Harness: PlayerContextMenu fed by the same usePlacedItems seam Map.jsx wires
// (setPlacedItems/setSelectedItem inert here — this lane never touches the
// placedItems array). setMapData is REAL state, so every press re-renders the
// label from the stored row exactly like the live map doc does. The removal/
// close dispatch props are threaded in as spies so the live presses can also
// prove the Light row never rides them.
function CycleHarness({ onWrite, handleRemovePlayer, setSelectedPlayer }) {
    const [doc, setDoc] = useState({ players: [{ ...PLAYER }, { ...OTHER }] });
    const writes = useRef([]);
    const setMapData = (fn) => {
        writes.current.push(fn);
        onWrite(fn);
        setDoc(fn);
    };
    const { handleCyclePlayerLight } = usePlacedItems(vi.fn(), vi.fn(), [], setMapData);
    return (
        <svg>
            <PlayerContextMenu
                selectedPlayer={PLAYER}
                players={doc.players}
                gridCenterX={gridCenterX}
                gridCenterY={gridCenterY}
                handleRemovePlayer={handleRemovePlayer}
                handleCyclePlayerLight={handleCyclePlayerLight}
                setSelectedPlayer={setSelectedPlayer}
            />
        </svg>
    );
}

describe('full cycle bright → dim → none → bright', () => {
    it('relives the door-toggle idiom with live labels, exact players[] payloads, and zero removal/close dispatches', () => {
        const writeFns = [];
        const handleRemovePlayer = vi.fn();
        const setSelectedPlayer = vi.fn();
        render(
            <CycleHarness
                onWrite={(fn) => writeFns.push(fn)}
                handleRemovePlayer={handleRemovePlayer}
                setSelectedPlayer={setSelectedPlayer}
            />
        );

        const doc = ({ players: [{ ...PLAYER }, { ...OTHER }] });
        const seen = [];
        for (let press = 0; press < 3; press++) {
            fireEvent.click(screen.getByText(/^Light: /));
            doc.players = writeFns[press](doc).players;
            seen.push({
                label: screen.getByText(/^Light: /).textContent,
                written: doc.players[0].light,
                otherUntouched: JSON.stringify(doc.players[1]),
            });
        }
        expect(seen.map(s => s.label)).toEqual(['Light: dim', 'Light: none', 'Light: bright']);
        // The press ALWAYS writes an explicit value — never the absent-key
        // shape — and exactly ONE write rides each press.
        expect(writeFns).toHaveLength(3);
        expect(seen.map(s => s.written)).toEqual(['dim', 'none', 'bright']);
        // Payload is a row SPREAD: the sibling player is byte-untouched, and the
        // edited row keeps every original field alongside the new light.
        seen.forEach(s => expect(s.otherUntouched).toBe(JSON.stringify(OTHER)));
        expect(doc.players[0]).toEqual({ ...PLAYER, light: 'bright' });
        // The light press never rides the removal/close dispatches (the menu
        // stays open — the label re-query above would throw once unmounted).
        expect(handleRemovePlayer).not.toHaveBeenCalled();
        expect(setSelectedPlayer).not.toHaveBeenCalled();
    });
});