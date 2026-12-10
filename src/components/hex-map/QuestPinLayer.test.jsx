// @maintained-by-ai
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
    it('renders nothing below the minor-label zoom gate (world boards stay clean at fit-zoom)', () => {
        const { container } = renderLayer([{ quest: quest('q-1', 'active'), poi: POI('p-1') }], 1.0);
        expect(container.querySelector('.quest-pin-layer')).toBeNull();
    });

    it('renders pins at/above the gate', () => {
        const { container } = renderLayer([{ quest: quest('q-1', 'active'), poi: POI('p-1') }], 1.5);
        expect(container.querySelector('.quest-pin-layer')).not.toBeNull();
    });

    it('big-picture mode lifts the gate (the atlas view is the point)', () => {
        const { container } = renderLayer([{ quest: quest('q-1', 'active'), poi: POI('p-1') }], 0.5, true);
        expect(container.querySelector('[data-testid="quest-pin-q-1"]')).not.toBeNull();
    });

    it('renders nothing with no pins', () => {
        const { container } = renderLayer([], 3);
        expect(container.querySelector('.quest-pin-layer')).toBeNull();
    });
});

describe('QuestPinLayer — status faces', () => {
    it('carries the quest-pin-<questId> testid + a status-colored head', () => {
        const { container } = renderLayer([
            { quest: quest('q-1', 'active'), poi: POI('p-1') },
            { quest: quest('q-2', 'completed'), poi: POI('p-2', 6) },
            { quest: quest('q-3', 'failed'), poi: POI('p-3', 8) },
        ], 2);

        const pin1 = container.querySelector('[data-testid="quest-pin-q-1"]');
        const pin2 = container.querySelector('[data-testid="quest-pin-q-2"]');
        const pin3 = container.querySelector('[data-testid="quest-pin-q-3"]');
        expect(pin1).not.toBeNull();
        expect(pin2).not.toBeNull();
        expect(pin3).not.toBeNull();

        // QuestStatusPill.css ink tones: active green, completed blue, failed red.
        expect(pin1.querySelector('circle').getAttribute('fill')).toBe('#34d399');
        expect(pin2.querySelector('circle').getAttribute('fill')).toBe('#60a5fa');
        expect(pin3.querySelector('circle').getAttribute('fill')).toBe('#f87171');
    });

    it('completed/failed pins FADE rather than disappear (history surface); active pins stay full', () => {
        const { container } = renderLayer([
            { quest: quest('q-active', 'active'), poi: POI('p-1') },
            { quest: quest('q-done', 'completed'), poi: POI('p-2', 6) },
            { quest: quest('q-failed', 'failed'), poi: POI('p-3', 8) },
        ], 2);

        expect(container.querySelector('[data-testid="quest-pin-q-active"]').getAttribute('opacity')).toBe('1');
        expect(container.querySelector('[data-testid="quest-pin-q-done"]').getAttribute('opacity')).toBe('0.45');
        expect(container.querySelector('[data-testid="quest-pin-q-failed"]').getAttribute('opacity')).toBe('0.45');
    });

    it('fans multiple quests on one POI out horizontally (centered on the hex)', () => {
        const { container } = renderLayer([
            { quest: quest('q-1', 'active'), poi: POI('p-1') },
            { quest: quest('q-2', 'active'), poi: POI('p-1') },
            { quest: quest('q-3', 'active'), poi: POI('p-1') },
        ], 2);

        const pins = [...container.querySelectorAll('.quest-pin')];
        expect(pins).toHaveLength(3);
        const xs = pins.map(p => Number(p.getAttribute('transform').match(/translate\(([-\d.]+)/)[1]));
        // Centered fan: the middle pin sits on the hex axis, neighbors ±10.
        expect(xs).toEqual([xs[1] - 10, xs[1], xs[1] + 10]);
    });

    it('unknown statuses read as the active face (the display canon\'s normalize law)', () => {
        const { container } = renderLayer([{ quest: quest('q-x', 'archived'), poi: POI('p-1') }], 2);
        const pin = container.querySelector('[data-testid="quest-pin-q-x"]');
        expect(pin.querySelector('circle').getAttribute('fill')).toBe('#34d399');
        expect(pin.getAttribute('opacity')).toBe('1');
    });
});