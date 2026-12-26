// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Regression lock for bug-quick-create-seeded-modal-escape-dead-after-refused-
// create: the seeded quick-create modals toggle `disabled={seeding}` on BOTH
// footer buttons, so the clicked Create sheds focus to BODY mid-create and the
// overlay-subtree keydown lane can never again see an Escape (dispatched at
// BODY, it bubbles body→window, never back down through the overlay). The
// shared hook answers those stranded-focus keydowns from a window-level
// listener.
//
// OWNED here (hook-level unit lane — the component family tests dispatch
// keydowns FROM THE INPUT (subtree) only, e.g.
// CampaignSelection.create-modal-dismiss.test.jsx):
//   - lane split: a panel-targeted Escape fires exactly once (subtree lane);
//     a stranded BODY/HTML-targeted Escape is rescued exactly once each;
//   - the rescue honours a custom panelSelector;
//   - the rescue stays silent on non-Escape keys and on document-targeted
//     Escapes (AvatarModal.jsx runs its OWN document-level lane — run2#1906);
//   - a persistent host with no dialog mounted never acts (CampaignSelection
//     calls the hook while its modal is closed);
//   - unmount removes the window listener.
// PINNED ELSEWHERE — do not re-pin here: mid-create `disabled` inertness on
// all lanes (AllySelectionModal.dismiss.test.jsx hook seam +
// CampaignSelection.create-modal-dismiss.test.jsx live mid-create flow);
// backdrop click + panel-started drag guard (CampaignSelection + the
// Quests/Notes/Sessions/Factions/Settlements escape-backdrop families);
// the consumer-side exactly-once collapse when a second document lane runs
// (AvatarModal.test.jsx).
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { useModalDismiss } from './useModalDismiss.js';

// Thin dialog wired exactly like SeededCampaignModal.jsx: the overlay carries
// the returned mousedown/click/keydown handlers and the panel is the
// panelSelector root. `open=false` mirrors the persistent-host consumers
// (CampaignSelection): hook still called, dialog not rendered.
function DismissHost({ onCancel, open = true, panelSelector = '.modal-content' }) {
  const { handleKeyDown, handleOverlayMouseDown, handleOverlayClick } =
    useModalDismiss(onCancel, { panelSelector });
  if (!open) return <div className="host">persistent host, dialog closed</div>;
  return (
    <div
      className="modal-overlay"
      role="presentation"
      onMouseDown={handleOverlayMouseDown}
      onClick={handleOverlayClick}
      onKeyDown={handleKeyDown}
    >
      <div className={panelSelector.replace(/^\./, '')} role="dialog" aria-modal="true">
        <input autoFocus placeholder="Enter campaign name" />
        <button>Cancel</button>
      </div>
    </div>
  );
}

const input = () => document.querySelector('input[placeholder="Enter campaign name"]');
const pressEscapeOnBody = () => fireEvent.keyDown(document.body, { key: 'Escape' });

describe('useModalDismiss: Escape rescue for focus stranded outside the panel', () => {
  it('splits the lanes: a panel-targeted Escape fires exactly once; stranded BODY/HTML Escapes are each rescued exactly once', () => {
    const onCancel = vi.fn();
    render(<DismissHost onCancel={onCancel} />);

    // Focus inside the panel: ONLY the subtree lane may act — a window-lane
    // answer here would double-cancel and lose the stacked-dialog scoping.
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Focus stranded on BODY (the refused-create face: the clicked disabled
    // Create button sheds activeElement to BODY and nothing refocuses) —
    // the window rescue answers, and only it can.
    pressEscapeOnBody();
    expect(onCancel).toHaveBeenCalledTimes(2);

    // <html> is the other documented stranded-focus target of the rescue.
    fireEvent.keyDown(document.documentElement, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it('the rescue lane honours a custom panelSelector', () => {
    const onCancel = vi.fn();
    render(<DismissHost onCancel={onCancel} panelSelector=".pi-modal" />);

    // The stranded-focus rescue queries the CUSTOM panel class; a hard-coded
    // default selector would find nothing and stay silent.
    pressEscapeOnBody();

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('stays silent on non-Escape keys and on document-targeted Escapes', () => {
    const onCancel = vi.fn();
    render(<DismissHost onCancel={onCancel} />);

    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(onCancel).not.toHaveBeenCalled();

    // AvatarModal.jsx carries its OWN document-level one-shot Escape lane; a
    // rescue that acted on target=document would fire onClose twice per press
    // there, so this lane answers ONLY the <body>/<html> stranded-focus
    // targets. (The exactly-once collapse for a consumer running a second
    // lane is the CLOSE HANDLER's contract — pinned in AvatarModal.test.jsx,
    // run2#1906.)
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('a persistent host with no dialog mounted never acts on page-wide Escapes', () => {
    const onCancel = vi.fn();
    render(<DismissHost onCancel={onCancel} open={false} />);

    pressEscapeOnBody();

    expect(onCancel).not.toHaveBeenCalled();
  });

  it('unmount removes the window listener (no leak, Escape dead afterwards)', () => {
    const onCancel = vi.fn();
    const { unmount } = render(<DismissHost onCancel={onCancel} />);
    unmount();

    pressEscapeOnBody();

    expect(onCancel).not.toHaveBeenCalled();
  });
});
