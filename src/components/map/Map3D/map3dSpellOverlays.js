import { toGrid, OverlayShape, DEFAULTS, OVERLAY_STROKE_ALPHA } from '../../../models/SpellOverlay.js';
import { CELL_SIZE } from '../../../config/mapConfig.js';

// 1 grid cell = 5 feet; toGrid() * CELL_SIZE converts feet to world units (1 ft = 8 units).
export const ftToUnits = (ft) => toGrid(ft) * CELL_SIZE;

// Spell effects occupy 10 feet (2 cells) of vertical space, matching the dungeon walls.
export const EFFECT_HEIGHT = 2 * CELL_SIZE;

// Draw just above the fog volume (renderOrder 1000) so overlays stay visible
// through fog, mirroring the 2D overlay layer which renders above FogOverlay.
const OVERLAY_RENDER_ORDER = 1001;
const OUTLINE_RENDER_ORDER = 1002;
// 3D presence floor (owner feedback 2026-12-31: an overlay "looked 2D"): the
// stored row's 0.07 fill alpha is a subtle 2D tint; a 3D volume that thin is a
// flat wash no lighting can rescue. The 3D surface renders its fill at no less
// than this opacity so the Lambert shading has something to shade. The stored
// row color is untouched (2D parity) — only the 3D presentation lifts it.
const OVERLAY_3D_MIN_OPACITY = 0.2;
const RGBA_PATTERN = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/;
const FALLBACK_MATCH = RGBA_PATTERN.exec(DEFAULTS.sphere.color);

export function parseOverlayColor(THREE, color) {
    const match = color && RGBA_PATTERN.exec(color);
    if (!match) {
        console.error(`[map3dSpellOverlays] Unrecognized overlay color: ${color}`);
    }
    const [, r, g, b, a] = match || FALLBACK_MATCH;
    return {
        // The overlay UI emits sRGB display colors; convert to the linear
        // working space like the rest of the scene does for hex strings.
        color: new THREE.Color().setRGB(Number(r) / 255, Number(g) / 255, Number(b) / 255, THREE.SRGBColorSpace),
        alpha: Number(a),
    };
}

// Box rim + cylinder/cone rims, echoing the 2D stroke.
function addOutline(THREE, group, geometry, color) {
    const line = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry, 15),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: OVERLAY_STROKE_ALPHA, depthTest: false }));
    line.renderOrder = OUTLINE_RENDER_ORDER;
    group.add(line);
}

// The wand's placement-cursor tint (plan 3d-gameplay Phase 3): the committed
// row's 0.07 fill alpha reads invisible as a hover cursor on a dark board, so
// the preview rides the row's own hue at GHOST_PREVIEW_ALPHA. A non-rgba color
// passes through untouched — parseOverlayColor downstream owns the loud
// refusal (one error site, never two).
export const GHOST_PREVIEW_ALPHA = 0.3;
const TRAILING_ALPHA = /,[\d.]+\)$/;
export const ghostOverlayColor = (color) =>
    TRAILING_ALPHA.test(color || '') ? color.replace(TRAILING_ALPHA, `,${GHOST_PREVIEW_ALPHA})`) : color;

// Sphere geometry (extracted to keep createOverlayGroup inside the complexity
// ratchet): a FULL sphere when airborne — nothing to bury, and "centered at
// this altitude" is the exact mental model for a Fireball lofted over a flying
// monster. The sitting upper dome (theta 0→π/2) at floor level honors the
// burial law: a full sphere at y=0 draws its buried half through the floor.
function sphereGeometry(THREE, radiusFt, airborne) {
    const r = ftToUnits(radiusFt);
    return airborne
        ? new THREE.SphereGeometry(r, 24, 16)
        : new THREE.SphereGeometry(r, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2);
}

