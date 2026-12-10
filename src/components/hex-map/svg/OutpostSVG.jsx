import React from "react";

// Wooden watch post: platform, ladder, palisade stakes, banner (new POI type).
const OutpostSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        <ellipse cx="18" cy="29" rx="14" ry="4" fill="#333" opacity="0.1" />
        {/* Posts */}
        <rect x="10" y="16" width="2" height="13" fill="#6B4F35" />
        <rect x="24" y="16" width="2" height="13" fill="#6B4F35" />
        {/* Platform deck */}
        <rect x="8" y="13" width="20" height="3.4" rx="1" fill="#8B6F47" stroke="#5D442C" strokeWidth="0.5" />
        {/* Roof canopy */}
        <polygon points="7,13 18,7 29,13" fill="#A8875F" stroke="#6B5340" strokeWidth="0.5" />
        {/* Ladder */}
        <line x1="14" y1="16" x2="12" y2="29" stroke="#6B4F35" strokeWidth="1" />
        <line x1="18" y1="16" x2="16" y2="29" stroke="#6B4F35" strokeWidth="1" />
        <line x1="13.5" y1="20" x2="17.5" y2="20" stroke="#6B4F35" strokeWidth="0.8" />
        <line x1="13" y1="24" x2="17" y2="24" stroke="#6B4F35" strokeWidth="0.8" />
        {/* Palisade stakes */}
        <polygon points="26,29 27,20 28,29" fill="#7A5C3A" />
        <polygon points="29,29 30,22 31,29" fill="#7A5C3A" />
        <polygon points="5,29 6,22 7,29" fill="#7A5C3A" />
        {/* Banner */}
        <line x1="27" y1="7" x2="27" y2="2" stroke="#5D442C" strokeWidth="0.8" />
        <polygon points="27,2 33,3.5 27,5.5" fill="#B91C1C" />
    </g>
));

OutpostSVG.displayName = "OutpostSVG";

export default OutpostSVG;
