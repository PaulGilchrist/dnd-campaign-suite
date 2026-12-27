// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:39:54
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MassCureWoundsModal from './MassCureWoundsModal.jsx';

// MassCureWoundsModal is a thin props adapter over CreatureSelectionModal.
// The shared modal's own behavior (target rendering, string targets, empty
// list, selection, maxTargets clamping, confirm/skip semantics) is covered
// by shared/CreatureSelectionModal.test.jsx, and the heal-lane FACES the
// props here arm (live HP rows, `At full HP` cue, dead gate) are pinned
// end-to-end in MassCureWoundsModal.live-hp-vacancy-cue.test.jsx. These
// tests pin only the wrapper's own contract: the fixed Mass Cure Wounds
// configuration, the bare-name → { name, type } mapping re-anchored with the
// campaign, the liveHp/fullHpCue arming, and unchanged callback forwarding.

const { capturedProps, reanchored } = vi.hoisted(() => ({ capturedProps: {}, reanchored: [] }));

vi.mock('./shared/CreatureSelectionModal.jsx', () => ({
  default: (props) => {
    Object.assign(capturedProps, props);
    return (
      <div data-testid="creature-selection-modal">
        <button type="button" onClick={() => props.onConfirm?.(['Ally1'])}>
          {props.confirmLabel || 'Confirm'}
        </button>
        <button type="button" onClick={() => props.onSkip?.()}>Skip</button>
      </div>
    );
  },
}));

// Re-anchor is exercised for real in the live-cue host test; here it is an
// identity pass-through so the forwarded list shape stays assertable, while
// `reanchored` records each call's campaign argument.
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
  it('supplies the fixed Mass Cure Wounds configuration to CreatureSelectionModal', () => {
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
  });

  it('maps bare-name targets onto the live board and arms the heal-lane props (liveHp + fullHpCue + campaignName)', () => {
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
    expect(reanchored).toEqual(['test-campaign']);
    expect(capturedProps.targets).toEqual([
      { name: 'Ally1', type: 'creature' },
      { name: 'TargetB', type: 'creature' },
    ]);
    expect(capturedProps.liveHp).toBe(true);
    expect(capturedProps.fullHpCue).toBe(true);
    expect(capturedProps.campaignName).toBe('test-campaign');
    expect(capturedProps.maxTargets).toBe(3);

    // Host callbacks are forwarded unchanged — the wrapper neither wraps nor
    // swallows them.
    fireEvent.click(screen.getByRole('button', { name: /Cure/ }));
    expect(onConfirm).toHaveBeenCalledWith(['Ally1']);

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onSkip).toHaveBeenCalled();
  });
});