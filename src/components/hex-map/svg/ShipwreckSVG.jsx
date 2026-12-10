import React from "react";

// Half-buried broken hull: ribs, snapped mast, tattered sail (new POI type).
const ShipwreckSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        {/* Sand disc */}
        <ellipse cx="18" cy="27" rx="16" ry="5" fill="#D4B88A" />
        <ellipse cx="18" cy="27" rx="16" ry="5" fill="#333" opacity="0.06" />
        {/* Hull ribs (curved, half-buried, tilted) */}
        <g transform="rotate(-14 18 24)">
            <path d="M 8 26 Q 8 16 14 14" fill="none" stroke="#6B4F35" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M 12 27 Q 12 15 19 13" fill="none" stroke="#7A5C3A" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M 16 28 Q 16 15 23 13" fill="none" stroke="#6B4F35" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M 20 28 Q 21 16 27 14" fill="none" stroke="#7A5C3A" strokeWidth="1.4" strokeLinecap="round" />
            {/* Keel spine */}
            <path d="M 7 26 Q 17 12 28 14" fill="none" stroke="#5D442C" strokeWidth="1.2" strokeLinecap="round" />
        </g>
        {/* Snapped mast lying across */}
        <line x1="10" y1="20" x2="28" y2="10" stroke="#5D442C" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="28" y1="10" x2="31" y2="8.5" stroke="#8A7355" strokeWidth="1" strokeLinecap="round" />
        {/* Tattered sail */}
        <path d="M 14 17 L 22 12 L 24 16 L 20 15 L 21 18 L 17 16 L 18 19 Z" fill="#E8E0C8" opacity="0.85" />
        {/* Barnacle dots + bones */}
        <circle cx="12" cy="26" r="0.7" fill="#8A8A75" />
        <circle cx="24" cy="26" r="0.6" fill="#8A8A75" />
        <line x1="26" y1="27" x2="29" y2="26" stroke="#E8E0C8" strokeWidth="0.8" strokeLinecap="round" />
    </g>
));

ShipwreckSVG.displayName = "ShipwreckSVG";

export default ShipwreckSVG;
