// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:04:55
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ChoiceListModal } from './ChoiceListModal.jsx';

const defaultOptions = [
  { name: 'Option A', description: 'Description A' },
  { name: 'Option B', description: 'Description B' },
  { name: 'Option C', description: 'Description C' },
];

function makeProps(overrides) {
  return {
    icon: 'fa-star',
    title: 'Select Options',
    description: 'Choose your options below',
    options: defaultOptions,
    onClose: vi.fn(),
    onConfirm: vi.fn().mockResolvedValue(null),
    ...overrides,
  };
}

function clickConfirm(props = {}) {
  fireEvent.click(screen.getByRole('button', { name: props.confirmLabel || /Confirm/ }));
}

describe('ChoiceListModal', () => {
  describe('rendering', () => {
    it('renders title, description, every option with its description, and action buttons — omitting the paragraph when description is empty', () => {
      const { container, unmount } = render(<ChoiceListModal {...makeProps()} />);
      expect(container.querySelector('i.fa-star')).toBeInTheDocument();
      expect(screen.getByText('Select Options')).toBeInTheDocument();
      expect(screen.getByText('Choose your options below')).toBeInTheDocument();
      defaultOptions.forEach(opt => {
        expect(screen.getByText(opt.name)).toBeInTheDocument();
        expect(screen.getByText(`— ${opt.description}`)).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: /Confirm/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

      unmount();
      render(<ChoiceListModal {...makeProps({ description: '' })} />);
      expect(screen.getByText('Select Options')).toBeInTheDocument();
      expect(screen.queryByText('Choose your options below')).not.toBeInTheDocument();
    });

    it('supports custom confirm and cancel labels', () => {
      render(<ChoiceListModal {...makeProps({ confirmLabel: 'Select', cancelLabel: 'Dismiss' })} />);
      expect(screen.getByRole('button', { name: 'Select' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
    });
  });

  describe('single select', () => {
    it('keeps Confirm disabled and inert until a selection, then replaces the selection when another option is clicked', () => {
      const onConfirm = vi.fn().mockResolvedValue(null);
      render(<ChoiceListModal {...makeProps({ onConfirm })} />);
      const radios = screen.getAllByRole('radio');
      const confirm = screen.getByRole('button', { name: /Confirm/ });
      expect(confirm).toBeDisabled();

      // Nothing selected: a click on the inert button must not reach onConfirm.
      fireEvent.click(confirm);
      expect(onConfirm).not.toHaveBeenCalled();

      fireEvent.click(radios[0]);
      expect(confirm).toBeEnabled();
      expect(radios[0].checked).toBe(true);

      fireEvent.click(radios[1]);
      expect(radios[0].checked).toBe(false);
      expect(radios[1].checked).toBe(true);
    });
  });

  describe('multi select', () => {
    it('renders checkboxes with a live selection count and allows selecting every option up to the maximum', () => {
      render(<ChoiceListModal {...makeProps({ multiSelect: true, maxSelections: 3 })} />);
      expect(screen.queryAllByRole('radio')).toHaveLength(0);
      const checkboxes = screen.getAllByRole('checkbox');
      expect(checkboxes).toHaveLength(3);
      // fix#313 recipe pin: the former style={{ fontSize: '0.9em', opacity: 0.7,
      // marginTop: '4px' }} static is now .sp-body .choice-list-counter in
      // ChoiceListModal.css (the .sp-body prefix beats .sp-body p's 8px margin
      // so the migrated 4px top survives the cascade).
      const counter = screen.getByText('Selected: 0 / 3');
      expect(counter).toBeInTheDocument();
      expect(counter.classList.contains('choice-list-counter')).toBe(true);
      expect(counter.getAttribute('style')).toBeNull();

      checkboxes.forEach(cb => fireEvent.click(cb));
      expect(screen.getByText('Selected: 3 / 3')).toBeInTheDocument();
      checkboxes.forEach(cb => expect(cb.checked).toBe(true));
    });

    it('disables unselected options at max, ignores clicks on them, and re-enables them after deselecting', () => {
      render(<ChoiceListModal {...makeProps({ multiSelect: true, maxSelections: 2 })} />);
      const checkboxes = screen.getAllByRole('checkbox');
      fireEvent.click(checkboxes[0]);
      fireEvent.click(checkboxes[1]);
      expect(screen.getByText('Selected: 2 / 2')).toBeInTheDocument();
      expect(checkboxes[2].disabled).toBe(true);

      fireEvent.click(checkboxes[2]);
      expect(screen.getAllByRole('checkbox').filter(cb => cb.checked)).toHaveLength(2);
      expect(screen.getByText('Selected: 2 / 2')).toBeInTheDocument();

      fireEvent.click(checkboxes[1]);
      expect(checkboxes[2].disabled).toBe(false);
      fireEvent.click(checkboxes[2]);
      expect(screen.getByText('Selected: 2 / 2')).toBeInTheDocument();
      expect(checkboxes[1].checked).toBe(false);
      expect(checkboxes[2].checked).toBe(true);
    });
  });

  describe('existing selections', () => {
    it('badges matching existing options with (current), keeps the badge stable across selections, and retires it once selected', () => {
      const { unmount } = render(<ChoiceListModal {...makeProps({ existingSelections: ['Option A'] })} />);
      expect(screen.getAllByText('(current)')).toHaveLength(1);

      // Selecting a different option must not move or duplicate the badge.
      fireEvent.click(screen.getByText('Option B'));
      const badges = screen.getAllByText('(current)');
      expect(badges).toHaveLength(1);
      expect(badges[0].closest('label')).toHaveTextContent('Option A');
      expect(screen.getByText('Option B').closest('label')).not.toHaveTextContent('(current)');

      // Selecting the existing option itself retires its badge (it is now the selection).
      fireEvent.click(screen.getByText('Option A'));
      expect(screen.queryByText('(current)')).not.toBeInTheDocument();
      unmount();

      render(<ChoiceListModal {...makeProps({ existingSelections: ['Nonexistent Option'] })} />);
      expect(screen.queryByText('(current)')).not.toBeInTheDocument();
    });
  });

  describe('option accessors', () => {
    it('uses getOptionLabel and getOptionDescription, omitting empty descriptions', () => {
      const options = [
        { id: 1, label: 'Custom Label', customDesc: 'Custom description text' },
        { id: 2, label: 'Bare Option' },
      ];
      render(<ChoiceListModal {...makeProps({
        options,
        getOptionLabel: (opt) => opt.label,
        getOptionDescription: (opt) => opt.customDesc,
      })} />);
      expect(screen.getByText('Custom Label')).toBeInTheDocument();
      expect(screen.getByText('— Custom description text')).toBeInTheDocument();
      expect(screen.getByText('Bare Option').closest('label')).not.toHaveTextContent('—');
    });
  });

  describe('confirm', () => {
    it('passes the getOptionKey-selected key to onConfirm and names the radios via inputName', () => {
      const options = [{ id: 1, name: 'Opt1' }, { id: 2, name: 'Opt2' }];
      const onConfirm = vi.fn().mockResolvedValue(null);
      render(<ChoiceListModal {...makeProps({
        options,
        getOptionKey: (opt) => opt.id,
        inputName: 'myChoice',
        onConfirm,
      })} />);
      const radios = screen.getAllByRole('radio');
      radios.forEach(r => expect(r.name).toBe('myChoice'));

      fireEvent.click(radios[1]);
      clickConfirm();
      // Payload carries the custom key (2), not the label ('Opt2') — proves
      // getOptionKey drives selection identity end to end.
      expect(onConfirm).toHaveBeenCalledWith(2);
    });

    it('calls onConfirm with an array of selected keys in multi select', () => {
      const onConfirm = vi.fn().mockResolvedValue(null);
      render(<ChoiceListModal {...makeProps({ multiSelect: true, maxSelections: 3, onConfirm })} />);
      fireEvent.click(screen.getByText('Option A'));
      fireEvent.click(screen.getByText('Option B'));
      clickConfirm();
      expect(onConfirm).toHaveBeenCalledWith(['Option A', 'Option B']);
    });
  });

  describe('result view', () => {
    it('renders the HTML result, ignores overlay clicks, and closes via Done', async () => {
      const onClose = vi.fn();
      const onConfirm = vi.fn().mockResolvedValue({ payload: { description: '<strong>Bold result</strong>' } });
      render(<ChoiceListModal {...makeProps({ resultView: true, onConfirm, onClose })} />);
      fireEvent.click(screen.getByText('Option A'));
      clickConfirm();

      await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument());
      // Rendered as real HTML, not escaped text.
      expect(screen.getByText('Bold result').tagName).toBe('STRONG');
      expect(screen.getByText('Select Options')).toBeInTheDocument();

      fireEvent.click(document.querySelector('.sp-overlay'));
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('stays in the selection view when resultView is false or onConfirm returns null', async () => {
      const { unmount } = render(<ChoiceListModal {...makeProps({ resultView: false })} />);
      fireEvent.click(screen.getByText('Option A'));
      clickConfirm();
      expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
      expect(screen.getByText('Select Options')).toBeInTheDocument();
      unmount();

      const onConfirm = vi.fn().mockResolvedValue(null);
      render(<ChoiceListModal {...makeProps({ resultView: true, onConfirm })} />);
      fireEvent.click(screen.getByText('Option A'));
      clickConfirm();
      await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Option A'));
      expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
      expect(screen.getByText('Select Options')).toBeInTheDocument();
    });
  });

  describe('close/cancel', () => {
    it('calls onClose only when Cancel is clicked, never on the overlay', () => {
      const onClose = vi.fn();
      render(<ChoiceListModal {...makeProps({ onClose })} />);
      fireEvent.click(screen.getByText('Option A'));
      fireEvent.click(document.querySelector('.sp-overlay'));
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('SelectedComponent', () => {
    it('replaces the default inputs with custom rows and receives selected, existing, and max-disabled state', () => {
      const SelectedComponent = ({ option, selected, existing, disabled, onToggle }) => (
        <div
          className="custom-option"
          data-selected={selected}
          data-existing={existing}
          data-disabled={disabled}
          onClick={onToggle}
        >
          {option.name}
        </div>
      );
      const { container } = render(<ChoiceListModal {...makeProps({
        SelectedComponent,
        multiSelect: true,
        maxSelections: 2,
        existingSelections: ['Option A'],
      })} />);
      const rows = container.querySelectorAll('.custom-option');
      expect(rows).toHaveLength(3);
      expect(container.querySelectorAll('input')).toHaveLength(0);
      expect(rows[0].getAttribute('data-existing')).toBe('true');

      // onToggle drives selection; at max the remaining unselected row is disabled.
      fireEvent.click(rows[0]);
      expect(rows[0].getAttribute('data-selected')).toBe('true');
      fireEvent.click(rows[1]);
      expect(rows[2].getAttribute('data-disabled')).toBe('true');
    });
  });
});

// ── Cat-1 injection face (fixpass⚠#11 Wave E #44, disposition fixpass#303):
// the result view is an INTENTIONAL dangerouslySetInnerHTML surface — the
// onConfirm result payload's description is an arbitrary string, so the sink
// routes it through the real sanitizeHtml (src/services/ui/sanitize.js).
// sanitize.js runs UNMOCKED here; the library's allowlist contract is pinned
// exhaustively in sanitize.test.js, so this file pins only the COMPONENT
// WIRING, in both directions: hostile vectors never become elements, and the
// intentional markup survives as live elements instead of being over-escaped.
describe('ChoiceListModal - result description sanitization wiring', () => {
  it('strips hostile tags with their content and keeps intentional tags as live markup', async () => {
    const onConfirm = vi.fn().mockResolvedValue({
      payload: { description: 'Chosen: <strong>Option A</strong><br/>Result: <script>alert(1)</script><img src=x onerror=alert(1)>' },
    });
    const { container } = render(<ChoiceListModal {...makeProps({ resultView: true, onConfirm })} />);
    fireEvent.click(screen.getByText('Option A'));
    clickConfirm();
    await screen.findByRole('button', { name: 'Done' });

    const body = container.querySelector('.sp-body');
    expect(body).not.toBeNull();
    // Hostile census: neither vector becomes an element and no raw bytes survive.
    // Mutant-discriminating against the raw sink: both bite.
    expect(body.querySelector('script')).toBeNull();
    expect(body.querySelector('img')).toBeNull();
    expect(body.innerHTML).not.toContain('<script');
    expect(body.innerHTML).not.toContain('<img');
    // Intentional wrappers survive as real elements — not over-sanitized away
    // and not escaped to literal text (whole-body plain-escape "fix" mutant).
    expect(body.querySelector('strong')).toHaveTextContent('Option A');
    expect(body.querySelector('br')).not.toBeNull();
    expect(body.innerHTML).not.toContain('&lt;strong&gt;');
    expect(body).toHaveTextContent('Chosen: Option A');
  });
});
