// NarrationControl (Phase 1+2 + travel extension) — presentation only: the
// three-state cycle (off → os → ai → off), the icon/aria/title face per mode,
// the honest AI-unreachable down-face, the Phase 2 engine face in the AI-mode
// title, the AI-only gear popover (endpoint/voice prefs — persisted on Save,
// which re-runs the engine probe; no validation fetches on keystrokes), the
// INERT DEFAULT (a bare render
// outside a NarrationProvider — e.g. Initiative unit tests — shows an OFF
// button that does nothing; the audio lane only exists where a provider
// mounts), and the travel-scope testids (the plan's Discoverability contract:
// the SAME shared component the travel panel renders — one global mode).
// The hook contract behind the provider is mocked; useNarration.test
// .js and ttsEngine.test.js own the behavior behind the fields.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/ui/useNarration.js', () => ({ default: vi.fn() }));

import useNarration from '../../hooks/ui/useNarration.js';
import { NarrationProvider } from '../narration/NarrationProvider.jsx';
import NarrationControl from './NarrationControl.jsx';

const GEAR_LABEL = 'Narration voice settings';

// The mode button is the one carrying aria-pressed; the gear carries
// aria-expanded — a stable discriminator when AI mode renders both.
function renderWith(mode, extra = {}, scope) {
    const setNarrationMode = vi.fn();
    const probeTtsEngine = vi.fn();
    useNarration.mockReturnValue({ mode, setNarrationMode, aiReady: null, probeTtsEngine, ...extra });
    const rendered = render(
        <NarrationProvider campaignName='test-campaign'>
            <NarrationControl {...(scope ? { scope } : {})} />
        </NarrationProvider>
    );
    const buttons = screen.getAllByRole('button');
    return {
        buttons,
        button: buttons.find((b) => b.hasAttribute('aria-pressed')),
        gear: buttons.find((b) => b.getAttribute('aria-label') === GEAR_LABEL) || null,
        setNarrationMode,
        probeTtsEngine,
        unmount: rendered.unmount,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
});

afterEach(() => {
    vi.unstubAllGlobals();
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

describe('NarrationControl — Phase 2 engine face + gear popover (AI mode only)', () => {
    it('the gear renders ONLY in AI TTS mode', () => {
        const ai = renderWith('ai');
        expect(ai.gear).toBeTruthy();
        ai.unmount(); // one render at a time — `screen` queries the whole document
        const os = renderWith('os');
        expect(os.gear).toBeNull();
        os.unmount();
        const off = renderWith('off');
        expect(off.gear).toBeNull();
    });

    it('ttsReady false ⇒ the title says the OS voice will speak (engine unreachable)', () => {
        const { button } = renderWith('ai', { aiReady: true, ttsReady: false });
        expect(button.title).toContain('Kokoro engine unreachable');
        expect(button.title).toContain('OS voice will speak');
    });

    it('ttsReady true ⇒ the title says the Kokoro voice is ready', () => {
        const { button } = renderWith('ai', { aiReady: true, ttsReady: true });
        expect(button.title).toContain('Kokoro voice ready');
    });

    it('the words-lane down-face wins the title when BOTH are down', () => {
        const { button } = renderWith('ai', { aiReady: false, ttsReady: false });
        expect(button.title).toContain('AI unreachable');
        expect(button.title).not.toContain('Kokoro');
    });

    it('opening the gear prefills the stored prefs; Save persists, re-probes the engine, and closes', () => {
        localStorage.setItem('tts-endpoint', 'http://192.168.1.9:8880/v1');
        localStorage.setItem('tts-voice', 'bm_george');
        const { gear, probeTtsEngine } = renderWith('ai');
        fireEvent.click(gear);
        expect(screen.getByLabelText('Engine endpoint')).toHaveValue('http://192.168.1.9:8880/v1');
        expect(screen.getByLabelText('Voice')).toHaveValue('bm_george');
        fireEvent.change(screen.getByLabelText('Engine endpoint'), { target: { value: 'http://localhost:9000/v1' } });
        expect(probeTtsEngine).not.toHaveBeenCalled(); // keystrokes stay probe-free
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(localStorage.getItem('tts-endpoint')).toBe('http://localhost:9000/v1');
        expect(localStorage.getItem('tts-voice')).toBe('bm_george');
        expect(screen.queryByLabelText('Engine endpoint')).toBeNull(); // closed after save
        // Save is a deliberate click: it re-runs the hook's one-shot engine
        // probe (after the prefs are persisted) so the tooltip face flips
        // without an off→os→ai re-cycle (run BU backlog).
        expect(probeTtsEngine).toHaveBeenCalledTimes(1);
    });

    it('opening with nothing stored prefills the engine defaults', () => {
        const { gear } = renderWith('ai');
        fireEvent.click(gear);
        expect(screen.getByLabelText('Engine endpoint')).toHaveValue('http://localhost:8880/v1');
        expect(screen.getByLabelText('Voice')).toHaveValue('af_heart');
    });

    it('keystrokes never fire a validation fetch (the engine answers honestly at synthesis time)', () => {
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);
        const { gear, probeTtsEngine } = renderWith('ai');
        fireEvent.click(gear);
        fireEvent.change(screen.getByLabelText('Engine endpoint'), { target: { value: 'http://evil.example.com/v1' } });
        fireEvent.change(screen.getByLabelText('Voice'), { target: { value: 'x' } });
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(probeTtsEngine).not.toHaveBeenCalled(); // the probe rides Save only
    });

    it('Cancel closes without persisting anything and without re-probing', () => {
        const { gear, probeTtsEngine } = renderWith('ai');
        fireEvent.click(gear);
        fireEvent.change(screen.getByLabelText('Engine endpoint'), { target: { value: 'http://localhost:9000/v1' } });
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByLabelText('Engine endpoint')).toBeNull();
        expect(localStorage.getItem('tts-endpoint')).toBeNull();
        expect(probeTtsEngine).not.toHaveBeenCalled();
    });

    it('the gear toggles shut on a second click', () => {
        const { gear } = renderWith('ai');
        fireEvent.click(gear);
        expect(screen.getByLabelText('Engine endpoint')).toBeTruthy();
        fireEvent.click(gear);
        expect(screen.queryByLabelText('Engine endpoint')).toBeNull();
    });
});

