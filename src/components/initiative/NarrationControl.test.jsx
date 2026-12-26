// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// NarrationControl (Phase 1+2 + travel extension) — presentation only: the
// three-state cycle (off → os → ai → off) with each face's icon/aria/title,
// the honest AI-unreachable down-face (aiReady exactly false, AI mode only),
// the Phase 2 engine face in the AI-mode title, the AI-only gear popover
// (endpoint/voice prefs — persisted on Save, which re-runs the engine probe;
// keystrokes never fetch), the INERT DEFAULT (a bare render outside a
// NarrationProvider — e.g. Initiative unit tests — shows an OFF button that
// does nothing; the audio lane only exists where a provider mounts), and the
// travel-scope mode testids (the plan's Discoverability contract: the SAME
// shared component the travel panel renders — one global mode; the wrap
// testid is pinned in TravelPanel.test.jsx, which renders the real panel).
// The hook contract behind the provider is mocked; useNarration.test.js and
// ttsEngine.test.js own the behavior behind the fields.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/ui/useNarration.js', () => ({ default: vi.fn() }));

import useNarration from '../../hooks/ui/useNarration.js';
import { NarrationProvider } from '../narration/NarrationProvider.jsx';
import NarrationControl from './NarrationControl.jsx';

const GEAR_LABEL = 'Narration voice settings';

// The mode button is the one carrying aria-pressed; the gear carries
// aria-label — a stable discriminator when AI mode renders both.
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
    });
});

describe('NarrationControl — under a provider', () => {
    // One parameterized pass over the whole cycle: each face's pressed state,
    // state class, icon, title copy, and the mode its click advances to.
    it.each([
        { mode: 'off', pressed: 'false', cls: 'narration-mode-off', icon: 'fa-volume-xmark', label: 'Narration off', next: 'os', nextLabel: 'OS TTS' },
        { mode: 'os', pressed: 'true', cls: 'narration-mode-os', icon: 'fa-comment', label: 'OS voice, template lines', next: 'ai', nextLabel: 'AI TTS' },
        { mode: 'ai', pressed: 'true', cls: 'narration-mode-ai', icon: 'fa-wand-magic-sparkles', label: 'AI narration', next: 'off', nextLabel: 'narration off' },
    ])('the $mode face: $icon, pressed=$pressed, title offers $nextLabel — click cycles to $next', ({ mode, pressed, cls, icon, label, next, nextLabel }) => {
        const { button, setNarrationMode } = renderWith(mode, { aiReady: true });
        expect(button).toHaveAttribute('aria-pressed', pressed);
        expect(button.className).toContain(cls);
        expect(button.querySelector(`.${icon}`)).toBeTruthy();
        expect(button.title).toContain(label);
        expect(button.title).toContain(nextLabel);
        fireEvent.click(button);
        expect(setNarrationMode).toHaveBeenCalledWith(next);
    });

    it('AI unreachable ⇒ honest down-face: error class + title says templates will speak', () => {
        const { button } = renderWith('ai', { aiReady: false });
        expect(button.className).toContain('narration-ai-down');
        expect(button.title).toContain('AI unreachable');
        expect(button.title).toContain('template lines will speak');
    });

    it('the down-face needs aiReady exactly false — unchecked (null) and other modes never show it', () => {
        const unchecked = renderWith('ai', { aiReady: null });
        expect(unchecked.button.className).not.toContain('narration-ai-down');
        unchecked.unmount(); // one render at a time — `screen` queries the whole document
        const os = renderWith('os', { aiReady: false });
        expect(os.button.className).not.toContain('narration-ai-down');
        os.unmount();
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

    it('AI mode: the title reports the engine face honestly — ready vs unreachable', () => {
        const down = renderWith('ai', { aiReady: true, ttsReady: false });
        expect(down.button.title).toContain('Kokoro engine unreachable');
        expect(down.button.title).toContain('OS voice will speak');
        down.unmount();
        const ready = renderWith('ai', { aiReady: true, ttsReady: true });
        expect(ready.button.title).toContain('Kokoro voice ready');
        ready.unmount();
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

    it('keystrokes never fire a validation fetch (the engine answers honestly at synthesis time)', () => {
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);
        const { gear } = renderWith('ai');
        fireEvent.click(gear);
        fireEvent.change(screen.getByLabelText('Engine endpoint'), { target: { value: 'http://evil.example.com/v1' } });
        fireEvent.change(screen.getByLabelText('Voice'), { target: { value: 'x' } });
        expect(fetchSpy).not.toHaveBeenCalled();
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

    it('the gear toggles shut on a second click (aria-expanded tracks it)', () => {
        const { gear } = renderWith('ai');
        fireEvent.click(gear);
        expect(gear).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByLabelText('Engine endpoint')).toBeTruthy();
        fireEvent.click(gear);
        expect(gear).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByLabelText('Engine endpoint')).toBeNull();
    });
});

describe('NarrationControl — travel scope (shared component, plan §Discoverability)', () => {
    // The wrap testid is pinned in TravelPanel.test.jsx (the real panel);
    // here the per-mode button testids — including the honest down-face swap.
    it.each(['off', 'os', 'ai'])('the mode button carries travel-narration-mode-%s', (mode) => {
        const { unmount } = renderWith(mode, {}, 'travel');
        expect(screen.getByTestId(`travel-narration-mode-${mode}`)).toBeTruthy();
        unmount();
    });

    it('the honest AI-unreachable face swaps the button testid; a healthy AI mode does not', () => {
        const down = renderWith('ai', { aiReady: false }, 'travel');
        expect(screen.getByTestId('narration-ai-off-face')).toBe(down.button);
        // The mode stays readable via the class + aria (the testid swaps).
        expect(down.button.className).toContain('narration-mode-ai');
        expect(down.button).toHaveAttribute('aria-pressed', 'true');
        down.unmount();
        const healthy = renderWith('ai', { aiReady: true }, 'travel');
        expect(screen.queryByTestId('narration-ai-off-face')).toBeNull();
        healthy.unmount();
    });
});