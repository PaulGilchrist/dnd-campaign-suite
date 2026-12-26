// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// Quest status pins (map-campaign-weave §3): the zoom gate (pins wait for
// POI_MINOR_LABEL_ZOOM like minor labels — EXCEPT in big-picture mode), the
// quest-pin-<questId> testids the discoverability contract names, the
// status-colored fills + settled fade (the map is a history surface), and the
// multi-quest fan on one POI.
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import QuestPinLayer from './QuestPinLayer.jsx';

const POI = (id, col = 4) => ({ id, type: 'settlement', label: id, col, row: 4, visible: true });
const quest = (id, status) => ({ id, name: `Quest ${id}`, status });

const renderLayer = (questPins, zoom, bigPicture = false) => render(
    <svg width="600" height="600">
        <QuestPinLayer questPins={questPins} zoom={zoom} bigPicture={bigPicture} />
    </svg>,
);

describe('QuestPinLayer — gating', () => {
    // POI_MINOR_LABEL_ZOOM is 1.5 (outdoorConfig) — the cases straddle it.
    const one = [{ quest: quest('q-1', 'active'), poi: POI('p-1') }];
    it.each([
        { name: 'below the minor-label zoom gate (fit-zoom world boards stay clean)', pins: one, zoom: 1.0, bigPicture: false, visible: false },
        { name: 'at the gate', pins: one, zoom: 1.5, bigPicture: false, visible: true },
        { name: 'in big-picture mode the gate lifts (the atlas view is the point)', pins: one, zoom: 0.5, bigPicture: true, visible: true },
        { name: 'with no pins', pins: [], zoom: 3, bigPicture: false, visible: false },
    ])('$name', ({ pins, zoom, bigPicture, visible }) => {
        const { container } = renderLayer(pins, zoom, bigPicture);
        const layer = container.querySelector('.quest-pin-layer');
        if (visible) expect(layer).not.toBeNull();
        else expect(layer).toBeNull();
    });
});

describe('QuestPinLayer — status faces', () => {
    it('gives each status its quest-pin testid, ink color, and settled fade', () => {
        const { container } = renderLayer([
            { quest: quest('q-1', 'active'), poi: POI('p-1') },
            { quest: quest('q-2', 'completed'), poi: POI('p-2', 6) },
            { quest: quest('q-3', 'failed'), poi: POI('p-3', 8) },
        ], 2);

        // QuestStatusPill.css ink tones: active green, completed blue, failed
        // red. Active pins stay full; settled pins FADE (opacity 0.45) rather
        // than disappear — the map is a history surface.
        const expected = {
            'q-1': { fill: '#34d399', opacity: '1' },
            'q-2': { fill: '#60a5fa', opacity: '0.45' },
            'q-3': { fill: '#f87171', opacity: '0.45' },
        };
        for (const [id, { fill, opacity }] of Object.entries(expected)) {
            const pin = container.querySelector(`[data-testid="quest-pin-${id}"]`);
            expect(pin).not.toBeNull();
            expect(pin.querySelector('circle').getAttribute('fill')).toBe(fill);
            expect(pin.getAttribute('opacity')).toBe(opacity);
        }
    });

    it('fans multiple quests on one POI out horizontally, centered on the hex', () => {
        const { container } = renderLayer([
            { quest: quest('q-1', 'active'), poi: POI('p-1') },
            { quest: quest('q-2', 'active'), poi: POI('p-1') },
            { quest: quest('q-3', 'active'), poi: POI('p-1') },
        ], 2);

        const pins = [...container.querySelectorAll('.quest-pin')];
        expect(pins).toHaveLength(3);
        const xs = pins.map(p => Number(p.getAttribute('transform').match(/translate\(([-\d.]+)/)[1]));
        // Centered fan: three distinct x positions, equally spaced.
        expect(xs[0]).toBeLessThan(xs[1]);
        expect(xs[1]).toBeLessThan(xs[2]);
        expect(xs[1] - xs[0]).toBe(xs[2] - xs[1]);
    });
});