describe('NarrationControl — travel scope (shared component, plan §Discoverability)', () => {
    it('the wrap carries the travel-narration-control testid', () => {
        const { unmount } = renderWith('off', {}, 'travel');
        expect(screen.getByTestId('travel-narration-control')).toBeTruthy();
        unmount();
    });

    it.each(['off', 'os', 'ai'])('the mode button carries travel-narration-mode-%s', (mode) => {
        const { unmount } = renderWith(mode, {}, 'travel');
        expect(screen.getByTestId(`travel-narration-mode-${mode}`)).toBeTruthy();
        unmount();
    });

    it('the honest AI-unreachable face swaps the button testid to narration-ai-off-face', () => {
        const { button, unmount } = renderWith('ai', { aiReady: false }, 'travel');
        expect(screen.getByTestId('narration-ai-off-face')).toBe(button);
        // The mode stays readable via the class + aria (the testid swaps).
        expect(button.className).toContain('narration-mode-ai');
        expect(button).toHaveAttribute('aria-pressed', 'true');
        unmount();
    });

    it('a healthy AI mode keeps the mode testid (no swap)', () => {
        const { unmount } = renderWith('ai', { aiReady: true }, 'travel');
        expect(screen.queryByTestId('narration-ai-off-face')).toBeNull();
        expect(screen.getByTestId('travel-narration-mode-ai')).toBeTruthy();
        unmount();
    });

    it('the travel face cycles the SAME global mode (one place to set it)', () => {
        const { button, setNarrationMode, unmount } = renderWith('off', {}, 'travel');
        fireEvent.click(button);
        expect(setNarrationMode).toHaveBeenCalledWith('os');
        unmount();
        const os = renderWith('os', {}, 'travel');
        fireEvent.click(os.button);
        expect(os.setNarrationMode).toHaveBeenCalledWith('ai');
        os.unmount();
    });

    it('the combat scope ships NO testids (Phase 1 surface byte-unchanged)', () => {
        const { button, unmount } = renderWith('off');
        expect(button).not.toHaveAttribute('data-testid');
        expect(screen.queryByTestId('travel-narration-control')).toBeNull();
        unmount();
        const ai = renderWith('ai', { aiReady: false });
        expect(ai.button).not.toHaveAttribute('data-testid');
        ai.unmount();
    });
});
