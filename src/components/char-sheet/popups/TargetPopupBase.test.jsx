// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:41:06
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TargetPopupBase from './TargetPopupBase.jsx';

// Dedicated spec for the shared TargetPopupBase. The only consumer is
// MultiTargetPopup, whose spec deliberately does NOT duplicate the base's
// lanes (spell-name rendering, the 'Spell' fallback, Escape → onSkip are
// owned HERE); MetamagicPopup does not mount the base. Direct mount of the
// real component, zero mocks of base internals.
//
// Behavioral contract pinned:
//   • Name line: <strong>{spell?.name || 'Spell'}</strong> + subtitle.
//     Empty-string name is falsy (||, not ??); level uses ?? (0 respected,
//     missing falls to defaultLevel); spellSubtitle != null overrides the
//     derived "— Level N school" line.
//   • Keyboard: Escape is the ONLY handled key — onSkip, zero args, no
//     latch. The handler tracks the CURRENT onSkip identity and is removed
//     on unmount (post-unmount Escape is inert; a fresh mount fires once).
//   • Buttons/content: confirm defaults to disabled; confirm fires onConfirm
//     once and never skips; cancel fires onSkip; description renders only
//     when provided; children render.

const EM_DASH = '\u2014';

const mockOnConfirm = vi.fn();
const mockOnSkip = vi.fn();

// title/icon deliberately distinct from every fallback word.
function makeProps(overrides = {}) {
  return {
    icon: 'fa-solid fa-shield-halved',
    title: 'Base Popup Title',
    spell: { name: 'Shield of Faith', level: 1 },
    onConfirm: mockOnConfirm,
    onSkip: mockOnSkip,
    ...overrides,
  };
}

// The <p class="metamagic-spell-name"> line is rendered ONLY by the base —
// no consumer can shadow this selector.
const nameLine = () => document.querySelector('.metamagic-spell-name');
// Default labels are pinned by these role lookups themselves: a renamed
// default would fail here.
const confirmButton = () => screen.getByRole('button', { name: 'Confirm' });
const cancelButton = () => screen.getByRole('button', { name: 'Cancel' });

