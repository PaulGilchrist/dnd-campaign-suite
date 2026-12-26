// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-28
// NpcAvatar leaf lane — props-in/DOM-out render contract of the initiative NPC avatar.
// Zero module mocks: AvatarImage is pure presentational and its own contract (src
// resolution incl. campaign prefix, initial fallback, sizing, interactivity) is pinned
// in ../common/AvatarImage.test.jsx — cited, not duplicated. Here we pin only what is
// NpcAvatar's own: the `imagePath || imageUrl` precedence, its own initials branch,
// passthrough of name/campaignName/size=150, and the activation tier on the single
// .npc-avatar wrapper div (visitor avatar zoom, backlog 2026-11-17). The wrapper is
// the one place onClick/role/tabIndex/keydown attach (the child ternary only swaps the
// face), so the seam is pinned per-face only where behavior truly varies — the
// content-derived accessible name (img alt vs lone initial letter).
// NOT owned here: card-level avatar click gate + onNpcClick(creature, {allowNonLocalhost})
// wiring → CreatureCard.interactions.test.jsx (#851); click dispatch targets →
// createNpcClickHandler-* (#841/#842); polymorph icon-avatar bypassing NpcAvatar at the
// card → CreatureCard.rendering.test.jsx (#853); end-to-end visitor zoom (Enter/Space
// opening AvatarModal + focus restore) → CreatureCard.avatarImagePopup.test.jsx.
// Old->new map: 13 it blocks -> 9 (activation seam 2 faces x 5 blocks -> 2 faces x
// {button-semantics, 3-row activation table folding the Enter/Space-prevented and
// click-not-prevented pins into fireEvent return values, unrelated-key negative});
// precedence/passthrough, initials table and inert-avatar pins kept.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import NpcAvatar from './NpcAvatar.jsx';

const IMAGE_PROPS = { name: 'Goblin', imageUrl: 'https://example.com/goblin.png' };

describe('NpcAvatar', () => {
    it('prefers imagePath over imageUrl and forwards name, campaignName and size 150 to AvatarImage', () => {
        const { rerender, container } = render(<NpcAvatar {...IMAGE_PROPS} />);
        expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/goblin.png');

        rerender(<NpcAvatar name="Goblin" imageUrl="https://example.com/old.png" imagePath="portraits/goblin.png" campaignName="test-campaign" />);
        // imagePath wins; the relative path gains the campaign prefix only because
        // NpcAvatar forwarded campaignName (prefix mechanism owned by AvatarImage tests).
        const img = screen.getByRole('img');
        expect(img).toHaveAttribute('src', 'campaigns/test-campaign/portraits/goblin.png');
        expect(img).toHaveAttribute('alt', 'Goblin');
        expect(container.querySelector('.avatar-wrapper')).toHaveStyle({ width: '150px', height: '150px' });
    });

    it.each([
        ['Goblin', 'G'],
        ['goblin', 'G'],
        ['', '?'],
        [null, '?'],
    ])('with no portrait src, name %s renders initial %s and no image element', (name, initial) => {
        const { container } = render(<NpcAvatar name={name} />);
        expect(screen.queryByRole('img')).not.toBeInTheDocument();
        expect(screen.getByText(initial)).toBeInTheDocument();
        expect(container.querySelector('.avatar-wrapper')).not.toBeInTheDocument();
    });

    // Accessible name follows the GM header pattern — content-derived: the img
    // alt on the imaged face, the lone initial letter on the placeholder face.
    const faces = [
        ['image avatar', IMAGE_PROPS, 'Goblin'],
        ['initial avatar', { name: 'Goblin' }, 'G'],
    ];
    // The only activation surfaces. fireEvent returns false once preventDefault has
    // been called: both keydowns must prevent (Space must not scroll the page), the
    // native click must not.
    const activations = [
        ['click', (avatar) => fireEvent.click(avatar), true],
        ['Enter', (avatar) => fireEvent.keyDown(avatar, { key: 'Enter' }), false],
        ['Space', (avatar) => fireEvent.keyDown(avatar, { key: ' ' }), false],
    ];

    describe.each(faces)('activation seam — %s', (_label, props, accessibleName) => {
        it('exposes the .npc-avatar wrapper itself as a button with the content-derived accessible name', () => {
            render(<NpcAvatar {...props} onClick={vi.fn()} />);
            const avatar = screen.getByRole('button', { name: accessibleName });
            expect(avatar).toHaveClass('npc-avatar');
            expect(avatar).toHaveAttribute('tabindex', '0');
        });

        it.each(activations)('%s activates onClick exactly once and returns %s (keydowns prevented, click not)', (_kind, press, expectedReturn) => {
            const onClick = vi.fn();
            render(<NpcAvatar {...props} onClick={onClick} />);
            const avatar = screen.getByRole('button', { name: accessibleName });
            avatar.focus();
            expect(press(avatar)).toBe(expectedReturn);
            expect(onClick).toHaveBeenCalledTimes(1);
        });

        it('unrelated keys never activate the avatar', () => {
            const onClick = vi.fn();
            render(<NpcAvatar {...props} onClick={onClick} />);
            const avatar = screen.getByRole('button', { name: accessibleName });
            fireEvent.keyDown(avatar, { key: 'a' });
            fireEvent.keyDown(avatar, { key: 'Escape' });
            expect(onClick).not.toHaveBeenCalled();
        });
    });

    it('a non-clickable avatar (no onClick) stays inert — no button semantics, no key lane', () => {
        const { container } = render(<NpcAvatar {...IMAGE_PROPS} />);
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
        const avatar = container.querySelector('.npc-avatar');
        expect(avatar).not.toHaveAttribute('tabindex');
        // An attached keydown lane would preventDefault and return false here.
        expect(fireEvent.keyDown(avatar, { key: 'Enter' })).toBe(true);
    });
});
