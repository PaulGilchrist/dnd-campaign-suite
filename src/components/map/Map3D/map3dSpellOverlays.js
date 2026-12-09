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

// Builds one translucent 3D volume for a spell overlay in local space
// (+X east, +Z south, +Y up, origin at the overlay's start cell on the floor).
// The 2D clockwise angle maps to a negative three.js Y rotation, the same
// convention used for placed items in map3dScene.js.
export function createOverlayGroup(THREE, overlay, x, z) {
    if (!overlay || !overlay.shape) return null;
    const { color, alpha } = parseOverlayColor(THREE, overlay.color);

    let geometry = null;
    switch (overlay.shape) {
        case OverlayShape.SPHERE:
            // Volume dome (map-visual-polish Phase 2 item 14): the old FULL
            // sphere sat half-buried with depthTest off, so the buried half
            // drew through the floor and the unlit flat colour read as a
            // translucent DISC from every orbit angle. The upper hemisphere
            // (theta 0→π/2) sits ON the floor like the cylinder/cube/line
            // volumes and, lit instead of unlit, shades like a volume.
            geometry = new THREE.SphereGeometry(ftToUnits(overlay.radiusFt), 24, 16, 0, Math.PI * 2, 0, Math.PI / 2);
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
                // A 360-degree cone is a full circular area.
                geometry = new THREE.CylinderGeometry(dist, dist, EFFECT_HEIGHT, 24);
                geometry.translate(0, EFFECT_HEIGHT / 2, 0);
            } else {
                // Apex at the origin opening along +X; past 180 degrees the cone
                // caps at the hemisphere radius.
                const baseRadius = halfSpread >= Math.PI / 2 ? dist : dist * Math.tan(halfSpread);
                geometry = new THREE.ConeGeometry(baseRadius, dist, 24);
                geometry.rotateZ(Math.PI / 2);
                geometry.translate(dist / 2, 0, 0);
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
    group.position.set(x, 0, z);
    group.rotation.y = -(overlay.angle || 0) * (Math.PI / 180);

    const isSphere = overlay.shape === OverlayShape.SPHERE;
    // The sphere lane is LIT (MeshLambertMaterial): shading across the dome is
    // what makes it read as a volume instead of a flat disc. The emissive
    // keeps it glowing in unlit corners of a dark dungeon. Every other shape
    // stays unlit Basic — boxes/cones already read as volumes from their
    // edges, and the 2D stroke parity law owns their flatness.
    const mesh = new THREE.Mesh(geometry, isSphere
        ? new THREE.MeshLambertMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.35,
            transparent: true,
            opacity: alpha,
            depthWrite: false,
            depthTest: false,
            side: THREE.DoubleSide,
        })
        : new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: alpha,
            depthWrite: false,
            depthTest: false,
            side: THREE.DoubleSide,
        }));
    mesh.renderOrder = OVERLAY_RENDER_ORDER;
    group.add(mesh);

    if (isSphere) {
        // Base rim ring on the floor: the 2D circle stroke's 3D twin, and the
        // grounding cue that ties the dome to its cell.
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
    } else {
        addOutline(THREE, group, geometry, color);
    }
    return group;
}
