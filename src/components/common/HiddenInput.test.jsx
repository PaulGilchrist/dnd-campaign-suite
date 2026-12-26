// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24 — improved-and-trimmed pass (19→16 tests; blur-commit and clamping consolidated into it.each tables, added the edit-mode draft-integrity case)
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import HiddenInput from './HiddenInput.jsx';

// Renders HiddenInput with fresh handlers per test so no cross-test mock state leaks.
function setup(props = {}) {
  const handleInputToggle = vi.fn();
  const handleValueChange = vi.fn();
  const utils = render(
    <HiddenInput
      handleInputToggle={handleInputToggle}
      handleValueChange={handleValueChange}
      {...props}
    />
  );
  return { ...utils, handleInputToggle, handleValueChange };
}

describe('HiddenInput', () => {
  describe('display mode (showInput=false)', () => {
    it('shows the current value as text and offers no input', () => {
      setup({ showInput: false, value: 7 });

      expect(screen.getByText('7')).toBeInTheDocument();
      expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    });

    it('updates the displayed text when the value prop changes externally', () => {
      const { rerender } = setup({ showInput: false, value: 5 });

      rerender(
        <HiddenInput
          handleInputToggle={vi.fn()}
          handleValueChange={vi.fn()}
          showInput={false}
          value={12}
        />
      );

      expect(screen.getByText('12')).toBeInTheDocument();
      expect(screen.queryByText('5')).not.toBeInTheDocument();
    });

    it('still lets parent click handlers fire when displaying text', () => {
      // Only the editing input suppresses click propagation; the text display
      // must stay clickable so the parent can open edit mode.
      const onParentClick = vi.fn();
      render(
        <div onClick={onParentClick}>
          <HiddenInput
            handleInputToggle={vi.fn()}
            handleValueChange={vi.fn()}
            showInput={false}
            value={5}
          />
        </div>
      );

      fireEvent.click(screen.getByText('5'));

      expect(onParentClick).toHaveBeenCalledTimes(1);
    });
  });

  describe('edit mode (showInput=true)', () => {
    it('opens focused and pre-filled when the parent switches into edit mode', () => {
      // Consumers (CharHitPoints, CharGold, TrackedResourceInput) all mount in
      // display mode and toggle showInput on — the focus contract lives there.
      const { rerender } = setup({ showInput: false, value: 5 });
      expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();

      rerender(
        <HiddenInput
          handleInputToggle={vi.fn()}
          handleValueChange={vi.fn()}
          showInput
          value={5}
        />
      );

      const input = screen.getByRole('spinbutton');
      expect(input).toHaveValue(5);
      expect(input).toHaveFocus();
    });

    it('wires the max prop through as the input bounds', () => {
      setup({ showInput: true, value: 5, max: 20 });

      const input = screen.getByRole('spinbutton');
      expect(input).toHaveAttribute('min', '0');
      expect(input).toHaveAttribute('max', '20');
    });

    it('keeps typed text locally without committing on every keystroke', () => {
      const { handleValueChange, handleInputToggle } = setup({ showInput: true, value: 5 });

      fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12' } });

      expect(screen.getByRole('spinbutton')).toHaveValue(12);
      expect(handleValueChange).not.toHaveBeenCalled();
      expect(handleInputToggle).not.toHaveBeenCalled();
    });

    it('ignores external value changes while editing so the draft is not clobbered', () => {
      // An SSE echo of the same stat must not overwrite a half-typed draft.
      const { rerender } = setup({ showInput: true, value: 5 });
      fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12' } });

      rerender(
        <HiddenInput
          handleInputToggle={vi.fn()}
          handleValueChange={vi.fn()}
          showInput
          value={99}
        />
      );

      expect(screen.getByRole('spinbutton')).toHaveValue(12);
    });
  });

  describe('committing via blur or Enter', () => {
    const commitByBlur = (props, typedValue) => {
      const handlers = setup({ showInput: true, value: 5, ...props });
      const input = screen.getByRole('spinbutton');
      if (typedValue !== undefined) {
        fireEvent.change(input, { target: { value: String(typedValue) } });
      }
      fireEvent.blur(input);
      return handlers;
    };

    const commitByEnter = (props, typedValue) => {
      const handlers = setup({ showInput: true, value: 5, ...props });
      const input = screen.getByRole('spinbutton');
      if (typedValue !== undefined) {
        fireEvent.change(input, { target: { value: String(typedValue) } });
      }
      fireEvent.keyDown(input, { key: 'Enter' });
      return handlers;
    };

    it.each([
      ['untouched', undefined, 5],
      ['typed', 12, 12],
    ])('commits the %s draft on blur and toggles editing off once', (_name, typed, committed) => {
      const { handleValueChange, handleInputToggle } = commitByBlur({}, typed);

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(handleValueChange).toHaveBeenCalledWith(committed);
      expect(handleInputToggle).toHaveBeenCalledTimes(1);
    });

    it('commits a typed value on Enter without requiring blur', () => {
      const { handleValueChange, handleInputToggle } = commitByEnter({}, 12);

      expect(handleValueChange).toHaveBeenCalledWith(12);
      expect(handleInputToggle).toHaveBeenCalledTimes(1);
    });

    it('does not commit on other keys', () => {
      const { handleValueChange, handleInputToggle } = setup({ showInput: true, value: 5 });
      const input = screen.getByRole('spinbutton');

      fireEvent.change(input, { target: { value: '12' } });
      fireEvent.keyDown(input, { key: 'ArrowUp' });
      fireEvent.keyDown(input, { key: 'Tab' });

      expect(handleValueChange).not.toHaveBeenCalled();
      expect(handleInputToggle).not.toHaveBeenCalled();
    });

    it('cancels on Escape without committing the typed value', () => {
      const { handleValueChange, handleInputToggle } = setup({ showInput: true, value: 5 });
      const input = screen.getByRole('spinbutton');

      fireEvent.change(input, { target: { value: '12' } });
      fireEvent.keyDown(input, { key: 'Escape' });

      expect(handleValueChange).not.toHaveBeenCalled();
      expect(handleInputToggle).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['above-max', { max: 10 }, 15, 10],
      ['negative', {}, -5, 0],
      ['zero-max', { max: 0 }, 5, 0],
      ['no-max over-range', {}, 500, 500],
    ])('clamps a %s typed value on commit', (_name, props, typed, expected) => {
      const { handleValueChange } = commitByBlur(props, typed);

      expect(handleValueChange).toHaveBeenCalledWith(expected);
    });

    it('cancels without committing when the input is cleared and blurred', () => {
      // The cleared-draft guard is shared by blur and Enter (both route through
      // commit()): an empty draft must not write Number('') === 0.
      const { handleValueChange, handleInputToggle } = commitByBlur({}, '');

      expect(handleValueChange).not.toHaveBeenCalled();
      expect(handleInputToggle).toHaveBeenCalledTimes(1);
    });

    it('still commits an explicitly typed 0', () => {
      const { handleValueChange, handleInputToggle } = commitByBlur({}, '0');

      expect(handleValueChange).toHaveBeenCalledWith(0);
      expect(handleInputToggle).toHaveBeenCalledTimes(1);
    });
  });

  describe('event containment inside clickable parents', () => {
    it('stops click events on the input from reaching parent handlers', () => {
      const onParentClick = vi.fn();
      render(
        <div onClick={onParentClick}>
          <HiddenInput
            handleInputToggle={vi.fn()}
            handleValueChange={vi.fn()}
            showInput
            value={5}
          />
        </div>
      );

      fireEvent.click(screen.getByRole('spinbutton'));

      expect(onParentClick).not.toHaveBeenCalled();
    });

    it('stops keydown events on the input from reaching parent handlers', () => {
      const onParentKeyDown = vi.fn();
      render(
        <div onKeyDown={onParentKeyDown}>
          <HiddenInput
            handleInputToggle={vi.fn()}
            handleValueChange={vi.fn()}
            showInput
            value={5}
          />
        </div>
      );

      fireEvent.keyDown(screen.getByRole('spinbutton'), { key: 'ArrowUp' });

      expect(onParentKeyDown).not.toHaveBeenCalled();
    });
  });
});