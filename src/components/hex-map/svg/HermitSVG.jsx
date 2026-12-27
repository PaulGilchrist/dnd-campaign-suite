import React from "react";

// Hermit POI symbol (2026-12-27 expansion) — panel/drag-ghost face for the
// outdoor Hermit type: crooked hovel with a TURF roof, dead tree, woodpile.
// Mirrors the Blender sprite's silhouette family (distinct from Camp's tents).
const HermitSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        {/* Ground shadow */}
        <ellipse cx="18" cy="29" rx="15" ry="4.5" fill="#333" opacity="0.1" />

        {/* Dead tree */}
        <line x1="29" y1="27" x2="29" y2="12" stroke="#6B5340" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="29" y1="16" x2="33" y2="12" stroke="#6B5340" strokeWidth="0.9" strokeLinecap="round" />
        <line x1="29" y1="19" x2="25.5" y2="15" stroke="#6B5340" strokeWidth="0.9" strokeLinecap="round" />

        {/* Hut body (slightly crooked) */}
        <polygon points="8,28 9,17 23,16 24,28" fill="#8B6F47" stroke="#6B5340" strokeWidth="0.6" strokeLinejoin="round" />
        {/* Turf roof */}
        <polygon points="6,17 16,7 26,16 24,18 16,10 8,18" fill="#5F7A4E" stroke="#4E6B3E" strokeWidth="0.6" strokeLinejoin="round" />
        {/* Door */}
        <rect x="14" y="21" width="4.5" height="7" rx="0.6" fill="#4A3626" />

        {/* Chimney + smoke */}
        <rect x="10" y="8" width="2.6" height="6" fill="#8A8378" />
        <circle cx="11.3" cy="6" r="1.1" fill="#B8B8B8" opacity="0.6" />
        <circle cx="12.6" cy="4.2" r="0.8" fill="#B8B8B8" opacity="0.4" />

        {/* Woodpile */}
        <rect x="25" y="26" width="6" height="1.6" rx="0.8" fill="#6B5340" />
        <rect x="26" y="24.2" width="5" height="1.5" rx="0.75" fill="#8B6F47" />

        {/* Herb patch */}
        <ellipse cx="9" cy="29.5" rx="4" ry="1.4" fill="#4E6B3E" opacity="0.8" />
    </g>
));

HermitSVG.displayName = "HermitSVG";

export default HermitSVG;