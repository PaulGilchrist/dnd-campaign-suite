import React from "react";

// Lair POI symbol (2026-12-27 expansion) — panel/drag-ghost face for the
// outdoor Lair type: faceted earth BARROW with a dark den mouth framed by
// bone tusks. Distinct from Cavern (smooth rock dome + crystals) and Dungeon
// (ruined structure) — this is an earthen mound with bones.
const LairSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        {/* Ground shadow */}
        <ellipse cx="18" cy="29" rx="15" ry="4.5" fill="#333" opacity="0.1" />

        {/* Earth mound (faceted) */}
        <polygon points="4,28 10,14 18,8 27,13 32,28" fill="#6F6252" stroke="#5D564C" strokeWidth="0.6" strokeLinejoin="round" />
        {/* Mound facet shading */}
        <polygon points="18,8 10,14 14,28 18,28" fill="#7A6D5C" opacity="0.6" />

        {/* Den mouth */}
        <path d="M 13 28 L 13 21 Q 18 17 23 21 L 23 28 Z" fill="#14141A" />

        {/* Bone tusks flanking the mouth */}
        <polygon points="11.5,28 12.5,23 13.5,28" fill="#E8E0C8" />
        <polygon points="22.5,28 23.5,23 24.5,28" fill="#E8E0C8" />

        {/* Rib scatter */}
        <line x1="6" y1="29.5" x2="9" y2="28.5" stroke="#E8E0C8" strokeWidth="1" strokeLinecap="round" />
        <line x1="27" y1="29.5" x2="30" y2="28.8" stroke="#E8E0C8" strokeWidth="1" strokeLinecap="round" />

        {/* Rock chips */}
        <circle cx="30" cy="26.5" r="1.1" fill="#5D564C" />
        <circle cx="6.5" cy="26" r="0.9" fill="#5D564C" />
    </g>
));

LairSVG.displayName = "LairSVG";

export default LairSVG;