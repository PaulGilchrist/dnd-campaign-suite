// P1-05 (visual-enhancement-plan): backing plate for 3D label sprites.
//
// White stroked text reads fine over dark terrain but dissolves over pale
// sky, atmospheric haze, and plaza tiles. A translucent dark rounded plate
// behind the glyphs keeps every label readable on every background — the one
// plate law shared by all three 3D surfaces (hex, settlement, indoor).
//
// Pure canvas draw with the context injected: no three.js dependency and no
// jsdom 2D-context requirement, so the geometry is unit-testable with a stub.
export const LABEL_PLATE_FILL = 'rgba(8, 10, 14, 0.5)';

export function drawLabelPlate(ctx, {
    centerX,
    textHalfWidth,
    canvasWidth,
    canvasHeight,
    padX = 14,
    insetY = 10,
    radius = 16,
}) {
    // Partial 2D contexts (the headless census tests' canvas stubs) skip the
    // plate; a real browser context always has the path API and always draws.
    if (!ctx || typeof ctx.beginPath !== 'function') return;
    // The plate never escapes the canvas: long names widen the canvas to fit
    // the glyphs, short names ride a minimum width with slack either side.
    const half = Math.min(textHalfWidth + padX, canvasWidth / 2 - 2);
    const top = insetY;
    const bottom = canvasHeight - insetY;
    const left = centerX - half;
    const right = centerX + half;
    const r = Math.min(radius, half, (bottom - top) / 2);
    ctx.beginPath();
    ctx.moveTo(left + r, top);
    ctx.lineTo(right - r, top);
    ctx.arcTo(right, top, right, top + r, r);
    ctx.lineTo(right, bottom - r);
    ctx.arcTo(right, bottom, right - r, bottom, r);
    ctx.lineTo(left + r, bottom);
    ctx.arcTo(left, bottom, left, bottom - r, r);
    ctx.lineTo(left, top + r);
    ctx.arcTo(left, top, left + r, top, r);
    ctx.closePath();
    ctx.fillStyle = LABEL_PLATE_FILL;
    ctx.fill();
}
