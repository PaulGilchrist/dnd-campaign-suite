import { CELL_SIZE } from '../../config/mapConfig';

// The GM sees through a translucent veil (fog-cell); the player sees an opaque
// grey covering (fog-cell-player) so fogged areas read as "covered/unknown"
// while still hiding whatever is beneath (walls, items, players).
//
// Visitor fog treatment (map-visual-polish Phase 3, audit item 17): the player
// face was a featureless slab with a hard silhouette. It now carries a speckle
// VEIN pattern (Map.css fills .fog-cell-player with url(#fog-veil)) and the
// whole player mass sits inside one feGaussianBlur group, so cell seams melt
// into a single atmospheric volume and the boundary feathers instead of
// silhouetting — walls near the edge emerge from the fog rather than ending
// on a cliff. The GM veil stays sharp and translucent: the GM reads layout,
// not atmosphere.
const FOG_SPECKS = [
    { x: 8, y: 10, r: 2.2, o: 0.16 },
    { x: 26, y: 6, r: 1.6, o: 0.12 },
    { x: 14, y: 28, r: 1.8, o: 0.14 },
    { x: 32, y: 24, r: 2.0, o: 0.10 },
    { x: 20, y: 18, r: 1.2, o: 0.08 },
    { x: 36, y: 36, r: 1.4, o: 0.12 },
];

const FogOverlay = ({ fog, isLocalhost }) => {
    if (!fog) return null;

    const cells = Array.from(fog).map((key) => {
        const [gx, gy] = key.split(',').map(Number);
        return (
            <rect
                key={`fog-${key}`}
                x={gx * CELL_SIZE}
                y={gy * CELL_SIZE}
                width={CELL_SIZE}
                height={CELL_SIZE}
                className={`no-print ${isLocalhost ? 'fog-cell' : 'fog-cell-player'}`}
                data-cell={key}
            />
        );
    });

    if (isLocalhost) {
        return <>{cells}</>;
    }

    return (
        <>
            <defs>
                <pattern id="fog-veil" width={CELL_SIZE} height={CELL_SIZE} patternUnits="userSpaceOnUse">
                    <rect width={CELL_SIZE} height={CELL_SIZE} fill="#3a3a42" />
                    {FOG_SPECKS.map((s) => (
                        <circle key={`speck-${s.x}-${s.y}`} cx={s.x} cy={s.y} r={s.r} fill={`rgba(0,0,0,${s.o})`} />
                    ))}
                    <circle cx={12} cy={34} r={1.6} fill="rgba(255,255,255,0.05)" />
                    <circle cx={30} cy={14} r={1.2} fill="rgba(255,255,255,0.04)" />
                </pattern>
                <filter id="fog-soften" x="-5%" y="-5%" width="110%" height="110%">
                    <feGaussianBlur stdDeviation="2.5" />
                </filter>
            </defs>
            <g filter="url(#fog-soften)">{cells}</g>
        </>
    );
};

export default FogOverlay;
