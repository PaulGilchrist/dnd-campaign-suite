// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// NarrationControl (Phase 1+2 + travel extension) — presentation only: the
// three-state cycle (off → os → ai → off) with each face's icon/aria/title,
// the VISIBLE mode label (shortLabel text + aria-live pin — the touch
// legibility leg, player-experience-polish backlog 2026-12-10), the honest
// AI-unreachable down-face (aiReady exactly false, AI mode only),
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
import { useState } from 'react';

vi.mock('../../hooks/ui/useNarration.js', () => ({ default: vi.fn() }));

import useNarration from '../../hooks/ui/useNarration.js';
import { NarrationProvider } from '../narration/NarrationProvider.jsx';
import { NarrationContext } from '../../hooks/ui/NarrationContext.js';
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
        // The visible label renders even outside a provider (the touch leg).
        expect(button.textContent).toBe('Narration off');
        expect(() => fireEvent.click(button)).not.toThrow();
    });
});

describe('NarrationControl — under a provider', () => {
    // One parameterized pass over the whole cycle: each face's pressed state,
    // state class, icon, VISIBLE label text, title copy, and the mode its
    // click advances to.
    it.each([
        { mode: 'off', pressed: 'false', cls: 'narration-mode-off', icon: 'fa-volume-xmark', label: 'Narration off', shortLabel: 'Narration off', next: 'os', nextLabel: 'OS TTS' },
        { mode: 'os', pressed: 'true', cls: 'narration-mode-os', icon: 'fa-comment', label: 'OS voice, template lines', shortLabel: 'Narration: OS', next: 'ai', nextLabel: 'AI TTS' },
        { mode: 'ai', pressed: 'true', cls: 'narration-mode-ai', icon: 'fa-wand-magic-sparkles', label: 'AI narration', shortLabel: 'Narration: AI', next: 'off', nextLabel: 'narration off' },
    ])('the $mode face: $icon + visible "$shortLabel", pressed=$pressed, title offers $nextLabel — click cycles to $next', ({ mode, pressed, cls, icon, label, shortLabel, next, nextLabel }) => {
        const { button, setNarrationMode } = renderWith(mode, { aiReady: true });
        expect(button).toHaveAttribute('aria-pressed', pressed);
        expect(button.className).toContain(cls);
        expect(button.querySelector(`.${icon}`)).toBeTruthy();
        // The CURRENT mode reads as visible text (single source: the same
        // MODE_META entry the icon comes from) — no hover/long-press needed.
        expect(button.textContent).toBe(shortLabel);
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

describe('NarrationControl — visible mode label (touch legibility)', () => {
    // The cycle harness: REAL useState behind the SAME NarrationContext the
    // provider feeds (the module-mocked useNarration cannot hold state, and
    // the provider is a passthrough owned by useNarration.test.js). A click
    // flips the mode and the visible label follows in ONE interaction — the
    // full cycle, every mode covered.
    function CycleHarness() {
        const [mode, setMode] = useState('off');
        return (
            <NarrationContext.Provider value={{ mode, setNarrationMode: setMode, aiReady: null, ttsReady: null, probeTtsEngine: () => {} }}>
                <NarrationControl />
            </NarrationContext.Provider>
        );
    }

    function cycleButton() {
        return screen.getAllByRole('button').find((b) => b.hasAttribute('aria-pressed'));
    }

    it('clicking the control cycles the mode and the visible label updates with each click', () => {
        render(<CycleHarness />);
        expect(cycleButton().textContent).toBe('Narration off');
        fireEvent.click(cycleButton());
        expect(cycleButton().textContent).toBe('Narration: OS');
        fireEvent.click(cycleButton());
        expect(cycleButton().textContent).toBe('Narration: AI');
        fireEvent.click(cycleButton());
        expect(cycleButton().textContent).toBe('Narration off');
    });

    it('the visible label is the polite live region — the mode flip is announced, not just shown', () => {
        const { button } = renderWith('off');
        const label = button.querySelector('.narration-mode-text');
        expect(label).toBeTruthy();
        expect(label).toHaveAttribute('aria-live', 'polite');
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

// Narration volume knob (owner feedback 2027-01-01 — the mixing ask): a
// second compact button in BOTH narration-on modes opens the settings-popover
// chrome with the per-client volume slider. The pref (localStorage
// `narration-volume`, default 1.0) is written IMMEDIATELY on slider change
// (no Save tier) and rides both voice lanes at the next spoken line (the
// hook/engine application is pinned in useNarration.test.js /
// ttsEngine.test.js — here the control contract only).
describe('NarrationControl — volume knob (both on-modes)', () => {
    const volumeBtn = () => screen.getByRole('button', { name: 'Narration volume' });
    const volumeSlider = () => screen.getByRole('slider', { name: 'Narration volume' });

    it('renders in OS and AI modes but NOT in off (a silent narrator has nothing to mix)', () => {
        const os = renderWith('os');
        expect(volumeBtn()).toBeTruthy();
        os.unmount();
        const ai = renderWith('ai');
        expect(volumeBtn()).toBeTruthy();
        ai.unmount();
        const off = renderWith('off');
        expect(off.gear).toBeNull();
        expect(screen.queryByRole('button', { name: 'Narration volume' })).toBeNull();
        off.unmount();
    });

    it('the knob is icon-only with aria-expanded tracking — no aria-pressed steal from the mode button', () => {
        const { button } = renderWith('os');
        expect(volumeBtn().querySelector('i')).toHaveClass('fa-volume-low');
        expect(volumeBtn().textContent).toBe(''); // icon-only — the wrap's mode text stays untouched
        expect(volumeBtn()).not.toHaveAttribute('aria-pressed');
        expect(volumeBtn()).toHaveAttribute('aria-expanded', 'false');
        fireEvent.click(volumeBtn());
        expect(volumeBtn()).toHaveAttribute('aria-expanded', 'true');
        fireEvent.click(volumeBtn());
        expect(volumeBtn()).toHaveAttribute('aria-expanded', 'false');
        expect(button).toBeTruthy();
    });

    it('opening prefills the stored pref; the slider writes it immediately (no Save tier)', () => {
        localStorage.setItem('narration-volume', '0.4');
        renderWith('os');
        fireEvent.click(volumeBtn());
        expect(volumeSlider()).toHaveValue('40');
        fireEvent.change(volumeSlider(), { target: { value: '75' } });
        expect(localStorage.getItem('narration-volume')).toBe('0.75');
        expect(volumeSlider()).toHaveValue('75');
        expect(screen.queryByRole('button', { name: 'Save' })).toBeNull(); // volume never pays a Save/Cancel tier
    });

    it('the slider defaults to full volume with no stored pref (today\'s behavior)', () => {
        renderWith('ai');
        fireEvent.click(volumeBtn());
        expect(volumeSlider()).toHaveValue('100');
    });

    it('the knob rides the travel scope too — the wrap/mode testids stay byte-identical', () => {
        renderWith('os', {}, 'travel');
        expect(screen.getByTestId('travel-narration-control')).toBeTruthy();
        expect(screen.getByTestId('travel-narration-mode-os')).toBeTruthy();
        expect(volumeBtn()).toBeTruthy(); // the knob is reachable from the travel panel face as well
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

    it('the travel face shows the SAME visible mode label as the combat face', () => {
        const { unmount } = renderWith('os', {}, 'travel');
        expect(screen.getByTestId('travel-narration-mode-os').textContent).toBe('Narration: OS');
        unmount();
        const ai = renderWith('ai', { aiReady: true }, 'travel');
        expect(screen.getByTestId('travel-narration-mode-ai').textContent).toBe('Narration: AI');
        ai.unmount();
    });

    it('the honest AI-unreachable face swaps the button testid; a healthy AI mode does not', () => {
        const down = renderWith('ai', { aiReady: false }, 'travel');
        expect(screen.getByTestId('narration-ai-off-face')).toBe(down.button);
        // The mode stays readable via the visible label + class + aria (the testid swaps).
        expect(down.button.textContent).toBe('Narration: AI');
        expect(down.button.className).toContain('narration-mode-ai');
        expect(down.button).toHaveAttribute('aria-pressed', 'true');
        down.unmount();
        const healthy = renderWith('ai', { aiReady: true }, 'travel');
        expect(screen.queryByTestId('narration-ai-off-face')).toBeNull();
        healthy.unmount();
    });
});