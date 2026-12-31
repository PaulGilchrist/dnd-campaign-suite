// P2-02 lane: the thumbnail painting service. jsdom carries no canvas context,
// so the painters are pinned against a recording fake ctx — the bytes that
// matter are WHICH primitives fire per doc type (walls blocks, hex fills,
// road strokes, roof rects) and the honest refusals (null ctx, unknown type).
import { describe, it, expect } from 'vitest';
import { drawMapThumbnail } from './mapThumbnail.js';

const fakeCanvas = () => {
    const calls = [];
    const rec = (name) => (...args) => calls.push([name, ...args]);
    let fillStyleValue = '';
    const ctx = {
        calls,
        get fillStyle() { return fillStyleValue; },
        set fillStyle(v) { fillStyleValue = v; calls.push(['fillStyle', v]); },
        strokeStyle: '',
        lineWidth: 0,
        lineCap: '',
        fillRect: rec('fillRect'),
        beginPath: rec('beginPath'),
        arc: rec('arc'),
        fill: rec('fill'),
        moveTo: rec('moveTo'),
        lineTo: rec('lineTo'),
        closePath: rec('closePath'),
        stroke: rec('stroke'),
    };
    return { canvas: { width: 96, height: 96, getContext: (kind) => (kind === '2d' ? ctx : null) }, ctx, calls };
};

describe('drawMapThumbnail', () => {
    it('indoor: bg fill + one block per wall + one dot per player', () => {
        const { canvas, ctx } = fakeCanvas();
        const ok = drawMapThumbnail(canvas, {
            type: 'indoor',
            gridSize: 10,
            bgFill: '#123456',
            walls: ['0,0', '1,2'],
            players: [{ gridX: 2, gridY: 3 }],
        });
        expect(ok).toBe(true);
        expect(ctx.calls[0]).toEqual(['fillStyle', '#123456']);
        const rects = ctx.calls.filter(c => c[0] === 'fillRect');
        expect(rects).toHaveLength(3); // bg + 2 walls
        expect(ctx.calls.filter(c => c[0] === 'arc')).toHaveLength(1);
    });

    it('indoor skips malformed wall keys and non-finite players honestly', () => {
        const { canvas, ctx } = fakeCanvas();
        drawMapThumbnail(canvas, {
            type: 'indoor',
            gridSize: 10,
            walls: ['nope', '3,4'],
            players: [{ gridX: 'x', gridY: 1 }],
        });
        const rects = ctx.calls.filter(c => c[0] === 'fillRect');
        expect(rects).toHaveLength(2); // bg + the one valid wall
        expect(ctx.calls.filter(c => c[0] === 'arc')).toHaveLength(0);
    });

    it('outdoor: one hex path fill per hex on the grid (rows ride gridSize — the board law)', () => {
        const { canvas, ctx } = fakeCanvas();
        const ok = drawMapThumbnail(canvas, {
            type: 'outdoor',
            hexCols: 2,
            gridSize: 2,
            terrain: { '0,0': 'forest', '1,0': 'water', '0,1': 'plains', '1,1': 'mountains' },
        });
        expect(ok).toBe(true);
        expect(ctx.calls.filter(c => c[0] === 'beginPath')).toHaveLength(4);
        expect(ctx.calls.filter(c => c[0] === 'fill')).toHaveLength(4);
        // Every hex draws six corners: moveTo once + lineTo five per hex.
        expect(ctx.calls.filter(c => c[0] === 'moveTo')).toHaveLength(4);
        expect(ctx.calls.filter(c => c[0] === 'lineTo')).toHaveLength(20);
    });

    it('settlement: ground + one stroke per road + one roof rect per building', () => {
        const { canvas, ctx } = fakeCanvas();
        const ok = drawMapThumbnail(canvas, {
            type: 'settlement',
            gridSize: 20,
            roads: [{ id: 'r1', width: 2, cells: ['1,1', '5,1', '9,1'] }],
            buildings: [
                { type: 'inn', x: 2, y: 4, w: 4, h: 3 },
                { type: 'unknown_kind', x: 8, y: 8, w: 2, h: 2 },
            ],
        });
        expect(ok).toBe(true);
        expect(ctx.calls.filter(c => c[0] === 'stroke')).toHaveLength(1);
        const rects = ctx.calls.filter(c => c[0] === 'fillRect');
        expect(rects).toHaveLength(3); // ground + 2 buildings
    });

    it('refuses honestly: null context, unknown type, missing doc', () => {
        const noCtx = { width: 96, height: 96, getContext: () => null };
        expect(drawMapThumbnail(noCtx, { type: 'indoor' })).toBe(false);
        const { canvas } = fakeCanvas();
        expect(drawMapThumbnail(canvas, { type: 'commute' })).toBe(false);
        expect(drawMapThumbnail(canvas, null)).toBe(false);
        expect(drawMapThumbnail(null, { type: 'indoor' })).toBe(false);
    });
});
