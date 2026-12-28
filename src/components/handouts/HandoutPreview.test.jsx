// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:35:42
// Item 4 print-handout shell contract: the preview portals to document.body
// (so its print isolation lane — body > :not(.handout-preview-portal) — sees
// it as a sibling of the app root no matter which host button opened it), the
// screen chrome is .no-print so ONLY the sheet hits paper, Escape/Close/
// backdrop are zero-state dismissals, and Print calls window.print() without
// touching any store lane. Pure presentation: this file census-fetches and
// finds zero. Host lanes (sheet content derivation, host survival, loading
// gates) are pinned by the host print tests, which delegate the shell
// mechanics here — do not duplicate them.
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import HandoutPreview from './HandoutPreview.jsx';

describe('HandoutPreview', () => {
  beforeEach(() => {
    window.print = vi.fn();
    global.fetch = vi.fn(() => Promise.reject(new Error('fetch must not be called by a handout preview')));
  });
  afterEach(cleanup);

  const renderPreview = (props = {}) => render(
    <HandoutPreview
      label="NPC Card — Marta"
      campaignName="test-campaign"
      onClose={vi.fn()}
      {...props}
    >
      <p>paper content</p>
    </HandoutPreview>
  );

  it('portals the full sheet — content, dialog semantics, footer credit — to document.body', () => {
    const { container } = renderPreview();
    expect(container.querySelector('.handout-preview-portal')).toBeNull();
    const portal = document.body.querySelector('.handout-preview-portal');
    expect(portal).not.toBeNull();
    const page = portal.querySelector('.handout-page');
    expect(page.textContent).toContain('paper content');
    expect(page.querySelector('.handout-footer').textContent)
      .toContain('test-campaign · NPC Card — Marta');
    expect(screen.getByRole('dialog', { name: 'NPC Card — Marta preview' })).toBeInTheDocument();
  });

  it('print isolation hooks: kit class on the portal root, .no-print chrome, sheet not .no-print', () => {
    renderPreview();
    // jsdom cannot evaluate the print CSS, so the class hooks the print lane
    // keys off (.ct-container:has(.ct-modal) + .no-print) are the contract.
    const portal = document.body.querySelector('.handout-preview-portal');
    expect(portal.classList.contains('ct-container')).toBe(true);
    expect(portal.querySelector('.ct-modal-header').classList.contains('no-print')).toBe(true);
    expect(portal.querySelector('.ct-modal-footer').classList.contains('no-print')).toBe(true);
    expect(portal.querySelector('.handout-page').classList.contains('no-print')).toBe(false);
  });

  it('Print runs window.print with zero store writes', () => {
    renderPreview();
    fireEvent.click(screen.getByRole('button', { name: /^print$/i }));
    expect(window.print).toHaveBeenCalledTimes(1);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('Close and a pure backdrop click dismiss; an in-sheet click never does', () => {
    const onClose = vi.fn();
    renderPreview({ onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Close preview' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    // The overlay query also proves the backdrop exists — a null here throws.
    fireEvent.click(document.body.querySelector('.ct-modal-overlay'));
    expect(onClose).toHaveBeenCalledTimes(2);
    // In-sheet click bubbles to the overlay guard (.ct-modal closest-match) — inert.
    fireEvent.click(document.body.querySelector('.handout-page'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('Escape closes and is consumed (capture) — hosts never see it', () => {
    const onClose = vi.fn();
    const hostListener = vi.fn();
    document.addEventListener('keydown', hostListener);
    renderPreview({ onClose });
    // Dispatch from BODY so the event travels the real path: document-capture
    // (preview, consumed) → body → document-bubble (host, never reached).
    fireEvent.keyDown(document.body, { key: 'Escape', bubbles: true });
    expect(onClose).toHaveBeenCalledTimes(1);
    // Dispatch is synchronous, so this is already decisive — no wait needed.
    expect(hostListener).not.toHaveBeenCalled();
    document.removeEventListener('keydown', hostListener);
  });
});
