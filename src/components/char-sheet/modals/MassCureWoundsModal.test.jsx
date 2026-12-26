// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MassCureWoundsModal from './MassCureWoundsModal.jsx';

// MassCureWoundsModal is a thin props adapter over CreatureSelectionModal.
// The shared modal's own behavior (target rendering, string targets, empty
// list, selection, maxTargets clamping, confirm/skip semantics) is covered
// by shared/CreatureSelectionModal.test.jsx — these tests pin only the
// wrapper's contract: the fixed Mass Cure Wounds configuration it supplies
// and the props it forwards. The heal-lane faces those props arm (live HP
// rows, `At full HP` cue, dead gate) are pinned end-to-end in
// MassCureWoundsModal.live-hp-vacancy-cue.test.jsx.

const { capturedProps, reanchored } = vi.hoisted(() => ({ capturedProps: {}, reanchored: [] }));

vi.mock('./shared/CreatureSelectionModal.jsx', () => ({
  default: (props) => {
    Object.assign(capturedProps, props);
    return (
      <div data-testid="creature-selection-modal">
        <div className="sp-header">
          <i className={`fa-solid ${props.icon}`}></i> {props.title}
        </div>
        {props.description && <p>{props.description}</p>}
        <button type="button" onClick={() => props.onConfirm?.(['Ally1'])}>
          <i className={`fa-solid ${props.confirmIcon || 'fa-crosshairs'}`}></i> {props.confirmLabel || 'Confirm'}
        </button>
        <button type="button" onClick={() => props.onSkip?.()}>Skip</button>
      </div>
    );
  },
}));

// Re-anchor is exercised for real in the live-cue host test; here it is an
// identity pass-through so the forwarded list shape stays assertable.
vi.mock('../../../services/automation/handlers/healing/liveTargetHp.js', () => ({
  reanchorTargetsToLiveBoard: (targets, campaignName) => {
    reanchored.push(campaignName);
    return targets;
  },
}));

beforeEach(() => {
  Object.keys(capturedProps).forEach((key) => delete capturedProps[key]);
  reanchored.length = 0;
});

describe('MassCureWoundsModal', () => {
  it('supplies the Mass Cure Wounds spell configuration to CreatureSelectionModal', () => {
    render(<MassCureWoundsModal
      creatureTargets={['Ally1']}
      maxTargets={3}
      campaignName="test-campaign"
      onConfirm={() => {}}
      onSkip={() => {}}
    />);

    expect(capturedProps).toMatchObject({
      title: 'Mass Cure Wounds',
      icon: 'fa-heart',
      description: 'Choose up to 6 allies within 30 feet to heal.',
      confirmLabel: 'Cure',
      confirmIcon: 'fa-heart',
    });

    // Rendered output sanity: the fixed config reaches the DOM.
    expect(screen.getByText('Mass Cure Wounds')).toBeInTheDocument();
    expect(document.querySelector('.fa-heart')).toBeInTheDocument();
    expect(screen.getByText('Choose up to 6 allies within 30 feet to heal.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Cure/ })).toBeInTheDocument();
  });

  it('arms the heal-lane props: re-anchored live-HP targets + liveHp + fullHpCue + campaignName (AoV/Healing Word pattern)', () => {
    const onConfirm = vi.fn();
    const onSkip = vi.fn();

    render(<MassCureWoundsModal
      creatureTargets={['Ally1', 'TargetB']}
      maxTargets={3}
      campaignName="test-campaign"
      onConfirm={onConfirm}
      onSkip={onSkip}
    />);

    // Bare producer names become { name, type } candidates re-anchored onto
    // the live board with the campaign (mirror of the AoV/Healing Word hosts).
    expect(capturedProps.targets).toEqual([
      { name: 'Ally1', type: 'creature' },
      { name: 'TargetB', type: 'creature' },
    ]);
    expect(reanchored).toEqual(['test-campaign']);
    expect(capturedProps.liveHp).toBe(true);
    expect(capturedProps.fullHpCue).toBe(true);
    expect(capturedProps.campaignName).toBe('test-campaign');
    expect(capturedProps.maxTargets).toBe(3);

    fireEvent.click(screen.getByRole('button', { name: /Cure/ }));
    expect(onConfirm).toHaveBeenCalledWith(['Ally1']);

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onSkip).toHaveBeenCalled();
  });
});
