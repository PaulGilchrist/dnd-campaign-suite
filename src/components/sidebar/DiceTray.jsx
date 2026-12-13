import './DiceTray.css';

// Decorative die faces: the shape is an aria-hidden SVG and the digit glyph
// is CSS generated content (.dice-glyph-*::after in DiceTray.css). Generated
// content never enters textContent, so tray buttons read exactly "d4"/"d100"
// in body-text dumps instead of leaking "4d4"/"%d100" (backlog 2026-11-12).
function D4Icon() {
    return (
          <span className="dice-glyph dice-glyph-d4">
              <svg viewBox="0 0 36 36" className="dice-svg" aria-hidden="true" focusable="false">
                  <polygon points="18,4 32,32 4,32" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
              </svg>
          </span>
      );
}

function D8Icon() {
    return (
          <span className="dice-glyph dice-glyph-d8">
              <svg viewBox="0 0 36 36" className="dice-svg" aria-hidden="true" focusable="false">
                  <polygon points="18,2 34,18 18,34 2,18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
              </svg>
          </span>
      );
}

function D10Icon() {
    return (
          <span className="dice-glyph dice-glyph-d10">
              <svg viewBox="0 0 36 36" className="dice-svg" aria-hidden="true" focusable="false">
                  <polygon points="18,2 32,12 28,34 8,34 4,12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
              </svg>
          </span>
      );
}

function D12Icon() {
    return (
          <span className="dice-glyph dice-glyph-d12">
              <svg viewBox="0 0 36 36" className="dice-svg" aria-hidden="true" focusable="false">
                  <polygon points="18,2 32,9 32,27 18,34 4,27 4,9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
              </svg>
          </span>
      );
}

function getIcon(label) {
    switch (label) {
        case 'd4': return <D4Icon />;
        case 'd8': return <D8Icon />;
        case 'd10': return <D10Icon />;
        case 'd12': return <D12Icon />;
        case 'd6': return <i className="fa-solid fa-dice-d6" aria-hidden="true"></i>;
        case 'd20': return <i className="fa-solid fa-dice-d20" aria-hidden="true"></i>;
        case 'd100': return (
              <span className="dice-glyph dice-glyph-d100">
                  <svg viewBox="0 0 36 36" className="dice-svg" aria-hidden="true" focusable="false">
                      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="2.5" />
                      <circle cx="18" cy="18" r="11" fill="none" stroke="currentColor" strokeWidth="1" />
                  </svg>
              </span>
          );
        default: return null;
     }
 }

// Standard dice set the tray exposes. d100 rolls a percentile PAIR (two d10s)
// on the 3D stage — there is no d100 model.
const DICE = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

/**
 * Sidebar die tray: one button per die. Clicking reports { label } to onRoll —
 * the value is NOT rolled here; the 3D dice stage throws the die, picks the
 * engraved face and reports the settled value (see dice-roller/DiceStage).
 */
function DiceTray({ onRoll }) {
    return (
          <div className="dice-tray">
              {DICE.map((label) => (
                  <button
                     key={label}
                     className="dice-btn"
                     onClick={() => onRoll({ label })}
                     aria-label={`Roll ${label}`}
                     title={`Roll ${label}`}
                  >
                      {getIcon(label)}
                      <span className="dice-label">{label}</span>
                  </button>
              ))}
          </div>
      );
}

export default DiceTray;