describe('TargetPopupBase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Name + subtitle truth table: every derivation branch, byte-exact full line.
  it.each([
    { label: 'spell absent: name falls back, level/school default', spell: undefined, school: undefined, defaultLevel: undefined, spellSubtitle: undefined, line: `Spell ${EM_DASH} Level 1 Abjuration` },
    { label: 'name and level come from the spell; school overrides the default', spell: { name: 'Fireball', level: 3 }, school: 'Evocation', defaultLevel: undefined, spellSubtitle: undefined, line: `Fireball ${EM_DASH} Level 3 Evocation` },
    { label: 'empty-string name is falsy (|| not ??)', spell: { name: '', level: 2 }, school: undefined, defaultLevel: undefined, spellSubtitle: undefined, line: `Spell ${EM_DASH} Level 2 Abjuration` },
    { label: 'level 0 is respected (??)', spell: { name: 'Light', level: 0 }, school: undefined, defaultLevel: undefined, spellSubtitle: undefined, line: `Light ${EM_DASH} Level 0 Abjuration` },
    { label: 'spell without level falls to defaultLevel', spell: { name: 'Detect Magic' }, school: undefined, defaultLevel: 2, spellSubtitle: undefined, line: `Detect Magic ${EM_DASH} Level 2 Abjuration` },
    { label: 'spellSubtitle overrides the derived line', spell: { name: 'Shield', level: 1 }, school: undefined, defaultLevel: undefined, spellSubtitle: 'Ritual, Concentration', line: 'Shield Ritual, Concentration' },
    { label: 'empty spellSubtitle is honored (!= null)', spell: { name: 'Shield', level: 1 }, school: undefined, defaultLevel: undefined, spellSubtitle: '', line: 'Shield ' },
  ])('$label', ({ spell, school, defaultLevel, spellSubtitle, line }) => {
    render(
      <TargetPopupBase
        {...makeProps({ spell, spellSubtitle })}
        {...(school !== undefined ? { school } : {})}
        {...(defaultLevel !== undefined ? { defaultLevel } : {})}
      />
    );

    expect(nameLine().textContent).toBe(line);
  });

  describe('keydown lane (Escape-only guard)', () => {
    it('Escape skips on EVERY press — no latch — with zero arguments, and never confirms', () => {
      render(<TargetPopupBase {...makeProps()} />);

      fireEvent.keyDown(document, { key: 'Escape' });
      fireEvent.keyDown(document, { key: 'Escape' });

      expect(mockOnSkip).toHaveBeenCalledTimes(2);
      expect(mockOnSkip).toHaveBeenCalledWith(); // zero-arg call, unlike the confirm button
      expect(mockOnConfirm).not.toHaveBeenCalled();
    });

    it('every other key is inert — the guard branches ONLY on "Escape"', () => {
      render(<TargetPopupBase {...makeProps({ confirmDisabled: false })} />);

      for (const key of ['Enter', 'Tab', 'a', 'ArrowDown', 'Esc']) {
        fireEvent.keyDown(document, { key });
      }

      expect(mockOnConfirm).not.toHaveBeenCalled();
      expect(mockOnSkip).not.toHaveBeenCalled();
    });

    it('follows the CURRENT onSkip: after an identity swap the stale handler is dead', () => {
      const skipV1 = vi.fn();
      const skipV2 = vi.fn();
      const { rerender } = render(<TargetPopupBase {...makeProps({ onSkip: skipV1 })} />);

      rerender(<TargetPopupBase {...makeProps({ onSkip: skipV2 })} />);
      fireEvent.keyDown(document, { key: 'Escape' });

      expect(skipV2).toHaveBeenCalledTimes(1);
      expect(skipV1).not.toHaveBeenCalled();
    });

    it('listener is removed on unmount: Escape after unmount is inert and a fresh mount skips exactly once', () => {
      // Observable-only leak check (no addEventListener spying): a leaked
      // listener would fire post-unmount, and a double-registered one would
      // make the fresh-mount press call skip twice.
      const skip = vi.fn();
      const { unmount } = render(<TargetPopupBase {...makeProps({ onSkip: skip })} />);

      unmount();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(skip).not.toHaveBeenCalled();

      render(<TargetPopupBase {...makeProps({ onSkip: skip })} />);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(skip).toHaveBeenCalledTimes(1);
    });
  });

  describe('action buttons and content slots', () => {
    it('confirm defaults to disabled (clicks inert) and cancel fires onSkip', () => {
      render(<TargetPopupBase {...makeProps()} />);

      expect(confirmButton()).toBeDisabled();
      fireEvent.click(confirmButton());
      expect(mockOnConfirm).not.toHaveBeenCalled();

      fireEvent.click(cancelButton());
      expect(mockOnSkip).toHaveBeenCalledTimes(1);
    });

    it('an enabled confirm fires onConfirm once and never skips', () => {
      render(<TargetPopupBase {...makeProps({ confirmDisabled: false, confirmLabel: 'Take Effect' })} />);

      fireEvent.click(screen.getByRole('button', { name: 'Take Effect' }));

      expect(mockOnConfirm).toHaveBeenCalledTimes(1);
      expect(mockOnSkip).not.toHaveBeenCalled();
    });

    it('description renders only when provided; children render', () => {
      const { unmount } = render(
        <TargetPopupBase {...makeProps({ description: 'A chosen description' })}>
          <p>CHILD-MARKER</p>
        </TargetPopupBase>
      );

      expect(screen.getByText('A chosen description')).toBeInTheDocument();
      expect(screen.getByText('CHILD-MARKER')).toBeInTheDocument();
      unmount();

      render(<TargetPopupBase {...makeProps({ description: undefined })} />);
      expect(screen.queryByText('A chosen description')).not.toBeInTheDocument();
    });
  });
});