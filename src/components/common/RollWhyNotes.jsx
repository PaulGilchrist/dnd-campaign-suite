// P5-01 (visual-enhancement plan, owner scope 2027-01-01): the shared
// in-context rules-as-written "why" notes for rolls and saves. QUIET by
// design — small muted ink under the result, no click required: the
// learnability phase's whole point is that the rule is VISIBLE where the
// number lands, not hidden behind an affordance nobody finds.
//
// Lines come ONLY from buildRollWhy (services/rules/rollWhy.js) — one line
// per mechanic that actually fired on THIS roll, each with its book citation
// (section title, never a page number). An unknown surface renders NOTHING
// (the builder's loud console line is the programming-error signal; a stray
// surface never paints a fabricated rule).
import { buildRollWhy } from '../../services/rules/rollWhy.js';
import './RollWhyNotes.css';

export default function RollWhyNotes({ surface, mode, isCrit = false }) {
    const lines = surface ? buildRollWhy({ surface, mode, isCrit }) : [];
    if (lines.length === 0) return null;
    return (
        <div className="roll-why-notes">
            {lines.map((line, i) => (
                <p key={i} className="roll-why-line">
                    <i className="fa-solid fa-book-open" aria-hidden="true" /> {line.text}{' '}
                    <span className="roll-why-citation">({line.citation})</span>
                </p>
            ))}
        </div>
    );
}