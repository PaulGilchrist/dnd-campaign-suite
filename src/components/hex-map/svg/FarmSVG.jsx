import React from "react";

// Tilled field rows + hut + windmill (new POI type).
const FarmSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        <ellipse cx="18" cy="29" rx="16" ry="4" fill="#333" opacity="0.1" />
        {/* Tilled rows with crop tufts */}
        <rect x="3" y="24" width="20" height="2" rx="1" fill="#6B4F35" />
        <rect x="3" y="27" width="20" height="2" rx="1" fill="#5D442C" />
        <circle cx="6" cy="23.5" r="1" fill="#65A30D" />
        <circle cx="11" cy="23.5" r="1" fill="#65A30D" />
        <circle cx="16" cy="23.5" r="1" fill="#65A30D" />
        <circle cx="8" cy="26.5" r="1" fill="#7BB31A" />
        <circle cx="14" cy="26.5" r="1" fill="#7BB31A" />
        {/* Thatch hut */}
        <rect x="22" y="20" width="8" height="7" fill="#C4A882" stroke="#8B7355" strokeWidth="0.5" />
        <polygon points="21,20 26,14 31,20" fill="#B89870" stroke="#8B7355" strokeWidth="0.5" />
        <rect x="25" y="23" width="2.4" height="4" fill="#5C4030" />
        {/* Windmill mast + blades */}
        <rect x="25.4" y="8" width="1.2" height="7" fill="#8B7355" />
        <g stroke="#6B5340" strokeWidth="1" strokeLinecap="round">
            <line x1="26" y1="8" x2="21" y2="4" />
            <line x1="26" y1="8" x2="31" y2="4" />
            <line x1="26" y1="8" x2="22" y2="12" />
            <line x1="26" y1="8" x2="30" y2="12" />
        </g>
        <circle cx="26" cy="8" r="1.2" fill="#5C4030" />
    </g>
));

FarmSVG.displayName = "FarmSVG";

export default FarmSVG;
