// NarrationControl (Phase 1) — presentation only: the three-state cycle
// (off → os → ai → off), the icon/aria/title face per mode, the honest
// AI-unreachable down-face, and the INERT DEFAULT (a bare render outside a
// NarrationProvider — e.g. Initiative unit tests — shows an OFF button that
// does nothing; the audio lane only exists where a provider mounts). The
// hook contract behind the provider is mocked; useNarration.test.js owns it.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/ui/useNarration.js', () => ({ default: vi.fn() }));

import useNarration from '../../hooks/ui/useNarration.js';
import { NarrationProvider } from '../narration/NarrationProvider.jsx';
import NarrationControl from './NarrationControl.jsx';

function renderWith(mode, extra = {}) {
    const setNarrationMode = vi.fn();
    useNarration.mockReturnValue({ mode, setNarrationMode, aiReady: null, ...extra });
    render(
        <NarrationProvider campaignName='test-campaign'>
            <NarrationControl />
        </NarrationProvider>
    );
    return { button: screen.getByRole('button'), setNarrationMode };
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('NarrationControl — inert default (no provider)', () => {
    it('a bare render shows the OFF face and clicking does nothing (no crash)', () => {
        render(<NarrationControl />);
        const button = screen.getByRole('button');
        expect(button).toHaveAttribute('aria-pressed', 'false');
        expect(button.className).toContain('narration-mode-off');
        expect(() => fireEvent.click(button)).not.toThrow();
        expect(useNarration).not.toHaveBeenCalled();
    });
});

describe('NarrationControl — under a provider', () => {
    it('off face: muted icon, not pressed, title offers OS TTS as the next step', () => {
        const { button, setNarrationMode } = renderWith('off');
        expect(button).toHaveAttribute('aria-pressed', 'false');
        expect(button.className).toContain('narration-mode-off');
        expect(button.querySelector('.fa-volume-xmark')).toBeTruthy();
        expect(button.title).toContain('Narration off');
        expect(button.title).toContain('OS TTS');
        fireEvent.click(button);
        expect(setNarrationMode).toHaveBeenCalledWith('os');
    });

    it('os face: active gold class, comment icon, title offers AI TTS next', () => {
        const { button, setNarrationMode } = renderWith('os');
        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(button.className).toContain('narration-mode-os');
        expect(button.querySelector('.fa-comment')).toBeTruthy();
        expect(button.title).toContain('AI TTS');
        fireEvent.click(button);
        expect(setNarrationMode).toHaveBeenCalledWith('ai');
    });

    it('ai face: wand icon, title cycles back to off', () => {
        const { button, setNarrationMode } = renderWith('ai', { aiReady: true });
        expect(button).toHaveAttribute('aria-pressed', 'true');
        expect(button.className).toContain('narration-mode-ai');
        expect(button.querySelector('.fa-wand-magic-sparkles')).toBeTruthy();
        expect(button.title).toContain('narration off');
        fireEvent.click(button);
        expect(setNarrationMode).toHaveBeenCalledWith('off');
    });

    it('AI unreachable ⇒ honest down-face: error class + title says templates will speak', () => {
        const { button } = renderWith('ai', { aiReady: false });
        expect(button.className).toContain('narration-ai-down');
        expect(button.title).toContain('AI unreachable');
        expect(button.title).toContain('template lines will speak');
    });

    it('aiReady null (not checked yet) is NOT the down-face', () => {
        const { button } = renderWith('ai', { aiReady: null });
        expect(button.className).not.toContain('narration-ai-down');
    });

    it('the down-face never shows outside AI mode', () => {
        const { button } = renderWith('os', { aiReady: false });
        expect(button.className).not.toContain('narration-ai-down');
    });

    it('no-print: the control stays out of printed sheets (header-button precedent)', () => {
        const { button } = renderWith('off');
        expect(button.className).toContain('no-print');
    });
});
