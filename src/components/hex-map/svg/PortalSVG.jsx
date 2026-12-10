import React from "react";

// Standing-stone portal with a glowing membrane (new POI type).
const PortalSVG = React.forwardRef(({ id, className, ...rest }, ref) => (
    <g ref={ref} id={id} className={className} {...rest}>
        <ellipse cx="18" cy="29" rx="13" ry="4" fill="#333" opacity="0.1" />
        {/* Standing stones + lintel */}
        <rect x="8" y="12" width="4" height="17" rx="1" fill="#8A8A95" stroke="#6B6B75" strokeWidth="0.6" />
        <rect x="24" y="12" width="4" height="17" rx="1" fill="#8A8A95" stroke="#6B6B75" strokeWidth="0.6" />
        <rect x="7" y="9" width="22" height="4" rx="1" fill="#9AA0A8" stroke="#6B6B75" strokeWidth="0.6" />
        {/* Glowing membrane */}
        <ellipse cx="18" cy="20" rx="6" ry="9" fill="#8B5CF6" opacity="0.55" />
        <ellipse cx="18" cy="20" rx="4" ry="7" fill="#C4B5FD" opacity="0.7" />
        <ellipse cx="18" cy="20" rx="1.8" ry="3.5" fill="#F5F3FF" opacity="0.9" />
        {/* Floor glow */}
        <ellipse cx="18" cy="29" rx="7" ry="2" fill="#8B5CF6" opacity="0.35" />
        {/* Rune chips on the stones */}
        <rect x="9.4" y="16" width="1.4" height="1.4" fill="#C4B5FD" opacity="0.8" />
        <rect x="25.4" y="20" width="1.4" height="1.4" fill="#C4B5FD" opacity="0.8" />
    </g>
));

PortalSVG.displayName = "PortalSVG";

export default PortalSVG;
