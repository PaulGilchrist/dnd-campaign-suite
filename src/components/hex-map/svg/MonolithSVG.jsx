import React from "react";

// One massive tilted slab, no runes — deliberately unlike the rune-lit
// landmark obelisk (new POI type).
const MonolithSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        <ellipse cx="18" cy="29" rx="13" ry="4" fill="#333" opacity="0.12" />
        {/* Rubble ring */}
        <circle cx="9" cy="28" r="1.5" fill="#5D5040" />
        <circle cx="27" cy="28" r="1.3" fill="#5D5040" />
        <circle cx="18" cy="29" r="1.2" fill="#4A4038" />
        {/* The slab (tilted) */}
        <g transform="rotate(-8 18 20)">
            <polygon points="13,28 15,6 22,6 24,28" fill="#3A3A42" stroke="#26262B" strokeWidth="0.7" />
            <polygon points="15,6 22,6 21,9 16,9" fill="#4A4A52" />
            {/* Moss at the base */}
            <path d="M 13.4 26 Q 16 24.5 18.5 26 Q 21 24.5 23.6 26 L 24 28 L 13 28 Z" fill="#4A6B2A" opacity="0.8" />
            {/* Weathering chip */}
            <polygon points="22,14 24,15 23,17" fill="#26262B" opacity="0.7" />
        </g>
    </g>
));

MonolithSVG.displayName = "MonolithSVG";

export default MonolithSVG;