// Builds one translucent 3D volume for a spell overlay in local space
// (+X east, +Z south, +Y up, origin at the overlay's start cell on the floor).
// The 2D clockwise angle maps to a negative three.js Y rotation, the same
// convention used for placed items in map3dScene.js.
export function createOverlayGroup(THREE, overlay, x, z) {
    if (!overlay || !overlay.shape) return null;
    const { color, alpha } = parseOverlayColor(THREE, overlay.color);
    // Elevation law (owner ruling 2026-12-31): heightFt lifts the volume above
    // the floor. ONE derivation (in world units), read by the sphere geometry
    // (full vs sitting dome), the group lift, the floor-ring gate, and the
    // breath cone's tilt.
    const lift = ftToUnits(overlay.heightFt);
    const airborne = lift > 0;
    // The breath cone is the one shape whose group is NOT lifted: its geometry
    // tilts the base up to the elevation while the apex stays pinned to the
    // caster's floor cell (owner ruling 2026-12-31 — the "breath weapon"
    // model: narrow end at the creature, wide end at the elevation).
    let coneTilt = false;

    let geometry = null;
    switch (overlay.shape) {
        case OverlayShape.SPHERE:
            // Floor-level zones keep the sitting dome (the burial law); airborne
            // zones get the full sphere — see sphereGeometry above.
            geometry = sphereGeometry(THREE, overlay.radiusFt, airborne);
            break;
        case OverlayShape.CYLINDER: {
            const r = ftToUnits(overlay.radiusFt);
            geometry = new THREE.CylinderGeometry(r, r, EFFECT_HEIGHT, 24);
            geometry.translate(0, EFFECT_HEIGHT / 2, 0);
            break;
        }
        case OverlayShape.CUBE: {
            const s = ftToUnits(overlay.sizeFt);
            geometry = new THREE.BoxGeometry(s, s, s);
            geometry.translate(0, s / 2, 0);
            break;
        }
        case OverlayShape.CONE: {
            const dist = ftToUnits(overlay.distanceFt);
            const halfSpread = (overlay.coneAngle / 2) * (Math.PI / 180);
            if (halfSpread >= Math.PI) {
                // A 360-degree cone is a full circular area (a burst, not a
                // breath): a uniform cylinder, lifted rigidly like the other
                // prismatic shapes.
                geometry = new THREE.CylinderGeometry(dist, dist, EFFECT_HEIGHT, 24);
                geometry.translate(0, EFFECT_HEIGHT / 2, 0);
            } else {
                // Breath-weapon cone (owner ruling 2026-12-31): the APEX (narrow
                // end) is pinned to the caster's floor cell and only the WIDE end
                // (base) rides the elevation — a tilted cone, not a rigidly
                // lifted one. The slant runs apex(origin) → base(dist horizontal,
                // lift vertical); the group is NOT lifted for this shape
                // (coneTilt), so the apex stays on the floor. heightFt 0 →
                // slant = dist, tilt = 0: the horizontal floor cone,
                // byte-identical to before.
                coneTilt = true;
                const slant = Math.hypot(dist, lift);
                const baseRadius = halfSpread >= Math.PI / 2 ? slant : slant * Math.tan(halfSpread);
                geometry = new THREE.ConeGeometry(baseRadius, slant, 24);
                geometry.rotateZ(Math.PI / 2);            // axis → +X, apex at origin
                geometry.translate(slant / 2, 0, 0);      // apex → (0,0,0), base → (slant,0,0)
                geometry.rotateZ(Math.atan2(lift, dist)); // tilt: base rises to (dist, lift)
            }
            break;
        }
        case OverlayShape.LINE: {
            const dist = ftToUnits(overlay.distanceFt);
            const w = ftToUnits(overlay.widthFt);
            geometry = new THREE.BoxGeometry(dist, EFFECT_HEIGHT, w);
            geometry.translate(dist / 2, EFFECT_HEIGHT / 2, 0);
            break;
        }
        default:
            return null;
    }

    const group = new THREE.Group();
    // Elevation lift (owner ruling 2026-12-31): prismatic shapes + the sphere
    // ride their heightFt rigidly; the breath cone is NOT lifted here — its
    // geometry tilts the base up while the apex stays pinned to the floor
    // (coneTilt). 0 height keeps every existing zone byte-identical.
    group.position.set(x, coneTilt ? 0 : lift, z);
    group.rotation.y = -(overlay.angle || 0) * (Math.PI / 180);

    const isSphere = overlay.shape === OverlayShape.SPHERE;
    // EVERY overlay volume is LIT (MeshLambertMaterial): shading across the
    // surface is what makes a zone read as a 3D VOLUME instead of a flat wash
    // (owner feedback 2026-12-31: an unlit cone "looked 2D"). The emissive
    // keeps the volume glowing in unlit corners of a dark dungeon. The
    // EdgesGeometry rim still draws the silhouette, but the shading is what
    // sells the depth.
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: Math.max(alpha, OVERLAY_3D_MIN_OPACITY),
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
    }));
    mesh.renderOrder = OVERLAY_RENDER_ORDER;
    group.add(mesh);

    if (isSphere) {
        // Base rim ring on the floor: the 2D circle stroke's 3D twin, and the
        // grounding cue that ties the dome to its cell. Airborne full spheres
        // get NO rim at all — a ring at their equator would sit ON the sphere
        // surface (radius ≈ r at center height) and add nothing but noise; the
        // floating lit volume reads clearly on its own.
        if (!airborne) {
            const r = ftToUnits(overlay.radiusFt);
            const pts = [];
            for (let i = 0; i <= 48; i++) {
                const a = (i / 48) * Math.PI * 2;
                pts.push(new THREE.Vector3(Math.cos(a) * r, 0.5, Math.sin(a) * r));
            }
            const ring = new THREE.Line(
                new THREE.BufferGeometry().setFromPoints(pts),
                new THREE.LineBasicMaterial({ color, transparent: true, opacity: OVERLAY_STROKE_ALPHA, depthTest: false }));
            ring.renderOrder = OUTLINE_RENDER_ORDER;
            group.add(ring);
        }
    } else {
        addOutline(THREE, group, geometry, color);
    }
    return group;
}
