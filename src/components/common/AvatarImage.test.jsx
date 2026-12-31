// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-27
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import AvatarImage from './AvatarImage.jsx';

// One render per test keeps queries unambiguous; setup.js cleans up after each.
// The wrapper is the component's single root element; its classes are a styling
// contract consumed by five consumer CSS files, so they are pinned here too.
function renderAvatar(props) {
  const utils = render(<AvatarImage name="Test" {...props} />);
  return { ...utils, wrapper: utils.container.firstElementChild };
}

describe('AvatarImage', () => {
  // Branch-by-branch src resolution is pinned canonically in avatarSrc.test.js;
  // these two cases only pin the wiring — that the component routes imagePath +
  // campaignName into resolveAvatarSrc in that order and paints the result.
  // Distinctive fixtures kill an argument-swap mutant (swapping yields a
  // different/absent src for both cases).
  describe('image mode (imagePath provided)', () => {
    it('paints the campaign-prefixed src and alt on the image, hiding the initials', () => {
      renderAvatar({ name: 'Test User', imagePath: 'avatar.png', campaignName: 'my-campaign' });
      const img = screen.getByRole('img');
      expect(img).toHaveAttribute('src', 'campaigns/my-campaign/avatar.png');
      expect(img).toHaveAttribute('alt', 'Test User');
      expect(img).toHaveClass('avatar-image');
      expect(screen.queryByText('T')).not.toBeInTheDocument();
    });

    it('paints a relative path unchanged when no campaign is known', () => {
      renderAvatar({ imagePath: '/avatar.png' });
      expect(screen.getByRole('img')).toHaveAttribute('src', '/avatar.png');
    });

    it('falls back to initial mode when imagePath is an empty string', () => {
      const { wrapper } = renderAvatar({ imagePath: '', campaignName: 'my-campaign' });
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(wrapper).toHaveTextContent('T');
    });
  });

  // '' names the falsy branch; null/undefined hit the identical `name ?` check
  // (same-branch, trimmed). The lowercase case pins toUpperCase.
  describe('initial mode (no usable imagePath)', () => {
    it.each([
      ['first letter of a name', 'Test User', 'T'],
      ['uppercases a lowercase name', 'lowercase', 'L'],
      ['question mark for empty name', '', '?'],
    ])('%s', (_label, name, expectedInitial) => {
      const { wrapper } = renderAvatar({ name });
      expect(screen.getByText(expectedInitial)).toBeInTheDocument();
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(wrapper).toHaveClass('avatar-wrapper', 'avatar-initial');
    });
  });

  // Dangling imagePath (a DB row whose file is gone): the browser fires error on
  // the 404, and the naturalWidth probe catches a zero-pixel payload delivered as
  // a "successful" load. Both must converge onto the initials disc; a genuinely
  // painting image keeps the existing <img> branch byte-identical.
  describe('failed image load (dangling path)', () => {
    it('renders the initials disc instead of a broken image when the load errors', () => {
      const { wrapper } = renderAvatar({ imagePath: '/missing.png' });
      fireEvent.error(screen.getByRole('img'));

      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(wrapper).toHaveClass('avatar-initial');
      expect(wrapper).toHaveTextContent('T');
    });

    it('renders the initials disc when a "successful" load decodes zero pixels', () => {
      const { wrapper } = renderAvatar({ imagePath: '/empty.png' });
      const img = screen.getByRole('img');
      expect(img.naturalWidth).toBe(0); // jsdom never decodes — the probe's tripwire
      fireEvent.load(img);

      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(wrapper).toHaveClass('avatar-initial');
    });

    it('keeps the painting image on a successful load (no lingering initials)', () => {
      const { wrapper } = renderAvatar({ imagePath: '/avatar.png' });
      const img = screen.getByRole('img');
      Object.defineProperty(img, 'naturalWidth', { value: 240 });
      fireEvent.load(img);

      expect(screen.getByRole('img')).toHaveAttribute('src', '/avatar.png');
      expect(wrapper).not.toHaveClass('avatar-initial');
      expect(screen.queryByText('T')).not.toBeInTheDocument();
    });

    it('retries the image when a later imagePath resolves to a new src', () => {
      const { rerender } = render(<AvatarImage name="Test" imagePath="/missing.png" />);
      fireEvent.error(screen.getByRole('img'));
      expect(screen.queryByRole('img')).not.toBeInTheDocument();

      rerender(<AvatarImage name="Test" imagePath="/fixed.png" />);
      expect(screen.getByRole('img')).toHaveAttribute('src', '/fixed.png');
    });

    it('keeps the consumer-wired interactive tier on the degraded disc', () => {
      // Arming stays the consumer's decision (NPCFormModal/CharSummary gate on a
      // truthy path; CreatureCard's avatar click opens the stat modal, not a
      // zoom) — the failed face must not silently strip the tier.
      const onClick = vi.fn();
      renderAvatar({ imagePath: '/missing.png', onClick });
      fireEvent.error(screen.getByRole('img'));

      const disc = screen.getByRole('button');
      expect(disc).toHaveAttribute('tabindex', '0');
      fireEvent.keyDown(disc, { key: 'Enter' });
      expect(onClick).toHaveBeenCalledTimes(1);
    });
  });

  describe('sizing', () => {
    it.each([
      ['default size', undefined, '60px'],
      ['custom size', 100, '100px'],
    ])('%s applies to image avatar box', (_label, size, expectedPx) => {
      const { wrapper } = renderAvatar({ imagePath: '/avatar.png', size });
      expect(wrapper).toHaveStyle({ width: expectedPx, height: expectedPx });
    });

    // One fixture pins the whole fontSize formula (size * 0.4) — a second
    // fixture exercises the identical expression (same-branch, trimmed).
    it('initial avatar with size 80 scales font to 32px', () => {
      const { wrapper } = renderAvatar({ size: 80 });
      expect(wrapper).toHaveStyle({ width: '80px', height: '80px', fontSize: '32px' });
    });
  });

  // The component duplicates its interactive props across both render branches,
  // so every interactivity test runs against both variants.
  const variants = [
    ['image avatar', { imagePath: '/avatar.png' }],
    ['initial avatar', {}],
  ];

  describe.each(variants)('interactivity — %s', (_label, variantProps) => {
    it('calls onClick once per click', () => {
      const onClick = vi.fn();
      renderAvatar({ ...variantProps, onClick });
      fireEvent.click(screen.getByRole('button'));
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it.each(['Enter', ' '])(
      'activates on %s key for keyboard users',
      (key) => {
        const onClick = vi.fn();
        renderAvatar({ ...variantProps, onClick });
        fireEvent.keyDown(screen.getByRole('button'), { key });
        expect(onClick).toHaveBeenCalledTimes(1);
      }
    );

    // One unrelated key kills every "accept any key" mutant; Enter/Space
    // positives above pin the exact accepted set.
    it('does not activate on an unrelated key', () => {
      const onClick = vi.fn();
      renderAvatar({ ...variantProps, onClick });
      fireEvent.keyDown(screen.getByRole('button'), { key: 'Escape' });
      expect(onClick).not.toHaveBeenCalled();
    });

    it('is exposed as a focusable button with pointer cursor', () => {
      const { wrapper } = renderAvatar({ ...variantProps, onClick: vi.fn() });
      expect(wrapper).toHaveAttribute('role', 'button');
      expect(wrapper).toHaveAttribute('tabindex', '0');
      expect(wrapper).toHaveStyle({ cursor: 'pointer' });
    });

    it('is a static, inert element when onClick is omitted', () => {
      const { wrapper } = renderAvatar(variantProps);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(wrapper).not.toHaveAttribute('tabindex');
      expect(wrapper).not.toHaveStyle({ cursor: 'pointer' });
      expect(() => fireEvent.click(wrapper)).not.toThrow();
    });
  });

  // P2-06: the ring class dresses the FALLBACK disc only (the initiative
  // cards' portrait-less tokens carry their class-ring identity); the image
  // face and the no-ring face stay byte-unchanged.
  describe('ringClass on the fallback disc', () => {
    it('dresses the initials disc with the supplied ring class', () => {
      const { wrapper } = renderAvatar({ ringClass: 'token-ring-class-fighter' });
      expect(wrapper).toHaveClass('avatar-wrapper', 'avatar-initial', 'token-ring-class-fighter');
    });

    it('omits the class entirely when no ring is supplied', () => {
      const { wrapper } = renderAvatar({});
      expect(wrapper.className).toBe('avatar-wrapper avatar-initial');
    });

    it('leaves the image face untouched when a ring is supplied', () => {
      renderAvatar({ imagePath: '/avatar.png', ringClass: 'token-ring-class-fighter' });
      const wrapper = screen.getByRole('img').closest('.avatar-wrapper');
      expect(wrapper).not.toHaveClass('token-ring-class-fighter');
      expect(wrapper).not.toHaveClass('avatar-initial');
    });
  });
});
