// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Guarded close-side focus landing (GK 2026-11-17): the guarded (staged-HIT)
// face keeps its zero-pull-on-open law — opening moves NO focus, whatever held
// it keeps it — but its CLOSE side no longer strands keyboard users at document
// root. Cancelling a staged attack unmounts the focused "Cancel attack" (or the
// guarded face's own Done) under activeElement, so the stranded-only restore
// parks focus on the stamped tabindex="-1" fallback host (the overlay's parent,
// the same useMenuRoving host the dismissable tier's no-anchor lane uses)
// instead of BODY. A close where focus is still healthily parked (e.g. on the
// opening chip) is never fought. Zero damage dispatches on cancel stays the
// void-guard law.
//
// Coverage split — do NOT duplicate here:
//   • popup.test.jsx — guarded zero-pull-on-open (chrome never steals focus).
//   • popup.close-restore.test.jsx — the dismissable faces' close-restore lanes
//     and the guarded open anchor-retention.
//   • AttackResultPopup.staged-cancel.test.jsx — the staged face's wiring:
//     Cancel's honest attack_cancelled row, the chain-cancel signal, dispatch
//     counts, and Done-commit payloads.
// This file pins ONLY the guarded CLOSE-side focus contract: stranded focus
// lands on the stamped host, healthy focus is never fought, and both honest
// exits of the real staged face land focus the same way.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import Popup from './popup.jsx';
import AttackResultPopup from './AttackResultPopup.jsx';

vi.mock('../../services/ui/sanitize.js', () => ({
  sanitizeHtml: vi.fn((html) => html),
}));

vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null),
  setRuntimeValue: vi.fn(() => Promise.resolve()),
  // :1124 DRL gate: FeatureTriggerButtons live-reads darkOnesLuckUses (null = no bucket → no offer row)
  useRuntimeValue: vi.fn(() => null),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// Flush the restore microtask AND its 0-ms fallback tick.
const settle = async () => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
};

// Mirrors the popup.close-restore harness: the chip both holds focus at open
// (jsdom clicks do not focus, so the test focuses where the law demands) and
// flips the state that mounts/unmounts the Popup — the real chip→staged→close
// sequence. The Cancel button inside children mirrors AttackResultPopup's
// staged face: the footer Done is suppressed, Cancel is an honest close exit.
function GuardedHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className="mc-dice-link" role="button" tabIndex={0} data-testid="chip" onClick={() => setOpen(true)}>
        +4
      </span>
      {open && (
        <Popup dismissable={false} onClickOrKeyDown={() => setOpen(false)}>
          <b>HIT (18 vs AC 12)</b>
          <button type="button" onClick={() => setOpen(false)}>Cancel attack</button>
        </Popup>
      )}
    </>
  );
}

describe('Popup guarded close-restore', () => {
  it.each([
    { label: 'stranded (BODY) focus lands on the stamped host, never BODY', preFocus: false },
    { label: 'healthily parked (chip) focus is never fought', preFocus: true },
  ])('guarded close: $label', async ({ preFocus }) => {
    const { container } = render(<GuardedHarness />);
    const chip = screen.getByTestId('chip');
    // Live lane: a real browser pre-focuses the tabIndex=0 chip on mousedown,
    // but jsdom never moves focus on click — with preFocus=false BODY holds it
    // across the whole staged exchange (the stranded-host lane).
    if (preFocus) chip.focus();
    fireEvent.click(chip);

    // Zero-pull-on-open: whatever held focus still holds it — the guarded
    // chrome never pulls — while the fallback host gets stamped (stamping while
    // open never MOVES focus).
    expect(document.activeElement).toBe(preFocus ? chip : document.body);
    expect(container.getAttribute('tabindex')).toBe('-1');

    fireEvent.click(screen.getByRole('button', { name: /Cancel attack/i }));
    await settle();

    // Stranded-only restore: focus that fell to BODY is parked on the stamped
    // host; focus still healthily on the chip is left untouched.
    expect(document.activeElement).toBe(preFocus ? chip : container);
    if (!preFocus) expect(container.getAttribute('tabindex')).toBe('-1');
  });

  // ── Consumer lane: the real staged HIT face ──

  const AUTO_DAMAGE = { name: 'Scimitar', formula: '1d6 + 2', damageType: 'Slashing', source: 'Goblin 1', targetName: 'Wild_Sage_Druid' };

  function StagedHarness() {
    const [popupHtml, setPopupHtml] = useState({
      name: 'Scimitar',
      type: 'd20',
      rollType: 'attack',
      rolls: [18],
      bonus: 3,
      hit: true,
      autoDamage: AUTO_DAMAGE,
    });
    // Host lane mirrors MonsterCardModal POST-GK-2026-11-17: the popup's
    // parentElement wrapper stays mounted and only the Popup unmounts, so the
    // stamped fallback host survives the close (here the RTL container plays
    // the persistent-host role).
    return popupHtml && (
      <AttackResultPopup
        popupHtml={popupHtml}
        onClose={() => setPopupHtml(null)}
        campaignName="test-campaign"
        attackerName="Goblin 1"
        setPopupHtml={setPopupHtml}
      />
    );
  }

  const panel = () => screen.getByTestId('popup-overlay').querySelector('.popup-modal');

  let captured = [];
  const capture = (e) => captured.push(e.detail);

  async function stageAndClose(buttonName) {
    captured = [];
    window.addEventListener('dice-roll-done', capture);
    const { container } = render(<StagedHarness />);
    try {
      // Guarded face: no pull on open — BODY still owns focus while the
      // staged damage popup is up.
      expect(document.activeElement).not.toBe(panel());
      fireEvent.click(screen.getByRole('button', { name: buttonName }));
      await settle();
      return container;
    } finally {
      window.removeEventListener('dice-roll-done', capture);
    }
  }

  it.each([
    { exit: 'Cancel attack', name: /Cancel attack/i, dispatches: 0 },
    { exit: 'Done', name: /^Done$/i, dispatches: 1 },
  ])('staged HIT: the $exit exit lands focus on the stamped host with $dispatches damage dispatch(es)', async ({ name, dispatches }) => {
    const container = await stageAndClose(name);
    expect(document.activeElement).toBe(container);
    expect(container.getAttribute('tabindex')).toBe('-1');
    // Zero-commit contract rides the cancel exit: cancelling persists no
    // damage lane at all; Done is the COMMIT exit whose single dice-roll-done
    // dispatch is existing law (pinned in staged-cancel.test.jsx). Either way,
    // the focus contract is that neither guarded exit strands BODY.
    expect(captured).toHaveLength(dispatches);
  });
});
