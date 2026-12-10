// Shared pre-roll bonus badge row (player-experience-polish P9): the save
// prompt's pre-roll face, extracted from SavePromptModal.jsx verbatim so the
// concentration prompt renders the SAME face for the same compute. Display-only
// lane — the Roll seam recomputes everything at commit time.

import CreatureBadge from './CreatureBadge.jsx';
import './PreRollBreakdown.css';

export default function PreRollBreakdown({ preRoll, current }) {
  if (!preRoll || !current || preRoll.promptId !== current.promptId) return null;
  return (
    <>
      <div className="preroll-bonus" data-testid="sp-preroll-bonus">
        <span className="preroll-base">{preRoll.baseLabel}</span>
        {preRoll.auraLabel && (
          <CreatureBadge icon="fa-shield-heart" label={preRoll.auraLabel} cls="effect-buff" tooltip={preRoll.auraTooltip} />
        )}
        {preRoll.buffChips.map(chip => (
          <CreatureBadge key={chip.key} icon={chip.icon} label={chip.label} cls={chip.cls} tooltip={chip.tooltip} />
        ))}
        <span className="preroll-total">{preRoll.totalLabel}</span>
      </div>
      {preRoll.auraUnmeasuredNote && (
        <p className="preroll-note" data-testid="sp-aura-unmeasured">{preRoll.auraUnmeasuredNote}</p>
      )}
    </>
  );
}