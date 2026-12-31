// Shared 3D pick/highlight math (plan 3d-gameplay Phase 1) — the raycast lane
// every 3D scene (indoor / hex / settlement) builds its hover highlight,
// click-to-move, ruler and overlay-wand input on. THREE is INJECTED (the
// createOverlayGroup(THREE, ...) precedent in map3dSpellOverlays.js) so the
// module stays headless-testable and scene-agnostic; the scenes own their
// camera/renderer and call in.

/** Client pixels → normalized device coords for a canvas's own bounding box. */
export function ndcFromClient(dom, clientX, clientY) {
    const rect = dom.getBoundingClientRect();
    return {
        x: ((clientX - rect.left) / rect.width) * 2 - 1,
        y: -((clientY - rect.top) / rect.height) * 2 + 1,
    };
}

/**
 * Intersect the camera ray through `ndc` with the horizontal plane y=planeY.
 * Returns the world point, or null when the ray is parallel to the plane or
 * points away from it (an honest absence — never a fabricated hit).
 */
export function floorHit(THREE, camera, ndc, planeY = 0) {
    const origin = camera.position;
    const dir = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(camera).sub(origin).normalize();
    if (Math.abs(dir.y) < 1e-6) return null;
    const t = (planeY - origin.y) / dir.y;
    if (t <= 0) return null;
    return new THREE.Vector3(origin.x + dir.x * t, planeY, origin.z + dir.z * t);
}

/**
 * World point → grid cell, or null when the point falls outside the board.
 * Picking beyond the edge is an honest absence, never a clamp-to-edge lie
 * (the theater-of-the-mind law: the board is what it is).
 */
export function cellFromWorld(point, cellSize, half, gridSize) {
    if (!point) return null;
    const gridX = Math.floor((point.x + half) / cellSize);
    const gridY = Math.floor((point.z + half) / cellSize);
    if (gridX < 0 || gridY < 0 || gridX >= gridSize || gridY >= gridSize) return null;
    return { gridX, gridY };
}

/**
 * A THICK grid lattice as merged quads — the "user asked for it" face. WebGL
 * ignores linewidth, so prominence has to come from real geometry width: one
 * quad per grid line on both axes, merged into a single BufferGeometry on the
 * XY plane (caller rotates/positions it onto the floor). lineWidth is in world
 * units. divisions+1 lines per axis.
 */
export function gridLatticeGeometry(THREE, size, divisions, lineWidth) {
    const half = lineWidth / 2;
    const pos = [];
    for (let i = 0; i <= divisions; i++) {
        const t = (i * size) / divisions;
        // Vertical line at x=t (quad on XY: x across, y along the board).
        pos.push(
            t - half, 0, 0, t + half, 0, 0, t + half, size, 0,
            t - half, 0, 0, t + half, size, 0, t - half, size, 0);
        // Horizontal line at y=t.
        pos.push(
            0, t - half, 0, size, t - half, 0, size, t + half, 0,
            0, t - half, 0, size, t + half, 0, 0, t + half, 0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return geo;
}

/**
 * A flat square FRAME mesh — the hover highlight / token footprint primitive.
 * A Shape with a square hole: real geometry width, because WebGL ignores
 * linewidth and a 1px LineSegments vanished at grazing orbit angles and play
 * zoom (live-caught 2026-12-31). The mesh lies on the XY plane; the caller
 * rotates/positions it. frameWidth must be < outerHalf.
 */
export function squareFrameMesh(THREE, outerHalf, frameWidth, color, opacity) {
    const inner = outerHalf - frameWidth;
    const shape = new THREE.Shape();
    shape.moveTo(-outerHalf, -outerHalf);
    shape.lineTo(outerHalf, -outerHalf);
    shape.lineTo(outerHalf, outerHalf);
    shape.lineTo(-outerHalf, outerHalf);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-inner, -inner);
    hole.lineTo(inner, -inner);
    hole.lineTo(inner, inner);
    hole.lineTo(-inner, inner);
    hole.closePath();
    shape.holes.push(hole);
    return new THREE.Mesh(
        new THREE.ShapeGeometry(shape),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
}
