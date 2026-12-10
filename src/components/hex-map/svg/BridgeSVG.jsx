import React from "react";

// Stone arch bridge over a gap (map-visual-polish Phase 3, new POI type).
const BridgeSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        {/* Banks either side of the gap */}
        <ellipse cx="6" cy="28" rx="6" ry="3" fill="#C4A882" />
        <ellipse cx="30" cy="28" rx="6" ry="3" fill="#C4A882" />
        {/* Gap water */}
        <ellipse cx="18" cy="29" rx="8" ry="2.4" fill="#3A82D2" opacity="0.6" />
        {/* Arch under the deck */}
        <path d="M 8 27 Q 18 14 28 27 Z" fill="#8A8A95" stroke="#6B6B75" strokeWidth="0.6" />
        {/* Deck */}
        <rect x="6" y="16" width="24" height="4" rx="1" fill="#A8A8B0" stroke="#7A7A85" strokeWidth="0.6" />
        {/* Parapet rails */}
        <rect x="6" y="13" width="24" height="1.6" fill="#8A8A95" />
        <line x1="9" y1="13" x2="9" y2="16" stroke="#7A7A85" strokeWidth="1" />
        <line x1="18" y1="13" x2="18" y2="16" stroke="#7A7A85" strokeWidth="1" />
        <line x1="27" y1="13" x2="27" y2="16" stroke="#7A7A85" strokeWidth="1" />
        {/* Keystone */}
        <rect x="17" y="17" width="2" height="3" fill="#C0C0C8" />
    </g>
));

BridgeSVG.displayName = "BridgeSVG";

export default BridgeSVG;
