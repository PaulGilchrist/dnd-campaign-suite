// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:14:38
/* Lane — .ct-* design-kit convergence (QA backlog tranche 1, Encounters view):
 * the Load/Save/Rename modal shell rides the shared App.css kit tiers —
 * .ct-modal-overlay / .ct-modal / .ct-modal-header / .ct-modal-close /
 * .ct-modal-body chrome, .ct-label/.ct-input fields, the .ct-btn hierarchy for
 * every button (rows: sm / sm-primary / sm-danger), and .ct-empty-state for
 * the no-saved-encounters face. The retired bespoke tokens
 * (.encounter-modal-overlay/-header/-close/-body/-empty and the
 * .encounter-btn-* variants) must render ZERO. In-panel click inertness is a
 * pinned behavior lane: the guard follows the kit class (.ct-modal), so an
 * inside click never closes while a pure backdrop click does (the latter is
 * pinned in the escape-backdrop-close sibling — see below).
 * Harness mirrors EncounterModal.test.jsx (real component, no mocks needed —
 * no description fixtures, so MarkdownPreview never mounts).
 * 2026-12-28 improve-and-trim (5 → 5, de-duplicated): the loading placeholder
 * face, the Save disabled gate, the pure backdrop close and the row-count
 * census were only re-pinned here — they live STRONGER in siblings and are
 * NOT re-pinned below. Also fixed the in-panel test's misleading comment (the
 * name span — not the Load button — is the handler-free click target).
 * Owned elsewhere — never re-pinned in this file: loading placeholder face —
 *   EncounterModal.loading-gate.test.jsx; Save/Rename disabled gates —
 *   EncounterModal.name-gate.test.jsx; pure backdrop/Escape close ×-parity,
 *   overlay unmount and the header Close button —
 *   EncounterModal.escape-backdrop-close.test.jsx; row icon title↔aria census
 *   and row counts — EncounterModal.row-icon-titles.test.jsx +
 *   EncounterModal.test.jsx (this file keeps ONLY the Rename/Delete verbatim
 *   title bytes, per row-icon-titles' explicit delegation). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

const ENCOUNTERS = [
  { name: 'goblin-ambush', effectiveXP: 400 },
  { name: 'crag-mole-lair' },
];

const renderModal = (props = {}) => render(
  <EncounterModal
    isOpen
    onClose={vi.fn()}
    mode="load"
    onSave={vi.fn()}
    onLoad={vi.fn()}
    onDelete={vi.fn()}
    onRename={vi.fn()}
    encounters={ENCOUNTERS}
    loading={false}
    {...props}
  />
);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('EncounterModal — kit chrome (tranche 1)', () => {
  it('load-mode shell renders the .ct-modal* chrome with zero retired tokens', () => {
    const { container } = renderModal();
    const overlay = container.querySelector('.ct-modal-overlay');
    expect(overlay).toBeInTheDocument();
    expect(overlay.querySelector('.ct-modal')).toBeInTheDocument();
    expect(container.querySelector('.ct-modal-header h3')).toHaveTextContent('Load Encounter');
    expect(container.querySelector('.ct-modal-close')).toBeInTheDocument();
    expect(container.querySelector('.ct-modal-body')).toBeInTheDocument();
    // Retired bespoke chrome tokens render nowhere.
    expect(container.querySelector('.encounter-modal-overlay')).toBeNull();
    expect(container.querySelector('.encounter-modal-header')).toBeNull();
    expect(container.querySelector('.encounter-modal-close')).toBeNull();
    expect(container.querySelector('.encounter-modal-body')).toBeNull();
    // The whole family's bespoke button tiers are gone.
    expect(container.querySelectorAll('.encounter-btn, [class*="encounter-btn-"]').length).toBe(0);
  });

  it('row actions ride the kit hierarchy (sm / sm-primary / sm-danger) with verbatim titles intact', () => {
    renderModal();
    const load = screen.getByRole('button', { name: 'Load "goblin-ambush"' });
    expect(load).toHaveClass('ct-btn', 'ct-btn-sm', 'ct-btn-primary');
    const rename = screen.getByRole('button', { name: 'Rename "goblin-ambush"' });
    expect(rename).toHaveClass('ct-btn', 'ct-btn-sm');
    expect(rename).toHaveAttribute('title', 'Rename "goblin-ambush"');
    const del = screen.getByRole('button', { name: 'Delete "goblin-ambush"' });
    expect(del).toHaveClass('ct-btn', 'ct-btn-sm', 'ct-btn-danger');
    expect(del).toHaveAttribute('title', 'Delete "goblin-ambush"');
  });

  it('empty pool renders the .ct-empty-state kit face, not the retired bespoke token', () => {
    const { container } = renderModal({ encounters: [] });
    const empty = container.querySelector('.ct-empty-state');
    expect(empty).toHaveTextContent('No saved encounters yet.');
    expect(container.querySelector('.encounter-modal-empty')).toBeNull();
  });

  it('save mode fields and the commit button ride .ct-label/.ct-input/.ct-btn-primary inside the kept wrapper', () => {
    const { container } = renderModal({ mode: 'save' });
    const wrapper = container.querySelector('.encounter-modal-save');
    expect(wrapper).toBeInTheDocument();
    expect(wrapper.querySelector('label')).toHaveClass('ct-label');
    expect(wrapper.querySelector('input')).toHaveClass('ct-input');
    // Disabled-gate law is owned stronger by name-gate (mount + live tracking);
    // this lane pins ONLY the kit classes on the commit button.
    expect(screen.getByRole('button', { name: 'Save' })).toHaveClass('ct-btn', 'ct-btn-primary');
  });

  it('a click bubbling from inside the panel stays inert behind the .ct-modal guard', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    // The row's name span carries no handler of its own — the click can only
    // reach the overlay's close path by bubbling, and the .ct-modal guard must
    // absorb it (a pure backdrop close is pinned in escape-backdrop-close).
    fireEvent.click(screen.getByText('Goblin Ambush'));
    expect(onClose).not.toHaveBeenCalled();
  });
});