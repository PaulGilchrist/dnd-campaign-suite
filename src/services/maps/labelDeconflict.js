// P2-01: indoor token name-label collision handling — the stack/offset/hide
// rules. The 2D board scales UNIFORMLY (SVG viewBox / zoom), so label
// collisions are GEOMETRIC (adjacent or same-cell tokens), not font scaling:
// a name wider than one cell overlaps its neighbour at every zoom. This module
// resolves them deterministically:
//
//   1. PRIORITY — selected/dragging tokens are placed first (their label is
//      never sacrificed to a neighbour's); the rest keep array order (stable).
//   2. STACK/OFFSET — each label tries its natural slot under the disc, then
//      up to MAX_LABEL_STACKS downward steps (the VTT norm: names march down
//      the board instead of painting over each other).
//   3. HIDE — a label that still collides after every step is HIDDEN (the
//      token keeps disc + portrait/initial + status chips; the name stays on
//      the title tooltip and the context menu).
//
// Geometry constants mirror Map.css `.creature-name` (14px bold) and the
// token lane's label slot (y = cy + RADIUS - 4, dominantBaseline central).
// Width is an estimate (char count × per-char px) — pure, headless-testable,
// no DOM measurement lane.
//
// CONSERVATIVE EDGE (documented): the container assumes every token carries a
// label because hideLabel is a per-token runtime cosmetics read (a per-token
// hook law — the container must not bulk-read buckets). A hideLabel token
// therefore still RESERVES its label slot, pushing neighbours one step down.
// Deterministic and collision-free (the batch's law); the reserved slot is
// the price of keeping the per-token reactivity law.

export const LABEL_CHAR_WIDTH = 8.4; // px per char at 14px bold
export const LABEL_HEIGHT = 18;
export const LABEL_STACK_STEP = 20;
export const MAX_LABEL_STACKS = 2;
export const LABEL_BASE_DY = -4; // the token lane's natural slot offset

const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * @param {Array<{id: string, cx: number, cy: number, radius: number,
 *                name: string, priority?: number}>} tokens
 * @returns {Map<string, {dy: number, hidden: boolean}>} per-token label slot
 */
export function deconflictTokenLabels(tokens) {
    const placed = [];
    const layout = new Map();
    const ordered = [...tokens]
        .map((t, i) => ({ t, i }))
        .sort((a, b) => ((b.t.priority || 0) - (a.t.priority || 0)) || (a.i - b.i));
    for (const { t } of ordered) {
        const w = Math.max(1, String(t.name || '').length) * LABEL_CHAR_WIDTH;
        let dy = LABEL_BASE_DY;
        let rect = null;
        for (let stack = 0; stack <= MAX_LABEL_STACKS; stack += 1) {
            if (stack > 0) dy += LABEL_STACK_STEP;
            const y = t.cy + t.radius + dy;
            const candidate = {
                x0: t.cx - w / 2, x1: t.cx + w / 2,
                y0: y - LABEL_HEIGHT / 2, y1: y + LABEL_HEIGHT / 2,
            };
            if (!placed.some((p) => overlaps(p, candidate))) {
                rect = candidate;
                break;
            }
        }
        if (rect) placed.push(rect);
        layout.set(t.id, { dy, hidden: !rect });
    }
    return layout;
}
