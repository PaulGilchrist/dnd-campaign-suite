// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Roadmap Item 10 (sensory cues) — HpFeedback is the floaters' render seam AND
// the heal cue's audio twin. playCue is the only seam mocked. Pins the floater
// skin (glyph/class per direction + the big-number law as one parameterized
// table), the floater's self-removal contract (animationend → onDone), the
// heal cue on a FRESH event id, the no-replay law (the same id re-rendered
// never re-chimes; a new id chimes again), and the intentional damage silence
// — the attack outcome already sounded at the log seam (CombatCues.jsx), so an
// HP loss must never be double-voiced.
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import HpFeedback from './HpFeedback.jsx';
import { playCue } from '../../services/ui/audioCues.js';

vi.mock('../../services/ui/audioCues.js', () => ({
    playCue: vi.fn(),
}));

const cues = () => playCue.mock.calls.map(([cue]) => cue);

beforeEach(() => {
    playCue.mockClear();
});

describe('floater rendering', () => {
    it('renders nothing for a zero/absent event', () => {
        expect(render(<HpFeedback creatureName='Goblin' hpEvent={null} />).container).toBeEmptyDOMElement();
        expect(render(<HpFeedback creatureName='Goblin' hpEvent={{ delta: 0, id: 1, max: 20 }} />).container).toBeEmptyDOMElement();
        expect(cues()).toEqual([]);
    });

    // Big-number law: |delta| ≥ min(10, floor(max × 0.25)) — EITHER ≥10
    // absolute OR ≥25% of max. The min() form lets the absolute leg fire
    // regardless of max (a −30 on a 224-HP giant is big) and lets the
    // relative leg win below the 10 floor on low-HP creatures (−4 on 12 max).
    it.each([
        [-4, 40, false, 'small hit clears neither leg'],
        [-5, 89, false, 'sub-threshold control'],
        [-10, 89, true, 'boundary: absolute leg equality'],
        [-12, 40, true, 'absolute leg over threshold'],
        [-30, 224, true, 'absolute leg fires despite huge max (old max() formula read this non-big)'],
        [-4, 12, true, 'relative leg wins below the 10 floor on low-max creatures'],
    ])('damage %i on max %i renders a big=%s floater (%s)', (delta, max, big) => {
        const { container } = render(
            <HpFeedback creatureName='Goblin' hpEvent={{ delta, id: 1, max }} />,
        );
        const floater = container.querySelector('.hp-floater');
        expect(floater).toHaveClass('hp-floater-damage');
        expect(floater).toHaveTextContent(`−${Math.abs(delta)}`);
        expect(floater.classList.contains('hp-floater-big')).toBe(big);
        expect(container.querySelector('.hp-hit-flash-damage')).not.toBeNull();
    });

    it('heal floater renders a + glyph with the heal class and flash', () => {
        const { container } = render(
            <HpFeedback creatureName='Alice' hpEvent={{ delta: 7, id: 3, max: 40 }} />,
        );
        const floater = container.querySelector('.hp-floater');
        expect(floater).toHaveClass('hp-floater-heal');
        expect(floater).toHaveTextContent('+7');
        expect(floater.classList.contains('hp-floater-big')).toBe(false);
        expect(container.querySelector('.hp-hit-flash-heal')).not.toBeNull();
    });

    it('animationend retires the floater via onDone(creatureName)', () => {
        const onDone = vi.fn();
        const { container } = render(
            <HpFeedback creatureName='Alice' hpEvent={{ delta: 7, id: 3, max: 40 }} onDone={onDone} />,
        );
        // jsdom ships no AnimationEvent, so React's load-time feature check
        // registers the vendor-prefixed "webkitAnimationEnd" instead of the
        // standard "animationend". Dispatch both: React listens for exactly
        // one of them, so the handler fires once on either jsdom/React combo.
        const floater = container.querySelector('.hp-floater');
        floater.dispatchEvent(new window.Event('animationend', { bubbles: true }));
        floater.dispatchEvent(new window.Event('webkitAnimationEnd', { bubbles: true }));
        expect(onDone).toHaveBeenCalledTimes(1);
        expect(onDone).toHaveBeenCalledWith('Alice');
    });
});

describe('heal cue at the floater seam', () => {
    it('the SAME event id re-rendered chimes exactly once (no replay per parent render)', () => {
        const event = { delta: 7, id: 1, max: 40 };
        const view = render(<HpFeedback creatureName='Alice' hpEvent={event} onDone={vi.fn()} />);
        view.rerender(<HpFeedback creatureName='Alice' hpEvent={{ ...event }} onDone={vi.fn()} />);
        view.rerender(<HpFeedback creatureName='Alice' hpEvent={{ ...event }} onDone={vi.fn()} />);
        expect(cues()).toEqual(['heal']);
    });

    it('a new event id chimes again', () => {
        const view = render(<HpFeedback creatureName='Alice' hpEvent={{ delta: 5, id: 1, max: 40 }} onDone={vi.fn()} />);
        view.rerender(<HpFeedback creatureName='Alice' hpEvent={{ delta: 9, id: 2, max: 40 }} onDone={vi.fn()} />);
        expect(cues()).toEqual(['heal', 'heal']);
    });

    it('non-fatal damage voices damage-taken at the floater seam (owner pick 2027-01-02, G2)', () => {
        render(<HpFeedback creatureName='Goblin' hpEvent={{ delta: -12, id: 1, max: 40, currentHp: 10 }} onDone={vi.fn()} />);
        expect(cues()).toEqual(['damage-taken']);
    });

    it('LETHAL damage stays with the death knell — the floater adds no second voice (owner pick 2027-01-02, G2)', () => {
        render(<HpFeedback creatureName='Goblin' hpEvent={{ delta: -40, id: 2, max: 40, currentHp: 0 }} onDone={vi.fn()} />);
        expect(cues()).toEqual([]);
    });
});