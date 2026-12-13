// Pure dice-roll logic for the 3D dice stage: die catalogue, result selection,
// the d10 zero convention, the percentile-pair sum, and the quaternion that
// lands a chosen engraved face up with its number readable to the camera. No
// rendering here — the 3D side lives in diceScene.js. Ported from the
// dnd-tools project's dice-roller package.
import { Matrix4, Quaternion, Vector3 } from 'three';

// Bar order matches D&D convention: d4 through d20. d100 is NOT a model —
// the tray's d100 button rolls a percentile PAIR (two d10s), see
// percentileValue and the scene's roll().
export const DIE_TYPES = [
    { type: 'd4', sides: 4 },
    { type: 'd6', sides: 6 },
    { type: 'd8', sides: 8 },
    { type: 'd10', sides: 10 },
    { type: 'd12', sides: 12 },
    { type: 'd20', sides: 20 },
];

// public/ is served statically in dev (express + Vite) and copied into dist/
// by the build, so these paths resolve in both modes (audioCues.js idiom).
export function modelUrl(dieType) {
    return `/models/dice/${dieType}.glb`;
}

export function faceMappingUrl() {
    return '/models/dice/dice-faces.json';
}

// The overlay camera looks straight down -Z, so a settled die shows its result
// when the face normal points at the camera (+Z) and the number's "up" points
// to screen-up (+Y).
export const CAMERA_NORMAL = new Vector3(0, 0, 1);
export const SCREEN_UP = new Vector3(0, 1, 0);

// A d10 face engraved "0" is read as 10, like a printed d10. Single-d10 rolls
// ONLY — the percentile pair uses raw face values (see percentileValue).
export function displayValueFor(dieType, value) {
    return dieType === 'd10' && value === 0 ? 10 : value;
}

// The tray's d100: two d10s, tens + ones, face values 0-9. The tens die's "0"
// face reads as 00, and a double zero is 100 — the canonical percentile
// convention (00 + 0 = 100, never 0).
export function percentileValue(tensFace, onesFace) {
    const total = tensFace * 10 + onesFace;
    return total === 0 ? 100 : total;
}

// Picks one face uniformly from the die's face mapping.
export function rollDie(faces, rng = Math.random) {
    const index = Math.min(faces.length - 1, Math.floor(rng() * faces.length));
    return faces[index];
}

// Builds the quaternion that maps a face's local normal onto CAMERA_NORMAL and
// its engraved-number "up" onto SCREEN_UP, so the settled die shows its result
// upright to the camera. Source and target frames are both right-handed, so
// the rotation target * source^-1 is a pure rotation.
export function computeTargetQuaternion(normal, up) {
    const n = new Vector3(normal[0], normal[1], normal[2]).normalize();
    const u = new Vector3(up[0], up[1], up[2]);
    u.addScaledVector(n, -u.dot(n)).normalize();
    const tangent = new Vector3().crossVectors(n, u);
    const source = new Matrix4().makeBasis(n, u, tangent);
    const targetTangent = new Vector3().crossVectors(CAMERA_NORMAL, SCREEN_UP);
    const target = new Matrix4().makeBasis(CAMERA_NORMAL, SCREEN_UP, targetTangent);
    return new Quaternion().setFromRotationMatrix(target.multiply(source.invert()));
}