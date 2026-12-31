import { describe, it, expect, vi } from 'vitest';
import { drawMonogramDisc, MONOGRAM_BG, MONOGRAM_FG } from './tokenMonogram.js';

// Recording stub: jsdom has no 2D canvas context (same constraint as the
// label-plate lane), so the pure draw is exercised against a call recorder.
const stubCtx = () => {
    const calls = [];
    const rec = (name) => (...args) => calls.push({ name, args });
    return {
        calls,
        beginPath: rec('beginPath'),
        arc: rec('arc'),
        fill: rec('fill'),
        stroke: rec('stroke'),
        fillText: rec('fillText'),
        set fillStyle(v) { calls.push({ name: 'fillStyle', args: [v] }); },
        set strokeStyle(v) { calls.push({ name: 'strokeStyle', args: [v] }); },
        set font(v) { calls.push({ name: 'font', args: [v] }); },
        set textAlign(v) { calls.push({ name: 'textAlign', args: [v] }); },
        set textBaseline(v) { calls.push({ name: 'textBaseline', args: [v] }); },
    };
};

describe('drawMonogramDisc', () => {
    it('paints the dark disc, the stroke ring, and the uppercase initial', () => {
        const ctx = stubCtx();
        drawMonogramDisc(ctx, 'e', '3a82d2');
        const by = (n) => ctx.calls.filter((c) => c.name === n);
        expect(by('beginPath')).toHaveLength(1);
        expect(by('arc')).toHaveLength(1);
        expect(by('fillStyle')[0].args[0]).toBe(MONOGRAM_BG);
        expect(by('strokeStyle')[0].args[0]).toBe('#3a82d2');
        expect(by('fillText')[0].args[0]).toBe('E');
        expect(by('fillText')[0].args[1]).toBe(64);
    });

    it('falls back to "?" for a blank name', () => {
        const ctx = stubCtx();
        drawMonogramDisc(ctx, '', 'ffffff');
        const fillText = ctx.calls.filter((c) => c.name === 'fillText');
        expect(fillText[0].args[0]).toBe('?');
    });

    it('no-ops on a partial 2D context (headless census stubs)', () => {
        const ctx = { fillText: vi.fn() };
        expect(() => drawMonogramDisc(ctx, 'g', '000000')).not.toThrow();
        expect(ctx.fillText).not.toHaveBeenCalled();
    });

    it('uses the shared foreground white for the glyph', () => {
        const ctx = stubCtx();
        drawMonogramDisc(ctx, 'x', '123456');
        const styles = ctx.calls.filter((c) => c.name === 'fillStyle').map((c) => c.args[0]);
        expect(styles).toContain(MONOGRAM_FG);
    });
});
