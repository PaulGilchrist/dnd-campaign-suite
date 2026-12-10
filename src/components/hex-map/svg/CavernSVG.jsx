import React from "react";

// Hill mound with a dark cave mouth and crystal glow (new POI type).
const CavernSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        <ellipse cx="18" cy="29" rx="15" ry="4" fill="#333" opacity="0.1" />
        {/* Rocky mound */}
        <path d="M 4 29 Q 6 12 18 10 Q 30 12 32 29 Z" fill="#7A6A55" stroke="#5D5040" strokeWidth="0.7" />
        <path d="M 8 29 Q 10 18 18 16 Q 26 18 28 29 Z" fill="#8A7A62" opacity="0.6" />
        {/* Cave mouth */}
        <path d="M 12 29 Q 12 18 18 17 Q 24 18 24 29 Z" fill="#14141A" />
        {/* Crystal glow inside the mouth */}
        <polygon points="16,26 17.5,21 19,26" fill="#7FD4E8" opacity="0.9" />
        <polygon points="19,27 20,23.5 21,27" fill="#5FB8CC" opacity="0.8" />
        {/* Stalactite rim */}
        <polygon points="14,18 15,22 16,18" fill="#4A4038" />
        <polygon points="20,17.5 21,21 22,17.5" fill="#4A4038" />
        {/* Rim rocks */}
        <circle cx="7" cy="27" r="1.6" fill="#6B5B45" />
        <circle cx="29" cy="27" r="1.4" fill="#6B5B45" />
    </g>
));

CavernSVG.displayName = "CavernSVG";

export default CavernSVG;
