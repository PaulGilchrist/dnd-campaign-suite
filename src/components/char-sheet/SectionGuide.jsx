// P5-02 (owner revision 2027-01-01): the section-heading turn notes. The
// heading itself (same .sectionHeader markup the sheet has always rendered)
// carries a quiet question-mark cue; clicking the heading OR the cue opens the
// shared Popup with that section's explanation and how the three sections
// relate to one another. Subtle by ruling: the sheet's stats stay above the
// fold — the guide lives behind the heading the player is already looking at.
// Local open state only (display UI); the Popup carries the modal-family
// dismissal law (Escape / backdrop / ×) for free.
import { useState } from 'react';
import Popup from '../common/popup.jsx';
import { TURN_SECTION_NOTES } from '../../services/rules/turnSections.js';
import './SectionGuide.css';

export default function SectionGuide({ section }) {
    const [open, setOpen] = useState(false);
    const note = TURN_SECTION_NOTES[section];
    const close = () => setOpen(false);
    return (
        <>
            <div
                className='sectionHeader section-guide-header'
                onClick={() => setOpen(true)}
                title={`What is this section? ${note.title.toLowerCase()} explained`}
            >
                {note.title}
                <button
                    type="button"
                    className="section-guide-cue"
                    aria-label={`Explain the ${note.title} section`}
                    title={`Explain the ${note.title} section`}
                    onClick={(e) => { e.stopPropagation(); setOpen(true); }}
                >
                    <i className="fa-solid fa-circle-question" aria-hidden="true" />
                </button>
            </div>
            {open && (
                <Popup onClickOrKeyDown={close} showCloseButton>
                    <div className="section-guide-body">
                        <h3>{note.title} — how this section fits your turn</h3>
                        {note.lines.map((line, i) => (
                            <p key={i} className="section-guide-line">
                                {line.text}{' '}
                                <span className="section-guide-citation">({line.citation})</span>
                            </p>
                        ))}
                    </div>
                </Popup>
            )}
        </>
    );
}