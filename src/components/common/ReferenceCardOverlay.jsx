// ReferenceCardOverlay (visual-enhancement plan P4-01, shared since P4-01c) —
// the read-only reference-card chrome: the HandoutPreview portal pattern
// (".ct-container wrapper so the kit-tier ct-modal styles apply from ANY
// host") with the paper sheet inside for monsters. Hosts: the command palette
// (monster/spell hits + the monster→spell chain) and the combat MonsterCard
// modal (the per-spell review door — the GM reads a spell BEFORE casting
// without leaving the attack picker).
//
// Escape is document CAPTURE + stopPropagation — the house law for overlays
// that can stack (HandoutPreview): the keystroke answers ONLY the topmost
// card, and the host beneath keeps working after the pop.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import MonsterStatCard from '../handouts/MonsterStatCard.jsx';
import SpellCard from './SpellCard.jsx';
// The paper sheet's tokens + card styles ride WITH the card they style —
// imported explicitly so the overlay never depends on which handout screen
// the bundler happened to load (Vite dedupes against HandoutPreview's own
// imports).
import '../handouts/HandoutPreview.css';
import '../handouts/HandoutCards.css';
import './ReferenceCardOverlay.css';

function ReferenceCardOverlay({ entry, spellByName, onPop, onOpenSpell, footerActions = null }) {
    useEffect(() => {
        const handleKey = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            onPop();
        };
        document.addEventListener('keydown', handleKey, true);
        return () => document.removeEventListener('keydown', handleKey, true);
    }, [onPop]);

    // The monster card → spell card chain (owner 2027-01-01): delegation over
    // the paper sheet's rendered prose. <em> spans are the 5e data's own
    // spell-name encoding inside a Spellcasting description; only an <em>
    // whose trimmed text matches a loaded spell name (case-insensitive) is a
    // door — other emphasis stays plain ink (the P3-03 honest-match law).
    // spellByName is optional: hosts that open spell cards directly (the
    // combat modal's review door) pass no chain.
    const handleMonsterCardClick = (event) => {
        if (!spellByName) return;
        const em = event.target.closest('em');
        if (!em) return;
        const name = em.textContent.trim().toLowerCase();
        if (!name) return;
        const spell = spellByName.get(name);
        if (!spell) return;
        onOpenSpell(spell);
    };

    const isMonster = entry.kind === 'monster';
    const title = entry.row.name;

    return createPortal(
        <div className="ct-container reference-card-portal">
            <div
                className="ct-modal-overlay reference-card-overlay"
                onClick={onPop}
            >
                <div
                    className="ct-modal reference-card-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`${isMonster ? 'Monster' : 'Spell'} reference: ${title}`}
                    onClick={(e) => e.stopPropagation()}
                >
                    <div className="ct-modal-header">
                        <h3>
                            <i className={`fa-solid ${isMonster ? 'fa-paw' : 'fa-hat-wizard'}`} aria-hidden="true" />
                            {' '}{isMonster ? 'Monster' : 'Spell'} — {title}
                        </h3>
                        <button className="ct-modal-close" onClick={onPop} aria-label="Close" title="Close (Esc)">
                            <i className="fa-solid fa-xmark" aria-hidden="true" />
                        </button>
                    </div>
                    <div className="ct-modal-body">
                        {isMonster ? (
                            // The paper sheet wrapper (.handout-page) owns the
                            // light-face tokens the card classes read — the
                            // card renders exactly as it prints, untouched.
                            <div className="reference-card-sheet" onClick={handleMonsterCardClick}>
                                <article className="handout-page">
                                    <MonsterStatCard monster={entry.row} />
                                </article>
                            </div>
                        ) : (
                            <SpellCard spell={entry.row} />
                        )}
                    </div>
                    {/* Host-composed footer actions (P4-01c: the combat
                        modal's Cast Spell / Close row on the review door).
                        The palette hosts pass none — the reference card
                        stays read-only chrome. */}
                    {footerActions && (
                        <div className="reference-card-footer">
                            {footerActions}
                        </div>
                    )}
                </div>
            </div>
        </div>,
        document.body,
    );
}

export default ReferenceCardOverlay;