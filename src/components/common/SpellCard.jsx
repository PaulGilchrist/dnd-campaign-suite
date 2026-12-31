// SpellCard (visual-enhancement plan P4-01, merged in P4-01b) — the shared
// spell reference card. ONE component, every spell surface: the command
// palette's spell hits, the monster card → spell chain, AND the character
// sheet's cast popup (SpellDetailPopup embeds this card as its reference
// body and keeps its cast controls beside it — owner 2027-01-01: the popup
// "is also kind of a spell card itself", so the duplication merges instead
// of drifting; the cast section stays because it offers what a reference
// card must never carry — slots, upcast, and the cast door).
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

/**
 * The shared spell reference card — ONE component, every spell surface: the
 * command palette's spell hits, the monster card → spell chain, and (since
 * the P4-01b merge) the character sheet's cast popup, which embeds this card
 * as its reference body and keeps its cast controls beside it.
 *
 * `overrides` is DISPLAY-ONLY substitution for the cast surface's
 * character-state quirks (CLA-322 Spell Breaker renders a bonus-action
 * Dispel Magic as 'Bonus Action'; CLA Phantasmal free-cast shows the spectral
 * school). It replaces the rendered VALUE, never the spells.json row, and is
 * absent everywhere else — the reference surfaces show the book text verbatim.
 */
/**
 * The meta grid — one row per field, honest em-dashes, conditional rows only
 * when the row carries data (the §45/complexity-ceiling sibling-helper
 * pattern: the rows live OUT here so the card composition stays readable).
 */
function SpellCardMeta({ spell, castingTime }) {
    const components = orDash(spell.components);
    const material = typeof spell.material === 'string' ? spell.material.trim() : '';
    return (
        <dl className="spell-card-meta">
            <div className="spell-card-meta-row">
                <dt>Casting Time</dt>
                <dd>{castingTime}</dd>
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
            {/* CLA-234 per-spell casting-ability override (e.g. Nature
                Speaker — Wisdom): static per-spell data, rides the reference
                meta like every other row. */}
            {spell.spellCastingAbility && (
                <div className="spell-card-meta-row">
                    <dt>Casting Ability</dt>
                    <dd>{spell.spellCastingAbility}</dd>
                </div>
            )}
            {spell.area_of_effect && (
                <div className="spell-card-meta-row">
                    <dt>Area</dt>
                    <dd>
                        {spell.area_of_effect.type || spell.area_of_effect.shape}
                        {spell.area_of_effect.size ? ` - ${spell.area_of_effect.size}` : ''}
                    </dd>
                </div>
            )}
        </dl>
    );
}

// Higher-level paragraphs + the classes footer: the two trailing reference
// blocks, out of the composition for the same ceiling reason.
function SpellCardHigherLevels({ paragraphs }) {
    if (paragraphs.length === 0) return null;
    return (
        <div className="spell-card-higher">
            <h4>At Higher Levels</h4>
            {paragraphs.map((text, i) => (
                <p key={i}>{text}</p>
            ))}
        </div>
    );
}

function SpellCardClasses({ classes }) {
    if (!Array.isArray(classes) || classes.length === 0) return null;
    return (
        <div className="spell-card-classes">
            <i className="fa-solid fa-book-open" aria-hidden="true" /> {classes.join(', ')}
        </div>
    );
}

function SpellCard({ spell, overrides = null }) {
    if (!spell) return null;
    const html = descriptionHtml(spell);
    const higherLevel = Array.isArray(spell.higher_level) ? spell.higher_level : [];
    const castingTime = overrides?.castingTime || spell.casting_time || '—';
    const school = overrides?.school || spell.school;

    return (
        <div className="spell-card">
            <div className="spell-card-header">
                <h3 className="spell-card-name">{spell.name}</h3>
                <div className="spell-card-badges">
                    <span className="spell-card-badge spell-card-level">{levelLabel(spell.level)}</span>
                    {school && (
                        <span className="spell-card-badge">{school}</span>
                    )}
                    {spell.concentration === true && (
                        <span className="spell-card-badge spell-card-conc">Concentration</span>
                    )}
                    {spell.ritual === true && (
                        <span className="spell-card-badge">Ritual</span>
                    )}
                </div>
            </div>

            <SpellCardMeta spell={spell} castingTime={castingTime} />

            {html && (
                <div className="spell-card-description" dangerouslySetInnerHTML={{ __html: html }} />
            )}

            <SpellCardHigherLevels paragraphs={higherLevel} />
            <SpellCardClasses classes={spell.classes} />
        </div>
    );
}

export default SpellCard;