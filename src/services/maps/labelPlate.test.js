import { describe, it, expect, vi } from 'vitest';
import { drawLabelPlate, LABEL_PLATE_FILL } from './labelPlate.js';

// Recording stub: jsdom has no 2D canvas context (the label lane's own
// comment pins that), so the pure draw is exercised against a call recorder.
const stubCtx = () => {
    const calls = [];
    const rec = (name) => (...args) => calls.push({ name, args });
    return {
        calls,
        beginPath: rec('beginPath'),
        moveTo: rec('moveTo'),
        lineTo: rec('lineTo'),
        arcTo: rec('arcTo'),
        closePath: rec('closePath'),
        fill: rec('fill'),
        set fillStyle(v) { this._fill = v; calls.push({ name: 'fillStyle', args: [v] }); },
        get fillStyle() { return this._fill; },
    };
};

describe('drawLabelPlate', () => {
    it('fills one closed rounded plate with the shared translucent dark fill', () => {
        const ctx = stubCtx();
        drawLabelPlate(ctx, { centerX: 256, textHalfWidth: 80, canvasWidth: 512, canvasHeight: 128 });
        const names = ctx.calls.map((c) => c.name);
        expect(names[0]).toBe('beginPath');
        expect(names).toContain('closePath');
        expect(names.filter((n) => n === 'arcTo')).toHaveLength(4);
        expect(names[names.length - 1]).toBe('fill');
        expect(ctx.fillStyle).toBe(LABEL_PLATE_FILL);
    });

    it('clamps the plate half-width to the canvas so long names never escape', () => {
        const ctx = stubCtx();
        drawLabelPlate(ctx, { centerX: 100, textHalfWidth: 500, canvasWidth: 200, canvasHeight: 128 });
        const xs = ctx.calls.filter((c) => c.name === 'moveTo' || c.name === 'lineTo').flatMap((c) => c.args);
        expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...xs)).toBeLessThanOrEqual(200);
    });

    it('stays inside the vertical inset band', () => {
        const ctx = stubCtx();
        drawLabelPlate(ctx, { centerX: 256, textHalfWidth: 80, canvasWidth: 512, canvasHeight: 128, insetY: 10 });
        // moveTo/lineTo carry (x, y); arcTo carries (x1, y1, x2, y2, r) —
        // both y slots are path points.
        const ys = [];
        for (const c of ctx.calls) {
            if (c.name === 'moveTo' || c.name === 'lineTo') ys.push(c.args[1]);
            if (c.name === 'arcTo') { ys.push(c.args[1]); ys.push(c.args[3]); }
        }
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
        expect(Math.max(...ys)).toBeLessThanOrEqual(118);
    });

    it('no-ops on a partial 2D context (headless census stubs)', () => {
        const ctx = { strokeText: vi.fn(), fillText: vi.fn() };
        expect(() => drawLabelPlate(ctx, { centerX: 256, textHalfWidth: 80, canvasWidth: 512, canvasHeight: 128 })).not.toThrow();
        expect(ctx.strokeText).not.toHaveBeenCalled();
    });
});
