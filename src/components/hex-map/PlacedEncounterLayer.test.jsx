// Lane: PlacedEncounterLayer — the map-side face of the R7 placedEncounters
// rows (encounter-map-bindings Phase 1). The pinned laws: the POI visibility
// law (hidden = GM-dimmed at HIDDEN_MARKER_OPACITY, LAN-invisible), the spent
// face for consumed one-shots (a `repeat` placement is never spent), the
// formatted-name label, and the right-click door handing the row id to the
// host (which GM-gates it).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig';
import PlacedEncounterLayer from './PlacedEncounterLayer.jsx';

const PLACEMENTS = [
    { id: 'p-hidden', encounterId: 'goblin-ambush', col: 2, row: 3, repeat: false, visible: false },
    { id: 'p-visible', encounterId: 'wolf-trail', col: 5, row: 5, repeat: false, visible: true },
];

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

const markers = () => Array.from(document.querySelectorAll('.placed-encounter-marker'));

describe('PlacedEncounterLayer — the POI visibility law', () => {
    it('renders a hidden placement DIMMED for the GM', () => {
        renderLayer();
        const hidden = markers().find((m) => m.querySelector('text')?.textContent === 'Goblin Ambush');
        expect(hidden).toBeTruthy();
        expect(Number(hidden.getAttribute('opacity'))).toBe(HIDDEN_MARKER_OPACITY);
    });

    it('renders a visible placement at full opacity for the GM', () => {
        renderLayer();
        const visible = markers().find((m) => m.querySelector('text')?.textContent === 'Wolf Trail');
        expect(visible).toBeTruthy();
        expect(Number(visible.getAttribute('opacity'))).toBe(1);
    });

    it('hides hidden placements from LAN players entirely (they see NOTHING)', () => {
        renderLayer({ isLocalhost: false });
        expect(markers()).toHaveLength(1); // only the revealed wolf-trail
        expect(screen.queryByText('Goblin Ambush')).toBeNull();
        expect(screen.getByText('Wolf Trail')).toBeTruthy();
    });

    it('shows revealed placements to LAN players (the reveal is a shared face)', () => {
        renderLayer({ isLocalhost: false });
        expect(screen.getByText('Wolf Trail')).toBeTruthy();
    });
});

describe('PlacedEncounterLayer — the spent face', () => {
    it('a consumed one-shot renders spent (dimmer class + dimmed opacity)', () => {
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

    it('an absent consumedPlacements list renders every row unconsumed (the guard, not a fallback)', () => {
        renderLayer({ consumedPlacements: undefined });
        expect(document.querySelector('.placed-encounter-spent')).toBeNull();
        expect(markers()).toHaveLength(PLACEMENTS.length);
    });
});

describe('PlacedEncounterLayer — the right-click door', () => {
    it('contextmenu on a marker hands the row id to the host', () => {
        const onMarkerContextMenu = vi.fn();
        renderLayer({ onMarkerContextMenu });
        const hit = markers()[0].querySelector('.placed-encounter-hit');
        fireEvent.contextMenu(hit);
        expect(onMarkerContextMenu).toHaveBeenCalledTimes(1);
        expect(onMarkerContextMenu).toHaveBeenCalledWith('p-hidden');
    });

    it('an empty placement list renders no markers (key absence is the canonical shape)', () => {
        renderLayer({ placedEncounters: [] });
        expect(markers()).toHaveLength(0);
    });
});
