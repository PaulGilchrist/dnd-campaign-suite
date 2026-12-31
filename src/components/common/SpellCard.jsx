// SpellCard (visual-enhancement plan P4-01) — the shared read-only spell
// reference card. ONE component, every spell surface: the command palette's
// spell hits open it today; the character sheet's click-a-spell-name lane is
// its next host (owner 2027-01-01 — the full card replaces the bare
// description popup without moving the user to another browser tab).
//
// Formatting follows the owner's dnd-tools spell cards (the companion app's
// /spells lane was the reference — verified deep-linkable, but the owner keeps
// lookups IN-APP). PURE presentation: reads the spells.json row, writes
// nothing, never fetches. The description flows through the app's ONE HTML
// sink (sanitizeHtml — the SpellDetailPopup idiom): a 5e-API description
// carries inline <br/> markup, and an attack vector goes inert here exactly
// like every other prose surface.
import { sanitizeHtml } from '../../services/ui/sanitize.js';
import { joinOrDash } from '../handouts/handoutUtils.js';
import './SpellCard.css';

// joinOrDash returns null for an empty list; the card's law is an honest
// em-dash, never a missing line (the paper-block idiom).
const orDash = (values) => joinOrDash(values) ?? '—';

// level 0 is the cantrip (the 5e data's own encoding); every other level
// reads as an ordinal ("3rd-level"). Spell levels stop at 9, but the
// 11th/12th/13th exceptions are encoded anyway — the helper outlives this
// card's data.
function levelLabel(level) {
    const n = Number(level);
    if (n === 0) return 'Cantrip';
    const ones = n % 10;
    const teens = n % 100;
    const suffix = (ones === 1 && teens !== 11) ? 'st'
        : (ones === 2 && teens !== 12) ? 'nd'
            : (ones === 3 && teens !== 13) ? 'rd' : 'th';
    return `${n}${suffix}-level`;
}

function descriptionHtml(spell) {
    // Verbatim SpellDetailPopup idiom (the description may be a list of
    // fragments or a single HTML string; <br/> survives the sink).
    return sanitizeHtml(Array.isArray(spell.description) ? spell.description.join('') : spell.description || '');
}

function SpellCard({ spell }) {
    if (!spell) return null;
    const html = descriptionHtml(spell);
    const higherLevel = Array.isArray(spell.higher_level) ? spell.higher_level : [];
    const components = orDash(spell.components);
    const material = typeof spell.material === 'string' ? spell.material.trim() : '';

    return (
        <div className="spell-card">
            <div className="spell-card-header">
                <h3 className="spell-card-name">{spell.name}</h3>
                <div className="spell-card-badges">
                    <span className="spell-card-badge spell-card-level">{levelLabel(spell.level)}</span>
                    {spell.school && (
                        <span className="spell-card-badge">{spell.school}</span>
                    )}
                    {spell.concentration === true && (
                        <span className="spell-card-badge spell-card-conc">Concentration</span>
                    )}
                    {spell.ritual === true && (
                        <span className="spell-card-badge">Ritual</span>
                    )}
                </div>
            </div>

            <dl className="spell-card-meta">
                <div className="spell-card-meta-row">
                    <dt>Casting Time</dt>
                    <dd>{spell.casting_time || '—'}</dd>
                </div>
                <div className="spell-card-meta-row">
                    <dt>Range</dt>
                    <dd>{spell.range || '—'}</dd>
                </div>
                <div className="spell-card-meta-row">
                    <dt>Components</dt>
                    <dd>
                        {components}
                        {material && <span className="spell-card-material"> ({material})</span>}
                    </dd>
                </div>
                <div className="spell-card-meta-row">
                    <dt>Duration</dt>
                    <dd>{spell.duration || '—'}</dd>
                </div>
            </dl>

            {html && (
                <div className="spell-card-description" dangerouslySetInnerHTML={{ __html: html }} />
            )}

            {higherLevel.length > 0 && (
                <div className="spell-card-higher">
                    <h4>At Higher Levels</h4>
                    {higherLevel.map((text, i) => (
                        <p key={i}>{text}</p>
                    ))}
                </div>
            )}

            {Array.isArray(spell.classes) && spell.classes.length > 0 && (
                <div className="spell-card-classes">
                    <i className="fa-solid fa-book-open" aria-hidden="true" /> {spell.classes.join(', ')}
                </div>
            )}
        </div>
    );
}

export default SpellCard;