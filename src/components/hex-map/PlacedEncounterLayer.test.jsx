// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 19:56:31
// Lane: PlacedEncounterLayer — the map-side face of the R7 placedEncounters
// rows (encounter-map-bindings Phase 1). The pinned laws: the POI visibility
// law (hidden = GM-dimmed at HIDDEN_MARKER_OPACITY, LAN-invisible — including
// the ambush-safe `visible !== true` default for rows with no visible key),
// the spent face for consumed one-shots (a `repeat` placement is never
// spent), and the right-click door handing the row id to the host WITHOUT
// leaking the gesture to the map canvas. Coverage split: the withConsumedMarks
// / consume pure math is pinned in services/maps/placedEncounters.test.js;
// the formatEncounterName table in encountersService.test.js; the menu
// itself in PlacedEncounterContextMenu.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig';
import PlacedEncounterLayer from './PlacedEncounterLayer.jsx';

const PLACEMENTS = [
    { id: 'p-hidden', encounterId: 'goblin-ambush', col: 2, row: 3, repeat: false, visible: false },
    { id: 'p-visible', encounterId: 'wolf-trail', col: 5, row: 5, repeat: false, visible: true },
    // No `visible` key at all — the drop default must still read as hidden (ambush-safe).
    { id: 'p-unmarked', encounterId: 'silent-pit', col: 4, row: 1, repeat: false },
];

const markers = () => Array.from(document.querySelectorAll('.placed-encounter-marker'));

const opacityOf = (label) => {
    const marker = markers().find((m) => m.querySelector('text')?.textContent === label);
    expect(marker, `a marker labelled ${label}`).toBeTruthy();
    return Number(marker.getAttribute('opacity'));
};

function renderLayer({ placedEncounters = PLACEMENTS, consumedPlacements = [], isLocalhost = true, onMarkerContextMenu = vi.fn() } = {}) {
    const handlers = { onMarkerContextMenu };
    render(
        <svg>
            <PlacedEncounterLayer
                placedEncounters={placedEncounters}
                consumedPlacements={consumedPlacements}
                isLocalhost={isLocalhost}
                {...handlers}
            />
        </svg>
    );
    return handlers;
}

describe('PlacedEncounterLayer — the POI visibility law', () => {
    it('GM face: every hidden-shaped row DIMMED at HIDDEN_MARKER_OPACITY, revealed rows full opacity', () => {
        renderLayer();
        expect(opacityOf('Goblin Ambush')).toBe(HIDDEN_MARKER_OPACITY);
        // A row with NO visible key is hidden too — `visible !== true`, ambush-safe.
        expect(opacityOf('Silent Pit')).toBe(HIDDEN_MARKER_OPACITY);
        expect(opacityOf('Wolf Trail')).toBe(1);
    });

    it('LAN players see NOTHING hidden — only the revealed shared face', () => {
        renderLayer({ isLocalhost: false });
        expect(markers()).toHaveLength(1); // only the revealed wolf-trail
        expect(screen.queryByText('Goblin Ambush')).toBeNull();
        expect(screen.queryByText('Silent Pit')).toBeNull();
        expect(screen.getByText('Wolf Trail')).toBeTruthy();
    });
});

describe('PlacedEncounterLayer — the spent face', () => {
    it('a consumed one-shot renders spent (spent class + opacity below the hidden dim)', () => {
        renderLayer({ consumedPlacements: ['p-visible'] });
        const spent = markers().find((m) => m.classList.contains('placed-encounter-spent'));
        expect(spent).toBeTruthy();
        expect(Number(spent.getAttribute('opacity'))).toBeLessThan(HIDDEN_MARKER_OPACITY);
    });

    it('a repeat placement is NEVER spent even when its id rides the consumed marks', () => {
        renderLayer({
            placedEncounters: [{ id: 'p-repeat', encounterId: 'endless-hunt', col: 1, row: 1, repeat: true, visible: true }],
            consumedPlacements: ['p-repeat'],
        });
        expect(document.querySelector('.placed-encounter-spent')).toBeNull();
        expect(Number(markers()[0].getAttribute('opacity'))).toBe(1);
    });
});

describe('PlacedEncounterLayer — the right-click door', () => {
    it('marker gestures stay on the marker: the row id reaches the host, nothing leaks to the map canvas', () => {
        const onMarkerContextMenu = vi.fn();
        const rootPointerDown = vi.fn();
        const rootContextMenu = vi.fn();
        // Own render: the parent svg's spies ARE the assertion surface —
        // HexMap's real svg root captures pointers for pan/paint, so a leaked
        // pointerdown would retarget clicks off the marker (the POILayer
        // capture-seam bug family, pinned there in POILayer.enter-click.test.jsx).
        render(
            <svg onPointerDown={rootPointerDown} onContextMenu={rootContextMenu}>
                <PlacedEncounterLayer
                    placedEncounters={PLACEMENTS}
                    consumedPlacements={[]}
                    isLocalhost
                    onMarkerContextMenu={onMarkerContextMenu}
                />
            </svg>
        );
        const hit = markers()[0].querySelector('.placed-encounter-hit');
        fireEvent.pointerDown(hit, { button: 0 });
        fireEvent.contextMenu(hit);
        // Stopped, not swallowed: the host received the row id exactly once...
        expect(onMarkerContextMenu).toHaveBeenCalledTimes(1);
        expect(onMarkerContextMenu).toHaveBeenCalledWith('p-hidden');
        // ...and the map canvas saw neither gesture.
        expect(rootPointerDown).not.toHaveBeenCalled();
        expect(rootContextMenu).not.toHaveBeenCalled();
    });
});