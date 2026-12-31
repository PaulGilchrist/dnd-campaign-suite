// P1-07 (visual-enhancement-plan): the designed fallback token face — an
// initial monogram on a dark disc with the token's stroke ring. Both 3D
// surfaces (indoor map3dScene, settlement3dScene) build identical tokens, so
// the canvas draw lives here ONCE.
//
// Pure canvas draw with the context injected and a partial-context guard:
// the headless census/last-known suites stub HTMLCanvasElement.getContext
// with objects that lack the path API — a real browser context always draws.
export const MONOGRAM_BG = '#101014';
export const MONOGRAM_FG = '#ffffff';

// The headless suites stub THREE.Color with plain objects (no getHexString) —
// normalize here so the monogram lane never crashes a census build.
export function monogramRingHex(color) {
    return color && typeof color.getHexString === 'function' ? color.getHexString() : 'ffffff';
}

export function drawMonogramDisc(ctx, letter, ringHex) {
    if (!ctx || typeof ctx.beginPath !== 'function') return;
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fillStyle = MONOGRAM_BG;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = `#${ringHex}`;
    ctx.stroke();
    ctx.font = 'bold 68px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = MONOGRAM_FG;
    ctx.fillText((letter || '?').toUpperCase(), 64, 68);
}
