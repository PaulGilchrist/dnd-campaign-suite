import React from "react";

// Broken columns + fallen wall fragment (new POI type).
const RuinsSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        <ellipse cx="18" cy="29" rx="15" ry="4" fill="#333" opacity="0.1" />
        {/* Standing column (tall) with capital */}
        <rect x="9" y="10" width="3.4" height="18" fill="#C4B49A" stroke="#9A8C72" strokeWidth="0.5" />
        <rect x="8" y="8" width="5.4" height="2.4" rx="0.6" fill="#D4C4AA" />
        {/* Column flutes */}
        <line x1="10" y1="11" x2="10" y2="27" stroke="#9A8C72" strokeWidth="0.4" />
        <line x1="11.6" y1="11" x2="11.6" y2="27" stroke="#9A8C72" strokeWidth="0.4" />
        {/* Snapped column (short, jagged top) */}
        <polygon points="17,28 17,17 19,15 21,18 21,28" fill="#B8A88E" stroke="#9A8C72" strokeWidth="0.5" />
        {/* Fallen wall fragment */}
        <polygon points="24,28 24,20 28,18 32,20 32,28" fill="#A89878" stroke="#8A7C62" strokeWidth="0.5" />
        <line x1="24" y1="23" x2="32" y2="23" stroke="#8A7C62" strokeWidth="0.4" />
        {/* Rubble */}
        <circle cx="15" cy="28" r="1.4" fill="#9A8C72" />
        <circle cx="23" cy="28.5" r="1.1" fill="#8A7C62" />
        <circle cx="30" cy="28.5" r="1" fill="#9A8C72" />
        {/* Dry grass tuft */}
        <path d="M 6 28 Q 6.5 25 7 28 M 7.5 28 Q 8 24.5 8.5 28" stroke="#A89060" strokeWidth="0.5" fill="none" />
    </g>
));

RuinsSVG.displayName = "RuinsSVG";

export default RuinsSVG;
